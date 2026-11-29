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
import { getApplication, listApplications } from "./applications.ts"
import { listApplicationSets } from "./applicationsets.ts"
import type { ArgoHttpClient } from "./client.ts"
import { listClusters } from "./clusters.ts"
import type {
  ApplicationRef,
  ApplicationWatchEvent,
  ArgoDataSource,
  ListApplicationsOptions,
  WatchApplicationsOptions,
} from "./data-source.ts"
import { getApplicationEvents } from "./events.ts"
import { streamLogs } from "./logs.ts"
import { refreshApplication, rollbackApplication, setAutoSync, syncApplication } from "./operations.ts"
import { listProjects } from "./projects.ts"
import { listRepositories } from "./repositories.ts"
import { getManagedResources, getResourceTree } from "./resources.ts"
import { getVersion } from "./version.ts"
import { watchApplications } from "./watch.ts"

export class HttpArgoDataSource implements ArgoDataSource {
  readonly kind = "http" as const

  constructor(private readonly client: ArgoHttpClient) {}

  get contextName(): string {
    return this.client.contextName
  }

  get readOnly(): boolean {
    return this.client.readOnly
  }

  get webUrl(): string {
    return this.client.baseUrl
  }

  getVersion(signal?: AbortSignal): Promise<ArgoVersion> {
    return getVersion(this.client, signal)
  }

  listApplications(options?: ListApplicationsOptions, signal?: AbortSignal): Promise<Application[]> {
    return listApplications(this.client, options, signal)
  }

  getApplication(ref: ApplicationRef, signal?: AbortSignal): Promise<Application> {
    return getApplication(this.client, ref, signal)
  }

  syncApplication(ref: ApplicationRef, request: SyncRequest, signal?: AbortSignal): Promise<Application> {
    return syncApplication(this.client, ref, request, signal)
  }

  refreshApplication(ref: ApplicationRef, mode: RefreshMode, signal?: AbortSignal): Promise<Application> {
    return refreshApplication(this.client, ref, mode, signal)
  }

  rollbackApplication(
    ref: ApplicationRef,
    request: RollbackRequest,
    signal?: AbortSignal,
  ): Promise<Application> {
    return rollbackApplication(this.client, ref, request, signal)
  }

  setAutoSync(ref: ApplicationRef, update: AutoSyncUpdate, signal?: AbortSignal): Promise<Application> {
    return setAutoSync(this.client, ref, update, signal)
  }

  getResourceTree(ref: ApplicationRef, signal?: AbortSignal): Promise<ResourceTreeNode[]> {
    return getResourceTree(this.client, ref, signal)
  }

  getManagedResources(ref: ApplicationRef, signal?: AbortSignal): Promise<ManagedResource[]> {
    return getManagedResources(this.client, ref, signal)
  }

  getApplicationEvents(ref: ApplicationRef, signal?: AbortSignal): Promise<ArgoEvent[]> {
    return getApplicationEvents(this.client, ref, signal)
  }

  streamLogs(ref: ApplicationRef, query: LogQuery, signal?: AbortSignal): AsyncIterable<LogEntry> {
    return streamLogs(this.client, ref, query, signal)
  }

  watchApplications(
    options?: WatchApplicationsOptions,
    signal?: AbortSignal,
  ): AsyncIterable<ApplicationWatchEvent> {
    return watchApplications(this.client, options, signal)
  }

  listApplicationSets(signal?: AbortSignal): Promise<ApplicationSet[]> {
    return listApplicationSets(this.client, signal)
  }

  listProjects(signal?: AbortSignal): Promise<Project[]> {
    return listProjects(this.client, signal)
  }

  listClusters(signal?: AbortSignal): Promise<Cluster[]> {
    return listClusters(this.client, signal)
  }

  listRepositories(signal?: AbortSignal): Promise<Repository[]> {
    return listRepositories(this.client, signal)
  }
}
