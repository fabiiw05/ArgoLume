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

async function openDetail(app: App) {
  await app.waitForText("1/128")
  await app.press("RETURN")
  await app.waitForText("Overview")
}

describe("detail tabs", () => {
  test("Tab and the number keys switch tabs and each renders its own content", async () => {
    const app = await start()
    await openDetail(app)
    expect(app.frame()).toContain("Destination")

    await app.press("2")
    await app.waitForText("Deployment/alloy")
    expect(app.frame()).toContain("ReplicaSet")
    expect(app.frame()).toContain("Degraded")

    await app.press("3")
    await app.waitForText("Modified")
    expect(app.frame()).toContain("Service")
    expect(app.frame()).toContain("ConfigMap")

    await app.press("4")
    await app.waitForText("(live)")

    await app.press("5")
    await app.waitForText("heartbeat 0")
    expect(app.frame()).toContain("level=info")

    await app.press("6")
    await app.waitForText("BackOff")
    expect(app.frame()).toContain("Scheduled")
    expect(app.frame()).toContain("Warning")

    await app.press("7")
    await app.waitForText("Current")
    expect(app.frame()).toContain("Deployed")
    // The demo history carries the app's source(s), so they are listed per revision.
    expect(app.frame()).toContain("charts.example.com/alloy")

    // Tab cycles back round to Overview.
    await app.press("1")
    await app.waitForText("Destination")

    await app.press("TAB")
    await app.waitForText("Deployment/alloy")
    await app.press("TAB", { shift: true })
    await app.waitForText("Destination")
  })

  test("enter expands and collapses a resource, showing a hidden-descendant count", async () => {
    const app = await start()
    await openDetail(app)
    await app.press("2")
    await app.waitForText("Deployment/alloy")
    expect(app.frame()).toContain("ReplicaSet")

    // ConfigMap sorts first and is selected by default; move down onto Deployment.
    await app.press("j")
    await app.press("RETURN")
    const collapsed = await app.waitForText("Deployment/alloy")
    expect(collapsed).not.toContain("ReplicaSet")
    expect(collapsed).toMatch(/\(\+\d+\)/)

    await app.press("RETURN")
    await app.waitForText("ReplicaSet")
    expect(app.frame()).not.toMatch(/\(\+\d+\)/)
  })

  test("the diff tab shows the changed lines Argo CD reports, with Secret values masked", async () => {
    const app = await start()
    await openDetail(app)
    await app.press("3")
    await app.waitForText("Modified")

    // A real change from the live/desired states, not from the removed `diff` field.
    const frame = app.frame()
    expect(frame).toContain("port: 8080")
    expect(frame).toContain("port: 80")
    expect(frame).toContain("No differences")

    await app.press("G")
    const bottom = await app.waitForText("password")
    expect(bottom).toContain("••••••")
    expect(bottom).toContain("Hook (not compared)")
    expect(bottom).not.toContain("czNjcjN0LXZhbHVl")

    await app.press("m")
    await app.waitForText("czNjcjN0LXZhbHVl")
  })

  test("Secret values are masked by default in the manifest viewer and m reveals them", async () => {
    const app = await start()
    await openDetail(app)
    await app.press("4")
    await app.waitForText("(live)")
    await app.press("G")
    await app.waitForText("••••••")
    expect(app.frame()).not.toContain("czNjcjN0LXZhbHVl")

    await app.press("m")
    await app.waitForText("czNjcjN0LXZhbHVl")
    expect(app.frame()).not.toContain("••••••")

    await app.press("m")
    await app.waitForText("••••••")
  })

  test("the logs tab streams lines and a return visit restarts cleanly", async () => {
    const app = await start()
    await openDetail(app)
    await app.press("5")
    await app.waitForText("heartbeat 0")
    expect(app.frame()).toContain("alloy-pod-0")

    await app.press("1")
    await app.waitForText("Destination")

    await app.press("5")
    await app.waitForText("heartbeat 0")
  })

  test("per-tab scroll offsets stay independent when switching tabs", async () => {
    const app = await start()
    await openDetail(app)
    await app.press("G")
    await app.waitForText("Sync Policy")

    await app.press("6")
    await app.waitForText("BackOff")

    await app.press("1")
    expect(app.frame()).toContain("Sync Policy")
  })

  test("at 80 columns, switching to History actually shows it active", async () => {
    const app = await start({ width: 80 })
    await openDetail(app)
    await app.press("7")
    const frame = await app.waitForText("History")
    expect(frame).toContain("Overview")

    const spans = app.setup.captureSpans()
    const tabBarLine = spans.lines.find((line) => line.spans.some((s) => s.text.includes("History")))
    expect(tabBarLine).toBeDefined()
    const historySpan = tabBarLine?.spans.find((s) => s.text.includes("History"))
    const overviewSpan = tabBarLine?.spans.find((s) => s.text.includes("Overview"))
    expect(historySpan).toBeDefined()
    expect(overviewSpan).toBeDefined()
    // The active tab carries a distinct background, not just different text.
    expect(historySpan?.bg).not.toEqual(overviewSpan?.bg)
  })
})

describe("detail sync", () => {
  test("s opens the confirmation dialog and completes a sync", async () => {
    const app = await start()
    await openDetail(app)
    await app.press("s")
    await app.waitForText("Confirm Sync")
    await app.press("RETURN")
    await app.settle(20)
    expect(app.store.getState().overlay).toBe(null)
    await app.waitForText("Sync succeeded", 900)
  }, 15_000)

  test("a read-only context shows the read-only message instead of a dialog", async () => {
    const app = await start({ context: "demo-prod" })
    await app.waitForText("420 apps")
    await app.press("RETURN")
    await app.waitForText("Overview")
    await app.press("s")
    const frame = await app.waitForText("read-only")
    expect(frame).not.toContain("Confirm Sync")
    expect(app.store.getState().overlay).toBe(null)
  })
})
