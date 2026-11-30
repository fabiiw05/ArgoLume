import { describe, expect, test } from "bun:test"
import { assertVersionMatches, versionFromTag } from "../../../scripts/release/check-version.ts"

describe("versionFromTag", () => {
  test("strips the leading v", () => {
    expect(versionFromTag("v0.1.0")).toBe("0.1.0")
    expect(versionFromTag("v1.2.3-rc.1")).toBe("1.2.3-rc.1")
  })
  test("rejects tags without a leading v or with the wrong shape", () => {
    expect(() => versionFromTag("0.1.0")).toThrow(/not a valid/)
    expect(() => versionFromTag("vlatest")).toThrow(/not a valid/)
    expect(() => versionFromTag("v1.2")).toThrow(/not a valid/)
  })
})

describe("assertVersionMatches", () => {
  test("passes when the tag and package.json agree", () => {
    expect(() => assertVersionMatches("0.1.0", "0.1.0")).not.toThrow()
  })
  test("fails loudly on a mismatch, naming both versions", () => {
    expect(() => assertVersionMatches("0.2.0", "0.1.0")).toThrow(/"0.2.0".*"0.1.0"/s)
  })
})
