import type { KeyEvent } from "@opentui/core"
import { useKeyboard } from "@opentui/react"
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from "react"
import type { KeyScope } from "../keybindings/defaults.ts"
import { normalizeKeyEvent } from "../keybindings/keys.ts"
import type { ActionHandler, ActionHandlers, AvailableAction } from "../keybindings/registry.ts"
import { ActionRegistry } from "../keybindings/registry.ts"
import { KeyResolver } from "../keybindings/resolver.ts"
import type { AppState, Screen } from "../stores/app-store.ts"
import { useServices } from "./services.tsx"

export type { ActionHandler, ActionHandlers, AvailableAction }

interface KeymapContextValue {
  register: ActionRegistry["register"]
  getAvailableActions(scopes: readonly KeyScope[]): AvailableAction[]
}

const KeymapContext = createContext<KeymapContextValue | null>(null)

/** Screens with their own read-only entity list scope (FAB-30..33), navigated to via the view switcher. */
const ENTITY_SCREENS = new Set<Screen["name"]>(["applicationsets", "projects", "clusters", "repositories"])

/**
 * Keyboard scope rules:
 * - text input focused  → only `input` bindings (everything else goes to the input)
 * - command palette open → only `palette` bindings (nav/run/close; everything else goes to its query input)
 * - another dialog open  → only `dialog` bindings
 * - otherwise            → current screen scope, then `global`
 * Ctrl+C always exits.
 *
 * A credential prompt (FAB-38) counts as a text input too: it owns the
 * keyboard the same way, but without flipping the shared `inputMode` flag,
 * which the applications screen also reads to decide whether to render its
 * own (visible) filter `<input>` — flipping it here would surface a second,
 * unrelated focused input underneath the password dialog.
 */
export function activeScopes(
  state: Pick<AppState, "inputMode" | "overlay" | "screen"> & {
    credentialPrompt?: AppState["credentialPrompt"]
  },
): KeyScope[] {
  if (state.inputMode || state.credentialPrompt) return ["input"]
  if (typeof state.overlay === "object" && state.overlay !== null && state.overlay.kind === "palette") {
    return ["palette"]
  }
  if (state.overlay) return ["dialog"]
  if (state.screen.name === "application-detail") return ["detail", "global"]
  if (ENTITY_SCREENS.has(state.screen.name)) return ["entities", "global"]
  return ["list", "global"]
}

export function KeymapProvider({ children }: { children: ReactNode }) {
  const services = useServices()
  const registry = useRef<ActionRegistry>(new ActionRegistry()).current
  const resolver = useMemo(() => new KeyResolver(services.keymap), [services.keymap])

  useKeyboard((event: KeyEvent) => {
    const key = normalizeKeyEvent(event)
    if (key === "ctrl+c") {
      services.exit()
      return
    }
    const scopes = activeScopes(services.store.getState())
    const result = resolver.resolve(key, scopes)
    if (result.type !== "action") return
    if (result.scope === "global" && result.action === "quit") {
      services.exit()
      return
    }
    const handler = registry.resolve(result.scope, result.action)
    if (handler) {
      event.preventDefault()
      if (typeof handler === "function") handler()
      else handler.run()
    }
  })

  const value = useMemo<KeymapContextValue>(
    () => ({
      register: (reg) => registry.register(reg),
      getAvailableActions: (scopes) => registry.getAvailableActions(scopes, services.keymap),
    }),
    [registry, services.keymap],
  )

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>
}

/** Registers action handlers for a key scope while the component is mounted. */
export function useKeyScope(scope: KeyScope, handlers: ActionHandlers): void {
  const ctx = useContext(KeymapContext)
  if (!ctx) throw new Error("useKeyScope must be used inside <KeymapProvider>")
  const ref = useRef(handlers)
  ref.current = handlers
  useEffect(() => ctx.register({ scope, handlers: ref }), [ctx, scope])
}

/**
 * Snapshot of the actions with a live handler in the given scopes right
 * now, with their resolved display keys, availability and a way to run
 * each one (see `AvailableAction.run`) — what a command palette lists.
 * Computed at render/call time from the current registrations; callers
 * that need it fresh while mounted (e.g. a palette open for a while)
 * should recompute on an explicit trigger rather than assume it updates
 * reactively, since registrations are a ref, not state.
 */
export function useAvailableActions(scopes: readonly KeyScope[]): AvailableAction[] {
  const ctx = useContext(KeymapContext)
  if (!ctx) throw new Error("useAvailableActions must be used inside <KeymapProvider>")
  return ctx.getAvailableActions(scopes)
}
