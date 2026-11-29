import { z } from "zod"
import { ArgoHttpClient } from "../api/client.ts"
import { ArgoApiError } from "../api/errors.ts"
import { registerSecret } from "../utils/redact.ts"
import { type CredentialProvider, NoCredentialProvider } from "./credentials.ts"

const sessionResponseSchema = z.object({ token: z.string().min(1) })

/** In-memory lifetime for a token whose JWT payload has no `exp` claim. */
const FALLBACK_TOKEN_TTL_MS = 10 * 60_000
/** Refresh this far ahead of the token's actual expiry. */
const EXPIRY_SAFETY_MARGIN_MS = 30_000

function decodeJwtExpiryMs(token: string): number | undefined {
  const payload = token.split(".")[1]
  if (!payload) return undefined
  try {
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: unknown }
    return typeof json.exp === "number" ? json.exp * 1000 : undefined
  } catch {
    return undefined
  }
}

export interface SessionLoginOptions {
  contextName: string
  server: string
  username: string
  /** Supplies the password for each login attempt; never read from config or argv. */
  getPassword(): Promise<string>
  insecure?: boolean
  caFile?: string
  timeoutMs?: number
  /** Injectable for tests. */
  fetch?: typeof fetch
  userAgent?: string
}

/**
 * Logs in with `POST /api/v1/session` (username/password), for instances
 * without API tokens. The resulting token is kept in memory and reused
 * until shortly before it expires (read from the JWT `exp` claim, falling
 * back to a conservative lifetime), or until `invalidate()` is called.
 */
export class SessionLoginCredentialProvider implements CredentialProvider {
  readonly source: string
  private readonly client: ArgoHttpClient
  private cached?: { token: string; expiresAt: number }
  /**
   * One login attempt shared by every concurrent caller. Without this, each
   * query that finds no cached token (e.g. the applications and version
   * queries firing together on mount) would call `getPassword()` and POST
   * `/api/v1/session` independently — on a wrong password that surfaces as a
   * second interactive prompt popping up right after the first one was
   * answered, before its own rejection is even visible.
   */
  private inFlight?: Promise<string>

  constructor(private readonly options: SessionLoginOptions) {
    this.source = `session login as "${options.username}"`
    this.client = new ArgoHttpClient({
      contextName: options.contextName,
      server: options.server,
      credentials: new NoCredentialProvider(),
      readOnly: true,
      insecure: options.insecure,
      caFile: options.caFile,
      timeoutMs: options.timeoutMs,
      fetch: options.fetch,
      userAgent: options.userAgent,
    })
  }

  invalidate(): void {
    this.cached = undefined
  }

  async getToken(): Promise<string | undefined> {
    if (this.cached && this.cached.expiresAt > Date.now()) return this.cached.token
    if (this.inFlight) return this.inFlight
    const attempt = this.login()
    this.inFlight = attempt
    try {
      return await attempt
    } finally {
      if (this.inFlight === attempt) this.inFlight = undefined
    }
  }

  private async login(): Promise<string> {
    let token: string
    try {
      const password = await this.options.getPassword()
      const response = await this.client.request("POST", "/api/v1/session", {
        body: { username: this.options.username, password },
        schema: sessionResponseSchema,
      })
      token = response.token
    } catch (error) {
      // Deliberately drop `status` even when the inner error already is an
      // ArgoApiError (the session endpoint rejecting a wrong password is a
      // 401 too): a rejected *login* is not a stale *cached* token, and
      // `ArgoHttpClient.withAuthRetry` treats any status-401 `ArgoApiError`
      // from `getToken()` as the latter, invalidating and calling
      // `getToken()` again within the same request — a second, immediate,
      // empty interactive prompt right behind a cancelled or wrong-password
      // one instead of surfacing that rejection.
      if (error instanceof ArgoApiError) {
        throw new ArgoApiError(error.kind, error.message, { hint: error.hint, cause: error })
      }
      throw new ArgoApiError(
        "authentication",
        `Session login for context "${this.options.contextName}" failed`,
        { cause: error },
      )
    }

    registerSecret(token)
    const expiresAt =
      (decodeJwtExpiryMs(token) ?? Date.now() + FALLBACK_TOKEN_TTL_MS) - EXPIRY_SAFETY_MARGIN_MS
    this.cached = { token, expiresAt }
    return token
  }
}

/** Reads the password from an environment variable; never from config or argv. */
export function passwordFromEnv(
  variable: string,
  env: Record<string, string | undefined> = process.env,
): () => Promise<string> {
  return async () => {
    const value = env[variable]?.trim()
    if (!value) {
      throw new ArgoApiError(
        "authentication",
        `No password available for session login: $${variable} is empty or unset`,
        { hint: `Export the Argo CD password in $${variable}.` },
      )
    }
    registerSecret(value)
    return value
  }
}
