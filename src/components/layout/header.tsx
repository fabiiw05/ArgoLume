import type { ConnectionStatus } from "../../hooks/queries.ts"
import { useTheme } from "../../hooks/services.tsx"
import type { ContextInfo } from "../../runtime/contexts.ts"
import { formatClock } from "../../utils/time.ts"
import { Line, type Segments } from "../text/line.tsx"

interface HeaderProps {
  width: number
  compact: boolean
  context: ContextInfo | undefined
  argoVersion: string | undefined
  connection: ConnectionStatus | undefined
  demo: boolean
}

export function connectionSegments(
  connection: ConnectionStatus | undefined,
  icons: ReturnType<typeof useTheme>["icons"],
): Segments {
  if (!connection) return [{ text: `${icons.disconnected} No context`, fg: "muted" }]
  switch (connection.state) {
    case "connecting":
      return [{ text: `${icons.connecting} Connecting…`, fg: "info" }]
    case "connected": {
      const suffix = connection.watch === "fallback" ? " (polling fallback)" : ""
      return connection.stale
        ? [{ text: `${icons.connected} Connected (stale)${suffix}`, fg: "warning" }]
        : [{ text: `${icons.connected} Connected${suffix}`, fg: "success" }]
    }
    case "reconnecting":
      return [{ text: `${icons.disconnected} Reconnecting`, fg: "warning" }]
    case "error":
      return [{ text: `${icons.disconnected} Disconnected`, fg: "error" }]
  }
}

export function Header({ width, compact, context, argoVersion, connection, demo }: HeaderProps) {
  const { icons } = useTheme()
  const segments: Segments = [
    { text: " ArgoLume ", fg: "background", bg: "primary", bold: true },
    { text: " " },
  ]

  if (context) {
    segments.push({ text: context.name, fg: context.production ? "production" : "secondary", bold: true })
    if (context.production)
      segments.push({ text: " " }, { text: " PRODUCTION ", fg: "background", bg: "production", bold: true })
    if (context.readOnly)
      segments.push(
        { text: " " },
        {
          text: " READ-ONLY ",
          fg: "background",
          bg: "warning",
          bold: true,
        },
      )
    if (context.insecure)
      segments.push({ text: " " }, { text: " TLS-INSECURE ", fg: "background", bg: "error" })
    if (demo) segments.push({ text: " " }, { text: " DEMO ", fg: "background", bg: "info" })
    if (!compact) segments.push({ text: `  ${context.server}`, fg: "muted" })
  }
  segments.push({ text: "  " }, ...connectionSegments(connection, icons))
  if (!compact) {
    segments.push({ text: `  Argo CD ${argoVersion ?? "-"}`, fg: "muted" })
    segments.push({ text: `  updated ${formatClock(connection?.lastUpdatedAt)}`, fg: "muted" })
  }
  return <Line segments={segments} width={width} bg="surface" />
}
