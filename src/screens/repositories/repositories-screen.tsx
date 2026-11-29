import { useRef, useState } from "react"
import type { Layout } from "../../components/layout/compute-layout.ts"
import { Panel } from "../../components/layout/panel.tsx"
import { errorLines, MessageBlock } from "../../components/status/message-block.tsx"
import { connectionStatusSegment } from "../../components/status/status.ts"
import { scrollWindow } from "../../components/table/columns.ts"
import { GenericTable } from "../../components/table/generic-table.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Repository } from "../../domain/entities.ts"
import { useActions } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { repositoryColumns } from "./columns.ts"

interface Props {
  layout: Layout
  width: number
  items: Repository[] | undefined
  error: unknown
}

/** Exported for tests. Never includes any credential value, even masked — only "configured"/"not configured". */
export function repositoryDetailLines(repo: Repository): Segments[] {
  const lines: Segments[] = [
    [{ text: repo.repo, bold: true }],
    [{ text: "type: ", fg: "muted" }, { text: repo.type }],
    [{ text: "status: ", fg: "muted" }, connectionStatusSegment(repo.connectionStatus)],
  ]
  if (repo.connectionMessage) lines.push([{ text: `  ${repo.connectionMessage}`, fg: "muted" }])
  lines.push([
    { text: "credentials: ", fg: "muted" },
    repo.hasCredentials ? { text: "configured", fg: "info" } : { text: "not configured", fg: "muted" },
  ])
  return lines
}

export function RepositoriesScreen({ layout, width, items, error }: Props) {
  const actions = useActions()
  const list = items ?? []
  const [cursor, setCursor] = useState(0)
  const safeCursor = list.length === 0 ? 0 : Math.min(cursor, list.length - 1)
  const selected = list[safeCursor]

  const rows = Math.max(1, layout.tableRows + 1)
  const offsetRef = useRef(0)
  offsetRef.current = scrollWindow(safeCursor, offsetRef.current, rows, list.length)

  const moveTo = (index: number) => setCursor(Math.max(0, Math.min(list.length - 1, index)))

  useKeyScope("entities", {
    moveDown: () => moveTo(safeCursor + 1),
    moveUp: () => moveTo(safeCursor - 1),
    top: () => moveTo(0),
    bottom: () => moveTo(list.length - 1),
    pageDown: () => moveTo(safeCursor + rows),
    pageUp: () => moveTo(safeCursor - rows),
    back: () => actions.back(),
  })

  const listWidth = layout.listWidth
  const innerWidth = listWidth - 2
  const panelHeight = layout.bodyHeight - layout.bottomPreviewHeight
  const columns = repositoryColumns()

  const body = (() => {
    if (!items && error) return <MessageBlock lines={errorLines(error)} width={innerWidth} />
    if (!items)
      return <MessageBlock lines={[[{ text: "  Loading Repositories…", fg: "muted" }]]} width={innerWidth} />
    if (list.length === 0)
      return (
        <MessageBlock
          lines={[[{ text: "  No Repositories in this context.", fg: "muted" }]]}
          width={innerWidth}
        />
      )
    return (
      <GenericTable
        items={list}
        columns={columns}
        width={innerWidth}
        rows={rows}
        offset={offsetRef.current}
        cursor={safeCursor}
        rowKey={(r) => r.repo}
      />
    )
  })()

  return (
    <box flexDirection="column" width={width} height={layout.bodyHeight}>
      <box flexDirection="row" width={width} height={panelHeight}>
        <Panel title={`Repositories (${list.length})`} width={listWidth} height={panelHeight} focused>
          {body}
        </Panel>
        {layout.previewMode === "side" ? (
          <Panel title="Details" width={layout.previewWidth} height={panelHeight}>
            {selected ? (
              repositoryDetailLines(selected)
                .slice(0, panelHeight - 2)
                // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
                .map((segments, i) => <Line key={i} segments={segments} width={layout.previewWidth - 2} />)
            ) : (
              <Line
                segments={[{ text: "No repository selected", fg: "muted" }]}
                width={layout.previewWidth - 2}
              />
            )}
          </Panel>
        ) : null}
      </box>
    </box>
  )
}
