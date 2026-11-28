import { useMemo, useState } from "react"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { clipSegments, Line, type Segments, segmentsWidth } from "../../components/text/line.tsx"
import type { Application } from "../../domain/application.ts"
import { useActions, useAppStore, useServices, useTheme } from "../../hooks/services.tsx"
import { type AvailableAction, useAvailableActions, useKeyScope } from "../../hooks/use-keymap.tsx"
import type { ActionCategory } from "../../keybindings/actions.ts"
import type { KeyScope } from "../../keybindings/defaults.ts"
import type { ThemeToken } from "../../themes/types.ts"
import { displayWidth, fit, truncate } from "../../utils/text.ts"
import { rankByQuery } from "./fuzzy-match.ts"

export interface CommandPaletteProps {
  screenWidth: number
  screenHeight: number
  /** The current context's applications; unused once action execution moved to `AvailableAction.run`, kept for prop-shape compatibility with `app.tsx`. */
  apps: Application[] | undefined
}

const CATEGORY_LABEL: Record<ActionCategory, string> = {
  general: "General",
  navigation: "Navigate",
  filter: "Filter",
  sort: "Sort",
  view: "View",
  operations: "Operations",
  tabs: "Tabs",
  selection: "Selection",
  dialog: "Dialog",
}

/** Default (no query) order: the actions most likely to be used from a palette come first. */
const CATEGORY_ORDER: ActionCategory[] = [
  "general",
  "operations",
  "filter",
  "sort",
  "selection",
  "view",
  "navigation",
  "tabs",
  "dialog",
]

const KEYS_COL_WIDTH = 18
/** " · Category" — a dim suffix after the label, shown only when it fits beside the full label. */
const CATEGORY_PREFIX = " · "

/** Splits `label` into Segments, highlighting the fuzzy-matched character runs. */
function highlightLabel(prefix: string, label: string, indices: number[], baseFg: ThemeToken): Segments {
  const segments: Segments = prefix ? [{ text: prefix, fg: baseFg }] : []
  if (indices.length === 0) {
    segments.push({ text: label, fg: baseFg })
    return segments
  }
  const matched = new Set(indices)
  let current = ""
  let currentMatched = false
  for (let i = 0; i < label.length; i++) {
    const isMatch = matched.has(i)
    if (current.length > 0 && isMatch !== currentMatched) {
      segments.push({ text: current, fg: currentMatched ? "primary" : baseFg, bold: currentMatched })
      current = ""
    }
    current += label[i]
    currentMatched = isMatch
  }
  if (current.length > 0)
    segments.push({ text: current, fg: currentMatched ? "primary" : baseFg, bold: currentMatched })
  return segments
}

/** Right column: the keybinding, or (keeping the most informative tail) why it's disabled. */
function rightColumnText(action: AvailableAction, width: number): string {
  if (action.available) {
    const keys = action.keys.length > 0 ? action.keys.join(" ") : "—"
    return fit(truncate(keys, width), width, "right")
  }
  const reason = action.disabledReason ?? "unavailable"
  return reason.length <= width ? reason.padStart(width) : `…${reason.slice(reason.length - width + 1)}`
}

/**
 * One row: label (with its category as a dim " · Category" suffix) on the
 * left, the keybinding (or disabled reason) right-aligned. There is no
 * separate category column — a fixed-width one either truncates short
 * category names at comfortable widths or wastes space when they fit, and
 * the label/key are what the user needs most. The suffix is only added when
 * it fits beside the *full* label; otherwise it is dropped first, before the
 * label itself is truncated. Exported for tests.
 */
export function buildRow(action: AvailableAction, labelIndices: number[], width: number): ListItem {
  const rightText = rightColumnText(action, KEYS_COL_WIDTH)
  const baseFg: ThemeToken = action.available ? "foreground" : "muted"
  const budget = Math.max(4, width - 1 - KEYS_COL_WIDTH)

  const prefix = action.available ? "" : "✕ "
  const labelSegments = highlightLabel(prefix, action.label, labelIndices, baseFg)
  const categorySuffix = `${CATEGORY_PREFIX}${CATEGORY_LABEL[action.category]}`
  const fullLabelWidth = displayWidth(prefix) + displayWidth(action.label)
  const showCategory = fullLabelWidth + displayWidth(categorySuffix) <= budget
  const segments = showCategory
    ? [...labelSegments, { text: categorySuffix, fg: "muted" as const }]
    : labelSegments

  const clipped = clipSegments(segments, budget)
  const pad = Math.max(0, budget - segmentsWidth(clipped))

  return {
    id: `${action.scope}.${action.action}`,
    label: [
      ...clipped,
      { text: " ".repeat(pad) },
      { text: " " },
      { text: rightText, fg: action.available ? "muted" : "warning" },
    ],
  }
}

/**
 * Fuzzy, contextual command palette (FAB-25). Lists every action with a live
 * handler in the underlying screen's scopes (via `useAvailableActions`), not
 * the `palette` scope the overlay itself is keyed to — that would only show
 * "move/run/close". The `palette` scope binds no letters, digits, space or
 * backspace, so a focused native `<input>` handles the query text directly;
 * `useKeyScope("palette", …)` only ever sees the four keys it owns.
 */
export function CommandPalette({ screenWidth, screenHeight }: CommandPaletteProps) {
  const actions = useActions()
  const services = useServices()
  const { colors } = useTheme()
  const screen = useAppStore((s) => s.screen)

  const [query, setQuery] = useState("")
  const [cursor, setCursor] = useState(0)

  const scopes: KeyScope[] = screen.name === "application-detail" ? ["detail", "global"] : ["list", "global"]
  const available = useAvailableActions(scopes)

  const results = useMemo(() => {
    if (query.length === 0) {
      return [...available]
        .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category))
        .map((item) => ({ item, labelIndices: [] as number[] }))
    }
    return rankByQuery(
      query,
      available,
      (a) => a.label,
      (a) => a.description,
    ).map((r) => ({
      item: r.item,
      labelIndices: r.labelIndices,
    }))
  }, [available, query])

  const safeCursor = results.length === 0 ? 0 : Math.min(cursor, results.length - 1)

  const close = () => actions.setOverlay(null)

  const run = () => {
    const selected = results[safeCursor]?.item
    if (!selected?.available) return
    selected.run()
    // The action may have opened its own overlay (e.g. "Change Theme"); only close ours if it didn't.
    const overlay = services.store.getState().overlay
    const stillOnPalette = typeof overlay === "object" && overlay !== null && overlay.kind === "palette"
    if (stillOnPalette) close()
  }

  useKeyScope("palette", {
    moveDown: () => setCursor((c) => Math.min(Math.max(0, results.length - 1), c + 1)),
    moveUp: () => setCursor((c) => Math.max(0, c - 1)),
    run,
    cancel: close,
  })

  const width = Math.min(84, screenWidth - 4)
  const contentWidth = width - 2
  const rows = Math.max(3, Math.min(results.length || 1, screenHeight - 8))
  // DialogList prepends a 2-char cursor marker to each row at the same width, so rows get 2 fewer columns.
  const items: ListItem[] = results.map((r) => buildRow(r.item, r.labelIndices, contentWidth - 2))

  return (
    <Dialog
      title="Command Palette"
      hint="Enter:Run  Esc:Close"
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={rows + 4}
    >
      <box flexDirection="row" height={1} width={contentWidth}>
        <text fg={colors.primary} height={1}>
          {"> "}
        </text>
        <input
          focused
          value={query}
          onInput={(text) => {
            setQuery(text)
            setCursor(0)
          }}
          placeholder="Type to filter actions…"
          width={Math.max(4, contentWidth - 2)}
          backgroundColor={colors.surface}
          focusedBackgroundColor={colors.surface}
          textColor={colors.foreground}
          focusedTextColor={colors.foreground}
          placeholderColor={colors.muted}
          cursorColor={colors.primary}
        />
      </box>
      {results.length === 0 ? (
        <Line segments={[{ text: "No matching actions", fg: "muted" }]} width={contentWidth} />
      ) : (
        <DialogList items={items} cursor={safeCursor} width={contentWidth} rows={rows} />
      )}
    </Dialog>
  )
}
