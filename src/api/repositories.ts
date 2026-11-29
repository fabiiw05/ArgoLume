import type { Repository } from "../domain/entities.ts"
import type { ArgoHttpClient } from "./client.ts"
import { toRepository } from "./mappers.ts"
import { repositoryListSchema } from "./schemas.ts"

/** GET /api/v1/repositories */
export async function listRepositories(client: ArgoHttpClient, signal?: AbortSignal): Promise<Repository[]> {
  const list = await client.request("GET", "/api/v1/repositories", {
    schema: repositoryListSchema,
    signal,
  })
  return (list.items ?? []).map(toRepository)
}
