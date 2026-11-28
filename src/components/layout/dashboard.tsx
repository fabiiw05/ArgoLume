import type { ApplicationSummary, HealthStatus, SyncStatus } from "../../domain/application.ts"
import { useTheme } from "../../hooks/services.tsx"
import { HEALTH_COLOR, labelWithIcon, SYNC_COLOR } from "../../themes/icons.ts"
import { Line, type Segments } from "../text/line.tsx"

const HEALTH_ORDER: HealthStatus[] = ["Healthy", "Progressing", "Degraded", "Suspended", "Missing", "Unknown"]
const SYNC_ORDER: SyncStatus[] = ["Synced", "OutOfSync", "Unknown"]

interface DashboardProps {
  width: number
  compact: boolean
  summary: ApplicationSummary | undefined
}

/** One-line overview: totals, health and sync are independent dimensions. */
export function Dashboard({ width, compact, summary }: DashboardProps) {
  const { icons } = useTheme()
  if (!summary) return <Line segments={[{ text: " Loading applications…", fg: "muted" }]} width={width} />

  const segments: Segments = [
    { text: ` ${summary.total} `, bold: true },
    { text: "apps", fg: "muted" },
    { text: "  │ ", fg: "border" },
  ]
  for (const s of HEALTH_ORDER) {
    const n = summary.health[s]
    // Hide zero counts for rarer states to save space, keep the main ones.
    if (n === 0 && (compact || (s !== "Healthy" && s !== "Degraded"))) continue
    const label = compact ? icons.health[s] || s.slice(0, 4) : labelWithIcon(icons.health[s], s)
    segments.push({ text: `${label} `, fg: HEALTH_COLOR[s] }, { text: `${n}  `, bold: true })
  }
  segments.push({ text: "│ ", fg: "border" })
  for (const s of SYNC_ORDER) {
    const n = summary.sync[s]
    if (n === 0 && s === "Unknown") continue
    const label = compact ? icons.sync[s] || s.slice(0, 4) : labelWithIcon(icons.sync[s], s)
    segments.push({ text: `${label} `, fg: SYNC_COLOR[s] }, { text: `${n}  `, bold: true })
  }
  if (summary.syncFailed > 0 || !compact) {
    segments.push({ text: "│ ", fg: "border" })
    segments.push({
      text: `${labelWithIcon(icons.operation.Failed, "Sync failed")} `,
      fg: summary.syncFailed ? "error" : "muted",
    })
    segments.push({ text: `${summary.syncFailed}`, bold: true })
  }
  return <Line segments={segments} width={width} />
}
