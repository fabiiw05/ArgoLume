import { describeError } from "../../api/errors.ts"
import { formatDuration } from "../../config/duration.ts"
import { Line, type Segments } from "../text/line.tsx"

/** Multi-line message used for loading/empty/error states. Never throws. */
export function MessageBlock({ lines, width }: { lines: Segments[]; width: number }) {
  return (
    <box flexDirection="column" width={width} paddingTop={1}>
      {lines.map((segments, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static positional lines
        <Line key={i} segments={segments} width={width} />
      ))}
    </box>
  )
}

export function errorLines(
  error: unknown,
  options: { nextRetryMs?: number; stale?: boolean } = {},
): Segments[] {
  const { title, message, hint } = describeError(error)
  const lines: Segments[] = [
    [{ text: `  ✖ ${title}`, fg: "error", bold: true }],
    [{ text: `    ${message}` }],
  ]
  if (hint) lines.push([{ text: `    ${hint}`, fg: "muted" }])
  if (options.nextRetryMs)
    lines.push([
      { text: `    Retrying in ${formatDuration(options.nextRetryMs)} (Ctrl+R to retry now)`, fg: "info" },
    ])
  if (options.stale) lines.push([{ text: "    Showing last known data.", fg: "warning" }])
  return lines
}

/** Single-line banner shown above stale data when the latest refresh failed. */
export function staleLine(error: unknown, nextRetryMs?: number): Segments {
  const { title, message } = describeError(error)
  const retry = nextRetryMs ? `, retrying in ${formatDuration(nextRetryMs)}` : ""
  return [
    { text: `✖ ${title}: `, fg: "error", bold: true },
    { text: message, fg: "error" },
    { text: ` — showing last known data${retry}`, fg: "warning" },
  ]
}
