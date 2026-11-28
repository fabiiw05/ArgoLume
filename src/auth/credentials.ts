import { registerSecret } from "../utils/redact.ts"

/**
 * Supplies a bearer token for one context. Implementations for the Argo CD
 * CLI config, username/password sessions, SSO and external credential
 * commands (1Password CLI, fnox, ...) plug in here in later phases.
 */
export interface CredentialProvider {
  /** Human readable description of where the token comes from (never the token). */
  readonly source: string
  getToken(): Promise<string | undefined>
}

/** Reads an Argo CD API token from an environment variable. */
export class EnvTokenProvider implements CredentialProvider {
  readonly source: string

  constructor(
    private readonly variable: string,
    private readonly env: Record<string, string | undefined> = process.env,
  ) {
    this.source = `$${variable}`
  }

  async getToken(): Promise<string | undefined> {
    const value = this.env[this.variable]?.trim()
    if (!value) return undefined
    registerSecret(value)
    return value
  }
}

/** No credentials (anonymous access, or token not configured). */
export class NoCredentialProvider implements CredentialProvider {
  readonly source = "none"
  async getToken(): Promise<undefined> {
    return undefined
  }
}

/** Default environment variable used by the official argocd CLI. */
export const DEFAULT_TOKEN_ENV = "ARGOCD_AUTH_TOKEN"
