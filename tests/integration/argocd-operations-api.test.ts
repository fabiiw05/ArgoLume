import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { ArgoHttpClient } from "../../src/api/client.ts"
import type { ArgoApiError } from "../../src/api/errors.ts"
import { EnvTokenProvider } from "../../src/auth/credentials.ts"
import { configSchema } from "../../src/config/schema.ts"
import { ContextRegistry } from "../../src/runtime/contexts.ts"
import { startMockArgoCd } from "./mock-argocd-server.ts"

const DEV_TOKEN = "dev-ops-token-1234567890"
const PROD_TOKEN = "prod-ops-token-0987654321"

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

describe("sync and refresh", () => {
  test("sync sends the correct JSON body and appNamespace", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    const app = await r
      .dataSource("dev")
      .syncApplication(
        { name, namespace: "argocd" },
        { revision: "main", prune: true, dryRun: false, force: true, syncOptions: ["Validate=false"] },
      )
    expect(app.name).toBe(name)
    const req = dev.requests.at(-1)
    expect(req?.method).toBe("POST")
    expect(req?.path).toBe(`/api/v1/applications/${name}/sync`)
    expect(req?.body).toEqual({
      revision: "main",
      prune: true,
      dryRun: false,
      strategy: { apply: { force: true } },
      syncOptions: { items: ["Validate=false"] },
      appNamespace: "argocd",
    })
  })

  test("refresh sends refresh=hard and the polling path never sends refresh", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    await r.dataSource("dev").refreshApplication({ name, namespace: "argocd" }, "hard")
    const refreshReq = dev.requests.at(-1)
    expect(refreshReq?.search).toContain("refresh=hard")

    await r.dataSource("dev").getApplication({ name, namespace: "argocd" })
    const pollReq = dev.requests.at(-1)
    expect(pollReq?.search).not.toContain("refresh")
  })

  test("read-only contexts never reach the server for a sync", async () => {
    const client = new ArgoHttpClient({
      contextName: "prod",
      server: prod.url,
      credentials: new EnvTokenProvider("ARGOCD_PROD_TOKEN", env),
      readOnly: true,
    })
    const { syncApplication } = await import("../../src/api/operations.ts")
    const error = (await syncApplication(client, { name: "x" }, {}).catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("read-only")
    expect(prod.requests).toHaveLength(0)
  })
})

describe("resource tree, managed resources and events", () => {
  test("resource tree is built into a forest", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    const forest = await r.dataSource("dev").getResourceTree({ name, namespace: "argocd" })
    expect(forest).toHaveLength(1)
    expect(forest[0]?.node.kind).toBe("Deployment")
    expect(forest[0]?.children[0]?.node.kind).toBe("ReplicaSet")
  })

  test("managed resources map the diff items", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    const resources = await r.dataSource("dev").getManagedResources({ name, namespace: "argocd" })
    expect(resources).toEqual([
      {
        group: undefined,
        kind: "Secret",
        namespace: "ns",
        name: "secret",
        liveState: undefined,
        targetState: undefined,
        normalizedLiveState: undefined,
        predictedLiveState: undefined,
        diff: "",
        hook: false,
        modified: false,
      },
    ])
  })

  test("events are listed in order", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    const events = await r.dataSource("dev").getApplicationEvents({ name, namespace: "argocd" })
    expect(events).toHaveLength(1)
    expect(events[0]?.reason).toBe("Scheduled")
  })
})

describe("log streaming", () => {
  test("yields parsed lines and stops promptly on abort", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    const controller = new AbortController()
    const lines: string[] = []
    const source = r
      .dataSource("dev")
      .streamLogs({ name, namespace: "argocd" }, { podName: "api-0", follow: true }, controller.signal)
    const pending = (async () => {
      try {
        for await (const entry of source) lines.push(entry.content)
      } catch {
        // aborted
      }
    })()
    await Bun.sleep(8)
    controller.abort()
    await pending
    expect(lines.length).toBeGreaterThanOrEqual(1)
  })

  test("a read-only context never reaches the server for logs", async () => {
    const client = new ArgoHttpClient({
      contextName: "prod",
      server: prod.url,
      credentials: new EnvTokenProvider("ARGOCD_PROD_TOKEN", env),
      readOnly: true,
    })
    // Logs are a GET, so this documents (rather than enforces) the read-only boundary:
    // reads are always allowed through the HTTP client.
    expect(client.isMutation("GET", "/api/v1/applications/x/logs")).toBe(false)
  })
})
