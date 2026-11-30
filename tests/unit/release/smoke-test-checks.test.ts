import { describe, expect, test } from "bun:test"
import { assertStartupLog, assertVersionOutput } from "../../../scripts/release/smoke-test-checks.ts"

describe("assertVersionOutput", () => {
  test("accepts an exact match, trimming trailing newlines", () => {
    expect(() => assertVersionOutput("argolume 0.1.0\n", "0.1.0")).not.toThrow()
  })
  test("rejects a different version", () => {
    expect(() => assertVersionOutput("argolume 0.1.0\n", "0.2.0")).toThrow(/0\.2\.0.*0\.1\.0/s)
  })
  test("rejects garbage output", () => {
    expect(() => assertVersionOutput("dlopen failed\n", "0.1.0")).toThrow()
  })
})

describe("assertStartupLog", () => {
  test("accepts a clean startup", () => {
    const log = '2026-01-01T00:00:00.000Z INFO argolume 0.1.0 starting {"demo":true}\n'
    expect(() => assertStartupLog(log)).not.toThrow()
  })
  test("rejects a log with no startup line", () => {
    expect(() => assertStartupLog("")).toThrow(/missing the startup line/)
  })
  test("rejects a log containing an ERROR entry", () => {
    const log =
      "2026-01-01T00:00:00.000Z INFO argolume 0.1.0 starting {}\n2026-01-01T00:00:01.000Z ERROR renderer crashed\n"
    expect(() => assertStartupLog(log)).toThrow(/ERROR/)
  })
})
