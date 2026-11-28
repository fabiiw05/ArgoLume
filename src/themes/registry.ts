import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, extname, join } from "node:path"
import { z } from "zod"
import { ConfigError, issuesFromZod } from "../config/errors.ts"
import { parseYamlDocument } from "../config/loader.ts"
import { BUILTIN_THEMES, DEFAULT_THEME_ID } from "./builtin.ts"
import { THEME_TOKENS, type Theme, type ThemeColors, type ThemeToken } from "./types.ts"

const hex = z.string().regex(/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/, "Colors must be hex values like #1a1b26")

const colorsShape = Object.fromEntries(THEME_TOKENS.map((t) => [t, hex.optional()])) as Record<
  ThemeToken,
  z.ZodOptional<typeof hex>
>

export const customThemeSchema = z.strictObject({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Theme ids use lowercase letters, digits and '-'")
    .optional(),
  name: z.string().optional(),
  /** Built-in or previously loaded theme to inherit unspecified tokens from. */
  extends: z.string().default(DEFAULT_THEME_ID),
  appearance: z.enum(["dark", "light"]).optional(),
  colors: z.strictObject(colorsShape).default({}),
})

function expandHex(color: string): string {
  if (color.length === 4) {
    return `#${[...color.slice(1)].map((c) => c + c).join("")}`.toLowerCase()
  }
  return color.toLowerCase()
}

export class ThemeRegistry {
  private readonly themes = new Map<string, Theme>()

  constructor(themes: readonly Theme[] = BUILTIN_THEMES) {
    for (const t of themes) this.themes.set(t.id, t)
  }

  list(): Theme[] {
    return [...this.themes.values()]
  }

  has(id: string): boolean {
    return this.themes.has(id)
  }

  get(id: string): Theme | undefined {
    return this.themes.get(id)
  }

  /** Returns the requested theme or the default one when unknown. */
  resolve(id: string | undefined): Theme {
    return (id && this.themes.get(id)) || (this.themes.get(DEFAULT_THEME_ID) as Theme)
  }

  /** Registers a custom theme from a parsed YAML document. */
  addCustom(raw: unknown, file: string, fallbackId: string): Theme {
    const parsed = customThemeSchema.safeParse(raw)
    if (!parsed.success) throw new ConfigError(file, issuesFromZod(parsed.error))
    const def = parsed.data
    const base = this.themes.get(def.extends)
    if (!base) {
      throw new ConfigError(file, [
        {
          path: "extends",
          message: `Unknown base theme "${def.extends}"`,
          hint: `Available: ${[...this.themes.keys()].join(", ")}`,
        },
      ])
    }
    const colors: ThemeColors = { ...base.colors }
    for (const [token, value] of Object.entries(def.colors)) {
      if (value) colors[token as ThemeToken] = expandHex(value)
    }
    const id = def.id ?? fallbackId
    const theme: Theme = { id, name: def.name ?? id, appearance: def.appearance ?? base.appearance, colors }
    this.themes.set(id, theme)
    return theme
  }

  /**
   * Loads every `*.yaml` / `*.yml` in the themes directory. Invalid files are
   * reported but do not prevent other themes from loading.
   */
  loadDirectory(dir: string): ConfigError[] {
    if (!existsSync(dir)) return []
    const errors: ConfigError[] = []
    const files = readdirSync(dir)
      .filter((f) => [".yaml", ".yml"].includes(extname(f)))
      .sort()
    for (const name of files) {
      const file = join(dir, name)
      try {
        this.addCustom(
          parseYamlDocument(readFileSync(file, "utf8"), file),
          file,
          basename(name, extname(name)),
        )
      } catch (error) {
        if (error instanceof ConfigError) errors.push(error)
        else throw error
      }
    }
    return errors
  }
}
