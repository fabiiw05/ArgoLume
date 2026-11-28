import type { Application } from "../domain/application.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef, ListApplicationsOptions } from "./data-source.ts"
import { toApplication } from "./mappers.ts"
import { applicationListSchema, applicationSchema } from "./schemas.ts"

/** GET /api/v1/applications */
export async function listApplications(
  client: ArgoHttpClient,
  options: ListApplicationsOptions = {},
  signal?: AbortSignal,
): Promise<Application[]> {
  const list = await client.request("GET", "/api/v1/applications", {
    query: {
      appNamespace: options.appNamespace,
      projects: options.projects,
      selector: options.selector,
    },
    schema: applicationListSchema,
    signal,
  })
  return (list.items ?? []).map(toApplication)
}

/**
 * GET /api/v1/applications/{name}
 *
 * Never sends `refresh`: polling must not trigger reconciliation.
 */
export async function getApplication(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  signal?: AbortSignal,
): Promise<Application> {
  const raw = await client.request("GET", `/api/v1/applications/${encodeURIComponent(ref.name)}`, {
    query: { appNamespace: ref.namespace || undefined },
    schema: applicationSchema,
    signal,
  })
  return toApplication(raw)
}
