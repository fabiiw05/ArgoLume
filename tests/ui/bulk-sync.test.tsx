import { afterEach, describe, expect, test } from "bun:test"
import { renderApp } from "../helpers/render-app.tsx"

type App = Awaited<ReturnType<typeof renderApp>>
let current: App | undefined

async function start(options: Parameters<typeof renderApp>[0] = {}) {
  current = await renderApp(options)
  return current
}

/** Moves from the options step's default cursor (Prune) to Continue and confirms. */
async function continueFromOptions(app: App) {
  await app.press("j")
  await app.press("j")
  await app.press("j")
  await app.press("RETURN")
}

afterEach(async () => {
  await current?.destroy()
  current = undefined
})

describe("multi-selection", () => {
  test("space toggles selection of the row under the cursor and the count appears", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press(" ")
    expect(app.frame()).toContain("(1 selected)")
    // Toggling advances the cursor, so consecutive selects don't need re-pressing j.
    expect(app.frame()).toContain("2/128")
  })

  test("x toggles the same selection as space, and toggling again clears it", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("x")
    expect(app.frame()).toContain("(1 selected)")
    await app.press("k")
    await app.press("x")
    expect(app.frame()).not.toContain("selected)")
    expect(app.store.getState().selection.size).toBe(0)
  })

  test("ctrl+a selects only the currently filtered set", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("/")
    await app.type("grafana")
    await app.press("RETURN")
    await app.waitForText("Applications 7/128")
    await app.press("a", { ctrl: true })
    expect(app.frame()).toContain("(7 selected)")
    expect(app.store.getState().selection.size).toBe(7)
  })

  test("X clears the whole selection", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("x")
    await app.press("x")
    expect(app.frame()).toContain("(2 selected)")
    await app.press("X")
    expect(app.frame()).not.toContain("selected)")
    expect(app.store.getState().selection.size).toBe(0)
  })
})

describe("bulk sync dialog", () => {
  test("s with a selection opens the bulk dialog listing the selected applications", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("x")
    await app.press("s")
    const frame = await app.waitForText("Bulk Sync: 1 application")
    expect(frame).toContain("alloy")
    expect(app.store.getState().overlay).toEqual({ kind: "bulk" })
  })

  test("Esc cancels at every step and never sends a request", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("x")
    await app.press("s")
    await app.waitForText("Bulk Sync: 1 application")
    await continueFromOptions(app)
    await app.waitForText("Confirm Bulk Sync")
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    expect(app.store.getState().trackedOperations).toEqual({})
    expect(app.frame()).not.toContain("syncing:")
  })

  test("confirming runs every selected application and the summary reports the results", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("x")
    await app.press("x")
    await app.press("s")
    await app.waitForText("Bulk Sync: 2 applications")
    await continueFromOptions(app)
    await app.waitForText("Confirm Bulk Sync")
    await app.press("RETURN")
    const summary = await app.waitForText("Bulk Sync Summary", 900)
    const succeeded = Number(summary.match(/Succeeded: (\d+)/)?.[1])
    const failed = Number(summary.match(/Failed: (\d+)/)?.[1])
    expect(succeeded + failed).toBe(2)
    await app.press("RETURN")
    expect(app.store.getState().overlay).toBe(null)
  }, 15_000)

  test("prune demands a second, distinct acknowledgement", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("x")
    await app.press("s")
    await app.waitForText("Bulk Sync: 1 application")

    await app.press("RETURN")
    expect(app.frame()).toContain("[x] Prune")

    await app.press("j")
    await app.press("j")
    await app.press("j")
    await app.press("RETURN")
    const confirmFrame = await app.waitForText("Confirm Bulk Sync")
    expect(confirmFrame).toContain("prune")

    await app.press("RETURN")
    const dangerFrame = await app.waitForText("Confirm destructive bulk sync")
    expect(dangerFrame).toContain("Cancel")
    expect(dangerFrame).toContain("Yes, prune 1 application")
    expect(app.store.getState().overlay).toEqual({ kind: "bulk" })
  })

  test("read-only contexts never open the bulk dialog, and say why", async () => {
    const app = await start({ context: "demo-prod" })
    await app.waitForText("420 apps")
    await app.press("x")
    await app.press("s")
    const frame = await app.waitForText("read-only")
    expect(frame).not.toContain("Bulk Sync:")
    expect(app.store.getState().overlay).toBe(null)
  })

  test("production contexts reject a non-matching typed context name", async () => {
    const app = await start()
    await app.waitForText("1/128")
    const info = app.services.contexts.get("demo-dev")
    if (!info) throw new Error("expected demo-dev context to exist")
    const mutableInfo: { production: boolean } = info
    mutableInfo.production = true

    await app.press("x")
    await app.press("s")
    await app.waitForText("Bulk Sync: 1 application")
    await continueFromOptions(app)
    await app.waitForText("Confirm Bulk Sync")
    await app.press("RETURN")
    const frame = await app.waitForText("PRODUCTION")
    expect(frame).toContain("Type")
    expect(app.store.getState().inputMode).toBe(true)

    await app.type("wrong-name")
    await app.press("RETURN")
    expect(await app.waitForText("does not match")).toBeTruthy()
    expect(app.store.getState().trackedOperations).toEqual({})
    expect(app.store.getState().overlay).not.toBe(null)
  })

  test("production contexts accept the exact typed context name", async () => {
    const app = await start()
    await app.waitForText("1/128")
    const info = app.services.contexts.get("demo-dev")
    if (!info) throw new Error("expected demo-dev context to exist")
    const mutableInfo: { production: boolean } = info
    mutableInfo.production = true

    await app.press("x")
    await app.press("s")
    await app.waitForText("Bulk Sync: 1 application")
    await continueFromOptions(app)
    await app.waitForText("Confirm Bulk Sync")
    await app.press("RETURN")
    await app.waitForText("PRODUCTION")
    expect(app.store.getState().inputMode).toBe(true)

    await app.type("demo-dev")
    await app.press("RETURN")
    await app.waitForText("syncing: 1")
    expect(app.store.getState().inputMode).toBe(false)
  }, 15_000)
})
