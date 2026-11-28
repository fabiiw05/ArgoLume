import type { KeyEvent } from "@opentui/core"
import { useKeyboard } from "@opentui/react"
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from "react"
import type { KeyScope } from "../keybindings/defaults.ts"
import { normalizeKeyEvent } from "../keybindings/keys.ts"
import { KeyResolver } from "../keybindings/resolver.ts"
import type { AppState } from "../stores/app-store.ts"
import { useServices } from "./services.tsx"

export type ActionHandlers = Partial<Record<string, () => void>>

interface Registration {
  scope: KeyScope
  handlers: { current: ActionHandlers }
}

interface KeymapContextValue {
  register(reg: Registration): () => void
}

const KeymapContext = createContext<KeymapContextValue | null>(null)

/**
 * Keyboard scope rules:
 * - text input focused → only `input` bindings (everything else goes to the input)
 * - dialog open        → only `dialog` bindings
 * - otherwise          → current screen scope, then `global`
 * Ctrl+C always exits.
 */
export function activeScopes(state: Pick<AppState, "inputMode" | "overlay" | "screen">): KeyScope[] {
  if (state.inputMode) return ["input"]
  if (state.overlay) return ["dialog"]
  return [state.screen.name === "application-detail" ? "detail" : "list", "global"]
}

export function KeymapProvider({ children }: { children: ReactNode }) {
  const services = useServices()
  const registrations = useRef<Registration[]>([])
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
    // Most recently registered handler for the scope wins.
    for (let i = registrations.current.length - 1; i >= 0; i--) {
      const reg = registrations.current[i]
      if (reg?.scope !== result.scope) continue
      const handler = reg.handlers.current[result.action]
      if (handler) {
        event.preventDefault()
        handler()
        return
      }
    }
  })

  const value = useMemo<KeymapContextValue>(
    () => ({
      register(reg) {
        registrations.current.push(reg)
        return () => {
          registrations.current = registrations.current.filter((r) => r !== reg)
        }
      },
    }),
    [],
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
