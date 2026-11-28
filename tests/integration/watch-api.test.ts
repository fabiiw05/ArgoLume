import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { ArgoHttpClient } from "../../src/api/client.ts"
import type { ApplicationWatchEvent } from "../../src/api/data-source.ts"
import { EnvTokenProvider } from "../../src/auth/credentials.ts"
import { configSchema } from "../../src/config/schema.ts"
import { ContextRegistry } from "../../src/runtime/contexts.ts"
import { startMockArgoCd } from "./mock-argocd-server.ts"

const DEV_TOKEN = "dev-watch-token-1234567890"
const PROD_TOKEN = "prod-watch-token-0987654321"

const dev = startMockArgoCd({ token: DEV_TOKEN })
const prod = startMockArgoCd({ token: PROD_TOKEN })
afterAll(() => {
  dev.stop()
  prod.stop()
})

const env = { ARGOCD_DEV_TOKEN: DEV_TOKEN, ARGOCD_PROD_TOKEN: PROD_TOKEN }

function registry() {
  const config = configSchema.parse({
    contexts: [
      { name: "dev", server: dev.url, tokenEnv: "ARGOCD_DEV_TOKEN" },
      { name: "prod", server: prod.url, tokenEnv: "ARGOCD_PROD_TOKEN", readOnly: true, production: true },
    ],
  })
  return new ContextRegistry(config, { demo: false, readOnlyFlag: false, env })
}

beforeEach(() => {
  for (const s of [dev, prod]) {
    s.requests.length = 0
    Object.assign(s.state, { failNext: 0, failStatus: 503, delayMs: 0 })
  }
})

describe("watchApplications", () => {
  test("yields mapped watch events from the NDJSON stream", async () => {
    const r = registry()
    const events: ApplicationWatchEvent[] = []
    for await (const ev of r.dataSource("dev").watchApplications()) events.push(ev)
    expect(events.length).toBe(2)
    expect(events[0]?.type).toBe("MODIFIED")
    expect(events[0]?.application.name).toBe(dev.apps[0]?.metadata.name)
    expect(events[0]?.application.namespace).toBe("argocd")
  })

  test("never sends refresh=, unlike an explicit refresh action", async () => {
    const r = registry()
    for await (const _ of r.dataSource("dev").watchApplications()) {
      // drain
    }
    const watchReq = dev.requests.find((req) => req.path === "/api/v1/stream/applications")
    expect(watchReq?.search ?? "").not.toContain("refresh")
  })

  test("aborting stops the stream promptly", async () => {
    const r = registry()
    const controller = new AbortController()
    const events: ApplicationWatchEvent[] = []
    const run = (async () => {
      try {
        for await (const ev of r.dataSource("dev").watchApplications(undefined, controller.signal)) {
          events.push(ev)
          controller.abort()
        }
      } catch {
        // cancelled
      }
    })()
    const start = Date.now()
    await run
    expect(Date.now() - start).toBeLessThan(500)
    expect(events.length).toBeGreaterThanOrEqual(1)
  })

  test("a read-only context can still watch — it is a read", async () => {
    const client = new ArgoHttpClient({
      contextName: "prod",
      server: prod.url,
      credentials: new EnvTokenProvider("ARGOCD_PROD_TOKEN", env),
      readOnly: true,
    })
    expect(client.isMutation("GET", "/api/v1/stream/applications")).toBe(false)
    const r = registry()
    const events: ApplicationWatchEvent[] = []
    for await (const ev of r.dataSource("prod").watchApplications()) events.push(ev)
    expect(events.length).toBe(2)
  })

  test("filters by project through the same query params as the list endpoint", async () => {
    const r = registry()
    const events: ApplicationWatchEvent[] = []
    for await (const ev of r.dataSource("dev").watchApplications({ projects: ["does-not-exist"] })) {
      events.push(ev)
    }
    expect(events).toHaveLength(0)
    const watchReq = dev.requests.find((req) => req.path === "/api/v1/stream/applications")
    expect(watchReq?.search).toContain("projects=does-not-exist")
  })
})
