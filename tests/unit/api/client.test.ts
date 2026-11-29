import { describe, expect, mock, test } from "bun:test"
import { z } from "zod"
import { getApplication, listApplications } from "../../../src/api/applications.ts"
import { listApplicationSets } from "../../../src/api/applicationsets.ts"
import { ArgoHttpClient, normalizeServerUrl } from "../../../src/api/client.ts"
import { listClusters } from "../../../src/api/clusters.ts"
import { ArgoApiError } from "../../../src/api/errors.ts"
import { listProjects } from "../../../src/api/projects.ts"
import { listRepositories } from "../../../src/api/repositories.ts"
import { EnvTokenProvider } from "../../../src/auth/credentials.ts"
import fixture from "../../fixtures/applications.json"

const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbiJ9.c2lnbmF0dXJlLXNlY3JldA"

type FetchArgs = [string, RequestInit & { tls?: Record<string, unknown> }]

function makeClient(
  respond: (url: string, init: RequestInit) => Response | Promise<Response>,
  overrides: Partial<ConstructorParameters<typeof ArgoHttpClient>[0]> = {},
) {
  const fetchMock = mock(async (url: string, init: RequestInit) => respond(url, init))
  const client = new ArgoHttpClient({
    contextName: "test",
    server: "https://argocd.example.com/",
    credentials: new EnvTokenProvider("TEST_TOKEN", { TEST_TOKEN: TOKEN }),
    readOnly: false,
    fetch: fetchMock as unknown as typeof fetch,
    ...overrides,
  })
  return { client, fetchMock, calls: () => fetchMock.mock.calls as unknown as FetchArgs[] }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

describe("normalizeServerUrl", () => {
  test("adds https and strips trailing slashes", () => {
    expect(normalizeServerUrl("argocd.example.com/")).toBe("https://argocd.example.com")
    expect(normalizeServerUrl("http://localhost:8080//")).toBe("http://localhost:8080")
    expect(normalizeServerUrl("https://host/argocd/")).toBe("https://host/argocd")
  })
})

describe("ArgoHttpClient", () => {
  test("sends the bearer token and parses applications", async () => {
    const { client, calls } = makeClient(() => json(fixture))
    const apps = await listApplications(client, { projects: ["a", "b"] })
    expect(apps).toHaveLength(4)
    const [url, init] = calls()[0] as FetchArgs
    expect(url).toBe("https://argocd.example.com/api/v1/applications?projects=a&projects=b")
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
    expect(init.method).toBe("GET")
  })

  test("never sends refresh when reading one application, and passes appNamespace", async () => {
    const { client, calls } = makeClient(() => json(fixture.items[0]))
    const app = await getApplication(client, { name: "grafana", namespace: "team-a" })
    expect(app.name).toBe("grafana")
    const [url] = calls()[0] as FetchArgs
    expect(url).toBe("https://argocd.example.com/api/v1/applications/grafana?appNamespace=team-a")
    expect(url).not.toContain("refresh")
  })

  test("omits the Authorization header when no token is configured", async () => {
    const { client, calls } = makeClient(() => json({ items: [] }), {
      credentials: new EnvTokenProvider("MISSING", {}),
    })
    await listApplications(client)
    const [, init] = calls()[0] as FetchArgs
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  test("TLS verification is on by default and only disabled when insecure", async () => {
    const secure = makeClient(() => json({ items: [] }))
    await listApplications(secure.client)
    expect((secure.calls()[0] as FetchArgs)[1].tls).toBeUndefined()

    const insecure = makeClient(() => json({ items: [] }), { insecure: true })
    await listApplications(insecure.client)
    expect((insecure.calls()[0] as FetchArgs)[1].tls).toEqual({ rejectUnauthorized: false })
  })

  test.each([
    [401, "authentication"],
    [403, "permission"],
    [404, "not-found"],
    [400, "bad-request"],
    [500, "server"],
    [503, "server"],
  ] as const)("maps HTTP %d to %s", async (status, kind) => {
    const { client } = makeClient(() => json({ error: "boom", code: 16, message: "server says no" }, status))
    const error = await listApplications(client).catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe(kind)
    expect(error.status).toBe(status)
    expect(error.message).toBe("server says no")
  })

  test("authentication errors include a hint naming the context", async () => {
    const { client } = makeClient(() => json({ message: "invalid session" }, 401))
    const error = (await listApplications(client).catch((e) => e)) as ArgoApiError
    expect(error.hint).toContain('"test"')
    expect(error.retryable).toBe(false)
  })

  test("redacts credentials echoed back in error messages", async () => {
    const { client } = makeClient(() => json({ message: `bad token Bearer ${TOKEN}` }, 401))
    const error = (await listApplications(client).catch((e) => e)) as ArgoApiError
    expect(error.message).not.toContain(TOKEN)
    expect(error.message).toContain("[REDACTED]")
  })

  test("rejects non-JSON and schema-invalid responses", async () => {
    const html = makeClient(() => new Response("<html>login</html>", { status: 200 }))
    expect((await listApplications(html.client).catch((e) => e)).kind).toBe("invalid-response")

    const wrong = makeClient(() => json({ items: [{ metadata: { name: 42 } }] }))
    expect((await listApplications(wrong.client).catch((e) => e)).kind).toBe("invalid-response")
  })

  test("maps transport failures to network errors", async () => {
    const { client } = makeClient(() => {
      throw new TypeError("fetch failed: ECONNREFUSED")
    })
    const error = (await listApplications(client).catch((e) => e)) as ArgoApiError
    expect(error.kind).toBe("network")
    expect(error.retryable).toBe(true)
  })

  test("maps certificate failures to TLS errors", async () => {
    const { client } = makeClient(() => {
      throw Object.assign(new Error("unable to verify the first certificate"), {
        code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      })
    })
    expect(((await listApplications(client).catch((e) => e)) as ArgoApiError).kind).toBe("tls")
  })

  test("times out slow requests", async () => {
    const { client } = makeClient(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
        }),
      { timeoutMs: 20 },
    )
    expect(((await listApplications(client).catch((e) => e)) as ArgoApiError).kind).toBe("timeout")
  })

  test("reports caller cancellation distinctly", async () => {
    const controller = new AbortController()
    const { client } = makeClient(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
        }),
    )
    const pending = listApplications(client, {}, controller.signal).catch((e) => e)
    controller.abort()
    expect(((await pending) as ArgoApiError).kind).toBe("cancelled")
  })
})

describe("401 retry after invalidating a stale token", () => {
  test("invalidates and retries exactly once, succeeding on the second attempt", async () => {
    let calls = 0
    const invalidate = mock(() => {})
    const credentials = {
      source: "test",
      getToken: async () => (calls === 0 ? "stale-token" : "fresh-token"),
      invalidate,
    }
    const fetchMock = mock(async () => {
      calls++
      if (calls === 1) return json({ message: "invalid session" }, 401)
      return json(fixture.items[0])
    })
    const client = new ArgoHttpClient({
      contextName: "test",
      server: "https://argocd.example.com/",
      credentials,
      readOnly: false,
      fetch: fetchMock as unknown as typeof fetch,
    })
    const app = await getApplication(client, { name: "grafana" })
    expect(app.name).toBe("grafana")
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const secondCall = fetchMock.mock.calls[1] as unknown as FetchArgs
    expect((secondCall[1].headers as Record<string, string>).Authorization).toBe("Bearer fresh-token")
  })

  test("does not loop: a second 401 after the retry is surfaced, not retried again", async () => {
    const invalidate = mock(() => {})
    const credentials = { source: "test", getToken: async () => "token", invalidate }
    const fetchMock = mock(async () => json({ message: "invalid session" }, 401))
    const client = new ArgoHttpClient({
      contextName: "test",
      server: "https://argocd.example.com/",
      credentials,
      readOnly: false,
      fetch: fetchMock as unknown as typeof fetch,
    })
    const error = (await getApplication(client, { name: "grafana" }).catch((e) => e)) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("authentication")
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test("never retries a non-401 error, and never retries when the provider has no invalidate", async () => {
    const forbidden = makeClient(() => json({ message: "nope" }, 403))
    await listApplications(forbidden.client).catch((e) => e)
    expect(forbidden.fetchMock).toHaveBeenCalledTimes(1)

    const noInvalidate = makeClient(() => json({ message: "invalid session" }, 401))
    await listApplications(noInvalidate.client).catch((e) => e)
    expect(noInvalidate.fetchMock).toHaveBeenCalledTimes(1)
  })

  test("a mutation retried after a 401 only ever applies once: the failed attempt never reached the server's handler", async () => {
    let applied = 0
    let calls = 0
    const invalidate = mock(() => {})
    const credentials = { source: "test", getToken: async () => "token", invalidate }
    const fetchMock = mock(async () => {
      calls++
      if (calls === 1) return json({ message: "invalid session" }, 401)
      applied++
      return json(fixture.items[0])
    })
    const client = new ArgoHttpClient({
      contextName: "test",
      server: "https://argocd.example.com/",
      credentials,
      readOnly: false,
      fetch: fetchMock as unknown as typeof fetch,
    })
    await client.request("POST", "/api/v1/applications/grafana/sync", {
      schema: z.unknown(),
      body: { prune: true },
    })
    expect(applied).toBe(1)
    expect(calls).toBe(2)
  })
})

describe("read-only enforcement in the client", () => {
  test("blocks mutations before any network I/O", async () => {
    const { client, fetchMock } = makeClient(() => json({}), { readOnly: true })
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const error = (await client
        .request(method, "/api/v1/applications/grafana/sync", { schema: z.unknown() })
        .catch((e) => e)) as ArgoApiError
      expect(error.kind).toBe("read-only")
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("still allows reads and session creation", async () => {
    const { client, fetchMock } = makeClient(() => json({ token: "x" }), { readOnly: true })
    await client.request("GET", "/api/version", { schema: z.unknown() })
    await client.request("POST", "/api/v1/session", { schema: z.unknown(), body: {} })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test("writable contexts pass mutations through", async () => {
    const { client, fetchMock } = makeClient(() => json({}))
    await client.request("POST", "/api/v1/applications/grafana/sync", { schema: z.unknown(), body: {} })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test("blocks refresh= GETs, which reconcile server-side, but not plain reads", async () => {
    const { client, fetchMock } = makeClient(() => json({}), { readOnly: true })
    expect(client.isMutation("GET", "/api/v1/applications/grafana")).toBe(false)
    for (const refresh of ["normal", "hard"] as const) {
      const error = (await client
        .request("GET", "/api/v1/applications/grafana", { query: { refresh }, schema: z.unknown() })
        .catch((e) => e)) as ArgoApiError
      expect(error.kind).toBe("read-only")
    }
    expect(fetchMock).not.toHaveBeenCalled()
    await client.request("GET", "/api/v1/applications/grafana", {
      query: { appNamespace: "argocd" },
      schema: z.unknown(),
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("ArgoHttpClient.buildUrl", () => {
  test("URL-encodes query values, including a cluster `server` containing a scheme and port", () => {
    const { client } = makeClient(() => json({}))
    const url = client.buildUrl("/api/v1/clusters", { server: "https://dev-west-2.eks.example.com:6443" })
    expect(url).toBe(
      "https://argocd.example.com/api/v1/clusters?server=https%3A%2F%2Fdev-west-2.eks.example.com%3A6443",
    )
  })
})

describe("ApplicationSets / Projects / Clusters / Repositories endpoint modules", () => {
  test("listApplicationSets calls the plain list endpoint with no query", async () => {
    const { client, calls } = makeClient(() => json({ items: [] }))
    await listApplicationSets(client)
    const [url, init] = calls()[0] as FetchArgs
    expect(url).toBe("https://argocd.example.com/api/v1/applicationsets")
    expect(init.method).toBe("GET")
  })

  test("listProjects calls the plain list endpoint with no query", async () => {
    const { client, calls } = makeClient(() => json({ items: [] }))
    await listProjects(client)
    expect((calls()[0] as FetchArgs)[0]).toBe("https://argocd.example.com/api/v1/projects")
  })

  test("listClusters calls the plain list endpoint with no query", async () => {
    const { client, calls } = makeClient(() => json({ items: [] }))
    await listClusters(client)
    expect((calls()[0] as FetchArgs)[0]).toBe("https://argocd.example.com/api/v1/clusters")
  })

  test("listRepositories calls the plain list endpoint with no query", async () => {
    const { client, calls } = makeClient(() => json({ items: [] }))
    await listRepositories(client)
    expect((calls()[0] as FetchArgs)[0]).toBe("https://argocd.example.com/api/v1/repositories")
  })

  test("a 403 from any of the four endpoints surfaces as a permission error", async () => {
    const { client } = makeClient(() => json({ message: "permission denied" }, 403))
    for (const list of [listApplicationSets, listProjects, listClusters, listRepositories]) {
      const error = (await list(client).catch((e) => e)) as ArgoApiError
      expect(error.kind).toBe("permission")
      expect(error.status).toBe(403)
    }
  })
})
