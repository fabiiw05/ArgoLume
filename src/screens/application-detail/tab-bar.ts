import type { Segments } from "../../components/text/line.tsx"
import { displayWidth, truncate } from "../../utils/text.ts"
import { DETAIL_TABS, type DetailTabId } from "./tabs.ts"

export interface DetailTabBarOptions {
  /** Display width available for the whole bar. */
  width: number
  /** Operation-running glyph, shown before "syncing…" / "sync". */
  runningIcon: string
  /** A sync operation for this application is being polled to completion. */
  tracking?: boolean
  /** The active tab's query is refetching in the background. */
  fetching?: boolean
  /** Changed-resource count for the Diff tab's suffix, when known. */
  diffChangedCount?: number
  /** Streaming state for the Logs tab's suffix, when known. */
  logsState?: "following" | "stopped" | "error"
}

interface Cell {
  id: DetailTabId | "ellipsis"
  text: string
  width: number
  active: boolean
}

const ELLIPSIS = "…"

function tabSuffix(id: DetailTabId, options: DetailTabBarOptions): string {
  if (id === "diff" && options.diffChangedCount) return ` (${options.diffChangedCount})`
  if (id === "logs" && options.logsState) {
    if (options.logsState === "error") return " (error)"
    return options.logsState === "following" ? " (following)" : " (stopped)"
  }
  return ""
}

function buildCells(activeTab: DetailTabId, options: DetailTabBarOptions, withSuffixes: boolean): Cell[] {
  return DETAIL_TABS.map((tab, i) => {
    const suffix = withSuffixes ? tabSuffix(tab.id, options) : ""
    const text = ` ${i + 1} ${tab.label}${suffix} `
    return { id: tab.id, text, width: displayWidth(text), active: tab.id === activeTab }
  })
}

/** Keeps the active tab's full label; every other tab becomes a bare number. */
function numberOnlyCells(cells: Cell[]): Cell[] {
  return cells.map((cell, i) => {
    if (cell.active) return cell
    const text = ` ${i + 1} `
    return { ...cell, text, width: displayWidth(text) }
  })
}

function statusVariants(options: DetailTabBarOptions): { full: string; compact: string } {
  const fullParts: string[] = []
  const compactParts: string[] = []
  if (options.tracking) {
    fullParts.push(`${options.runningIcon} syncing…`)
    compactParts.push(`${options.runningIcon} sync`)
  }
  if (options.fetching) {
    fullParts.push("refreshing…")
    compactParts.push("refresh")
  }
  return { full: fullParts.join("  "), compact: compactParts.join(" ") }
}

function cellsWidth(cells: readonly Cell[]): number {
  return cells.reduce((sum, c) => sum + c.width, 0)
}

function fitsWithStatus(cells: readonly Cell[], status: string, width: number): boolean {
  const statusWidth = status ? displayWidth(status) + 2 : 0
  return cellsWidth(cells) + statusWidth <= width
}

/**
 * Shrinks a number-only cell list down to a contiguous window around the
 * active tab, adding `…` markers for whichever side is cut. Falls back to
 * clipping the active tab's own text when even that alone overflows.
 */
function windowAroundActive(cells: readonly Cell[], width: number): Cell[] {
  const activeIndex = cells.findIndex((c) => c.active)
  const active = cells[activeIndex]
  if (activeIndex === -1 || !active) return [...cells]

  let lo = activeIndex
  let hi = activeIndex
  let used = active.width

  while (true) {
    const rightCell = cells[hi + 1]
    const canRight = hi + 1 < cells.length && rightCell !== undefined && used + rightCell.width <= width
    const leftCell = cells[lo - 1]
    const canLeft = lo - 1 >= 0 && leftCell !== undefined && used + leftCell.width <= width
    if (!canRight && !canLeft) break
    if (canRight && rightCell) {
      hi++
      used += rightCell.width
    }
    const recheckLeft = cells[lo - 1]
    if (canLeft && lo - 1 >= 0 && recheckLeft !== undefined && used + recheckLeft.width <= width) {
      lo--
      used += recheckLeft.width
    }
  }

  let needLeft = lo > 0
  let needRight = hi < cells.length - 1
  while (needLeft || needRight) {
    const ellipsisCost = (needLeft ? displayWidth(ELLIPSIS) : 0) + (needRight ? displayWidth(ELLIPSIS) : 0)
    if (used + ellipsisCost <= width) break
    if (lo === hi) {
      needLeft = false
      needRight = false
      break
    }
    if (hi > activeIndex) {
      const cell = cells[hi]
      if (cell) used -= cell.width
      hi--
    } else if (lo < activeIndex) {
      const cell = cells[lo]
      if (cell) used -= cell.width
      lo++
    } else break
    needLeft = lo > 0
    needRight = hi < cells.length - 1
  }

  const out: Cell[] = []
  if (needLeft) out.push({ id: "ellipsis", text: ELLIPSIS, width: displayWidth(ELLIPSIS), active: false })
  for (let i = lo; i <= hi; i++) {
    const cell = cells[i]
    if (cell) out.push(cell)
  }
  if (needRight) out.push({ id: "ellipsis", text: ELLIPSIS, width: displayWidth(ELLIPSIS), active: false })

  if (cellsWidth(out) > width) {
    return [{ ...active, text: truncate(active.text.trim(), width), width: Math.max(0, width) }]
  }
  return out
}

function render(cells: readonly Cell[], status: string): Segments {
  const segments: Segments = cells.map((cell) => ({
    text: cell.text,
    fg: cell.active ? "background" : "muted",
    bg: cell.active ? "primary" : undefined,
    bold: cell.active,
  }))
  if (status) segments.push({ text: "  " }, { text: status, fg: "info" })
  return segments
}

/**
 * Builds the detail screen's tab bar, degrading in steps so the active tab
 * stays visible with its highlight at every width:
 * 1. full labels with per-tab suffixes and status
 * 2. drop the suffixes
 * 3. shrink the status to an icon + short word
 * 4. drop the status entirely
 * 5. keep the active tab's full label, reduce every other tab to its number
 * 6. window a few tabs around the active one, with `…` on the cut side(s)
 */
export function detailTabBarSegments(activeTab: DetailTabId, options: DetailTabBarOptions): Segments {
  const width = Math.max(0, options.width)
  const status = statusVariants(options)

  const withSuffixes = buildCells(activeTab, options, true)
  if (fitsWithStatus(withSuffixes, status.full, width)) return render(withSuffixes, status.full)

  const plain = buildCells(activeTab, options, false)
  if (fitsWithStatus(plain, status.full, width)) return render(plain, status.full)
  if (fitsWithStatus(plain, status.compact, width)) return render(plain, status.compact)
  if (fitsWithStatus(plain, "", width)) return render(plain, "")

  const numbered = numberOnlyCells(plain)
  if (cellsWidth(numbered) <= width) return render(numbered, "")

  return render(windowAroundActive(numbered, width), "")
}
