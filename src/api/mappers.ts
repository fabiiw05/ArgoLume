import {
  type Application,
  type ApplicationResourceStatus,
  type ApplicationSource,
  type ArgoVersion,
  normalizeHealth,
  normalizePhase,
  normalizeSync,
  type SourceType,
} from "../domain/application.ts"
import {
  type ApplicationSet,
  type Cluster,
  GENERATOR_KINDS,
  type GeneratorKind,
  normalizeConnectionStatus,
  type Project,
  type Repository,
} from "../domain/entities.ts"
import type { ArgoEvent, LogEntry, ManagedResource, ResourceNode } from "../domain/resource.ts"
import type { ApplicationWatchEvent, ApplicationWatchEventType } from "./data-source.ts"
import { ArgoApiError } from "./errors.ts"
import type {
  ApiApplication,
  ApiApplicationResourceStatus,
  ApiApplicationSet,
  ApiApplicationSource,
  ApiApplicationWatchEvent,
  ApiAppProject,
  ApiCluster,
  ApiEvent,
  ApiLogEntry,
  ApiRepository,
  ApiResourceDiff,
  ApiResourceNode,
  ApiResourceRef,
  ApiVersion,
} from "./schemas.ts"

const WATCH_EVENT_TYPES = new Set<ApplicationWatchEventType>(["ADDED", "MODIFIED", "DELETED"])

function watchEventType(value: string | undefined): ApplicationWatchEventType {
  return WATCH_EVENT_TYPES.has(value as ApplicationWatchEventType)
    ? (value as ApplicationWatchEventType)
    : "UNKNOWN"
}

function sourceType(source: ApiApplicationSource, reported?: string): SourceType {
  if (source.helm || source.chart) return "Helm"
  if (source.kustomize) return "Kustomize"
  if (source.plugin) return "Plugin"
  if (source.directory) return "Directory"
  switch (reported) {
    case "Helm":
    case "Kustomize":
    case "Directory":
    case "Plugin":
      return reported
    default:
      return "Unknown"
  }
}

function mapSource(source: ApiApplicationSource, reported?: string): ApplicationSource {
  return {
    repoURL: source.repoURL ?? "",
    path: source.path,
    chart: source.chart,
    targetRevision: source.targetRevision || "HEAD",
    ref: source.ref,
    name: source.name,
    type: sourceType(source, reported),
  }
}

export function toApplication(raw: ApiApplication): Application {
  const spec = raw.spec ?? {}
  const status = raw.status ?? {}
  const multiSource = (spec.sources?.length ?? 0) > 0
  const rawSources = multiSource ? (spec.sources ?? []) : spec.source ? [spec.source] : []
  const sources = rawSources.map((s, i) =>
    mapSource(s, multiSource ? status.sourceTypes?.[i] : (status.sourceType ?? undefined)),
  )
  const automated = spec.syncPolicy?.automated
  // `automated.enabled` was added later; absence means "enabled" when the block exists.
  const autoSyncEnabled = automated ? automated.enabled !== false : false
  const op = status.operationState
  const phase = normalizePhase(op?.phase)
  const history = (status.history ?? []).map((h) => {
    const historyMultiSource = (h.sources?.length ?? 0) > 0
    const historySources = historyMultiSource ? (h.sources ?? []) : h.source ? [h.source] : []
    return {
      id: String(h.id ?? ""),
      revision: h.revision ?? h.revisions?.[0] ?? "",
      revisions: h.revisions,
      deployedAt: h.deployedAt,
      deployStartedAt: h.deployStartedAt,
      sources: historySources.map((s) => mapSource(s)),
    }
  })
  const lastHistory = history.at(-1)
  const namespace = raw.metadata.namespace ?? ""

  return {
    key: `${namespace}/${raw.metadata.name}`,
    name: raw.metadata.name,
    namespace,
    project: spec.project || "default",
    createdAt: raw.metadata.creationTimestamp,
    labels: raw.metadata.labels ?? {},
    health: { status: normalizeHealth(status.health?.status), message: status.health?.message },
    sync: {
      status: normalizeSync(status.sync?.status),
      revision: status.sync?.revision,
      revisions: status.sync?.revisions ?? [],
    },
    operation: phase
      ? {
          phase,
          message: op?.message,
          startedAt: op?.startedAt,
          finishedAt: op?.finishedAt,
          initiatedBy: op?.operation?.initiatedBy?.username,
          automated: op?.operation?.initiatedBy?.automated,
          retryCount: op?.retryCount !== undefined ? Number(op.retryCount) : undefined,
          syncRevision: op?.operation?.sync?.revision,
          syncPrune: op?.operation?.sync?.prune,
          syncDryRun: op?.operation?.sync?.dryRun,
          resultRevision: op?.syncResult?.revision,
          resultRevisions: op?.syncResult?.revisions,
        }
      : undefined,
    destination: {
      server: spec.destination?.server,
      name: spec.destination?.name,
      namespace: spec.destination?.namespace,
    },
    sources,
    multiSource,
    autoSync: {
      enabled: autoSyncEnabled,
      prune: automated?.prune ?? false,
      selfHeal: automated?.selfHeal ?? false,
    },
    syncOptions: spec.syncPolicy?.syncOptions ?? [],
    conditions: (status.conditions ?? []).map((c) => ({
      type: c.type ?? "Unknown",
      message: c.message,
      lastTransitionTime: c.lastTransitionTime,
    })),
    history,
    resources: (status.resources ?? []).map(toApplicationResourceStatus),
    images: status.summary?.images ?? [],
    externalURLs: status.summary?.externalURLs ?? [],
    reconciledAt: status.reconciledAt,
    lastSyncedAt: (phase === "Succeeded" ? op?.finishedAt : undefined) ?? lastHistory?.deployedAt,
  }
}

function toApplicationResourceStatus(raw: ApiApplicationResourceStatus): ApplicationResourceStatus {
  return {
    group: raw.group || undefined,
    version: raw.version || undefined,
    kind: raw.kind || "Unknown",
    namespace: raw.namespace || undefined,
    name: raw.name ?? "",
    syncStatus: normalizeSync(raw.status),
    health: raw.health?.status
      ? { status: normalizeHealth(raw.health.status), message: raw.health.message }
      : undefined,
    hook: raw.hook ?? false,
    requiresPruning: raw.requiresPruning ?? false,
  }
}

export function toVersion(raw: ApiVersion): ArgoVersion {
  return { version: raw.Version ?? "unknown", buildDate: raw.BuildDate, platform: raw.Platform }
}

function mapResourceRef(raw: ApiResourceRef): ResourceNode["parentRefs"][number] {
  return {
    group: raw.group || undefined,
    version: raw.version || undefined,
    kind: raw.kind || "Unknown",
    name: raw.name ?? "",
    namespace: raw.namespace || undefined,
    uid: raw.uid || undefined,
  }
}

/**
 * The resource-tree endpoint carries health but never sync status — that
 * only exists on `Application.status.resources[]` (mapped by
 * `toApplicationResourceStatus`), so `syncStatus` defaults to "Unknown"
 * here; merge the two with `mergeResourceStatuses` in `resource-tree.ts`.
 */
export function toResourceNode(raw: ApiResourceNode): ResourceNode {
  return {
    group: raw.group || undefined,
    version: raw.version || undefined,
    kind: raw.kind || "Unknown",
    name: raw.name ?? "",
    namespace: raw.namespace || undefined,
    uid: raw.uid || undefined,
    parentRefs: (raw.parentRefs ?? []).map(mapResourceRef),
    health: raw.health?.status
      ? { status: normalizeHealth(raw.health.status), message: raw.health.message }
      : undefined,
    syncStatus: "Unknown",
    createdAt: raw.createdAt,
    images: raw.images ?? [],
    info: (raw.info ?? []).map((i) => ({ name: i.name ?? "", value: i.value ?? "" })),
  }
}

export function toManagedResource(raw: ApiResourceDiff): ManagedResource {
  return {
    group: raw.group || undefined,
    kind: raw.kind || undefined,
    namespace: raw.namespace || undefined,
    name: raw.name || undefined,
    liveState: raw.liveState,
    targetState: raw.targetState,
    normalizedLiveState: raw.normalizedLiveState,
    predictedLiveState: raw.predictedLiveState,
    diff: raw.diff,
    hook: raw.hook ?? false,
    modified: raw.modified ?? false,
  }
}

export function toArgoEvent(raw: ApiEvent): ArgoEvent {
  return {
    type: raw.type || "Normal",
    reason: raw.reason || "",
    message: raw.message,
    count: raw.count ?? 1,
    firstTimestamp: raw.firstTimestamp,
    lastTimestamp: raw.lastTimestamp,
    involvedObject: {
      kind: raw.involvedObject?.kind,
      name: raw.involvedObject?.name,
      namespace: raw.involvedObject?.namespace,
    },
  }
}

export function toLogEntry(raw: ApiLogEntry): LogEntry {
  return {
    content: raw.content ?? "",
    timestamp: raw.timeStampStr || raw.timeStamp,
    podName: raw.podName,
    last: raw.last ?? false,
  }
}

function generatorKinds(raw: ApiApplicationSet): GeneratorKind[] {
  const generators = raw.spec?.generators ?? []
  const kinds = new Set<GeneratorKind>()
  for (const g of generators) {
    for (const kind of GENERATOR_KINDS) if (g[kind] !== undefined) kinds.add(kind)
  }
  return [...kinds]
}

export function toApplicationSet(raw: ApiApplicationSet): ApplicationSet {
  const status = raw.status ?? {}
  return {
    name: raw.metadata.name,
    namespace: raw.metadata.namespace ?? "",
    generatorKinds: generatorKinds(raw),
    applications: (status.resources ?? []).map((r) => ({
      name: r.name ?? "",
      namespace: r.namespace || undefined,
      syncStatus: normalizeSync(r.status),
      health: r.health?.status
        ? { status: normalizeHealth(r.health.status), message: r.health.message }
        : undefined,
    })),
    conditions: (status.conditions ?? []).map((c) => ({
      type: c.type || "Unknown",
      status: c.status || "Unknown",
      message: c.message,
      lastTransitionTime: c.lastTransitionTime,
    })),
  }
}

export function toProject(raw: ApiAppProject): Project {
  const spec = raw.spec ?? {}
  return {
    name: raw.metadata.name,
    description: spec.description,
    sourceRepos: spec.sourceRepos ?? [],
    destinations: (spec.destinations ?? []).map((d) => ({
      server: d.server || undefined,
      name: d.name || undefined,
      namespace: d.namespace || undefined,
    })),
    roles: (spec.roles ?? []).map((r) => ({
      name: r.name ?? "",
      description: r.description,
      policies: r.policies ?? [],
      groups: r.groups ?? [],
    })),
  }
}

export function toCluster(raw: ApiCluster): Cluster {
  // The top-level `connectionState` is the current one; `info.connectionState` mirrors it on some versions.
  const connection = raw.connectionState ?? raw.info?.connectionState
  return {
    server: raw.server ?? "",
    name: raw.name || raw.server || "",
    connectionStatus: normalizeConnectionStatus(connection?.status),
    connectionMessage: connection?.message,
    serverVersion: raw.info?.serverVersion || raw.serverVersion || undefined,
    namespaces: raw.namespaces ?? [],
  }
}

function repositoryType(raw: ApiRepository): Repository["type"] {
  if (raw.enableOCI) return "oci"
  return raw.type === "helm" ? "helm" : "git"
}

/** True if any credential field is set. The values themselves never enter the domain type. */
function hasCredentials(raw: ApiRepository): boolean {
  return Boolean(
    raw.username ||
      raw.password ||
      raw.sshPrivateKey ||
      raw.bearerToken ||
      raw.tlsClientCertData ||
      raw.githubAppPrivateKey ||
      raw.azureServicePrincipalClientSecret ||
      raw.gcpServiceAccountKey ||
      raw.inheritedCreds,
  )
}

export function toRepository(raw: ApiRepository): Repository {
  return {
    repo: raw.repo ?? "",
    type: repositoryType(raw),
    connectionStatus: normalizeConnectionStatus(raw.connectionState?.status),
    connectionMessage: raw.connectionState?.message,
    hasCredentials: hasCredentials(raw),
  }
}

/** Throws (via Zod) upstream if `application` is missing; a watch event without one is malformed. */
export function toApplicationWatchEvent(raw: ApiApplicationWatchEvent): ApplicationWatchEvent {
  if (!raw.application) throw new ArgoApiError("invalid-response", "watch event missing application")
  return {
    type: watchEventType(raw.type),
    application: toApplication(raw.application),
    resourceVersion: raw.application.metadata.resourceVersion,
  }
}
