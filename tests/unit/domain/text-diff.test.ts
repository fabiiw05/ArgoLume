import { describe, expect, test } from "bun:test"
import { unifiedDiff } from "../../../src/domain/text-diff.ts"

const render = (lines: ReturnType<typeof unifiedDiff>) =>
  lines.map((l) => {
    if (l.kind === "hunk") return l.text
    const marker = l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "
    return `${marker}${l.text}`
  })

describe("unifiedDiff", () => {
  test("is empty for identical texts", () => {
    expect(unifiedDiff("a\nb\n", "a\nb\n")).toEqual([])
  })

  test("is empty for two empty texts", () => {
    expect(unifiedDiff("", "")).toEqual([])
  })

  test("marks a replaced line and keeps its context", () => {
    const diff = unifiedDiff("a\nb\nc\n", "a\nB\nc\n")
    expect(render(diff)).toEqual(["@@ -1,3 +1,3 @@", " a", "-b", "+B", " c"])
  })

  test("reports every line of a new text as added", () => {
    const diff = unifiedDiff("", "a\nb\n")
    expect(render(diff)).toEqual(["@@ -0,0 +1,2 @@", "+a", "+b"])
  })

  test("reports every line of a removed text", () => {
    const diff = unifiedDiff("a\nb\n", "")
    expect(render(diff)).toEqual(["@@ -1,2 +0,0 @@", "-a", "-b"])
  })

  test("keeps the indices of both sides so callers can map lines back", () => {
    const diff = unifiedDiff("a\nb\n", "a\nB\n")
    const removed = diff.find((l) => l.kind === "removed")
    const added = diff.find((l) => l.kind === "added")
    expect(removed).toMatchObject({ oldIndex: 1, text: "b" })
    expect(removed?.newIndex).toBeUndefined()
    expect(added).toMatchObject({ newIndex: 1, text: "B" })
    expect(added?.oldIndex).toBeUndefined()
  })

  test("elides unchanged regions outside the context window", () => {
    const a = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n")
    const b = a.replace("line 15", "line fifteen")
    const diff = unifiedDiff(a, b, { context: 2 })
    expect(render(diff)).toEqual([
      "@@ -14,5 +14,5 @@",
      " line 13",
      " line 14",
      "-line 15",
      "+line fifteen",
      " line 16",
      " line 17",
    ])
  })

  test("emits one hunk per distant change", () => {
    const a = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n")
    const b = a.replace("line 2", "changed 2").replace("line 25", "changed 25")
    const hunks = unifiedDiff(a, b, { context: 1 }).filter((l) => l.kind === "hunk")
    expect(hunks.map((h) => h.text)).toEqual(["@@ -2,3 +2,3 @@", "@@ -25,3 +25,3 @@"])
  })

  test("handles insertions and deletions in the same comparison", () => {
    const diff = unifiedDiff("a\nb\nc\n", "a\nc\nd\n")
    expect(render(diff)).toEqual(["@@ -1,3 +1,3 @@", " a", "-b", " c", "+d"])
  })

  test("degrades to a whole-block replacement instead of exploding on a huge edit", () => {
    const a = Array.from({ length: 200 }, (_, i) => `a${i}`).join("\n")
    const b = Array.from({ length: 200 }, (_, i) => `b${i}`).join("\n")
    const diff = unifiedDiff(a, b, { maxEdits: 4 })
    expect(diff.filter((l) => l.kind === "removed")).toHaveLength(200)
    expect(diff.filter((l) => l.kind === "added")).toHaveLength(200)
    expect(diff.filter((l) => l.kind === "context")).toHaveLength(0)
  })

  test("treats a missing trailing newline the same as a present one", () => {
    expect(unifiedDiff("a\nb", "a\nb\n")).toEqual([])
  })

  test("handles CRLF input", () => {
    const diff = unifiedDiff("a\r\nb\r\n", "a\r\nB\r\n")
    expect(render(diff)).toEqual(["@@ -1,2 +1,2 @@", " a", "-b", "+B"])
  })
})
