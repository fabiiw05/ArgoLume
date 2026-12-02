import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"

interface Job {
  "runs-on"?: string
  permissions?: { contents: string }
  strategy?: { matrix: { include: Array<{ os: string; arch: string; runner: string; target: string }> } }
  needs?: string | string[]
  env?: Record<string, string>
  steps: Array<{ name?: string; uses?: string; run?: string; with?: Record<string, unknown> }>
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

  // The installed command name comes from the file inside the archive, for both
  // mise's `github:` backend and Homebrew. Bare `argolume-<version>-<os>-<arch>`
  // binaries installed under that whole name and left no `argolume` command.
  describe("artifacts are archives containing a single `argolume` executable", () => {
    const steps = workflow.jobs.build.steps
    const runs = steps.map((step) => step.run ?? "").join("\n")

    test("each platform's artifact is a .tar.gz named after the version, os and arch", () => {
      const archive = workflow.jobs.build.env?.ARCHIVE ?? ""
      expect(archive).toStartWith("argolume-")
      expect(archive).toEndWith(".tar.gz")
      expect(archive).toContain("needs.preflight.outputs.version")
      expect(archive).toContain("matrix.os")
      expect(archive).toContain("matrix.arch")
    })

    test("the binary is built as `argolume` and packaged from its own directory", () => {
      expect(runs).toContain("--outfile dist/pkg/argolume")
      expect(runs).toContain('tar -czf "$ARCHIVE" -C pkg argolume')
    })

    test("the archive layout is verified in CI before the checksum is taken", () => {
      const verifyIndex = steps.findIndex((step) => step.run?.includes("verify-archive.ts"))
      const checksumIndex = steps.findIndex((step) => step.name === "Checksum")
      expect(verifyIndex).toBeGreaterThanOrEqual(0)
      expect(checksumIndex).toBeGreaterThan(verifyIndex)
    })

    test("the checksum covers the archive, not the bare binary", () => {
      expect(runs).toContain('sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"')
      expect(runs).toContain('shasum -a 256 "$ARCHIVE" > "$ARCHIVE.sha256"')
    })

    test("the release job collects only archives and checksums", () => {
      const collect = workflow.jobs.release.steps.find((step) => step.name === "Collect artifacts")
      expect(collect?.run).toContain("-name 'argolume-*.tar.gz'")
      expect(collect?.run).toContain("-name '*.sha256'")
    })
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
