import type { Cluster } from "../domain/entities.ts"
import type { ArgoHttpClient } from "./client.ts"
import { toCluster } from "./mappers.ts"
import { clusterListSchema } from "./schemas.ts"

/** GET /api/v1/clusters — clusters have no path-param lookup; only `server`/`name` query filters. */
export async function listClusters(client: ArgoHttpClient, signal?: AbortSignal): Promise<Cluster[]> {
  const list = await client.request("GET", "/api/v1/clusters", {
    schema: clusterListSchema,
    signal,
  })
  return (list.items ?? []).map(toCluster)
}
