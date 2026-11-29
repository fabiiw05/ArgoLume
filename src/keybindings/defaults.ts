/**
 * Default key bindings grouped by scope. Scopes are resolved from most to
 * least specific (e.g. `dialog` before `global`), so the same key can mean
 * different things on different screens.
 *
 * Key syntax: `j`, `G` (= shift+g), `ctrl+p`, `alt+x`, `shift+tab`, `enter`,
 * `esc`, `space`, `up`, `pagedown`, and sequences separated by spaces (`g g`).
 */
export const DEFAULT_KEYBINDINGS = {
  global: {
    quit: { keys: ["ctrl+c"], description: "Exit ArgoLume" },
    help: { keys: ["?"], description: "Show help" },
    contexts: { keys: ["c"], description: "Switch context" },
    themes: { keys: ["t"], description: "Change theme" },
    reload: { keys: ["ctrl+r"], description: "Reload data from Argo CD" },
    palette: { keys: ["ctrl+k"], description: "Open command palette" },
    views: {
      keys: ["v"],
      description: "Switch view (Applications/ApplicationSets/Projects/Clusters/Repositories)",
    },
  },
  list: {
    moveDown: { keys: ["j", "down"], description: "Move down" },
    moveUp: { keys: ["k", "up"], description: "Move up" },
    top: { keys: ["g g", "home"], description: "Go to top" },
    bottom: { keys: ["G", "end"], description: "Go to bottom" },
    pageDown: { keys: ["ctrl+d", "pagedown"], description: "Page down" },
    pageUp: { keys: ["ctrl+u", "pageup"], description: "Page up" },
    open: { keys: ["enter", "l", "right"], description: "Open details" },
    filter: { keys: ["/"], description: "Filter applications" },
    clearFilter: { keys: ["esc"], description: "Clear filter" },
    cyclePreset: { keys: ["f"], description: "Cycle quick filter (All/OutOfSync/Degraded/...)" },
    sortNext: { keys: [">"], description: "Sort by next column" },
    sortPrev: { keys: ["<"], description: "Sort by previous column" },
    sortReverse: { keys: ["!"], description: "Reverse sort order" },
    togglePreview: { keys: ["p"], description: "Toggle preview panel" },
    openBrowser: { keys: ["o"], description: "Open in Argo CD Web UI" },
    quit: { keys: ["q"], description: "Quit" },
    sync: { keys: ["s"], description: "Sync application" },
    syncOptions: { keys: ["S"], description: "Sync with options" },
    refresh: { keys: ["r"], description: "Refresh application" },
    hardRefresh: { keys: ["R"], description: "Hard refresh (force reconciliation)" },
    toggleSelect: { keys: ["space", "x"], description: "Toggle selection of this application" },
    selectAll: { keys: ["ctrl+a"], description: "Select all visible applications" },
    clearSelection: { keys: ["X"], description: "Clear selection" },
    toggleAutoSync: { keys: ["a"], description: "Enable or disable auto-sync" },
  },
  detail: {
    scrollDown: { keys: ["j", "down"], description: "Scroll down" },
    scrollUp: { keys: ["k", "up"], description: "Scroll up" },
    top: { keys: ["g g", "home"], description: "Go to top" },
    bottom: { keys: ["G", "end"], description: "Go to bottom" },
    pageDown: { keys: ["ctrl+d", "pagedown"], description: "Page down" },
    pageUp: { keys: ["ctrl+u", "pageup"], description: "Page up" },
    openBrowser: { keys: ["o"], description: "Open in Argo CD Web UI" },
    back: { keys: ["esc", "q", "h", "left"], description: "Back to list" },
    sync: { keys: ["s"], description: "Sync application" },
    syncOptions: { keys: ["S"], description: "Sync with options" },
    refresh: { keys: ["r"], description: "Refresh application" },
    hardRefresh: { keys: ["R"], description: "Hard refresh (force reconciliation)" },
    nextTab: { keys: ["tab"], description: "Next tab" },
    prevTab: { keys: ["shift+tab"], description: "Previous tab" },
    tabOverview: { keys: ["1"], description: "Overview tab" },
    tabResources: { keys: ["2"], description: "Resources tab" },
    tabDiff: { keys: ["3"], description: "Diff tab" },
    tabManifest: { keys: ["4"], description: "Manifest tab" },
    tabLogs: { keys: ["5"], description: "Logs tab" },
    tabEvents: { keys: ["6"], description: "Events tab" },
    tabHistory: { keys: ["7"], description: "History tab" },
    toggleExpand: { keys: ["enter", "space"], description: "Expand or collapse resource" },
    toggleFollow: { keys: ["F"], description: "Toggle log follow mode" },
    toggleMask: { keys: ["m"], description: "Toggle masking of Secret data" },
    toggleSelect: { keys: ["x"], description: "Toggle selection of this resource (Resources tab)" },
    clearSelection: { keys: ["X"], description: "Clear resource selection" },
    rollback: { keys: ["b"], description: "Roll back to the selected revision (History tab)" },
    toggleAutoSync: { keys: ["a"], description: "Enable or disable auto-sync" },
  },
  /** ApplicationSets, Projects, Clusters and Repositories — read-only entity list screens. */
  entities: {
    moveDown: { keys: ["j", "down"], description: "Move down" },
    moveUp: { keys: ["k", "up"], description: "Move up" },
    top: { keys: ["g g", "home"], description: "Go to top" },
    bottom: { keys: ["G", "end"], description: "Go to bottom" },
    pageDown: { keys: ["ctrl+d", "pagedown"], description: "Page down" },
    pageUp: { keys: ["ctrl+u", "pageup"], description: "Page up" },
    back: { keys: ["esc", "q", "h", "left"], description: "Back to the applications list" },
  },
  dialog: {
    moveDown: { keys: ["j", "down", "ctrl+n"], description: "Move down" },
    moveUp: { keys: ["k", "up", "ctrl+p"], description: "Move up" },
    confirm: { keys: ["enter"], description: "Select" },
    cancel: { keys: ["esc", "q"], description: "Close" },
  },
  /**
   * The command palette's own scope, active only while it is open. Unlike
   * `dialog`, it binds no letters (not even `j`/`k`/`q`) or `space`: those
   * must stay free for its query text, which a native input handles
   * directly once a key is left unbound here.
   */
  palette: {
    moveDown: { keys: ["down", "ctrl+n"], description: "Move down" },
    moveUp: { keys: ["up", "ctrl+p"], description: "Move up" },
    run: { keys: ["enter"], description: "Run selected action" },
    cancel: { keys: ["esc"], description: "Close" },
  },
  input: {
    submit: { keys: ["enter"], description: "Apply" },
    cancel: { keys: ["esc"], description: "Cancel" },
  },
} as const satisfies Record<string, Record<string, { keys: readonly string[]; description: string }>>

export type KeyScope = keyof typeof DEFAULT_KEYBINDINGS
export type ActionOf<S extends KeyScope> = keyof (typeof DEFAULT_KEYBINDINGS)[S] & string
export type AnyAction = { [S in KeyScope]: `${S}.${ActionOf<S>}` }[KeyScope]

export const KEY_SCOPES = Object.keys(DEFAULT_KEYBINDINGS) as KeyScope[]
