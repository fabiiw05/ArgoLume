import type { ApplicationSet } from "../domain/entities.ts"
import type { ArgoHttpClient } from "./client.ts"
import { toApplicationSet } from "./mappers.ts"
import { applicationSetListSchema } from "./schemas.ts"

/** GET /api/v1/applicationsets */
export async function listApplicationSets(
  client: ArgoHttpClient,
  signal?: AbortSignal,
): Promise<ApplicationSet[]> {
  const list = await client.request("GET", "/api/v1/applicationsets", {
    schema: applicationSetListSchema,
    signal,
  })
  return (list.items ?? []).map(toApplicationSet)
}
