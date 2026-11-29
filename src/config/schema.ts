import { z } from "zod"
import { parseDuration } from "./duration.ts"

const MIN_REFRESH_MS = 2_000

const duration = (fallback: string) =>
  z
    .union([z.string(), z.number()])
    .default(fallback)
    .transform((value, ctx) => {
      const ms = parseDuration(value)
      if (ms === undefined) {
        ctx.addIssue({
          code: "custom",
          message: `Invalid duration "${value}". Use values like 15s, 1m or 500ms.`,
        })
        return z.NEVER
      }
      return ms
    })

export const CONTEXT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const envVarNameSchema = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Must be an environment variable name like ARGOCD_PROD_TOKEN")

/** Imports a token from the official argocd CLI's own config (also how SSO logins are picked up). */
export const cliContextCredentialSchema = z.strictObject({
  type: z.literal("cliContext"),
  /** Context name inside the argocd CLI's own config (list them with `argocd context`). */
  cliContext: z.string().min(1, "cliContext is the context name from the argocd CLI's own config"),
  /** Defaults to `~/.config/argocd/config`, the argocd CLI's own default location. */
  configPath: z.string().optional(),
})

/** Logs in with username/password against `POST /api/v1/session`. */
export const sessionCredentialSchema = z.strictObject({
  type: z.literal("session"),
  username: z.string().min(1, "username is required for session login"),
  /** Omit to be prompted for the password interactively, once per context. */
  passwordEnv: envVarNameSchema.optional(),
})

/** Runs an external command (e.g. a password-manager CLI) to fetch a token. */
export const credentialCommandSchema = z.strictObject({
  type: z.literal("command"),
  /** argv, never a shell string — no shell injection surface. */
  command: z
    .array(z.string().min(1, "command arguments cannot be empty strings"))
    .min(1, "command needs at least the executable to run"),
  timeout: duration("10s"),
})

export const credentialsSchema = z.discriminatedUnion("type", [
  cliContextCredentialSchema,
  sessionCredentialSchema,
  credentialCommandSchema,
])

export type CredentialsConfig = z.infer<typeof credentialsSchema>

export const contextSchema = z
  .strictObject({
    name: z
      .string()
      .regex(CONTEXT_NAME_PATTERN, "Use letters, digits, '.', '_' or '-' (must not start with a symbol)"),
    server: z.string().min(1, "server is required (e.g. https://argocd.example.com)"),
    /** Name of the environment variable holding the API token. Mutually exclusive with `credentials`. */
    tokenEnv: envVarNameSchema.optional(),
    /** Alternative credential source: argocd CLI import/SSO, session login or an external command. */
    credentials: credentialsSchema.optional(),
    readOnly: z.boolean().default(false),
    production: z.boolean().default(false),
    insecure: z.boolean().default(false),
    caFile: z.string().optional(),
    /** Restrict the application list to one Application namespace. */
    appNamespace: z.string().optional(),
    projects: z.array(z.string()).optional(),
    timeout: duration("15s"),
  })
  .superRefine((value, ctx) => {
    if (value.tokenEnv !== undefined && value.credentials !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["credentials"],
        message: `tokenEnv and credentials are mutually exclusive for context "${value.name}" — remove one`,
      })
    }
  })

export const configSchema = z.strictObject({
  theme: z.string().default("tokyo-night"),
  refresh: z
    .strictObject({
      interval: duration("15s").refine((ms) => ms >= MIN_REFRESH_MS, {
        message: `refresh.interval must be at least ${MIN_REFRESH_MS / 1000}s to avoid overloading Argo CD`,
      }),
      /** `watch` (streaming `/api/v1/stream/applications`) is implemented in a later Phase 3 lane. */
      strategy: z.enum(["poll", "watch"]).default("poll"),
    })
    .prefault({}),
  operations: z
    .strictObject({
      /** Caps how many applications a bulk sync/refresh acts on at once, so a large selection cannot flood Argo CD with concurrent requests. */
      maxConcurrency: z.number().int().min(1).max(20).default(3),
      confirmSync: z.boolean().default(true),
      confirmPrune: z.boolean().default(true),
    })
    .prefault({}),
  contexts: z
    .array(contextSchema)
    .default([])
    .superRefine((contexts, ctx) => {
      const seen = new Set<string>()
      contexts.forEach((c, i) => {
        if (seen.has(c.name)) {
          ctx.addIssue({ code: "custom", path: [i, "name"], message: `Duplicate context name "${c.name}"` })
        }
        seen.add(c.name)
      })
    }),
  currentContext: z.string().optional(),
  ui: z
    .strictObject({
      icons: z.boolean().default(true),
      ascii: z.boolean().default(false),
      showDashboard: z.boolean().default(true),
      showPreview: z.boolean().default(true),
      showNamespace: z.boolean().default(true),
    })
    .prefault({}),
  logging: z
    .strictObject({
      level: z.enum(["debug", "info", "warn", "error"]).default("info"),
    })
    .prefault({}),
})

export type ArgoLumeConfig = z.infer<typeof configSchema>
export type ContextConfig = z.infer<typeof contextSchema>
export type ConfigInput = z.input<typeof configSchema>
