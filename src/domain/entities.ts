import type { HealthStatus, SyncStatus } from "./application.ts"

/**
 * Domain model for ApplicationSets, Projects, Clusters and Repositories —
 * the read-only "other entities" screens (Phase 4). No React, no I/O.
 */

export const GENERATOR_KINDS = [
  "list",
  "git",
  "clusters",
  "matrix",
  "merge",
  "scmProvider",
  "pullRequest",
  "clusterDecisionResource",
  "plugin",
  "oci",
] as const
export type GeneratorKind = (typeof GENERATOR_KINDS)[number]

export interface ApplicationSetOwnedApp {
  name: string
  namespace?: string
  syncStatus: SyncStatus
  health?: { status: HealthStatus; message?: string }
}

export interface ApplicationSetCondition {
  type: string
  /** "True" / "False" / "Unknown", as reported by Argo CD. */
  status: string
  message?: string
  lastTransitionTime?: string
}

export interface ApplicationSet {
  name: string
  namespace: string
  generatorKinds: GeneratorKind[]
  /** Applications currently owned by this set, from `status.resources[]`. */
  applications: ApplicationSetOwnedApp[]
  conditions: ApplicationSetCondition[]
}

export interface ProjectDestination {
  server?: string
  name?: string
  namespace?: string
}

export interface ProjectRole {
  name: string
  description?: string
  policies: string[]
  groups: string[]
}

export interface Project {
  name: string
  description?: string
  sourceRepos: string[]
  destinations: ProjectDestination[]
  roles: ProjectRole[]
}

export const CONNECTION_STATUSES = ["Successful", "Failed", "Unknown"] as const
export type ConnectionStatusValue = (typeof CONNECTION_STATUSES)[number]

export function normalizeConnectionStatus(value: string | undefined): ConnectionStatusValue {
  return (CONNECTION_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as ConnectionStatusValue)
    : "Unknown"
}

export interface Cluster {
  server: string
  /** Falls back to `server` when the cluster has no name (in-cluster default). */
  name: string
  connectionStatus: ConnectionStatusValue
  connectionMessage?: string
  serverVersion?: string
  namespaces: string[]
}

export type RepositoryType = "git" | "helm" | "oci"

export interface Repository {
  repo: string
  type: RepositoryType
  connectionStatus: ConnectionStatusValue
  connectionMessage?: string
  /**
   * Whether any credential field is configured. The actual value is never
   * read into this type, even masked — see AGENTS.md rule 5.
   */
  hasCredentials: boolean
}
