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

describe("sync confirmation", () => {
  test("s opens a confirmation dialog naming the context, app and current status", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("s")
    const frame = await app.waitForText("Confirm Sync")
    expect(frame).toContain("Operation:")
    expect(frame).toContain("demo-dev")
    expect(frame).toContain("alloy")
    expect(frame).toContain("Project:")
    expect(frame).toContain("Destination:")
    expect(app.store.getState().overlay).toMatchObject({ kind: "sync", mode: "sync" })
  })

  test("Esc cancels at every step and never sends a request", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("s")
    await app.waitForText("Confirm Sync")
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    expect(app.store.getState().trackedOperations).toEqual({})
    expect(app.frame()).not.toContain("syncing:")
  })

  test("Enter confirms the sync; footer shows it in flight, then a success toast once it settles", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("s")
    await app.waitForText("Confirm Sync")
    await app.press("RETURN")
    await app.waitForText("syncing: 1")
    await app.waitForText("Sync succeeded", 900)
    await app.settle(20)
    expect(app.store.getState().trackedOperations).toEqual({})
  }, 15_000)

  test("S opens the sync options dialog; prune demands a second, distinct acknowledgement", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("S")
    await app.waitForText("Sync Options")

    // Toggle Prune (first row).
    await app.press("RETURN")
    expect(app.frame()).toContain("[x] Prune")

    // Move to "Continue" (dryRun, force, continue) and proceed to the confirm step.
    await app.press("j")
    await app.press("j")
    await app.press("j")
    await app.press("RETURN")
    const confirmFrame = await app.waitForText("Confirm Sync Options")
    expect(confirmFrame).toContain("prune")

    // Confirming a dangerous option opens a distinct danger step, not a plain Enter.
    await app.press("RETURN")
    const dangerFrame = await app.waitForText("Confirm destructive sync")
    expect(dangerFrame).toContain("Cancel")
    expect(dangerFrame).toContain("Yes, prune this sync")
    expect(app.store.getState().overlay).toMatchObject({ kind: "sync", mode: "syncOptions" })
  })

  test("read-only contexts show a message and never open a confirmation dialog", async () => {
    const app = await start({ context: "demo-prod" })
    await app.waitForText("420 apps")
    await app.press("s")
    const frame = await app.waitForText("read-only")
    expect(frame).not.toContain("Confirm Sync")
    expect(app.store.getState().overlay).toBe(null)
  })

  test("production contexts reject a non-matching typed name", async () => {
    const app = await start()
    await app.waitForText("1/128")
    const info = app.services.contexts.get("demo-dev")
    if (!info) throw new Error("expected demo-dev context to exist")
    // demo-prod is also read-only, so it cannot exercise this path; mark a writable
    // demo context as production in-memory to test the typed-name requirement.
    const mutableInfo: { production: boolean } = info
    mutableInfo.production = true

    await app.press("s")
    await app.waitForText("Confirm Sync")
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

  test("production contexts accept the exact typed application name", async () => {
    const app = await start()
    await app.waitForText("1/128")
    const info = app.services.contexts.get("demo-dev")
    if (!info) throw new Error("expected demo-dev context to exist")
    const mutableInfo: { production: boolean } = info
    mutableInfo.production = true

    await app.press("s")
    await app.waitForText("Confirm Sync")
    await app.press("RETURN")
    await app.waitForText("PRODUCTION")
    expect(app.store.getState().inputMode).toBe(true)

    await app.type("alloy")
    await app.press("RETURN")
    await app.waitForText("syncing: 1")
    expect(app.store.getState().inputMode).toBe(false)
  }, 15_000)
})

describe("refresh", () => {
  test("plain refresh runs immediately without a confirmation dialog", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("r")
    await app.settle(50)
    expect(app.store.getState().overlay).toBe(null)
  })

  test("hard refresh requires confirmation", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("R")
    const frame = await app.waitForText("Confirm Hard Refresh")
    expect(frame).toContain("demo-dev")
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
  })
})
