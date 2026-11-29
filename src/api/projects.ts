import type { Project } from "../domain/entities.ts"
import type { ArgoHttpClient } from "./client.ts"
import { toProject } from "./mappers.ts"
import { appProjectListSchema } from "./schemas.ts"

/** GET /api/v1/projects */
export async function listProjects(client: ArgoHttpClient, signal?: AbortSignal): Promise<Project[]> {
  const list = await client.request("GET", "/api/v1/projects", {
    schema: appProjectListSchema,
    signal,
  })
  return (list.items ?? []).map(toProject)
}
