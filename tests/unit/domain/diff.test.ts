import { describe, expect, test } from "bun:test"
import { parseUnifiedDiff } from "../../../src/domain/diff.ts"

describe("parseUnifiedDiff", () => {
  test("classifies headers, hunks, additions, removals and context", () => {
    const diff = ["--- target", "+++ live", "@@ -1,2 +1,2 @@", " unchanged", "-old", "+new"].join("\n")
    expect(parseUnifiedDiff(diff)).toEqual([
      { kind: "header", text: "--- target" },
      { kind: "header", text: "+++ live" },
      { kind: "hunk", text: "@@ -1,2 +1,2 @@" },
      { kind: "context", text: "unchanged" },
      { kind: "removed", text: "old" },
      { kind: "added", text: "new" },
    ])
  })

  test("returns an empty array for an empty diff", () => {
    expect(parseUnifiedDiff("")).toEqual([])
  })

  test("tolerates malformed input (no leading markers) as context", () => {
    expect(parseUnifiedDiff("just some text\nmore text")).toEqual([
      { kind: "context", text: "just some text" },
      { kind: "context", text: "more text" },
    ])
  })

  test("handles CRLF line endings", () => {
    const diff = "--- target\r\n+++ live\r\n-old\r\n+new\r\n"
    expect(parseUnifiedDiff(diff)).toEqual([
      { kind: "header", text: "--- target" },
      { kind: "header", text: "+++ live" },
      { kind: "removed", text: "old" },
      { kind: "added", text: "new" },
    ])
  })

  test("drops a single trailing blank line but keeps intentional blank context lines", () => {
    const parsed = parseUnifiedDiff("-a\n+b\n")
    expect(parsed).toEqual([
      { kind: "removed", text: "a" },
      { kind: "added", text: "b" },
    ])
  })

  test("never throws on arbitrary input", () => {
    expect(() => parseUnifiedDiff("+++\n---\n@@\n+\n-\n \n\u0000")).not.toThrow()
  })
})
