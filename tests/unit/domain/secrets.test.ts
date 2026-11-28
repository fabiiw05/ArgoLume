import { describe, expect, test } from "bun:test"
import {
  isSecretKind,
  maskManifestText,
  maskSecretDiffLine,
  SECRET_MASK,
} from "../../../src/domain/secrets.ts"

describe("isSecretKind", () => {
  test("is case-insensitive and false for other kinds or undefined", () => {
    expect(isSecretKind("Secret")).toBe(true)
    expect(isSecretKind("secret")).toBe(true)
    expect(isSecretKind("ConfigMap")).toBe(false)
    expect(isSecretKind(undefined)).toBe(false)
  })
})

describe("maskSecretDiffLine", () => {
  test("masks the value half of a key: value line for a Secret", () => {
    expect(maskSecretDiffLine("  password: c2VjcmV0", "Secret")).toBe(`  password: ${SECRET_MASK}`)
  })

  test("leaves non-Secret resources untouched", () => {
    expect(maskSecretDiffLine("  LOG_LEVEL: debug", "ConfigMap")).toBe("  LOG_LEVEL: debug")
  })

  test("leaves lines that are not key:value pairs untouched", () => {
    expect(maskSecretDiffLine("  - just a list item", "Secret")).toBe("  - just a list item")
  })

  test("never leaks the original value when masking applies", () => {
    expect(maskSecretDiffLine("  token: s3cr3t-value", "Secret")).not.toContain("s3cr3t-value")
  })
})

describe("maskManifestText", () => {
  test("masks values under data: in a YAML Secret manifest", () => {
    const text =
      "apiVersion: v1\nkind: Secret\nmetadata:\n  name: x\ndata:\n  password: c2VjcmV0\n  token: YWJj\n"
    const masked = maskManifestText(text, "Secret")
    expect(masked).not.toContain("c2VjcmV0")
    expect(masked).not.toContain("YWJj")
    expect(masked).toContain(`password: ${SECRET_MASK}`)
    expect(masked).toContain(`token: ${SECRET_MASK}`)
    expect(masked).toContain("kind: Secret")
  })

  test("stops masking once the data: block ends (dedented)", () => {
    const text = "data:\n  password: secret\nspec:\n  replicas: 3\n"
    const masked = maskManifestText(text, "Secret")
    expect(masked).toContain("replicas: 3")
    expect(masked).not.toContain("secret\n")
  })

  test("masks values under data/stringData in a JSON Secret manifest", () => {
    const text = '{"kind":"Secret","data":{"password":"c2VjcmV0","token":"YWJj"}}'
    const masked = maskManifestText(text, "Secret")
    expect(masked).not.toContain("c2VjcmV0")
    expect(masked).not.toContain("YWJj")
    expect(masked).toContain('"password":"••••••"')
  })

  test("preserves CRLF line endings", () => {
    const text = "data:\r\n  password: secret\r\n"
    const masked = maskManifestText(text, "Secret")
    expect(masked).toContain("\r\n")
    expect(masked.split("\r\n").length).toBe(text.split("\r\n").length)
  })

  test("leaves ConfigMap manifests untouched", () => {
    const text = "data:\n  LOG_LEVEL: debug\n"
    expect(maskManifestText(text, "ConfigMap")).toBe(text)
  })

  test("leaves empty text untouched", () => {
    expect(maskManifestText("", "Secret")).toBe("")
  })
})
