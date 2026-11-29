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

/** Opens the view switcher and selects the Nth view down from Applications (0 = Applications itself). */
async function openView(app: App, downPresses: number) {
  await app.press("v")
  for (let i = 0; i < downPresses; i++) await app.press("j")
  await app.press("RETURN")
}

async function switchContext(app: App, downPresses: number) {
  await app.press("c")
  for (let i = 0; i < downPresses; i++) await app.press("j")
  await app.press("RETURN")
}

describe("view switcher", () => {
  test("v opens a dialog listing all five views", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await app.press("v")
    const frame = await app.waitForText("Switch View")
    expect(frame).toContain("Applications")
    expect(frame).toContain("ApplicationSets")
    expect(frame).toContain("Projects")
    expect(frame).toContain("Clusters")
    expect(frame).toContain("Repositories")
    await app.press("ESCAPE")
    await app.waitForText("Applications 128")
  })
})

describe("ApplicationSets screen", () => {
  test("reaching it from the demo backend shows generators and owned applications, Esc returns to the list", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await openView(app, 1)
    const frame = await app.waitForText("ApplicationSets")
    expect(app.store.getState().screen.name).toBe("applicationsets")
    expect(frame).toContain("platform-components")
    expect(frame).toContain("observability-stack")
    expect(frame).toContain("list")
    await app.press("ESCAPE")
    await app.waitForText("Applications 128")
    expect(app.store.getState().screen.name).toBe("applications")
  })

  test("a context with no ApplicationSets shows the empty state, not a broken screen", async () => {
    const app = await start()
    await switchContext(app, 1) // demo-stg
    await app.waitForText("64 apps")
    await openView(app, 1)
    const frame = await app.waitForText("No ApplicationSets in this context.")
    expect(frame).toContain("ApplicationSets (0)")
  })
})

describe("Projects screen", () => {
  test("shows the default project plus one per component group, with destinations and repos", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await openView(app, 2)
    const frame = await app.waitForText("Projects")
    expect(app.store.getState().screen.name).toBe("projects")
    expect(frame).toContain("default")
    expect(frame).toContain("observability")
  })
})

describe("Clusters screen", () => {
  test("shows a failing connection as clear text, not color alone", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await openView(app, 3)
    const frame = await app.waitForText("Clusters")
    expect(app.store.getState().screen.name).toBe("clusters")
    expect(frame).toContain("in-cluster")
    expect(frame).toContain("Failed")
    expect(frame).toContain("Successful")
  })
})

describe("Repositories screen", () => {
  test("shows credential configuration as configured/not configured, never a value", async () => {
    const app = await start()
    await app.waitForText("1/128")
    await openView(app, 4)
    const frame = await app.waitForText("Repositories")
    expect(app.store.getState().screen.name).toBe("repositories")
    expect(frame).toContain("configured")
    expect(frame).toContain("not configured")
    expect(frame).not.toContain("demo-generated")
  })
})

describe("generic error rendering for the entity screens", () => {
  test("a failing context shows a clear error message instead of an empty or broken screen", async () => {
    const app = await start()
    await switchContext(app, 3) // demo-auth-error
    await openView(app, 3) // Clusters
    const frame = await app.waitForText("Authentication error")
    expect(frame).toContain("Clusters")
  })
})
