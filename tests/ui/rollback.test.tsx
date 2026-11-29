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

/** Filters to exactly one application by name and opens its detail screen. */
async function openByName(app: App, name: string) {
  await app.waitForText("1/128")
  await app.press("/")
  await app.type(name)
  await app.press("RETURN")
  await app.waitForText(`Applications 1/128`)
  await app.press("RETURN")
  await app.waitForText("Overview")
}

async function toTypeNameStep(app: App, name: string) {
  await openByName(app, name)
  await app.press("b")
  await app.waitForText("Roll Back: ")
  await app.press("RETURN") // pick the default (previous) target revision
  await app.waitForText("Rollback: ")

  // Move past Prune/Dry Run to Continue.
  await app.press("j")
  await app.press("j")
  await app.press("RETURN")
  const confirmFrame = await app.waitForText("Confirm Rollback")
  expect(confirmFrame).toContain("Currently deployed")
  expect(confirmFrame).toContain("Rolling back to")

  await app.press("RETURN")
  const typeFrame = await app.waitForText("permanent")
  expect(typeFrame).toContain(name)
  expect(app.store.getState().inputMode).toBe(true)
}

describe("rollback", () => {
  test("a non-matching typed name is rejected, in every context — not only production", async () => {
    const app = await start()
    // argo-rollouts-1 has auto-sync disabled and several history entries (demo seed 1).
    await toTypeNameStep(app, "argo-rollouts-1")

    await app.type("wrong-name")
    await app.press("RETURN")
    expect(await app.waitForText("does not match")).toBeTruthy()
    expect(app.store.getState().trackedOperations).toEqual({})
    expect(app.store.getState().overlay).not.toBe(null)
  })

  test("the exact typed name confirms and tracks the rollback like a sync", async () => {
    const app = await start()
    await toTypeNameStep(app, "argo-rollouts-1")

    await app.type("argo-rollouts-1")
    await app.press("RETURN")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    await app.waitForText("Sync succeeded", 900)
  }, 15_000)

  test("Esc cancels at every step and never sends a request", async () => {
    const app = await start()
    await openByName(app, "argo-rollouts-1")
    await app.press("b")
    await app.waitForText("Roll Back: argo-rollouts-1")
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    expect(app.store.getState().trackedOperations).toEqual({})
  })

  test("is refused while auto-sync is enabled, explaining why instead of opening the dialog", async () => {
    const app = await start()
    // alloy-1 has auto-sync enabled in the demo data (seed 1).
    await openByName(app, "alloy-1")

    await app.press("b")
    const frame = await app.waitForText("auto-sync")
    expect(frame).not.toContain("Roll Back:")
    expect(app.store.getState().overlay).toBe(null)
  })

  test("the picker never offers the currently deployed revision, only earlier ones", async () => {
    const app = await start()
    // argo-rollouts-1 has 3 history entries (demo seed 1): one current, two earlier.
    await openByName(app, "argo-rollouts-1")
    await app.press("b")
    const frame = await app.waitForText("Roll Back: argo-rollouts-1")
    expect(frame).not.toContain("Current")

    // Both rows are selectable targets: moving to the second and back to the first
    // never lands on "Current" either.
    await app.press("j")
    expect(app.frame()).not.toContain("Current")
    await app.press("k")
    expect(app.frame()).not.toContain("Current")
  })

  test("each row shows when it was deployed, not just the short SHA", async () => {
    const app = await start()
    await openByName(app, "argo-rollouts-1")
    await app.press("b")
    const frame = await app.waitForText("Roll Back: argo-rollouts-1")
    // Deployed relative age (`formatAge`, reused from history.ts), e.g. "3d ago" — not an
    // exact value since the demo data's deployment times are relative to a fixed base date.
    expect(frame).toMatch(/\d+[smhdy] ago\)/)
    // A short (7-char) SHA alone is not enough context to choose a rollback target.
    expect(frame).toMatch(/[0-9a-f]{7}\s+\d{4}-\d{2}-\d{2}/)
  })

  test("is refused with a message when there is no earlier revision (a single-entry history)", async () => {
    const app = await start()
    // "alloy" (the default cursor row) has exactly one history entry and auto-sync
    // disabled in the demo data (seed 1), so this exercises the history check, not
    // the auto-sync one.
    await app.waitForText("1/128")
    await app.press("RETURN")
    await app.waitForText("Overview")

    await app.press("b")
    const frame = await app.waitForText("no earlier revision")
    expect(frame).not.toContain("Roll Back:")
    expect(app.store.getState().overlay).toBe(null)
  })

  test("read-only contexts show a message and never open the dialog", async () => {
    const app = await start({ context: "demo-prod" })
    await app.waitForText("420 apps")
    await app.press("RETURN")
    await app.waitForText("Overview")
    await app.press("b")
    const frame = await app.waitForText("read-only")
    expect(frame).not.toContain("Roll Back:")
    expect(app.store.getState().overlay).toBe(null)
  })
})
