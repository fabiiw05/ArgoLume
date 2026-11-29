import { useState } from "react"
import { Dialog } from "../../components/dialog/dialog.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import { useActions, useServices } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import type { KeyScope } from "../../keybindings/defaults.ts"
import { formatKeySequence } from "../../keybindings/keys.ts"

const SCOPE_TITLES: Record<KeyScope, string> = {
  global: "Global",
  list: "Application List",
  detail: "Application Detail",
  entities: "ApplicationSets / Projects / Clusters / Repositories",
  dialog: "Dialogs",
  palette: "Command Palette",
  input: "Filter Input",
}

const FILTER_HELP: Segments[] = [
  [{ text: "Filter syntax", fg: "primary", bold: true }],
  [{ text: "  text            name / project / namespace / cluster contains text", fg: "muted" }],
  [{ text: "  health:<s>      Healthy Progressing Degraded Suspended Missing Unknown", fg: "muted" }],
  [{ text: "  sync:<s>        Synced OutOfSync Unknown", fg: "muted" }],
  [{ text: "  project: ns: cluster: repo: label:k=v auto:on|off op:failed|running", fg: "muted" }],
  [{ text: "  -term           negate, e.g. -health:healthy", fg: "muted" }],
]

export function helpLines(keymap: ReturnType<typeof useServices>["keymap"]): Segments[] {
  const lines: Segments[] = []
  for (const scope of ["global", "list", "detail", "entities", "dialog", "palette", "input"] as KeyScope[]) {
    lines.push([{ text: SCOPE_TITLES[scope], fg: "primary", bold: true }])
    for (const b of keymap[scope]) {
      const keys = b.specs.map(formatKeySequence).join(", ")
      lines.push([
        { text: `  ${keys.padEnd(22)}`, fg: "secondary", bold: true },
        { text: b.description },
        ...(b.custom ? [{ text: " (custom)", fg: "info" as const }] : []),
      ])
    }
    lines.push([{ text: "" }])
  }
  lines.push(...FILTER_HELP)
  lines.push([{ text: "" }], [{ text: "Customize keys in ~/.config/argolume/keybindings.yaml", fg: "muted" }])
  return lines
}

export function HelpDialog({ screenWidth, screenHeight }: { screenWidth: number; screenHeight: number }) {
  const { keymap } = useServices()
  const actions = useActions()
  const lines = helpLines(keymap)
  const width = Math.min(84, screenWidth - 4)
  const rows = Math.max(3, Math.min(lines.length, screenHeight - 6))
  const [offset, setOffset] = useState(0)
  const max = Math.max(0, lines.length - rows)

  useKeyScope("dialog", {
    moveDown: () => setOffset((o) => Math.min(max, o + 1)),
    moveUp: () => setOffset((o) => Math.max(0, o - 1)),
    confirm: () => actions.setOverlay(null),
    cancel: () => actions.setOverlay(null),
  })

  return (
    <Dialog
      title="Help — Keybindings"
      hint={max > 0 ? `j/k:Scroll ${offset + 1}/${max + 1}  Esc:Close` : "Esc:Close"}
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={rows + 2}
    >
      {lines.slice(offset, offset + rows).map((segments, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
        <Line key={offset + i} segments={segments} width={width - 2} />
      ))}
    </Dialog>
  )
}
