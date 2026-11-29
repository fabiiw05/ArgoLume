import type { ApplicationResourceStatus, HealthStatus } from "./application.ts"
import type { ResourceNode, ResourceRef } from "./resource.ts"

/**
 * Pure forest builder for Argo CD's resource tree. No I/O, no React.
 */

export interface ResourceTreeNode {
  node: ResourceNode
  children: ResourceTreeNode[]
}

export interface FlatResourceRow {
  node: ResourceNode
  depth: number
  hasChildren: boolean
  expanded: boolean
  lastSibling: boolean
}

/** Stable identity for a resource, used as the map/set key everywhere in this module. */
export function resourceKey(ref: ResourceRef): string {
  return ref.uid || `${ref.group ?? ""}/${ref.kind}/${ref.namespace ?? ""}/${ref.name}`
}

function sortKey(node: ResourceNode): string {
  return `${node.kind}\u0000${node.name}\u0000${resourceKey(node)}`
}

/**
 * Builds a forest from a flat node list using `parentRefs`. Orphans and
 * references to unknown parents become roots. Self-references and cycles
 * are broken deterministically (first encountered, in kind/name order) so
 * recursion always terminates. Duplicate uids collapse to one node (first
 * occurrence wins).
 */
export function buildResourceTree(nodes: readonly ResourceNode[]): ResourceTreeNode[] {
  const byKey = new Map<string, ResourceNode>()
  for (const node of nodes) {
    const key = resourceKey(node)
    if (!byKey.has(key)) byKey.set(key, node)
  }

  const childrenOf = new Map<string, string[]>()
  const hasValidParent = new Set<string>()
  for (const [key, node] of byKey) {
    for (const ref of node.parentRefs) {
      const parentKey = resourceKey(ref)
      if (parentKey === key) continue // self-reference
      if (!byKey.has(parentKey)) continue // unknown parent: treated as a root instead
      hasValidParent.add(key)
      const siblings = childrenOf.get(parentKey) ?? []
      siblings.push(key)
      childrenOf.set(parentKey, siblings)
    }
  }
  for (const siblings of childrenOf.values()) {
    siblings.sort((a, b) => {
      const an = byKey.get(a)
      const bn = byKey.get(b)
      if (!an || !bn) return 0
      return sortKey(an) < sortKey(bn) ? -1 : 1
    })
  }

  const reached = new Set<string>()
  function build(key: string, visiting: ReadonlySet<string>): ResourceTreeNode {
    reached.add(key)
    const node = byKey.get(key) as ResourceNode
    const nextVisiting = new Set(visiting)
    nextVisiting.add(key)
    const children = (childrenOf.get(key) ?? [])
      .filter((childKey) => !visiting.has(childKey))
      .map((childKey) => build(childKey, nextVisiting))
    return { node, children }
  }

  // True roots (no valid parent) are promoted first, in kind/name order; any
  // node left unreached afterwards is part of an isolated cycle and becomes
  // an extra root, also in kind/name order.
  const ordered = [...byKey.keys()].sort((a, b) => {
    const aNode = byKey.get(a) as ResourceNode
    const bNode = byKey.get(b) as ResourceNode
    const aIsRoot = hasValidParent.has(a) ? 1 : 0
    const bIsRoot = hasValidParent.has(b) ? 1 : 0
    if (aIsRoot !== bIsRoot) return aIsRoot - bIsRoot
    return sortKey(aNode) < sortKey(bNode) ? -1 : 1
  })

  const roots: ResourceTreeNode[] = []
  for (const key of ordered) {
    if (reached.has(key)) continue
    roots.push(build(key, new Set()))
  }
  return roots
}

/** Flattens a forest into rows a table/list can render directly. */
export function flattenResourceTree(
  roots: readonly ResourceTreeNode[],
  expanded: ReadonlySet<string>,
): FlatResourceRow[] {
  const rows: FlatResourceRow[] = []
  function visit(list: readonly ResourceTreeNode[], depth: number): void {
    list.forEach((tree, index) => {
      const hasChildren = tree.children.length > 0
      const isExpanded = hasChildren && expanded.has(resourceKey(tree.node))
      rows.push({
        node: tree.node,
        depth,
        hasChildren,
        expanded: isExpanded,
        lastSibling: index === list.length - 1,
      })
      if (isExpanded) visit(tree.children, depth + 1)
    })
  }
  visit(roots, 0)
  return rows
}

export function countDescendants(tree: ResourceTreeNode): number {
  let count = tree.children.length
  for (const child of tree.children) count += countDescendants(child)
  return count
}

const HEALTH_SEVERITY: Record<HealthStatus, number> = {
  Healthy: 0,
  Suspended: 1,
  Progressing: 2,
  Unknown: 3,
  Missing: 4,
  Degraded: 5,
}

/** Worst health status found in the node itself or any descendant. */
export function worstHealth(tree: ResourceTreeNode): HealthStatus {
  let worst: HealthStatus = tree.node.health?.status ?? "Unknown"
  for (const child of tree.children) {
    const childWorst = worstHealth(child)
    if (HEALTH_SEVERITY[childWorst] > HEALTH_SEVERITY[worst]) worst = childWorst
  }
  return worst
}

/**
 * Identity shared by a resource-tree node and a `status.resources[]` entry
 * — no `uid` on either side here. Exported so UI code (selective sync) can
 * tell whether a tree node is one of the resources Argo CD actually syncs,
 * the same way `mergeResourceStatuses` does.
 */
export function resourceStatusKey(ref: {
  group?: string
  kind: string
  namespace?: string
  name: string
}): string {
  return `${ref.group ?? ""}/${ref.kind}/${ref.namespace ?? ""}/${ref.name}`
}

/**
 * Merges per-resource sync status from `Application.status.resources[]`
 * into a resource tree already built from `/resource-tree`, matched by
 * `(group, kind, namespace, name)` since status entries carry no `uid`.
 * Nodes with no match (pods, replicasets — children rather than managed
 * resources) are returned unchanged, keeping their default "Unknown"
 * `syncStatus` (which the Resources tab renders as no sync column), instead
 * of being annotated with a status Argo CD never reported for them.
 */
export function mergeResourceStatuses(
  roots: readonly ResourceTreeNode[],
  statuses: readonly ApplicationResourceStatus[],
): ResourceTreeNode[] {
  const byKey = new Map<string, ApplicationResourceStatus>()
  for (const status of statuses) byKey.set(resourceStatusKey(status), status)

  function visit(tree: ResourceTreeNode): ResourceTreeNode {
    const status = byKey.get(resourceStatusKey(tree.node))
    const node = status
      ? { ...tree.node, syncStatus: status.syncStatus, requiresPruning: status.requiresPruning }
      : tree.node
    return { node, children: tree.children.map(visit) }
  }
  return roots.map(visit)
}
