import { describe, expect, test } from "bun:test"
import type { ApplicationWatchEvent } from "../../src/api/data-source.ts"
import { ArgoApiError } from "../../src/api/errors.ts"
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

describe("MockArgoDataSource.watchApplications", () => {
  test("emits a Progressing app settling Healthy and a Synced app drifting OutOfSync, then idles until aborted", async () => {
    const ds = source()
    const controller = new AbortController()
    const events: ApplicationWatchEvent[] = []
    const run = (async () => {
      for await (const ev of ds.watchApplications({}, controller.signal)) events.push(ev)
    })()

    await Bun.sleep(10)
    controller.abort()
    await run

    expect(events.length).toBe(2)
    expect(events.every((e) => e.type === "MODIFIED")).toBe(true)
    expect(events[0]?.application.health.status).toBe("Healthy")
    expect(events[1]?.application.sync.status).toBe("OutOfSync")

    // The backing record is mutated too, so a subsequent read stays consistent with the events.
    const refreshed = await ds.getApplication({
      name: events[0]?.application.name ?? "",
      namespace: "argocd",
    })
    expect(refreshed.health.status).toBe("Healthy")
  })

  test("stops promptly on abort during the idle phase", async () => {
    const ds = source()
    const controller = new AbortController()
    const events: ApplicationWatchEvent[] = []
    const run = (async () => {
      for await (const ev of ds.watchApplications({}, controller.signal)) {
        events.push(ev)
        if (events.length === 2) controller.abort()
      }
    })()
    const start = Date.now()
    await run
    expect(Date.now() - start).toBeLessThan(200)
  })

  test("respects project filtering", async () => {
    const ds = source()
    const controller = new AbortController()
    const events: ApplicationWatchEvent[] = []
    const run = (async () => {
      for await (const ev of ds.watchApplications({ projects: ["does-not-exist"] }, controller.signal)) {
        events.push(ev)
      }
    })()
    await Bun.sleep(5)
    controller.abort()
    await run
    expect(events).toHaveLength(0)
  })

  test("simulated failures surface through the watch like any other call", async () => {
    const ds = source({ failure: "network" })
    const error = (await (async () => {
      try {
        for await (const _ of ds.watchApplications()) {
          // unreachable
        }
        return undefined
      } catch (e) {
        return e
      }
    })()) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("network")
  })
})
