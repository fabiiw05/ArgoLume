import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  collectArtifacts,
  parseArtifactFilename,
  parseChecksumLine,
  type ReleaseArtifact,
  renderHomebrewFormula,
} from "../../../scripts/release/render-homebrew-formula.ts"

const dir = mkdtempSync(join(tmpdir(), "argolume-formula-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const TEMPLATE = readFileSync(
  join(import.meta.dirname, "../../../packaging/homebrew/argolume.rb.tmpl"),
  "utf8",
)

const FIXTURE_ARTIFACTS: ReleaseArtifact[] = [
  { os: "darwin", arch: "arm64", filename: "argolume-1.2.3-darwin-arm64.tar.gz", sha256: "a".repeat(64) },
  { os: "darwin", arch: "amd64", filename: "argolume-1.2.3-darwin-amd64.tar.gz", sha256: "b".repeat(64) },
  { os: "linux", arch: "arm64", filename: "argolume-1.2.3-linux-arm64.tar.gz", sha256: "c".repeat(64) },
  { os: "linux", arch: "amd64", filename: "argolume-1.2.3-linux-amd64.tar.gz", sha256: "d".repeat(64) },
]

describe("parseChecksumLine", () => {
  test("parses a sha256sum-style line", () => {
    expect(parseChecksumLine(`${"a".repeat(64)}  argolume-1.2.3-linux-amd64.tar.gz\n`)).toEqual({
      sha256: "a".repeat(64),
      filename: "argolume-1.2.3-linux-amd64.tar.gz",
    })
  })
  test("parses a BSD shasum-style line with a leading *", () => {
    expect(parseChecksumLine(`${"a".repeat(64)} *argolume-1.2.3-linux-amd64.tar.gz`)).toEqual({
      sha256: "a".repeat(64),
      filename: "argolume-1.2.3-linux-amd64.tar.gz",
    })
  })
  test("rejects a malformed line", () => {
    expect(() => parseChecksumLine("not a checksum")).toThrow(/not a sha256 checksum line/)
  })
})

describe("parseArtifactFilename", () => {
  test("extracts version, os and arch", () => {
    expect(parseArtifactFilename("argolume-1.2.3-darwin-arm64.tar.gz")).toEqual({
      version: "1.2.3",
      os: "darwin",
      arch: "arm64",
    })
  })
  test("rejects an unrecognized shape", () => {
    expect(() => parseArtifactFilename("argolume-1.2.3")).toThrow(/does not match/)
  })
  // Releases attach archives; a bare binary is the shape that broke `mise use`.
  test("rejects a bare binary name without the archive extension", () => {
    expect(() => parseArtifactFilename("argolume-1.2.3-darwin-arm64")).toThrow(/does not match/)
  })
})

describe("collectArtifacts", () => {
  test("builds artifacts from checksum file contents and asserts one shared version", () => {
    const files = FIXTURE_ARTIFACTS.map((a) => `${a.sha256}  ${a.filename}\n`)
    expect(collectArtifacts(files)).toEqual({ version: "1.2.3", artifacts: FIXTURE_ARTIFACTS })
  })
  test("rejects mismatched versions across files", () => {
    const files = [
      `${"a".repeat(64)}  argolume-1.2.3-darwin-arm64.tar.gz`,
      `${"b".repeat(64)}  argolume-9.9.9-linux-amd64.tar.gz`,
    ]
    expect(() => collectArtifacts(files)).toThrow(/mixed versions/)
  })
})

describe("renderHomebrewFormula", () => {
  test("fills in version, urls and checksums for all four platforms", () => {
    const formula = renderHomebrewFormula(TEMPLATE, "1.2.3", FIXTURE_ARTIFACTS)
    expect(formula).toContain('version "1.2.3"')
    expect(formula).toContain(
      "https://github.com/fabiiw05/ArgoLume/releases/download/v1.2.3/argolume-1.2.3-darwin-arm64.tar.gz",
    )
    // The archive already holds an executable called "argolume"; no rename.
    expect(formula).toContain('bin.install "argolume"')
    expect(formula).toContain(`sha256 "${"a".repeat(64)}"`)
    expect(formula).toContain(`sha256 "${"b".repeat(64)}"`)
    expect(formula).toContain(`sha256 "${"c".repeat(64)}"`)
    expect(formula).toContain(`sha256 "${"d".repeat(64)}"`)
    expect(formula).not.toContain("__")
  })
  test("fails loudly instead of emitting a half-filled formula when a platform is missing", () => {
    expect(() => renderHomebrewFormula(TEMPLATE, "1.2.3", FIXTURE_ARTIFACTS.slice(1))).toThrow(
      /missing artifacts for: darwin\/arm64/,
    )
  })
})

test("render-homebrew-formula CLI renders from a directory of *.sha256 files", async () => {
  for (const artifact of FIXTURE_ARTIFACTS) {
    writeFileSync(join(dir, `${artifact.filename}.sha256`), `${artifact.sha256}  ${artifact.filename}\n`)
  }
  const outFile = join(dir, "argolume.rb")
  const proc = Bun.spawn(
    [
      "bun",
      "run",
      join(import.meta.dirname, "../../../scripts/release/render-homebrew-formula.ts"),
      dir,
      outFile,
    ],
    { stdout: "pipe", stderr: "pipe" },
  )
  const exitCode = await proc.exited
  expect(exitCode).toBe(0)
  expect(readFileSync(outFile, "utf8")).toContain('version "1.2.3"')
})
