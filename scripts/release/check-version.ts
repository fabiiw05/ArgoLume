#!/usr/bin/env bun
import { appendFileSync } from "node:fs"
import pkg from "../../package.json" with { type: "json" }

const TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

/** Extracts the release version from a `vX.Y.Z` tag, rejecting anything else. */
export function versionFromTag(ref: string): string {
  const version = TAG.exec(ref)?.[1]
  if (!version) throw new Error(`tag "${ref}" is not a valid "vX.Y.Z" release tag`)
  return version
}

/** The release is only trustworthy if the tag and package.json agree on the version. */
export function assertVersionMatches(tagVersion: string, packageVersion: string): void {
  if (tagVersion !== packageVersion) {
    throw new Error(
      `tag version "${tagVersion}" does not match package.json version "${packageVersion}": ` +
        "bump package.json and re-tag, or delete and re-push the tag with the matching version.",
    )
  }
}

if (import.meta.main) {
  const ref = process.argv[2] ?? process.env.GITHUB_REF_NAME
  if (!ref) {
    console.error("usage: check-version.ts <tag> (or set GITHUB_REF_NAME)")
    process.exit(2)
  }
  try {
    const version = versionFromTag(ref)
    assertVersionMatches(version, pkg.version)
    console.log(`tag ${ref} matches package.json version ${version}`)
    const output = process.env.GITHUB_OUTPUT
    if (output) appendFileSync(output, `version=${version}\n`)
  } catch (error) {
    console.error(`release version check failed: ${(error as Error).message}`)
    process.exit(1)
  }
}
