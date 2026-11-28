import { describe, expect, test } from "bun:test"
import { ConfigError } from "../../src/config/errors.ts"
import { activeScopes } from "../../src/hooks/use-keymap.tsx"
import {
  formatKeySequence,
  normalizeKeyEvent,
  normalizeKeySpec,
  parseKeySequence,
} from "../../src/keybindings/keys.ts"
import { buildKeymap, KeyResolver } from "../../src/keybindings/resolver.ts"

const ev = (name: string, mods: Partial<{ ctrl: boolean; shift: boolean; meta: boolean }> = {}) => ({
  name,
  ctrl: false,
  shift: false,
  meta: false,
  ...mods,
})

describe("key normalization", () => {
  test("events", () => {
    expect(normalizeKeyEvent(ev("g", { shift: true }))).toBe("G")
    expect(normalizeKeyEvent(ev("p", { ctrl: true }))).toBe("ctrl+p")
    expect(normalizeKeyEvent(ev("return"))).toBe("enter")
    expect(normalizeKeyEvent(ev("escape"))).toBe("esc")
    expect(normalizeKeyEvent(ev("?", { shift: true }))).toBe("?")
    expect(normalizeKeyEvent(ev("tab", { shift: true }))).toBe("shift+tab")
    expect(normalizeKeyEvent(ev("x", { meta: true }))).toBe("alt+x")
  })

  test("user specs map to the same canonical form", () => {
    expect(normalizeKeySpec("Shift+R")).toBe("R")
    expect(normalizeKeySpec("shift+r")).toBe("R")
    expect(normalizeKeySpec("Ctrl+P")).toBe("ctrl+p")
    expect(normalizeKeySpec("Down")).toBe("down")
    expect(normalizeKeySpec("Return")).toBe("enter")
    expect(normalizeKeySpec("meta+x")).toBe("alt+x")
    expect(normalizeKeySpec("+")).toBe("+")
    expect(parseKeySequence("g g")).toEqual(["g", "g"])
    expect(() => normalizeKeySpec("hyper+x")).toThrow()
  })

  test("display form", () => {
    expect(formatKeySequence("ctrl+r")).toBe("Ctrl+R")
    expect(formatKeySequence("g g")).toBe("g g")
    expect(formatKeySequence("pagedown")).toBe("PageDown")
    expect(formatKeySequence("G")).toBe("G")
  })
})

describe("KeyResolver", () => {
  const resolver = new KeyResolver(buildKeymap(), 500)

  test("resolves by scope priority", () => {
    expect(resolver.resolve("j", ["list", "global"])).toEqual({
      type: "action",
      scope: "list",
      action: "moveDown",
    })
    expect(resolver.resolve("?", ["list", "global"])).toEqual({
      type: "action",
      scope: "global",
      action: "help",
    })
    expect(resolver.resolve("?", ["dialog"])).toEqual({ type: "none" })
    expect(resolver.resolve("esc", ["dialog"])).toEqual({ type: "action", scope: "dialog", action: "cancel" })
  })

  test("supports multi-key sequences with timeout", () => {
    expect(resolver.resolve("g", ["list"], 1000).type).toBe("pending")
    expect(resolver.resolve("g", ["list"], 1100)).toEqual({ type: "action", scope: "list", action: "top" })
    expect(resolver.resolve("g", ["list"], 2000).type).toBe("pending")
    // Too late: sequence restarts.
    expect(resolver.resolve("g", ["list"], 3000).type).toBe("pending")
    resolver.reset()
  })

  test("an interrupted sequence falls back to the new key", () => {
    expect(resolver.resolve("g", ["list"], 0).type).toBe("pending")
    expect(resolver.resolve("j", ["list"], 10)).toEqual({ type: "action", scope: "list", action: "moveDown" })
  })

  test("input scope ignores navigation keys so typing works", () => {
    expect(resolver.resolve("j", ["input"])).toEqual({ type: "none" })
    expect(resolver.resolve("q", ["input"])).toEqual({ type: "none" })
    expect(resolver.resolve("enter", ["input"])).toEqual({ type: "action", scope: "input", action: "submit" })
  })
})

describe("custom keybindings", () => {
  test("overrides replace defaults for that action only", () => {
    const keymap = buildKeymap({ list: { moveDown: ["n", "ctrl+n"] }, global: { themes: "shift+t" } })
    const r = new KeyResolver(keymap)
    expect(r.resolve("n", ["list"])).toEqual({ type: "action", scope: "list", action: "moveDown" })
    expect(r.resolve("j", ["list"])).toEqual({ type: "none" })
    expect(r.resolve("k", ["list"])).toEqual({ type: "action", scope: "list", action: "moveUp" })
    expect(r.resolve("T", ["global"])).toEqual({ type: "action", scope: "global", action: "themes" })
  })

  test("unknown scopes, actions and keys are reported", () => {
    try {
      buildKeymap({ nope: { a: "x" }, list: { fly: "x", moveUp: "hyper+k" } })
      throw new Error("expected error")
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      const paths = (error as ConfigError).issues.map((i) => i.path)
      expect(paths).toEqual(["nope", "list.fly", "list.moveUp"])
    }
  })
})

describe("activeScopes", () => {
  test("input mode and dialogs capture the keyboard", () => {
    const screen = { name: "applications" } as const
    expect(activeScopes({ inputMode: true, overlay: null, screen })).toEqual(["input"])
    expect(activeScopes({ inputMode: false, overlay: "help", screen })).toEqual(["dialog"])
    expect(activeScopes({ inputMode: false, overlay: null, screen })).toEqual(["list", "global"])
    expect(
      activeScopes({
        inputMode: false,
        overlay: null,
        screen: { name: "application-detail", appKey: "a/b", appName: "b", appNamespace: "a" },
      }),
    ).toEqual(["detail", "global"])
  })
})
