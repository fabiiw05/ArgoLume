import { describe, expect, test } from "bun:test"
import { createAppStore } from "../../src/stores/app-store.ts"

describe("app-store operation tracking", () => {
  test("trackOperation and untrackOperation update trackedOperations", () => {
    const store = createAppStore()
    expect(store.getState().trackedOperations).toEqual({})

    store.getState().trackOperation({ appKey: "ns/app", ref: { name: "app", namespace: "ns" }, startedAt: 1 })
    expect(Object.keys(store.getState().trackedOperations)).toEqual(["ns/app"])

    store.getState().untrackOperation("ns/app")
    expect(store.getState().trackedOperations).toEqual({})
  })

  test("untrackOperation is a no-op for an unknown key", () => {
    const store = createAppStore()
    const before = store.getState().trackedOperations
    store.getState().untrackOperation("missing")
    expect(store.getState().trackedOperations).toBe(before)
  })

  test("setInputMode toggles inputMode directly, independent of the filter", () => {
    const store = createAppStore()
    store.getState().setInputMode(true)
    expect(store.getState().inputMode).toBe(true)
    store.getState().setInputMode(false)
    expect(store.getState().inputMode).toBe(false)
  })

  test("setOverlay accepts a sync dialog descriptor", () => {
    const store = createAppStore()
    store.getState().setOverlay({ kind: "sync", appKey: "ns/app", mode: "syncOptions" })
    expect(store.getState().overlay).toEqual({ kind: "sync", appKey: "ns/app", mode: "syncOptions" })
  })

  test("switching context clears tracked operations, overlay and input mode", () => {
    const store = createAppStore({ contextName: "a" })
    store.getState().trackOperation({ appKey: "ns/app", ref: { name: "app" }, startedAt: 1 })
    store.getState().setOverlay("help")
    store.getState().setInputMode(true)

    store.getState().setContext("b")

    expect(store.getState()).toMatchObject({
      contextName: "b",
      overlay: null,
      inputMode: false,
      trackedOperations: {},
    })
  })
})
