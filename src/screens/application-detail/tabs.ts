/** Ordered detail tabs, shared by the tab bar and the keybinding wiring. */

export type DetailTabId = "overview" | "resources" | "diff" | "manifest" | "logs" | "events" | "history"

export interface DetailTab {
  id: DetailTabId
  label: string
}

export const DETAIL_TABS: readonly DetailTab[] = [
  { id: "overview", label: "Overview" },
  { id: "resources", label: "Resources" },
  { id: "diff", label: "Diff" },
  { id: "manifest", label: "Manifest" },
  { id: "logs", label: "Logs" },
  { id: "events", label: "Events" },
  { id: "history", label: "History" },
]

const TAB_IDS: readonly DetailTabId[] = DETAIL_TABS.map((t) => t.id)

export function nextTab(id: DetailTabId): DetailTabId {
  const i = TAB_IDS.indexOf(id)
  return TAB_IDS[(i + 1) % TAB_IDS.length] as DetailTabId
}

export function prevTab(id: DetailTabId): DetailTabId {
  const i = TAB_IDS.indexOf(id)
  return TAB_IDS[(i - 1 + TAB_IDS.length) % TAB_IDS.length] as DetailTabId
}
