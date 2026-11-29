import { testRender } from "@opentui/react/test-utils"
import { App } from "../../src/app.tsx"
import { type ConfigInput, configSchema } from "../../src/config/schema.ts"
import { createQueryClient } from "../../src/hooks/queries.ts"
import type { AppServices } from "../../src/hooks/services.tsx"
import { buildKeymap } from "../../src/keybindings/resolver.ts"
import { ContextRegistry, type ContextRegistryOptions } from "../../src/runtime/contexts.ts"
import { createAppStore } from "../../src/stores/app-store.ts"
import { ThemeRegistry } from "../../src/themes/registry.ts"

export interface RenderOptions {
  width?: number
  height?: number
  config?: ConfigInput
  registry?: Partial<ContextRegistryOptions>
  context?: string
  openUrl?: (url: string) => Promise<void>
}

export async function renderApp(options: RenderOptions = {}) {
  const config = configSchema.parse(options.config ?? {})
  const contexts = new ContextRegistry(config, {
    demo: true,
    readOnlyFlag: false,
    mockLatencyMs: 0,
    env: {},
    ...options.registry,
  })
  const store = createAppStore({
    contextName: options.context ?? contexts.list()[0]?.name,
    themeId: config.theme,
    showPreview: config.ui.showPreview,
  })
  // Mirrors index.tsx: must be wired before the first render can query a session-login context.
  contexts.setPasswordPrompt((contextName) => store.getState().requestCredentialPassword(contextName))
  const persisted: { lastContext?: string; theme?: string }[] = []
  const opened: string[] = []
  let exited = false
  const services: AppServices = {
    config,
    contexts,
    themes: new ThemeRegistry(),
    keymap: buildKeymap(),
    store,
    demo: options.registry?.demo ?? true,
    version: "test",
    persist: (patch) => persisted.push(patch),
    openUrl: options.openUrl ?? (async (url) => void opened.push(url)),
    exit: () => {
      exited = true
    },
    startupWarnings: [],
  }
  const queryClient = createQueryClient({ retryDelayMs: 0 })
  const setup = await testRender(<App services={services} queryClient={queryClient} />, {
    width: options.width ?? 120,
    height: options.height ?? 32,
  })

  // Real timers drive React and polling here, so act() is not used.
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false

  const settle = async (ms = 30) => {
    await new Promise((r) => setTimeout(r, ms))
    await setup.renderOnce()
  }

  const press = async (key: string, modifiers?: { shift?: boolean; ctrl?: boolean; meta?: boolean }) => {
    setup.mockInput.pressKey(key, modifiers)
    // A lone ESC is only emitted after the parser rules out an escape sequence.
    await settle(key === "ESCAPE" ? 60 : 8)
  }

  const type = async (text: string) => {
    await setup.mockInput.typeText(text)
    await settle(8)
  }

  const frame = () => setup.captureCharFrame()

  /** Waits until the frame contains `text`. */
  const waitForText = async (text: string, attempts = 60) => {
    for (let i = 0; i < attempts; i++) {
      await settle(10)
      if (frame().includes(text)) return frame()
    }
    throw new Error(`Timed out waiting for "${text}". Last frame:\n${frame()}`)
  }

  const resize = async (width: number, height: number) => {
    setup.resize(width, height)
    await settle(20)
  }

  const destroy = async () => {
    queryClient.clear()
    setup.renderer.destroy()
  }

  return {
    setup,
    store,
    services,
    queryClient,
    persisted,
    opened,
    get exited() {
      return exited
    },
    settle,
    press,
    type,
    frame,
    waitForText,
    resize,
    destroy,
  }
}
