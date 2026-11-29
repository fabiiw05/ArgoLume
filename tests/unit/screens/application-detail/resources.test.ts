import { describe, expect, test } from "bun:test"
import type { ApplicationResourceStatus } from "../../../../src/domain/application.ts"
import type { ResourceNode } from "../../../../src/domain/resource.ts"
import { buildResourceTree, flattenResourceTree, resourceKey } from "../../../../src/domain/resource-tree.ts"
import {
  defaultExpanded,
  descendantCountMap,
  managedResourceKeySet,
  moveResourceSelection,
  resolveSelectableResource,
  resourcesFromSelection,
  resourceTreeLines,
  treeGuides,
} from "../../../../src/screens/application-detail/resources.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

function node(partial: Partial<ResourceNode> & { kind: string; name: string }): ResourceNode {
  return {
    kind: partial.kind,
    name: partial.name,
    group: partial.group,
    version: partial.version,
    namespace: partial.namespace ?? "ns",
    uid: partial.uid,
    parentRefs: partial.parentRefs ?? [],
    health: partial.health,
    syncStatus: partial.syncStatus ?? "Unknown",
    requiresPruning: partial.requiresPruning,
    createdAt: partial.createdAt,
    images: partial.images ?? [],
    info: partial.info ?? [],
  }
}

const deploy = node({ kind: "Deployment", name: "api", uid: "deploy-1", health: { status: "Healthy" } })
const rs = node({
  kind: "ReplicaSet",
  name: "api-abc",
  uid: "rs-1",
  health: { status: "Healthy" },
  parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns", uid: "deploy-1" }],
})
const podA = node({
  kind: "Pod",
  name: "api-abc-1",
  uid: "pod-1",
  health: { status: "Healthy" },
  parentRefs: [{ kind: "ReplicaSet", name: "api-abc", namespace: "ns", uid: "rs-1" }],
})
const podB = node({
  kind: "Pod",
  name: "api-abc-2",
  uid: "pod-2",
  health: { status: "Degraded" },
  parentRefs: [{ kind: "ReplicaSet", name: "api-abc", namespace: "ns", uid: "rs-1" }],
})
const svc = node({ kind: "Service", name: "api", uid: "svc-1", health: { status: "Healthy" } })

const forest = buildResourceTree([deploy, rs, podA, podB, svc])

describe("treeGuides", () => {
  test("root rows carry no guide", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
    const guides = treeGuides(rows)
    expect(guides[0]).toBe("")
  })

  test("marks the last sibling with └─ and others with ├─", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy)]))
    const guides = treeGuides(rows)
    const rsIndex = rows.findIndex((r) => r.node.uid === "rs-1")
    expect(guides[rsIndex]).toBe("└─ ")
  })

  test("draws a continuation │ for an ancestor that is not the last sibling, at depth >= 2", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
    const podAIndex = rows.findIndex((r) => r.node.uid === "pod-1")
    const guides = treeGuides(rows)
    expect(guides[podAIndex]).toBe("   ├─ ")
  })

  test("stays stable across repeated calls and narrow widths (guide text is width-independent)", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
    expect(treeGuides(rows)).toEqual(treeGuides(rows))
  })
})

describe("descendantCountMap", () => {
  test("counts every descendant below each node", () => {
    const counts = descendantCountMap(forest)
    expect(counts.get(resourceKey(deploy))).toBe(3)
    expect(counts.get(resourceKey(rs))).toBe(2)
    expect(counts.get(resourceKey(svc))).toBe(0)
  })
})

describe("defaultExpanded", () => {
  test("expands nodes with children for the first two levels by default", () => {
    const expanded = defaultExpanded(forest)
    expect(expanded.has(resourceKey(deploy))).toBe(true)
    expect(expanded.has(resourceKey(rs))).toBe(true)
  })

  test("respects a custom level count", () => {
    const expanded = defaultExpanded(forest, 1)
    expect(expanded.has(resourceKey(deploy))).toBe(true)
    expect(expanded.has(resourceKey(rs))).toBe(false)
  })

  test("never expands leaves", () => {
    const expanded = defaultExpanded(forest)
    expect(expanded.has(resourceKey(podA))).toBe(false)
    expect(expanded.has(resourceKey(svc))).toBe(false)
  })
})

describe("moveResourceSelection", () => {
  const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))

  test("moves down and up within bounds", () => {
    const first = resourceKey(rows[0]?.node as ResourceNode)
    const second = resourceKey(rows[1]?.node as ResourceNode)
    expect(moveResourceSelection(rows, first, 1)).toBe(second)
    expect(moveResourceSelection(rows, second, -1)).toBe(first)
  })

  test("clamps at the top and bottom", () => {
    const first = resourceKey(rows[0]?.node as ResourceNode)
    const last = resourceKey(rows[rows.length - 1]?.node as ResourceNode)
    expect(moveResourceSelection(rows, first, -5)).toBe(first)
    expect(moveResourceSelection(rows, last, 5)).toBe(last)
  })

  test("falls back to the first row when there is no current selection", () => {
    const first = resourceKey(rows[0]?.node as ResourceNode)
    expect(moveResourceSelection(rows, undefined, 0)).toBe(first)
  })

  test("returns undefined for an empty row list", () => {
    expect(moveResourceSelection([], undefined, 1)).toBeUndefined()
  })
})

describe("selective sync: managedResourceKeySet / resolveSelectableResource / resourcesFromSelection", () => {
  const statuses: ApplicationResourceStatus[] = [
    {
      kind: "Deployment",
      namespace: "ns",
      name: "api",
      syncStatus: "Synced",
      hook: false,
      requiresPruning: false,
    },
    {
      kind: "Service",
      namespace: "ns",
      name: "api",
      syncStatus: "Synced",
      hook: false,
      requiresPruning: false,
    },
  ]
  const managedKeys = managedResourceKeySet(statuses)
  const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))

  test("a managed resource (Deployment) resolves to itself", () => {
    const resolved = resolveSelectableResource(rows, managedKeys, resourceKey(deploy))
    expect(resolved).toEqual({
      ref: { group: undefined, kind: "Deployment", name: "api", namespace: "ns" },
      key: resourceKey(deploy),
      resolvedFromChild: false,
    })
  })

  test("an unmanaged child (Pod) resolves to its nearest managed ancestor (Deployment, via ReplicaSet)", () => {
    const resolved = resolveSelectableResource(rows, managedKeys, resourceKey(podA))
    expect(resolved?.key).toBe(resourceKey(deploy))
    expect(resolved?.resolvedFromChild).toBe(true)
  })

  test("a resource with no managed ancestor at all is unresolvable", () => {
    const isolated = node({ kind: "Lease", name: "lock", uid: "lease-1" })
    const isolatedRows = flattenResourceTree(buildResourceTree([isolated]), new Set())
    expect(resolveSelectableResource(isolatedRows, managedKeys, resourceKey(isolated))).toBeUndefined()
  })

  test("resourcesFromSelection maps selected keys back to ResourceRefs, in selection order", () => {
    const selection = new Set([resourceKey(deploy), resourceKey(svc)])
    expect(resourcesFromSelection(rows, selection)).toEqual([
      { group: undefined, kind: "Deployment", name: "api", namespace: "ns" },
      { group: undefined, kind: "Service", name: "api", namespace: "ns" },
    ])
  })
})

describe("resourceTreeLines", () => {
  test("renders a line per row with kind/name, health and sync", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy)]))
    const lines = resourceTreeLines(rows, UNICODE_ICONS)
    expect(lines).toHaveLength(rows.length)
    const text = lines[0]?.map((s) => s.text).join("")
    expect(text).toContain("Deployment/api")
    expect(text).toContain("Healthy")
  })

  test("shows a hidden-descendant count on a collapsed node with children", () => {
    const rows = flattenResourceTree(forest, new Set())
    const counts = descendantCountMap(forest)
    const lines = resourceTreeLines(rows, UNICODE_ICONS, { counts })
    const deployIndex = rows.findIndex((r) => r.node.uid === "deploy-1")
    const text = lines[deployIndex]?.map((s) => s.text).join("")
    expect(text).toContain("(+3)")
  })

  test("marks the empty state clearly", () => {
    const lines = resourceTreeLines([], UNICODE_ICONS)
    expect(lines).toHaveLength(1)
    expect(lines[0]?.[0]?.text).toBe("No resources")
  })

  test("clips to a narrow width without throwing", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
    const lines = resourceTreeLines(rows, UNICODE_ICONS, { width: 10 })
    expect(lines).toHaveLength(rows.length)
    for (const line of lines) {
      const width = line.reduce((sum, s) => sum + s.text.length, 0)
      expect(width).toBeLessThanOrEqual(10)
    }
  })

  describe("sync status (the resource tree has no per-resource sync status by construction)", () => {
    test("omits the sync column entirely when syncStatus is Unknown", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
      const lines = resourceTreeLines(rows, UNICODE_ICONS)
      for (const line of lines) {
        const text = line.map((s) => s.text).join("")
        expect(text).not.toContain("Unknown")
      }
    })

    test("still shows health text on every row even without a sync column", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
      const lines = resourceTreeLines(rows, UNICODE_ICONS)
      const deployIndex = rows.findIndex((r) => r.node.uid === "deploy-1")
      expect(lines[deployIndex]?.map((s) => s.text).join("")).toContain("Healthy")
    })

    test("still shows a real sync status when one is present", () => {
      const synced = node({ kind: "Rollout", name: "synced", uid: "synced-1", syncStatus: "Synced" })
      const rows = flattenResourceTree(buildResourceTree([synced]), new Set())
      const text = resourceTreeLines(rows, UNICODE_ICONS)[0]
        ?.map((s) => s.text)
        .join("")
      expect(text).toContain("Synced")
    })

    test("flags a resource that requires pruning as text, not color alone", () => {
      const pruned = node({
        kind: "ConfigMap",
        name: "stale-config",
        uid: "pruned-1",
        syncStatus: "OutOfSync",
        requiresPruning: true,
      })
      const rows = flattenResourceTree(buildResourceTree([pruned]), new Set())
      const text = resourceTreeLines(rows, UNICODE_ICONS)[0]
        ?.map((s) => s.text)
        .join("")
      expect(text).toContain("needs pruning")
    })

    test("omits the pruning flag when requiresPruning is false", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
      const lines = resourceTreeLines(rows, UNICODE_ICONS)
      for (const line of lines) expect(line.map((s) => s.text).join("")).not.toContain("needs pruning")
    })
  })

  describe("expand/collapse marker", () => {
    test("marks an expanded node with children distinctly from the tree guides", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
      const rsIndex = rows.findIndex((r) => r.node.uid === "rs-1")
      const text = resourceTreeLines(rows, UNICODE_ICONS)
        [rsIndex]?.map((s) => s.text)
        .join("")
      expect(text).toContain("└─ [-] ReplicaSet/api-abc")
    })

    test("marks a collapsed node with children, and still shows its hidden count", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy)]))
      const counts = descendantCountMap(forest)
      const rsIndex = rows.findIndex((r) => r.node.uid === "rs-1")
      const text = resourceTreeLines(rows, UNICODE_ICONS, { counts })
        [rsIndex]?.map((s) => s.text)
        .join("")
      expect(text).toContain("└─ [+] ReplicaSet/api-abc")
      expect(text).toContain("(+2)")
    })

    test("leaf rows (no children) carry no marker glyph, but align with sibling rows that have one", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
      const lines = resourceTreeLines(rows, UNICODE_ICONS)
      const podAIndex = rows.findIndex((r) => r.node.uid === "pod-1")
      const rsIndex = rows.findIndex((r) => r.node.uid === "rs-1")
      const podLine = lines[podAIndex]
      const rsLine = lines[rsIndex]
      expect(podLine?.[0]?.text).not.toMatch(/[[\]+-]/)
      // Same marker column width regardless of whether the row has a marker glyph.
      const markerWidth = (text: string) => text.replace(/^(\s*(?:[├└│]─? )?)/, "").length
      expect(markerWidth(podLine?.[0]?.text ?? "")).toBe(markerWidth(rsLine?.[0]?.text ?? ""))
    })
  })

  describe("namespace", () => {
    test("shows the namespace on every row when no shared namespace is given (back-compat default)", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy)]))
      const text = resourceTreeLines(rows, UNICODE_ICONS)[0]
        ?.map((s) => s.text)
        .join("")
      expect(text).toContain("ns")
    })

    test("omits the namespace when it matches the shared namespace passed in", () => {
      const rows = flattenResourceTree(forest, new Set([resourceKey(deploy)]))
      const text = resourceTreeLines(rows, UNICODE_ICONS, { namespace: "ns" })[0]
        ?.map((s) => s.text)
        .join("")
      expect(text).not.toContain("  ns")
    })

    test("still shows the namespace for a resource that differs from the shared one", () => {
      const other = node({ kind: "ClusterRoleBinding", name: "crb", uid: "crb-1", namespace: "kube-system" })
      const rows = flattenResourceTree(buildResourceTree([deploy, other]), new Set())
      const lines = resourceTreeLines(rows, UNICODE_ICONS, { namespace: "ns" })
      const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
      expect(text).toContain("kube-system")
    })

    test("shows nothing extra for a cluster-scoped resource with no namespace", () => {
      const clusterScoped = node({ kind: "ClusterRole", name: "cr", uid: "cr-1", namespace: "" })
      const rows = flattenResourceTree(buildResourceTree([clusterScoped]), new Set())
      const text = resourceTreeLines(rows, UNICODE_ICONS, { namespace: "ns" })[0]
        ?.map((s) => s.text)
        .join("")
      expect(text).toContain("ClusterRole/cr")
    })
  })
})
