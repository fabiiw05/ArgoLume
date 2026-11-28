import {
  type Application,
  type ApplicationSource,
  type ArgoVersion,
  normalizeHealth,
  normalizePhase,
  normalizeSync,
  type SourceType,
} from "../domain/application.ts"
import type { ApiApplication, ApiApplicationSource, ApiVersion } from "./schemas.ts"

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
  const history = (status.history ?? []).map((h) => ({
    id: String(h.id ?? ""),
    revision: h.revision ?? h.revisions?.[0] ?? "",
    deployedAt: h.deployedAt,
  }))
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
    images: status.summary?.images ?? [],
    externalURLs: status.summary?.externalURLs ?? [],
    reconciledAt: status.reconciledAt,
    lastSyncedAt: (phase === "Succeeded" ? op?.finishedAt : undefined) ?? lastHistory?.deployedAt,
  }
}

export function toVersion(raw: ApiVersion): ArgoVersion {
  return { version: raw.Version ?? "unknown", buildDate: raw.BuildDate, platform: raw.Platform }
}
