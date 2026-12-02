#!/usr/bin/env bun
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { assertVersionOutput } from "./smoke-test-checks.ts"

/** The command name users get. `mise`'s `github:` backend derives it from the
 * name of the executable inside the archive, so this name is the whole point of
 * shipping archives instead of bare `argolume-<version>-<os>-<arch>` binaries. */
export const BINARY_NAME = "argolume"

export interface ArchiveEntry {
  name: string
  isFile: boolean
  /** `statSync().mode` — only the executable bits are inspected. */
  mode: number
}

/** Asserts an extracted release archive holds exactly one entry: an executable `argolume`. */
export function assertArchiveLayout(entries: ArchiveEntry[]): void {
  const [entry] = entries
  if (!entry || entries.length !== 1 || entry.name !== BINARY_NAME) {
    const found = entries.length === 0 ? "nothing" : entries.map((e) => e.name).join(", ")
    throw new Error(
      `archive must contain exactly one entry named "${BINARY_NAME}" (the installed command ` +
        `name is taken from it), found: ${found}`,
    )
  }
  if (!entry.isFile) throw new Error(`"${BINARY_NAME}" in the archive is not a regular file`)
  if ((entry.mode & 0o111) === 0) {
    throw new Error(
      `"${BINARY_NAME}" in the archive is not executable (mode ${(entry.mode & 0o777).toString(8)})`,
    )
  }
}

/** Reads the directory an archive was extracted into as `ArchiveEntry`s. */
export function readExtractedEntries(dir: string): ArchiveEntry[] {
  return readdirSync(dir).map((name) => {
    const stat = statSync(join(dir, name))
    return { name, isFile: stat.isFile(), mode: stat.mode }
  })
}

function main(): void {
  const [archive, expectedVersion] = process.argv.slice(2)
  if (!archive || !expectedVersion) {
    console.error("usage: verify-archive.ts <path-to-tar.gz> <expected-version>")
    process.exit(2)
  }

  const dir = mkdtempSync(join(tmpdir(), "argolume-archive-"))
  try {
    const tar = Bun.spawnSync(["tar", "-xzf", archive, "-C", dir], { stdout: "pipe", stderr: "pipe" })
    if (tar.exitCode !== 0) {
      throw new Error(`tar -xzf ${archive} exited ${tar.exitCode}; stderr: ${tar.stderr.toString()}`)
    }

    const entries = readExtractedEntries(dir)
    assertArchiveLayout(entries)

    // Proves the archive round-trips: the executable bit survived packaging
    // (artifact upload/download does not preserve it, but a tar member does).
    const binary = join(dir, BINARY_NAME)
    const proc = Bun.spawnSync([binary, "--version"], { stdout: "pipe", stderr: "pipe" })
    if (proc.exitCode !== 0) {
      throw new Error(
        `extracted ${BINARY_NAME} --version exited ${proc.exitCode}; stderr: ${proc.stderr.toString()}`,
      )
    }
    assertVersionOutput(proc.stdout.toString(), expectedVersion)

    console.log(`${archive}: contains a single executable "${BINARY_NAME}" reporting ${expectedVersion}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  try {
    main()
  } catch (error) {
    console.error(`verify-archive failed: ${(error as Error).message}`)
    process.exit(1)
  }
}
