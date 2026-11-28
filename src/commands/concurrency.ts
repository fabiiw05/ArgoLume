/** One item's outcome, in input order regardless of completion order. */
export interface ConcurrencyResult<T, R> {
  item: T
  index: number
  status: "fulfilled" | "rejected"
  value?: R
  error?: unknown
}

/**
 * Runs `fn` over `items` with at most `limit` calls in flight at once.
 * Every item is attempted even if others reject; the returned array is
 * ordered by input index, not completion order.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  onProgress?: (done: number, total: number) => void,
): Promise<ConcurrencyResult<T, R>[]> {
  const total = items.length
  const results: ConcurrencyResult<T, R>[] = new Array(total)
  let nextIndex = 0
  let done = 0

  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex++
      if (index >= total) return
      const item = items[index] as T
      try {
        const value = await fn(item, index)
        results[index] = { item, index, status: "fulfilled", value }
      } catch (error) {
        results[index] = { item, index, status: "rejected", error }
      }
      done++
      onProgress?.(done, total)
    }
  }

  const workerCount = Math.max(1, Math.min(limit, total))
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  return results
}
