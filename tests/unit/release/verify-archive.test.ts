import { afterAll, describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  type ArchiveEntry,
  assertArchiveLayout,
  readExtractedEntries,
} from "../../../scripts/release/verify-archive.ts"

const root = mkdtempSync(join(tmpdir(), "argolume-verify-archive-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const SCRIPT = join(import.meta.dirname, "../../../scripts/release/verify-archive.ts")

const executable: ArchiveEntry = { name: "argolume", isFile: true, mode: 0o100755 }

describe("assertArchiveLayout", () => {
  test("accepts a single executable named argolume", () => {
    expect(() => assertArchiveLayout([executable])).not.toThrow()
  })
  test("rejects a binary that kept its platform suffix", () => {
    expect(() => assertArchiveLayout([{ ...executable, name: "argolume-1.2.3-linux-amd64" }])).toThrow(
      /exactly one entry named "argolume".*found: argolume-1\.2\.3-linux-amd64/s,
    )
  })
  test("rejects extra members, which would leave the command name ambiguous", () => {
    expect(() => assertArchiveLayout([executable, { ...executable, name: "README.md" }])).toThrow(
      /found: argolume, README\.md/,
    )
  })
  test("rejects an empty archive", () => {
    expect(() => assertArchiveLayout([])).toThrow(/found: nothing/)
  })
  test("rejects a directory", () => {
    expect(() => assertArchiveLayout([{ ...executable, isFile: false }])).toThrow(/not a regular file/)
  })
  test("rejects a file that lost its executable bit", () => {
    expect(() => assertArchiveLayout([{ ...executable, mode: 0o100644 }])).toThrow(
      /not executable \(mode 644\)/,
    )
  })
})

/** Packs `files` (name → contents, all executable) into a .tar.gz and returns its path. */
function packArchive(label: string, files: Record<string, string>): string {
  const dir = mkdtempSync(join(root, `${label}-`))
  const stage = join(dir, "pkg")
  mkdirSync(stage)
  for (const [name, contents] of Object.entries(files)) {
    const path = join(stage, name)
    writeFileSync(path, contents)
    chmodSync(path, 0o755)
  }
  const archive = join(dir, `${label}.tar.gz`)
  const tar = Bun.spawnSync(["tar", "-czf", archive, "-C", stage, ...Object.keys(files)], {
    stdout: "pipe",
    stderr: "pipe",
  })
  expect(tar.exitCode).toBe(0)
  return archive
}

function runVerify(archive: string, version: string): { exitCode: number; output: string } {
  const proc = Bun.spawnSync(["bun", "run", SCRIPT, archive, version], { stdout: "pipe", stderr: "pipe" })
  return { exitCode: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() }
}

describe("readExtractedEntries", () => {
  test("reports name, file-ness and mode of each extracted entry", () => {
    const dir = mkdtempSync(join(root, "extracted-"))
    writeFileSync(join(dir, "argolume"), "#!/bin/sh\n")
    chmodSync(join(dir, "argolume"), 0o755)
    mkdirSync(join(dir, "sub"))
    const entries = readExtractedEntries(dir)
      .map((e) => ({ name: e.name, isFile: e.isFile }))
      .sort((a, b) => a.name.localeCompare(b.name))
    expect(entries).toEqual([
      { name: "argolume", isFile: true },
      { name: "sub", isFile: false },
    ])
    expect(readExtractedEntries(dir)[0]?.mode).toBeDefined()
  })
})

describe("verify-archive CLI", () => {
  const stub = '#!/bin/sh\necho "argolume 1.2.3"\n'

  test("accepts an archive holding one executable argolume of the expected version", () => {
    const archive = packArchive("good", { argolume: stub })
    const { exitCode, output } = runVerify(archive, "1.2.3")
    expect(output).toContain('contains a single executable "argolume"')
    expect(exitCode).toBe(0)
  })

  test("fails when the executable reports a different version", () => {
    const archive = packArchive("wrong-version", { argolume: stub })
    const { exitCode, output } = runVerify(archive, "9.9.9")
    expect(exitCode).toBe(1)
    expect(output).toContain("verify-archive failed")
  })

  test("fails when the archive does not hold exactly one argolume", () => {
    const archive = packArchive("extra-member", { argolume: stub, "argolume-1.2.3-linux-amd64": stub })
    const { exitCode, output } = runVerify(archive, "1.2.3")
    expect(exitCode).toBe(1)
    expect(output).toContain('exactly one entry named "argolume"')
  })
})
