import { useState } from "react"
import { applicationWebUrl } from "../../commands/open-browser.ts"
import type { Layout } from "../../components/layout/compute-layout.ts"
import { Panel } from "../../components/layout/panel.tsx"
import { errorLines, MessageBlock, staleLine } from "../../components/status/message-block.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Application } from "../../domain/application.ts"
import { useApplicationQuery } from "../../hooks/queries.ts"
import { useActions, useServices, useTheme } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { overviewLines } from "./overview.ts"

interface Props {
  layout: Layout
  width: number
  contextName: string
  appName: string
  appNamespace: string
  /** Row from the list, shown instantly while the detail request is in flight. */
  placeholder?: Application
  now: number
}

/**
 * Application detail. Phase 1 provides the Overview tab; Resources, Diff,
 * Logs, Events, History and Manifest tabs are added in Phase 2.
 */
export function ApplicationDetailScreen({
  layout,
  width,
  contextName,
  appName,
  appNamespace,
  placeholder,
  now,
}: Props) {
  const { icons } = useTheme()
  const services = useServices()
  const actions = useActions()
  const query = useApplicationQuery(contextName, { name: appName, namespace: appNamespace }, placeholder)
  const [offset, setOffset] = useState(0)

  const app = query.data
  const innerWidth = width - 2
  const viewport = Math.max(1, layout.bodyHeight - 3)
  const banner: Segments | undefined = app && query.error ? staleLine(query.error) : undefined
  const lines = app ? overviewLines(app, icons, { now }) : []
  const contentRows = viewport - (banner ? 1 : 0)
  const maxOffset = Math.max(0, lines.length - contentRows)
  const scroll = (to: number) => setOffset(Math.max(0, Math.min(maxOffset, to)))

  useKeyScope("detail", {
    scrollDown: () => scroll(offset + 1),
    scrollUp: () => scroll(offset - 1),
    top: () => scroll(0),
    bottom: () => scroll(maxOffset),
    pageDown: () => scroll(offset + contentRows),
    pageUp: () => scroll(offset - contentRows),
    back: () => actions.back(),
    openBrowser: () => {
      const base = services.contexts.dataSource(contextName).webUrl
      if (!base) return actions.notify("Demo mode: no Argo CD Web UI to open", "warning")
      const url = applicationWebUrl(base, { name: appName, namespace: appNamespace })
      services.openUrl(url).then(
        () => actions.notify(`Opened ${url}`, "success"),
        (e: Error) => actions.notify(`Cannot open browser: ${e.message}`, "error"),
      )
    },
  })

  const tabs: Segments = [
    { text: " Overview ", fg: "background", bg: "primary", bold: true },
    { text: "  ", fg: "muted" },
    { text: query.isFetching ? "refreshing…" : "", fg: "muted" },
  ]
  const position =
    lines.length > contentRows
      ? `${offset + 1}-${Math.min(lines.length, offset + contentRows)}/${lines.length}`
      : ""

  return (
    <Panel
      title={`${appNamespace ? `${appNamespace}/` : ""}${appName}`}
      bottomTitle={position}
      width={width}
      height={layout.bodyHeight}
      focused
    >
      <Line segments={tabs} width={innerWidth} />
      {banner ? <Line segments={banner} width={innerWidth} /> : null}
      {!app && query.error ? <MessageBlock lines={errorLines(query.error)} width={innerWidth} /> : null}
      {!app && !query.error ? (
        <MessageBlock lines={[[{ text: "  Loading application…", fg: "muted" }]]} width={innerWidth} />
      ) : null}
      {lines.slice(offset, offset + contentRows).map((segments, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
        <Line key={offset + i} segments={segments} width={innerWidth} />
      ))}
    </Panel>
  )
}
