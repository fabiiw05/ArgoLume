import { describe, expect, test } from "bun:test"
import {
  DETAIL_TABS,
  type DetailTabId,
  nextTab,
  prevTab,
} from "../../../../src/screens/application-detail/tabs.ts"

describe("DETAIL_TABS", () => {
  test("is the ordered Phase 2 tab set", () => {
    expect(DETAIL_TABS.map((t) => t.id)).toEqual([
      "overview",
      "resources",
      "diff",
      "manifest",
      "logs",
      "events",
      "history",
    ])
  })
})

describe("nextTab / prevTab", () => {
  test("advances to the following tab", () => {
    expect(nextTab("overview")).toBe("resources")
    expect(nextTab("diff")).toBe("manifest")
  })

  test("wraps around at the end", () => {
    expect(nextTab("history")).toBe("overview")
  })

  test("goes back to the previous tab", () => {
    expect(prevTab("resources")).toBe("overview")
    expect(prevTab("manifest")).toBe("diff")
  })

  test("wraps around at the start", () => {
    expect(prevTab("overview")).toBe("history")
  })

  test("round-trips through every tab", () => {
    let id: DetailTabId = "overview"
    for (let i = 0; i < DETAIL_TABS.length; i++) id = nextTab(id)
    expect(id).toBe("overview")
  })
})
