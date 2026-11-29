import { createStore } from "zustand/vanilla"
import { ArgoApiError } from "../api/errors.ts"
import { QUICK_FILTERS, type QuickFilterId, SORT_KEYS, type SortState } from "../domain/filter.ts"
import type { ResourceRef } from "../domain/resource.ts"

export type Screen =
  | { name: "applications" }
  | { name: "application-detail"; appKey: string; appName: string; appNamespace: string }
  | { name: "applicationsets" }
  | { name: "projects" }
  | { name: "clusters" }
  | { name: "repositories" }

export type SyncDialogMode = "sync" | "syncOptions" | "hardRefresh" | "selectiveSync"

export type Overlay =
  | "help"
  | "contexts"
  | "themes"
  | "views"
  | { kind: "sync"; appKey: string; mode: SyncDialogMode; resources?: ResourceRef[] }
  | { kind: "palette" }
  | { kind: "bulk" }
  | { kind: "rollback"; appKey: string; entryId: string }
  | { kind: "autoSync"; appKey: string }
  | null

export interface Toast {
  message: string
  level: "info" | "success" | "warning" | "error"
  id: number
}

/** A sync operation being polled to completion; keyed by application key in the store. */
export interface TrackedOperation {
  appKey: string
  ref: { name: string; namespace?: string }
  startedAt: number
}

/**
 * One password request shared by every concurrent caller for the same
 * context — `SessionLoginCredentialProvider.getToken()` calls `getPassword()`
 * independently for each in-flight query that finds no cached token, so
 * several waiters can arrive before the dialog's first submit or cancel.
 * Never carries the typed password itself, only the means to deliver it.
 */
export interface CredentialPromptRequest {
  contextName: string
  waiters: Array<{ resolve: (password: string) => void; reject: (reason: unknown) => void }>
}

export interface AppState {
  contextName: string | undefined
  themeId: string
  /** Temporarily applied while browsing the theme picker. */
  previewThemeId: string | undefined
  screen: Screen
  overlay: Overlay
  /** True while a text input owns the keyboard. */
  inputMode: boolean
  filterDraft: string
  filterQuery: string
  quickFilter: QuickFilterId
  sort: SortState
  /** Selected application key in the list (stable across re-sorts and polling). */
  cursorKey: string | undefined
  /**
   * Multi-selected application keys for bulk operations, keyed the same
   * stable way as `cursorKey`. Cleared on context switch and on leaving the
   * list screen, since a bulk selection only makes sense there.
   */
  selection: ReadonlySet<string>
  showPreview: boolean
  toast: Toast | undefined
  /** Sync operations currently being polled to completion, keyed by application key. */
  trackedOperations: Record<string, TrackedOperation>
  /** The one session-login password prompt in flight, if any (FAB-38). */
  credentialPrompt: CredentialPromptRequest | undefined
}

export interface AppActions {
  setContext(name: string): void
  setTheme(id: string): void
  setPreviewTheme(id: string | undefined): void
  openDetail(app: { key: string; name: string; namespace: string }): void
  /** Switches to one of the full-screen entity list screens (or back to "applications"). */
  setScreen(screen: Screen): void
  back(): void
  setOverlay(overlay: Overlay): void
  /** True while a text input (filter, or a confirmation dialog's typed-name field) owns the keyboard. */
  setInputMode(active: boolean): void
  trackOperation(op: TrackedOperation): void
  untrackOperation(appKey: string): void
  startFilter(): void
  setFilterDraft(text: string): void
  commitFilter(): void
  cancelFilter(): void
  clearFilter(): void
  cycleQuickFilter(): void
  cycleSort(direction: 1 | -1): void
  reverseSort(): void
  setCursor(key: string | undefined): void
  /** Toggles one application key in the selection. */
  toggleSelection(key: string): void
  /** Replaces the selection with exactly these keys (the caller supplies the universe, e.g. the currently filtered list). */
  selectAll(keys: readonly string[]): void
  /** Toggles membership of every given key (the caller supplies the universe to invert against). */
  invertSelection(keys: readonly string[]): void
  clearSelection(): void
  togglePreview(): void
  notify(message: string, level?: Toast["level"]): void
  dismissToast(id: number): void
  /**
   * Asks the user for a session-login password. Concurrent callers for the
   * same context share one prompt and one result; a second context replaces
   * (and rejects) a stale prompt left over from a context switch.
   */
  requestCredentialPassword(contextName: string): Promise<string>
  /** Hands the typed password to every waiter, then closes the prompt. */
  submitCredentialPassword(password: string): void
  /** Esc: rejects every waiter with a cancellation error and closes the prompt. */
  cancelCredentialPrompt(): void
}

export type AppStore = ReturnType<typeof createAppStore>

let toastSeq = 0

export function createAppStore(initial: Partial<AppState> = {}) {
  return createStore<AppState & AppActions>()((set, get) => ({
    contextName: undefined,
    themeId: "tokyo-night",
    previewThemeId: undefined,
    screen: { name: "applications" },
    overlay: null,
    inputMode: false,
    filterDraft: "",
    filterQuery: "",
    quickFilter: "all",
    sort: { key: "name", descending: false },
    cursorKey: undefined,
    selection: new Set<string>(),
    showPreview: true,
    toast: undefined,
    trackedOperations: {},
    credentialPrompt: undefined,
    ...initial,

    setContext: (name) => {
      const prev = get()
      if (name === prev.contextName) return
      if (prev.credentialPrompt) {
        const error = new ArgoApiError(
          "cancelled",
          `Authentication cancelled: switched away from context "${prev.credentialPrompt.contextName}"`,
        )
        for (const w of prev.credentialPrompt.waiters) w.reject(error)
      }
      // Per-context navigation state must not leak into another instance.
      set({
        contextName: name,
        screen: { name: "applications" },
        cursorKey: undefined,
        selection: new Set(),
        overlay: null,
        inputMode: false,
        trackedOperations: {},
        credentialPrompt: undefined,
      })
    },
    setTheme: (id) => set({ themeId: id, previewThemeId: undefined }),
    setPreviewTheme: (id) => set({ previewThemeId: id }),
    openDetail: (app) =>
      set({
        screen: {
          name: "application-detail",
          appKey: app.key,
          appName: app.name,
          appNamespace: app.namespace,
        },
        selection: new Set(),
      }),
    setScreen: (screen) => set({ screen, selection: new Set() }),
    back: () => set({ screen: { name: "applications" }, selection: new Set() }),
    setOverlay: (overlay) => set({ overlay, previewThemeId: undefined }),
    setInputMode: (active) => set({ inputMode: active }),
    trackOperation: (op) => set((s) => ({ trackedOperations: { ...s.trackedOperations, [op.appKey]: op } })),
    untrackOperation: (appKey) =>
      set((s) => {
        if (!(appKey in s.trackedOperations)) return {}
        const rest = { ...s.trackedOperations }
        delete rest[appKey]
        return { trackedOperations: rest }
      }),
    startFilter: () => set((s) => ({ inputMode: true, filterDraft: s.filterQuery })),
    setFilterDraft: (text) => set({ filterDraft: text }),
    commitFilter: () => set((s) => ({ inputMode: false, filterQuery: s.filterDraft.trim() })),
    cancelFilter: () => set({ inputMode: false, filterDraft: "", filterQuery: "" }),
    clearFilter: () => set({ filterDraft: "", filterQuery: "", quickFilter: "all" }),
    cycleQuickFilter: () =>
      set((s) => {
        const idx = QUICK_FILTERS.findIndex((q) => q.id === s.quickFilter)
        const next = QUICK_FILTERS[(idx + 1) % QUICK_FILTERS.length] ?? QUICK_FILTERS[0]
        return { quickFilter: next.id }
      }),
    cycleSort: (direction) =>
      set((s) => {
        const idx = SORT_KEYS.indexOf(s.sort.key)
        const key = SORT_KEYS[(idx + direction + SORT_KEYS.length) % SORT_KEYS.length] ?? "name"
        return { sort: { key, descending: false } }
      }),
    reverseSort: () => set((s) => ({ sort: { ...s.sort, descending: !s.sort.descending } })),
    setCursor: (key) => set({ cursorKey: key }),
    toggleSelection: (key) =>
      set((s) => {
        const next = new Set(s.selection)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return { selection: next }
      }),
    selectAll: (keys) => set({ selection: new Set(keys) }),
    invertSelection: (keys) =>
      set((s) => {
        const next = new Set(s.selection)
        for (const key of keys) {
          if (next.has(key)) next.delete(key)
          else next.add(key)
        }
        return { selection: next }
      }),
    clearSelection: () => set((s) => (s.selection.size === 0 ? {} : { selection: new Set() })),
    togglePreview: () => set((s) => ({ showPreview: !s.showPreview })),
    notify: (message, level = "info") => set({ toast: { message, level, id: ++toastSeq } }),
    dismissToast: (id) => set((s) => (s.toast?.id === id ? { toast: undefined } : {})),

    requestCredentialPassword: (contextName) =>
      new Promise<string>((resolve, reject) => {
        const existing = get().credentialPrompt
        if (existing?.contextName === contextName) {
          existing.waiters.push({ resolve, reject })
          return
        }
        if (existing) {
          const stale = new ArgoApiError(
            "cancelled",
            `Authentication cancelled: switched away from context "${existing.contextName}"`,
          )
          for (const w of existing.waiters) w.reject(stale)
        }
        set({ credentialPrompt: { contextName, waiters: [{ resolve, reject }] } })
      }),
    submitCredentialPassword: (password) =>
      set((s) => {
        const prompt = s.credentialPrompt
        if (!prompt) return {}
        for (const w of prompt.waiters) w.resolve(password)
        return { credentialPrompt: undefined }
      }),
    cancelCredentialPrompt: () =>
      set((s) => {
        const prompt = s.credentialPrompt
        if (!prompt) return {}
        const error = new ArgoApiError(
          "cancelled",
          `Authentication cancelled for context "${prompt.contextName}"`,
          { hint: "Press Ctrl+R to try signing in again." },
        )
        for (const w of prompt.waiters) w.reject(error)
        return { credentialPrompt: undefined }
      }),
  }))
}
