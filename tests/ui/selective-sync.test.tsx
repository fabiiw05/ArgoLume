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

async function openResourcesTab(app: App) {
  await app.waitForText("1/128")
  await app.press("RETURN")
  await app.waitForText("Overview")
  await app.press("2")
  await app.waitForText("Deployment/alloy")
}

describe("selective sync", () => {
  test("x on an unmanaged child (ReplicaSet) selects its managed parent (Deployment) instead, with an explanation", async () => {
    const app = await start()
    await openResourcesTab(app)

    // ConfigMap sorts first and is selected by default; move onto the ReplicaSet (Deployment's only child).
    await app.press("j") // Deployment
    await app.press("j") // ReplicaSet
    await app.press("x")

    const frame = await app.waitForText("not individually syncable")
    expect(frame).toContain("Deployment/alloy")
    expect(app.store.getState().overlay).toBe(null) // only a toast, no dialog yet

    await app.press("s")
    const dialogFrame = await app.waitForText("Selective Sync")
    expect(dialogFrame).toContain("only the 1 resource")
    expect(dialogFrame).toContain("Deployment/alloy")
    expect(app.store.getState().overlay).toMatchObject({ kind: "sync", mode: "selectiveSync" })
  })

  test("confirming a selective sync runs and tracks only that sync, not the whole application's normal sync flow", async () => {
    const app = await start()
    await openResourcesTab(app)
    await app.press("j") // Deployment (a resource Argo CD tracks sync for)
    await app.press("x")
    await app.waitForText("Resources")

    await app.press("s")
    await app.waitForText("Selective Sync")
    await app.press("RETURN")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    await app.waitForText("Sync succeeded", 900)
  }, 15_000)

  test("X clears the resource selection, and s then opens a normal full-application sync", async () => {
    const app = await start()
    await openResourcesTab(app)
    await app.press("j") // Deployment
    await app.press("x")
    expect(app.frame()).toContain("[x]")

    await app.press("X")
    expect(app.frame()).not.toContain("[x]")

    await app.press("s")
    const frame = await app.waitForText("Confirm Sync")
    expect(frame).not.toContain("Selective")
    expect(app.store.getState().overlay).toMatchObject({ kind: "sync", mode: "sync" })
  })
})
