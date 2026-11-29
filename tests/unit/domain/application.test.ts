import { describe, expect, test } from "bun:test"
import type { Application, RevisionHistoryEntry } from "../../../src/domain/application.ts"
import { previousHistoryEntry } from "../../../src/domain/application.ts"

function entry(id: string, revision: string): RevisionHistoryEntry {
  return { id, revision, sources: [] }
}

function appWithHistory(history: RevisionHistoryEntry[]): Application {
  return {
    key: "argocd/demo",
    name: "demo",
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
    history,
    resources: [],
    images: [],
    externalURLs: [],
  }
}

describe("previousHistoryEntry", () => {
  test("is undefined for an empty history", () => {
    expect(previousHistoryEntry(appWithHistory([]))).toBeUndefined()
  })

  test("is undefined for a single entry — the currently deployed revision is never a rollback target", () => {
    const app = appWithHistory([entry("0", "a".repeat(40))])
    expect(previousHistoryEntry(app)).toBeUndefined()
  })

  test("returns the entry before the current one, not the current one, for a multi-entry history", () => {
    const first = entry("0", "a".repeat(40))
    const second = entry("1", "b".repeat(40))
    const current = entry("2", "c".repeat(40))
    const app = appWithHistory([first, second, current])
    const target = previousHistoryEntry(app)
    expect(target?.id).toBe("1")
    expect(target).not.toBe(current)
  })
})
