import { afterEach, describe, expect, test } from "bun:test"
import { renderApp } from "../helpers/render-app.tsx"

type App = Awaited<ReturnType<typeof renderApp>>
let current: App | undefined

async function start(options: Parameters<typeof renderApp>[0] = {}) {
  current = await renderApp(options)
  return current
}

afterEach(async () => {
  await current?.destroy()
  current = undefined
})

describe("main layout", () => {
  test("shows header, dashboard, table and key hints", async () => {
    const app = await start()
    const frame = await app.waitForText("alloy")
    expect(frame).toContain("ArgoLume")
    expect(frame).toContain("demo-dev")
    expect(frame).toContain("DEMO")
    expect(frame).toContain("Connected")
    expect(frame).toContain("128 apps")
    expect(frame).toContain("HEALTH")
    expect(frame).toContain("SYNC")
    // Status is conveyed with text, not only color.
    expect(frame).toMatch(/✔ Healthy/)
    expect(frame).toMatch(/● Synced/)
    expect(frame).toContain("?:Help")
  })

  test("ASCII mode avoids box-drawing and status glyphs", async () => {
    const app = await start({ config: { ui: { ascii: true } } })
    const frame = await app.waitForText("alloy")
    expect(frame).not.toMatch(/[╭╮╰╯✔●▲]/)
    expect(frame).toContain("+ Healthy")
  })
})

describe("keyboard navigation", () => {
  test("j/k, G and g g move the cursor", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("j")
    await app.press("j")
    expect(app.frame()).toContain("3/128")
    await app.press("k")
    expect(app.frame()).toContain("2/128")
    await app.press("G")
    expect(app.frame()).toContain("128/128 ")
    await app.press("g")
    await app.press("g")
    expect(app.frame()).toContain(" 1/128 ")
  })

  test("Enter opens the detail screen and Esc returns", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("RETURN")
    const detail = await app.waitForText("Overview")
    expect(detail).toContain("Destination")
    expect(detail).toContain("Sources")
    await app.press("G")
    expect(app.frame()).toContain("Sync Policy")
    expect(app.store.getState().screen.name).toBe("application-detail")
    await app.press("j")
    await app.press("ESCAPE")
    await app.waitForText("Applications 128")
    expect(app.store.getState().screen.name).toBe("applications")
  })
})

describe("filtering and sorting", () => {
  test("typing in the filter never triggers shortcuts", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("/")
    expect(app.store.getState().inputMode).toBe(true)
    await app.type("grafana")
    await app.press("RETURN")
    const frame = await app.waitForText("Applications 7/128")
    expect(app.store.getState()).toMatchObject({ inputMode: false, filterQuery: "grafana", overlay: null })
    expect(frame).toContain("grafana")
    expect(frame).not.toContain("alloy ")
    await app.press("ESCAPE")
    await app.waitForText("Applications 128")
  })

  test("qualifier filters and quick filters", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("/")
    await app.type("health:degraded")
    await app.press("RETURN")
    await app.settle(150)
    const rows = app.frame().split("\n").slice(3)
    expect(rows.join("\n")).toContain("✖ Degraded")
    expect(rows.some((r) => r.includes("✔ Healthy"))).toBe(false)
    await app.press("ESCAPE")
    await app.press("f")
    expect(app.frame()).toContain("[OutOfSync]")
    expect(app.store.getState().quickFilter).toBe("out-of-sync")
  })

  test("sort column cycling", async () => {
    const app = await start()
    await app.waitForText("NAME↑")
    await app.press(">")
    expect(app.frame()).toContain("PROJECT↑")
    await app.press("!")
    expect(app.frame()).toContain("PROJECT↓")
  })
})

describe("dialogs", () => {
  test("help overlay captures keys until closed", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("?")
    expect(await app.waitForText("Help — Keybindings")).toContain("Switch context")
    await app.press("j") // scrolls help, must not move the list cursor
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.frame()).not.toContain("Help — Keybindings")
    expect(app.frame()).toContain(" 1/128 ")
  })

  test("context switcher changes context, persists it and highlights production", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("c")
    await app.waitForText("Switch Context")
    await app.press("j")
    await app.press("j")
    await app.press("RETURN")
    const frame = await app.waitForText("demo-prod")
    expect(app.store.getState().contextName).toBe("demo-prod")
    expect(app.persisted).toContainEqual({ lastContext: "demo-prod" })
    await app.waitForText("420 apps")
    expect(app.frame()).toContain("PRODUCTION")
    expect(app.frame()).toContain("READ-ONLY")
    expect(frame).toBeTruthy()
  })

  test("theme picker previews live, applies on Enter and reverts on Esc", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("t")
    await app.waitForText("Catppuccin Mocha")
    await app.press("j")
    expect(app.store.getState().previewThemeId).toBe("catppuccin-mocha")
    await app.press("ESCAPE")
    expect(app.store.getState()).toMatchObject({ themeId: "tokyo-night", previewThemeId: undefined })

    await app.press("t")
    await app.waitForText("Catppuccin Mocha")
    await app.press("j")
    await app.press("j")
    await app.press("j")
    await app.press("RETURN")
    expect(app.store.getState().themeId).toBe("dracula")
    expect(app.persisted).toContainEqual({ theme: "dracula" })
    expect(await app.waitForText("Theme: Dracula")).toBeTruthy()
  })
})

describe("error states", () => {
  test("authentication errors are shown without crashing", async () => {
    const app = await start({ context: "demo-auth-error" })
    const frame = await app.waitForText("Authentication error")
    expect(frame).toContain("Disconnected")
    expect(frame).toContain("token")
    // Still interactive: switch away.
    await app.press("c")
    await app.waitForText("Switch Context")
  })

  test("network errors show retry information", async () => {
    const app = await start({ context: "demo-network-error" })
    const frame = await app.waitForText("Network error")
    expect(frame).toContain("Retrying in")
    expect(frame).toContain("Reconnecting")
  })
})

describe("terminal resize", () => {
  test("adapts columns and panels to the terminal size", async () => {
    const app = await start({ width: 160, height: 40 })
    const wide = await app.waitForText("Preview")
    expect(wide).toContain("NAMESPACE")
    await app.resize(70, 30)
    const narrow = app.frame()
    expect(narrow).not.toContain("Preview")
    expect(narrow).not.toContain("NAMESPACE")
    expect(narrow).toContain("HEALTH")
    expect(narrow.split("\n").every((line) => Bun.stringWidth(line) <= 70)).toBe(true)
    await app.resize(30, 8)
    expect(app.frame()).toContain("Terminal too small")
    await app.resize(120, 30)
    await app.waitForText("HEALTH")
  })
})

describe("exit and misc", () => {
  test("q quits from the list", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("q")
    expect(app.exited).toBe(true)
  })

  test("Ctrl+C exits even while typing in the filter", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("/")
    await app.press("c", { ctrl: true })
    expect(app.exited).toBe(true)
  })

  test("opening the web UI in demo mode only shows a notice", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("o")
    expect(await app.waitForText("Demo mode")).toBeTruthy()
    expect(app.opened).toEqual([])
  })
})

describe("performance", () => {
  test("5,000 applications stay responsive", async () => {
    const app = await start({ registry: { env: { ARGOLUME_DEMO_APPS: "5000" } }, width: 160, height: 45 })
    await app.waitForText("5000 apps", 200)
    const started = performance.now()
    for (let i = 0; i < 20; i++) await app.press("j")
    await app.press("G")
    const elapsed = performance.now() - started
    expect(app.frame()).toContain("5000/5000")
    // 21 key presses including the helper's fixed 8 ms settle per key.
    expect(elapsed).toBeLessThan(3000)
  })
})
