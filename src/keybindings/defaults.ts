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
  },
  dialog: {
    moveDown: { keys: ["j", "down", "ctrl+n"], description: "Move down" },
    moveUp: { keys: ["k", "up", "ctrl+p"], description: "Move up" },
    confirm: { keys: ["enter"], description: "Select" },
    cancel: { keys: ["esc", "q"], description: "Close" },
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
