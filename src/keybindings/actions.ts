import { type ActionOf, DEFAULT_KEYBINDINGS, type KeyScope } from "./defaults.ts"

/** Grouping used to section the command palette and other action listings. */
export type ActionCategory =
  | "general"
  | "navigation"
  | "filter"
  | "sort"
  | "view"
  | "operations"
  | "tabs"
  | "selection"
  | "dialog"

interface ActionMetaEntry {
  /** Short, title-case name for listings (command palette, etc.). */
  label: string
  category: ActionCategory
}

/**
 * Human-facing metadata for every `scope.action` id in `DEFAULT_KEYBINDINGS`.
 * This is a `Record` over the exact action ids of each scope, so adding a
 * binding to `defaults.ts` without adding metadata here (or vice versa) is a
 * type error — `DEFAULT_KEYBINDINGS` stays the single source of truth for
 * which ids exist; this only adds metadata beside them.
 */
const ACTION_META: { [S in KeyScope]: Record<ActionOf<S>, ActionMetaEntry> } = {
  global: {
    quit: { label: "Quit", category: "general" },
    help: { label: "Show Help", category: "general" },
    contexts: { label: "Switch Context", category: "general" },
    themes: { label: "Change Theme", category: "view" },
    reload: { label: "Reload Data", category: "general" },
    palette: { label: "Command Palette", category: "general" },
    views: { label: "Switch View", category: "navigation" },
  },
  list: {
    moveDown: { label: "Move Down", category: "navigation" },
    moveUp: { label: "Move Up", category: "navigation" },
    top: { label: "Go to Top", category: "navigation" },
    bottom: { label: "Go to Bottom", category: "navigation" },
    pageDown: { label: "Page Down", category: "navigation" },
    pageUp: { label: "Page Up", category: "navigation" },
    open: { label: "Open Details", category: "navigation" },
    filter: { label: "Filter Applications", category: "filter" },
    clearFilter: { label: "Clear Filter", category: "filter" },
    cyclePreset: { label: "Cycle Quick Filter", category: "filter" },
    sortNext: { label: "Sort by Next Column", category: "sort" },
    sortPrev: { label: "Sort by Previous Column", category: "sort" },
    sortReverse: { label: "Reverse Sort Order", category: "sort" },
    togglePreview: { label: "Toggle Preview Panel", category: "view" },
    openBrowser: { label: "Open in Argo CD Web UI", category: "general" },
    quit: { label: "Quit", category: "general" },
    sync: { label: "Sync Application", category: "operations" },
    syncOptions: { label: "Sync with Options", category: "operations" },
    refresh: { label: "Refresh Application", category: "operations" },
    hardRefresh: { label: "Hard Refresh", category: "operations" },
    toggleSelect: { label: "Toggle Selection", category: "selection" },
    selectAll: { label: "Select All", category: "selection" },
    clearSelection: { label: "Clear Selection", category: "selection" },
    toggleAutoSync: { label: "Toggle Auto-Sync", category: "operations" },
  },
  detail: {
    scrollDown: { label: "Scroll Down", category: "navigation" },
    scrollUp: { label: "Scroll Up", category: "navigation" },
    top: { label: "Go to Top", category: "navigation" },
    bottom: { label: "Go to Bottom", category: "navigation" },
    pageDown: { label: "Page Down", category: "navigation" },
    pageUp: { label: "Page Up", category: "navigation" },
    openBrowser: { label: "Open in Argo CD Web UI", category: "general" },
    back: { label: "Back to List", category: "navigation" },
    sync: { label: "Sync Application", category: "operations" },
    syncOptions: { label: "Sync with Options", category: "operations" },
    refresh: { label: "Refresh Application", category: "operations" },
    hardRefresh: { label: "Hard Refresh", category: "operations" },
    nextTab: { label: "Next Tab", category: "tabs" },
    prevTab: { label: "Previous Tab", category: "tabs" },
    tabOverview: { label: "Overview Tab", category: "tabs" },
    tabResources: { label: "Resources Tab", category: "tabs" },
    tabDiff: { label: "Diff Tab", category: "tabs" },
    tabManifest: { label: "Manifest Tab", category: "tabs" },
    tabLogs: { label: "Logs Tab", category: "tabs" },
    tabEvents: { label: "Events Tab", category: "tabs" },
    tabHistory: { label: "History Tab", category: "tabs" },
    toggleExpand: { label: "Expand/Collapse Resource", category: "navigation" },
    toggleFollow: { label: "Toggle Log Follow Mode", category: "view" },
    toggleMask: { label: "Toggle Secret Masking", category: "view" },
    toggleSelect: { label: "Toggle Resource Selection", category: "selection" },
    clearSelection: { label: "Clear Resource Selection", category: "selection" },
    rollback: { label: "Rollback", category: "operations" },
    toggleAutoSync: { label: "Toggle Auto-Sync", category: "operations" },
  },
  entities: {
    moveDown: { label: "Move Down", category: "navigation" },
    moveUp: { label: "Move Up", category: "navigation" },
    top: { label: "Go to Top", category: "navigation" },
    bottom: { label: "Go to Bottom", category: "navigation" },
    pageDown: { label: "Page Down", category: "navigation" },
    pageUp: { label: "Page Up", category: "navigation" },
    back: { label: "Back to List", category: "navigation" },
  },
  dialog: {
    moveDown: { label: "Move Down", category: "dialog" },
    moveUp: { label: "Move Up", category: "dialog" },
    confirm: { label: "Select", category: "dialog" },
    cancel: { label: "Close", category: "dialog" },
  },
  palette: {
    moveDown: { label: "Move Down", category: "dialog" },
    moveUp: { label: "Move Up", category: "dialog" },
    run: { label: "Run Selected Action", category: "dialog" },
    cancel: { label: "Close", category: "dialog" },
  },
  input: {
    submit: { label: "Apply", category: "dialog" },
    cancel: { label: "Cancel", category: "dialog" },
  },
}

export interface ActionInfo {
  scope: KeyScope
  action: string
  label: string
  description: string
  category: ActionCategory
}

/** Static metadata for one `scope.action` id, combining the registry's label/category with the description from `defaults.ts`. */
export function actionInfo(scope: KeyScope, action: string): ActionInfo {
  const meta = (ACTION_META[scope] as Record<string, ActionMetaEntry>)[action]
  const def = (DEFAULT_KEYBINDINGS[scope] as Record<string, { description: string }>)[action]
  if (!meta || !def) throw new Error(`Unknown action "${scope}.${action}"`)
  return { scope, action, label: meta.label, description: def.description, category: meta.category }
}

/** Static metadata for every action defined in one scope. */
export function listActionInfo(scope: KeyScope): ActionInfo[] {
  return Object.keys(DEFAULT_KEYBINDINGS[scope]).map((action) => actionInfo(scope, action))
}
