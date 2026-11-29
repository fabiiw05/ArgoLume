import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { parse as parseYaml, YAMLParseError } from "yaml"
import { z } from "zod"
import { registerSecret } from "../utils/redact.ts"

/**
 * Lenient schema for the argocd CLI's own config file. Only the fields
 * ArgoLume reads are declared; everything else is preserved but ignored.
 */
const argocdCliConfigSchema = z.looseObject({
  "current-context": z.string().optional(),
  contexts: z
    .array(z.looseObject({ name: z.string(), server: z.string().optional(), user: z.string().optional() }))
    .default([]),
  servers: z
    .array(
      z.looseObject({
        server: z.string().optional(),
        insecure: z.boolean().optional(),
        "grpc-web": z.boolean().optional(),
        "plain-text": z.boolean().optional(),
      }),
    )
    .default([]),
  users: z
    .array(
      z.looseObject({
        name: z.string().optional(),
        "auth-token": z.string().optional(),
        "refresh-token": z.string().optional(),
      }),
    )
    .default([]),
})

export type ArgocdCliConfig = z.infer<typeof argocdCliConfigSchema>

export interface ArgocdCliCredential {
  authToken?: string
  refreshToken?: string
  server?: string
  insecure?: boolean
  grpcWeb?: boolean
  plainText?: boolean
}

/** Same default location the argocd CLI itself uses (`argocd --help` → `--config`). */
export function defaultArgocdCliConfigPath(): string {
  return join(homedir(), ".config", "argocd", "config")
}

/**
 * Reads and validates the argocd CLI config file. Throws a plain `Error`
 * (never containing a token value) when the file is missing or malformed;
 * the caller is expected to add context-specific framing.
 */
export function readArgocdCliConfig(path: string): ArgocdCliConfig {
  if (!existsSync(path)) throw new Error(`argocd CLI config not found at ${path}`)
  const text = readFileSync(path, "utf8")
  let raw: unknown
  try {
    raw = parseYaml(text) ?? {}
  } catch (error) {
    const detail = error instanceof YAMLParseError ? error.message.split("\n")[0] : "invalid YAML"
    throw new Error(`argocd CLI config at ${path} is not valid YAML (${detail})`)
  }
  const parsed = argocdCliConfigSchema.safeParse(raw)
  if (!parsed.success) throw new Error(`argocd CLI config at ${path} has an unexpected shape`)
  return parsed.data
}

/**
 * Resolves the credential for one `contexts[].name` entry, following its
 * `user` into `users[]` and its `server` into `servers[]`. Registers any
 * concrete token found so it is masked everywhere, even if a caller logs
 * or displays this value by mistake.
 */
export function resolveArgocdCliCredential(
  config: ArgocdCliConfig,
  contextName: string,
): ArgocdCliCredential | undefined {
  const context = config.contexts.find((c) => c.name === contextName)
  if (!context) return undefined
  const server = config.servers.find((s) => s.server === context.server)
  const user = context.user ? config.users.find((u) => u.name === context.user) : undefined
  const authToken = user?.["auth-token"]
  const refreshToken = user?.["refresh-token"]
  registerSecret(authToken)
  registerSecret(refreshToken)
  return {
    authToken,
    refreshToken,
    server: context.server,
    insecure: server?.insecure,
    grpcWeb: server?.["grpc-web"],
    plainText: server?.["plain-text"],
  }
}
