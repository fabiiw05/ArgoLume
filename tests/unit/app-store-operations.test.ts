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

  test("setOverlay accepts the command palette and bulk dialog descriptors", () => {
    const store = createAppStore()
    store.getState().setOverlay({ kind: "palette" })
    expect(store.getState().overlay).toEqual({ kind: "palette" })
    store.getState().setOverlay({ kind: "bulk" })
    expect(store.getState().overlay).toEqual({ kind: "bulk" })
  })
})

describe("app-store selection", () => {
  test("starts empty", () => {
    expect(createAppStore().getState().selection).toEqual(new Set())
  })

  test("toggleSelection adds and removes a key", () => {
    const store = createAppStore()
    store.getState().toggleSelection("ns/a")
    expect(store.getState().selection).toEqual(new Set(["ns/a"]))
    store.getState().toggleSelection("ns/a")
    expect(store.getState().selection).toEqual(new Set())
  })

  test("selectAll replaces the selection with exactly the given keys", () => {
    const store = createAppStore()
    store.getState().toggleSelection("stale")
    store.getState().selectAll(["ns/a", "ns/b"])
    expect(store.getState().selection).toEqual(new Set(["ns/a", "ns/b"]))
  })

  test("invertSelection toggles membership of each given key", () => {
    const store = createAppStore()
    store.getState().selectAll(["ns/a", "ns/b"])
    store.getState().invertSelection(["ns/b", "ns/c"])
    expect(store.getState().selection).toEqual(new Set(["ns/a", "ns/c"]))
  })

  test("clearSelection empties it", () => {
    const store = createAppStore()
    store.getState().selectAll(["ns/a"])
    store.getState().clearSelection()
    expect(store.getState().selection).toEqual(new Set())
  })

  test("selection survives polling/re-sorting (no store action touches it) but is cleared by setContext, openDetail and back", () => {
    const store = createAppStore({ contextName: "a" })
    store.getState().selectAll(["ns/a", "ns/b"])
    store.getState().setCursor("ns/a")
    store.getState().cycleSort(1)
    expect(store.getState().selection).toEqual(new Set(["ns/a", "ns/b"]))

    store.getState().openDetail({ key: "ns/a", name: "a", namespace: "ns" })
    expect(store.getState().selection).toEqual(new Set())

    store.getState().selectAll(["ns/a", "ns/b"])
    store.getState().back()
    expect(store.getState().selection).toEqual(new Set())

    store.getState().selectAll(["ns/a", "ns/b"])
    store.getState().setContext("b")
    expect(store.getState().selection).toEqual(new Set())
  })
})
