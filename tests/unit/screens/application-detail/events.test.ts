import { describe, expect, test } from "bun:test"
import type { ArgoEvent } from "../../../../src/domain/resource.ts"
import { eventsLines } from "../../../../src/screens/application-detail/events.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

const NOW = Date.UTC(2026, 0, 1, 0, 10, 0)

function event(partial: Partial<ArgoEvent> & { reason: string }): ArgoEvent {
  return {
    type: "Normal",
    count: 1,
    involvedObject: { kind: "Pod", name: "pod-a", namespace: "ns" },
    ...partial,
  }
}

describe("eventsLines", () => {
  test("shows an empty state when there are no events", () => {
    const lines = eventsLines([], UNICODE_ICONS, { now: NOW })
    expect(lines).toHaveLength(1)
    expect(lines[0]?.[0]?.text).toBe("No events")
  })

  test("renders type as text (never color alone), reason and involved object", () => {
    const lines = eventsLines(
      [event({ reason: "Scheduled", lastTimestamp: new Date(NOW - 60_000).toISOString() })],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines[0]?.map((s) => s.text).join("")
    expect(text).toContain("Normal")
    expect(text).toContain("Scheduled")
    expect(text).toContain("ns/Pod/pod-a")
  })

  test("shows the age relative to now", () => {
    const lines = eventsLines(
      [event({ reason: "Pulled", lastTimestamp: new Date(NOW - 5 * 60_000).toISOString() })],
      UNICODE_ICONS,
      { now: NOW },
    )
    const text = lines[0]?.map((s) => s.text).join("")
    expect(text).toContain("5m ago")
  })

  test("shows a count only when greater than one", () => {
    const single = eventsLines(
      [event({ reason: "Pulled", count: 1, lastTimestamp: new Date(NOW).toISOString() })],
      UNICODE_ICONS,
      { now: NOW },
    )
    const multi = eventsLines(
      [event({ reason: "BackOff", count: 4, lastTimestamp: new Date(NOW).toISOString() })],
      UNICODE_ICONS,
      { now: NOW },
    )
    expect(single[0]?.map((s) => s.text).join("")).not.toContain("x4")
    expect(multi[0]?.map((s) => s.text).join("")).toContain("x4")
  })

  test("sorts newest first", () => {
    const older = event({ reason: "Old", lastTimestamp: new Date(NOW - 60_000).toISOString() })
    const newer = event({ reason: "New", lastTimestamp: new Date(NOW).toISOString() })
    const lines = eventsLines([older, newer], UNICODE_ICONS, { now: NOW })
    expect(lines[0]?.map((s) => s.text).join("")).toContain("New")
    expect(lines[1]?.map((s) => s.text).join("")).toContain("Old")
  })

  test("truncates a long message to the given width", () => {
    const lines = eventsLines(
      [event({ reason: "Pulled", message: "x".repeat(200), lastTimestamp: new Date(NOW).toISOString() })],
      UNICODE_ICONS,
      { now: NOW, width: 40 },
    )
    const width = lines[0]?.reduce((sum, s) => sum + s.text.length, 0) ?? 0
    expect(width).toBeLessThanOrEqual(40)
  })

  test("marks Warning events distinctly from Normal", () => {
    const lines = eventsLines(
      [event({ type: "Warning", reason: "BackOff", lastTimestamp: new Date(NOW).toISOString() })],
      UNICODE_ICONS,
      { now: NOW },
    )
    expect(lines[0]?.map((s) => s.text).join("")).toContain("Warning")
    expect(lines[0]?.some((s) => s.fg === "warning")).toBe(true)
  })
})
