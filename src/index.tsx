#!/usr/bin/env bun
import { createCliRenderer } from "@opentui/core"
import { createRoot } from "@opentui/react"
import { App } from "./app.tsx"
import { prepareStartup, type Startup, VERSION } from "./bootstrap.ts"
import { CliUsageError, parseCliArgs, USAGE } from "./cli/args.ts"
import { openUrl } from "./commands/open-browser.ts"
import { ConfigError } from "./config/errors.ts"
import { createQueryClient } from "./hooks/queries.ts"
import { createAppStore } from "./stores/app-store.ts"
import { redact } from "./utils/redact.ts"

function fail(message: string, code: number): never {
  process.stderr.write(`${redact(message)}\n`)
  process.exit(code)
}

async function main(): Promise<void> {
  let startup: Startup
  try {
    const options = parseCliArgs(process.argv.slice(2))
    if (options.help) {
      process.stdout.write(USAGE)
      return
    }
    if (options.version) {
      process.stdout.write(`argolume ${VERSION}\n`)
      return
    }
    startup = prepareStartup(options)
  } catch (error) {
    if (error instanceof ConfigError) fail(error.format(), 1)
    if (error instanceof CliUsageError)
      fail(`argolume: ${error.message}\nRun 'argolume --help' for usage.`, 2)
    throw error
  }

  const { logger } = startup
  logger.info(`argolume ${VERSION} starting`, { demo: startup.options.demo, context: startup.initialContext })
  // Transient API failures surface in the UI; nothing should kill the process.
  process.on("unhandledRejection", (reason) => logger.error("unhandled rejection", reason))

  const theme = startup.themes.resolve(startup.themeId)
  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    useMouse: false,
    backgroundColor: theme.colors.background,
  })

  const store = createAppStore({
    contextName: startup.initialContext,
    themeId: startup.themeId,
    showPreview: startup.config.ui.showPreview,
  })
  // Must happen before the first render triggers a query against a
  // session-login context: ContextRegistry.dataSource() reads this lazily,
  // but only once per context, so it has to be set before that first call.
  startup.contexts.setPasswordPrompt((contextName) => store.getState().requestCredentialPassword(contextName))
  if (startup.initialContext) startup.persist({ lastContext: startup.initialContext })

  // Keep the terminal background in sync with live theme changes.
  store.subscribe((state, prev) => {
    const id = state.previewThemeId ?? state.themeId
    if (id !== (prev.previewThemeId ?? prev.themeId))
      renderer.setBackgroundColor(startup.themes.resolve(id).colors.background)
  })

  let exiting = false
  const exit = () => {
    if (exiting) return
    exiting = true
    renderer.destroy()
  }

  createRoot(renderer).render(
    <App
      queryClient={createQueryClient()}
      services={{
        config: startup.config,
        contexts: startup.contexts,
        themes: startup.themes,
        keymap: startup.keymap,
        store,
        demo: startup.options.demo,
        version: VERSION,
        persist: startup.persist,
        openUrl,
        exit,
        startupWarnings: startup.warnings,
      }}
    />,
  )

  await renderer.closed
  logger.info("argolume exited")
  process.exit(0)
}

await main()
