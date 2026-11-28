import { describe, expect, test } from "bun:test"
import type { ApplicationWatchEvent } from "../../src/api/data-source.ts"
import { ArgoApiError } from "../../src/api/errors.ts"
import { toApplicationWatchEvent } from "../../src/api/mappers.ts"
import type { ApiApplicationWatchEvent } from "../../src/api/schemas.ts"
import type { Application } from "../../src/domain/application.ts"
import { decideWatchRecovery } from "../../src/hooks/queries.ts"
import { applyApplicationWatchEvent, isStaleWatchEvent } from "../../src/hooks/use-application-watch.ts"

function app(name: string, overrides: Partial<Application> = {}): Application {
  return {
    key: `argocd/${name}`,
    name,
    namespace: "argocd",
    project: "default",
    labels: {},
    health: { status: "Healthy" },
    sync: { status: "Synced", revisions: [] },
    destination: {},
    sources: [],
    multiSource: false,
    autoSync: { enabled: false, prune: false, selfHeal: false },
    syncOptions: [],
    conditions: [],
    history: [],
    resources: [],
    images: [],
    externalURLs: [],
    ...overrides,
  }
}

function event(
  type: ApplicationWatchEvent["type"],
  application: Application,
  resourceVersion?: string,
): ApplicationWatchEvent {
  return { type, application, resourceVersion }
}

describe("applyApplicationWatchEvent", () => {
  test("ADDED inserts an application not yet in the cache", () => {
    const next = applyApplicationWatchEvent([], event("ADDED", app("grafana"), "10"))
    expect(next.map((a) => a.name)).toEqual(["grafana"])
  })

  test("MODIFIED replaces the existing entry by key", () => {
    const updated = app("grafana", { health: { status: "Degraded" } })
    const next = applyApplicationWatchEvent([app("grafana")], event("MODIFIED", updated, "11"))
    expect(next).toHaveLength(1)
    expect(next[0]?.health.status).toBe("Degraded")
  })

  test("DELETED removes an existing entry", () => {
    const next = applyApplicationWatchEvent(
      [app("grafana"), app("mimir")],
      event("DELETED", app("grafana"), "12"),
    )
    expect(next.map((a) => a.name)).toEqual(["mimir"])
  })

  test("DELETED for an application already filtered out of the view is a no-op (same reference)", () => {
    const current = [app("mimir")]
    const next = applyApplicationWatchEvent(current, event("DELETED", app("grafana"), "12"))
    expect(next).toBe(current)
  })

  test("an unrecognized event type is a no-op (same reference)", () => {
    const current = [app("grafana")]
    const next = applyApplicationWatchEvent(current, event("UNKNOWN", app("mimir"), "1"))
    expect(next).toBe(current)
  })
})

describe("isStaleWatchEvent", () => {
  test("an older resourceVersion than last seen is stale", () => {
    expect(isStaleWatchEvent("20", event("MODIFIED", app("grafana"), "15"))).toBe(true)
  })

  test("a newer or equal resourceVersion is not stale", () => {
    expect(isStaleWatchEvent("20", event("MODIFIED", app("grafana"), "21"))).toBe(false)
    expect(isStaleWatchEvent("20", event("MODIFIED", app("grafana"), "20"))).toBe(false)
  })

  test("nothing seen yet, or no resourceVersion on the event, is never stale", () => {
    expect(isStaleWatchEvent(undefined, event("MODIFIED", app("grafana"), "1"))).toBe(false)
    expect(isStaleWatchEvent("20", event("MODIFIED", app("grafana")))).toBe(false)
  })
})

describe("decideWatchRecovery", () => {
  test("reconnects retryable errors with the polling backoff, up to a cap", () => {
    const first = decideWatchRecovery(0, new ArgoApiError("network", "down"), 15_000)
    expect(first).toEqual({ kind: "reconnect", delayMs: 30_000 })
    const second = decideWatchRecovery(1, new ArgoApiError("network", "down"), 15_000)
    expect(second).toEqual({ kind: "reconnect", delayMs: 60_000 })
  })

  test("falls back once retries are exhausted", () => {
    const decision = decideWatchRecovery(2, new ArgoApiError("network", "down"), 15_000)
    expect(decision).toEqual({ kind: "fallback" })
  })

  test("falls back immediately on a non-retryable error instead of retrying in a tight loop", () => {
    const auth = decideWatchRecovery(0, new ArgoApiError("authentication", "no"), 15_000)
    expect(auth).toEqual({ kind: "fallback" })
    const permission = decideWatchRecovery(0, new ArgoApiError("permission", "no"), 15_000)
    expect(permission).toEqual({ kind: "fallback" })
  })

  test("treats a clean stream close (no error) like a drop", () => {
    expect(decideWatchRecovery(0, undefined, 15_000)).toEqual({ kind: "reconnect", delayMs: 30_000 })
  })
})

describe("toApplicationWatchEvent", () => {
  const baseApplication: NonNullable<ApiApplicationWatchEvent["application"]> = {
    metadata: { name: "grafana", namespace: "argocd", resourceVersion: "42" },
    spec: { project: "observability" },
    status: { health: { status: "Healthy" }, sync: { status: "Synced" } },
  }

  test("maps a known type and carries the resourceVersion", () => {
    const mapped = toApplicationWatchEvent({ type: "MODIFIED", application: baseApplication })
    expect(mapped.type).toBe("MODIFIED")
    expect(mapped.resourceVersion).toBe("42")
    expect(mapped.application.name).toBe("grafana")
  })

  test("maps an unrecognized type to UNKNOWN instead of throwing", () => {
    const mapped = toApplicationWatchEvent({ type: "BOOKMARK", application: baseApplication })
    expect(mapped.type).toBe("UNKNOWN")
  })

  test("throws when the event carries no application", () => {
    expect(() => toApplicationWatchEvent({ type: "ADDED" })).toThrow(ArgoApiError)
  })
})
