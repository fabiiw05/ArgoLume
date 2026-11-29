import { describe, expect, test } from "bun:test"
import { ConfigError } from "../../src/config/errors.ts"
import { activeScopes } from "../../src/hooks/use-keymap.tsx"
import {
  formatKeySequence,
  normalizeKeyEvent,
  normalizeKeySpec,
  parseKeySequence,
} from "../../src/keybindings/keys.ts"
import { ActionRegistry } from "../../src/keybindings/registry.ts"
import { buildKeymap, detectKeymapConflicts, KeyResolver } from "../../src/keybindings/resolver.ts"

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

  test("marks overridden bindings as custom, defaults as not", () => {
    const keymap = buildKeymap({ list: { moveDown: "n" } })
    expect(keymap.list.find((b) => b.action === "moveDown")?.custom).toBe(true)
    expect(keymap.list.find((b) => b.action === "moveUp")?.custom).toBe(false)
    expect(keymap.global.find((b) => b.action === "help")?.custom).toBe(false)
  })
})

describe("keybinding conflicts", () => {
  test("the defaults are conflict-free", () => {
    expect(detectKeymapConflicts(buildKeymap())).toEqual([])
  })

  test("two actions bound to the same key in a scope are reported", () => {
    try {
      buildKeymap({ list: { moveUp: "j" } })
      throw new Error("expected error")
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      const issue = (error as ConfigError).issues[0]
      expect(issue?.path).toBe("list.moveDown")
      expect(issue?.message).toContain("list.moveUp")
    }
  })

  test("an ambiguous sequence prefix (a lone key vs. a longer sequence) is reported", () => {
    try {
      buildKeymap({ list: { togglePreview: "g" } })
      throw new Error("expected error")
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      const issue = (error as ConfigError).issues[0]
      expect(issue?.path).toBe("list.togglePreview")
      expect(issue?.message).toContain("list.top")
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

  test("the command palette overlay gets its own scope, not the generic dialog one", () => {
    const screen = { name: "applications" } as const
    expect(activeScopes({ inputMode: false, overlay: { kind: "palette" }, screen })).toEqual(["palette"])
    expect(activeScopes({ inputMode: false, overlay: { kind: "bulk" }, screen })).toEqual(["dialog"])
    expect(
      activeScopes({ inputMode: false, overlay: { kind: "sync", appKey: "a", mode: "sync" }, screen }),
    ).toEqual(["dialog"])
    // inputMode still wins over the palette overlay, e.g. a future typed-confirmation step inside it.
    expect(activeScopes({ inputMode: true, overlay: { kind: "palette" }, screen })).toEqual(["input"])
  })

  test("a credential prompt captures the keyboard like inputMode, without needing it set", () => {
    const screen = { name: "applications" } as const
    const credentialPrompt = { contextName: "prod", waiters: [] }
    expect(activeScopes({ inputMode: false, overlay: null, screen, credentialPrompt })).toEqual(["input"])
    expect(activeScopes({ inputMode: false, overlay: "help", screen, credentialPrompt })).toEqual(["input"])
    expect(activeScopes({ inputMode: false, overlay: null, screen })).toEqual(["list", "global"])
  })
})

describe("ActionRegistry", () => {
  const keymap = buildKeymap()

  test("resolve and getAvailableActions find the handler a keypress would run", () => {
    const registry = new ActionRegistry()
    let calls = 0
    registry.register({ scope: "list", handlers: { current: { openBrowser: () => calls++ } } })

    expect(registry.resolve("list", "openBrowser")).toBeDefined()
    expect(registry.resolve("list", "sync")).toBeUndefined()

    const available = registry.getAvailableActions(["list"], keymap)
    const entry = available.find((a) => a.action === "openBrowser")
    expect(entry).toBeDefined()
    expect(entry?.available).toBe(true)
    expect(entry?.disabledReason).toBeUndefined()
    expect(entry?.keys).toEqual(["o"])

    entry?.run()
    expect(calls).toBe(1)
  })

  test("a disabled action is listed but run() is a no-op", () => {
    const registry = new ActionRegistry()
    let calls = 0
    registry.register({
      scope: "list",
      handlers: { current: { sync: { run: () => calls++, disabledReason: "read-only" } } },
    })

    const entry = registry.getAvailableActions(["list"], keymap).find((a) => a.action === "sync")
    expect(entry?.available).toBe(false)
    expect(entry?.disabledReason).toBe("read-only")

    entry?.run()
    expect(calls).toBe(0)

    // The literal keypress (resolve().run()) still executes, e.g. to show the explanatory toast.
    const handler = registry.resolve("list", "sync")
    expect(typeof handler).toBe("object")
    if (handler && typeof handler !== "function") handler.run()
    expect(calls).toBe(1)
  })

  test("the most recently registered handler for a scope/action wins, for both resolve and run()", () => {
    const registry = new ActionRegistry()
    const order: string[] = []
    registry.register({ scope: "list", handlers: { current: { sync: () => order.push("a") } } })
    const entry = registry.getAvailableActions(["list"], keymap).find((a) => a.action === "sync")
    const unregisterB = registry.register({
      scope: "list",
      handlers: { current: { sync: () => order.push("b") } },
    })

    expect(registry.resolve("list", "sync")).toBeDefined()
    entry?.run()
    expect(order).toEqual(["b"])

    unregisterB()
    entry?.run()
    expect(order).toEqual(["b", "a"])
  })

  test("invoking an entry after its registering component unmounted is a silent no-op, not a dead closure", () => {
    const registry = new ActionRegistry()
    let calls = 0
    const unregister = registry.register({ scope: "list", handlers: { current: { sync: () => calls++ } } })

    const entry = registry.getAvailableActions(["list"], keymap).find((a) => a.action === "sync")
    expect(entry).toBeDefined()

    unregister()
    expect(() => entry?.run()).not.toThrow()
    expect(calls).toBe(0)
    expect(registry.resolve("list", "sync")).toBeUndefined()
  })
})
