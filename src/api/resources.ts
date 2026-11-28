import type { ManagedResource } from "../domain/resource.ts"
import { buildResourceTree, type ResourceTreeNode } from "../domain/resource-tree.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef } from "./data-source.ts"
import { toManagedResource, toResourceNode } from "./mappers.ts"
import { applicationTreeSchema, managedResourcesResponseSchema } from "./schemas.ts"

/**
 * GET /api/v1/applications/{applicationName}/resource-tree
 *
 * `orphanedNodes` (resources in the destination namespace but not managed by
 * the app) are returned by the API but not surfaced here; Pass 1 only builds
 * the managed-resource forest.
 */
export async function getResourceTree(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  signal?: AbortSignal,
): Promise<ResourceTreeNode[]> {
  const raw = await client.request(
    "GET",
    `/api/v1/applications/${encodeURIComponent(ref.name)}/resource-tree`,
    {
      query: { appNamespace: ref.namespace || undefined },
      schema: applicationTreeSchema,
      signal,
    },
  )
  return buildResourceTree((raw.nodes ?? []).map(toResourceNode))
}

/** GET /api/v1/applications/{applicationName}/managed-resources */
export async function getManagedResources(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  signal?: AbortSignal,
): Promise<ManagedResource[]> {
  const raw = await client.request(
    "GET",
    `/api/v1/applications/${encodeURIComponent(ref.name)}/managed-resources`,
    {
      query: { appNamespace: ref.namespace || undefined },
      schema: managedResourcesResponseSchema,
      signal,
    },
  )
  return (raw.items ?? []).map(toManagedResource)
}
