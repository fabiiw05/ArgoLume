import type { Segments } from "../../components/text/line.tsx"
import { clipSegments } from "../../components/text/line.tsx"
import type { RevisionHistoryEntry } from "../../domain/application.ts"
import type { IconSet } from "../../themes/icons.ts"
import { formatAge, formatTimestamp } from "../../utils/time.ts"

export interface HistoryRenderOptions {
  width?: number
  now?: number
}

const FULL_SHA = /^[0-9a-f]{40}$/

/** Short (7 char) revision for a full-length hex SHA; returned as-is otherwise. */
export function shortRevision(revision: string): string {
  return FULL_SHA.test(revision) ? revision.slice(0, 7) : revision
}

/** `<timestamp> (<age> ago)`, or `undefined` when the entry has no `deployedAt` — the "Deployed" line's own format. */
export function deployedAtLabel(entry: RevisionHistoryEntry, now = Date.now()): string | undefined {
  if (!entry.deployedAt) return undefined
  return `${formatTimestamp(entry.deployedAt)} (${formatAge(entry.deployedAt, now)} ago)`
}

/** `chart <name>`, the source path, or `undefined` when the entry has no recorded source. */
export function sourceDetailLabel(entry: RevisionHistoryEntry): string | undefined {
  const source = entry.sources[0]
  if (!source) return undefined
  return source.chart ? `chart ${source.chart}` : source.path
}

function durationLabel(startedAt: string | undefined, deployedAt: string | undefined): string | undefined {
  if (!startedAt || !deployedAt) return undefined
  const start = Date.parse(startedAt)
  const end = Date.parse(deployedAt)
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return undefined
  const seconds = Math.round((end - start) / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

/**
 * Sync history, newest first. `history` is expected in the Argo CD API's
 * chronological order (oldest first), matching `Application.history`; the
 * last entry is treated as the currently deployed revision.
 */
export function historyLines(
  history: readonly RevisionHistoryEntry[],
  icons: IconSet,
  options: HistoryRenderOptions = {},
): Segments[] {
  if (history.length === 0) return [[{ text: "No sync history", fg: "muted" }]]
  const now = options.now ?? Date.now()
  const clip = (segments: Segments) =>
    options.width === undefined ? segments : clipSegments(segments, options.width)
  const currentId = history[history.length - 1]?.id
  const lines: Segments[] = []
  const ordered = [...history].reverse()
  ordered.forEach((entry, index) => {
    if (index > 0) lines.push([{ text: "" }])
    const current = entry.id === currentId
    const revisions = entry.revisions && entry.revisions.length > 0 ? entry.revisions : [entry.revision]
    lines.push(
      clip([
        { text: current ? `${icons.bullet} ` : "  ", fg: current ? "success" : "muted" },
        { text: revisions.map(shortRevision).join(", "), fg: "primary", bold: true },
        current ? { text: "  Current", fg: "success" } : { text: "", fg: "muted" },
      ]),
    )
    if (entry.deployedAt) {
      const duration = durationLabel(entry.deployStartedAt, entry.deployedAt)
      lines.push(
        clip([
          { text: `  Deployed  ${deployedAtLabel(entry, now)}`, fg: "muted" },
          ...(duration ? [{ text: `  took ${duration}`, fg: "muted" as const }] : []),
        ]),
      )
    }
    if (entry.sources.length === 0) {
      lines.push([{ text: "  No source recorded", fg: "muted" }])
    } else {
      entry.sources.forEach((source, i) => {
        const prefix = entry.sources.length > 1 ? `  #${i + 1} ` : "  "
        const detail = source.chart ? `chart ${source.chart}` : source.path ? source.path : "-"
        lines.push(
          clip([
            { text: prefix, fg: "muted" },
            { text: source.repoURL || "-", fg: "secondary" },
            { text: `  ${detail}`, fg: "muted" },
            { text: `  @${source.targetRevision}`, fg: "muted" },
          ]),
        )
      })
    }
  })
  return lines
}
