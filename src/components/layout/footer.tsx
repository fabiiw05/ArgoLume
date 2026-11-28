import { useEffect } from "react"
import { useActions, useAppStore, useServices, useTheme } from "../../hooks/services.tsx"
import type { KeyScope } from "../../keybindings/defaults.ts"
import { formatKeySequence } from "../../keybindings/keys.ts"
import type { ThemeToken } from "../../themes/types.ts"
import { Line, type Segments } from "../text/line.tsx"

const TOAST_MS = 3500

const HINTS: Record<KeyScope, [KeyScope, string, string][]> = {
  list: [
    ["global", "help", "Help"],
    ["list", "filter", "Filter"],
    ["list", "cyclePreset", "Quick"],
    ["list", "sortNext", "Sort"],
    ["list", "open", "Details"],
    ["list", "sync", "Sync"],
    ["list", "openBrowser", "Web"],
    ["global", "contexts", "Context"],
    ["global", "themes", "Theme"],
    ["global", "reload", "Reload"],
    ["list", "quit", "Quit"],
  ],
  detail: [
    ["detail", "scrollDown", "Scroll"],
    ["detail", "nextTab", "Tabs"],
    ["detail", "sync", "Sync"],
    ["detail", "openBrowser", "Web"],
    ["global", "help", "Help"],
    ["global", "contexts", "Context"],
    ["detail", "back", "Back"],
  ],
  dialog: [
    ["dialog", "moveDown", "Down"],
    ["dialog", "moveUp", "Up"],
    ["dialog", "confirm", "Select"],
    ["dialog", "cancel", "Close"],
  ],
  input: [
    ["input", "submit", "Apply"],
    ["input", "cancel", "Clear"],
  ],
  global: [],
}

const TOAST_COLOR: Record<string, ThemeToken> = {
  info: "info",
  success: "success",
  warning: "warning",
  error: "error",
}

export function Footer({ width, scope }: { width: number; scope: KeyScope }) {
  const { keymap } = useServices()
  const { icons } = useTheme()
  const toast = useAppStore((s) => s.toast)
  const operationCount = useAppStore((s) => Object.keys(s.trackedOperations).length)
  const { dismissToast } = useActions()

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => dismissToast(toast.id), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast, dismissToast])

  const segments: Segments = []
  if (toast) {
    segments.push(
      { text: ` ${toast.message} `, fg: "background", bg: TOAST_COLOR[toast.level], bold: true },
      { text: "  " },
    )
  }
  if (operationCount > 0) {
    segments.push(
      {
        text: ` ${icons.operation.Running} syncing: ${operationCount} `,
        fg: "background",
        bg: "info",
        bold: true,
      },
      { text: "  " },
    )
  }
  for (const [hintScope, action, label] of HINTS[scope]) {
    const binding = keymap[hintScope].find((b) => b.action === action)
    const spec = binding?.specs[0]
    if (!spec) continue
    segments.push(
      { text: ` ${formatKeySequence(spec)}`, fg: "primary", bold: true },
      { text: `:${label} `, fg: "muted" },
    )
  }
  return <Line segments={segments} width={width} bg="surface" />
}
