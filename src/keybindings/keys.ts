/** Minimal shape of an OpenTUI KeyEvent needed for normalization. */
export interface KeyLike {
  name: string
  ctrl: boolean
  meta: boolean
  shift: boolean
  option?: boolean
  sequence?: string
}

const NAME_ALIASES: Record<string, string> = {
  return: "enter",
  enter: "enter",
  linefeed: "enter",
  escape: "esc",
  esc: "esc",
  " ": "space",
  space: "space",
  pgup: "pageup",
  pgdn: "pagedown",
  arrowup: "up",
  arrowdown: "down",
  arrowleft: "left",
  arrowright: "right",
  del: "delete",
}

const MODIFIER_ORDER = ["ctrl", "alt", "shift"] as const

function isPrintable(name: string): boolean {
  return [...name].length === 1
}

/** Canonical string for a single key stroke, e.g. `ctrl+p`, `G`, `shift+tab`, `?`. */
export function normalizeKeyEvent(event: KeyLike): string {
  let name = NAME_ALIASES[event.name.toLowerCase()] ?? event.name
  let shift = event.shift
  if (isPrintable(name)) {
    if (shift && /^[a-z]$/.test(name)) name = name.toUpperCase()
    // Shift is already encoded in the character itself (`G`, `?`, `>`).
    shift = false
  } else {
    name = name.toLowerCase()
  }
  const alt = event.meta || Boolean(event.option)
  const mods: string[] = []
  if (event.ctrl) mods.push("ctrl")
  if (alt) mods.push("alt")
  if (shift) mods.push("shift")
  // ctrl+<letter> is case-insensitive in terminals.
  if (event.ctrl && /^[A-Z]$/.test(name)) name = name.toLowerCase()
  return [...mods, name].join("+")
}

/**
 * Normalizes a user-written key spec (`Shift+R`, `Ctrl+P`, `Down`, `Return`)
 * into the canonical form used by `normalizeKeyEvent`.
 */
export function normalizeKeySpec(spec: string): string {
  const raw = spec.trim()
  if (raw === "+") return "+"
  const parts = raw.split("+")
  const keyPart = parts.pop() ?? ""
  const mods = new Set(
    parts.map((p) => p.trim().toLowerCase()).map((m) => (m === "meta" || m === "option" ? "alt" : m)),
  )
  for (const m of mods) {
    if (!(MODIFIER_ORDER as readonly string[]).includes(m))
      throw new Error(`Unknown modifier "${m}" in "${spec}"`)
  }
  if (!keyPart) throw new Error(`Missing key in "${spec}"`)
  return normalizeKeyEvent({
    name: isPrintable(keyPart) ? keyPart : keyPart.toLowerCase(),
    ctrl: mods.has("ctrl"),
    meta: mods.has("alt"),
    shift: mods.has("shift"),
  })
}

/** Parses `g g` into `["g", "g"]`. A lone space key is written `space`. */
export function parseKeySequence(spec: string): string[] {
  const steps = spec.trim().split(/\s+/).filter(Boolean)
  if (steps.length === 0) throw new Error("Empty key binding")
  return steps.map(normalizeKeySpec)
}

const DISPLAY_NAMES: Record<string, string> = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  enter: "Enter",
  esc: "Esc",
  space: "Space",
  tab: "Tab",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  pageup: "PageUp",
  pagedown: "PageDown",
  home: "Home",
  end: "End",
  backspace: "Backspace",
  delete: "Delete",
}

/** Display form for help screens and footers (`Ctrl+R`, `g g`, `Shift+Tab`). */
export function formatKeySequence(spec: string): string {
  return parseKeySequence(spec)
    .map((k) => {
      const parts = k === "+" ? ["+"] : k.split("+")
      const hasMods = parts.length > 1
      return parts
        .map((p) => DISPLAY_NAMES[p] ?? (hasMods && /^[a-z]$/.test(p) ? p.toUpperCase() : p))
        .join("+")
    })
    .join(" ")
}
