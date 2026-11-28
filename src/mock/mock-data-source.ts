import type { ApplicationRef, ArgoDataSource, ListApplicationsOptions } from "../api/data-source.ts"
import { ArgoApiError } from "../api/errors.ts"
import { toApplication } from "../api/mappers.ts"
import type { ApiApplication } from "../api/schemas.ts"
import type { Application, ArgoVersion } from "../domain/application.ts"
import { createRng, generateApplications } from "./generator.ts"

export type MockFailure = "authentication" | "network"

export interface MockDataSourceOptions {
  contextName: string
  readOnly: boolean
  count: number
  seed: number
  environment: string
  failure?: MockFailure
  /** Simulated latency in ms (0 in tests). */
  latencyMs?: number
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer)
        reject(new ArgoApiError("cancelled", "Request cancelled"))
      },
      { once: true },
    )
  })
}

/**
 * In-memory Argo CD used by `--demo` and tests. It never performs network
 * I/O and has no mutation methods at all.
 */
export class MockArgoDataSource implements ArgoDataSource {
  readonly kind = "mock" as const
  readonly contextName: string
  readonly readOnly: boolean
  readonly webUrl = undefined
  private readonly apps: ApiApplication[]
  private readonly failure?: MockFailure
  private readonly latencyMs: number
  private readonly rng: () => number
  private polls = 0

  constructor(options: MockDataSourceOptions) {
    this.contextName = options.contextName
    this.readOnly = options.readOnly
    this.failure = options.failure
    this.latencyMs = options.latencyMs ?? 120
    this.rng = createRng(options.seed + 7)
    this.apps = generateApplications({
      count: options.count,
      seed: options.seed,
      environment: options.environment,
    })
  }

  private async simulate(signal?: AbortSignal): Promise<void> {
    await delay(this.latencyMs, signal)
    if (this.failure === "authentication") {
      throw new ArgoApiError("authentication", "invalid session: token signature is invalid", {
        status: 401,
        hint: `The token for context "${this.contextName}" is missing, invalid or expired. (demo)`,
      })
    }
    if (this.failure === "network") {
      throw new ArgoApiError(
        "network",
        "Cannot reach https://argocd.unreachable.example: connection refused",
        {
          hint: "Check the server URL, VPN and network connectivity. (demo)",
        },
      )
    }
  }

  /** Makes the demo feel alive: progressing apps settle, a few apps drift. */
  private evolve(): void {
    this.polls++
    for (const app of this.apps) {
      const status = app.status
      if (!status?.health) continue
      if (status.health.status === "Progressing" && this.rng() < 0.3) {
        status.health.status = "Healthy"
        if (status.operationState?.phase === "Running") {
          status.operationState.phase = "Succeeded"
          status.operationState.finishedAt = new Date().toISOString()
          status.operationState.message = "successfully synced (all tasks run)"
        }
      } else if (status.health.status === "Healthy" && this.rng() < 0.01) {
        status.health.status = "Progressing"
      }
      if (status.sync && this.rng() < 0.005) {
        status.sync.status = status.sync.status === "Synced" ? "OutOfSync" : "Synced"
      }
      status.reconciledAt = new Date().toISOString()
    }
  }

  async getVersion(signal?: AbortSignal): Promise<ArgoVersion> {
    await this.simulate(signal)
    return { version: "v3.6.3+demo", platform: "linux/amd64" }
  }

  async listApplications(
    options: ListApplicationsOptions = {},
    signal?: AbortSignal,
  ): Promise<Application[]> {
    await this.simulate(signal)
    if (this.polls > 0 || this.latencyMs > 0) this.evolve()
    return this.apps
      .filter((a) => !options.appNamespace || a.metadata.namespace === options.appNamespace)
      .filter((a) => !options.projects?.length || options.projects.includes(a.spec?.project ?? ""))
      .map((a) => toApplication(structuredClone(a)))
  }

  async getApplication(ref: ApplicationRef, signal?: AbortSignal): Promise<Application> {
    await this.simulate(signal)
    const app = this.apps.find(
      (a) => a.metadata.name === ref.name && (!ref.namespace || a.metadata.namespace === ref.namespace),
    )
    if (!app) throw new ArgoApiError("not-found", `application "${ref.name}" not found`, { status: 404 })
    return toApplication(structuredClone(app))
  }
}
