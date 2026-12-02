#!/usr/bin/env bun
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export type Os = "darwin" | "linux"
export type Arch = "arm64" | "amd64"

export interface ReleaseArtifact {
  os: Os
  arch: Arch
  filename: string
  sha256: string
}

const SHA256_LINE = /^([0-9a-f]{64})\s+\*?(.+)$/
const ARTIFACT_NAME = /^argolume-(.+)-(darwin|linux)-(arm64|amd64)\.tar\.gz$/
const REQUIRED: Array<[Os, Arch]> = [
  ["darwin", "arm64"],
  ["darwin", "amd64"],
  ["linux", "arm64"],
  ["linux", "amd64"],
]

/** Parses a `sha256sum`/`shasum -a 256` output line into hash + filename. */
export function parseChecksumLine(line: string): { sha256: string; filename: string } {
  const match = SHA256_LINE.exec(line.trim())
  const sha256 = match?.[1]
  const filename = match?.[2]
  if (!sha256 || !filename) throw new Error(`not a sha256 checksum line: ${JSON.stringify(line)}`)
  return { sha256, filename }
}

/** Derives `{ os, arch }` from an `argolume-<version>-<os>-<arch>.tar.gz` artifact filename. */
export function parseArtifactFilename(filename: string): { version: string; os: Os; arch: Arch } {
  const match = ARTIFACT_NAME.exec(filename)
  const version = match?.[1]
  const os = match?.[2]
  const arch = match?.[3]
  if (!version || !os || !arch)
    throw new Error(`filename does not match "argolume-<version>-<os>-<arch>.tar.gz": ${filename}`)
  return { version, os: os as Os, arch: arch as Arch }
}

/** Builds the artifact list this renderer needs from a set of checksum-file contents. */
export function collectArtifacts(checksumFiles: string[]): { version: string; artifacts: ReleaseArtifact[] } {
  const artifacts: ReleaseArtifact[] = []
  let version: string | undefined
  for (const content of checksumFiles) {
    const { sha256, filename } = parseChecksumLine(content)
    const parsed = parseArtifactFilename(filename)
    if (version === undefined) version = parsed.version
    else if (version !== parsed.version)
      throw new Error(`mixed versions in checksum files: "${version}" and "${parsed.version}"`)
    artifacts.push({ os: parsed.os, arch: parsed.arch, filename, sha256 })
  }
  if (version === undefined) throw new Error("no checksum files given")
  return { version, artifacts }
}

/** Renders the Homebrew formula template, filling in every platform's URL and checksum. */
export function renderHomebrewFormula(
  template: string,
  version: string,
  artifacts: ReleaseArtifact[],
): string {
  const missing = REQUIRED.filter(
    ([os, arch]) => !artifacts.some((artifact) => artifact.os === os && artifact.arch === arch),
  )
  if (missing.length > 0) {
    throw new Error(`missing artifacts for: ${missing.map(([os, arch]) => `${os}/${arch}`).join(", ")}`)
  }

  let rendered = template.replaceAll("__VERSION__", version)
  for (const artifact of artifacts) {
    const token = `${artifact.os.toUpperCase()}_${artifact.arch.toUpperCase()}`
    rendered = rendered
      .replaceAll(`__${token}_FILENAME__`, artifact.filename)
      .replaceAll(`__${token}_SHA256__`, artifact.sha256)
  }
  return rendered
}

if (import.meta.main) {
  const [distDir, outFile] = process.argv.slice(2)
  if (!distDir) {
    console.error("usage: render-homebrew-formula.ts <dist-dir-with-sha256-files> [out-file]")
    process.exit(2)
  }
  try {
    const checksumFiles = readdirSync(distDir)
      .filter((name) => name.endsWith(".sha256"))
      .map((name) => readFileSync(join(distDir, name), "utf8"))
    const { version, artifacts } = collectArtifacts(checksumFiles)
    const templatePath = join(import.meta.dirname, "../../packaging/homebrew/argolume.rb.tmpl")
    const template = readFileSync(templatePath, "utf8")
    const formula = renderHomebrewFormula(template, version, artifacts)
    if (outFile) {
      writeFileSync(outFile, formula)
      console.log(`wrote ${outFile}`)
    } else {
      process.stdout.write(formula)
    }
  } catch (error) {
    console.error(`render-homebrew-formula failed: ${(error as Error).message}`)
    process.exit(1)
  }
}
