import { describe, expect, mock, test } from "bun:test"
import { ArgoHttpClient } from "../../../src/api/client.ts"
import { ArgoApiError } from "../../../src/api/errors.ts"
import { getApplicationEvents } from "../../../src/api/events.ts"
import { streamLogs } from "../../../src/api/logs.ts"
import {
  refreshApplication,
  rollbackApplication,
  setAutoSync,
  syncApplication,
} from "../../../src/api/operations.ts"
import { getManagedResources, getResourceTree } from "../../../src/api/resources.ts"
import { EnvTokenProvider } from "../../../src/auth/credentials.ts"

const TOKEN = "ops-token-1234567890"

type FetchArgs = [string, RequestInit]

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

const minimalApp = { metadata: { name: "grafana", namespace: "argocd" } }

describe("syncApplication", () => {
  test("posts the sync request body and appNamespace, returning the updated application", async () => {
    const { client, calls } = makeClient(() => json(minimalApp))
    const app = await syncApplication(
      client,
      { name: "grafana", namespace: "team-a" },
      { revision: "abc123", prune: true, dryRun: false, force: true, syncOptions: ["Validate=false"] },
    )
    expect(app.name).toBe("grafana")
    const [url, init] = calls()[0] as FetchArgs
    expect(url).toBe("https://argocd.example.com/api/v1/applications/grafana/sync")
    expect(init.method).toBe("POST")
    const body = JSON.parse(init.body as string)
    expect(body).toEqual({
      revision: "abc123",
      prune: true,
      dryRun: false,
      strategy: { apply: { force: true } },
      syncOptions: { items: ["Validate=false"] },
      appNamespace: "team-a",
    })
  })

  test("is blocked before any network call in a read-only context", async () => {
    const { client, fetchMock } = makeClient(() => json(minimalApp), { readOnly: true })
    const error = (await syncApplication(client, { name: "grafana" }, {}).catch((e) => e)) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("read-only")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("refreshApplication", () => {
  test("sends refresh=hard and appNamespace", async () => {
    const { client, calls } = makeClient(() => json(minimalApp))
    await refreshApplication(client, { name: "grafana", namespace: "team-a" }, "hard")
    const [url, init] = calls()[0] as FetchArgs
    expect(url).toBe(
      "https://argocd.example.com/api/v1/applications/grafana?appNamespace=team-a&refresh=hard",
    )
    expect(init.method).toBe("GET")
  })
})

describe("rollbackApplication", () => {
  test("posts the id as an integer, with prune/dryRun and appNamespace", async () => {
    const { client, calls } = makeClient(() => json(minimalApp))
    const app = await rollbackApplication(
      client,
      { name: "grafana", namespace: "team-a" },
      { id: "3", prune: true, dryRun: false },
    )
    expect(app.name).toBe("grafana")
    const [url, init] = calls()[0] as FetchArgs
    expect(url).toBe("https://argocd.example.com/api/v1/applications/grafana/rollback")
    expect(init.method).toBe("POST")
    const body = JSON.parse(init.body as string)
    expect(body).toEqual({ id: 3, prune: true, dryRun: false, appNamespace: "team-a" })
  })

  test("is blocked before any network call in a read-only context", async () => {
    const { client, fetchMock } = makeClient(() => json(minimalApp), { readOnly: true })
    const error = (await rollbackApplication(client, { name: "grafana" }, { id: "0" }).catch(
      (e) => e,
    )) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("read-only")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("setAutoSync", () => {
  test("enabling reads the current spec, then PUTs it back with syncPolicy.automated set", async () => {
    const current = {
      metadata: { name: "grafana", namespace: "argocd" },
      spec: {
        project: "default",
        source: {
          repoURL: "https://example.com/repo.git",
          targetRevision: "main",
          helm: { releaseName: "x" },
        },
        syncPolicy: { syncOptions: ["CreateNamespace=true"] },
      },
      status: { health: { status: "Healthy" } },
    }
    const responses = [json(current), json(current.spec)]
    const { client, calls } = makeClient(() => responses.shift() ?? json(current.spec))
    const app = await setAutoSync(
      client,
      { name: "grafana", namespace: "team-a" },
      { enabled: true, prune: true, selfHeal: false },
    )
    expect(app.name).toBe("grafana")

    const [getUrl, getInit] = calls()[0] as FetchArgs
    expect(getUrl).toBe("https://argocd.example.com/api/v1/applications/grafana?appNamespace=team-a")
    expect(getInit.method).toBe("GET")

    const [putUrl, putInit] = calls()[1] as FetchArgs
    expect(putUrl).toBe("https://argocd.example.com/api/v1/applications/grafana/spec?appNamespace=team-a")
    expect(putInit.method).toBe("PUT")
    const body = JSON.parse(putInit.body as string)
    expect(body.syncPolicy).toEqual({
      syncOptions: ["CreateNamespace=true"],
      automated: { enabled: true, prune: true, selfHeal: false },
    })
    // Fields ArgoLume's own domain model does not fully round-trip (e.g. Helm release name) survive.
    expect(body.source.helm).toEqual({ releaseName: "x" })
  })

  test("disabling removes the automated block entirely, for compatibility with servers that treat its presence as enabled", async () => {
    const current = {
      metadata: { name: "grafana", namespace: "argocd" },
      spec: {
        project: "default",
        syncPolicy: { automated: { prune: true, selfHeal: true }, syncOptions: [] },
      },
    }
    const responses = [json(current), json(current.spec)]
    const { client, calls } = makeClient(() => responses.shift() ?? json(current.spec))
    await setAutoSync(client, { name: "grafana" }, { enabled: false })
    const [, putInit] = calls()[1] as FetchArgs
    const body = JSON.parse(putInit.body as string)
    expect(body.syncPolicy.automated).toBeUndefined()
    expect("automated" in body.syncPolicy).toBe(false)
  })

  test("the write (PUT) is blocked in a read-only context; the preceding read is allowed, like any other read", async () => {
    const { client, fetchMock } = makeClient(() => json(minimalApp), { readOnly: true })
    const error = (await setAutoSync(client, { name: "grafana" }, { enabled: true }).catch(
      (e) => e,
    )) as ArgoApiError
    expect(error).toBeInstanceOf(ArgoApiError)
    expect(error.kind).toBe("read-only")
    // Only the GET ran; the PUT never reached the network.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("getResourceTree", () => {
  test("builds a forest from the flat node list", async () => {
    const { client } = makeClient(() =>
      json({
        nodes: [
          {
            kind: "ReplicaSet",
            name: "rs",
            namespace: "ns",
            uid: "rs",
            parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns", uid: "dep" }],
          },
          { kind: "Deployment", name: "api", namespace: "ns", uid: "dep" },
        ],
      }),
    )
    const forest = await getResourceTree(client, { name: "api" })
    expect(forest).toHaveLength(1)
    expect(forest[0]?.node.name).toBe("api")
    expect(forest[0]?.children[0]?.node.name).toBe("rs")
  })
})

describe("getManagedResources", () => {
  test("maps the items array", async () => {
    const { client } = makeClient(() => json({ items: [{ kind: "Secret", name: "s", diff: "" }] }))
    const resources = await getManagedResources(client, { name: "api" })
    expect(resources).toEqual([
      {
        group: undefined,
        kind: "Secret",
        namespace: undefined,
        name: "s",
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
})

describe("getApplicationEvents", () => {
  test("maps the items array in order", async () => {
    const { client } = makeClient(() =>
      json({
        items: [
          { type: "Normal", reason: "Scheduled" },
          { type: "Warning", reason: "BackOff", count: 3 },
        ],
      }),
    )
    const events = await getApplicationEvents(client, { name: "api" })
    expect(events.map((e) => e.reason)).toEqual(["Scheduled", "BackOff"])
    expect(events[1]?.count).toBe(3)
  })
})

describe("streamLogs", () => {
  function logStream(lines: string[]): Response {
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const line of lines) controller.enqueue(encoder.encode(`${line}\n`))
        controller.close()
      },
    })
    return new Response(body, { status: 200 })
  }

  test("sends query params and yields mapped log entries", async () => {
    const { client, calls } = makeClient(() =>
      logStream([
        '{"result":{"content":"line-1","podName":"api-0"}}',
        '{"result":{"content":"line-2","podName":"api-0","last":true}}',
      ]),
    )
    const entries: string[] = []
    for await (const entry of streamLogs(
      client,
      { name: "api", namespace: "team-a" },
      { podName: "api-0", follow: true, tailLines: 50 },
    )) {
      entries.push(entry.content)
    }
    expect(entries).toEqual(["line-1", "line-2"])
    const [url] = calls()[0] as FetchArgs
    const parsed = new URL(url)
    expect(parsed.searchParams.get("appNamespace")).toBe("team-a")
    expect(parsed.searchParams.get("podName")).toBe("api-0")
    expect(parsed.searchParams.get("follow")).toBe("true")
    expect(parsed.searchParams.get("tailLines")).toBe("50")
  })
})
