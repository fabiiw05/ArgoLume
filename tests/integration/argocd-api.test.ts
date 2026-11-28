import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"
import { z } from "zod"
import { ArgoHttpClient } from "../../src/api/client.ts"
import type { ArgoApiError } from "../../src/api/errors.ts"
import { EnvTokenProvider } from "../../src/auth/credentials.ts"
import { configSchema } from "../../src/config/schema.ts"
import { queryKeys } from "../../src/hooks/queries.ts"
import { ContextRegistry } from "../../src/runtime/contexts.ts"
import { startMockArgoCd } from "./mock-argocd-server.ts"

const DEV_TOKEN = "dev-token-1234567890"
const PROD_TOKEN = "prod-token-0987654321"

const dev = startMockArgoCd({ token: DEV_TOKEN })
const prod = startMockArgoCd({ token: PROD_TOKEN, version: "v2.14.2" })
afterAll(() => {
  dev.stop()
  prod.stop()
})

const env = { ARGOCD_DEV_TOKEN: DEV_TOKEN, ARGOCD_PROD_TOKEN: PROD_TOKEN }

function registry(extra: { readOnlyFlag?: boolean } = {}) {
  const config = configSchema.parse({
    contexts: [
      { name: "dev", server: dev.url, tokenEnv: "ARGOCD_DEV_TOKEN", timeout: "300ms" },
      { name: "prod", server: prod.url, tokenEnv: "ARGOCD_PROD_TOKEN", readOnly: true, production: true },
      { name: "no-token", server: dev.url, tokenEnv: "UNSET_TOKEN" },
    ],
  })
  return new ContextRegistry(config, { demo: false, readOnlyFlag: extra.readOnlyFlag ?? false, env })
}

beforeEach(() => {
  for (const s of [dev, prod]) {
    s.requests.length = 0
    Object.assign(s.state, { failNext: 0, failStatus: 503, delayMs: 0 })
  }
})

describe("Argo CD API integration", () => {
  test("fetches version and applications", async () => {
    const r = registry()
    const version = await r.dataSource("dev").getVersion()
    expect(version.version).toBe("v3.6.3+abcdef")
    const apps = await r.dataSource("dev").listApplications()
    expect(apps).toHaveLength(25)
    expect(apps[0]?.key).toContain("/")
  })

  test("fetches a single application by name with appNamespace and without refresh", async () => {
    const r = registry()
    const name = dev.apps[0]?.metadata.name ?? ""
    const app = await r.dataSource("dev").getApplication({ name, namespace: "argocd" })
    expect(app.name).toBe(name)
    const req = dev.requests.at(-1)
    expect(req?.search).toBe("?appNamespace=argocd")
    expect(req?.search).not.toContain("refresh")
  })

  test("missing applications surface as not-found", async () => {
    const error = (await registry()
      .dataSource("dev")
      .getApplication({ name: "nope" })
      .catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("not-found")
  })

  test("authentication errors are explicit", async () => {
    const error = (await registry()
      .dataSource("no-token")
      .listApplications()
      .catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("authentication")
    expect(error.status).toBe(401)
    expect(dev.requests.at(-1)?.authorization).toBeNull()
  })

  test("contexts never share credentials", async () => {
    const r = registry()
    await r.dataSource("dev").listApplications()
    await r.dataSource("prod").listApplications()
    expect(dev.requests.every((q) => q.authorization === `Bearer ${DEV_TOKEN}`)).toBe(true)
    expect(prod.requests.every((q) => q.authorization === `Bearer ${PROD_TOKEN}`)).toBe(true)
  })

  test("query cache entries are isolated per context", async () => {
    const r = registry()
    const qc = new QueryClient()
    await qc.fetchQuery({
      queryKey: queryKeys.applications("dev"),
      queryFn: () => r.dataSource("dev").listApplications(),
    })
    await qc.fetchQuery({
      queryKey: queryKeys.applications("prod"),
      queryFn: () => r.dataSource("prod").listApplications(),
    })
    qc.removeQueries({ queryKey: queryKeys.context("dev") })
    expect(qc.getQueryData(queryKeys.applications("dev"))).toBeUndefined()
    expect(qc.getQueryData(queryKeys.applications("prod"))).toHaveLength(25)
    qc.clear()
  })

  test("API timeouts are reported as timeout errors", async () => {
    dev.state.delayMs = 1000
    const error = (await registry()
      .dataSource("dev")
      .listApplications()
      .catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("timeout")
  })

  test("recovers after transient server errors", async () => {
    const r = registry()
    dev.state.failNext = 2
    const first = (await r
      .dataSource("dev")
      .listApplications()
      .catch((e) => e)) as ArgoApiError
    expect(first.kind).toBe("server")
    expect(first.retryable).toBe(true)
    await r
      .dataSource("dev")
      .listApplications()
      .catch(() => undefined)
    expect(await r.dataSource("dev").listApplications()).toHaveLength(25)
  })

  test("permission errors are explicit", async () => {
    dev.state.failNext = 1
    dev.state.failStatus = 403
    const error = (await registry()
      .dataSource("dev")
      .listApplications()
      .catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("permission")
  })

  test("context switching cancels in-flight requests", async () => {
    const r = registry()
    const qc = new QueryClient()
    dev.state.delayMs = 200
    const pending = qc
      .fetchQuery({
        queryKey: queryKeys.applications("dev"),
        queryFn: ({ signal }) => r.dataSource("dev").listApplications({}, signal),
      })
      .catch((e) => e)
    await Bun.sleep(20)
    await qc.cancelQueries({ queryKey: queryKeys.context("dev") })
    const result = await pending
    expect(result).toBeInstanceOf(Error)
    expect(qc.getQueryData(queryKeys.applications("dev"))).toBeUndefined()
    qc.clear()
  })

  test("read-only contexts never send mutations to the server", async () => {
    const client = new ArgoHttpClient({
      contextName: "prod",
      server: prod.url,
      credentials: new EnvTokenProvider("ARGOCD_PROD_TOKEN", env),
      readOnly: true,
    })
    const error = (await client
      .request("POST", "/api/v1/applications/x/sync", { schema: z.unknown(), body: {} })
      .catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("read-only")
    expect(prod.requests).toHaveLength(0)
    expect(registry().dataSource("prod").readOnly).toBe(true)
    expect(registry({ readOnlyFlag: true }).dataSource("dev").readOnly).toBe(true)
  })
})
