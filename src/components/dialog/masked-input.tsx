import { useKeyboard } from "@opentui/react"
import { Line } from "../text/line.tsx"

/** Caps the dot count shown for a very long password, so length itself stays only approximate. */
const MAX_VISIBLE_DOTS = 40

export interface MaskedInputProps {
  value: string
  /**
   * A React state updater, not a plain setter: several keystrokes typed in
   * the same tick (as a paste-like burst, or in tests) must each see the
   * other's result rather than all compute from the same stale `value`
   * closure and overwrite one another.
   */
  onChange: (updater: (prev: string) => string) => void
  width: number
  placeholder?: string
}

/**
 * A password field that never renders what was typed — not even OpenTUI's
 * native `<input>`, which other dialogs use for visible text: it is a
 * controlled component (`value` is pushed back into it every render, the
 * same way `CommandPalette` and the rollback "type the name" field work), so
 * feeding it anything other than the real text desyncs its own cursor and
 * edit commands from what the user actually typed. Instead this captures raw
 * keypresses itself (the same `useKeyboard` the rest of the app's key
 * routing is built on) and only ever displays a dot per character, which
 * confirms keystrokes are registering without revealing the password or even
 * its exact length past `MAX_VISIBLE_DOTS`. Enter and Esc are intentionally
 * not handled here — the caller's `useKeyScope("input", …)` owns those, like
 * every other text entry in the app.
 */
export function MaskedInput({ value, onChange, width, placeholder }: MaskedInputProps) {
  useKeyboard((event) => {
    if (event.eventType === "release") return
    if (event.ctrl || event.meta || event.option) return
    if (event.name === "backspace" || event.name === "delete") {
      onChange((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev))
      return
    }
    // Enter/Esc (and anything else with no single-character payload) go to useKeyScope("input", …) instead.
    const ch = event.sequence
    if (ch && [...ch].length === 1 && ch >= " ") onChange((prev) => prev + ch)
  })

  if (value.length === 0) {
    return <Line segments={[{ text: placeholder ?? "", fg: "muted" }]} width={width} />
  }
  const shown = Math.min(value.length, MAX_VISIBLE_DOTS)
  const dots = "•".repeat(shown) + (value.length > MAX_VISIBLE_DOTS ? "…" : "")
  return <Line segments={[{ text: dots, fg: "foreground" }]} width={width} />
}
