import { useCallback, useEffect, useRef, useState } from "react"
import type { ApplicationRef } from "../api/data-source.ts"
import { isArgoApiError } from "../api/errors.ts"
import type { LogEntry, LogQuery } from "../domain/resource.ts"
import { redact } from "../utils/redact.ts"
import { useServices } from "./services.tsx"

/** Ring buffer cap: bounds memory use for long-running `follow` streams. */
export const LOG_BUFFER_LIMIT = 2000

export interface UseLogStreamOptions {
  /** Starts the stream when true, stops it when false. */
  enabled?: boolean
}

export interface UseLogStreamResult {
  lines: LogEntry[]
  streaming: boolean
  error: Error | undefined
  start: () => void
  stop: () => void
  clear: () => void
}

/**
 * Consumes `ArgoDataSource.streamLogs`, bounding the buffer and aborting on
 * unmount or when disabled. Call `start()` again after changing `query`
 * (e.g. switching pods) — it is not re-read automatically mid-stream.
 */
export function useLogStream(
  contextName: string,
  ref: ApplicationRef,
  query: LogQuery,
  options: UseLogStreamOptions = {},
): UseLogStreamResult {
  const { contexts } = useServices()
  const [lines, setLines] = useState<LogEntry[]>([])
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<Error | undefined>(undefined)
  const abortRef = useRef<AbortController | null>(null)
  const queryRef = useRef(query)
  queryRef.current = query

  const stop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
  }, [])

  const clear = useCallback(() => setLines([]), [])

  const start = useCallback(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setError(undefined)
    setLines([])
    setStreaming(true)

    void (async () => {
      try {
        const source = contexts.dataSource(contextName).streamLogs(ref, queryRef.current, controller.signal)
        for await (const entry of source) {
          if (controller.signal.aborted) break
          setLines((prev) => {
            const next = [...prev, entry]
            return next.length > LOG_BUFFER_LIMIT ? next.slice(next.length - LOG_BUFFER_LIMIT) : next
          })
        }
      } catch (err) {
        if (controller.signal.aborted) return
        setError(
          isArgoApiError(err) ? err : new Error(redact(err instanceof Error ? err.message : String(err))),
        )
      } finally {
        if (!controller.signal.aborted) setStreaming(false)
      }
    })()
  }, [contexts, contextName, ref])

  useEffect(() => {
    if (options.enabled) start()
    return () => stop()
    // `start`/`stop` are stable for a given context/ref; `options.enabled` is the real trigger.
  }, [options.enabled, start, stop])

  return { lines, streaming, error, start, stop, clear }
}
