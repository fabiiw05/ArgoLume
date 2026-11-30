import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"

interface Job {
  "runs-on"?: string
  permissions?: { contents: string }
  strategy?: { matrix: { include: Array<{ os: string; arch: string; runner: string; target: string }> } }
  needs?: string | string[]
  steps: Array<{ uses?: string; with?: Record<string, unknown> }>
}

const file = join(import.meta.dirname, "../../../.github/workflows/release.yml")
const workflow = parse(readFileSync(file, "utf8")) as {
  on: { push: { tags: string[] } }
  permissions: { contents: string }
  jobs: { preflight: Job; build: Job; release: Job }
}

describe("release workflow", () => {
  test("triggers only on vX tags, never on branch pushes", () => {
    expect(workflow.on.push.tags).toEqual(["v*"])
  })

  test("default permissions are read-only; only the release job writes", () => {
    expect(workflow.permissions.contents).toBe("read")
    expect(workflow.jobs.release?.permissions?.contents).toBe("write")
    expect(workflow.jobs.preflight.permissions).toBeUndefined()
    expect(workflow.jobs.build.permissions).toBeUndefined()
  })

  test("builds all four darwin/linux × arm64/amd64 targets natively", () => {
    const include = workflow.jobs.build.strategy?.matrix.include ?? []
    expect(include).toHaveLength(4)
    const combos = include.map((entry) => `${entry.os}/${entry.arch}`).sort()
    expect(combos).toEqual(["darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64"])
    // Each target runs on a matching-architecture runner, not a cross-compile host.
    // GitHub's arm64 Linux runners are explicitly "-arm"; arm64 macOS is the
    // default (unsuffixed) label, and Intel macOS is explicitly "-intel".
    for (const entry of include) {
      if (entry.os === "linux" && entry.arch === "arm64") expect(entry.runner).toMatch(/arm/)
      if (entry.os === "darwin" && entry.arch === "amd64") expect(entry.runner).toMatch(/intel/)
      if (entry.os === "darwin" && entry.arch === "arm64") expect(entry.runner).not.toMatch(/intel/)
    }
  })

  test("the release job creates a draft release", () => {
    const releaseStep = workflow.jobs.release.steps.find((step) =>
      step.uses?.startsWith("softprops/action-gh-release"),
    )
    expect(releaseStep).toBeDefined()
    expect(releaseStep?.with?.draft).toBe(true)
  })

  test("the release job depends on preflight and build completing first", () => {
    expect(workflow.jobs.release.needs).toEqual(["preflight", "build"])
  })
})
