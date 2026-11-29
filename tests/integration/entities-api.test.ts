import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import type { ArgoApiError } from "../../src/api/errors.ts"
import { configSchema } from "../../src/config/schema.ts"
import { ContextRegistry } from "../../src/runtime/contexts.ts"
import { startMockArgoCd } from "./mock-argocd-server.ts"

const TOKEN = "entities-token-1234567890"

const server = startMockArgoCd({
  token: TOKEN,
  applicationSets: [
    {
      metadata: { name: "platform-components", namespace: "argocd" },
      spec: { generators: [{ list: { elements: [] } }] },
      status: {
        resources: [{ kind: "Application", name: "cert-manager", status: "Synced" }],
        conditions: [{ type: "ResourcesUpToDate", status: "True" }],
      },
    },
  ],
  projects: [
    {
      metadata: { name: "payments" },
      spec: { sourceRepos: ["https://github.com/example-org/payments-gitops.git"], destinations: [] },
    },
  ],
  clusters: [
    {
      server: "https://dev-west-2.eks.example.com",
      name: "dev-west-2",
      connectionState: { status: "Failed", message: "dial tcp: i/o timeout" },
    },
  ],
  repositories: [{ repo: "https://charts.example.com", type: "helm" }],
})
afterAll(() => server.stop())

const env = { ARGOCD_TOKEN: TOKEN }

function registry() {
  const config = configSchema.parse({
    contexts: [{ name: "dev", server: server.url, tokenEnv: "ARGOCD_TOKEN" }],
  })
  return new ContextRegistry(config, { demo: false, readOnlyFlag: false, env })
}

beforeEach(() => {
  server.requests.length = 0
  server.state.failNext = 0
  server.state.failStatus = 503
  server.state.delayMs = 0
  server.state.denyPaths = []
})

describe("ApplicationSets / Projects / Clusters / Repositories API integration", () => {
  test("lists ApplicationSets with their generator kinds, owned applications and conditions", async () => {
    const sets = await registry().dataSource("dev").listApplicationSets()
    expect(sets).toEqual([
      {
        name: "platform-components",
        namespace: "argocd",
        generatorKinds: ["list"],
        applications: [
          { name: "cert-manager", namespace: undefined, syncStatus: "Synced", health: undefined },
        ],
        conditions: [
          { type: "ResourcesUpToDate", status: "True", message: undefined, lastTransitionTime: undefined },
        ],
      },
    ])
    const req = server.requests.at(-1)
    expect(req?.method).toBe("GET")
    expect(req?.path).toBe("/api/v1/applicationsets")
  })

  test("lists Projects with their source repos and destinations", async () => {
    const projects = await registry().dataSource("dev").listProjects()
    expect(projects[0]?.name).toBe("payments")
    expect(projects[0]?.sourceRepos).toEqual(["https://github.com/example-org/payments-gitops.git"])
    expect(server.requests.at(-1)?.path).toBe("/api/v1/projects")
  })

  test("lists Clusters, surfacing a failed connection with its message", async () => {
    const clusters = await registry().dataSource("dev").listClusters()
    expect(clusters[0]?.connectionStatus).toBe("Failed")
    expect(clusters[0]?.connectionMessage).toBe("dial tcp: i/o timeout")
    expect(server.requests.at(-1)?.path).toBe("/api/v1/clusters")
    expect(server.requests.at(-1)?.search).toBe("")
  })

  test("lists Repositories without exposing any credential value", async () => {
    const repos = await registry().dataSource("dev").listRepositories()
    expect(repos[0]).toEqual({
      repo: "https://charts.example.com",
      type: "helm",
      connectionStatus: "Unknown",
      connectionMessage: undefined,
      hasCredentials: false,
    })
    expect(server.requests.at(-1)?.path).toBe("/api/v1/repositories")
  })

  test("a 403 from the server surfaces as a permission error for every new endpoint", async () => {
    server.state.denyPaths = [
      "/api/v1/applicationsets",
      "/api/v1/projects",
      "/api/v1/clusters",
      "/api/v1/repositories",
    ]
    const r = registry()
    const errors = await Promise.all([
      r
        .dataSource("dev")
        .listApplicationSets()
        .catch((e) => e),
      r
        .dataSource("dev")
        .listProjects()
        .catch((e) => e),
      r
        .dataSource("dev")
        .listClusters()
        .catch((e) => e),
      r
        .dataSource("dev")
        .listRepositories()
        .catch((e) => e),
    ])
    for (const error of errors as ArgoApiError[]) {
      expect(error.kind).toBe("permission")
      expect(error.status).toBe(403)
    }
  })

  test("recovers after a transient server error, same backoff as every other endpoint", async () => {
    server.state.failNext = 1
    const r = registry()
    const first = (await r
      .dataSource("dev")
      .listClusters()
      .catch((e) => e)) as ArgoApiError
    expect(first.kind).toBe("server")
    const second = await r.dataSource("dev").listClusters()
    expect(second).toHaveLength(1)
  })
})
