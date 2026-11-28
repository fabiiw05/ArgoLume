import { describe, expect, test } from "bun:test"
import { computeLayout } from "../../src/components/layout/compute-layout.ts"
import { resolveColumns, scrollWindow } from "../../src/components/table/columns.ts"
import { applicationColumns } from "../../src/screens/applications/columns.ts"
import { displayWidth, fit, sanitize, truncate } from "../../src/utils/text.ts"
import { formatAge } from "../../src/utils/time.ts"

describe("computeLayout", () => {
  test("wide terminals split list and preview side by side", () => {
    const l = computeLayout({ width: 200, height: 50, showDashboard: true, showPreview: true })
    expect(l.previewMode).toBe("side")
    expect(l.listWidth + l.previewWidth).toBe(200)
    expect(l.tableRows).toBe(50 - 3 - 4)
  })

  test("tall narrow terminals use a bottom preview; small ones none", () => {
    expect(
      computeLayout({ width: 100, height: 40, showDashboard: true, showPreview: true }).previewMode,
    ).toBe("bottom")
    expect(
      computeLayout({ width: 100, height: 20, showDashboard: true, showPreview: true }).previewMode,
    ).toBe("none")
    expect(
      computeLayout({ width: 200, height: 50, showDashboard: true, showPreview: false }).previewMode,
    ).toBe("none")
  })

  test("flags too-small terminals and hides the dashboard on short ones", () => {
    expect(computeLayout({ width: 30, height: 20, showDashboard: true, showPreview: true }).tooSmall).toBe(
      true,
    )
    expect(
      computeLayout({ width: 80, height: 12, showDashboard: true, showPreview: true }).dashboardHeight,
    ).toBe(0)
    expect(computeLayout({ width: 79, height: 30, showDashboard: true, showPreview: true }).compact).toBe(
      true,
    )
  })
})

describe("resolveColumns", () => {
  const cols = applicationColumns({ showNamespace: true })
  const total = (r: ReturnType<typeof resolveColumns>) =>
    r.reduce((s, c) => s + c.resolvedWidth, 0) + r.length - 1

  test("drops low-priority columns first and never overflows", () => {
    for (const width of [38, 60, 80, 100, 140, 220]) {
      const r = resolveColumns(cols, width)
      expect(total(r)).toBeLessThanOrEqual(width)
      expect(r.map((c) => c.id)).toContain("name")
      expect(r.map((c) => c.id)).toContain("health")
      expect(r.map((c) => c.id)).toContain("sync")
    }
    expect(resolveColumns(cols, 60).map((c) => c.id)).not.toContain("age")
    expect(resolveColumns(cols, 220).map((c) => c.id)).toContain("age")
  })

  test("respects flex maxWidth", () => {
    const name = resolveColumns(cols, 400).find((c) => c.id === "name")
    expect(name?.resolvedWidth).toBe(48)
  })
})

describe("scrollWindow", () => {
  test("keeps the cursor visible", () => {
    expect(scrollWindow(0, 0, 10, 5)).toBe(0)
    expect(scrollWindow(15, 0, 10, 100)).toBe(6)
    expect(scrollWindow(3, 6, 10, 100)).toBe(3)
    expect(scrollWindow(99, 0, 10, 100)).toBe(90)
  })
})

describe("text utilities", () => {
  test("truncate respects display width for wide characters", () => {
    expect(truncate("grafana", 10)).toBe("grafana")
    expect(truncate("very-long-application-name", 10)).toBe("very-long…")
    const jp = truncate("アプリケーション名", 7)
    expect(displayWidth(jp)).toBeLessThanOrEqual(7)
    expect(fit("abc", 5)).toBe("abc  ")
    expect(fit("abc", 5, "right")).toBe("  abc")
    expect(displayWidth(fit("日本語テキスト", 6))).toBe(6)
  })

  test("sanitize strips terminal control sequences", () => {
    expect(sanitize("ok\u001b[31mred\u0007")).toBe("ok[31mred")
  })

  test("formatAge", () => {
    const now = Date.parse("2026-11-27T12:00:00Z")
    expect(formatAge("2026-11-27T11:59:30Z", now)).toBe("30s")
    expect(formatAge("2026-11-27T10:00:00Z", now)).toBe("2h")
    expect(formatAge("2026-11-20T12:00:00Z", now)).toBe("7d")
    expect(formatAge(undefined, now)).toBe("-")
  })
})
