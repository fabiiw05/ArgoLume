import { type Application, isSyncFailed } from "../../domain/application.ts"
import { HEALTH_COLOR, type IconSet, labelWithIcon, OPERATION_COLOR, SYNC_COLOR } from "../../themes/icons.ts"
import type { Segment } from "../text/line.tsx"

export function healthSegment(app: Application, icons: IconSet): Segment {
  const s = app.health.status
  return { text: labelWithIcon(icons.health[s], s), fg: HEALTH_COLOR[s] }
}

export function syncSegment(app: Application, icons: IconSet): Segment {
  const s = app.sync.status
  return { text: labelWithIcon(icons.sync[s], s), fg: SYNC_COLOR[s] }
}

export function operationSegment(app: Application, icons: IconSet): Segment {
  const phase = app.operation?.phase
  if (!phase) return { text: "-", fg: "muted" }
  const label = isSyncFailed(app) ? "SyncFailed" : phase
  return { text: labelWithIcon(icons.operation[phase], label), fg: OPERATION_COLOR[phase] }
}
