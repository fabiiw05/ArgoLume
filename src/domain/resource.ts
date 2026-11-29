import type { HealthStatus, SyncStatus } from "./application.ts"

/**
 * Domain model for Argo CD's resource tree, managed resources, events and
 * pod logs. No React, no I/O — pure types plus the pure tree builder in
 * `resource-tree.ts`.
 */

export interface ResourceRef {
  group?: string
  version?: string
  kind: string
  name: string
  namespace?: string
  uid?: string
}

export interface ResourceInfoItem {
  name: string
  value: string
}

/**
 * A node from `GET /resource-tree`. The endpoint itself carries no per-node
 * sync status — that only exists on `Application.status.resources[]` — so
 * `syncStatus` defaults to "Unknown" (rendered as no sync column at all)
 * until `mergeResourceStatuses` (in `resource-tree.ts`) fills it in for the
 * resources Argo CD actually tracks sync for. Resources it does not track
 * (pods, replicasets) stay "Unknown" rather than being annotated.
 */
export interface ResourceNode extends ResourceRef {
  parentRefs: ResourceRef[]
  health?: { status: HealthStatus; message?: string }
  syncStatus: SyncStatus
  requiresPruning?: boolean
  createdAt?: string
  images: string[]
  info: ResourceInfoItem[]
}

/** An item from `GET /managed-resources`. */
export interface ManagedResource {
  group?: string
  kind?: string
  namespace?: string
  name?: string
  liveState?: string
  targetState?: string
  normalizedLiveState?: string
  predictedLiveState?: string
  /** Deprecated by Argo CD in favor of normalized/predicted state; kept for the Diff tab fallback. */
  diff?: string
  hook: boolean
  modified: boolean
}

export interface ArgoEvent {
  type: string
  reason: string
  message?: string
  count: number
  firstTimestamp?: string
  lastTimestamp?: string
  involvedObject: { kind?: string; name?: string; namespace?: string }
}

export interface LogEntry {
  content: string
  timestamp?: string
  podName?: string
  last: boolean
}

export type RefreshMode = "normal" | "hard"

export interface SyncRequest {
  revision?: string
  revisions?: string[]
  prune?: boolean
  dryRun?: boolean
  /** Maps to `strategy.apply.force`. */
  force?: boolean
  resources?: { group?: string; kind: string; name: string; namespace?: string }[]
  syncOptions?: string[]
  appNamespace?: string
}

export interface RollbackRequest {
  /** `RevisionHistoryEntry.id`; sent to the API as an integer. */
  id: string
  prune?: boolean
  dryRun?: boolean
}

export interface AutoSyncUpdate {
  enabled: boolean
  prune?: boolean
  selfHeal?: boolean
}

export interface LogQuery {
  podName?: string
  container?: string
  group?: string
  kind?: string
  resourceName?: string
  namespace?: string
  follow?: boolean
  tailLines?: number
  sinceSeconds?: number
  previous?: boolean
  appNamespace?: string
}
