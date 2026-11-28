import type { HealthStatus, OperationPhase, SyncStatus } from "../domain/application.ts"
import type { ThemeToken } from "./types.ts"

/**
 * Status glyphs. Every status is always shown together with its text label,
 * so color and icon are never the only signal. ASCII mode avoids glyphs that
 * render poorly in some terminals/fonts.
 */
export interface IconSet {
  health: Record<HealthStatus, string>
  sync: Record<SyncStatus, string>
  operation: Record<OperationPhase, string>
  cursor: string
  bullet: string
  connected: string
  disconnected: string
  connecting: string
  readOnly: string
  autoSync: string
  ellipsis: string
}

export const UNICODE_ICONS: IconSet = {
  health: { Healthy: "✔", Progressing: "◐", Degraded: "✖", Suspended: "‖", Missing: "◌", Unknown: "?" },
  sync: { Synced: "●", OutOfSync: "▲", Unknown: "?" },
  operation: { Running: "↻", Terminating: "■", Failed: "✖", Error: "✖", Succeeded: "✔" },
  cursor: "▌",
  bullet: "•",
  connected: "●",
  disconnected: "○",
  connecting: "◌",
  readOnly: "RO",
  autoSync: "⟳",
  ellipsis: "…",
}

export const ASCII_ICONS: IconSet = {
  health: { Healthy: "+", Progressing: "~", Degraded: "x", Suspended: "=", Missing: "-", Unknown: "?" },
  sync: { Synced: "=", OutOfSync: "!", Unknown: "?" },
  operation: { Running: "*", Terminating: "#", Failed: "x", Error: "x", Succeeded: "+" },
  cursor: ">",
  bullet: "*",
  connected: "*",
  disconnected: "o",
  connecting: ".",
  readOnly: "RO",
  autoSync: "A",
  ellipsis: "...",
}

export const NO_ICONS: IconSet = {
  ...ASCII_ICONS,
  health: { Healthy: "", Progressing: "", Degraded: "", Suspended: "", Missing: "", Unknown: "" },
  sync: { Synced: "", OutOfSync: "", Unknown: "" },
  operation: { Running: "", Terminating: "", Failed: "", Error: "", Succeeded: "" },
}

export function iconSet(options: { icons: boolean; ascii: boolean }): IconSet {
  const base = options.ascii ? ASCII_ICONS : UNICODE_ICONS
  if (options.icons) return base
  // Status glyphs off; status text labels remain.
  return { ...base, health: NO_ICONS.health, sync: NO_ICONS.sync, operation: NO_ICONS.operation }
}

export const HEALTH_COLOR: Record<HealthStatus, ThemeToken> = {
  Healthy: "healthHealthy",
  Progressing: "healthProgressing",
  Degraded: "healthDegraded",
  Suspended: "healthSuspended",
  Missing: "healthMissing",
  Unknown: "healthUnknown",
}

export const SYNC_COLOR: Record<SyncStatus, ThemeToken> = {
  Synced: "syncSynced",
  OutOfSync: "syncOutOfSync",
  Unknown: "syncUnknown",
}

export const OPERATION_COLOR: Record<OperationPhase, ThemeToken> = {
  Running: "info",
  Terminating: "warning",
  Failed: "error",
  Error: "error",
  Succeeded: "success",
}

/** `✔ Healthy` (or just `Healthy` when glyphs are disabled). */
export function labelWithIcon(icon: string, label: string): string {
  return icon ? `${icon} ${label}` : label
}
