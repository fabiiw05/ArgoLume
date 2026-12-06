import type { Segments } from "../../components/text/line.tsx"
import { clipSegments } from "../../components/text/line.tsx"
import { type DiffLineKind, parseUnifiedDiff } from "../../domain/diff.ts"
import { toManifestText } from "../../domain/manifest-text.ts"
import type { ManagedResource } from "../../domain/resource.ts"
import { isSecretKind, maskKeyValue, sensitiveManifestLines } from "../../domain/secrets.ts"
import { unifiedDiff } from "../../domain/text-diff.ts"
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

/**
 * - `changed` / `unchanged`: compared successfully.
 * - `hook`: a sync hook, which has no live counterpart to compare (the Argo CD
 *   Web UI leaves hooks out of the diff too).
 * - `unavailable`: the API returned no state to compare, which must not be
 *   reported as "no differences".
 */
export type ResourceDiffState = "changed" | "unchanged" | "hook" | "unavailable"

export interface ResourceDiffLine {
  kind: DiffLineKind
  text: string
  /** Holds a Secret value, so it is masked unless the user reveals it. */
  sensitive: boolean
}

export interface ResourceDiff {
  label: string
  state: ResourceDiffState
  lines: ResourceDiffLine[]
  added: number
  removed: number
}

function resourceLabel(r: ManagedResource): string {
  const group = r.group ? `${r.group}/` : ""
  const ns = r.namespace ? `${r.namespace}/` : ""
  return `${group}${r.kind ?? "Unknown"}  ${ns}${r.name ?? "-"}`
}

/**
 * Diffs every managed resource. Expensive compared with rendering, so callers
 * compute this once per API response and feed the result to both
 * `diffSummary` and `diffLines`.
 *
 * Argo CD dropped the pre-computed `diff` field in v1.6, so the live/desired
 * pair (`normalizedLiveState` vs `predictedLiveState`) is the primary source;
 * `diff` is only a fallback for servers old enough to still send it.
 */
export function computeResourceDiffs(resources: readonly ManagedResource[]): ResourceDiff[] {
  return resources.map((r) => {
    const label = resourceLabel(r)
    if (r.hook) return { label, state: "hook", lines: [], added: 0, removed: 0 }

    const live = toManifestText(r.normalizedLiveState)
    const desired = toManifestText(r.predictedLiveState)
    if (live || desired) return fromStates(label, r.kind, live, desired)

    if (r.diff) return fromLegacyDiff(label, r.kind, r.diff)

    // Last resort: the un-normalised pair, which at least shows the change.
    const rawLive = toManifestText(r.liveState)
    const rawTarget = toManifestText(r.targetState)
    if (rawLive || rawTarget) return fromStates(label, r.kind, rawLive, rawTarget)

    return { label, state: "unavailable", lines: [], added: 0, removed: 0 }
  })
}

function fromStates(label: string, kind: string | undefined, live: string, desired: string): ResourceDiff {
  const liveSensitive = sensitiveManifestLines(live, kind)
  const desiredSensitive = sensitiveManifestLines(desired, kind)
  let added = 0
  let removed = 0
  const lines: ResourceDiffLine[] = unifiedDiff(live, desired).map((line) => {
    if (line.kind === "added") added++
    else if (line.kind === "removed") removed++
    const sensitive =
      line.kind === "added"
        ? (desiredSensitive[line.newIndex ?? -1] ?? false)
        : (liveSensitive[line.oldIndex ?? -1] ?? false)
    return { kind: line.kind, text: line.text, sensitive }
  })
  return { label, state: lines.length > 0 ? "changed" : "unchanged", lines, added, removed }
}

function fromLegacyDiff(label: string, kind: string | undefined, diff: string): ResourceDiff {
  const secret = isSecretKind(kind)
  let added = 0
  let removed = 0
  const lines: ResourceDiffLine[] = parseUnifiedDiff(diff).map((line) => {
    if (line.kind === "added") added++
    else if (line.kind === "removed") removed++
    // The fragment carries no manifest structure, so every value line of a
    // Secret is treated as sensitive.
    const sensitive = secret && line.kind !== "header" && line.kind !== "hunk"
    return { kind: line.kind, text: line.text, sensitive }
  })
  const changed = added > 0 || removed > 0
  return { label, state: changed ? "changed" : "unchanged", lines: changed ? lines : [], added, removed }
}

/** Counts of changed resources and added/removed lines across every resource. */
export function diffSummary(diffs: readonly ResourceDiff[]): DiffSummary {
  let changedResources = 0
  let added = 0
  let removed = 0
  for (const d of diffs) {
    if (d.state === "changed") changedResources++
    added += d.added
    removed += d.removed
  }
  return { totalResources: diffs.length, changedResources, added, removed }
}

function stateSegment(state: ResourceDiffState): Segments[number] {
  switch (state) {
    case "changed":
      return { text: "  Modified", fg: "warning" }
    case "hook":
      return { text: "  Hook (not compared)", fg: "muted" }
    case "unavailable":
      return { text: "  Diff unavailable", fg: "warning" }
    default:
      return { text: "  No differences", fg: "muted" }
  }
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

/** Per-resource diff viewer. Secret data is masked by default. */
export function diffLines(
  diffs: readonly ResourceDiff[],
  icons: IconSet,
  options: DiffOptions = {},
): Segments[] {
  if (diffs.length === 0) return [[{ text: "No managed resources", fg: "muted" }]]
  const mask = options.maskSecrets ?? true
  const clip = (segments: Segments) =>
    options.width === undefined ? segments : clipSegments(segments, options.width)
  const lines: Segments[] = []
  diffs.forEach((d, i) => {
    if (i > 0) lines.push([{ text: "" }])
    lines.push(
      clip([
        { text: `${icons.bullet} `, fg: "muted" },
        { text: d.label, fg: "primary", bold: true },
        stateSegment(d.state),
      ]),
    )
    for (const line of d.lines) {
      const text = mask && line.sensitive ? maskKeyValue(line.text) : line.text
      lines.push(clip(diffLineSegments(line.kind, text)))
    }
  })
  return lines
}
