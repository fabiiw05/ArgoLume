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
