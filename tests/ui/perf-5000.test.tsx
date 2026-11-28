import { afterEach, describe, expect, test } from "bun:test"
import { renderApp } from "../helpers/render-app.tsx"

/**
 * Whole-render-path regression tests at 5,000 applications. Thresholds are
 * generous (loose enough not to be flaky on a loaded machine, per
 * `tests/unit/filter.test.ts`) — they exist to catch an accidental
 * algorithmic regression (e.g. an O(n²) path), not to assert a specific
 * latency.
 */

type App = Awaited<ReturnType<typeof renderApp>>
let current: App | undefined

afterEach(async () => {
  await current?.destroy()
  current = undefined
})

async function start() {
  current = await renderApp({ registry: { env: { ARGOLUME_DEMO_APPS: "5000" } } })
  return current
}

describe("whole-app render path @ 5000 applications", () => {
  test("initial render completes quickly", async () => {
    const t0 = performance.now()
    const app = await start()
    await app.waitForText("1/5000")
    expect(performance.now() - t0).toBeLessThan(3000)
  })

  test("typing into the filter stays responsive", async () => {
    const app = await start()
    await app.waitForText("1/5000")
    const t0 = performance.now()
    await app.press("/")
    await app.type("grafana")
    await app.press("RETURN")
    await app.waitForText("Applications ")
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  test("cursor movement and paging stay responsive", async () => {
    const app = await start()
    await app.waitForText("1/5000")
    const t0 = performance.now()
    for (let i = 0; i < 20; i++) await app.press("j")
    await app.press("ctrl+d", { ctrl: true })
    await app.press("G")
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  test("sorting stays responsive", async () => {
    const app = await start()
    await app.waitForText("1/5000")
    const t0 = performance.now()
    await app.press(">")
    await app.press("!")
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  test("opening the detail screen stays responsive", async () => {
    const app = await start()
    await app.waitForText("1/5000")
    const t0 = performance.now()
    await app.press("RETURN")
    await app.waitForText("Overview")
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  test("resizing stays responsive", async () => {
    const app = await start()
    await app.waitForText("1/5000")
    const t0 = performance.now()
    await app.resize(200, 50)
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  test("selecting all 5000 rows, and the resulting selection rendering, stay responsive", async () => {
    const app = await start()
    await app.waitForText("1/5000")
    const t0 = performance.now()
    await app.press("a", { ctrl: true })
    await app.waitForText("(5000 selected)")
    for (let i = 0; i < 20; i++) await app.press("j")
    expect(performance.now() - t0).toBeLessThan(2000)
    expect(app.store.getState().selection.size).toBe(5000)
  })
})
