import { describe, expect, test } from "bun:test"
import { toApplication } from "../../../src/api/mappers.ts"
import { applicationListSchema } from "../../../src/api/schemas.ts"
import {
  displayRevision,
  isSyncFailed,
  sourceTypeLabel,
  summarizeApplications,
} from "../../../src/domain/application.ts"
import fixture from "../../fixtures/applications.json"

const apps = (applicationListSchema.parse(fixture).items ?? []).map(toApplication)
const byName = (name: string) => {
  const app = apps.find((a) => a.name === name)
  if (!app) throw new Error(name)
  return app
}

describe("toApplication", () => {
  test("maps a single-source Helm application", () => {
    const app = byName("grafana")
    expect(app.key).toBe("argocd/grafana")
    expect(app.project).toBe("observability")
    expect(app.health.status).toBe("Healthy")
    expect(app.sync.status).toBe("Synced")
    expect(app.multiSource).toBe(false)
    expect(app.sources[0]?.type).toBe("Helm")
    expect(app.autoSync).toEqual({ enabled: true, prune: true, selfHeal: true })
    expect(app.operation?.automated).toBe(true)
    expect(app.lastSyncedAt).toBe("2026-11-26T10:00:30Z")
    expect(app.externalURLs).toEqual(["https://grafana.example.com"])
  })

  test("maps multi-source applications and respects automated.enabled=false", () => {
    const app = byName("mimir")
    expect(app.multiSource).toBe(true)
    expect(app.sources).toHaveLength(2)
    expect(app.sources[0]?.type).toBe("Helm")
    expect(app.sources[1]?.ref).toBe("values")
    expect(sourceTypeLabel(app)).toBe("Multi-source")
    expect(app.autoSync.enabled).toBe(false)
    expect(app.destination.name).toBe("prod-east-1")
  })

  test("detects Kustomize, failed syncs and conditions", () => {
    const app = byName("tempo")
    expect(app.namespace).toBe("team-a")
    expect(app.sources[0]?.type).toBe("Kustomize")
    expect(app.health.status).toBe("Degraded")
    expect(isSyncFailed(app)).toBe(true)
    expect(app.conditions[0]?.type).toBe("SyncError")
    expect(displayRevision(app)).toBe("0123456")
  })

  test("normalizes unknown or missing values safely", () => {
    const app = byName("loki")
    expect(app.health.status).toBe("Unknown")
    expect(app.sync.status).toBe("Unknown")
    expect(app.project).toBe("default")
    expect(app.sources).toEqual([])
    expect(app.operation).toBeUndefined()
    expect(displayRevision(app)).toBe("-")
  })
})

describe("summarizeApplications", () => {
  test("counts health and sync independently", () => {
    const s = summarizeApplications(apps)
    expect(s.total).toBe(4)
    expect(s.health.Healthy).toBe(2)
    expect(s.health.Degraded).toBe(1)
    expect(s.health.Unknown).toBe(1)
    expect(s.sync.Synced).toBe(2)
    expect(s.sync.OutOfSync).toBe(1)
    expect(s.sync.Unknown).toBe(1)
    expect(s.syncFailed).toBe(1)
  })
})
