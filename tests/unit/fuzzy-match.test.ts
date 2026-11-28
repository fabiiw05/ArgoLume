import { describe, expect, test } from "bun:test"
import { type FuzzyMatch, fuzzyMatch, rankByQuery } from "../../src/screens/palette/fuzzy-match.ts"

function assertMatch(match: FuzzyMatch | null): FuzzyMatch {
  if (!match) throw new Error("expected a match")
  return match
}

describe("fuzzyMatch", () => {
  test("empty query matches everything with score 0", () => {
    expect(fuzzyMatch("", "Sync Application")).toEqual({ score: 0, indices: [] })
    expect(fuzzyMatch("", "")).toEqual({ score: 0, indices: [] })
  })

  test("no match when query is not a subsequence", () => {
    expect(fuzzyMatch("xyz", "Sync Application")).toBeNull()
    expect(fuzzyMatch("syncx", "Sync")).toBeNull()
  })

  test("query longer than target never matches", () => {
    expect(fuzzyMatch("sync application", "sync")).toBeNull()
  })

  test("is case-insensitive", () => {
    const lower = fuzzyMatch("sync", "Sync Application")
    const upper = fuzzyMatch("SYNC", "Sync Application")
    expect(lower).not.toBeNull()
    expect(upper).not.toBeNull()
    expect(lower?.score).toBe(upper?.score)
    expect(lower?.indices).toEqual(upper?.indices)
  })

  test("matches a subsequence across word boundaries", () => {
    const match = fuzzyMatch("sapp", "Sync Application")
    expect(match).not.toBeNull()
    // "s" from Sync, "app" from Application.
    expect(match?.indices).toEqual([0, 5, 6, 7])
  })

  test("prefers a prefix match over a mid-string match", () => {
    const prefix = assertMatch(fuzzyMatch("syn", "Sync Application"))
    const mid = assertMatch(fuzzyMatch("pli", "Sync Application"))
    expect(prefix.score).toBeGreaterThan(mid.score)
  })

  test("prefers a word-boundary match over a mid-word match of the same length", () => {
    const boundary = assertMatch(fuzzyMatch("a", "Toggle Application"))
    const midWord = assertMatch(fuzzyMatch("p", "Toggle Application"))
    expect(boundary.score).toBeGreaterThan(midWord.score)
  })

  test("prefers consecutive runs over scattered matches of equal length", () => {
    const consecutive = assertMatch(fuzzyMatch("syn", "Sync"))
    const scattered = assertMatch(fuzzyMatch("syn", "Sx y zn"))
    expect(consecutive.score).toBeGreaterThan(scattered.score)
  })

  test("ranks a shorter target higher for an equally good match", () => {
    const short = assertMatch(fuzzyMatch("sync", "Sync"))
    const long = assertMatch(fuzzyMatch("sync", "Sync Sync Sync Sync Sync"))
    expect(short.score).toBeGreaterThan(long.score)
  })

  test("is a pure, deterministic function", () => {
    const a = fuzzyMatch("app", "Open in Argo CD Web UI")
    const b = fuzzyMatch("app", "Open in Argo CD Web UI")
    expect(a).toEqual(b)
  })
})

describe("rankByQuery", () => {
  interface Item {
    id: string
    label: string
    description: string
  }

  const items: Item[] = [
    { id: "sync", label: "Sync Application", description: "Sync application" },
    { id: "syncOptions", label: "Sync with Options", description: "Sync with options" },
    { id: "hardRefresh", label: "Hard Refresh", description: "Hard refresh (force reconciliation)" },
    { id: "themes", label: "Change Theme", description: "Change theme" },
  ]

  const rank = (query: string) =>
    rankByQuery(
      query,
      items,
      (i) => i.label,
      (i) => i.description,
    )

  test("drops items matching neither label nor description", () => {
    const result = rank("zzz")
    expect(result).toEqual([])
  })

  test("ranks label matches above description-only matches", () => {
    // "reconciliation" only appears in hardRefresh's description.
    const result = rank("reconc")
    expect(result.map((r) => r.item.id)).toEqual(["hardRefresh"])
    expect(result[0]?.descriptionMatched).toBe(true)
    expect(result[0]?.labelIndices).toEqual([])

    const labelMatch = rank("sync")
    expect(labelMatch.every((r) => !r.descriptionMatched)).toBe(true)
  })

  test("orders by relevance, best match first", () => {
    const result = rank("sync")
    expect(result.map((r) => r.item.id)).toEqual(["sync", "syncOptions"])
  })

  test("preserves input order for equal scores (stable tie-break)", () => {
    const tied: Item[] = [
      { id: "a", label: "Sync", description: "" },
      { id: "b", label: "Sync", description: "" },
      { id: "c", label: "Sync", description: "" },
    ]
    const result = rankByQuery(
      "sync",
      tied,
      (i) => i.label,
      (i) => i.description,
    )
    expect(result.map((r) => r.item.id)).toEqual(["a", "b", "c"])
  })

  test("empty query matches every item with no highlighted indices", () => {
    const result = rank("")
    expect(result).toHaveLength(items.length)
    expect(result.every((r) => r.labelIndices.length === 0 && !r.descriptionMatched)).toBe(true)
  })
})
