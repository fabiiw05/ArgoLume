import { describe, expect, test } from "bun:test"
import { toApplication } from "../../src/api/mappers.ts"
import { filterApplications, parseQuery, QUICK_FILTERS, sortApplications } from "../../src/domain/filter.ts"
import { generateApplications } from "../../src/mock/generator.ts"

const apps = generateApplications({ count: 200, seed: 9 }).map(toApplication)

describe("parseQuery", () => {
  test("splits free text, qualifiers and negation", () => {
    expect(parseQuery("  graf  health:Degraded -project:default ")).toEqual([
      { value: "graf", negate: false },
      { field: "health", value: "degraded", negate: false },
      { field: "project", value: "default", negate: true },
    ])
  })
})

describe("filterApplications", () => {
  test("free text matches name, project, namespace and cluster case-insensitively", () => {
    const result = filterApplications(apps, "GRAF")
    expect(result.length).toBeGreaterThan(0)
    expect(
      result.every((a) => `${a.name}${a.project}${a.destination.namespace}`.toLowerCase().includes("graf")),
    ).toBe(true)
  })

  test("health and sync qualifiers are independent", () => {
    const degraded = filterApplications(apps, "health:degraded")
    expect(degraded.every((a) => a.health.status === "Degraded")).toBe(true)
    const oos = filterApplications(apps, "sync:outofsync")
    expect(oos.every((a) => a.sync.status === "OutOfSync")).toBe(true)
    const both = filterApplications(apps, "health:healthy sync:outofsync")
    expect(both.every((a) => a.health.status === "Healthy" && a.sync.status === "OutOfSync")).toBe(true)
  })

  test("negation and other qualifiers", () => {
    expect(filterApplications(apps, "-health:healthy").some((a) => a.health.status === "Healthy")).toBe(false)
    expect(filterApplications(apps, "auto:off").every((a) => !a.autoSync.enabled)).toBe(true)
    expect(filterApplications(apps, "op:failed").every((a) => a.operation?.phase === "Failed")).toBe(true)
    expect(filterApplications(apps, "label:team=sre").every((a) => a.labels.team === "sre")).toBe(true)
    expect(
      filterApplications(apps, "project:observability ns:grafana").every(
        (a) => a.destination.namespace === "grafana",
      ),
    ).toBe(true)
  })

  test("quick filters are valid queries", () => {
    for (const q of QUICK_FILTERS) expect(() => filterApplications(apps, q.query)).not.toThrow()
    expect(filterApplications(apps, "")).toHaveLength(apps.length)
  })
})

describe("sortApplications", () => {
  test("sorts by name with natural ordering and reverses", () => {
    const many = generateApplications({ count: 300, seed: 1 }).map(toApplication)
    const sorted = sortApplications(many, { key: "name", descending: false })
    const names = sorted.map((a) => a.name)
    expect(names.indexOf("grafana-2")).toBeLessThan(names.indexOf("grafana-10"))
    const reversed = sortApplications(many, { key: "name", descending: true })
    expect(reversed[0]?.name).toBe(sorted.at(-1)?.name)
  })

  test("health sort puts the most problematic first", () => {
    const sorted = sortApplications(apps, { key: "health", descending: false })
    expect(sorted[0]?.health.status).toBe("Degraded")
    expect(sorted.at(-1)?.health.status).toBe("Healthy")
  })

  test("is deterministic and does not mutate the input", () => {
    const copy = [...apps]
    const a = sortApplications(apps, { key: "sync", descending: false }).map((x) => x.key)
    const b = sortApplications([...apps].reverse(), { key: "sync", descending: false }).map((x) => x.key)
    expect(a).toEqual(b)
    expect(apps).toEqual(copy)
  })
})

describe("performance", () => {
  for (const count of [100, 1_000, 5_000]) {
    test(`filters and sorts ${count} applications quickly`, () => {
      const data = generateApplications({ count, seed: count }).map(toApplication)
      const start = performance.now()
      for (const query of ["", "graf", "health:degraded", "-health:healthy sync:outofsync"]) {
        sortApplications(filterApplications(data, query), { key: "health", descending: false })
      }
      const elapsed = performance.now() - start
      // Generous budget to stay stable on CI; typical is far lower.
      expect(elapsed).toBeLessThan(count * 0.2 + 50)
    })
  }
})
