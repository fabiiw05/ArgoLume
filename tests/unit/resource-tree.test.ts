import { describe, expect, test } from "bun:test"
import type { ResourceNode } from "../../src/domain/resource.ts"
import {
  buildResourceTree,
  countDescendants,
  flattenResourceTree,
  resourceKey,
  worstHealth,
} from "../../src/domain/resource-tree.ts"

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
    createdAt: partial.createdAt,
    images: partial.images ?? [],
    info: partial.info ?? [],
  }
}

describe("buildResourceTree", () => {
  test("nests children under their parent", () => {
    const deploy = node({ kind: "Deployment", name: "api", uid: "deploy-1" })
    const rs = node({
      kind: "ReplicaSet",
      name: "api-abc",
      uid: "rs-1",
      parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns", uid: "deploy-1" }],
    })
    const pod = node({
      kind: "Pod",
      name: "api-abc-1",
      uid: "pod-1",
      parentRefs: [{ kind: "ReplicaSet", name: "api-abc", namespace: "ns", uid: "rs-1" }],
    })

    const forest = buildResourceTree([pod, deploy, rs])
    expect(forest).toHaveLength(1)
    expect(forest[0]?.node.name).toBe("api")
    expect(forest[0]?.children[0]?.node.name).toBe("api-abc")
    expect(forest[0]?.children[0]?.children[0]?.node.name).toBe("api-abc-1")
  })

  test("orders roots and siblings by kind then name", () => {
    const b = node({ kind: "Service", name: "b", uid: "b" })
    const a = node({ kind: "ConfigMap", name: "a", uid: "a" })
    const forest = buildResourceTree([b, a])
    expect(forest.map((t) => t.node.kind)).toEqual(["ConfigMap", "Service"])
  })

  test("promotes orphans and unknown parent references to roots", () => {
    const orphan = node({ kind: "Pod", name: "orphan", uid: "orphan" })
    const unknownParent = node({
      kind: "Pod",
      name: "stray",
      uid: "stray",
      parentRefs: [{ kind: "ReplicaSet", name: "ghost", namespace: "ns", uid: "ghost" }],
    })
    const forest = buildResourceTree([orphan, unknownParent])
    expect(forest).toHaveLength(2)
    expect(forest.every((t) => t.children.length === 0)).toBe(true)
  })

  test("ignores a self-reference without infinite recursion", () => {
    const selfRef = node({
      kind: "Pod",
      name: "loopy",
      uid: "loopy",
      parentRefs: [{ kind: "Pod", name: "loopy", namespace: "ns", uid: "loopy" }],
    })
    const forest = buildResourceTree([selfRef])
    expect(forest).toHaveLength(1)
    expect(forest[0]?.children).toEqual([])
  })

  test("breaks a two-node cycle deterministically without infinite recursion", () => {
    const a = node({
      kind: "A",
      name: "a",
      uid: "a",
      parentRefs: [{ kind: "B", name: "b", namespace: "ns", uid: "b" }],
    })
    const b = node({
      kind: "B",
      name: "b",
      uid: "b",
      parentRefs: [{ kind: "A", name: "a", namespace: "ns", uid: "a" }],
    })
    const forest = buildResourceTree([a, b])
    // Exactly one of the two becomes the (deterministic) root, the other its only child.
    expect(forest).toHaveLength(1)
    expect(forest[0]?.node.name).toBe("a")
    expect(forest[0]?.children).toHaveLength(1)
    expect(forest[0]?.children[0]?.node.name).toBe("b")
    expect(forest[0]?.children[0]?.children).toEqual([])
  })

  test("tolerates duplicate uids by keeping the first occurrence", () => {
    const first = node({ kind: "Pod", name: "first-copy", uid: "dup" })
    const second = node({ kind: "Pod", name: "second-copy", uid: "dup" })
    const forest = buildResourceTree([first, second])
    expect(forest).toHaveLength(1)
    expect(forest[0]?.node.name).toBe("first-copy")
  })

  test("falls back to a composite key when uid is missing", () => {
    const deploy = node({ kind: "Deployment", name: "api" })
    const pod = node({
      kind: "Pod",
      name: "api-1",
      parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns" }],
    })
    const forest = buildResourceTree([deploy, pod])
    expect(forest).toHaveLength(1)
    expect(forest[0]?.children[0]?.node.name).toBe("api-1")
  })
})

describe("flattenResourceTree", () => {
  const deploy = node({ kind: "Deployment", name: "api", uid: "deploy-1" })
  const rs = node({
    kind: "ReplicaSet",
    name: "api-abc",
    uid: "rs-1",
    parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns", uid: "deploy-1" }],
  })
  const podA = node({
    kind: "Pod",
    name: "api-abc-1",
    uid: "pod-1",
    parentRefs: [{ kind: "ReplicaSet", name: "api-abc", namespace: "ns", uid: "rs-1" }],
  })
  const podB = node({
    kind: "Pod",
    name: "api-abc-2",
    uid: "pod-2",
    parentRefs: [{ kind: "ReplicaSet", name: "api-abc", namespace: "ns", uid: "rs-1" }],
  })
  const forest = buildResourceTree([deploy, rs, podA, podB])

  test("collapsed roots show no descendants", () => {
    const rows = flattenResourceTree(forest, new Set())
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ depth: 0, hasChildren: true, expanded: false, lastSibling: true })
  })

  test("expanding a node reveals its children with correct depth and lastSibling", () => {
    const rows = flattenResourceTree(forest, new Set([resourceKey(deploy), resourceKey(rs)]))
    expect(rows.map((r) => r.node.name)).toEqual(["api", "api-abc", "api-abc-1", "api-abc-2"])
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2, 2])
    expect(rows.at(-2)?.lastSibling).toBe(false)
    expect(rows.at(-1)?.lastSibling).toBe(true)
  })
})

describe("countDescendants / worstHealth", () => {
  test("counts every node below, and rolls up the worst health in the subtree", () => {
    const deploy = node({ kind: "Deployment", name: "api", uid: "deploy-1", health: { status: "Healthy" } })
    const rs = node({
      kind: "ReplicaSet",
      name: "api-abc",
      uid: "rs-1",
      health: { status: "Healthy" },
      parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns", uid: "deploy-1" }],
    })
    const pod = node({
      kind: "Pod",
      name: "api-abc-1",
      uid: "pod-1",
      health: { status: "Degraded" },
      parentRefs: [{ kind: "ReplicaSet", name: "api-abc", namespace: "ns", uid: "rs-1" }],
    })
    const forest = buildResourceTree([deploy, rs, pod])
    const root = forest[0]
    if (!root) throw new Error("expected a root")
    expect(countDescendants(root)).toBe(2)
    expect(worstHealth(root)).toBe("Degraded")
  })
})
