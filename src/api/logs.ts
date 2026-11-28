import type { LogEntry, LogQuery } from "../domain/resource.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef } from "./data-source.ts"
import { toLogEntry } from "./mappers.ts"
import { logEntrySchema } from "./schemas.ts"

/** GET /api/v1/applications/{name}/logs — NDJSON stream of pod log entries. */
export async function* streamLogs(
  client: ArgoHttpClient,
  ref: ApplicationRef,
  query: LogQuery,
  signal?: AbortSignal,
): AsyncGenerator<LogEntry> {
  const raw = client.stream("GET", `/api/v1/applications/${encodeURIComponent(ref.name)}/logs`, {
    query: {
      appNamespace: ref.namespace || query.appNamespace || undefined,
      podName: query.podName,
      container: query.container,
      group: query.group,
      kind: query.kind,
      resourceName: query.resourceName,
      namespace: query.namespace,
      follow: query.follow === undefined ? undefined : String(query.follow),
      tailLines: query.tailLines === undefined ? undefined : String(query.tailLines),
      sinceSeconds: query.sinceSeconds === undefined ? undefined : String(query.sinceSeconds),
      previous: query.previous === undefined ? undefined : String(query.previous),
    },
    schema: logEntrySchema,
    signal,
  })
  for await (const entry of raw) yield toLogEntry(entry)
}
