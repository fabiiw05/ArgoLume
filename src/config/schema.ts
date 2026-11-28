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

export const contextSchema = z.strictObject({
  name: z
    .string()
    .regex(CONTEXT_NAME_PATTERN, "Use letters, digits, '.', '_' or '-' (must not start with a symbol)"),
  server: z.string().min(1, "server is required (e.g. https://argocd.example.com)"),
  /** Name of the environment variable holding the API token. */
  tokenEnv: z
    .string()
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Must be an environment variable name like ARGOCD_PROD_TOKEN")
    .optional(),
  readOnly: z.boolean().default(false),
  production: z.boolean().default(false),
  insecure: z.boolean().default(false),
  caFile: z.string().optional(),
  /** Restrict the application list to one Application namespace. */
  appNamespace: z.string().optional(),
  projects: z.array(z.string()).optional(),
  timeout: duration("15s"),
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
