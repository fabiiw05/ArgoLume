import { useState } from "react"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { useActions, useAppStore, useServices } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"

/** Theme picker with live preview; Esc restores the previous theme. */
export function ThemePicker({ screenWidth, screenHeight }: { screenWidth: number; screenHeight: number }) {
  const services = useServices()
  const actions = useActions()
  const currentId = useAppStore((s) => s.themeId)
  const themes = services.themes.list()
  const [cursor, setCursor] = useState(
    Math.max(
      0,
      themes.findIndex((t) => t.id === currentId),
    ),
  )

  const move = (delta: number) => {
    const next = Math.max(0, Math.min(themes.length - 1, cursor + delta))
    setCursor(next)
    actions.setPreviewTheme(themes[next]?.id)
  }

  useKeyScope("dialog", {
    moveDown: () => move(1),
    moveUp: () => move(-1),
    cancel: () => actions.setOverlay(null),
    confirm: () => {
      const theme = themes[cursor]
      actions.setOverlay(null)
      if (!theme) return
      actions.setTheme(theme.id)
      services.persist({ theme: theme.id })
      actions.notify(`Theme: ${theme.name}`, "success")
    },
  })

  const width = Math.min(48, screenWidth - 4)
  const rows = Math.min(themes.length, Math.max(3, screenHeight - 6))
  const items: ListItem[] = themes.map((t) => ({
    id: t.id,
    label: [
      { text: t.id === currentId ? "● " : "  ", fg: "success" },
      { text: t.name, bold: true },
      { text: `  ${t.appearance}`, fg: "muted" },
    ],
  }))

  return (
    <Dialog
      title="Theme"
      hint="Enter:Apply  Esc:Cancel"
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={rows + 2}
    >
      <DialogList items={items} cursor={cursor} width={width - 2} rows={rows} />
    </Dialog>
  )
}
