/**
 * Pins the process clock so every audit transcript and screenshot is
 * byte-identical between runs. Must be called before any module that reads
 * the clock is imported, which is why `run.ts` imports everything else
 * dynamically after calling it.
 *
 * The instant matches `generateApplications`'s own default reference instant
 * (src/mock/generator.ts) and `scripts/screenshots.ts`, so relative ages
 * ("3d ago") render the same here as in the README screenshots.
 */
export const FIXED_NOW = Date.UTC(2026, 10, 27, 9, 0, 0)

export function installFixedClock(): void {
  class FixedDate extends Date {
    constructor(...args: ConstructorParameters<typeof Date>) {
      if (args.length === 0) super(FIXED_NOW)
      // biome-ignore lint/suspicious/noExplicitAny: forwarding Date's own overloaded constructor
      else super(...(args as any[]))
    }
    static override now(): number {
      return FIXED_NOW
    }
  }
  globalThis.Date = FixedDate as unknown as typeof Date
}
