import { describe, expect, test } from "bun:test"
import type { ManagedResource } from "../../../../src/domain/resource.ts"
import { manifestLines } from "../../../../src/screens/application-detail/manifest.ts"
import { UNICODE_ICONS } from "../../../../src/themes/icons.ts"

const deploy: ManagedResource = {
  kind: "Deployment",
  namespace: "ns",
  name: "api",
  hook: false,
  modified: false,
  targetState: "apiVersion: apps/v1\nkind: Deployment\nspec:\n  replicas: 3\n",
  liveState: "apiVersion: apps/v1\nkind: Deployment\nspec:\n  replicas: 2\n",
}

const secret: ManagedResource = {
  kind: "Secret",
  namespace: "ns",
  name: "creds",
  hook: false,
  modified: false,
  targetState: "data:\n  password: c2VjcmV0\n",
  liveState: "data:\n  password: c2VjcmV0\n",
}

describe("manifestLines", () => {
  test("defaults to the live manifest", () => {
    const lines = manifestLines(deploy, UNICODE_ICONS)
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("replicas: 2")
    expect(text).not.toContain("replicas: 3")
    expect(text).toContain("(live)")
  })

  test("renders the target manifest when requested", () => {
    const lines = manifestLines(deploy, UNICODE_ICONS, { mode: "target" })
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("replicas: 3")
    expect(text).toContain("(target)")
  })

  test("masks Secret data by default", () => {
    const lines = manifestLines(secret, UNICODE_ICONS)
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).not.toContain("c2VjcmV0")
  })

  test("masks the target manifest of a Secret too", () => {
    const lines = manifestLines(secret, UNICODE_ICONS, { mode: "target" })
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).not.toContain("c2VjcmV0")
  })

  test("shows raw Secret values when maskSecrets is explicitly disabled", () => {
    const lines = manifestLines(secret, UNICODE_ICONS, { maskSecrets: false })
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("c2VjcmV0")
  })

  test("optionally prefixes line numbers", () => {
    const lines = manifestLines(deploy, UNICODE_ICONS, { lineNumbers: true })
    const numbered = lines.find((l) => l.some((s) => /^\s*1\s+$/.test(s.text)))
    expect(numbered).toBeDefined()
  })

  test("shows a clear message when the manifest is missing", () => {
    const empty: ManagedResource = { kind: "Pod", hook: false, modified: false }
    const lines = manifestLines(empty, UNICODE_ICONS)
    const text = lines.map((l) => l.map((s) => s.text).join("")).join("\n")
    expect(text).toContain("No live manifest available")
  })

  test("clips to a narrow width", () => {
    const lines = manifestLines(deploy, UNICODE_ICONS, { width: 6 })
    for (const line of lines) {
      const width = line.reduce((sum, s) => sum + s.text.length, 0)
      expect(width).toBeLessThanOrEqual(6)
    }
  })
})
