import type { Application, ArgoVersion } from "../domain/application.ts"
import type {
  ArgoEvent,
  LogEntry,
  LogQuery,
  ManagedResource,
  RefreshMode,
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
  getResourceTree(ref: ApplicationRef, signal?: AbortSignal): Promise<ResourceTreeNode[]>
  getManagedResources(ref: ApplicationRef, signal?: AbortSignal): Promise<ManagedResource[]>
  getApplicationEvents(ref: ApplicationRef, signal?: AbortSignal): Promise<ArgoEvent[]>
  streamLogs(ref: ApplicationRef, query: LogQuery, signal?: AbortSignal): AsyncIterable<LogEntry>
}
