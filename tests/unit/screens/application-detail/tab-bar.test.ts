import { describe, expect, test } from "bun:test"
import { detailTabBarSegments } from "../../../../src/screens/application-detail/tab-bar.ts"
import { DETAIL_TABS, type DetailTabId } from "../../../../src/screens/application-detail/tabs.ts"
import { displayWidth } from "../../../../src/utils/text.ts"

function text(segments: ReturnType<typeof detailTabBarSegments>): string {
  return segments.map((s) => s.text).join("")
}

function totalWidth(segments: ReturnType<typeof detailTabBarSegments>): number {
  return segments.reduce((sum, s) => sum + displayWidth(s.text), 0)
}

function activeSegments(segments: ReturnType<typeof detailTabBarSegments>) {
  return segments.filter((s) => s.bg === "primary")
}

const RUNNING_ICON = "R"
const WIDTHS = [20, 40, 60, 80, 120]

const plainCellText = (label: string, num: number) => ` ${num} ${label} `
const plainTotal = DETAIL_TABS.reduce((sum, tab, i) => sum + displayWidth(plainCellText(tab.label, i + 1)), 0)
const fullStatusWidth = displayWidth(`${RUNNING_ICON} syncing…`) + 2
const compactStatusWidth = displayWidth(`${RUNNING_ICON} sync`) + 2

describe("detailTabBarSegments", () => {
  for (const width of WIDTHS) {
    for (const tab of DETAIL_TABS) {
      test(`active tab "${tab.id}" stays visible and highlighted at width ${width}`, () => {
        const segments = detailTabBarSegments(tab.id, { width, runningIcon: RUNNING_ICON })
        expect(totalWidth(segments)).toBeLessThanOrEqual(width)
        const active = activeSegments(segments)
        expect(active.length).toBeGreaterThan(0)
        const number = DETAIL_TABS.indexOf(tab) + 1
        expect(active.map((s) => s.text).join("")).toContain(String(number))
      })
    }
  }

  test("never exceeds the budget even with a suffix and a full status, across every active tab", () => {
    for (const tab of DETAIL_TABS as readonly { id: DetailTabId }[]) {
      for (const width of WIDTHS) {
        const segments = detailTabBarSegments(tab.id, {
          width,
          runningIcon: RUNNING_ICON,
          tracking: true,
          fetching: true,
          diffChangedCount: 3,
          logsState: "following",
        })
        expect(totalWidth(segments)).toBeLessThanOrEqual(width)
      }
    }
  })

  test("shows the diff suffix and full status when there is room for both", () => {
    const width = plainTotal + 4 + fullStatusWidth // diff cell grows by 4 (" (3)"), status fits too
    const segments = detailTabBarSegments("diff", {
      width,
      runningIcon: RUNNING_ICON,
      tracking: true,
      diffChangedCount: 3,
    })
    expect(text(segments)).toContain("(3)")
    expect(text(segments)).toContain("syncing…")
  })

  test("drops the per-tab suffix before touching the status", () => {
    const width = plainTotal + fullStatusWidth
    const segments = detailTabBarSegments("diff", {
      width,
      runningIcon: RUNNING_ICON,
      tracking: true,
      diffChangedCount: 3,
    })
    expect(text(segments)).not.toContain("(3)")
    expect(text(segments)).toContain("syncing…")
    expect(text(segments)).toContain("Diff")
  })

  test("shrinks the status to an icon and a short word before shrinking tab labels", () => {
    const width = plainTotal + compactStatusWidth
    const segments = detailTabBarSegments("overview", { width, runningIcon: RUNNING_ICON, tracking: true })
    expect(text(segments)).not.toContain("syncing…")
    expect(text(segments)).toContain("sync")
    // Every tab still has its full label at this width.
    for (const tab of DETAIL_TABS) expect(text(segments)).toContain(tab.label)
  })

  test("drops the status entirely before reducing inactive tabs to bare numbers", () => {
    const width = plainTotal
    const segments = detailTabBarSegments("overview", { width, runningIcon: RUNNING_ICON, tracking: true })
    expect(text(segments)).not.toContain("sync")
    for (const tab of DETAIL_TABS) expect(text(segments)).toContain(tab.label)
  })

  test("reduces inactive tabs to bare numbers while keeping the active tab's full label", () => {
    const segments = detailTabBarSegments("history", { width: 50, runningIcon: RUNNING_ICON })
    expect(text(segments)).toContain("History")
    expect(text(segments)).not.toContain("Overview")
    expect(text(segments)).not.toContain("Resources")
    expect(totalWidth(segments)).toBeLessThanOrEqual(50)
    const active = activeSegments(segments)
    expect(active.map((s) => s.text).join("")).toContain("History")
  })

  test("windows around the active tab with an ellipsis once bare numbers still overflow", () => {
    const segments = detailTabBarSegments("history", { width: 20, runningIcon: RUNNING_ICON })
    expect(totalWidth(segments)).toBeLessThanOrEqual(20)
    expect(text(segments)).toContain("…")
    expect(text(segments)).toContain("History")
    expect(text(segments)).not.toContain("Overview")
  })

  test("clips the active tab's own label as a last resort when it alone cannot fit", () => {
    const segments = detailTabBarSegments("resources", { width: 5, runningIcon: RUNNING_ICON })
    expect(totalWidth(segments)).toBeLessThanOrEqual(5)
    const active = activeSegments(segments)
    expect(active.length).toBe(1)
  })

  test("status is conveyed with words, not colour alone, and uses only semantic tokens", () => {
    const segments = detailTabBarSegments("overview", {
      width: 120,
      runningIcon: RUNNING_ICON,
      tracking: true,
      fetching: true,
    })
    const status = segments.find((s) => s.fg === "info")
    expect(status?.text).toContain("syncing")
    expect(status?.text).toContain("refreshing")
    for (const segment of segments) {
      if (segment.fg) expect(["background", "muted", "info"]).toContain(segment.fg)
      if (segment.bg) expect(segment.bg).toBe("primary")
    }
  })
})
