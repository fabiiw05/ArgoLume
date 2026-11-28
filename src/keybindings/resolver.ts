import { ConfigError, type ConfigIssue } from "../config/errors.ts"
import { DEFAULT_KEYBINDINGS, KEY_SCOPES, type KeyScope } from "./defaults.ts"
import { parseKeySequence } from "./keys.ts"

export interface Binding {
  scope: KeyScope
  action: string
  /** Original spec strings, for display. */
  specs: string[]
  sequences: string[][]
  description: string
}

export type Keymap = Record<KeyScope, Binding[]>

export type ResolveResult =
  | { type: "action"; scope: KeyScope; action: string }
  | { type: "pending"; buffer: string[] }
  | { type: "none" }

/** User overrides as read from keybindings.yaml: `{ scope: { action: key | key[] } }`. */
export type KeybindingOverrides = Record<string, Record<string, string | string[]>>

export function buildKeymap(overrides: KeybindingOverrides = {}, file = "keybindings.yaml"): Keymap {
  const issues: ConfigIssue[] = []
  for (const [scope, actions] of Object.entries(overrides ?? {})) {
    if (!(KEY_SCOPES as string[]).includes(scope)) {
      issues.push({ path: scope, message: "Unknown scope", hint: `Valid scopes: ${KEY_SCOPES.join(", ")}` })
      continue
    }
    const known = DEFAULT_KEYBINDINGS[scope as KeyScope] as Record<string, unknown>
    if (!actions || typeof actions !== "object") {
      issues.push({ path: scope, message: "Expected a mapping of action: keys" })
      continue
    }
    for (const [action, value] of Object.entries(actions)) {
      if (!(action in known)) {
        issues.push({
          path: `${scope}.${action}`,
          message: "Unknown action",
          hint: `Valid actions: ${Object.keys(known).join(", ")}`,
        })
        continue
      }
      const specs = Array.isArray(value) ? value : [value]
      for (const spec of specs) {
        try {
          if (typeof spec !== "string") throw new Error("Key bindings must be strings")
          parseKeySequence(spec)
        } catch (error) {
          issues.push({ path: `${scope}.${action}`, message: (error as Error).message })
        }
      }
    }
  }
  if (issues.length > 0) throw new ConfigError(file, issues)

  const keymap = {} as Keymap
  for (const scope of KEY_SCOPES) {
    const defaults = DEFAULT_KEYBINDINGS[scope] as Record<
      string,
      { keys: readonly string[]; description: string }
    >
    keymap[scope] = Object.entries(defaults).map(([action, def]) => {
      const override = overrides?.[scope]?.[action]
      const specs = override === undefined ? [...def.keys] : Array.isArray(override) ? override : [override]
      return { scope, action, specs, sequences: specs.map(parseKeySequence), description: def.description }
    })
  }
  return keymap
}

function startsWith(seq: string[], prefix: string[]): boolean {
  return prefix.length <= seq.length && prefix.every((k, i) => seq[i] === k)
}

/**
 * Stateful key resolver supporting multi-key sequences (`g g`). The caller
 * supplies the active scopes, most specific first.
 */
export class KeyResolver {
  private buffer: string[] = []
  private lastAt = 0

  constructor(
    private keymap: Keymap,
    private readonly sequenceTimeoutMs = 1000,
  ) {}

  setKeymap(keymap: Keymap): void {
    this.keymap = keymap
    this.reset()
  }

  reset(): void {
    this.buffer = []
  }

  get pending(): string[] {
    return [...this.buffer]
  }

  resolve(key: string, scopes: readonly KeyScope[], now = Date.now()): ResolveResult {
    if (this.buffer.length > 0 && now - this.lastAt > this.sequenceTimeoutMs) this.buffer = []
    this.lastAt = now

    const attempt = (buffer: string[]): ResolveResult => {
      let hasLonger = false
      for (const scope of scopes) {
        for (const binding of this.keymap[scope]) {
          for (const seq of binding.sequences) {
            if (!startsWith(seq, buffer)) continue
            if (seq.length === buffer.length) return { type: "action", scope, action: binding.action }
            hasLonger = true
          }
        }
      }
      return hasLonger ? { type: "pending", buffer } : { type: "none" }
    }

    let result = attempt([...this.buffer, key])
    // A pending prefix that does not continue falls back to the key on its own.
    if (result.type === "none" && this.buffer.length > 0) result = attempt([key])

    this.buffer = result.type === "pending" ? result.buffer : []
    return result
  }

  bindingsFor(scope: KeyScope): Binding[] {
    return this.keymap[scope]
  }
}
