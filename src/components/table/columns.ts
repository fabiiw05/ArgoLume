export interface ColumnDef<K extends string = string> {
  id: K
  title: string
  /** Fixed width, or minimum width when `flex` is set. */
  width: number
  /** Lower = more important. Columns with higher priority values are dropped first. */
  priority: number
  flex?: boolean
  maxWidth?: number
  align?: "left" | "right"
}

export type ResolvedColumn<C extends ColumnDef = ColumnDef> = C & { resolvedWidth: number }

/**
 * Picks the columns that fit into `available` cells (one space gap between
 * columns) and distributes remaining space to flex columns.
 */
export function resolveColumns<C extends ColumnDef>(
  columns: readonly C[],
  available: number,
): ResolvedColumn<C>[] {
  const totalWidth = (cols: readonly ColumnDef[]) =>
    cols.reduce((sum, c) => sum + c.width, 0) + Math.max(0, cols.length - 1)

  let visible = [...columns]
  while (visible.length > 1 && totalWidth(visible) > available) {
    const worst = Math.max(...visible.map((c) => c.priority))
    if (worst === 0) break
    // Drop the right-most column of the least important priority.
    const idx = visible.map((c) => c.priority).lastIndexOf(worst)
    visible = visible.filter((_, i) => i !== idx)
  }

  let remaining = Math.max(0, available - totalWidth(visible))
  const resolved: ResolvedColumn<C>[] = visible.map((c) => ({ ...c, resolvedWidth: c.width }))
  for (const col of resolved) {
    if (!col.flex || remaining <= 0) continue
    const extra = Math.min(remaining, (col.maxWidth ?? Number.POSITIVE_INFINITY) - col.width)
    col.resolvedWidth += Math.max(0, extra)
    remaining -= Math.max(0, extra)
  }
  // Squeeze the first flex column if even the minimum does not fit.
  const overflow = totalWidth(resolved.map((c) => ({ ...c, width: c.resolvedWidth }))) - available
  if (overflow > 0) {
    const flexCol = resolved.find((c) => c.flex) ?? resolved[0]
    if (flexCol) flexCol.resolvedWidth = Math.max(4, flexCol.resolvedWidth - overflow)
  }
  return resolved
}

/** Keeps the cursor visible inside a window of `rows` rows. */
export function scrollWindow(cursor: number, offset: number, rows: number, total: number): number {
  if (total <= rows) return 0
  let next = offset
  if (cursor < next) next = cursor
  if (cursor >= next + rows) next = cursor - rows + 1
  return Math.max(0, Math.min(next, total - rows))
}
