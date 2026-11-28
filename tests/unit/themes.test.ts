import { afterAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ConfigError } from "../../src/config/errors.ts"
import { BUILTIN_THEMES, DEFAULT_THEME_ID } from "../../src/themes/builtin.ts"
import { ASCII_ICONS, iconSet, UNICODE_ICONS } from "../../src/themes/icons.ts"
import { ThemeRegistry } from "../../src/themes/registry.ts"
import { THEME_TOKENS } from "../../src/themes/types.ts"

const dir = mkdtempSync(join(tmpdir(), "argolume-themes-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe("built-in themes", () => {
  test("all 13 themes define every semantic token", () => {
    expect(BUILTIN_THEMES.map((t) => t.id)).toEqual([
      "tokyo-night",
      "catppuccin-mocha",
      "catppuccin-latte",
      "dracula",
      "nord",
      "gruvbox",
      "one-dark",
      "github-dark",
      "github-light",
      "kanagawa",
      "rose-pine",
      "solarized-dark",
      "solarized-light",
    ])
    for (const theme of BUILTIN_THEMES) {
      for (const token of THEME_TOKENS) expect(theme.colors[token]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  test("resolve falls back to the default", () => {
    const r = new ThemeRegistry()
    expect(r.resolve("nope").id).toBe(DEFAULT_THEME_ID)
    expect(r.resolve("dracula").id).toBe("dracula")
  })
})

describe("custom themes", () => {
  test("extend a base theme and override tokens", () => {
    const r = new ThemeRegistry()
    const theme = r.addCustom(
      { name: "Mine", extends: "nord", colors: { primary: "#FF0000", error: "#abc" } },
      "mine.yaml",
      "mine",
    )
    expect(theme.id).toBe("mine")
    expect(theme.colors.primary).toBe("#ff0000")
    expect(theme.colors.error).toBe("#aabbcc")
    expect(theme.colors.background).toBe(r.resolve("nord").colors.background)
    expect(r.has("mine")).toBe(true)
  })

  test("invalid colors and unknown tokens are reported", () => {
    const r = new ThemeRegistry()
    expect(() => r.addCustom({ colors: { primary: "red" } }, "x.yaml", "x")).toThrow(ConfigError)
    expect(() => r.addCustom({ colors: { notAToken: "#000000" } }, "x.yaml", "x")).toThrow(ConfigError)
    expect(() => r.addCustom({ extends: "missing" }, "x.yaml", "x")).toThrow(ConfigError)
  })

  test("loadDirectory loads valid files and reports broken ones", () => {
    const themes = join(dir, "themes")
    mkdirSync(themes)
    writeFileSync(
      join(themes, "ocean.yaml"),
      "name: Ocean\nextends: tokyo-night\ncolors:\n  primary: '#00aaff'\n",
    )
    writeFileSync(join(themes, "broken.yml"), "colors:\n  primary: blue\n")
    writeFileSync(join(themes, "notes.txt"), "ignored")
    const r = new ThemeRegistry()
    const errors = r.loadDirectory(themes)
    expect(errors).toHaveLength(1)
    expect(errors[0]?.file).toEndWith("broken.yml")
    expect(r.get("ocean")?.colors.primary).toBe("#00aaff")
    expect(r.loadDirectory(join(dir, "does-not-exist"))).toEqual([])
  })
})

describe("icons", () => {
  test("ascii mode avoids non-ASCII glyphs", () => {
    const all = JSON.stringify(ASCII_ICONS)
    expect(/^[\x20-\x7e]*$/.test(all)).toBe(true)
    expect(iconSet({ icons: true, ascii: true })).toBe(ASCII_ICONS)
    expect(iconSet({ icons: true, ascii: false })).toBe(UNICODE_ICONS)
    expect(iconSet({ icons: false, ascii: false }).health.Healthy).toBe("")
  })
})
