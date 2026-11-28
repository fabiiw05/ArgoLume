import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { Line } from "../../components/text/line.tsx"
import { queryKeys } from "../../hooks/queries.ts"
import { useActions, useAppStore, useServices } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { truncate } from "../../utils/text.ts"

export function ContextSwitcher({
  screenWidth,
  screenHeight,
}: {
  screenWidth: number
  screenHeight: number
}) {
  const services = useServices()
  const actions = useActions()
  const queryClient = useQueryClient()
  const current = useAppStore((s) => s.contextName)
  const contexts = services.contexts.list()
  const [cursor, setCursor] = useState(
    Math.max(
      0,
      contexts.findIndex((c) => c.name === current),
    ),
  )

  const width = Math.min(96, screenWidth - 4)
  const rows = Math.min(contexts.length, Math.max(3, screenHeight - 8))
  const nameWidth = Math.min(28, Math.max(...contexts.map((c) => c.name.length), 8))

  useKeyScope("dialog", {
    moveDown: () => setCursor((c) => Math.min(contexts.length - 1, c + 1)),
    moveUp: () => setCursor((c) => Math.max(0, c - 1)),
    cancel: () => actions.setOverlay(null),
    confirm: () => {
      const target = contexts[cursor]
      actions.setOverlay(null)
      if (!target || target.name === current) return
      // Stop in-flight requests of the previous instance immediately.
      if (current) void queryClient.cancelQueries({ queryKey: queryKeys.context(current) })
      actions.setContext(target.name)
      services.persist({ lastContext: target.name })
      actions.notify(`Switched to ${target.name}`, target.production ? "warning" : "success")
    },
  })

  const items: ListItem[] = contexts.map((c) => ({
    id: c.name,
    label: [
      { text: c.name === current ? "● " : "  ", fg: "success" },
      {
        text: truncate(c.name, nameWidth).padEnd(nameWidth),
        bold: true,
        fg: c.production ? "production" : "foreground",
      },
      { text: c.production ? " PROD" : "     ", fg: "production", bold: true },
      { text: c.readOnly ? " RO" : "   ", fg: "warning", bold: true },
      { text: `  ${c.server}`, fg: "muted" },
    ],
  }))

  return (
    <Dialog
      title="Switch Context"
      hint="Enter:Select  Esc:Close"
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={rows + 4}
    >
      <Line
        segments={[
          {
            text: `${contexts.length} contexts  (token from env vars; edit config.yaml to add or remove)`,
            fg: "muted",
          },
        ]}
        width={width - 2}
      />
      {contexts.length === 0 ? (
        <Line
          segments={[{ text: "No contexts configured. See docs/CONFIGURATION.md.", fg: "warning" }]}
          width={width - 2}
        />
      ) : (
        <DialogList items={items} cursor={cursor} width={width - 2} rows={rows} />
      )}
    </Dialog>
  )
}
