import type { Segments } from "../../components/text/line.tsx"
import { clipSegments, segmentsWidth } from "../../components/text/line.tsx"
import type { ArgoEvent } from "../../domain/resource.ts"
import type { IconSet } from "../../themes/icons.ts"
import { sanitize, truncate } from "../../utils/text.ts"
import { formatAge } from "../../utils/time.ts"

export interface EventsRenderOptions {
  width?: number
  now?: number
}

function involvedObjectLabel(event: ArgoEvent): string {
  const { kind, name, namespace } = event.involvedObject
  const ref = [kind, name].filter(Boolean).join("/")
  return namespace ? `${namespace}/${ref}` : ref || "-"
}

/** Newest-first event list; `type` (Normal/Warning) is shown as text, never color alone. */
export function eventsLines(
  events: readonly ArgoEvent[],
  icons: IconSet,
  options: EventsRenderOptions = {},
): Segments[] {
  if (events.length === 0) return [[{ text: "No events", fg: "muted" }]]
  const now = options.now ?? Date.now()
  const clip = (segments: Segments) =>
    options.width === undefined ? segments : clipSegments(segments, options.width)
  const sorted = [...events].sort((a, b) => {
    const at = Date.parse(a.lastTimestamp ?? a.firstTimestamp ?? "") || 0
    const bt = Date.parse(b.lastTimestamp ?? b.firstTimestamp ?? "") || 0
    return bt - at
  })
  return sorted.map((event) => {
    const isWarning = event.type === "Warning"
    const age = formatAge(event.lastTimestamp ?? event.firstTimestamp, now)
    const segments: Segments = [
      {
        text: `${isWarning ? icons.health.Degraded : icons.health.Healthy} `,
        fg: isWarning ? "warning" : "muted",
      },
      { text: event.type, fg: isWarning ? "warning" : "muted", bold: isWarning },
      { text: `  ${event.reason}`, fg: "primary" },
      { text: `  ${involvedObjectLabel(event)}`, fg: "secondary" },
      { text: `  ${age} ago`, fg: "muted" },
    ]
    if (event.count > 1) segments.push({ text: `  x${event.count}`, fg: "muted" })
    if (event.message) {
      const message = sanitize(event.message)
      if (options.width !== undefined) {
        const room = Math.max(0, options.width - segmentsWidth(segments) - 2)
        segments.push({ text: `  ${truncate(message, room)}`, fg: "foreground" })
      } else {
        segments.push({ text: `  ${message}`, fg: "foreground" })
      }
    }
    return clip(segments)
  })
}
