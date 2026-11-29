import type { Segment, Segments } from "../../components/text/line.tsx"
import { clipSegments } from "../../components/text/line.tsx"
import type { ApplicationResourceStatus } from "../../domain/application.ts"
import type { ResourceRef } from "../../domain/resource.ts"
import type { FlatResourceRow, ResourceTreeNode } from "../../domain/resource-tree.ts"
import { countDescendants, resourceKey, resourceStatusKey } from "../../domain/resource-tree.ts"
import { HEALTH_COLOR, type IconSet, labelWithIcon, SYNC_COLOR } from "../../themes/icons.ts"

/**
 * Indentation guide (`├─ `, `└─ `, `│  `) for each row, derived from
 * depth/lastSibling in the pre-order given by `flattenResourceTree`. Root
 * rows (depth 0) carry no guide — there is no parent column to branch from.
 */
export function treeGuides(rows: readonly FlatResourceRow[]): string[] {
  const stack: boolean[] = []
  return rows.map((row) => {
    if (row.depth === 0) {
      stack.length = 0
      return ""
    }
    stack.length = row.depth - 1
    const prefix = stack.map((isLast) => (isLast ? "   " : "│  ")).join("")
    stack[row.depth - 1] = row.lastSibling
    return prefix + (row.lastSibling ? "└─ " : "├─ ")
  })
}

/** Resource count hidden below each collapsed node, keyed by `resourceKey`. */
export function descendantCountMap(roots: readonly ResourceTreeNode[]): Map<string, number> {
  const map = new Map<string, number>()
  function visit(nodes: readonly ResourceTreeNode[]): void {
    for (const tree of nodes) {
      map.set(resourceKey(tree.node), countDescendants(tree))
      visit(tree.children)
    }
  }
  visit(roots)
  return map
}

/** Expands every node with children for the first `levels` depths (default 2). */
export function defaultExpanded(roots: readonly ResourceTreeNode[], levels = 2): Set<string> {
  const set = new Set<string>()
  function visit(nodes: readonly ResourceTreeNode[], depth: number): void {
    if (depth >= levels) return
    for (const tree of nodes) {
      if (tree.children.length === 0) continue
      set.add(resourceKey(tree.node))
      visit(tree.children, depth + 1)
    }
  }
  visit(roots, 0)
  return set
}

/** Moves the selection by `delta` rows, clamped to the list; falls back to the first row. */
export function moveResourceSelection(
  rows: readonly FlatResourceRow[],
  currentKey: string | undefined,
  delta: number,
): string | undefined {
  if (rows.length === 0) return undefined
  const currentIndex = currentKey ? rows.findIndex((r) => resourceKey(r.node) === currentKey) : -1
  const base = currentIndex === -1 ? 0 : currentIndex
  const next = Math.max(0, Math.min(rows.length - 1, base + delta))
  const row = rows[next]
  return row ? resourceKey(row.node) : undefined
}

/**
 * Resources Argo CD actually tracks sync for — the same set
 * `mergeResourceStatuses` matches against. Only these are individually
 * syncable; pods, replicasets and other live children are not.
 */
export function managedResourceKeySet(statuses: readonly ApplicationResourceStatus[]): Set<string> {
  return new Set(statuses.map(resourceStatusKey))
}

export interface SelectableResource {
  ref: ResourceRef
  /** `resourceKey` of the resolved node, for toggling it in a selection `Set`. */
  key: string
  /** True when `startKey` itself was not individually syncable and this is its resolved managed ancestor. */
  resolvedFromChild: boolean
}

/**
 * Resolves a selection request to the resource Argo CD can actually sync:
 * the node itself if it is managed (appears in `status.resources[]`),
 * otherwise its nearest managed ancestor (a Pod resolves to its Deployment,
 * for example). Returns `undefined` when neither the node nor any ancestor
 * is managed, or a parent reference is missing from `rows` (e.g. collapsed
 * out of view). `rows` only needs to contain the node and its ancestors,
 * which `flattenResourceTree` always keeps visible together with any
 * visible descendant.
 */
export function resolveSelectableResource(
  rows: readonly FlatResourceRow[],
  managedKeys: ReadonlySet<string>,
  startKey: string,
): SelectableResource | undefined {
  const byKey = new Map(rows.map((r) => [resourceKey(r.node), r.node]))
  let current = byKey.get(startKey)
  let resolvedFromChild = false
  const visited = new Set<string>()
  while (current) {
    if (managedKeys.has(resourceStatusKey(current))) {
      return {
        ref: {
          group: current.group,
          kind: current.kind,
          name: current.name,
          namespace: current.namespace,
        },
        key: resourceKey(current),
        resolvedFromChild,
      }
    }
    const key = resourceKey(current)
    if (visited.has(key)) return undefined
    visited.add(key)
    const parentRef = current.parentRefs[0]
    if (!parentRef) return undefined
    current = byKey.get(resourceKey(parentRef))
    resolvedFromChild = true
  }
  return undefined
}

/** Builds the `SyncRequest.resources` list for a selection of resolved (already-managed) keys. */
export function resourcesFromSelection(
  rows: readonly FlatResourceRow[],
  selection: ReadonlySet<string>,
): ResourceRef[] {
  const byKey = new Map(rows.map((r) => [resourceKey(r.node), r.node]))
  const refs: ResourceRef[] = []
  for (const key of selection) {
    const node = byKey.get(key)
    if (!node) continue
    refs.push({ group: node.group, kind: node.kind, name: node.name, namespace: node.namespace })
  }
  return refs
}

/** Expand/collapse marker, fixed width so rows with and without children stay aligned. */
const EXPANDED_MARKER = "[-]"
const COLLAPSED_MARKER = "[+]"
const LEAF_MARKER = "   "

export interface ResourceRowOptions {
  counts?: ReadonlyMap<string, number>
  /** Namespace shared by the whole tree (typically the app's destination namespace); omitted when it matches. */
  namespace?: string
  /**
   * Selective-sync selection, keyed by `resourceKey`. When given, every row
   * gets a leading checkbox-like marker: `[x]`/`[ ]` for a resource Argo CD
   * can sync individually, or a dim `· ` for one that cannot be (it is not
   * in `managedKeys`) — selecting it resolves to its managed ancestor
   * instead (see `resolveSelectableResource`), so its own marker never
   * toggles.
   */
  selection?: ReadonlySet<string>
  managedKeys?: ReadonlySet<string>
}

export function resourceRowSegments(
  row: FlatResourceRow,
  guide: string,
  icons: IconSet,
  options: ResourceRowOptions = {},
): Segments {
  const marker = row.hasChildren ? (row.expanded ? EXPANDED_MARKER : COLLAPSED_MARKER) : LEAF_MARKER
  const health = row.node.health?.status
  const healthSeg: Segment = health
    ? { text: labelWithIcon(icons.health[health], health), fg: HEALTH_COLOR[health] }
    : { text: "-", fg: "muted" }
  const sync = row.node.syncStatus
  const syncSeg: Segment | undefined =
    sync !== "Unknown" ? { text: labelWithIcon(icons.sync[sync], sync), fg: SYNC_COLOR[sync] } : undefined
  const hidden = !row.expanded && row.hasChildren ? options.counts?.get(resourceKey(row.node)) : undefined
  const segments: Segments = []
  if (options.selection) {
    const managed = options.managedKeys?.has(resourceStatusKey(row.node)) ?? false
    segments.push(
      managed
        ? {
            text: options.selection.has(resourceKey(row.node)) ? "[x] " : "[ ] ",
            fg: "warning",
            bold: true,
          }
        : { text: "·   ", fg: "muted" },
    )
  }
  segments.push(
    { text: `${guide}${marker} `, fg: "muted" },
    { text: `${row.node.kind}/${row.node.name}`, bold: true },
  )
  if (row.node.namespace && row.node.namespace !== options.namespace)
    segments.push({ text: `  ${row.node.namespace}`, fg: "secondary" })
  if (hidden) segments.push({ text: `  (+${hidden})`, fg: "muted" })
  segments.push({ text: "  " }, healthSeg)
  if (syncSeg) segments.push({ text: "  " }, syncSeg)
  if (row.node.requiresPruning) segments.push({ text: "  needs pruning", fg: "warning" })
  return segments
}

export interface ResourceTreeLinesOptions {
  width?: number
  counts?: ReadonlyMap<string, number>
  /** Namespace shared by the whole tree; resources in it no longer repeat it on every row. */
  namespace?: string
  selection?: ReadonlySet<string>
  managedKeys?: ReadonlySet<string>
}

/** One rendered line per row, in the order given by `flattenResourceTree`. */
export function resourceTreeLines(
  rows: readonly FlatResourceRow[],
  icons: IconSet,
  options: ResourceTreeLinesOptions = {},
): Segments[] {
  if (rows.length === 0) return [[{ text: "No resources", fg: "muted" }]]
  const guides = treeGuides(rows)
  return rows.map((row, i) => {
    const segments = resourceRowSegments(row, guides[i] ?? "", icons, {
      counts: options.counts,
      namespace: options.namespace,
      selection: options.selection,
      managedKeys: options.managedKeys,
    })
    return options.width === undefined ? segments : clipSegments(segments, options.width)
  })
}
