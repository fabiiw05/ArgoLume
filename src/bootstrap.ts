import pkg from "../package.json" with { type: "json" }
import type { CliOptions } from "./cli/args.ts"
import { CliUsageError } from "./cli/args.ts"
import { ConfigError } from "./config/errors.ts"
import { loadConfig } from "./config/loader.ts"
import { type ConfigPaths, resolvePaths } from "./config/paths.ts"
import type { ArgoLumeConfig } from "./config/schema.ts"
import { readState, writeState } from "./config/state.ts"
import { loadKeymap } from "./keybindings/loader.ts"
import type { Keymap } from "./keybindings/resolver.ts"
import { ContextRegistry } from "./runtime/contexts.ts"
import { ThemeRegistry } from "./themes/registry.ts"
import { createFileLogger, type Logger } from "./utils/logger.ts"

export const VERSION: string = pkg.version

export interface Startup {
  options: CliOptions
  paths: ConfigPaths
  config: ArgoLumeConfig
  keymap: Keymap
  themes: ThemeRegistry
  themeId: string
  contexts: ContextRegistry
  initialContext: string | undefined
  warnings: string[]
  logger: Logger
  persist(patch: { lastContext?: string; theme?: string }): void
}

/**
 * Everything that can fail before the TUI starts. Errors thrown here are
 * printed as plain text so they stay readable (ConfigError / CliUsageError).
 */
export function prepareStartup(
  options: CliOptions,
  env: Record<string, string | undefined> = process.env,
): Startup {
  const paths = resolvePaths(env, options.config)
  const { config } = loadConfig(paths.config)
  const logger = createFileLogger(paths.log, options.debug ? "debug" : config.logging.level)
  const warnings: string[] = []

  const themes = new ThemeRegistry()
  for (const error of themes.loadDirectory(paths.themes)) {
    warnings.push(`Theme file ignored: ${error.file} (${error.issues[0]?.message ?? "invalid"})`)
    logger.warn(error.format())
  }
  const keymap = loadKeymap(paths.keybindings)

  // Never persist state while in demo mode: it must have no side effects.
  const state = options.demo ? {} : readState(paths.state)
  if (options.theme && !themes.has(options.theme)) {
    throw new CliUsageError(
      `Unknown theme "${options.theme}". Available: ${themes
        .list()
        .map((t) => t.id)
        .join(", ")}`,
    )
  }
  let themeId = options.theme ?? state.theme ?? config.theme
  if (!themes.has(themeId)) {
    if (themeId === config.theme) {
      throw new ConfigError(paths.config, [
        {
          path: "theme",
          message: `Unknown theme "${config.theme}"`,
          hint: `Available: ${themes
            .list()
            .map((t) => t.id)
            .join(", ")}`,
        },
      ])
    }
    themeId = themes.has(config.theme) ? config.theme : themes.resolve(undefined).id
  }

  const contexts = new ContextRegistry(config, {
    demo: options.demo,
    readOnlyFlag: options.readonly,
    serverFlag: options.server,
    env,
    version: VERSION,
  })
  const initialContext = contexts.initialContext(
    options.server ? contexts.list()[0]?.name : options.context,
    state.lastContext,
    config.currentContext,
  )
  if (options.context && !initialContext) {
    const names = contexts.list().map((c) => c.name)
    throw new CliUsageError(
      `Unknown context "${options.context}". ${names.length ? `Available: ${names.join(", ")}` : `No contexts defined in ${paths.config}`}`,
    )
  }

  return {
    options,
    paths,
    config,
    keymap,
    themes,
    themeId,
    contexts,
    initialContext,
    warnings,
    logger,
    persist(patch) {
      if (!options.demo) writeState(paths.state, patch)
    },
  }
}
