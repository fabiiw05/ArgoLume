import { redact } from "../utils/redact.ts"

export type ApiErrorKind =
  | "authentication"
  | "permission"
  | "not-found"
  | "bad-request"
  | "server"
  | "network"
  | "timeout"
  | "tls"
  | "read-only"
  | "invalid-response"
  | "cancelled"

/**
 * Error raised by the Argo CD client. Messages are always redacted so that
 * credentials never leak into the UI or logs.
 */
export class ArgoApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  readonly hint?: string

  constructor(
    kind: ApiErrorKind,
    message: string,
    options: { status?: number; hint?: string; cause?: unknown } = {},
  ) {
    super(redact(message), options.cause === undefined ? undefined : { cause: options.cause })
    this.name = "ArgoApiError"
    this.kind = kind
    this.status = options.status
    this.hint = options.hint ? redact(options.hint) : undefined
  }

  /** Whether automatic retry / polling with backoff makes sense. */
  get retryable(): boolean {
    return this.kind === "network" || this.kind === "timeout" || this.kind === "server"
  }
}

export function isArgoApiError(error: unknown): error is ArgoApiError {
  return error instanceof ArgoApiError
}

export function errorFromStatus(
  status: number,
  serverMessage: string | undefined,
  contextName: string,
): ArgoApiError {
  const msg = serverMessage?.trim()
  switch (status) {
    case 401:
      return new ArgoApiError("authentication", msg || "Authentication failed", {
        status,
        hint: `The token for context "${contextName}" is missing, invalid or expired.`,
      })
    case 403:
      return new ArgoApiError("permission", msg || "Permission denied", {
        status,
        hint: "Your Argo CD account lacks the RBAC permission for this action.",
      })
    case 404:
      return new ArgoApiError("not-found", msg || "Resource not found", { status })
    case 400:
      return new ArgoApiError("bad-request", msg || "Bad request", { status })
    default:
      return new ArgoApiError("server", msg || `Argo CD returned HTTP ${status}`, { status })
  }
}

/** Short, user-facing description of an error. */
export function describeError(error: unknown): { title: string; message: string; hint?: string } {
  if (isArgoApiError(error)) {
    const titles: Record<ApiErrorKind, string> = {
      authentication: "Authentication error",
      permission: "Permission denied",
      "not-found": "Not found",
      "bad-request": "Bad request",
      server: "Server error",
      network: "Network error",
      timeout: "Request timed out",
      tls: "TLS error",
      "read-only": "Read-only mode",
      "invalid-response": "Unexpected response",
      cancelled: "Cancelled",
    }
    return { title: titles[error.kind], message: error.message, hint: error.hint }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { title: "Error", message: redact(message) }
}
