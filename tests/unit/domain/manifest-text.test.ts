import { describe, expect, test } from "bun:test"
import { toManifestText } from "../../../src/domain/manifest-text.ts"

describe("toManifestText", () => {
  test("renders a JSON manifest as YAML", () => {
    const raw = JSON.stringify({
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: "cm", namespace: "ns" },
      data: { LOG_LEVEL: "info" },
    })
    expect(toManifestText(raw)).toBe(
      [
        "apiVersion: v1",
        "kind: ConfigMap",
        "metadata:",
        "  name: cm",
        "  namespace: ns",
        "data:",
        "  LOG_LEVEL: info",
        "",
      ].join("\n"),
    )
  })

  test("does not fold long values onto several lines", () => {
    const value = "x".repeat(400)
    const text = toManifestText(JSON.stringify({ data: { token: value } }))
    expect(text).toContain(`token: ${value}`)
    expect(text.split("\n").filter((l) => l.trim() !== "")).toHaveLength(2)
  })

  test("leaves YAML untouched", () => {
    const yaml = "apiVersion: v1\nkind: Service\n"
    expect(toManifestText(yaml)).toBe(yaml)
  })

  test("returns malformed JSON unchanged instead of throwing", () => {
    expect(toManifestText('{"kind": "Service"')).toBe('{"kind": "Service"')
  })

  test("returns an empty string for missing state", () => {
    expect(toManifestText(undefined)).toBe("")
    expect(toManifestText("")).toBe("")
  })
})
