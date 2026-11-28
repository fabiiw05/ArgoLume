import type { Segments } from "../../components/text/line.tsx"
import { clipSegments } from "../../components/text/line.tsx"
import { type DiffLine, type DiffLineKind, parseUnifiedDiff } from "../../domain/diff.ts"
import type { ManagedResource } from "../../domain/resource.ts"
import { maskSecretDiffLine } from "../../domain/secrets.ts"
import type { IconSet } from "../../themes/icons.ts"

export interface DiffOptions {
  /** Mask Secret data on both sides of the diff. Default: on. */
  maskSecrets?: boolean
  width?: number
}

export interface DiffSummary {
  totalResources: number
  changedResources: number
  added: number
  removed: number
}

function resourceLabel(r: ManagedResource): string {
  const group = r.group ? `${r.group}/` : ""
  const ns = r.namespace ? `${r.namespace}/` : ""
  return `${group}${r.kind ?? "Unknown"}  ${ns}${r.name ?? "-"}`
}

/** Counts of changed resources and added/removed lines across every resource's parsed diff. */
export function diffSummary(resources: readonly ManagedResource[]): DiffSummary {
  let changedResources = 0
  let added = 0
  let removed = 0
  for (const r of resources) {
    let changed = false
    for (const line of parseUnifiedDiff(r.diff ?? "")) {
      if (line.kind === "added") {
        added++
        changed = true
      } else if (line.kind === "removed") {
        removed++
        changed = true
      }
    }
    if (changed) changedResources++
  }
  return { totalResources: resources.length, changedResources, added, removed }
}

function maskedLineText(line: DiffLine, kind: string | undefined): string {
  if (line.kind === "hunk" || line.kind === "header") return line.text
  return maskSecretDiffLine(line.text, kind)
}

function diffLineSegments(kind: DiffLineKind, text: string): Segments {
  switch (kind) {
    case "added":
      return [{ text: `+${text}`, fg: "diffAdded" }]
    case "removed":
      return [{ text: `-${text}`, fg: "diffRemoved" }]
    case "hunk":
      return [{ text, fg: "info" }]
    case "header":
      return [{ text, fg: "muted", dim: true }]
    default:
      return [{ text: ` ${text}`, fg: "foreground" }]
  }
}

/** Per-resource diff viewer over `ManagedResource[]`. Secret data is masked by default. */
export function diffLines(
  resources: readonly ManagedResource[],
  icons: IconSet,
  options: DiffOptions = {},
): Segments[] {
  if (resources.length === 0) return [[{ text: "No managed resources", fg: "muted" }]]
  const mask = options.maskSecrets ?? true
  const clip = (segments: Segments) =>
    options.width === undefined ? segments : clipSegments(segments, options.width)
  const lines: Segments[] = []
  resources.forEach((r, i) => {
    if (i > 0) lines.push([{ text: "" }])
    const parsed = parseUnifiedDiff(r.diff ?? "")
    const changed = parsed.some((l) => l.kind === "added" || l.kind === "removed")
    lines.push(
      clip([
        { text: `${icons.bullet} `, fg: "muted" },
        { text: resourceLabel(r), fg: "primary", bold: true },
        changed ? { text: "  Modified", fg: "warning" } : { text: "  No differences", fg: "muted" },
      ]),
    )
    if (!changed) return
    for (const line of parsed) {
      const text = mask ? maskedLineText(line, r.kind) : line.text
      lines.push(clip(diffLineSegments(line.kind, text)))
    }
  })
  return lines
}
