import type { Segments } from "../../components/text/line.tsx"
import { clipSegments, segmentsWidth } from "../../components/text/line.tsx"
import type { LogEntry } from "../../domain/resource.ts"
import type { IconSet } from "../../themes/icons.ts"
import { sanitize, truncate } from "../../utils/text.ts"
import { formatTimestamp } from "../../utils/time.ts"

export type LogStreamState = "following" | "stopped" | "error"

export interface LogsRenderOptions {
  width: number
  /** Default: on. */
  showTimestamp?: boolean
}

/** Renders log entries; the pod name is only prefixed when more than one pod is present. */
export function logLines(entries: readonly LogEntry[], options: LogsRenderOptions): Segments[] {
  if (entries.length === 0) return [[{ text: "No log output", fg: "muted" }]]
  const showTimestamp = options.showTimestamp ?? true
  const pods = new Set(entries.map((e) => e.podName).filter((p): p is string => Boolean(p)))
  const showPod = pods.size > 1
  return entries.map((entry) => {
    const prefix: Segments = []
    if (showTimestamp && entry.timestamp)
      prefix.push({ text: `${formatTimestamp(entry.timestamp)}  `, fg: "muted" })
    if (showPod && entry.podName) prefix.push({ text: `${entry.podName}  `, fg: "info" })
    const used = segmentsWidth(prefix)
    const content = truncate(sanitize(entry.content), Math.max(0, options.width - used))
    return clipSegments([...prefix, { text: content }], options.width)
  })
}

/** Status/footer line for the current stream state. */
export function logStatusLine(
  state: LogStreamState,
  icons: IconSet,
  options: { error?: string } = {},
): Segments {
  if (state === "following") return [{ text: `${icons.connected} Following`, fg: "success" }]
  if (state === "error")
    return [{ text: `${icons.operation.Failed} Error: ${options.error ?? "stream failed"}`, fg: "error" }]
  return [{ text: `${icons.disconnected} Stopped`, fg: "muted" }]
}

/** Case-insensitive substring filter over log content. */
export function filterLogEntries(entries: readonly LogEntry[], query: string): LogEntry[] {
  if (!query) return [...entries]
  const q = query.toLowerCase()
  return entries.filter((e) => e.content.toLowerCase().includes(q))
}

export interface LogWindow {
  start: number
  end: number
}

/** Clamps a scroll offset into a bounded `[start, end)` view window of `height` rows. */
export function logWindow(total: number, offset: number, height: number): LogWindow {
  const maxStart = Math.max(0, total - height)
  const start = Math.max(0, Math.min(offset, maxStart))
  return { start, end: Math.min(total, start + height) }
}
