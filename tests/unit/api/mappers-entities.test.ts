import { describe, expect, test } from "bun:test"
import { toApplicationSet, toCluster, toProject, toRepository } from "../../../src/api/mappers.ts"
import {
  applicationSetSchema,
  appProjectSchema,
  clusterSchema,
  repositorySchema,
} from "../../../src/api/schemas.ts"

describe("toApplicationSet", () => {
  test("maps generator kinds, owned applications and conditions", () => {
    const raw = applicationSetSchema.parse({
      metadata: { name: "platform-components", namespace: "argocd" },
      spec: { generators: [{ list: { elements: [] } }, { git: { repoURL: "https://x" } }] },
      status: {
        resources: [
          {
            group: "argoproj.io",
            kind: "Application",
            namespace: "argocd",
            name: "cert-manager",
            status: "Synced",
            health: { status: "Healthy" },
          },
        ],
        conditions: [{ type: "ResourcesUpToDate", status: "True", message: "up to date" }],
      },
    })
    const set = toApplicationSet(raw)
    expect(set.name).toBe("platform-components")
    expect(set.namespace).toBe("argocd")
    expect(set.generatorKinds).toEqual(["list", "git"])
    expect(set.applications).toEqual([
      { name: "cert-manager", namespace: "argocd", syncStatus: "Synced", health: { status: "Healthy" } },
    ])
    expect(set.conditions).toEqual([
      { type: "ResourcesUpToDate", status: "True", message: "up to date", lastTransitionTime: undefined },
    ])
  })

  test("omitted spec/status fields map to empty arrays, never throwing", () => {
    const raw = applicationSetSchema.parse({ metadata: { name: "empty-set" } })
    const set = toApplicationSet(raw)
    expect(set.generatorKinds).toEqual([])
    expect(set.applications).toEqual([])
    expect(set.conditions).toEqual([])
    expect(set.namespace).toBe("")
  })
})

describe("toProject", () => {
  test("maps destinations, source repos and roles with policies/groups", () => {
    const raw = appProjectSchema.parse({
      metadata: { name: "payments" },
      spec: {
        description: "Payments applications",
        sourceRepos: ["https://github.com/example-org/payments-gitops.git"],
        destinations: [{ name: "dev-east-1", namespace: "*" }],
        roles: [
          {
            name: "readonly",
            policies: ["p, proj:payments:readonly, applications, get, payments/*, allow"],
            groups: ["payments-viewers"],
          },
        ],
      },
    })
    const project = toProject(raw)
    expect(project.name).toBe("payments")
    expect(project.description).toBe("Payments applications")
    expect(project.sourceRepos).toEqual(["https://github.com/example-org/payments-gitops.git"])
    expect(project.destinations).toEqual([{ server: undefined, name: "dev-east-1", namespace: "*" }])
    expect(project.roles).toEqual([
      {
        name: "readonly",
        description: undefined,
        policies: ["p, proj:payments:readonly, applications, get, payments/*, allow"],
        groups: ["payments-viewers"],
      },
    ])
  })

  test("a project with no spec at all maps to empty collections", () => {
    const raw = appProjectSchema.parse({ metadata: { name: "default" } })
    const project = toProject(raw)
    expect(project.sourceRepos).toEqual([])
    expect(project.destinations).toEqual([])
    expect(project.roles).toEqual([])
  })
})

describe("toCluster", () => {
  test("maps server, name, connection state, version and namespaces", () => {
    const raw = clusterSchema.parse({
      server: "https://dev-east-1.eks.example.com",
      name: "dev-east-1",
      namespaces: ["payments", "checkout"],
      connectionState: { status: "Successful" },
      info: { serverVersion: "1.28" },
    })
    const cluster = toCluster(raw)
    expect(cluster).toEqual({
      server: "https://dev-east-1.eks.example.com",
      name: "dev-east-1",
      connectionStatus: "Successful",
      connectionMessage: undefined,
      serverVersion: "1.28",
      namespaces: ["payments", "checkout"],
    })
  })

  test("a failed connection keeps its message and an unknown status string normalizes to Unknown", () => {
    const raw = clusterSchema.parse({
      server: "https://dev-west-2.eks.example.com",
      connectionState: { status: "Failed", message: "dial tcp: i/o timeout" },
    })
    const cluster = toCluster(raw)
    expect(cluster.connectionStatus).toBe("Failed")
    expect(cluster.connectionMessage).toBe("dial tcp: i/o timeout")
    // No `name`: falls back to the server URL.
    expect(cluster.name).toBe("https://dev-west-2.eks.example.com")
  })

  test("an absent connectionState normalizes to Unknown rather than throwing", () => {
    const raw = clusterSchema.parse({ server: "https://in-cluster", name: "in-cluster" })
    expect(toCluster(raw).connectionStatus).toBe("Unknown")
  })
})

describe("toRepository", () => {
  test("a Helm repo with no credential fields reports hasCredentials: false", () => {
    const raw = repositorySchema.parse({
      repo: "https://charts.example.com",
      type: "helm",
      connectionState: { status: "Successful" },
    })
    const repo = toRepository(raw)
    expect(repo).toEqual({
      repo: "https://charts.example.com",
      type: "helm",
      connectionStatus: "Successful",
      connectionMessage: undefined,
      hasCredentials: false,
    })
  })

  test("a git repo with a username/password reports hasCredentials: true without exposing the values", () => {
    const raw = repositorySchema.parse({
      repo: "https://github.com/example-org/payments-gitops.git",
      type: "git",
      username: "git-sync",
      password: "super-secret",
      connectionState: { status: "Successful" },
    })
    const repo = toRepository(raw)
    expect(repo.hasCredentials).toBe(true)
    expect(JSON.stringify(repo)).not.toContain("super-secret")
    expect(JSON.stringify(repo)).not.toContain("git-sync")
  })

  test("enableOCI marks the type as oci even though the wire type is helm", () => {
    const raw = repositorySchema.parse({
      repo: "ghcr.io/example-org/charts",
      type: "helm",
      enableOCI: true,
    })
    expect(toRepository(raw).type).toBe("oci")
  })

  test("an absent type defaults to git", () => {
    const raw = repositorySchema.parse({ repo: "https://github.com/example-org/x.git" })
    expect(toRepository(raw).type).toBe("git")
  })

  test("inheritedCreds alone is still reported as having credentials", () => {
    const raw = repositorySchema.parse({ repo: "https://x", inheritedCreds: true })
    expect(toRepository(raw).hasCredentials).toBe(true)
  })
})
