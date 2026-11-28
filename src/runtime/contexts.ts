import { ArgoHttpClient, normalizeServerUrl } from "../api/client.ts"
import type { ArgoDataSource } from "../api/data-source.ts"
import { HttpArgoDataSource } from "../api/http-data-source.ts"
import { type CredentialProvider, DEFAULT_TOKEN_ENV, EnvTokenProvider } from "../auth/credentials.ts"
import type { ArgoLumeConfig, ContextConfig } from "../config/schema.ts"
import { MockArgoDataSource, type MockFailure } from "../mock/mock-data-source.ts"

/** Everything the application layer knows about one Argo CD instance. */
export interface ContextInfo {
  name: string
  server: string
  production: boolean
  /** Effective read-only flag (config OR --readonly OR demo safety). */
  readOnly: boolean
  insecure: boolean
  /** Where the token comes from (env var name), never the token itself. */
  credentialSource: string
  appNamespace?: string
  projects?: string[]
  demo: boolean
}

export interface ContextRegistryOptions {
  demo: boolean
  readOnlyFlag: boolean
  serverFlag?: string
  env?: Record<string, string | undefined>
  version?: string
  /** Mock latency override (tests use 0). */
  mockLatencyMs?: number
}

interface DemoContextDef {
  info: ContextInfo
  count: number
  seed: number
  environment: string
  failure?: MockFailure
}

function demoContexts(readOnlyFlag: boolean, env: Record<string, string | undefined>): DemoContextDef[] {
  const override = Number(env.ARGOLUME_DEMO_APPS)
  const devCount = Number.isInteger(override) && override > 0 ? override : 128
  const base = (name: string, production: boolean, readOnly: boolean): ContextInfo => ({
    name,
    server: `https://argocd.${name.replace(/^demo-/, "")}.demo.local`,
    production,
    readOnly: readOnly || readOnlyFlag,
    insecure: false,
    credentialSource: "demo",
    demo: true,
  })
  return [
    { info: base("demo-dev", false, false), count: devCount, seed: 1, environment: "dev" },
    { info: base("demo-stg", false, false), count: 64, seed: 2, environment: "stg" },
    { info: base("demo-prod", true, true), count: 420, seed: 3, environment: "prod" },
    {
      info: base("demo-auth-error", false, false),
      count: 0,
      seed: 4,
      environment: "x",
      failure: "authentication",
    },
    {
      info: base("demo-network-error", false, false),
      count: 0,
      seed: 5,
      environment: "x",
      failure: "network",
    },
  ]
}

function adHocContextName(server: string): string {
  try {
    return new URL(normalizeServerUrl(server)).hostname.replace(/[^A-Za-z0-9._-]/g, "-") || "cli"
  } catch {
    return "cli"
  }
}

/**
 * Owns one data source per context. Instances are created lazily and never
 * shared, so credentials, TLS settings and caches stay isolated.
 */
export class ContextRegistry {
  private readonly infos: ContextInfo[]
  private readonly configs = new Map<string, ContextConfig>()
  private readonly demoDefs = new Map<string, DemoContextDef>()
  private readonly sources = new Map<string, ArgoDataSource>()
  private readonly env: Record<string, string | undefined>
  private readonly options: ContextRegistryOptions

  constructor(config: ArgoLumeConfig, options: ContextRegistryOptions) {
    this.options = options
    this.env = options.env ?? process.env
    if (options.demo) {
      const defs = demoContexts(options.readOnlyFlag, this.env)
      for (const d of defs) this.demoDefs.set(d.info.name, d)
      this.infos = defs.map((d) => d.info)
      return
    }

    const contexts: ContextConfig[] = [...config.contexts]
    if (options.serverFlag) {
      // Never let a configured context shadow the URL given on the command line.
      let name = adHocContextName(options.serverFlag)
      while (contexts.some((c) => c.name === name)) name = `${name}-cli`
      contexts.unshift({
        name,
        server: options.serverFlag,
        tokenEnv: DEFAULT_TOKEN_ENV,
        readOnly: false,
        production: false,
        insecure: false,
        timeout: 15_000,
      })
    }
    for (const c of contexts) this.configs.set(c.name, c)
    this.infos = [...this.configs.values()].map((c) => ({
      name: c.name,
      server: normalizeServerUrl(c.server),
      production: c.production,
      readOnly: c.readOnly || options.readOnlyFlag,
      insecure: c.insecure,
      credentialSource: `$${c.tokenEnv ?? DEFAULT_TOKEN_ENV}`,
      appNamespace: c.appNamespace,
      projects: c.projects,
      demo: false,
    }))
  }

  list(): ContextInfo[] {
    return this.infos
  }

  get(name: string): ContextInfo | undefined {
    return this.infos.find((c) => c.name === name)
  }

  dataSource(name: string): ArgoDataSource {
    const cached = this.sources.get(name)
    if (cached) return cached
    const info = this.get(name)
    if (!info) throw new Error(`Unknown context "${name}"`)

    let source: ArgoDataSource
    const demo = this.demoDefs.get(name)
    if (demo) {
      source = new MockArgoDataSource({
        contextName: name,
        readOnly: info.readOnly,
        count: demo.count,
        seed: demo.seed,
        environment: demo.environment,
        failure: demo.failure,
        latencyMs: this.options.mockLatencyMs,
      })
    } else {
      const cfg = this.configs.get(name) as ContextConfig
      const credentials: CredentialProvider = new EnvTokenProvider(
        cfg.tokenEnv ?? DEFAULT_TOKEN_ENV,
        this.env,
      )
      source = new HttpArgoDataSource(
        new ArgoHttpClient({
          contextName: name,
          server: cfg.server,
          credentials,
          readOnly: info.readOnly,
          insecure: cfg.insecure,
          caFile: cfg.caFile,
          timeoutMs: cfg.timeout,
          userAgent: `argolume/${this.options.version ?? "dev"}`,
        }),
      )
    }
    this.sources.set(name, source)
    return source
  }

  /**
   * Picks the initial context: --context flag, then the last used one, then
   * `currentContext` from config, then the first defined.
   */
  initialContext(
    flag: string | undefined,
    lastUsed: string | undefined,
    configured: string | undefined,
  ): string | undefined {
    if (flag) return this.get(flag) ? flag : undefined
    for (const candidate of [lastUsed, configured]) if (candidate && this.get(candidate)) return candidate
    return this.infos[0]?.name
  }
}
