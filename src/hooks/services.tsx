import { createContext, type ReactNode, useContext, useMemo } from "react"
import { useStore } from "zustand"
import type { ArgoLumeConfig } from "../config/schema.ts"
import type { Keymap } from "../keybindings/resolver.ts"
import type { ContextInfo, ContextRegistry } from "../runtime/contexts.ts"
import type { AppActions, AppState, AppStore } from "../stores/app-store.ts"
import { type IconSet, iconSet } from "../themes/icons.ts"
import type { ThemeRegistry } from "../themes/registry.ts"
import type { Theme } from "../themes/types.ts"

/** Long-lived dependencies injected into the React tree. */
export interface AppServices {
  config: ArgoLumeConfig
  contexts: ContextRegistry
  themes: ThemeRegistry
  keymap: Keymap
  store: AppStore
  demo: boolean
  version: string
  /** Persist small UI state (last context, theme). Best-effort. */
  persist(patch: { lastContext?: string; theme?: string }): void
  /** Open a URL in the system browser. */
  openUrl(url: string): Promise<void>
  exit(): void
  /** Non-fatal warnings collected during startup (e.g. broken custom theme). */
  startupWarnings: string[]
}

const ServicesContext = createContext<AppServices | null>(null)

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext)
  if (!services) throw new Error("useServices must be used inside <ServicesProvider>")
  return services
}

export function useAppStore<T>(selector: (state: AppState & AppActions) => T): T {
  return useStore(useServices().store, selector)
}

export function useActions(): AppActions {
  // Actions are stable references created once with the store.
  return useServices().store.getState()
}

export interface ThemeContextValue {
  theme: Theme
  colors: Theme["colors"]
  icons: IconSet
  ascii: boolean
}

export function useTheme(): ThemeContextValue {
  const { themes, config } = useServices()
  const themeId = useAppStore((s) => s.previewThemeId ?? s.themeId)
  return useMemo(() => {
    const theme = themes.resolve(themeId)
    return {
      theme,
      colors: theme.colors,
      icons: iconSet({ icons: config.ui.icons, ascii: config.ui.ascii }),
      ascii: config.ui.ascii,
    }
  }, [themes, themeId, config.ui.icons, config.ui.ascii])
}

export function useActiveContext(): ContextInfo | undefined {
  const { contexts } = useServices()
  const name = useAppStore((s) => s.contextName)
  return name ? contexts.get(name) : undefined
}
