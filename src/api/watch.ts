import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationWatchEvent, WatchApplicationsOptions } from "./data-source.ts"
import { toApplicationWatchEvent } from "./mappers.ts"
import { applicationWatchEventSchema } from "./schemas.ts"

/**
 * GET /api/v1/stream/applications — NDJSON watch events, same filters as
 * `listApplications` plus `resourceVersion` to resume. Never sends `refresh`.
 */
export async function* watchApplications(
  client: ArgoHttpClient,
  options: WatchApplicationsOptions = {},
  signal?: AbortSignal,
): AsyncGenerator<ApplicationWatchEvent> {
  const raw = client.stream("GET", "/api/v1/stream/applications", {
    query: {
      appNamespace: options.appNamespace,
      projects: options.projects,
      selector: options.selector,
      resourceVersion: options.resourceVersion,
    },
    schema: applicationWatchEventSchema,
    signal,
  })
  for await (const event of raw) yield toApplicationWatchEvent(event)
}
