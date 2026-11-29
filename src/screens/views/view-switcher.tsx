import { useState } from "react"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { useActions, useAppStore } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import type { Screen } from "../../stores/app-store.ts"

type ViewName = Exclude<Screen["name"], "application-detail">

const VIEWS: { screen: ViewName; label: string; description: string }[] = [
  { screen: "applications", label: "Applications", description: "Health, sync status and operations" },
  {
    screen: "applicationsets",
    label: "ApplicationSets",
    description: "Generators and the applications they own",
  },
  { screen: "projects", label: "Projects", description: "Destinations, source repos and role restrictions" },
  { screen: "clusters", label: "Clusters", description: "Connection state, version and namespaces" },
  {
    screen: "repositories",
    label: "Repositories",
    description: "Type, connection state and whether credentials are configured",
  },
]

/** Opened with `v` from any screen (FAB-30..33); lets a user jump directly between the five top-level views. */
export function ViewSwitcher({ screenWidth, screenHeight }: { screenWidth: number; screenHeight: number }) {
  const actions = useActions()
  const current = useAppStore((s) => s.screen.name)
  const [cursor, setCursor] = useState(
    Math.max(
      0,
      VIEWS.findIndex((v) => v.screen === current),
    ),
  )

  const width = Math.min(76, screenWidth - 4)
  const nameWidth = Math.max(...VIEWS.map((v) => v.label.length)) + 1
  const rows = Math.min(VIEWS.length, Math.max(3, screenHeight - 8))

  useKeyScope("dialog", {
    moveDown: () => setCursor((c) => Math.min(VIEWS.length - 1, c + 1)),
    moveUp: () => setCursor((c) => Math.max(0, c - 1)),
    cancel: () => actions.setOverlay(null),
    confirm: () => {
      const target = VIEWS[cursor]
      actions.setOverlay(null)
      if (!target) return
      actions.setScreen({ name: target.screen })
    },
  })

  const items: ListItem[] = VIEWS.map((v) => ({
    id: v.screen,
    label: [
      { text: v.screen === current ? "● " : "  ", fg: "success" },
      { text: v.label.padEnd(nameWidth), bold: true },
      { text: v.description, fg: "muted" },
    ],
  }))

  return (
    <Dialog
      title="Switch View"
      hint="Enter:Select  Esc:Close"
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={rows + 4}
    >
      <DialogList items={items} cursor={cursor} width={width - 2} rows={rows} />
    </Dialog>
  )
}
