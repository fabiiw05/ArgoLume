import { useRef, useState } from "react"
import type { Layout } from "../../components/layout/compute-layout.ts"
import { Panel } from "../../components/layout/panel.tsx"
import { errorLines, MessageBlock } from "../../components/status/message-block.tsx"
import { scrollWindow } from "../../components/table/columns.ts"
import { GenericTable } from "../../components/table/generic-table.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { ApplicationSet } from "../../domain/entities.ts"
import { useActions } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { HEALTH_COLOR, SYNC_COLOR } from "../../themes/icons.ts"
import { applicationSetColumns } from "./columns.ts"

interface Props {
  layout: Layout
  width: number
  items: ApplicationSet[] | undefined
  error: unknown
}

/** Exported for tests. */
export function applicationSetDetailLines(set: ApplicationSet): Segments[] {
  const lines: Segments[] = [
    [{ text: set.name, bold: true }],
    [{ text: "namespace: ", fg: "muted" }, { text: set.namespace || "-" }],
    [{ text: "generators: ", fg: "muted" }, { text: set.generatorKinds.join(", ") || "-" }],
    [{ text: "" }],
    [{ text: `Owned applications (${set.applications.length})`, fg: "primary", bold: true }],
  ]
  if (set.applications.length === 0) {
    lines.push([{ text: "  none", fg: "muted" }])
  } else {
    for (const app of set.applications) {
      lines.push([
        { text: `  ${app.name}`, bold: true },
        { text: "  " },
        app.health
          ? { text: app.health.status, fg: HEALTH_COLOR[app.health.status] }
          : { text: "-", fg: "muted" },
        { text: "  " },
        { text: app.syncStatus, fg: SYNC_COLOR[app.syncStatus] },
      ])
    }
  }
  lines.push([{ text: "" }], [{ text: "Conditions", fg: "primary", bold: true }])
  if (set.conditions.length === 0) {
    lines.push([{ text: "  none", fg: "muted" }])
  } else {
    for (const c of set.conditions) {
      lines.push([
        { text: `  ${c.type}: `, fg: "muted" },
        { text: c.status, fg: c.status === "True" ? "success" : "warning" },
        { text: c.message ? ` — ${c.message}` : "" },
      ])
    }
  }
  return lines
}

export function ApplicationSetsScreen({ layout, width, items, error }: Props) {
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
  const columns = applicationSetColumns()

  const body = (() => {
    if (!items && error) return <MessageBlock lines={errorLines(error)} width={innerWidth} />
    if (!items)
      return (
        <MessageBlock lines={[[{ text: "  Loading ApplicationSets…", fg: "muted" }]]} width={innerWidth} />
      )
    if (list.length === 0)
      return (
        <MessageBlock
          lines={[[{ text: "  No ApplicationSets in this context.", fg: "muted" }]]}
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
        rowKey={(s) => `${s.namespace}/${s.name}`}
      />
    )
  })()

  return (
    <box flexDirection="column" width={width} height={layout.bodyHeight}>
      <box flexDirection="row" width={width} height={panelHeight}>
        <Panel title={`ApplicationSets (${list.length})`} width={listWidth} height={panelHeight} focused>
          {body}
        </Panel>
        {layout.previewMode === "side" ? (
          <Panel title="Details" width={layout.previewWidth} height={panelHeight}>
            {selected ? (
              applicationSetDetailLines(selected)
                .slice(0, panelHeight - 2)
                // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
                .map((segments, i) => <Line key={i} segments={segments} width={layout.previewWidth - 2} />)
            ) : (
              <Line
                segments={[{ text: "No ApplicationSet selected", fg: "muted" }]}
                width={layout.previewWidth - 2}
              />
            )}
          </Panel>
        ) : null}
      </box>
    </box>
  )
}
