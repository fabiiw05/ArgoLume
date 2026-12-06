import type { Segments } from "../../components/text/line.tsx"
import { clipSegments } from "../../components/text/line.tsx"
import { toManifestText } from "../../domain/manifest-text.ts"
import type { ManagedResource } from "../../domain/resource.ts"
import { maskManifestText } from "../../domain/secrets.ts"
import type { IconSet } from "../../themes/icons.ts"

export type ManifestMode = "target" | "live"

export interface ManifestOptions {
  /** Default: "live". */
  mode?: ManifestMode
  /** Mask Secret data under `data:`/`stringData:`. Default: on. */
  maskSecrets?: boolean
  lineNumbers?: boolean
  width?: number
}

function resourceLabel(r: ManagedResource): string {
  const group = r.group ? `${r.group}/` : ""
  const ns = r.namespace ? `${r.namespace}/` : ""
  return `${group}${r.kind ?? "Unknown"}  ${ns}${r.name ?? "-"}`
}

function manifestText(resource: ManagedResource, mode: ManifestMode): string {
  const raw =
    mode === "target"
      ? (resource.targetState ?? resource.predictedLiveState ?? "")
      : (resource.liveState ?? resource.normalizedLiveState ?? "")
  // Argo CD sends these as JSON strings; YAML is what the user expects to read.
  return toManifestText(raw)
}

/** Target or live manifest for a single resource. Secret data is masked by default. */
export function manifestLines(
  resource: ManagedResource,
  icons: IconSet,
  options: ManifestOptions = {},
): Segments[] {
  const mode = options.mode ?? "live"
  const mask = options.maskSecrets ?? true
  const clip = (segments: Segments) =>
    options.width === undefined ? segments : clipSegments(segments, options.width)
  const lines: Segments[] = []
  lines.push(
    clip([
      { text: `${icons.bullet} `, fg: "muted" },
      { text: resourceLabel(resource), fg: "primary", bold: true },
      { text: `  (${mode})`, fg: "muted" },
    ]),
  )
  lines.push([{ text: "" }])
  const raw = manifestText(resource, mode)
  if (!raw) {
    lines.push([{ text: `No ${mode} manifest available`, fg: "muted" }])
    return lines
  }
  const text = mask ? maskManifestText(raw, resource.kind) : raw
  const body = text.split(/\r\n|\n/)
  if (body.length > 0 && body[body.length - 1] === "") body.pop()
  const numberWidth = String(body.length).length
  for (const [i, line] of body.entries()) {
    const segments: Segments = options.lineNumbers
      ? [{ text: `${String(i + 1).padStart(numberWidth)}  `, fg: "muted" }, { text: line }]
      : [{ text: line }]
    lines.push(clip(segments))
  }
  return lines
}
