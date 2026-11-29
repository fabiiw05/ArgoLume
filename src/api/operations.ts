import type { Application } from "../domain/application.ts"
import type { AutoSyncUpdate, RefreshMode, RollbackRequest, SyncRequest } from "../domain/resource.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef } from "./data-source.ts"
import { toApplication } from "./mappers.ts"
import { applicationSchema, applicationSpecSchema } from "./schemas.ts"

/** POST /api/v1/applications/{name}/sync */
export async function syncApplication(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  request: SyncRequest,
  signal?: AbortSignal,
): Promise<Application> {
  const raw = await client.request("POST", `/api/v1/applications/${encodeURIComponent(ref.name)}/sync`, {
    body: {
      revision: request.revision,
      revisions: request.revisions,
      prune: request.prune,
      dryRun: request.dryRun,
      strategy: request.force !== undefined ? { apply: { force: request.force } } : undefined,
      resources: request.resources,
      syncOptions: request.syncOptions ? { items: request.syncOptions } : undefined,
      appNamespace: ref.namespace || request.appNamespace || undefined,
    },
    schema: applicationSchema,
    signal,
  })
  return toApplication(raw)
}

/**
 * GET /api/v1/applications/{name}?refresh=normal|hard
 *
 * An explicit user action only — never call this from a polling path.
 */
export async function refreshApplication(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  mode: RefreshMode,
  signal?: AbortSignal,
): Promise<Application> {
  const raw = await client.request("GET", `/api/v1/applications/${encodeURIComponent(ref.name)}`, {
    query: { appNamespace: ref.namespace || undefined, refresh: mode },
    schema: applicationSchema,
    signal,
  })
  return toApplication(raw)
}

/**
 * POST /api/v1/applications/{name}/rollback — `id` is the integer history
 * entry id (`RevisionHistoryEntry.id`, already stringified by `toApplication`).
 * Argo CD does not reject this server-side when auto-sync is enabled; the
 * controller simply re-syncs forward right after, silently undoing it. The
 * command layer is responsible for detecting that and refusing before this
 * is ever called — there is nothing to check from here, since a real Argo CD
 * instance will carry out the request as given.
 */
export async function rollbackApplication(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  request: RollbackRequest,
  signal?: AbortSignal,
): Promise<Application> {
  const raw = await client.request("POST", `/api/v1/applications/${encodeURIComponent(ref.name)}/rollback`, {
    body: {
      id: Number(request.id),
      prune: request.prune,
      dryRun: request.dryRun,
      appNamespace: ref.namespace || undefined,
    },
    schema: applicationSchema,
    signal,
  })
  return toApplication(raw)
}

/**
 * PUT /api/v1/applications/{name}/spec — the endpoint replaces the whole
 * spec, so the current one is read first (preserving fields ArgoLume's own
 * domain model drops, e.g. Helm value files) and only `syncPolicy.automated`
 * is changed. Disabling removes the `automated` block entirely rather than
 * setting `enabled: false`, since older Argo CD servers (pre-`enabled`
 * field) treat the mere presence of the block as "enabled" — the same
 * compatibility rule `toApplication` already reads with.
 */
export async function setAutoSync(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  update: AutoSyncUpdate,
  signal?: AbortSignal,
): Promise<Application> {
  const current = await client.request("GET", `/api/v1/applications/${encodeURIComponent(ref.name)}`, {
    query: { appNamespace: ref.namespace || undefined },
    schema: applicationSchema,
    signal,
  })
  const syncPolicy = { ...current.spec?.syncPolicy }
  if (update.enabled) {
    syncPolicy.automated = { enabled: true, prune: update.prune ?? false, selfHeal: update.selfHeal ?? false }
  } else {
    delete syncPolicy.automated
  }
  const spec = { ...current.spec, syncPolicy }
  const updatedSpec = await client.request(
    "PUT",
    `/api/v1/applications/${encodeURIComponent(ref.name)}/spec`,
    {
      query: { appNamespace: ref.namespace || undefined },
      body: spec,
      schema: applicationSpecSchema,
      signal,
    },
  )
  return toApplication({ metadata: current.metadata, spec: updatedSpec, status: current.status })
}
