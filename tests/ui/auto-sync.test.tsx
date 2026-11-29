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

describe("auto-sync toggle", () => {
  test("enabling with prune and self-heal confirms what happens next, applies, and the new state is visible", async () => {
    const app = await start()
    // argo-rollouts-1 has auto-sync disabled in the demo data (seed 1).
    await openByName(app, "argo-rollouts-1")
    expect(app.frame()).toContain("Disabled (manual)")

    await app.press("a")
    await app.waitForText("Auto-Sync: argo-rollouts-1")
    expect(app.frame()).toContain("[ ] Auto-Sync")

    await app.press("RETURN") // toggle Auto-Sync on
    expect(app.frame()).toContain("[x] Auto-Sync")
    expect(app.frame()).toContain("Prune")
    expect(app.frame()).toContain("Self Heal")

    await app.press("j") // Prune
    await app.press("RETURN")
    await app.press("j") // Self Heal
    await app.press("RETURN")
    await app.press("j") // Continue
    await app.press("RETURN")

    const confirmFrame = await app.waitForText("Confirm Auto-Sync Change")
    expect(confirmFrame).toContain("Disabled (manual)")
    expect(confirmFrame).toContain("Enabled")
    expect(confirmFrame).toContain("revert")
    expect(confirmFrame).toContain("delete")

    await app.press("RETURN")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    await app.waitForText("Auto-sync enabled")

    await app.waitForText("prune: on  self-heal: on")
  })

  test("disabling is confirmed and applied", async () => {
    const app = await start()
    // alloy-1 has auto-sync enabled (prune and self-heal on) in the demo data (seed 1).
    await openByName(app, "alloy-1")

    await app.press("a")
    await app.waitForText("Auto-Sync: alloy-1")
    expect(app.frame()).toContain("[x] Auto-Sync")

    await app.press("RETURN") // toggle Auto-Sync off
    await app.press("j") // Continue (only Auto-Sync + Continue remain once disabled)
    await app.press("RETURN")

    const confirmFrame = await app.waitForText("Confirm Auto-Sync Change")
    expect(confirmFrame).toContain("Enabled")
    expect(confirmFrame).toContain("Disabled (manual)")

    await app.press("RETURN")
    await app.settle(20)
    await app.waitForText("Auto-sync disabled")
  })

  test("Esc cancels without applying anything", async () => {
    const app = await start()
    await openByName(app, "argo-rollouts-1")
    await app.press("a")
    await app.waitForText("Auto-Sync: argo-rollouts-1")
    await app.press("ESCAPE")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    expect(app.frame()).toContain("Disabled (manual)")
  })

  test("read-only contexts show a message and never open the dialog", async () => {
    const app = await start({ context: "demo-prod" })
    await app.waitForText("420 apps")
    await app.press("RETURN")
    await app.waitForText("Overview")
    await app.press("a")
    const frame = await app.waitForText("read-only")
    expect(frame).not.toContain("Auto-Sync:")
    expect(app.store.getState().overlay).toBe(null)
  })
})
