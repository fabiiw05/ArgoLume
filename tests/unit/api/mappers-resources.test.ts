import { describe, expect, test } from "bun:test"
import {
  toApplication,
  toArgoEvent,
  toLogEntry,
  toManagedResource,
  toResourceNode,
} from "../../../src/api/mappers.ts"
import {
  applicationSchema,
  eventSchema,
  logEntrySchema,
  resourceDiffSchema,
  resourceNodeSchema,
} from "../../../src/api/schemas.ts"

describe("toApplication: extended history and operationState", () => {
  test("maps full operationState and multi-source history entries", () => {
    const raw = applicationSchema.parse({
      metadata: { name: "payments-api", namespace: "argocd" },
      spec: { project: "payments" },
      status: {
        health: { status: "Progressing" },
        sync: { status: "OutOfSync" },
        operationState: {
          phase: "Running",
          message: "waiting for healthy state",
          startedAt: "2026-11-27T10:00:00Z",
          retryCount: 2,
          operation: {
            initiatedBy: { username: "alice" },
            sync: { revision: "abc123", prune: true, dryRun: false },
          },
          syncResult: { revision: "abc123", revisions: ["abc123", "def456"] },
        },
        history: [
          {
            id: 7,
            revision: "9999999",
            deployedAt: "2026-11-26T09:00:00Z",
            deployStartedAt: "2026-11-26T08:59:30Z",
            sources: [
              { repoURL: "https://charts.example.com/payments", chart: "payments", targetRevision: "1.2.3" },
              { repoURL: "https://github.com/example/gitops.git", targetRevision: "main", ref: "values" },
            ],
          },
          {
            id: 6,
            revision: "8888888",
            deployedAt: "2026-11-25T09:00:00Z",
            source: {
              repoURL: "https://github.com/example/gitops.git",
              path: "apps/payments",
              kustomize: {},
            },
          },
        ],
      },
    })
    const app = toApplication(raw)

    expect(app.operation).toMatchObject({
      phase: "Running",
      retryCount: 2,
      initiatedBy: "alice",
      syncRevision: "abc123",
      syncPrune: true,
      syncDryRun: false,
      resultRevision: "abc123",
      resultRevisions: ["abc123", "def456"],
    })

    expect(app.history).toHaveLength(2)
    expect(app.history[0]).toMatchObject({
      id: "7",
      revision: "9999999",
      deployStartedAt: "2026-11-26T08:59:30Z",
    })
    expect(app.history[0]?.sources).toHaveLength(2)
    expect(app.history[0]?.sources[0]?.type).toBe("Helm")
    expect(app.history[0]?.sources[1]?.ref).toBe("values")
    expect(app.history[1]?.sources).toEqual([
      expect.objectContaining({ type: "Kustomize", path: "apps/payments" }),
    ])
  })
})

describe("toApplication: status.resources", () => {
  test("maps per-resource sync status, defaulting hook/requiresPruning to false", () => {
    const raw = applicationSchema.parse({
      metadata: { name: "payments-api", namespace: "argocd" },
      spec: { project: "payments" },
      status: {
        resources: [
          {
            group: "apps",
            version: "v1",
            kind: "Deployment",
            namespace: "payments",
            name: "payments-api",
            status: "OutOfSync",
            health: { status: "Degraded" },
            requiresPruning: true,
          },
          { version: "v1", kind: "Service", namespace: "payments", name: "payments-api", status: "Synced" },
        ],
      },
    })
    const app = toApplication(raw)
    expect(app.resources).toEqual([
      {
        group: "apps",
        version: "v1",
        kind: "Deployment",
        namespace: "payments",
        name: "payments-api",
        syncStatus: "OutOfSync",
        health: { status: "Degraded", message: undefined },
        hook: false,
        requiresPruning: true,
      },
      {
        group: undefined,
        version: "v1",
        kind: "Service",
        namespace: "payments",
        name: "payments-api",
        syncStatus: "Synced",
        health: undefined,
        hook: false,
        requiresPruning: false,
      },
    ])
  })

  test("defaults to an empty array when the API omits status.resources", () => {
    const raw = applicationSchema.parse({ metadata: { name: "api" } })
    expect(toApplication(raw).resources).toEqual([])
  })
})

describe("toResourceNode", () => {
  test("maps refs, health and info, defaulting syncStatus to Unknown", () => {
    const raw = resourceNodeSchema.parse({
      group: "apps",
      version: "v1",
      kind: "Deployment",
      name: "api",
      namespace: "default",
      uid: "deploy-1",
      health: { status: "Degraded", message: "minimum availability" },
      images: ["ghcr.io/example/api:v1"],
      info: [{ name: "Replicas", value: "2/3" }],
      parentRefs: [{ kind: "ReplicaSet", name: "api-rs", namespace: "default", uid: "rs-1" }],
      createdAt: "2026-11-01T00:00:00Z",
    })
    const node = toResourceNode(raw)
    expect(node).toMatchObject({
      kind: "Deployment",
      name: "api",
      namespace: "default",
      uid: "deploy-1",
      syncStatus: "Unknown",
      health: { status: "Degraded", message: "minimum availability" },
      images: ["ghcr.io/example/api:v1"],
    })
    expect(node.info).toEqual([{ name: "Replicas", value: "2/3" }])
    expect(node.parentRefs).toEqual([
      {
        group: undefined,
        version: undefined,
        kind: "ReplicaSet",
        name: "api-rs",
        namespace: "default",
        uid: "rs-1",
      },
    ])
  })

  test("normalizes unknown health status and missing kind", () => {
    const raw = resourceNodeSchema.parse({ name: "mystery", health: { status: "WeirdStatus" } })
    const node = toResourceNode(raw)
    expect(node.kind).toBe("Unknown")
    expect(node.health?.status).toBe("Unknown")
  })
})

describe("toManagedResource", () => {
  test("maps diff and state fields with defaults for hook/modified", () => {
    const raw = resourceDiffSchema.parse({
      group: "apps",
      kind: "Deployment",
      namespace: "default",
      name: "api",
      targetState: "target-yaml",
      liveState: "live-yaml",
      normalizedLiveState: "normalized-yaml",
      predictedLiveState: "predicted-yaml",
      diff: "--- a\n+++ b\n",
      modified: true,
    })
    expect(toManagedResource(raw)).toEqual({
      group: "apps",
      kind: "Deployment",
      namespace: "default",
      name: "api",
      liveState: "live-yaml",
      targetState: "target-yaml",
      normalizedLiveState: "normalized-yaml",
      predictedLiveState: "predicted-yaml",
      diff: "--- a\n+++ b\n",
      hook: false,
      modified: true,
    })
  })
})

describe("toArgoEvent", () => {
  test("maps event fields and defaults count to 1", () => {
    const raw = eventSchema.parse({
      type: "Warning",
      reason: "BackOff",
      message: "Back-off restarting failed container",
      firstTimestamp: "2026-11-27T10:00:00Z",
      lastTimestamp: "2026-11-27T10:05:00Z",
      involvedObject: { kind: "Pod", name: "api-1", namespace: "default" },
    })
    expect(toArgoEvent(raw)).toEqual({
      type: "Warning",
      reason: "BackOff",
      message: "Back-off restarting failed container",
      count: 1,
      firstTimestamp: "2026-11-27T10:00:00Z",
      lastTimestamp: "2026-11-27T10:05:00Z",
      involvedObject: { kind: "Pod", name: "api-1", namespace: "default" },
    })
  })
})

describe("toLogEntry", () => {
  test("prefers timeStampStr over timeStamp and defaults last to false", () => {
    const raw = logEntrySchema.parse({
      content: "level=info msg=hello",
      podName: "api-1",
      timeStamp: "2026-11-27T10:00:00.000000000Z",
      timeStampStr: "2026-11-27T10:00:00Z",
    })
    expect(toLogEntry(raw)).toEqual({
      content: "level=info msg=hello",
      timestamp: "2026-11-27T10:00:00Z",
      podName: "api-1",
      last: false,
    })
  })
})
