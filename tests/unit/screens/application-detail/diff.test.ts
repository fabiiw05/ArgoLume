import { describe, expect, test } from "bun:test"
import type { ManagedResource } from "../../../../src/domain/resource.ts"
import {
  computeResourceDiffs,
  diffLines,
  diffSummary,
} from "../../../../src/screens/application-detail/diff.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

function resource(partial: Partial<ManagedResource> = {}): ManagedResource {
  return { kind: "ConfigMap", namespace: "ns", name: "cm", hook: false, modified: false, ...partial }
}

const json = (value: unknown) => JSON.stringify(value)

/** The shape a current Argo CD returns: JSON states, no `diff` field. */
const changed = resource({
  kind: "Service",
  name: "svc",
  normalizedLiveState: json({ kind: "Service", spec: { ports: [{ port: 8080 }] } }),
  predictedLiveState: json({ kind: "Service", spec: { ports: [{ port: 80 }] } }),
  modified: true,
})
const unchanged = resource({
  kind: "Deployment",
  name: "api",
  normalizedLiveState: json({ kind: "Deployment", spec: { replicas: 3 } }),
  predictedLiveState: json({ kind: "Deployment", spec: { replicas: 3 } }),
})
const secret = resource({
  kind: "Secret",
  name: "secret",
  normalizedLiveState: json({ kind: "Secret", metadata: { name: "secret" }, data: { password: "b2xk" } }),
  predictedLiveState: json({ kind: "Secret", metadata: { name: "secret" }, data: { password: "bmV3" } }),
  modified: true,
})

const text = (lines: ReturnType<typeof diffLines>) =>
  lines.map((l) => l.map((s) => s.text).join("")).join("\n")
const render = (resources: ManagedResource[], options = {}) =>
  diffLines(computeResourceDiffs(resources), UNICODE_ICONS, options)

describe("computeResourceDiffs", () => {
  test("diffs the live and desired states when the API sends no diff field", () => {
    const [diff] = computeResourceDiffs([changed])
    expect(diff?.state).toBe("changed")
    expect(diff?.removed).toBe(1)
    expect(diff?.added).toBe(1)
    expect(diff?.lines.map((l) => `${l.kind}:${l.text.trim()}`)).toContain("removed:- port: 8080")
    expect(diff?.lines.map((l) => `${l.kind}:${l.text.trim()}`)).toContain("added:- port: 80")
  })

  test("reports identical states as unchanged", () => {
    expect(computeResourceDiffs([unchanged])[0]?.state).toBe("unchanged")
  })

  test("falls back to the deprecated diff field when no state is returned", () => {
    const legacy = resource({
      kind: "Service",
      name: "svc",
      diff: "--- target\n+++ live\n-  port: 80\n+  port: 8080\n",
      modified: true,
    })
    const [diff] = computeResourceDiffs([legacy])
    expect(diff?.state).toBe("changed")
    expect(diff?.added).toBe(1)
    expect(diff?.removed).toBe(1)
  })

  test("prefers the normalized/predicted pair over a stale diff field", () => {
    const [diff] = computeResourceDiffs([{ ...changed, diff: "--- target\n+++ live\n-stale\n+stale\n" }])
    expect(text(diffLines([diff as never], UNICODE_ICONS))).not.toContain("stale")
  })

  test("falls back to the raw live/target pair when only those are returned", () => {
    const [diff] = computeResourceDiffs([
      resource({
        liveState: json({ kind: "ConfigMap", data: { a: "1" } }),
        targetState: json({ kind: "ConfigMap", data: { a: "2" } }),
        modified: true,
      }),
    ])
    expect(diff?.state).toBe("changed")
  })

  test("does not claim there are no differences when the API returned nothing to compare", () => {
    const [diff] = computeResourceDiffs([resource({ modified: true })])
    expect(diff?.state).toBe("unavailable")
  })

  test("leaves sync hooks out of the comparison", () => {
    const [diff] = computeResourceDiffs([resource({ kind: "Job", hook: true, targetState: json({}) })])
    expect(diff?.state).toBe("hook")
    expect(diff?.lines).toHaveLength(0)
  })
})

describe("diffSummary", () => {
  test("counts changed resources and added/removed lines", () => {
    expect(diffSummary(computeResourceDiffs([changed, unchanged]))).toEqual({
      totalResources: 2,
      changedResources: 1,
      added: 1,
      removed: 1,
    })
  })

  test("is all zero for resources with no differences", () => {
    expect(diffSummary(computeResourceDiffs([unchanged]))).toEqual({
      totalResources: 1,
      changedResources: 0,
      added: 0,
      removed: 0,
    })
  })

  test("is all zero for an empty list", () => {
    expect(diffSummary([])).toEqual({ totalResources: 0, changedResources: 0, added: 0, removed: 0 })
  })
})

describe("diffLines", () => {
  test("shows a clear no-differences line for an unchanged resource", () => {
    expect(text(render([unchanged]))).toContain("No differences")
  })

  test("marks a changed resource as Modified and colors +/- lines with their prefix", () => {
    const lines = render([changed])
    expect(text(lines)).toContain("Modified")
    const removedSegment = lines.flat().find((s) => s.fg === "diffRemoved")
    const addedSegment = lines.flat().find((s) => s.fg === "diffAdded")
    expect(removedSegment?.text.startsWith("-")).toBe(true)
    expect(addedSegment?.text.startsWith("+")).toBe(true)
  })

  test("says the diff is unavailable rather than silently showing nothing", () => {
    expect(text(render([resource({ modified: true })]))).toContain("Diff unavailable")
  })

  test("masks Secret data by default, on both sides, while still showing the change", () => {
    const out = text(render([secret]))
    expect(out).not.toContain("b2xk")
    expect(out).not.toContain("bmV3")
    expect(out).toContain("-  password: ••••••")
    expect(out).toContain("+  password: ••••••")
  })

  test("masks only the values under data:, not the rest of a Secret manifest", () => {
    const out = text(render([secret], { maskSecrets: true }))
    expect(out).toContain("name: secret")
    expect(out).toContain(" data:")
  })

  test("leaks nothing when maskSecrets is left at its default", () => {
    expect(text(render([secret], {}))).not.toContain("b2xk")
  })

  test("masks Secret values coming from the deprecated diff field too", () => {
    const legacy = resource({
      kind: "Secret",
      name: "secret",
      diff: "--- target\n+++ live\n-  password: b2xk\n+  password: bmV3",
      modified: true,
    })
    const out = text(render([legacy]))
    expect(out).not.toContain("b2xk")
    expect(out).not.toContain("bmV3")
  })

  test("shows raw Secret values when maskSecrets is explicitly disabled", () => {
    const out = text(render([secret], { maskSecrets: false }))
    expect(out).toContain("b2xk")
    expect(out).toContain("bmV3")
  })

  test("renders an empty state for no managed resources", () => {
    const lines = render([])
    expect(lines).toHaveLength(1)
    expect(lines[0]?.[0]?.text).toBe("No managed resources")
  })

  test("clips lines to a narrow width", () => {
    for (const line of render([changed], { width: 8 })) {
      const width = line.reduce((sum, s) => sum + s.text.length, 0)
      expect(width).toBeLessThanOrEqual(8)
    }
  })
})
