import { useEffect, useState } from "react"
import type { AutoSyncCommands } from "../../commands/auto-sync.tsx"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Application } from "../../domain/application.ts"
import { useActions, useAppStore } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import type { ContextInfo } from "../../runtime/contexts.ts"

type Step = "options" | "confirm" | "typeName"

/**
 * Confirmation for the auto-sync toggle (FAB-36). A spec change whose
 * effect plays out after the keypress, not an immediate operation, so the
 * confirm step spells out what happens next rather than describing
 * something already in flight.
 */
export function AutoSyncDialog({
  screenWidth,
  screenHeight,
  contextName,
  context,
  app,
  autoSyncCommands,
}: {
  screenWidth: number
  screenHeight: number
  contextName: string
  context: ContextInfo | undefined
  app: Application | undefined
  autoSyncCommands: AutoSyncCommands
}) {
  const actions = useActions()
  const inputMode = useAppStore((s) => s.inputMode)

  const [step, setStep] = useState<Step>("options")
  const [enabled, setEnabled] = useState(app?.autoSync.enabled ?? false)
  const [prune, setPrune] = useState(app?.autoSync.prune ?? false)
  const [selfHeal, setSelfHeal] = useState(app?.autoSync.selfHeal ?? false)
  const [cursor, setCursor] = useState(0)
  const [typed, setTyped] = useState("")

  // Safety net: if the application disappeared mid-dialog, close rather than hang open.
  useEffect(() => {
    if (!app) actions.setOverlay(null)
  }, [app, actions])

  const close = () => {
    if (inputMode) actions.setInputMode(false)
    actions.setOverlay(null)
  }

  const execute = () => {
    if (!app) return
    actions.setInputMode(false)
    autoSyncCommands.confirmAutoSync(app, { enabled, prune, selfHeal })
  }

  const advanceFromConfirm = () => {
    if (context?.production) {
      setTyped("")
      actions.setInputMode(true)
      setStep("typeName")
      return
    }
    execute()
  }

  const rows = enabled ? 4 : 2

  useKeyScope("dialog", {
    moveDown: () => {
      if (step === "options") setCursor((c) => Math.min(rows - 1, c + 1))
    },
    moveUp: () => {
      if (step === "options") setCursor((c) => Math.max(0, c - 1))
    },
    cancel: close,
    confirm: () => {
      if (step === "options") {
        if (cursor === 0) {
          setEnabled((e) => !e)
          setCursor(0)
        } else if (enabled && cursor === 1) setPrune((p) => !p)
        else if (enabled && cursor === 2) setSelfHeal((s) => !s)
        else setStep("confirm")
        return
      }
      if (step === "confirm") advanceFromConfirm()
    },
  })

  useKeyScope("input", {
    submit: () => {
      if (app && typed === app.name) execute()
      else actions.notify("Application name does not match", "warning")
    },
    cancel: close,
  })

  if (!app) return null

  const width = Math.min(72, screenWidth - 4)

  if (step === "options") {
    const items: ListItem[] = [
      {
        id: "enabled",
        label: [
          {
            text: `[${enabled ? "x" : " "}] Auto-Sync`,
            bold: true,
            fg: enabled ? "success" : undefined,
          },
          { text: "  automatically sync when Git changes", fg: "muted" },
        ],
      },
      ...(enabled
        ? ([
            {
              id: "prune",
              label: [
                { text: `[${prune ? "x" : " "}] Prune`, bold: true, fg: prune ? "warning" : undefined },
                { text: "  delete resources no longer defined in Git", fg: "muted" },
              ],
            },
            {
              id: "selfHeal",
              label: [
                {
                  text: `[${selfHeal ? "x" : " "}] Self Heal`,
                  bold: true,
                  fg: selfHeal ? "warning" : undefined,
                },
                { text: "  revert manual changes to match Git", fg: "muted" },
              ],
            },
          ] satisfies ListItem[])
        : []),
      { id: "continue", label: [{ text: "Continue →", fg: "primary", bold: true }] },
    ]
    return (
      <Dialog
        title={`Auto-Sync: ${app.name}`}
        hint="Enter:Toggle/Continue  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={rows + 4}
      >
        <DialogList items={items} cursor={cursor} width={width - 2} rows={rows} />
      </Dialog>
    )
  }

  if (step === "typeName") {
    return (
      <Dialog
        title="Confirm production change"
        hint="Enter:Confirm  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={6}
      >
        <Line
          segments={[
            { text: `Context "${contextName}" is `, fg: "production" },
            { text: "PRODUCTION", fg: "production", bold: true },
            { text: `. Type "${app.name}" to confirm:`, fg: "production" },
          ]}
          width={width - 2}
        />
        <box flexDirection="row" height={1} width={width - 2}>
          <input focused value={typed} onInput={setTyped} placeholder={app.name} width={width - 4} />
        </box>
      </Dialog>
    )
  }

  // step === "confirm"
  const wasEnabled = app.autoSync.enabled
  const lines: Segments[] = [
    [
      { text: "Context: ", fg: "muted" },
      { text: contextName, fg: context?.production ? "production" : "foreground", bold: true },
    ],
    [
      { text: "Application: ", fg: "muted" },
      { text: `${app.namespace}/${app.name}`, bold: true },
    ],
    [{ text: "" }],
    [
      { text: "Current: ", fg: "muted" },
      wasEnabled ? { text: "Enabled", fg: "success" } : { text: "Disabled (manual)", fg: "muted" },
    ],
    [
      { text: "New: ", fg: "muted" },
      enabled ? { text: "Enabled", fg: "success" } : { text: "Disabled (manual)", fg: "muted" },
    ],
    [{ text: "" }],
    ...(enabled
      ? [
          [
            {
              text: selfHeal
                ? "With Self Heal on, Argo CD will revert any manual change to this application's resources to match Git."
                : "Argo CD will sync this application automatically whenever Git changes; manual changes are left alone unless Self Heal is also on.",
              fg: "warning",
            },
          ] as Segments,
          ...(prune
            ? [
                [
                  {
                    text: "With Prune on, resources removed from Git are deleted automatically on the next sync.",
                    fg: "warning",
                  },
                ] as Segments,
              ]
            : []),
        ]
      : [
          [
            {
              text: "This application will only sync when triggered manually or from the command palette.",
              fg: "muted",
            },
          ] as Segments,
        ]),
  ]

  return (
    <Dialog
      title="Confirm Auto-Sync Change"
      hint="Enter:Confirm  Esc:Cancel"
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={lines.length + 2}
    >
      {lines.map((segments, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
        <Line key={i} segments={segments} width={width - 2} />
      ))}
    </Dialog>
  )
}
