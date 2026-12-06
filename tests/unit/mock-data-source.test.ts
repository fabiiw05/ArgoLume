import { describe, expect, test } from "bun:test"
import { ArgoApiError } from "../../src/api/errors.ts"
import { mergeResourceStatuses } from "../../src/domain/resource-tree.ts"
import { MockArgoDataSource } from "../../src/mock/mock-data-source.ts"

function source(overrides: Partial<ConstructorParameters<typeof MockArgoDataSource>[0]> = {}) {
  return new MockArgoDataSource({
    contextName: "demo",
    readOnly: false,
    count: 20,
    seed: 11,
    environment: "dev",
    latencyMs: 0,
    ...overrides,
  })
}

describe("MockArgoDataSource.syncApplication", () => {
  test("goes Running then settles to Succeeded after a few polls, ending Synced/Healthy", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const healthyApp = apps.find(
      (a) => a.health.status !== "Degraded" && a.sync.status !== "Unknown" && a.conditions.length === 0,
    )
    if (!healthyApp) throw new Error("expected at least one app without pre-existing failure conditions")
    const ref = { name: healthyApp.name, namespace: healthyApp.namespace }

    const synced = await ds.syncApplication(ref, { revision: "main", prune: true })
    expect(synced.operation?.phase).toBe("Running")
    expect(synced.health.status).toBe("Progressing")

    let latest = await ds.getApplication(ref)
    expect(latest.operation?.phase).toBe("Running")
    latest = await ds.getApplication(ref)
    expect(latest.operation?.phase).toBe("Running")
    latest = await ds.getApplication(ref)

    expect(latest.operation?.phase).toBe("Succeeded")
    expect(latest.health.status).toBe("Healthy")
    expect(latest.sync.status).toBe("Synced")
  })

  test("is blocked before any state change in a read-only context", async () => {
    const ds = source({ readOnly: true })
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const before = await ds.getApplication(ref)
    const error = (await ds.syncApplication(ref, {}).catch((e) => e)) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("read-only")
    const after = await ds.getApplication(ref)
    expect(after).toEqual(before)
  })
})

describe("MockArgoDataSource.refreshApplication", () => {
  test("updates reconciledAt without touching health or sync", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const before = await ds.getApplication(ref)
    const refreshed = await ds.refreshApplication(ref, "hard")
    expect(refreshed.health).toEqual(before.health)
    expect(refreshed.sync.status).toBe(before.sync.status)
    expect(refreshed.reconciledAt).not.toBe(before.reconciledAt)
  })
})

describe("MockArgoDataSource.rollbackApplication", () => {
  test("rolls back to the given history entry's revision and tracks like a sync", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const app = apps.find((a) => a.history.length >= 2)
    if (!app) throw new Error("expected an app with at least two history entries")
    const ref = { name: app.name, namespace: app.namespace }
    const target = app.history.at(-2)
    if (!target) throw new Error("expected a previous history entry")

    const result = await ds.rollbackApplication(ref, { id: target.id })
    expect(result.operation?.phase).toBe("Running")
    expect(result.operation?.syncRevision).toBe(target.revision)
    expect(result.health.status).toBe("Progressing")

    let latest = await ds.getApplication(ref)
    latest = await ds.getApplication(ref)
    latest = await ds.getApplication(ref)
    expect(latest.operation?.phase).toBe("Succeeded")
  })

  test("rejects an unknown history id", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const error = (await ds.rollbackApplication(ref, { id: "not-a-real-id" }).catch((e) => e)) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("not-found")
  })

  test("is blocked before any state change in a read-only context", async () => {
    const ds = source({ readOnly: true })
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const before = await ds.getApplication(ref)
    const error = (await ds.rollbackApplication(ref, { id: "0" }).catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("read-only")
    const after = await ds.getApplication(ref)
    expect(after).toEqual(before)
  })
})

describe("MockArgoDataSource.setAutoSync", () => {
  test("enabling sets enabled/prune/selfHeal; the app list reflects it immediately", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const updated = await ds.setAutoSync(ref, { enabled: true, prune: true, selfHeal: false })
    expect(updated.autoSync).toEqual({ enabled: true, prune: true, selfHeal: false })
    const [reread] = await ds.listApplications()
    expect(reread?.autoSync.enabled).toBe(true)
  })

  test("disabling clears the automated block entirely", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    await ds.setAutoSync(ref, { enabled: true, prune: true, selfHeal: true })
    const updated = await ds.setAutoSync(ref, { enabled: false })
    expect(updated.autoSync.enabled).toBe(false)
  })

  test("is blocked before any state change in a read-only context", async () => {
    const ds = source({ readOnly: true })
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const before = await ds.getApplication(ref)
    const error = (await ds.setAutoSync(ref, { enabled: true }).catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("read-only")
    const after = await ds.getApplication(ref)
    expect(after).toEqual(before)
  })
})

describe("MockArgoDataSource.getResourceTree", () => {
  test("is stable for a given app across repeated calls, and has a Deployment root with pods underneath", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const first = await ds.getResourceTree(ref)
    const second = await ds.getResourceTree(ref)
    expect(first).toEqual(second)

    const deployment = first.find((t) => t.node.kind === "Deployment")
    expect(deployment).toBeDefined()
    const pods = deployment?.children[0]?.children ?? []
    expect(pods.length).toBeGreaterThanOrEqual(2)
    expect(pods.some((p) => p.node.health?.status === "Degraded")).toBe(true)
  })
})

describe("MockArgoDataSource per-resource sync status", () => {
  test("listApplications exposes a realistic mix: at least one OutOfSync resource and one requiring pruning", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const allResources = apps.flatMap((a) => a.resources)
    expect(allResources.some((r) => r.syncStatus === "OutOfSync")).toBe(true)
    expect(allResources.some((r) => r.requiresPruning)).toBe(true)
  })

  test("merges deterministically with the resource tree for a single app", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const app = await ds.getApplication(ref)
    const tree = await ds.getResourceTree(ref)
    const merged = mergeResourceStatuses(tree, app.resources)

    const deployment = merged.find((t) => t.node.kind === "Deployment")
    expect(deployment?.node.syncStatus).not.toBe("Unknown")

    const pod = deployment?.children[0]?.children[0]
    expect(pod?.node.syncStatus).toBe("Unknown")
  })
})

describe("MockArgoDataSource.getManagedResources", () => {
  test("includes a Secret, an unchanged resource and a hook, in the modern API shape", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const resources = await ds.getManagedResources(ref)
    expect(resources.some((r) => r.kind === "Secret")).toBe(true)
    expect(resources.some((r) => r.hook)).toBe(true)
    expect(resources.some((r) => r.normalizedLiveState === r.predictedLiveState && !r.hook)).toBe(true)
    // Argo CD removed the `diff` field in v1.6; the states are JSON.
    expect(resources.every((r) => r.diff === undefined)).toBe(true)
    expect(resources.every((r) => (r.targetState ?? "{}").startsWith("{"))).toBe(true)
  })
})

describe("MockArgoDataSource.getApplicationEvents", () => {
  test("returns a few ordered events", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const events = await ds.getApplicationEvents(ref)
    expect(events.length).toBeGreaterThan(0)
    const times = events.map((e) => Date.parse(e.firstTimestamp ?? ""))
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })
})

describe("MockArgoDataSource.streamLogs", () => {
  test("yields a finite sequence, and more lines when following", async () => {
    const ds = source()
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }

    const plain: string[] = []
    for await (const entry of ds.streamLogs(ref, {})) plain.push(entry.content)
    expect(plain.length).toBeGreaterThan(0)
    expect(plain.length).toBeLessThan(50)

    const followed: string[] = []
    for await (const entry of ds.streamLogs(ref, { follow: true })) followed.push(entry.content)
    expect(followed.length).toBeGreaterThan(plain.length)
  })

  test("stops promptly on abort", async () => {
    const ds = source({ latencyMs: 5 })
    const apps = await ds.listApplications()
    const ref = { name: apps[0]?.name ?? "", namespace: apps[0]?.namespace }
    const controller = new AbortController()
    const seen: string[] = []
    const run = (async () => {
      try {
        for await (const entry of ds.streamLogs(ref, { follow: true }, controller.signal)) {
          seen.push(entry.content)
          if (seen.length === 1) controller.abort()
        }
      } catch (error) {
        return error
      }
    })()
    const result = await run
    expect(result).toBeInstanceOf(ArgoApiError)
    expect((result as ArgoApiError).kind).toBe("cancelled")
  })
})
