import { describe, expect, test } from "bun:test"
import { mapWithConcurrency } from "../../src/commands/concurrency.ts"

describe("mapWithConcurrency", () => {
  test("never runs more than `limit` calls at once", async () => {
    const items = [1, 2, 3, 4, 5, 6]
    let active = 0
    let maxActive = 0

    await mapWithConcurrency(items, 2, async (item) => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
      return item
    })

    expect(maxActive).toBeGreaterThan(0)
    expect(maxActive).toBeLessThanOrEqual(2)
  })

  test("processes every item even when some reject", async () => {
    const items = [1, 2, 3, 4]
    const results = await mapWithConcurrency(items, 2, async (item) => {
      if (item === 3) throw new Error("boom")
      return item * 10
    })

    expect(results).toHaveLength(4)
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3)
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1)
    const failed = results.find((r) => r.index === 2)
    expect(failed?.status).toBe("rejected")
    expect((failed?.error as Error | undefined)?.message).toBe("boom")
  })

  test("one rejection does not stop the others from running", async () => {
    const items = ["a", "fail", "c", "d"]
    const started: string[] = []
    const results = await mapWithConcurrency(items, 1, async (item) => {
      started.push(item)
      if (item === "fail") throw new Error("nope")
      return item.toUpperCase()
    })

    expect(started).toEqual(items)
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled", "fulfilled"])
  })

  test("results are ordered by input index regardless of completion order", async () => {
    const items = [
      { id: "slow", delayMs: 30 },
      { id: "fast", delayMs: 0 },
    ]
    const results = await mapWithConcurrency(items, 2, async (item) => {
      await new Promise((r) => setTimeout(r, item.delayMs))
      return item.id
    })

    expect(results.map((r) => r.value)).toEqual(["slow", "fast"])
  })

  test("reports progress exactly once per completed item", async () => {
    const items = [1, 2, 3]
    const progress: Array<[number, number]> = []
    await mapWithConcurrency(
      items,
      1,
      async (item) => item,
      (done, total) => progress.push([done, total]),
    )
    // Concurrency 1 makes completion order deterministic.
    expect(progress).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ])
  })

  test("an empty input resolves to an empty array without calling fn", async () => {
    let calls = 0
    const results = await mapWithConcurrency([], 3, async () => {
      calls++
    })
    expect(results).toEqual([])
    expect(calls).toBe(0)
  })
})
