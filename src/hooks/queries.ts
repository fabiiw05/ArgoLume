import { environmentManager } from "@tanstack/query-core"
import { type Query, QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ApplicationRef } from "../api/data-source.ts"
import { ArgoApiError, isArgoApiError } from "../api/errors.ts"
import { assertWritable } from "../commands/guard.ts"
import type { Application, ArgoVersion } from "../domain/application.ts"
import type { ApplicationSet, Cluster, Project, Repository } from "../domain/entities.ts"
import type {
  ArgoEvent,
  AutoSyncUpdate,
  ManagedResource,
  RefreshMode,
  RollbackRequest,
  SyncRequest,
} from "../domain/resource.ts"
import type { ResourceTreeNode } from "../domain/resource-tree.ts"
import { useServices } from "./services.tsx"
import { useApplicationWatch, type WatchRecoveryDecision, type WatchStatus } from "./use-application-watch.ts"

export const MAX_BACKOFF_MS = 5 * 60_000
/** Floor for the fast poll used while a sync operation is in flight. */
export const OPERATION_POLL_FLOOR_MS = 2_000

/**
 * Query keys are always namespaced by context so data from different Argo CD
 * instances can never be mixed up in the cache.
 */
export const queryKeys = {
  context: (context: string) => ["ctx", context] as const,
  version: (context: string) => ["ctx", context, "version"] as const,
  applications: (context: string) => ["ctx", context, "applications"] as const,
  application: (context: string, ref: ApplicationRef) =>
    ["ctx", context, "application", ref.namespace ?? "", ref.name] as const,
  resourceTree: (context: string, ref: ApplicationRef) =>
    ["ctx", context, "resource-tree", ref.namespace ?? "", ref.name] as const,
  managedResources: (context: string, ref: ApplicationRef) =>
    ["ctx", context, "managed-resources", ref.namespace ?? "", ref.name] as const,
  events: (context: string, ref: ApplicationRef) =>
    ["ctx", context, "events", ref.namespace ?? "", ref.name] as const,
  applicationSets: (context: string) => ["ctx", context, "applicationsets"] as const,
  projects: (context: string) => ["ctx", context, "projects"] as const,
  clusters: (context: string) => ["ctx", context, "clusters"] as const,
  repositories: (context: string) => ["ctx", context, "repositories"] as const,
}

/**
 * TanStack Query decides it runs on a server when `window` is missing, and a
 * "server" never schedules `refetchInterval`. Bun has no `window`, so without
 * this override no polling would ever fire. ArgoLume is a long-running
 * interactive process, so the browser-like behaviour is the correct one.
 */
export function enableLiveRefetch(): void {
  environmentManager.setIsServer(() => false)
}

export function createQueryClient(options: { retryDelayMs?: number } = {}): QueryClient {
  enableLiveRefetch()
  return new QueryClient({
    defaultOptions: {
      queries: {
        // No browser focus / online events in a terminal.
        networkMode: "always",
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        // Polling handles recovery; one quick retry smooths over blips.
        retry: (failureCount, error) => failureCount < 1 && (!isArgoApiError(error) || error.retryable),
        retryDelay: options.retryDelayMs ?? 1_000,
        gcTime: 10 * 60_000,
      },
    },
  })
}

/** Polling interval with exponential backoff while the endpoint is failing. */
export function pollInterval(baseMs: number, failureCount: number, error: unknown): number {
  if (failureCount <= 0) return baseMs
  // Auth / permission problems will not fix themselves quickly.
  const floor = isArgoApiError(error) && !error.retryable ? 60_000 : baseMs
  return Math.min(MAX_BACKOFF_MS, Math.max(floor, baseMs * 2 ** Math.min(failureCount, 10)))
}

function backoff<T>(baseMs: number) {
  return (query: Query<T, Error, T, readonly unknown[]>) =>
    pollInterval(baseMs, query.state.fetchFailureCount, query.state.error)
}

/** How many consecutive watch failures are tolerated before giving up on it for this mount. */
const MAX_WATCH_RETRIES_BEFORE_FALLBACK = 3

/**
 * Reconnect/backoff/fallback policy for the applications watch, reusing
 * `pollInterval`'s backoff. Non-retryable errors (auth/permission) and
 * exhausted retries both resolve to `"fallback"`, so interval polling can
 * take over instead of a watch stuck retrying in a tight loop.
 */
export function decideWatchRecovery(
  consecutiveFailures: number,
  error: unknown,
  baseIntervalMs: number,
): WatchRecoveryDecision {
  const fatal = error instanceof ArgoApiError && !error.retryable
  if (fatal || consecutiveFailures + 1 >= MAX_WATCH_RETRIES_BEFORE_FALLBACK) return { kind: "fallback" }
  return { kind: "reconnect", delayMs: pollInterval(baseIntervalMs, consecutiveFailures + 1, error) }
}

export function useVersionQuery(contextName: string) {
  const { contexts } = useServices()
  return useQuery<ArgoVersion, Error>({
    queryKey: queryKeys.version(contextName),
    queryFn: ({ signal }) => contexts.dataSource(contextName).getVersion(signal),
    staleTime: 5 * 60_000,
    refetchInterval: backoff<ArgoVersion>(5 * 60_000),
  })
}

/**
 * With `refresh.strategy: "watch"`, `useApplicationWatch` drives updates
 * through the cache directly and interval polling stands down, resuming
 * only once the watch reports `"fallback"` (non-retryable error or
 * exhausted retries) so the screen is never left silently stale. With the
 * default `"poll"` strategy nothing changes. The returned query gains a
 * `watch` field that `connectionStatus` reads to keep the header honest.
 */
export function useApplicationsQuery(contextName: string) {
  const { contexts, config } = useServices()
  const info = contexts.get(contextName)
  const listOptions = { appNamespace: info?.appNamespace, projects: info?.projects }
  const watchEnabled = config.refresh.strategy === "watch"
  const watch = useApplicationWatch(contextName, listOptions, {
    enabled: watchEnabled,
    listKey: queryKeys.applications(contextName),
    applicationKey: (ref) => queryKeys.application(contextName, ref),
    decide: (consecutiveFailures, error) =>
      decideWatchRecovery(consecutiveFailures, error, config.refresh.interval),
  })
  const pollingActive = !watchEnabled || watch.phase === "fallback"
  const query = useQuery<Application[], Error>({
    queryKey: queryKeys.applications(contextName),
    queryFn: ({ signal }) => contexts.dataSource(contextName).listApplications(listOptions, signal),
    refetchInterval: pollingActive ? backoff<Application[]>(config.refresh.interval) : false,
  })
  return Object.assign(query, { watch })
}

export function useApplicationQuery(contextName: string, ref: ApplicationRef, placeholder?: Application) {
  const { contexts, config } = useServices()
  return useQuery<Application, Error>({
    queryKey: queryKeys.application(contextName, ref),
    queryFn: ({ signal }) => contexts.dataSource(contextName).getApplication(ref, signal),
    placeholderData: placeholder,
    refetchInterval: backoff<Application>(config.refresh.interval),
  })
}

/**
 * Fast poll of the single application, used while a sync operation is in
 * flight. Shares the application query's cache entry, so this just adds a
 * tighter `refetchInterval` on top while `enabled`. Never sends `refresh`.
 */
export function useOperationQuery(
  contextName: string,
  ref: ApplicationRef,
  options: { enabled: boolean; intervalMs?: number },
) {
  const { contexts } = useServices()
  const baseMs = Math.max(OPERATION_POLL_FLOOR_MS, options.intervalMs ?? OPERATION_POLL_FLOOR_MS)
  return useQuery<Application, Error>({
    queryKey: queryKeys.application(contextName, ref),
    queryFn: ({ signal }) => contexts.dataSource(contextName).getApplication(ref, signal),
    enabled: options.enabled,
    refetchInterval: backoff<Application>(baseMs),
  })
}

export function useResourceTreeQuery(
  contextName: string,
  ref: ApplicationRef,
  options: { enabled?: boolean } = {},
) {
  const { contexts, config } = useServices()
  return useQuery<ResourceTreeNode[], Error>({
    queryKey: queryKeys.resourceTree(contextName, ref),
    queryFn: ({ signal }) => contexts.dataSource(contextName).getResourceTree(ref, signal),
    enabled: options.enabled ?? false,
    refetchInterval: backoff<ResourceTreeNode[]>(config.refresh.interval),
  })
}

export function useManagedResourcesQuery(
  contextName: string,
  ref: ApplicationRef,
  options: { enabled?: boolean } = {},
) {
  const { contexts, config } = useServices()
  return useQuery<ManagedResource[], Error>({
    queryKey: queryKeys.managedResources(contextName, ref),
    queryFn: ({ signal }) => contexts.dataSource(contextName).getManagedResources(ref, signal),
    enabled: options.enabled ?? false,
    staleTime: 60_000,
    refetchInterval: backoff<ManagedResource[]>(Math.max(config.refresh.interval * 4, 60_000)),
  })
}

export function useApplicationEventsQuery(
  contextName: string,
  ref: ApplicationRef,
  options: { enabled?: boolean } = {},
) {
  const { contexts, config } = useServices()
  return useQuery<ArgoEvent[], Error>({
    queryKey: queryKeys.events(contextName, ref),
    queryFn: ({ signal }) => contexts.dataSource(contextName).getApplicationEvents(ref, signal),
    enabled: options.enabled ?? false,
    staleTime: 30_000,
    refetchInterval: backoff<ArgoEvent[]>(Math.max(config.refresh.interval * 2, 30_000)),
  })
}

/**
 * ApplicationSets, Projects, Clusters and Repositories — only fetched while
 * their screen is open (`enabled`), reached via the view switcher (`v`).
 * These lists are small and change rarely, so polling is slow and capped.
 */
export function useApplicationSetsQuery(contextName: string, options: { enabled?: boolean } = {}) {
  const { contexts, config } = useServices()
  const enabled = options.enabled ?? false
  return useQuery<ApplicationSet[], Error>({
    queryKey: queryKeys.applicationSets(contextName),
    queryFn: ({ signal }) => contexts.dataSource(contextName).listApplicationSets(signal),
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled
      ? backoff<ApplicationSet[]>(Math.max(config.refresh.interval * 2, 30_000))
      : false,
  })
}

export function useProjectsQuery(contextName: string, options: { enabled?: boolean } = {}) {
  const { contexts, config } = useServices()
  const enabled = options.enabled ?? false
  return useQuery<Project[], Error>({
    queryKey: queryKeys.projects(contextName),
    queryFn: ({ signal }) => contexts.dataSource(contextName).listProjects(signal),
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled ? backoff<Project[]>(Math.max(config.refresh.interval * 2, 30_000)) : false,
  })
}

export function useClustersQuery(contextName: string, options: { enabled?: boolean } = {}) {
  const { contexts, config } = useServices()
  const enabled = options.enabled ?? false
  return useQuery<Cluster[], Error>({
    queryKey: queryKeys.clusters(contextName),
    queryFn: ({ signal }) => contexts.dataSource(contextName).listClusters(signal),
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled ? backoff<Cluster[]>(Math.max(config.refresh.interval * 2, 30_000)) : false,
  })
}

export function useRepositoriesQuery(contextName: string, options: { enabled?: boolean } = {}) {
  const { contexts, config } = useServices()
  const enabled = options.enabled ?? false
  return useQuery<Repository[], Error>({
    queryKey: queryKeys.repositories(contextName),
    queryFn: ({ signal }) => contexts.dataSource(contextName).listRepositories(signal),
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled ? backoff<Repository[]>(Math.max(config.refresh.interval * 2, 30_000)) : false,
  })
}

/** Guarded by `commands/guard.ts` before ever touching the data source. */
export function useSyncMutation(contextName: string) {
  const { contexts } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ ref, request }: { ref: ApplicationRef; request: SyncRequest }) => {
      assertWritable(contexts.get(contextName), "Sync")
      return contexts.dataSource(contextName).syncApplication(ref, request)
    },
    onSettled: (_data, _error, variables) => {
      if (!variables) return
      queryClient.invalidateQueries({ queryKey: queryKeys.application(contextName, variables.ref) })
      queryClient.invalidateQueries({ queryKey: queryKeys.applications(contextName) })
    },
  })
}

/** Guarded by `commands/guard.ts` before ever touching the data source. */
export function useRefreshMutation(contextName: string) {
  const { contexts } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ ref, mode }: { ref: ApplicationRef; mode: RefreshMode }) => {
      assertWritable(contexts.get(contextName), mode === "hard" ? "Hard refresh" : "Refresh")
      return contexts.dataSource(contextName).refreshApplication(ref, mode)
    },
    onSettled: (_data, _error, variables) => {
      if (!variables) return
      queryClient.invalidateQueries({ queryKey: queryKeys.application(contextName, variables.ref) })
      queryClient.invalidateQueries({ queryKey: queryKeys.applications(contextName) })
    },
  })
}

/** Guarded by `commands/guard.ts` before ever touching the data source. */
export function useRollbackMutation(contextName: string) {
  const { contexts } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ ref, request }: { ref: ApplicationRef; request: RollbackRequest }) => {
      assertWritable(contexts.get(contextName), "Rollback")
      return contexts.dataSource(contextName).rollbackApplication(ref, request)
    },
    onSettled: (_data, _error, variables) => {
      if (!variables) return
      queryClient.invalidateQueries({ queryKey: queryKeys.application(contextName, variables.ref) })
      queryClient.invalidateQueries({ queryKey: queryKeys.applications(contextName) })
    },
  })
}

/** Guarded by `commands/guard.ts` before ever touching the data source. A spec change, not a tracked operation. */
export function useAutoSyncMutation(contextName: string) {
  const { contexts } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ ref, update }: { ref: ApplicationRef; update: AutoSyncUpdate }) => {
      assertWritable(contexts.get(contextName), "Change auto-sync policy")
      return contexts.dataSource(contextName).setAutoSync(ref, update)
    },
    onSettled: (_data, _error, variables) => {
      if (!variables) return
      queryClient.invalidateQueries({ queryKey: queryKeys.application(contextName, variables.ref) })
      queryClient.invalidateQueries({ queryKey: queryKeys.applications(contextName) })
    },
  })
}

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "error"

export interface ConnectionStatus {
  state: ConnectionState
  /** Data is shown but is older than expected or the last refresh failed. */
  stale: boolean
  error?: Error
  lastUpdatedAt?: number
  nextRetryMs?: number
  /** Present only when `refresh.strategy` is "watch"; `"fallback"` means polling has taken over. */
  watch?: WatchStatus["phase"]
}

export function connectionStatus(
  query: {
    status: "pending" | "error" | "success"
    error: Error | null
    dataUpdatedAt: number
    failureCount: number
    isFetching: boolean
    data?: unknown
    watch?: WatchStatus
  },
  baseIntervalMs: number,
  now = Date.now(),
): ConnectionStatus {
  const watch = query.watch?.phase
  const lastUpdatedAt = query.dataUpdatedAt || undefined
  const error = query.error ?? undefined
  if (query.status === "pending" && !error) return { state: "connecting", stale: false, watch }
  if (error) {
    const fatal = error instanceof ArgoApiError && !error.retryable
    return {
      state: fatal ? "error" : "reconnecting",
      stale: query.data !== undefined,
      error,
      lastUpdatedAt,
      nextRetryMs: pollInterval(baseIntervalMs, Math.max(1, query.failureCount), error),
      watch,
    }
  }
  // An actively streaming watch is current by construction: idle is not stale.
  if (watch === "streaming") return { state: "connected", stale: false, lastUpdatedAt, watch }
  const stale = lastUpdatedAt !== undefined && now - lastUpdatedAt > baseIntervalMs * 3
  return { state: "connected", stale, lastUpdatedAt, watch }
}
