import { type Application, destinationCluster, isSyncFailed } from "./application.ts"

/**
 * Pure filtering and sorting for the application list.
 *
 * Query syntax: free text terms match name/project/namespace/cluster
 * (case-insensitive substring); qualifiers narrow by field:
 *   health:degraded  sync:outofsync  project:obs  ns:grafana
 *   cluster:prod     auto:on|off     op:failed|running   label:team=sre
 * Prefix a term with `-` to negate it (`-project:default`).
 */

export const QUICK_FILTERS = [
  { id: "all", label: "All", query: "" },
  { id: "out-of-sync", label: "OutOfSync", query: "sync:outofsync" },
  { id: "degraded", label: "Degraded", query: "health:degraded" },
  { id: "progressing", label: "Progressing", query: "health:progressing" },
  { id: "unhealthy", label: "Not Healthy", query: "-health:healthy" },
  { id: "sync-failed", label: "Sync Failed", query: "op:failed" },
] as const

export type QuickFilterId = (typeof QUICK_FILTERS)[number]["id"]

export interface FilterTerm {
  field?: string
  value: string
  negate: boolean
}

export function parseQuery(query: string): FilterTerm[] {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const negate = token.startsWith("-") && token.length > 1
      const body = negate ? token.slice(1) : token
      const idx = body.indexOf(":")
      if (idx > 0)
        return { field: body.slice(0, idx).toLowerCase(), value: body.slice(idx + 1).toLowerCase(), negate }
      return { value: body.toLowerCase(), negate }
    })
}

function includes(haystack: string | undefined, needle: string): boolean {
  return (haystack ?? "").toLowerCase().includes(needle)
}

function matchTerm(app: Application, term: FilterTerm): boolean {
  const v = term.value
  switch (term.field) {
    case undefined:
      return (
        includes(app.name, v) ||
        includes(app.project, v) ||
        includes(app.destination.namespace, v) ||
        includes(destinationCluster(app), v)
      )
    case "health":
      return app.health.status.toLowerCase().startsWith(v)
    case "sync":
      return app.sync.status.toLowerCase().startsWith(v)
    case "project":
    case "proj":
      return includes(app.project, v)
    case "ns":
    case "namespace":
      return includes(app.destination.namespace, v)
    case "appns":
      return includes(app.namespace, v)
    case "cluster":
    case "dest":
      return includes(destinationCluster(app), v) || includes(app.destination.server, v)
    case "name":
      return includes(app.name, v)
    case "repo":
      return app.sources.some((s) => includes(s.repoURL, v))
    case "auto": {
      const on = ["on", "true", "yes", "enabled"].includes(v)
      return app.autoSync.enabled === on
    }
    case "op":
      if (v === "failed") return isSyncFailed(app)
      return (app.operation?.phase ?? "").toLowerCase().startsWith(v)
    case "label": {
      const [k, val] = v.split("=")
      return Object.entries(app.labels).some(
        ([lk, lv]) => lk.toLowerCase() === k && (val === undefined || lv.toLowerCase() === val),
      )
    }
    default:
      // Unknown qualifier: treat the whole token as free text.
      return includes(app.name, `${term.field}:${v}`)
  }
}

export function filterApplications(apps: readonly Application[], query: string): Application[] {
  const terms = parseQuery(query)
  // No active filter: skip the copy. Callers only read this array or pass
  // it on to another filter/sort step, which copies before mutating.
  if (terms.length === 0) return apps as Application[]
  return apps.filter((app) => terms.every((t) => matchTerm(app, t) !== t.negate))
}

export const SORT_KEYS = [
  "name",
  "project",
  "health",
  "sync",
  "namespace",
  "cluster",
  "lastSync",
  "age",
] as const
export type SortKey = (typeof SORT_KEYS)[number]

export interface SortState {
  key: SortKey
  descending: boolean
}

/** Most problematic first when sorting ascending by status. */
const HEALTH_RANK: Record<string, number> = {
  Degraded: 0,
  Missing: 1,
  Unknown: 2,
  Progressing: 3,
  Suspended: 4,
  Healthy: 5,
}
const SYNC_RANK: Record<string, number> = { OutOfSync: 0, Unknown: 1, Synced: 2 }

function time(value: string | undefined): number {
  const t = value ? Date.parse(value) : Number.NaN
  return Number.isNaN(t) ? 0 : t
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })

function compare(a: Application, b: Application, key: SortKey): number {
  switch (key) {
    case "name":
      return collator.compare(a.name, b.name)
    case "project":
      return collator.compare(a.project, b.project)
    case "namespace":
      return collator.compare(a.destination.namespace ?? "", b.destination.namespace ?? "")
    case "cluster":
      return collator.compare(destinationCluster(a), destinationCluster(b))
    case "health":
      return (HEALTH_RANK[a.health.status] ?? 9) - (HEALTH_RANK[b.health.status] ?? 9)
    case "sync":
      return (SYNC_RANK[a.sync.status] ?? 9) - (SYNC_RANK[b.sync.status] ?? 9)
    case "lastSync":
      // Most recent first.
      return time(b.lastSyncedAt) - time(a.lastSyncedAt)
    case "age":
      // Newest first.
      return time(b.createdAt) - time(a.createdAt)
  }
}

export function sortApplications(apps: readonly Application[], sort: SortState): Application[] {
  const dir = sort.descending ? -1 : 1
  return [...apps].sort((a, b) => {
    const primary = compare(a, b, sort.key) * dir
    // Stable, deterministic tie-breaker.
    return primary !== 0
      ? primary
      : collator.compare(a.name, b.name) || collator.compare(a.namespace, b.namespace)
  })
}
