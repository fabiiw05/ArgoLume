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
import type { ResourceTreeNode } from "../domain/resource-tree.ts"

export interface ApplicationRef {
  name: string
  /** Namespace of the Application resource (sent as `appNamespace`). */
  namespace?: string
}

export interface ListApplicationsOptions {
  /** Restrict to one Application namespace (Apps-in-any-namespace). */
  appNamespace?: string
  projects?: string[]
  selector?: string
}

export interface WatchApplicationsOptions extends ListApplicationsOptions {
  /** Resume a dropped watch from this `resourceVersion` instead of replaying everything. */
  resourceVersion?: string
}

export type ApplicationWatchEventType = "ADDED" | "MODIFIED" | "DELETED" | "UNKNOWN"

export interface ApplicationWatchEvent {
  type: ApplicationWatchEventType
  application: Application
  /** `application.metadata.resourceVersion`, used to detect out-of-order delivery and to resume. */
  resourceVersion?: string
}

/**
 * Read/write boundary between the application layer and an Argo CD instance.
 * Implemented by the HTTP client and by the in-memory demo backend.
 */
export interface ArgoDataSource {
  readonly contextName: string
  readonly readOnly: boolean
  readonly kind: "http" | "mock"
  /** Base URL used for links to the Argo CD Web UI, if any. */
  readonly webUrl?: string
  getVersion(signal?: AbortSignal): Promise<ArgoVersion>
  listApplications(options?: ListApplicationsOptions, signal?: AbortSignal): Promise<Application[]>
  getApplication(ref: ApplicationRef, signal?: AbortSignal): Promise<Application>
  /** Explicit user action only; never call this from a polling path. */
  syncApplication(ref: ApplicationRef, request: SyncRequest, signal?: AbortSignal): Promise<Application>
  /** Explicit user action only; never call this from a polling path. */
  refreshApplication(ref: ApplicationRef, mode: RefreshMode, signal?: AbortSignal): Promise<Application>
  /** Does not check auto-sync; the command layer refuses before calling this (see `operations.ts`). */
  rollbackApplication(
    ref: ApplicationRef,
    request: RollbackRequest,
    signal?: AbortSignal,
  ): Promise<Application>
  /** Spec change, not an operation: no tracked operation results from this. */
  setAutoSync(ref: ApplicationRef, update: AutoSyncUpdate, signal?: AbortSignal): Promise<Application>
  getResourceTree(ref: ApplicationRef, signal?: AbortSignal): Promise<ResourceTreeNode[]>
  getManagedResources(ref: ApplicationRef, signal?: AbortSignal): Promise<ManagedResource[]>
  getApplicationEvents(ref: ApplicationRef, signal?: AbortSignal): Promise<ArgoEvent[]>
  streamLogs(ref: ApplicationRef, query: LogQuery, signal?: AbortSignal): AsyncIterable<LogEntry>
  /** `GET /api/v1/stream/applications` — never sends `refresh`; a read like any other. */
  watchApplications(
    options?: WatchApplicationsOptions,
    signal?: AbortSignal,
  ): AsyncIterable<ApplicationWatchEvent>
  listApplicationSets(signal?: AbortSignal): Promise<ApplicationSet[]>
  listProjects(signal?: AbortSignal): Promise<Project[]>
  listClusters(signal?: AbortSignal): Promise<Cluster[]>
  listRepositories(signal?: AbortSignal): Promise<Repository[]>
}
