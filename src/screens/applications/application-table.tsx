import { memo, useMemo } from "react"
import { type ResolvedColumn, resolveColumns } from "../../components/table/columns.ts"
import { Line, type Segment, type Segments } from "../../components/text/line.tsx"
import type { Application } from "../../domain/application.ts"
import type { SortState } from "../../domain/filter.ts"
import { useTheme } from "../../hooks/services.tsx"
import type { IconSet } from "../../themes/icons.ts"
import { fit } from "../../utils/text.ts"
import type { AppColumn } from "./columns.ts"

interface TableProps {
  apps: readonly Application[]
  columns: AppColumn[]
  width: number
  rows: number
  offset: number
  cursor: number
  sort: SortState
  now: number
  /** Multi-selected application keys (bulk operations), independent of the cursor. */
  selection: ReadonlySet<string>
}

/** Cursor marker (2 cells) plus the multi-select marker (2 cells). */
const CURSOR_WIDTH = 4

function rowSegments(
  app: Application,
  columns: ResolvedColumn<AppColumn>[],
  defs: Map<string, AppColumn>,
  icons: IconSet,
  now: number,
  isCursor: boolean,
  isChecked: boolean,
  checkMark: string,
): Segments {
  const segs: Segments = [
    { text: isChecked ? `${checkMark} ` : "  ", fg: "warning", bold: true },
    { text: isCursor ? `${icons.cursor} ` : "  ", fg: "primary", bold: true },
  ]
  columns.forEach((col, i) => {
    const def = defs.get(col.id) as AppColumn
    const cell: Segment = def.cell(app, icons, now)
    segs.push({ ...cell, text: fit(cell.text, col.resolvedWidth, col.align) })
    if (i < columns.length - 1) segs.push({ text: " " })
  })
  return segs
}

const Row = memo(function Row(props: {
  app: Application
  columns: ResolvedColumn<AppColumn>[]
  defs: Map<string, AppColumn>
  width: number
  isCursor: boolean
  isChecked: boolean
  now: number
}) {
  const { icons, ascii } = useTheme()
  const checkMark = ascii ? "x" : "✓"
  return (
    <Line
      segments={rowSegments(
        props.app,
        props.columns,
        props.defs,
        icons,
        props.now,
        props.isCursor,
        props.isChecked,
        checkMark,
      )}
      width={props.width}
      bg={props.isCursor ? "selected" : undefined}
      fg={props.isCursor ? "selectedForeground" : "foreground"}
    />
  )
})

/**
 * Windowed table: only the visible slice is rendered, so thousands of
 * applications cost the same as a screenful.
 */
export function ApplicationTable({
  apps,
  columns,
  width,
  rows,
  offset,
  cursor,
  sort,
  now,
  selection,
}: TableProps) {
  const { icons } = useTheme()
  const resolved = useMemo(() => resolveColumns(columns, width - CURSOR_WIDTH), [columns, width])
  const defs = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns])
  const arrow = sort.descending ? (icons.cursor === ">" ? "v" : "↓") : icons.cursor === ">" ? "^" : "↑"

  const header: Segments = [{ text: "    " }]
  resolved.forEach((col, i) => {
    const sorted = col.sortKey === sort.key
    const title = sorted ? `${col.title}${arrow}` : col.title
    header.push({
      text: fit(title, col.resolvedWidth, col.align),
      fg: sorted ? "primary" : "muted",
      bold: true,
    })
    if (i < resolved.length - 1) header.push({ text: " " })
  })

  const visible = apps.slice(offset, offset + rows)
  return (
    <box flexDirection="column" width={width} height={rows + 1}>
      <Line segments={header} width={width} />
      {visible.map((app, i) => (
        <Row
          key={app.key}
          app={app}
          columns={resolved}
          defs={defs}
          width={width}
          isCursor={offset + i === cursor}
          isChecked={selection.has(app.key)}
          now={now}
        />
      ))}
    </box>
  )
}
