import { homedir } from "node:os"
import type { z } from "zod"
import type { CredentialProvider } from "../auth/credentials.ts"
import { ArgoApiError, errorFromStatus } from "./errors.ts"
import { apiErrorBodySchema, streamEnvelopeSchema } from "./schemas.ts"

export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE"

export interface ArgoClientOptions {
  contextName: string
  /** Base URL of the Argo CD server, including an optional root path. */
  server: string
  credentials: CredentialProvider
  /** When true every mutating request is rejected before touching the network. */
  readOnly: boolean
  /** Disable TLS verification. Off by default; must be explicitly configured. */
  insecure?: boolean
  /** PEM file with additional trusted CA certificates. */
  caFile?: string
  timeoutMs?: number
  /** Injectable for tests. */
  fetch?: typeof fetch
  userAgent?: string
}

export interface RequestOptions<T> {
  query?: Record<string, string | string[] | undefined>
  body?: unknown
  schema: z.ZodType<T>
  signal?: AbortSignal
}

export interface StreamOptions<T> {
  query?: Record<string, string | string[] | undefined>
  schema: z.ZodType<T>
  signal?: AbortSignal
}

/** grpc-gateway error codes seen in-band on streamed responses, mapped to HTTP status for `errorFromStatus`. */
function grpcCodeToHttpStatus(code: number | undefined): number {
  switch (code) {
    case 16:
      return 401
    case 7:
      return 403
    case 5:
      return 404
    case 3:
      return 400
    default:
      return 500
  }
}

/**
 * Requests that use a non-GET method without changing Argo CD state.
 * Everything else is treated as a mutation and blocked in read-only mode.
 */
const NON_MUTATING_WRITES = new Set(["POST /api/v1/session"])

const TLS_ERROR_CODES = new Set([
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_UNTRUSTED",
])

function isUnauthorized(error: unknown): boolean {
  return error instanceof ArgoApiError && error.status === 401
}

export function normalizeServerUrl(server: string): string {
  const trimmed = server.trim().replace(/\/+$/, "")
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

/**
 * Low-level HTTP client for a single Argo CD instance. One instance exists per
 * context so credentials and TLS settings never leak across contexts.
 * UI code must not use this directly — go through the data source hooks.
 */
export class ArgoHttpClient {
  readonly contextName: string
  readonly baseUrl: string
  readonly readOnly: boolean
  private readonly credentials: CredentialProvider
  private readonly insecure: boolean
  private readonly caFile?: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private readonly userAgent: string

  constructor(options: ArgoClientOptions) {
    this.contextName = options.contextName
    this.baseUrl = normalizeServerUrl(options.server)
    this.readOnly = options.readOnly
    this.credentials = options.credentials
    this.insecure = options.insecure ?? false
    this.caFile = options.caFile?.replace(/^~(?=$|\/)/, homedir())
    this.timeoutMs = options.timeoutMs ?? 15_000
    this.fetchImpl = options.fetch ?? fetch
    this.userAgent = options.userAgent ?? "argolume"
  }

  isMutation(method: HttpMethod, path: string, query?: RequestOptions<unknown>["query"]): boolean {
    if (method === "GET" || method === "HEAD") {
      // `refresh=` makes Argo CD reconcile, so it changes state despite being a GET.
      return query?.refresh !== undefined
    }
    return !NON_MUTATING_WRITES.has(`${method} ${path}`)
  }

  /** Throws when a mutation is attempted against a read-only context. */
  assertWritable(method: HttpMethod, path: string, query?: RequestOptions<unknown>["query"]): void {
    if (this.readOnly && this.isMutation(method, path, query)) {
      throw new ArgoApiError(
        "read-only",
        `Context "${this.contextName}" is read-only; ${method} ${path} was blocked`,
        {
          hint: "Disable readOnly for this context in config.yaml (and omit --readonly) to allow changes.",
        },
      )
    }
  }

  buildUrl(path: string, query?: RequestOptions<unknown>["query"]): string {
    const url = new URL(this.baseUrl + path)
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined) continue
      for (const v of Array.isArray(value) ? value : [value]) url.searchParams.append(key, v)
    }
    return url.toString()
  }

  /**
   * One 401 retry after invalidating the cached token (if the provider
   * supports it). A 401 is an authentication-layer rejection that happens
   * before a mutation's handler runs, so a cached token going stale between
   * requests can never leave a mutation half-applied: the failed attempt
   * never reached the point of changing state, and this retries the same
   * call exactly once more with a fresh token rather than looping.
   */
  private async withAuthRetry<T>(attempt: () => Promise<T>): Promise<T> {
    try {
      return await attempt()
    } catch (error) {
      if (!this.credentials.invalidate || !isUnauthorized(error)) throw error
      this.credentials.invalidate()
      return await attempt()
    }
  }

  async request<T>(method: HttpMethod, path: string, options: RequestOptions<T>): Promise<T> {
    this.assertWritable(method, path, options.query)
    return this.withAuthRetry(() => this.requestOnce(method, path, options))
  }

  private async requestOnce<T>(method: HttpMethod, path: string, options: RequestOptions<T>): Promise<T> {
    const token = await this.credentials.getToken()
    const headers: Record<string, string> = { Accept: "application/json", "User-Agent": this.userAgent }
    if (token) headers.Authorization = `Bearer ${token}`
    if (options.body !== undefined) headers["Content-Type"] = "application/json"

    const timeout = AbortSignal.timeout(this.timeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout

    const tls: Record<string, unknown> = {}
    if (this.insecure) tls.rejectUnauthorized = false
    if (this.caFile) tls.ca = await Bun.file(this.caFile).text()

    let response: Response
    try {
      signal.throwIfAborted()
      response = await this.fetchImpl(this.buildUrl(path, options.query), {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal,
        ...(Object.keys(tls).length > 0 ? { tls } : {}),
      } as RequestInit)
    } catch (error) {
      throw this.toTransportError(error, options.signal, timeout)
    }

    const text = await response.text().catch(() => "")
    if (!response.ok) {
      let message: string | undefined
      try {
        const parsed = apiErrorBodySchema.safeParse(JSON.parse(text))
        if (parsed.success) message = parsed.data.message || parsed.data.error
      } catch {
        message = text.slice(0, 200) || undefined
      }
      throw errorFromStatus(response.status, message, this.contextName)
    }

    let json: unknown
    try {
      json = text.length > 0 ? JSON.parse(text) : {}
    } catch (error) {
      throw new ArgoApiError("invalid-response", `Response from ${path} is not valid JSON`, {
        status: response.status,
        hint: "Check that the server URL points to the Argo CD API server.",
        cause: error,
      })
    }
    const parsed = options.schema.safeParse(json)
    if (!parsed.success) {
      throw new ArgoApiError("invalid-response", `Unexpected response shape from ${path}`, {
        status: response.status,
        cause: parsed.error,
      })
    }
    return parsed.data
  }

  /**
   * Streams line-delimited JSON (grpc-gateway `{"result":...}` / `{"error":...}`
   * envelopes). `timeoutMs` only bounds the wait for response headers: once
   * they arrive, a `follow` stream runs until the caller's `signal` aborts.
   * Retries once after invalidating a stale token, but only if the attempt
   * failed before yielding anything — a 401 that arrives after items have
   * already reached the caller must not restart the stream and re-deliver
   * them.
   */
  async *stream<T>(method: HttpMethod, path: string, options: StreamOptions<T>): AsyncGenerator<T> {
    this.assertWritable(method, path, options.query)
    let yielded = false
    try {
      for await (const item of this.streamOnce(method, path, options)) {
        yielded = true
        yield item
      }
    } catch (error) {
      if (yielded || !this.credentials.invalidate || !isUnauthorized(error)) throw error
      this.credentials.invalidate()
      yield* this.streamOnce(method, path, options)
    }
  }

  private async *streamOnce<T>(
    method: HttpMethod,
    path: string,
    options: StreamOptions<T>,
  ): AsyncGenerator<T> {
    const token = await this.credentials.getToken()
    const headers: Record<string, string> = { Accept: "application/json", "User-Agent": this.userAgent }
    if (token) headers.Authorization = `Bearer ${token}`

    const timeout = AbortSignal.timeout(this.timeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout

    const tls: Record<string, unknown> = {}
    if (this.insecure) tls.rejectUnauthorized = false
    if (this.caFile) tls.ca = await Bun.file(this.caFile).text()

    let response: Response
    try {
      signal.throwIfAborted()
      response = await this.fetchImpl(this.buildUrl(path, options.query), {
        method,
        headers,
        signal,
        ...(Object.keys(tls).length > 0 ? { tls } : {}),
      } as RequestInit)
    } catch (error) {
      throw this.toTransportError(error, options.signal, timeout)
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "")
      let message: string | undefined
      try {
        const parsed = apiErrorBodySchema.safeParse(JSON.parse(text))
        if (parsed.success) message = parsed.data.message || parsed.data.error
      } catch {
        message = text.slice(0, 200) || undefined
      }
      throw errorFromStatus(response.status, message, this.contextName)
    }
    if (!response.body) return

    // Headers arrived: the header timeout no longer applies, only the caller's own signal does.
    const reader = response.body.getReader()
    const onAbort = () => void reader.cancel().catch(() => {})
    options.signal?.addEventListener("abort", onAbort, { once: true })
    const decoder = new TextDecoder()
    let buffer = ""
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (options.signal?.aborted) throw new ArgoApiError("cancelled", "Request cancelled")
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let newlineIndex = buffer.indexOf("\n")
        while (newlineIndex >= 0) {
          const line = buffer.slice(0, newlineIndex).trim()
          buffer = buffer.slice(newlineIndex + 1)
          if (line) yield this.parseStreamLine(line, options.schema, path)
          newlineIndex = buffer.indexOf("\n")
        }
      }
      const rest = buffer.trim()
      if (rest) yield this.parseStreamLine(rest, options.schema, path)
    } catch (error) {
      if (error instanceof ArgoApiError) throw error
      if (options.signal?.aborted) throw new ArgoApiError("cancelled", "Request cancelled", { cause: error })
      throw new ArgoApiError(
        "network",
        `Stream from ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      )
    } finally {
      options.signal?.removeEventListener("abort", onAbort)
      reader.releaseLock()
    }
  }

  private parseStreamLine<T>(line: string, schema: z.ZodType<T>, path: string): T {
    let json: unknown
    try {
      json = JSON.parse(line)
    } catch (error) {
      throw new ArgoApiError("invalid-response", `Response from ${path} is not valid NDJSON`, {
        cause: error,
      })
    }
    const envelope = streamEnvelopeSchema.safeParse(json)
    if (envelope.success && envelope.data.error) {
      throw errorFromStatus(
        grpcCodeToHttpStatus(envelope.data.error.code),
        envelope.data.error.message,
        this.contextName,
      )
    }
    const payload = envelope.success && envelope.data.result !== undefined ? envelope.data.result : json
    const parsed = schema.safeParse(payload)
    if (!parsed.success) {
      throw new ArgoApiError("invalid-response", `Unexpected stream item shape from ${path}`, {
        cause: parsed.error,
      })
    }
    return parsed.data
  }

  private toTransportError(
    error: unknown,
    userSignal: AbortSignal | undefined,
    timeout: AbortSignal,
  ): ArgoApiError {
    if (userSignal?.aborted) return new ArgoApiError("cancelled", "Request cancelled", { cause: error })
    if (timeout.aborted) {
      return new ArgoApiError(
        "timeout",
        `No response from ${this.baseUrl} within ${this.timeoutMs / 1000}s`,
        {
          cause: error,
        },
      )
    }
    const code = (error as { code?: string } | null)?.code
    if (code && TLS_ERROR_CODES.has(code)) {
      return new ArgoApiError("tls", `TLS verification failed for ${this.baseUrl} (${code})`, {
        hint: "Configure caFile for a private CA, or insecure: true only for trusted test environments.",
        cause: error,
      })
    }
    const detail = error instanceof Error ? error.message : String(error)
    return new ArgoApiError("network", `Cannot reach ${this.baseUrl}: ${detail}`, {
      hint: "Check the server URL, VPN and network connectivity.",
      cause: error,
    })
  }
}
