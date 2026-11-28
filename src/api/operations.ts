import type { Application } from "../domain/application.ts"
import type { RefreshMode, SyncRequest } from "../domain/resource.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef } from "./data-source.ts"
import { toApplication } from "./mappers.ts"
import { applicationSchema } from "./schemas.ts"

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
