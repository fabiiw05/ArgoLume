/**
 * Argo CD serialises `liveState`, `targetState`, `normalizedLiveState` and
 * `predictedLiveState` as JSON strings, which are unreadable as a single
 * terminal line and useless to diff line by line. Render them as YAML, the
 * way the Argo CD Web UI does, and leave anything that is not a JSON object
 * untouched so older or hand-made payloads still display.
 */

import { stringify as stringifyYaml } from "yaml"

export function toManifestText(raw: string | undefined): string {
  if (!raw) return ""
  const trimmed = raw.trim()
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return raw
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return raw
  }
  if (parsed === null || typeof parsed !== "object") return raw
  try {
    // `lineWidth: 0` disables folding: a wrapped value would diff as noise.
    return stringifyYaml(parsed, { indent: 2, lineWidth: 0 })
  } catch {
    return raw
  }
}
