/**
 * Domain model for Argo CD Applications. Health and sync are modelled as
 * independent dimensions, exactly as Argo CD does.
 */

export const HEALTH_STATUSES = [
  "Healthy",
  "Progressing",
  "Degraded",
  "Suspended",
  "Missing",
  "Unknown",
] as const
export type HealthStatus = (typeof HEALTH_STATUSES)[number]

export const SYNC_STATUSES = ["Synced", "OutOfSync", "Unknown"] as const
export type SyncStatus = (typeof SYNC_STATUSES)[number]

export const OPERATION_PHASES = ["Running", "Terminating", "Failed", "Error", "Succeeded"] as const
export type OperationPhase = (typeof OPERATION_PHASES)[number]

export type SourceType = "Helm" | "Kustomize" | "Directory" | "Plugin" | "Unknown"

export interface ApplicationSource {
  repoURL: string
  path?: string
  chart?: string
  targetRevision: string
  ref?: string
  name?: string
  type: SourceType
}

export interface ApplicationDestination {
  server?: string
  name?: string
  namespace?: string
}

export interface OperationState {
  phase: OperationPhase
  message?: string
  startedAt?: string
  finishedAt?: string
  initiatedBy?: string
  automated?: boolean
  retryCount?: number
  /** Revision requested for this sync (`operation.sync.revision`). */
  syncRevision?: string
  syncPrune?: boolean
  syncDryRun?: boolean
  /** Revision the sync actually ran against (`syncResult.revision`). */
  resultRevision?: string
  resultRevisions?: string[]
}

export interface ApplicationCondition {
  type: string
  message?: string
  lastTransitionTime?: string
}

export interface RevisionHistoryEntry {
  id: string
  revision: string
  revisions?: string[]
  deployedAt?: string
  deployStartedAt?: string
  sources: ApplicationSource[]
}

/**
 * One entry of `Application.status.resources[]` — the only place Argo CD
 * reports a per-resource sync status. Has no `uid`, so it cannot be matched
 * against a `/resource-tree` node by `resourceKey`; see
 * `mergeResourceStatuses` in `resource-tree.ts`.
 */
export interface ApplicationResourceStatus {
  group?: string
  version?: string
  kind: string
  namespace?: string
  name: string
  syncStatus: SyncStatus
  health?: { status: HealthStatus; message?: string }
  hook: boolean
  requiresPruning: boolean
}

export interface Application {
  /** Unique key within a context: `<namespace>/<name>`. */
  key: string
  name: string
  /** Namespace of the Application resource itself (Apps-in-any-namespace). */
  namespace: string
  project: string
  createdAt?: string
  labels: Record<string, string>
  health: { status: HealthStatus; message?: string }
  sync: { status: SyncStatus; revision?: string; revisions: string[] }
  operation?: OperationState
  destination: ApplicationDestination
  sources: ApplicationSource[]
  multiSource: boolean
  autoSync: { enabled: boolean; prune: boolean; selfHeal: boolean }
  syncOptions: string[]
  conditions: ApplicationCondition[]
  history: RevisionHistoryEntry[]
  /** Per-resource sync status from `status.resources[]`; merge into a resource tree with `mergeResourceStatuses`. */
  resources: ApplicationResourceStatus[]
  images: string[]
  externalURLs: string[]
  reconciledAt?: string
  /** Last successful sync completion time, derived from operation state or history. */
  lastSyncedAt?: string
}

export interface ArgoVersion {
  version: string
  buildDate?: string
  platform?: string
}

export function normalizeHealth(value: string | undefined): HealthStatus {
  return (HEALTH_STATUSES as readonly string[]).includes(value ?? "") ? (value as HealthStatus) : "Unknown"
}

export function normalizeSync(value: string | undefined): SyncStatus {
  return (SYNC_STATUSES as readonly string[]).includes(value ?? "") ? (value as SyncStatus) : "Unknown"
}

export function normalizePhase(value: string | undefined): OperationPhase | undefined {
  return (OPERATION_PHASES as readonly string[]).includes(value ?? "") ? (value as OperationPhase) : undefined
}

/** A sync whose last operation ended in Failed or Error. */
export function isSyncFailed(app: Application): boolean {
  return app.operation?.phase === "Failed" || app.operation?.phase === "Error"
}

/**
 * The deployment before the one currently deployed (`history` is oldest-first;
 * the last entry is the current one). `undefined` with a single entry or no
 * history at all — there is nothing earlier to roll back to, and the
 * currently deployed revision is never itself a rollback target.
 */
export function previousHistoryEntry(app: Application): RevisionHistoryEntry | undefined {
  return app.history.length < 2 ? undefined : app.history[app.history.length - 2]
}

/** Human readable destination (cluster name preferred over URL). */
export function destinationCluster(app: Application): string {
  return app.destination.name || app.destination.server || "-"
}

/** Short (7 char) revision, or the target revision when the synced revision is unknown. */
export function displayRevision(app: Application): string {
  const rev = app.sync.revision ?? app.sync.revisions[0]
  if (rev) return /^[0-9a-f]{40}$/.test(rev) ? rev.slice(0, 7) : rev
  return app.sources[0]?.targetRevision ?? "-"
}

export function sourceTypeLabel(app: Application): string {
  if (app.multiSource) return "Multi-source"
  return app.sources[0]?.type ?? "Unknown"
}

export interface ApplicationSummary {
  total: number
  health: Record<HealthStatus, number>
  sync: Record<SyncStatus, number>
  syncFailed: number
  operationRunning: number
}

export function summarizeApplications(apps: readonly Application[]): ApplicationSummary {
  const health = Object.fromEntries(HEALTH_STATUSES.map((s) => [s, 0])) as Record<HealthStatus, number>
  const sync = Object.fromEntries(SYNC_STATUSES.map((s) => [s, 0])) as Record<SyncStatus, number>
  let syncFailed = 0
  let operationRunning = 0
  for (const app of apps) {
    health[app.health.status]++
    sync[app.sync.status]++
    if (isSyncFailed(app)) syncFailed++
    if (app.operation?.phase === "Running" || app.operation?.phase === "Terminating") operationRunning++
  }
  return { total: apps.length, health, sync, syncFailed, operationRunning }
}
