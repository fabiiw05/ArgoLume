import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"
import type { ApplicationRef, ApplicationWatchEvent, ListApplicationsOptions } from "../api/data-source.ts"
import type { Application } from "../domain/application.ts"
import { useServices } from "./services.tsx"

export type WatchPhase = "connecting" | "streaming" | "reconnecting" | "fallback"

export interface WatchStatus {
  phase: WatchPhase
  lastEventAt?: number
  error?: Error
}

/**
 * Pure reducer applying one watch event to a cached application list.
 * `ADDED`/`MODIFIED` upsert by key, `DELETED` removes (a no-op if the
 * application was never part of this view), anything else (an
 * unrecognized event type) is a no-op.
 */
export function applyApplicationWatchEvent(
  applications: Application[],
  event: ApplicationWatchEvent,
): Application[] {
  const key = event.application.key
  switch (event.type) {
    case "DELETED": {
      if (!applications.some((a) => a.key === key)) return applications
      return applications.filter((a) => a.key !== key)
    }
    case "ADDED":
    case "MODIFIED": {
      const idx = applications.findIndex((a) => a.key === key)
      return idx === -1
        ? [...applications, event.application]
        : applications.map((a, i) => (i === idx ? event.application : a))
    }
    default:
      return applications
  }
}

function versionLess(a: string, b: string | undefined): boolean {
  if (b === undefined) return false
  const na = Number(a)
  const nb = Number(b)
  if (Number.isFinite(na) && Number.isFinite(nb)) return na < nb
  return a < b
}

/** Whether `event` is older than the last applied `resourceVersion` for that application, and must be dropped. */
export function isStaleWatchEvent(
  lastSeenResourceVersion: string | undefined,
  event: ApplicationWatchEvent,
): boolean {
  return event.resourceVersion !== undefined && versionLess(event.resourceVersion, lastSeenResourceVersion)
}

export type WatchRecoveryDecision = { kind: "reconnect"; delayMs: number } | { kind: "fallback" }

export interface UseApplicationWatchOptions {
  enabled: boolean
  /** Query key for the cached application list this watch keeps current. */
  listKey: readonly unknown[]
  /** Query key for a single cached application. */
  applicationKey: (ref: ApplicationRef) => readonly unknown[]
  /** Reconnect/backoff/fallback decision, reusing the caller's polling backoff policy. */
  decide: (consecutiveFailures: number, error: unknown) => WatchRecoveryDecision
}

function delayAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

/**
 * Drives `ArgoDataSource.watchApplications` and keeps the applications list
 * query and individual application queries current without a refetch.
 * Every event is applied against the query cache's *current* value (via
 * the `setQueryData` updater form), never a locally held copy — a plain
 * `let` snapshot taken once at connect time would go stale the moment the
 * list query's own fetch (which can resolve concurrently, e.g. right after
 * mount) writes its result, and a later event would then overwrite that
 * fetch with a stale, partial list.
 *
 * Reconnects with the caller-supplied backoff and reports `"fallback"` once
 * that backoff gives up, so the caller can resume interval polling instead
 * of leaving a silently stale screen. Falling back is terminal for this
 * mount — a later reconnect is not attempted automatically; the next
 * `enabled` toggle, context switch or explicit reload (`Ctrl+R`) starts over.
 */
export function useApplicationWatch(
  contextName: string,
  listOptions: ListApplicationsOptions,
  options: UseApplicationWatchOptions,
): WatchStatus {
  const { contexts } = useServices()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<WatchStatus>({ phase: "connecting" })
  const abortRef = useRef<AbortController | null>(null)
  const listOptionsRef = useRef(listOptions)
  listOptionsRef.current = listOptions
  const optionsRef = useRef(options)
  optionsRef.current = options

  const stop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
  }, [])

  const start = useCallback(() => {
    stop()
    const controller = new AbortController()
    abortRef.current = controller
    let failures = 0
    let resourceVersion: string | undefined
    let lastEventAt: number | undefined
    const resourceVersions: Record<string, string> = {}
    setStatus({ phase: "connecting" })

    const applyToCache = (event: ApplicationWatchEvent) => {
      const key = event.application.key
      if (isStaleWatchEvent(resourceVersions[key], event)) return
      if (event.resourceVersion) resourceVersions[key] = event.resourceVersion

      queryClient.setQueryData<Application[]>(optionsRef.current.listKey, (current) =>
        applyApplicationWatchEvent(current ?? [], event),
      )
      const ref = { name: event.application.name, namespace: event.application.namespace }
      if (event.type === "DELETED") {
        queryClient.removeQueries({ queryKey: optionsRef.current.applicationKey(ref), exact: true })
      } else if (event.type === "ADDED" || event.type === "MODIFIED") {
        queryClient.setQueryData(optionsRef.current.applicationKey(ref), event.application)
      }
    }

    void (async () => {
      while (!controller.signal.aborted) {
        try {
          const events = contexts
            .dataSource(contextName)
            .watchApplications({ ...listOptionsRef.current, resourceVersion }, controller.signal)
          for await (const event of events) {
            if (controller.signal.aborted) return
            failures = 0
            resourceVersion = event.resourceVersion ?? resourceVersion
            applyToCache(event)
            lastEventAt = Date.now()
            setStatus({ phase: "streaming", lastEventAt })
          }
          if (controller.signal.aborted) return
          // The stream ended without an error (e.g. server closed it): treat like a drop.
          const decision = optionsRef.current.decide(failures, undefined)
          failures++
          if (decision.kind === "fallback") {
            setStatus({ phase: "fallback", lastEventAt })
            return
          }
          setStatus({ phase: "reconnecting", lastEventAt })
          await delayAbortable(decision.delayMs, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) return
          const decision = optionsRef.current.decide(failures, error)
          failures++
          const err = error instanceof Error ? error : new Error(String(error))
          if (decision.kind === "fallback") {
            setStatus({ phase: "fallback", error: err, lastEventAt })
            return
          }
          setStatus({ phase: "reconnecting", error: err, lastEventAt })
          await delayAbortable(decision.delayMs, controller.signal)
        }
      }
    })()
    // `listOptionsRef`/`optionsRef` always hold the latest values; only
    // `contexts`/`queryClient`/`contextName` identity changes should restart the stream.
  }, [contexts, queryClient, contextName, stop])

  useEffect(() => {
    if (options.enabled) start()
    else stop()
    return stop
  }, [options.enabled, start, stop])

  return status
}
