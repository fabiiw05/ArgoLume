import { describe, expect, test } from "bun:test"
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

describe("MockArgoDataSource.listApplicationSets", () => {
  test("owns several of the generated applications in the dev environment", async () => {
    const ds = source({ environment: "dev" })
    const sets = await ds.listApplicationSets()
    expect(sets.length).toBeGreaterThan(0)
    const totalOwned = sets.reduce((sum, s) => sum + s.applications.length, 0)
    expect(totalOwned).toBeGreaterThan(1)
    for (const set of sets) expect(set.generatorKinds.length).toBeGreaterThan(0)
  })

  test("is empty outside the dev environment, exercising the empty state", async () => {
    const ds = source({ environment: "stg" })
    expect(await ds.listApplicationSets()).toEqual([])
  })

  test("is deterministic across calls for the same seed", async () => {
    const first = await source().listApplicationSets()
    const second = await source().listApplicationSets()
    expect(first).toEqual(second)
  })
})

describe("MockArgoDataSource.listProjects", () => {
  test("always includes the implicit default project plus one per component group", async () => {
    const ds = source()
    const projects = await ds.listProjects()
    expect(projects.some((p) => p.name === "default")).toBe(true)
    expect(projects.length).toBeGreaterThan(1)
    for (const p of projects) {
      expect(p.sourceRepos.length).toBeGreaterThan(0)
    }
  })
})

describe("MockArgoDataSource.listClusters", () => {
  test("always has at least one failing connection to show", async () => {
    const ds = source()
    const clusters = await ds.listClusters()
    expect(clusters.length).toBeGreaterThanOrEqual(3)
    expect(clusters.some((c) => c.connectionStatus === "Failed")).toBe(true)
    expect(clusters.some((c) => c.connectionStatus === "Successful")).toBe(true)
  })
})

describe("MockArgoDataSource.listRepositories", () => {
  test("always has at least one repository without configured credentials", async () => {
    const ds = source()
    const repos = await ds.listRepositories()
    expect(repos.some((r) => !r.hasCredentials)).toBe(true)
    expect(repos.some((r) => r.hasCredentials)).toBe(true)
  })

  test("never includes a credential value in any field", async () => {
    const ds = source()
    const repos = await ds.listRepositories()
    const serialized = JSON.stringify(repos)
    expect(serialized).not.toContain("demo-generated")
  })
})

describe("read-only and failure contexts apply to the new entity lists the same way", () => {
  test("an authentication-failing context surfaces the same error for every new list method", async () => {
    const ds = source({ failure: "authentication" })
    await expect(ds.listApplicationSets()).rejects.toMatchObject({ kind: "authentication" })
    await expect(ds.listProjects()).rejects.toMatchObject({ kind: "authentication" })
    await expect(ds.listClusters()).rejects.toMatchObject({ kind: "authentication" })
    await expect(ds.listRepositories()).rejects.toMatchObject({ kind: "authentication" })
  })
})
