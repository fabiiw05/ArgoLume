import { homedir } from "node:os"
import { ArgoApiError } from "../api/errors.ts"
import {
  defaultArgocdCliConfigPath,
  readArgocdCliConfig,
  resolveArgocdCliCredential,
} from "../config/argocd-cli.ts"
import { registerSecret } from "../utils/redact.ts"

/**
 * Supplies a bearer token for one context. Implementations for the Argo CD
 * CLI config, username/password sessions, SSO and external credential
 * commands (1Password CLI, fnox, ...) plug in here.
 */
export interface CredentialProvider {
  /** Human readable description of where the token comes from (never the token). */
  readonly source: string
  getToken(): Promise<string | undefined>
  /**
   * Drops any cached token so the next `getToken()` fetches a fresh one.
   * Callers (ideally the HTTP client, after a 401) should call this and
   * retry once for providers that cache a token across requests.
   */
  invalidate?(): void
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

/**
 * Reads a token from the official argocd CLI's own config file
 * (`~/.config/argocd/config` by default). Covers both a plain `argocd
 * login` and `argocd login --sso`: either way the CLI ends up writing a
 * working `auth-token` for the context, and this provider just reads it.
 *
 * Re-read from disk on every call — nothing is cached in memory, let
 * alone copied into ArgoLume's own config or state, and a CLI re-login or
 * SSO refresh is picked up on the very next request.
 */
export class ArgocdCliCredentialProvider implements CredentialProvider {
  readonly source: string
  private readonly configPath: string

  constructor(
    private readonly cliContextName: string,
    configPath?: string,
  ) {
    this.configPath = (configPath ?? defaultArgocdCliConfigPath()).replace(/^~(?=$|\/)/, homedir())
    this.source = `argocd CLI context "${cliContextName}" (${this.configPath})`
  }

  async getToken(): Promise<string | undefined> {
    let config: ReturnType<typeof readArgocdCliConfig>
    try {
      config = readArgocdCliConfig(this.configPath)
    } catch (error) {
      throw new ArgoApiError(
        "authentication",
        `Cannot read the argocd CLI config for context "${this.cliContextName}": ${
          error instanceof Error ? error.message : String(error)
        }`,
        {
          hint: `Run \`argocd login <server> --name ${this.cliContextName}\` (add --sso for SSO), or check configPath (${this.configPath}).`,
        },
      )
    }
    const credential = resolveArgocdCliCredential(config, this.cliContextName)
    if (!credential) {
      throw new ArgoApiError(
        "authentication",
        `argocd CLI config at ${this.configPath} has no context "${this.cliContextName}"`,
        { hint: "Run `argocd context` to list the contexts the CLI knows about." },
      )
    }
    const token = credential.authToken?.trim()
    return token || undefined
  }
}
