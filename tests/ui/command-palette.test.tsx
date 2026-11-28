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

describe("command palette", () => {
  test("ctrl+k opens the palette listing available actions", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    const frame = await app.waitForText("Command Palette")
    expect(frame).toContain("Toggle Preview Panel")
    expect(app.store.getState().overlay).toEqual({ kind: "palette" })
  })

  test("typing filters the list to matching actions", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("preview")
    const frame = await app.waitForText("Toggle Preview Panel")
    expect(frame).not.toContain("Switch Context")
    expect(frame).not.toContain("Change Theme")
  })

  test("Enter runs the selected action and closes the palette", async () => {
    const app = await start()
    await app.waitForText("1/128")
    expect(app.store.getState().showPreview).toBe(true)
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("toggle preview")
    await app.settle(20)
    await app.press("RETURN")
    await app.settle(20)
    expect(app.store.getState().overlay).toBeNull()
    expect(app.store.getState().showPreview).toBe(false)
  })

  test("Enter on a different command opens its own dialog, not a stale palette", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("change theme")
    await app.settle(20)
    await app.press("RETURN")
    const frame = await app.waitForText("Theme")
    expect(frame).not.toContain("Command Palette")
    expect(app.store.getState().overlay).toBe("themes")
  })

  test("running Sync Application from the palette opens the real sync confirmation", async () => {
    // Sync needs SyncCommands, which the palette has no prop for — this only works because
    // `run()` invokes the screen's own registered handler rather than a palette-local stand-in.
    const app = await start()
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("sync application")
    await app.settle(20)
    await app.press("RETURN")
    const frame = await app.waitForText("Confirm Sync")
    expect(frame).not.toContain("Command Palette")
    expect(app.store.getState().overlay).toMatchObject({ kind: "sync", mode: "sync" })
  })

  test("running a detail-tab action from the palette switches tabs", async () => {
    // Tab state is local to ApplicationDetailScreen — also only reachable via the real handler.
    const app = await start()
    await app.waitForText("1/128")
    await app.press("RETURN")
    await app.waitForText("Overview")
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("resources tab")
    await app.settle(20)
    await app.press("RETURN")
    await app.waitForText("Deployment/alloy")
    expect(app.frame()).toContain("ReplicaSet")
    expect(app.store.getState().overlay).toBeNull()
  })

  test("Esc cancels without running anything", async () => {
    const app = await start()
    await app.waitForText("1/128")
    const before = app.store.getState().showPreview
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("toggle preview")
    await app.settle(20)
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.store.getState().overlay).toBeNull()
    expect(app.store.getState().showPreview).toBe(before)
  })

  test("a disabled action in a read-only context shows its reason and does nothing when selected", async () => {
    const app = await start({ registry: { readOnlyFlag: true } })
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("sync application")
    const frame = await app.waitForText("✕ Sync Application")
    expect(frame).toMatch(/read-only/)
    await app.press("RETURN")
    await app.settle(20)
    expect(app.frame()).toContain("Command Palette")
    expect(app.store.getState().overlay).toEqual({ kind: "palette" })
  })

  test("shows an empty state when nothing matches", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    await app.waitForText("Command Palette")
    await app.type("zzzznotanaction")
    const frame = await app.waitForText("No matching actions")
    expect(frame).toContain("No matching actions")
  })

  test("stays usable at the minimum terminal width: label and key survive, category is dropped", async () => {
    const app = await start({ width: 40, height: 20 })
    await app.waitForText("1/128")
    await app.press("k", { ctrl: true })
    const frame = await app.waitForText("Command Palette")
    expect(frame).toContain("Enter:Run")
    // There's no room for " · General" beside the full label at this width.
    expect(frame).toContain("Open in Argo…")
    expect(frame).toMatch(/Open in Argo…\s+o\b/)
    expect(frame).not.toContain("General")
  })
})
