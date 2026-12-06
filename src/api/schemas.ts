import { z } from "zod"

/**
 * Lenient Zod schemas for the subset of the Argo CD REST API that ArgoLume
 * consumes. Unknown fields are preserved (`looseObject`) so newer Argo CD
 * versions do not break parsing, and every field is optional because the
 * API omits empty values.
 *
 * Source of truth: argoproj/argo-cd `assets/swagger.json`.
 */

const str = z.string().optional()
const bool = z.boolean().optional()

export const objectMetaSchema = z.looseObject({
  name: z.string(),
  namespace: str,
  uid: str,
  resourceVersion: str,
  creationTimestamp: str,
  deletionTimestamp: str,
  labels: z.record(z.string(), z.string()).optional(),
  annotations: z.record(z.string(), z.string()).optional(),
})

export const applicationSourceSchema = z.looseObject({
  repoURL: str,
  path: str,
  chart: str,
  targetRevision: str,
  ref: str,
  name: str,
  helm: z.looseObject({}).optional(),
  kustomize: z.looseObject({}).optional(),
  directory: z.looseObject({}).optional(),
  plugin: z.looseObject({ name: str }).optional(),
})

export const applicationDestinationSchema = z.looseObject({
  server: str,
  name: str,
  namespace: str,
})

export const syncPolicySchema = z.looseObject({
  automated: z
    .looseObject({
      enabled: bool,
      prune: bool,
      selfHeal: bool,
      allowEmpty: bool,
    })
    .optional(),
  syncOptions: z.array(z.string()).optional(),
})

export const applicationSpecSchema = z.looseObject({
  project: str,
  source: applicationSourceSchema.optional(),
  sources: z.array(applicationSourceSchema).optional(),
  destination: applicationDestinationSchema.optional(),
  syncPolicy: syncPolicySchema.optional(),
})

export const operationStateSchema = z.looseObject({
  phase: str,
  message: str,
  startedAt: str,
  finishedAt: str,
  retryCount: z.union([z.number(), z.string()]).optional(),
  operation: z
    .looseObject({
      initiatedBy: z.looseObject({ username: str, automated: bool }).optional(),
      sync: z
        .looseObject({
          revision: str,
          revisions: z.array(z.string()).optional(),
          prune: bool,
          dryRun: bool,
        })
        .optional(),
    })
    .optional(),
  syncResult: z.looseObject({ revision: str, revisions: z.array(z.string()).optional() }).optional(),
})

export const revisionHistorySchema = z.looseObject({
  id: z.union([z.number(), z.string()]).optional(),
  revision: str,
  revisions: z.array(z.string()).optional(),
  deployedAt: str,
  deployStartedAt: str,
  source: applicationSourceSchema.optional(),
  sources: z.array(applicationSourceSchema).optional(),
})

export const applicationConditionSchema = z.looseObject({
  type: str,
  message: str,
  lastTransitionTime: str,
})

/** One entry of `Application.status.resources[]` — per-resource sync status, absent from `/resource-tree`. */
export const applicationResourceStatusSchema = z.looseObject({
  group: str,
  version: str,
  kind: str,
  namespace: str,
  name: str,
  status: str,
  health: z.looseObject({ status: str, message: str }).optional(),
  hook: bool,
  requiresPruning: bool,
})

export const applicationStatusSchema = z.looseObject({
  health: z.looseObject({ status: str, message: str }).optional(),
  sync: z.looseObject({ status: str, revision: str, revisions: z.array(z.string()).optional() }).optional(),
  operationState: operationStateSchema.optional(),
  history: z.array(revisionHistorySchema).optional(),
  summary: z
    .looseObject({ images: z.array(z.string()).optional(), externalURLs: z.array(z.string()).optional() })
    .optional(),
  conditions: z.array(applicationConditionSchema).optional(),
  resources: z.array(applicationResourceStatusSchema).optional(),
  reconciledAt: str,
  sourceType: str,
  sourceTypes: z.array(z.string()).optional(),
})

export const applicationSchema = z.looseObject({
  metadata: objectMetaSchema,
  spec: applicationSpecSchema.optional(),
  status: applicationStatusSchema.optional(),
})

export const applicationListSchema = z.looseObject({
  items: z.array(applicationSchema).nullish(),
  metadata: z.looseObject({ resourceVersion: str }).optional(),
})

export const versionSchema = z.looseObject({
  Version: str,
  BuildDate: str,
  GitCommit: str,
  Platform: str,
})

export const apiErrorBodySchema = z.looseObject({
  error: str,
  code: z.number().optional(),
  message: str,
})

/**
 * grpc-gateway wraps every streamed NDJSON line as `{ result }` or, on
 * failure mid-stream, `{ error }`.
 */
export const streamEnvelopeSchema = z.looseObject({
  result: z.unknown().optional(),
  error: z
    .looseObject({ code: z.number().optional(), message: str, details: z.array(z.unknown()).optional() })
    .optional(),
})

export const resourceRefSchema = z.looseObject({
  group: str,
  version: str,
  kind: str,
  name: str,
  namespace: str,
  uid: str,
})

export const resourceInfoItemSchema = z.looseObject({ name: str, value: str })

export const resourceNodeSchema = z.looseObject({
  group: str,
  version: str,
  kind: str,
  name: str,
  namespace: str,
  uid: str,
  parentRefs: z.array(resourceRefSchema).optional(),
  info: z.array(resourceInfoItemSchema).optional(),
  images: z.array(z.string()).optional(),
  health: z.looseObject({ status: str, message: str }).optional(),
  createdAt: str,
})

export const applicationTreeSchema = z.looseObject({
  nodes: z.array(resourceNodeSchema).nullish(),
  orphanedNodes: z.array(resourceNodeSchema).nullish(),
})

export const resourceDiffSchema = z.looseObject({
  group: str,
  kind: str,
  namespace: str,
  name: str,
  liveState: str,
  targetState: str,
  normalizedLiveState: str,
  predictedLiveState: str,
  /** Removed from the API in Argo CD v1.6; still parsed as a fallback for older servers. */
  diff: str,
  hook: bool,
  modified: bool,
})

export const managedResourcesResponseSchema = z.looseObject({
  items: z.array(resourceDiffSchema).nullish(),
})

export const objectReferenceSchema = z.looseObject({ kind: str, name: str, namespace: str })

export const eventSchema = z.looseObject({
  type: str,
  reason: str,
  message: str,
  count: z.number().optional(),
  firstTimestamp: str,
  lastTimestamp: str,
  involvedObject: objectReferenceSchema.optional(),
})

export const eventListSchema = z.looseObject({
  items: z.array(eventSchema).nullish(),
})

export const logEntrySchema = z.looseObject({
  content: str,
  podName: str,
  timeStamp: str,
  timeStampStr: str,
  last: bool,
})

/**
 * `GET /api/v1/stream/applications` sends a k8s-style watch event per line:
 * `type` is `ADDED` / `MODIFIED` / `DELETED` (occasionally `ERROR` / `BOOKMARK`),
 * `application` is the full Application at that point.
 */
export const applicationWatchEventSchema = z.looseObject({
  type: str,
  application: applicationSchema.optional(),
})

/**
 * ApplicationSets, Projects, Clusters and Repositories (Phase 4 read-only
 * screens). Source of truth: argoproj/argo-cd `assets/swagger.json`.
 */

export const applicationSetConditionSchema = z.looseObject({
  type: str,
  status: str,
  message: str,
  lastTransitionTime: str,
})

/** Only the generator kinds ArgoLume displays; contents are never inspected. */
export const applicationSetGeneratorSchema = z.looseObject({
  list: z.looseObject({}).optional(),
  git: z.looseObject({}).optional(),
  clusters: z.looseObject({}).optional(),
  matrix: z.looseObject({}).optional(),
  merge: z.looseObject({}).optional(),
  scmProvider: z.looseObject({}).optional(),
  pullRequest: z.looseObject({}).optional(),
  clusterDecisionResource: z.looseObject({}).optional(),
  plugin: z.looseObject({}).optional(),
  oci: z.looseObject({}).optional(),
})

export const applicationSetSpecSchema = z.looseObject({
  generators: z.array(applicationSetGeneratorSchema).optional(),
})

/** `status.resources[]` reuses the Application resource-status shape (group/version/kind/name/namespace/status/health). */
export const applicationSetStatusSchema = z.looseObject({
  conditions: z.array(applicationSetConditionSchema).optional(),
  resources: z.array(applicationResourceStatusSchema).optional(),
})

export const applicationSetSchema = z.looseObject({
  metadata: objectMetaSchema,
  spec: applicationSetSpecSchema.optional(),
  status: applicationSetStatusSchema.optional(),
})

export const applicationSetListSchema = z.looseObject({
  items: z.array(applicationSetSchema).nullish(),
})

export const projectRoleSchema = z.looseObject({
  name: str,
  description: str,
  policies: z.array(z.string()).optional(),
  groups: z.array(z.string()).optional(),
})

export const appProjectSpecSchema = z.looseObject({
  description: str,
  sourceRepos: z.array(z.string()).optional(),
  destinations: z.array(applicationDestinationSchema).optional(),
  roles: z.array(projectRoleSchema).optional(),
})

export const appProjectSchema = z.looseObject({
  metadata: objectMetaSchema,
  spec: appProjectSpecSchema.optional(),
})

export const appProjectListSchema = z.looseObject({
  items: z.array(appProjectSchema).nullish(),
})

/** Used for both `Cluster.connectionState` and `Repository.connectionState`. */
export const connectionStateSchema = z.looseObject({
  status: str,
  message: str,
  attemptedAt: str,
})

export const clusterInfoSchema = z.looseObject({
  serverVersion: str,
  connectionState: connectionStateSchema.optional(),
})

export const clusterSchema = z.looseObject({
  server: str,
  name: str,
  namespaces: z.array(z.string()).optional(),
  serverVersion: str,
  connectionState: connectionStateSchema.optional(),
  info: clusterInfoSchema.optional(),
})

export const clusterListSchema = z.looseObject({
  items: z.array(clusterSchema).nullish(),
})

export const repositorySchema = z.looseObject({
  repo: str,
  type: str,
  name: str,
  enableOCI: bool,
  connectionState: connectionStateSchema.optional(),
  // Credential presence only; values are never read beyond a boolean check (mappers.ts).
  username: str,
  password: str,
  sshPrivateKey: str,
  bearerToken: str,
  tlsClientCertData: str,
  githubAppPrivateKey: str,
  azureServicePrincipalClientSecret: str,
  gcpServiceAccountKey: str,
  inheritedCreds: bool,
})

export const repositoryListSchema = z.looseObject({
  items: z.array(repositorySchema).nullish(),
})

export type ApiApplicationSet = z.infer<typeof applicationSetSchema>
export type ApiApplicationSetList = z.infer<typeof applicationSetListSchema>
export type ApiAppProject = z.infer<typeof appProjectSchema>
export type ApiAppProjectList = z.infer<typeof appProjectListSchema>
export type ApiConnectionState = z.infer<typeof connectionStateSchema>
export type ApiCluster = z.infer<typeof clusterSchema>
export type ApiClusterList = z.infer<typeof clusterListSchema>
export type ApiRepository = z.infer<typeof repositorySchema>
export type ApiRepositoryList = z.infer<typeof repositoryListSchema>

export type ApiApplication = z.infer<typeof applicationSchema>
export type ApiApplicationSource = z.infer<typeof applicationSourceSchema>
export type ApiApplicationList = z.infer<typeof applicationListSchema>
export type ApiVersion = z.infer<typeof versionSchema>
export type ApiResourceRef = z.infer<typeof resourceRefSchema>
export type ApiResourceNode = z.infer<typeof resourceNodeSchema>
export type ApiApplicationResourceStatus = z.infer<typeof applicationResourceStatusSchema>
export type ApiApplicationTree = z.infer<typeof applicationTreeSchema>
export type ApiResourceDiff = z.infer<typeof resourceDiffSchema>
export type ApiManagedResourcesResponse = z.infer<typeof managedResourcesResponseSchema>
export type ApiEvent = z.infer<typeof eventSchema>
export type ApiEventList = z.infer<typeof eventListSchema>
export type ApiLogEntry = z.infer<typeof logEntrySchema>
export type ApiApplicationWatchEvent = z.infer<typeof applicationWatchEventSchema>
