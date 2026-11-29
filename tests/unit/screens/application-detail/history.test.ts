import { describe, expect, test } from "bun:test"
import type { RevisionHistoryEntry } from "../../../../src/domain/application.ts"
import {
  deployedAtLabel,
  historyLines,
  shortRevision,
  sourceDetailLabel,
} from "../../../../src/screens/application-detail/history.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

const NOW = Date.UTC(2026, 0, 2, 0, 0, 0)
const FULL_SHA = "a".repeat(40)

function entry(
  partial: Partial<RevisionHistoryEntry> & { id: string; revision: string },
): RevisionHistoryEntry {
  return {
    sources: [{ repoURL: "https://example.com/repo.git", targetRevision: "main", type: "Directory" }],
    ...partial,
  }
}

describe("shortRevision", () => {
  test("shortens a full-length hex SHA to 7 characters", () => {
    expect(shortRevision(FULL_SHA)).toBe(FULL_SHA.slice(0, 7))
  })

  test("leaves a non-SHA revision (e.g. a tag) untouched", () => {
    expect(shortRevision("v1.2.3")).toBe("v1.2.3")
  })
})

describe("deployedAtLabel", () => {
  test('combines the timestamp and relative age, the same as the "Deployed" line', () => {
    const deployedAt = new Date(NOW - 86_400_000).toISOString()
    const label = deployedAtLabel(entry({ id: "0", revision: FULL_SHA, deployedAt }), NOW)
    expect(label).toContain("24h ago")
    expect(label).toContain("2026-01-01")
  })

  test("is undefined when the entry has no deployedAt", () => {
    expect(deployedAtLabel(entry({ id: "0", revision: FULL_SHA }), NOW)).toBeUndefined()
  })
})

describe("sourceDetailLabel", () => {
  test("prefers the chart name when present", () => {
    const label = sourceDetailLabel(
      entry({
        id: "0",
        revision: FULL_SHA,
        sources: [
          { repoURL: "https://example.com/a.git", chart: "grafana", targetRevision: "1.0.0", type: "Helm" },
        ],
      }),
    )
    expect(label).toBe("chart grafana")
  })

  test("falls back to the path when there is no chart", () => {
    const label = sourceDetailLabel(
      entry({
        id: "0",
        revision: FULL_SHA,
        sources: [
          {
            repoURL: "https://example.com/a.git",
            path: "apps/api",
            targetRevision: "main",
            type: "Kustomize",
          },
        ],
      }),
    )
    expect(label).toBe("apps/api")
  })

  test("is undefined with no source recorded", () => {
    expect(sourceDetailLabel(entry({ id: "0", revision: FULL_SHA, sources: [] }))).toBeUndefined()
  })
})

describe("historyLines", () => {
  test("shows an empty state for no history", () => {
    const lines = historyLines([], UNICODE_ICONS, { now: NOW })
    expect(lines).toHaveLength(1)
    expect(lines[0]?.[0]?.text).toBe("No sync history")
  })

  test("renders newest first and marks the last entry as currently deployed", () => {
    const first = entry({
      id: "0",
      revision: FULL_SHA,
      deployedAt: new Date(NOW - 2 * 86_400_000).toISOString(),
    })
    const second = entry({
      id: "1",
      revision: "b".repeat(40),
      deployedAt: new Date(NOW - 86_400_000).toISOString(),
    })
    const lines = historyLines([first, second], UNICODE_ICONS, { now: NOW })
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    const firstEntryIndex = text.indexOf(shortRevision(second.revision))
    const secondEntryIndex = text.indexOf(shortRevision(first.revision))
    expect(firstEntryIndex).toBeGreaterThanOrEqual(0)
    expect(firstEntryIndex).toBeLessThan(secondEntryIndex)
    expect(text).toContain("Current")
  })

  test("shows the deployed-at age and duration when deployStartedAt is present", () => {
    const deployedAt = new Date(NOW - 86_400_000).toISOString()
    const deployStartedAt = new Date(NOW - 86_400_000 - 90_000).toISOString()
    const lines = historyLines(
      [entry({ id: "0", revision: FULL_SHA, deployedAt, deployStartedAt })],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("24h ago")
    expect(text).toContain("took 1m 30s")
  })

  test("omits the duration when deployStartedAt is missing", () => {
    const lines = historyLines(
      [entry({ id: "0", revision: FULL_SHA, deployedAt: new Date(NOW).toISOString() })],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).not.toContain("took")
  })

  test("lists repo/path/chart for a single source", () => {
    const lines = historyLines(
      [
        entry({
          id: "0",
          revision: FULL_SHA,
          sources: [
            {
              repoURL: "https://example.com/app.git",
              path: "apps/api",
              targetRevision: "main",
              type: "Kustomize",
            },
          ],
        }),
      ],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("https://example.com/app.git")
    expect(text).toContain("apps/api")
    expect(text).toContain("@main")
  })

  test("lists every source of a multi-source entry", () => {
    const lines = historyLines(
      [
        entry({
          id: "0",
          revision: FULL_SHA,
          sources: [
            { repoURL: "https://example.com/a.git", chart: "a", targetRevision: "1.0.0", type: "Helm" },
            { repoURL: "https://example.com/b.git", targetRevision: "main", type: "Directory" },
          ],
        }),
      ],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("#1")
    expect(text).toContain("#2")
    expect(text).toContain("chart a")
  })

  test("shows every revision of a multi-source history entry", () => {
    const lines = historyLines(
      [entry({ id: "0", revision: FULL_SHA, revisions: [FULL_SHA, "b".repeat(40)] })],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain(shortRevision(FULL_SHA))
    expect(text).toContain(shortRevision("b".repeat(40)))
  })

  test("marks a recorded entry with no sources", () => {
    const lines = historyLines([entry({ id: "0", revision: FULL_SHA, sources: [] })], UNICODE_ICONS, {
      now: NOW,
    })
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("No source recorded")
  })
})
