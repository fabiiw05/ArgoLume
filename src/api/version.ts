import type { ArgoVersion } from "../domain/application.ts"
import type { ArgoHttpClient } from "./client.ts"
import { toVersion } from "./mappers.ts"
import { versionSchema } from "./schemas.ts"

/** GET /api/version */
export async function getVersion(client: ArgoHttpClient, signal?: AbortSignal): Promise<ArgoVersion> {
  return toVersion(await client.request("GET", "/api/version", { schema: versionSchema, signal }))
}

export interface Capabilities {
  /** Parsed `major.minor.patch`, or undefined when not parseable. */
  semver?: [number, number, number]
  /** Apps-in-any-namespace (`appNamespace` query parameter), Argo CD >= 2.5. */
  appNamespace: boolean
  /** `spec.sources`, Argo CD >= 2.6. */
  multiSource: boolean
}

export function parseSemver(version: string): [number, number, number] | undefined {
  const m = /v?(\d+)\.(\d+)\.(\d+)/.exec(version)
  if (!m) return undefined
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function atLeast(v: [number, number, number] | undefined, major: number, minor: number): boolean {
  // Unknown versions are assumed to be modern.
  if (!v) return true
  return v[0] > major || (v[0] === major && v[1] >= minor)
}

export function detectCapabilities(version: ArgoVersion | undefined): Capabilities {
  const semver = version ? parseSemver(version.version) : undefined
  return { semver, appNamespace: atLeast(semver, 2, 5), multiSource: atLeast(semver, 2, 6) }
}
