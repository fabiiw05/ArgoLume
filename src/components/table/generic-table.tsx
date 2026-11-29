import { useMemo } from "react"
import { useTheme } from "../../hooks/services.tsx"
import { fit } from "../../utils/text.ts"
import { Line, type Segment, type Segments } from "../text/line.tsx"
import { type ColumnDef, type ResolvedColumn, resolveColumns } from "./columns.ts"

export interface GenericColumn<T> extends ColumnDef {
  cell(row: T): Segment
}

interface GenericTableProps<T> {
  items: readonly T[]
  columns: GenericColumn<T>[]
  width: number
  rows: number
  offset: number
  cursor: number
  rowKey(row: T): string
}

/** Cursor marker (2 cells); unlike `ApplicationTable` there is no multi-select column here. */
const CURSOR_WIDTH = 2

function rowSegments<T>(
  item: T,
  columns: ResolvedColumn<GenericColumn<T>>[],
  cursorIcon: string,
  isCursor: boolean,
): Segments {
  const segs: Segments = [{ text: isCursor ? `${cursorIcon} ` : "  ", fg: "primary", bold: true }]
  columns.forEach((col, i) => {
    const cell = col.cell(item)
    segs.push({ ...cell, text: fit(cell.text, col.resolvedWidth, col.align) })
    if (i < columns.length - 1) segs.push({ text: " " })
  })
  return segs
}

/**
 * Generic windowed table for the entity list screens (ApplicationSets,
 * Projects, Clusters, Repositories). These lists are small (tens of items,
 * not thousands), so unlike `ApplicationTable` rows are not individually
 * memoized.
 */
export function GenericTable<T>({
  items,
  columns,
  width,
  rows,
  offset,
  cursor,
  rowKey,
}: GenericTableProps<T>) {
  const { icons } = useTheme()
  const resolved = useMemo(() => resolveColumns(columns, width - CURSOR_WIDTH), [columns, width])

  const header: Segments = [{ text: "  " }]
  resolved.forEach((col, i) => {
    header.push({ text: fit(col.title, col.resolvedWidth, col.align), fg: "muted", bold: true })
    if (i < resolved.length - 1) header.push({ text: " " })
  })

  const visible = items.slice(offset, offset + rows)
  return (
    <box flexDirection="column" width={width} height={rows + 1}>
      <Line segments={header} width={width} />
      {visible.map((item, i) => {
        const isCursor = offset + i === cursor
        return (
          <Line
            key={rowKey(item)}
            segments={rowSegments(item, resolved, icons.cursor, isCursor)}
            width={width}
            bg={isCursor ? "selected" : undefined}
            fg={isCursor ? "selectedForeground" : "foreground"}
          />
        )
      })}
    </box>
  )
}
