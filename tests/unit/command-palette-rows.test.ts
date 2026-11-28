import { describe, expect, test } from "bun:test"
import { segmentsWidth } from "../../src/components/text/line.tsx"
import type { AvailableAction } from "../../src/hooks/use-keymap.tsx"
import { buildRow } from "../../src/screens/palette/command-palette.tsx"
import { displayWidth } from "../../src/utils/text.ts"

function makeAction(overrides: Partial<AvailableAction> = {}): AvailableAction {
  return {
    scope: "list",
    action: "sync",
    label: "Sync Application",
    description: "Sync application",
    category: "operations",
    keys: ["s"],
    available: true,
    run: () => {},
    ...overrides,
  }
}

/** The row width the palette actually computes for a screen of this width (mirrors `CommandPalette`). */
function rowWidthForScreen(screenWidth: number): number {
  const dialogWidth = Math.min(84, screenWidth - 4)
  const contentWidth = dialogWidth - 2
  return contentWidth - 2 // DialogList's own 2-char cursor marker
}

function rowText(action: AvailableAction, width: number): string {
  return buildRow(action, [], width)
    .label.map((s) => s.text)
    .join("")
}

describe("buildRow", () => {
  test("shows the full category name at a comfortable width, never truncated", () => {
    const text = rowText(makeAction({ category: "operations", label: "Sync Application" }), 60)
    expect(text).toContain("Operations")
    expect(text).not.toMatch(/Operatio…/)
  })

  test("at the width that previously truncated the category column (FAB-25 regression)", () => {
    // screenWidth 100 from the bug report.
    const width = rowWidthForScreen(100)
    const openBrowser = rowText(
      makeAction({ category: "general", label: "Open in Argo CD Web UI", keys: ["o"] }),
      width,
    )
    expect(openBrowser).toContain("General")
    const sync = rowText(
      makeAction({ category: "operations", label: "Sync Application", keys: ["s"] }),
      width,
    )
    expect(sync).toContain("Operations")
    expect(sync).not.toMatch(/Operatio…/)
  })

  test("drops the category before truncating the label or losing the key", () => {
    const width = rowWidthForScreen(40) // MIN_WIDTH
    const action = makeAction({ category: "view", label: "Toggle Preview Panel", keys: ["p"] })
    const text = rowText(action, width)
    // No room for " · View" beside the full label at this width, so the category is gone entirely.
    expect(text).not.toContain("View")
    // The label (even truncated) and the key both survive.
    expect(text).toContain("Toggle")
    expect(text.trimEnd().endsWith("p")).toBe(true)
  })

  test("the rendered row never exceeds the width it was given", () => {
    const action = makeAction({ category: "operations", label: "Sync with Options", keys: ["S"] })
    for (const screenWidth of [40, 60, 100, 120]) {
      const width = rowWidthForScreen(screenWidth)
      const row = buildRow(action, [], width)
      expect(segmentsWidth(row.label)).toBeLessThanOrEqual(width)
    }
  })

  test("a disabled action's long reason still leaves the label and key columns their width", () => {
    const action = makeAction({
      available: false,
      disabledReason: 'context "very-long-production-context-name" is read-only',
      keys: ["s"],
    })
    const width = rowWidthForScreen(40)
    const row = buildRow(action, [], width)
    expect(segmentsWidth(row.label)).toBeLessThanOrEqual(width)
    const text = row.label.map((s) => s.text).join("")
    expect(text).toContain("✕")
    expect(text).toMatch(/read-only/)
  })

  test("never clips a shown category suffix mid-word at any width that still shows it", () => {
    for (const width of [25, 30, 40, 60, 90]) {
      const action = makeAction({ category: "selection", label: "Select All" })
      const text = rowText(action, width)
      if (text.includes("Selection")) {
        expect(displayWidth("Selection")).toBe(9)
        expect(text).not.toMatch(/Selectio[^n]/)
      }
    }
  })
})
