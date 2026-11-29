import { useEffect, useState } from "react"
import type { SyncCommands } from "../../commands/sync.tsx"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { healthSegment, syncSegment } from "../../components/status/status.ts"
import { Line, type Segments } from "../../components/text/line.tsx"
import { type Application, destinationCluster } from "../../domain/application.ts"
import type { ResourceRef } from "../../domain/resource.ts"
import { useActions, useAppStore, useTheme } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import type { ContextInfo } from "../../runtime/contexts.ts"
import type { SyncDialogMode } from "../../stores/app-store.ts"

interface Options {
  prune: boolean
  dryRun: boolean
  force: boolean
}

type Step = "options" | "confirm" | "danger" | "typeName"

const MODE_TITLE: Record<SyncDialogMode, string> = {
  sync: "Sync",
  syncOptions: "Sync Options",
  hardRefresh: "Hard Refresh",
  selectiveSync: "Selective Sync",
}

const RESOURCES_VISIBLE = 8

function resourceLabel(ref: ResourceRef): string {
  const kind = ref.group ? `${ref.group}/${ref.kind}` : ref.kind
  return `${kind}/${ref.name}`
}

/**
 * Multi-step confirmation for Sync / Sync with options / Hard refresh.
 * Esc cancels at every step and never sends a request. Prune/force add a
 * second, distinct acknowledgement step; production contexts require typing
 * the application name.
 */
export function SyncDialog({
  screenWidth,
  screenHeight,
  contextName,
  context,
  app,
  mode,
  resources,
  syncCommands,
}: {
  screenWidth: number
  screenHeight: number
  contextName: string
  context: ContextInfo | undefined
  app: Application | undefined
  mode: SyncDialogMode
  resources?: ResourceRef[]
  syncCommands: SyncCommands
}) {
  const { icons } = useTheme()
  const actions = useActions()
  const inputMode = useAppStore((s) => s.inputMode)

  const [step, setStep] = useState<Step>(mode === "syncOptions" ? "options" : "confirm")
  const [options, setOptions] = useState<Options>({ prune: false, dryRun: false, force: false })
  const [optionsCursor, setOptionsCursor] = useState(0)
  const [dangerCursor, setDangerCursor] = useState(0)
  const [typed, setTyped] = useState("")

  // Safety net: if the application disappeared from the list mid-dialog, close rather than hang open.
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
    if (mode === "hardRefresh") syncCommands.confirmHardRefresh(app)
    else
      syncCommands.confirmSync(app, {
        prune: options.prune,
        dryRun: options.dryRun,
        force: options.force,
        resources: mode === "selectiveSync" ? resources : undefined,
      })
  }

  const dangerous = mode !== "hardRefresh" && (options.prune || options.force)

  const advanceFromConfirm = () => {
    if (dangerous) {
      setDangerCursor(0)
      setStep("danger")
      return
    }
    if (context?.production) {
      setTyped("")
      actions.setInputMode(true)
      setStep("typeName")
      return
    }
    execute()
  }

  const advanceFromDanger = () => {
    if (context?.production) {
      setTyped("")
      actions.setInputMode(true)
      setStep("typeName")
      return
    }
    execute()
  }

  useKeyScope("dialog", {
    moveDown: () => {
      if (step === "options") setOptionsCursor((c) => Math.min(3, c + 1))
      else if (step === "danger") setDangerCursor((c) => Math.min(1, c + 1))
    },
    moveUp: () => {
      if (step === "options") setOptionsCursor((c) => Math.max(0, c - 1))
      else if (step === "danger") setDangerCursor((c) => Math.max(0, c - 1))
    },
    cancel: close,
    confirm: () => {
      if (step === "options") {
        if (optionsCursor === 3) setStep("confirm")
        else if (optionsCursor === 0) setOptions((o) => ({ ...o, prune: !o.prune }))
        else if (optionsCursor === 1) setOptions((o) => ({ ...o, dryRun: !o.dryRun }))
        else setOptions((o) => ({ ...o, force: !o.force }))
        return
      }
      if (step === "confirm") {
        advanceFromConfirm()
        return
      }
      if (step === "danger") {
        if (dangerCursor === 1) advanceFromDanger()
        else close()
      }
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
        id: "prune",
        label: [
          {
            text: `[${options.prune ? "x" : " "}] Prune`,
            bold: true,
            fg: options.prune ? "warning" : undefined,
          },
          { text: "  delete resources no longer defined in Git", fg: "muted" },
        ],
      },
      {
        id: "dryRun",
        label: [
          { text: `[${options.dryRun ? "x" : " "}] Dry Run`, bold: true },
          { text: "  preview only, applies nothing", fg: "muted" },
        ],
      },
      {
        id: "force",
        label: [
          {
            text: `[${options.force ? "x" : " "}] Force (replace)`,
            bold: true,
            fg: options.force ? "warning" : undefined,
          },
          { text: "  replace resources that fail a normal apply", fg: "muted" },
        ],
      },
      { id: "continue", label: [{ text: "Continue →", fg: "primary", bold: true }] },
    ]
    return (
      <Dialog
        title={`${MODE_TITLE[mode]}: ${app.name}`}
        hint="Enter:Toggle/Continue  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={8}
      >
        <DialogList items={items} cursor={optionsCursor} width={width - 2} rows={4} />
      </Dialog>
    )
  }

  if (step === "danger") {
    const what = [options.prune && "prune", options.force && "force"].filter(Boolean).join(" and ")
    const items: ListItem[] = [
      { id: "cancel", label: [{ text: "Cancel", bold: true }] },
      { id: "confirm", label: [{ text: `Yes, ${what} this sync`, fg: "error", bold: true }] },
    ]
    return (
      <Dialog
        title="⚠ Confirm destructive sync"
        hint="Enter:Select  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={6}
      >
        <Line
          segments={[
            {
              text: `This sync will ${what} resources on "${app.name}". This cannot be undone.`,
              fg: "error",
              bold: true,
            },
          ]}
          width={width - 2}
        />
        <DialogList items={items} cursor={dangerCursor} width={width - 2} rows={2} />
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
  const lines: Segments[] = [
    [
      { text: "Operation: ", fg: "muted" },
      { text: MODE_TITLE[mode], bold: true },
    ],
    [
      { text: "Context: ", fg: "muted" },
      { text: contextName, fg: context?.production ? "production" : "foreground", bold: true },
    ],
    [
      { text: "Application: ", fg: "muted" },
      { text: `${app.namespace}/${app.name}`, bold: true },
    ],
    [{ text: "Project: ", fg: "muted" }, { text: app.project }],
    [
      { text: "Destination: ", fg: "muted" },
      { text: `${destinationCluster(app)}/${app.destination.namespace ?? "-"}` },
    ],
    [{ text: "Current sync: ", fg: "muted" }, syncSegment(app, icons)],
    [{ text: "Current health: ", fg: "muted" }, healthSegment(app, icons)],
    ...(mode !== "hardRefresh"
      ? [
          [
            { text: "Options: ", fg: "muted" },
            {
              text:
                [options.prune && "prune", options.dryRun && "dry-run", options.force && "force"]
                  .filter(Boolean)
                  .join(", ") || "none (safe defaults)",
            },
          ] as Segments,
        ]
      : []),
    ...(mode === "selectiveSync"
      ? [
          [
            {
              text: `This syncs only the ${resources?.length ?? 0} resource${resources?.length === 1 ? "" : "s"} below, not the whole application:`,
              fg: "warning",
              bold: true,
            },
          ] as Segments,
          ...(resources ?? [])
            .slice(0, RESOURCES_VISIBLE)
            .map((r): Segments => [{ text: `  ${resourceLabel(r)}` }]),
          ...((resources?.length ?? 0) > RESOURCES_VISIBLE
            ? [
                [
                  { text: `  …and ${(resources?.length ?? 0) - RESOURCES_VISIBLE} more`, fg: "muted" },
                ] as Segments,
              ]
            : []),
        ]
      : []),
  ]

  return (
    <Dialog
      title={`Confirm ${MODE_TITLE[mode]}`}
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
