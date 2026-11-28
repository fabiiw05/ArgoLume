import { actionInfo } from "./actions.ts"
import type { KeyScope } from "./defaults.ts"
import { formatKeySequence } from "./keys.ts"
import type { Keymap } from "./resolver.ts"

/**
 * A plain function always runs when its key is pressed. An object form lets a
 * mutating action stay registered (so it still shows up, e.g. in a command
 * palette) while declaring itself currently unavailable — `run` may still
 * execute to explain why (e.g. a "read-only" toast) when invoked by the key
 * dispatcher; `disabledReason` is data for listings to show it disabled
 * instead of hiding it, and makes `AvailableAction.run` a no-op (see below).
 * The registry itself never inspects context state to decide this; the
 * registering component does.
 */
export type ActionHandler = (() => void) | { run: () => void; disabledReason?: string }
export type ActionHandlers = Partial<Record<string, ActionHandler>>

export interface Registration {
  scope: KeyScope
  handlers: { current: ActionHandlers }
}

/** One action available right now: resolved display keys, availability, and a way to invoke it. */
export interface AvailableAction {
  scope: KeyScope
  action: string
  label: string
  description: string
  category: ReturnType<typeof actionInfo>["category"]
  keys: string[]
  available: boolean
  disabledReason?: string
  /**
   * Invokes the current handler for this `scope.action` — the same lookup
   * the key dispatcher performs for a keypress, re-resolved at call time
   * rather than a reference captured when this entry was built. So:
   * - A disabled action (`disabledReason` set) is a no-op. The literal
   *   keypress still runs its handler to explain why (e.g. a "read-only"
   *   toast); a listing such as the command palette should not execute a
   *   disabled entry at all.
   * - If the registering component has unmounted since this entry was
   *   produced, or a different handler now wins for the same `scope.action`,
   *   this follows the *current* state: a no-op in the former case, the new
   *   handler in the latter. It never throws and never calls a stale closure.
   */
  run(): void
}

/**
 * Live `useKeyScope` registrations and the actions they make available right
 * now. Shared, pure logic behind both the key dispatcher (`KeymapProvider`'s
 * `useKeyboard` handler) and action listings (e.g. a command palette), so
 * there is exactly one lookup for "what would pressing this key do" — no
 * second table duplicating handlers elsewhere. Framework-agnostic and
 * directly unit-testable, the same way `KeyResolver` is.
 */
export class ActionRegistry {
  private registrations: Registration[] = []

  /** Registers action handlers for a scope; returns a function that unregisters them. */
  register(reg: Registration): () => void {
    this.registrations.push(reg)
    return () => {
      this.registrations = this.registrations.filter((r) => r !== reg)
    }
  }

  /** The handler a keypress resolved to this `scope.action` would run right now, most-recently-registered wins, or `undefined` if nothing is registered. */
  resolve(scope: KeyScope, action: string): ActionHandler | undefined {
    for (let i = this.registrations.length - 1; i >= 0; i--) {
      const reg = this.registrations[i]
      if (reg?.scope !== scope) continue
      const handler = reg.handlers.current[action]
      if (handler) return handler
    }
    return undefined
  }

  /**
   * Actions with a live handler right now, most-specific scope first,
   * resolved against `keymap` for display keys. Pass the same scopes
   * `activeScopes` would return for the screen you want to list (e.g.
   * `["list", "global"]`), not necessarily the truly active ones — a
   * command palette normally wants the underlying screen's actions even
   * though its own overlay puts the keyboard in a dialog-like scope.
   * This is a snapshot: it reflects the registrations at the moment it is
   * called, not a reactive subscription (registrations are a ref, not
   * state) — recompute it on an explicit trigger if you need it fresh
   * while mounted. Each entry's `run()` always re-resolves at call time
   * regardless, so invoking it later is still safe (see `AvailableAction`).
   */
  getAvailableActions(scopes: readonly KeyScope[], keymap: Keymap): AvailableAction[] {
    const results: AvailableAction[] = []
    for (const scope of scopes) {
      for (const binding of keymap[scope]) {
        const handler = this.resolve(scope, binding.action)
        if (!handler) continue
        const disabledReason = typeof handler === "function" ? undefined : handler.disabledReason
        const info = actionInfo(scope, binding.action)
        results.push({
          ...info,
          keys: binding.specs.map(formatKeySequence),
          available: disabledReason === undefined,
          disabledReason,
          run: () => {
            const current = this.resolve(scope, binding.action)
            if (!current) return
            if (typeof current === "function") {
              current()
              return
            }
            if (current.disabledReason !== undefined) return
            current.run()
          },
        })
      }
    }
    return results
  }
}
