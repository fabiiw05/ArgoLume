import { describe, expect, test } from "bun:test"
import type { LogEntry } from "../../../../src/domain/resource.ts"
import {
  filterLogEntries,
  logLines,
  logStatusLine,
  logWindow,
} from "../../../../src/screens/application-detail/logs.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

function entry(partial: Partial<LogEntry> & { content: string }): LogEntry {
  return { last: false, ...partial }
}

describe("logLines", () => {
  test("shows an empty state for no output", () => {
    const lines = logLines([], { width: 40 })
    expect(lines[0]?.[0]?.text).toBe("No log output")
  })

  test("omits the pod prefix when only one pod is present", () => {
    const lines = logLines([entry({ content: "hello", podName: "pod-a" })], { width: 40 })
    const text = lines[0]?.map((s) => s.text).join("")
    expect(text).not.toContain("pod-a")
    expect(text).toContain("hello")
  })

  test("prefixes the pod name when several pods are mixed", () => {
    const lines = logLines(
      [entry({ content: "hello", podName: "pod-a" }), entry({ content: "world", podName: "pod-b" })],
      { width: 60 },
    )
    expect(lines[0]?.some((s) => s.text.includes("pod-a"))).toBe(true)
    expect(lines[1]?.some((s) => s.text.includes("pod-b"))).toBe(true)
  })

  test("shows the timestamp by default and can hide it", () => {
    const entries = [entry({ content: "hello", timestamp: "2026-01-01T00:00:00Z" })]
    const withTs = logLines(entries, { width: 60 })
      .flat()
      .map((s) => s.text)
      .join("")
    const withoutTs = logLines(entries, { width: 60, showTimestamp: false })
      .flat()
      .map((s) => s.text)
      .join("")
    expect(withTs).toContain("2026-01-01")
    expect(withoutTs).not.toContain("2026-01-01")
  })

  test("truncates content to fit the available width", () => {
    const long = "x".repeat(200)
    const lines = logLines([entry({ content: long })], { width: 20 })
    const width = lines[0]?.reduce((sum, s) => sum + s.text.length, 0) ?? 0
    expect(width).toBeLessThanOrEqual(20)
  })
})

describe("logStatusLine", () => {
  test("includes text for every state, never just color", () => {
    expect(logStatusLine("following", UNICODE_ICONS)[0]?.text).toContain("Following")
    expect(logStatusLine("stopped", UNICODE_ICONS)[0]?.text).toContain("Stopped")
    const errored = logStatusLine("error", UNICODE_ICONS, { error: "boom" })
    expect(errored[0]?.text).toContain("Error")
    expect(errored[0]?.text).toContain("boom")
  })
})

describe("filterLogEntries", () => {
  const entries = [entry({ content: "INFO hello" }), entry({ content: "ERROR boom" })]

  test("returns everything for an empty query", () => {
    expect(filterLogEntries(entries, "")).toHaveLength(2)
  })

  test("filters case-insensitively by substring", () => {
    expect(filterLogEntries(entries, "error")).toHaveLength(1)
    expect(filterLogEntries(entries, "ERROR")).toHaveLength(1)
    expect(filterLogEntries(entries, "nomatch")).toHaveLength(0)
  })
})

describe("logWindow", () => {
  test("clamps the offset into [0, total-height]", () => {
    expect(logWindow(100, -5, 10)).toEqual({ start: 0, end: 10 })
    expect(logWindow(100, 95, 10)).toEqual({ start: 90, end: 100 })
    expect(logWindow(100, 50, 10)).toEqual({ start: 50, end: 60 })
  })

  test("never exceeds total when the window is larger than the content", () => {
    expect(logWindow(3, 0, 10)).toEqual({ start: 0, end: 3 })
  })

  test("handles an empty log", () => {
    expect(logWindow(0, 0, 10)).toEqual({ start: 0, end: 0 })
  })
})
