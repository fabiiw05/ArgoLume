import type { Application, ArgoVersion } from "../domain/application.ts"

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
}
