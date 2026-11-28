import type { ArgoEvent } from "../domain/resource.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef } from "./data-source.ts"
import { toArgoEvent } from "./mappers.ts"
import { eventListSchema } from "./schemas.ts"

/** GET /api/v1/applications/{name}/events */
export async function getApplicationEvents(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  signal?: AbortSignal,
): Promise<ArgoEvent[]> {
  const raw = await client.request("GET", `/api/v1/applications/${encodeURIComponent(ref.name)}/events`, {
    query: { appNamespace: ref.namespace || undefined },
    schema: eventListSchema,
    signal,
  })
  return (raw.items ?? []).map(toArgoEvent)
}
