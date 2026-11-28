import { describe, expect, test } from "bun:test"
import type { ManagedResource } from "../../../../src/domain/resource.ts"
import { diffLines, diffSummary } from "../../../../src/screens/application-detail/diff.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

function resource(partial: Partial<ManagedResource> = {}): ManagedResource {
  return { kind: "ConfigMap", namespace: "ns", name: "cm", hook: false, modified: false, ...partial }
}

const changed = resource({
  kind: "Service",
  name: "svc",
  diff: "--- target\n+++ live\n-  port: 80\n+  port: 8080\n",
  modified: true,
})
const unchanged = resource({ kind: "Deployment", name: "api", diff: "", modified: false })
const secret = resource({
  kind: "Secret",
  name: "secret",
  diff: "--- target\n+++ live\n-  password: b2xk\n+  password: bmV3",
  modified: true,
})

describe("diffSummary", () => {
  test("counts changed resources and added/removed lines", () => {
    const summary = diffSummary([changed, unchanged])
    expect(summary).toEqual({ totalResources: 2, changedResources: 1, added: 1, removed: 1 })
  })

  test("is all zero for resources with no differences", () => {
    expect(diffSummary([unchanged])).toEqual({ totalResources: 1, changedResources: 0, added: 0, removed: 0 })
  })

  test("is all zero for an empty list", () => {
    expect(diffSummary([])).toEqual({ totalResources: 0, changedResources: 0, added: 0, removed: 0 })
  })
})

describe("diffLines", () => {
  test("shows a clear no-differences line for an unchanged resource", () => {
    const lines = diffLines([unchanged], UNICODE_ICONS)
    const text = lines[0]?.map((s) => s.text).join("")
    expect(text).toContain("No differences")
  })

  test("marks a changed resource as Modified and colors +/- lines with their prefix", () => {
    const lines = diffLines([changed], UNICODE_ICONS)
    const header = lines[0]?.map((s) => s.text).join("")
    expect(header).toContain("Modified")
    const removedSegment = lines.flat().find((s) => s.fg === "diffRemoved")
    const addedSegment = lines.flat().find((s) => s.fg === "diffAdded")
    expect(removedSegment?.text.startsWith("-")).toBe(true)
    expect(addedSegment?.text.startsWith("+")).toBe(true)
  })

  test("masks Secret data by default, on both sides", () => {
    const lines = diffLines([secret], UNICODE_ICONS)
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).not.toContain("b2xk")
    expect(text).not.toContain("bmV3")
  })

  test("leaks nothing when maskSecrets is left at its default", () => {
    const lines = diffLines([secret], UNICODE_ICONS, {})
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).not.toContain("b2xk")
  })

  test("shows raw Secret values when maskSecrets is explicitly disabled", () => {
    const lines = diffLines([secret], UNICODE_ICONS, { maskSecrets: false })
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("b2xk")
    expect(text).toContain("bmV3")
  })

  test("renders an empty state for no managed resources", () => {
    const lines = diffLines([], UNICODE_ICONS)
    expect(lines).toHaveLength(1)
    expect(lines[0]?.[0]?.text).toBe("No managed resources")
  })

  test("clips lines to a narrow width", () => {
    const lines = diffLines([changed], UNICODE_ICONS, { width: 8 })
    for (const line of lines) {
      const width = line.reduce((sum, s) => sum + s.text.length, 0)
      expect(width).toBeLessThanOrEqual(8)
    }
  })
})
