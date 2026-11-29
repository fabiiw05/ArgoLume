import type {
  ApplicationRef,
  ApplicationWatchEvent,
  ArgoDataSource,
  ListApplicationsOptions,
  WatchApplicationsOptions,
} from "../api/data-source.ts"
import { ArgoApiError } from "../api/errors.ts"
import {
  toApplication,
  toApplicationSet,
  toArgoEvent,
  toCluster,
  toManagedResource,
  toProject,
  toRepository,
  toResourceNode,
} from "../api/mappers.ts"
import type { ApiApplication } from "../api/schemas.ts"
import type { Application, ArgoVersion } from "../domain/application.ts"
import type { ApplicationSet, Cluster, Project, Repository } from "../domain/entities.ts"
import type {
  ArgoEvent,
  AutoSyncUpdate,
  LogEntry,
  LogQuery,
  ManagedResource,
  RefreshMode,
  RollbackRequest,
  SyncRequest,
} from "../domain/resource.ts"
import { buildResourceTree, type ResourceTreeNode } from "../domain/resource-tree.ts"
import {
  createRng,
  generateApplicationSets,
  generateApplications,
  generateClusters,
  generateEvents,
  generateLogLines,
  generateManagedResources,
  generateProjects,
  generateRepositories,
  generateResourceTree,
} from "./generator.ts"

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

/** Number of polls a sync operation stays "Running" before settling. */
const OPERATION_TICKS_TO_SETTLE = 3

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

/** Small stable hash so per-app demo data (resource tree) stays fixed across calls. */
function hashString(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * In-memory Argo CD used by `--demo` and tests. Mutations only ever touch
 * the in-memory app list; there is no network I/O.
 */
export class MockArgoDataSource implements ArgoDataSource {
  readonly kind = "mock" as const
  readonly contextName: string
  readonly readOnly: boolean
  readonly webUrl = undefined
  private readonly apps: ApiApplication[]
  private readonly failure?: MockFailure
  private readonly latencyMs: number
  private readonly seed: number
  private readonly environment: string
  private readonly rng: () => number
  private readonly pendingOps = new Map<string, { ticks: number; outcome: "Succeeded" | "Failed" }>()
  private readonly resourceTrees = new Map<string, ResourceTreeNode[]>()
  private polls = 0

  constructor(options: MockDataSourceOptions) {
    this.contextName = options.contextName
    this.readOnly = options.readOnly
    this.failure = options.failure
    this.latencyMs = options.latencyMs ?? 120
    this.seed = options.seed
    this.environment = options.environment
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

  private findApp(ref: ApplicationRef): ApiApplication {
    const app = this.apps.find(
      (a) => a.metadata.name === ref.name && (!ref.namespace || a.metadata.namespace === ref.namespace),
    )
    if (!app) throw new ArgoApiError("not-found", `application "${ref.name}" not found`, { status: 404 })
    return app
  }

  /** Advances any in-flight sync operation by one tick, unconditionally (operation tracking must be testable at zero latency). */
  private progressOperations(): void {
    for (const app of this.apps) {
      const pending = this.pendingOps.get(app.metadata.name)
      if (!pending) continue
      pending.ticks++
      if (pending.ticks < OPERATION_TICKS_TO_SETTLE) continue
      this.pendingOps.delete(app.metadata.name)
      app.status ??= {}
      const status = app.status
      if (status.operationState) {
        status.operationState.phase = pending.outcome
        status.operationState.finishedAt = new Date().toISOString()
        status.operationState.message =
          pending.outcome === "Succeeded"
            ? "successfully synced (all tasks run)"
            : "one or more objects failed to apply, reason: admission webhook denied the request"
      }
      status.health =
        pending.outcome === "Succeeded"
          ? { status: "Healthy" }
          : { status: "Degraded", message: "Deployment has minimum availability: false" }
      status.sync = { ...status.sync, status: pending.outcome === "Succeeded" ? "Synced" : "OutOfSync" }
    }
  }

  /** Makes the demo feel alive: progressing apps settle, a few apps drift. Disabled at zero latency so tests stay deterministic. */
  private evolve(): void {
    this.polls++
    for (const app of this.apps) {
      const status = app.status
      if (!status?.health) continue
      if (this.pendingOps.has(app.metadata.name)) continue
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
    this.progressOperations()
    if (this.polls > 0 || this.latencyMs > 0) this.evolve()
    return this.apps
      .filter((a) => !options.appNamespace || a.metadata.namespace === options.appNamespace)
      .filter((a) => !options.projects?.length || options.projects.includes(a.spec?.project ?? ""))
      .map((a) => toApplication(structuredClone(a)))
  }

  async getApplication(ref: ApplicationRef, signal?: AbortSignal): Promise<Application> {
    await this.simulate(signal)
    this.progressOperations()
    if (this.polls > 0 || this.latencyMs > 0) this.evolve()
    const app = this.findApp(ref)
    return toApplication(structuredClone(app))
  }

  /** Mirrors `ArgoHttpClient.assertWritable()` so demo contexts behave like real ones. */
  private assertWritable(action: string): void {
    if (!this.readOnly) return
    throw new ArgoApiError("read-only", `Context "${this.contextName}" is read-only; ${action} was blocked`, {
      hint: "Disable readOnly for this context in config.yaml (and omit --readonly) to allow changes.",
    })
  }

  async syncApplication(
    ref: ApplicationRef,
    request: SyncRequest,
    signal?: AbortSignal,
  ): Promise<Application> {
    this.assertWritable("sync")
    await this.simulate(signal)
    const app = this.findApp(ref)
    app.status ??= {}
    const status = app.status
    const revision = request.revision || status.sync?.revision || app.spec?.source?.targetRevision || "HEAD"
    const failingArchetype = (status.conditions ?? []).some((c) => c.type === "ComparisonError")
    status.operationState = {
      phase: "Running",
      message: `waiting for healthy state of apps/Deployment/${app.metadata.name}`,
      startedAt: new Date().toISOString(),
      operation: {
        initiatedBy: { username: "demo" },
        sync: { revision, prune: request.prune, dryRun: request.dryRun },
      },
      syncResult: { revision },
    }
    status.health = { status: "Progressing" }
    status.sync = { ...status.sync, status: "Synced", revision }
    this.pendingOps.set(app.metadata.name, { ticks: 0, outcome: failingArchetype ? "Failed" : "Succeeded" })
    return toApplication(structuredClone(app))
  }

  async refreshApplication(
    ref: ApplicationRef,
    mode: RefreshMode,
    signal?: AbortSignal,
  ): Promise<Application> {
    // `refresh=` triggers reconciliation server-side, so it is a write.
    this.assertWritable(mode === "hard" ? "hard refresh" : "refresh")
    await this.simulate(signal)
    const app = this.findApp(ref)
    app.status ??= {}
    app.status.reconciledAt = new Date().toISOString()
    return toApplication(structuredClone(app))
  }

  async rollbackApplication(
    ref: ApplicationRef,
    request: RollbackRequest,
    signal?: AbortSignal,
  ): Promise<Application> {
    this.assertWritable("rollback")
    await this.simulate(signal)
    const app = this.findApp(ref)
    app.status ??= {}
    const status = app.status
    const entry = (status.history ?? []).find((h) => String(h.id ?? "") === request.id)
    if (!entry)
      throw new ArgoApiError("not-found", `history entry "${request.id}" not found`, { status: 404 })
    const revision = entry.revision || entry.revisions?.[0] || "HEAD"
    status.operationState = {
      phase: "Running",
      message: `waiting for healthy state of apps/Deployment/${app.metadata.name}`,
      startedAt: new Date().toISOString(),
      operation: {
        initiatedBy: { username: "demo" },
        sync: { revision, prune: request.prune, dryRun: request.dryRun },
      },
      syncResult: { revision },
    }
    status.health = { status: "Progressing" }
    status.sync = { ...status.sync, status: "Synced", revision }
    this.pendingOps.set(app.metadata.name, { ticks: 0, outcome: "Succeeded" })
    return toApplication(structuredClone(app))
  }

  async setAutoSync(ref: ApplicationRef, update: AutoSyncUpdate, signal?: AbortSignal): Promise<Application> {
    this.assertWritable("update auto-sync policy")
    await this.simulate(signal)
    const app = this.findApp(ref)
    app.spec ??= {}
    const syncPolicy = { ...app.spec.syncPolicy }
    if (update.enabled) {
      syncPolicy.automated = {
        enabled: true,
        prune: update.prune ?? false,
        selfHeal: update.selfHeal ?? false,
      }
    } else {
      delete syncPolicy.automated
    }
    app.spec.syncPolicy = syncPolicy
    return toApplication(structuredClone(app))
  }

  async getResourceTree(ref: ApplicationRef, signal?: AbortSignal): Promise<ResourceTreeNode[]> {
    await this.simulate(signal)
    const app = this.findApp(ref)
    const cached = this.resourceTrees.get(app.metadata.name)
    if (cached) return cached
    const namespace = app.spec?.destination?.namespace || "default"
    const rng = createRng(this.seed ^ hashString(app.metadata.name))
    const nodes = generateResourceTree(app.metadata.name, namespace, rng).map(toResourceNode)
    const tree = buildResourceTree(nodes)
    this.resourceTrees.set(app.metadata.name, tree)
    return tree
  }

  async getManagedResources(ref: ApplicationRef, signal?: AbortSignal): Promise<ManagedResource[]> {
    await this.simulate(signal)
    const app = this.findApp(ref)
    const namespace = app.spec?.destination?.namespace || "default"
    return generateManagedResources(app.metadata.name, namespace).map(toManagedResource)
  }

  async getApplicationEvents(ref: ApplicationRef, signal?: AbortSignal): Promise<ArgoEvent[]> {
    await this.simulate(signal)
    const app = this.findApp(ref)
    const namespace = app.spec?.destination?.namespace || "default"
    return generateEvents(app.metadata.name, namespace, Date.now()).map(toArgoEvent)
  }

  async *streamLogs(ref: ApplicationRef, query: LogQuery, signal?: AbortSignal): AsyncIterable<LogEntry> {
    await this.simulate(signal)
    const app = this.findApp(ref)
    const podName = query.podName || `${app.metadata.name}-pod-0`
    const tail = query.tailLines && query.tailLines > 0 ? Math.min(query.tailLines, 12) : 12
    const follow = query.follow ?? false
    const lines = [...generateLogLines(podName, tail), ...(follow ? generateLogLines(podName, 4, tail) : [])]
    for (let i = 0; i < lines.length; i++) {
      if (signal?.aborted) throw new ArgoApiError("cancelled", "Request cancelled")
      await delay(i >= tail ? (this.latencyMs > 0 ? 50 : 1) : 0, signal)
      if (signal?.aborted) throw new ArgoApiError("cancelled", "Request cancelled")
      yield {
        content: lines[i] as string,
        podName,
        timestamp: new Date().toISOString(),
        last: i === lines.length - 1,
      }
    }
  }

  /**
   * Deterministic demo watch: a Progressing app settles to Healthy, then a
   * Synced app drifts OutOfSync. Mutates the same backing records consumed
   * by `listApplications`/`getApplication`, so the two stay consistent.
   * Then idles, resolving only on abort, so callers stop promptly.
   */
  async *watchApplications(
    options: WatchApplicationsOptions = {},
    signal?: AbortSignal,
  ): AsyncIterable<ApplicationWatchEvent> {
    await this.simulate(signal)
    const visible = (a: ApiApplication) =>
      (!options.appNamespace || a.metadata.namespace === options.appNamespace) &&
      (!options.projects?.length || options.projects.includes(a.spec?.project ?? ""))
    const progressing = this.apps.find((a) => visible(a) && a.status?.health?.status === "Progressing")
    const drifting = this.apps.find(
      (a) => visible(a) && a !== progressing && a.status?.sync?.status === "Synced",
    )
    const steps = [progressing, drifting].filter((a): a is ApiApplication => a !== undefined)

    for (const app of steps) {
      await delay(this.latencyMs > 0 ? 300 : 1, signal)
      if (signal?.aborted) return
      app.status ??= {}
      if (app === progressing) {
        app.status.health = { status: "Healthy" }
        if (app.status.operationState?.phase === "Running") {
          app.status.operationState.phase = "Succeeded"
          app.status.operationState.finishedAt = new Date().toISOString()
        }
      } else {
        app.status.sync = { ...app.status.sync, status: "OutOfSync" }
      }
      app.status.reconciledAt = new Date().toISOString()
      yield { type: "MODIFIED", application: toApplication(structuredClone(app)) }
    }

    await new Promise<void>((resolve) => {
      if (signal?.aborted) {
        resolve()
        return
      }
      signal?.addEventListener("abort", () => resolve(), { once: true })
    })
  }

  async listApplicationSets(signal?: AbortSignal): Promise<ApplicationSet[]> {
    await this.simulate(signal)
    return generateApplicationSets(this.apps, this.environment).map(toApplicationSet)
  }

  async listProjects(signal?: AbortSignal): Promise<Project[]> {
    await this.simulate(signal)
    return generateProjects(this.environment).map(toProject)
  }

  async listClusters(signal?: AbortSignal): Promise<Cluster[]> {
    await this.simulate(signal)
    return generateClusters(this.environment).map(toCluster)
  }

  async listRepositories(signal?: AbortSignal): Promise<Repository[]> {
    await this.simulate(signal)
    return generateRepositories().map(toRepository)
  }
}
