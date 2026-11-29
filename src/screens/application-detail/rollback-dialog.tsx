import { useEffect, useState } from "react"
import type { RollbackCommands } from "../../commands/rollback.tsx"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Application, RevisionHistoryEntry } from "../../domain/application.ts"
import { useActions, useAppStore } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import type { ContextInfo } from "../../runtime/contexts.ts"
import { deployedAtLabel, shortRevision, sourceDetailLabel } from "./history.ts"

interface Options {
  prune: boolean
  dryRun: boolean
}

type Step = "pick" | "options" | "confirm" | "danger" | "typeName"

/**
 * Confirmation for a rollback (FAB-34) — the strongest in the app: a first
 * step to pick the target revision (defaulting to the deployment before the
 * current one, like `argocd app rollback`), the target and
 * currently-deployed revision shown side by side, what rolling back means
 * stated plainly, and the application name typed in **every** context, not
 * only production (unlike sync). `requestRollback` already refused to open
 * this while auto-sync is enabled, so that case never reaches here.
 */
export function RollbackDialog({
  screenWidth,
  screenHeight,
  contextName,
  context,
  app,
  entryId,
  now,
  rollbackCommands,
}: {
  screenWidth: number
  screenHeight: number
  contextName: string
  context: ContextInfo | undefined
  app: Application | undefined
  entryId: string
  now?: number
  rollbackCommands: RollbackCommands
}) {
  const actions = useActions()
  const inputMode = useAppStore((s) => s.inputMode)

  const newestFirst = app ? [...app.history].reverse() : []
  const current = newestFirst[0]
  // The currently deployed revision is never offered: rolling back to where the
  // application already is would be a no-op, and listing it only invites that mistake.
  const targets = newestFirst.slice(1)
  const initialIndex = Math.max(
    0,
    targets.findIndex((h) => h.id === entryId),
  )

  const [step, setStep] = useState<Step>("pick")
  const [pickCursor, setPickCursor] = useState(initialIndex)
  const [entry, setEntry] = useState<RevisionHistoryEntry | undefined>(targets[initialIndex])
  const [options, setOptions] = useState<Options>({ prune: false, dryRun: false })
  const [optionsCursor, setOptionsCursor] = useState(0)
  const [dangerCursor, setDangerCursor] = useState(0)
  const [typed, setTyped] = useState("")

  // Safety net: if the application disappeared, or no earlier revision remains (e.g.
  // the history changed concurrently), close rather than hang open with nothing to pick.
  useEffect(() => {
    if (!app || targets.length === 0) actions.setOverlay(null)
  }, [app, targets.length, actions])

  const close = () => {
    if (inputMode) actions.setInputMode(false)
    actions.setOverlay(null)
  }

  const execute = () => {
    if (!app || !entry) return
    actions.setInputMode(false)
    rollbackCommands.confirmRollback(app, entry, options)
  }

  const advanceFromConfirm = () => {
    if (options.prune) {
      setDangerCursor(0)
      setStep("danger")
      return
    }
    setTyped("")
    actions.setInputMode(true)
    setStep("typeName")
  }

  const advanceFromDanger = () => {
    setTyped("")
    actions.setInputMode(true)
    setStep("typeName")
  }

  useKeyScope("dialog", {
    moveDown: () => {
      if (step === "pick") setPickCursor((c) => Math.min(targets.length - 1, c + 1))
      else if (step === "options") setOptionsCursor((c) => Math.min(2, c + 1))
      else if (step === "danger") setDangerCursor((c) => Math.min(1, c + 1))
    },
    moveUp: () => {
      if (step === "pick") setPickCursor((c) => Math.max(0, c - 1))
      else if (step === "options") setOptionsCursor((c) => Math.max(0, c - 1))
      else if (step === "danger") setDangerCursor((c) => Math.max(0, c - 1))
    },
    cancel: close,
    confirm: () => {
      if (step === "pick") {
        const picked = targets[pickCursor]
        if (!picked) return
        setEntry(picked)
        setStep("options")
        return
      }
      if (step === "options") {
        if (optionsCursor === 2) setStep("confirm")
        else if (optionsCursor === 0) setOptions((o) => ({ ...o, prune: !o.prune }))
        else setOptions((o) => ({ ...o, dryRun: !o.dryRun }))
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

  if (!app || targets.length === 0) return null

  const width = Math.min(72, screenWidth - 4)

  if (step === "pick") {
    const effectiveNow = now ?? Date.now()
    const items: ListItem[] = targets.map((h) => {
      const revisions = h.revisions && h.revisions.length > 0 ? h.revisions : [h.revision]
      const deployed = deployedAtLabel(h, effectiveNow)
      const detail = sourceDetailLabel(h)
      return {
        id: h.id,
        label: [
          { text: revisions.map(shortRevision).join(", "), bold: true },
          ...(deployed ? [{ text: `  ${deployed}`, fg: "muted" as const }] : []),
          ...(detail ? [{ text: `  ${detail}`, fg: "muted" as const }] : []),
        ],
      }
    })
    return (
      <Dialog
        title={`Roll Back: ${app.name}`}
        hint="Enter:Select  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={Math.min(10, items.length + 2)}
      >
        <DialogList items={items} cursor={pickCursor} width={width - 2} rows={Math.min(8, items.length)} />
      </Dialog>
    )
  }

  if (!entry) return null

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
          { text: "  delete resources no longer defined at the target revision", fg: "muted" },
        ],
      },
      {
        id: "dryRun",
        label: [
          { text: `[${options.dryRun ? "x" : " "}] Dry Run`, bold: true },
          { text: "  preview only, applies nothing", fg: "muted" },
        ],
      },
      { id: "continue", label: [{ text: "Continue →", fg: "primary", bold: true }] },
    ]
    return (
      <Dialog
        title={`Rollback: ${app.name}`}
        hint="Enter:Toggle/Continue  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={7}
      >
        <DialogList items={items} cursor={optionsCursor} width={width - 2} rows={3} />
      </Dialog>
    )
  }

  if (step === "danger") {
    const items: ListItem[] = [
      { id: "cancel", label: [{ text: "Cancel", bold: true }] },
      { id: "confirm", label: [{ text: "Yes, prune and roll back", fg: "error", bold: true }] },
    ]
    return (
      <Dialog
        title="⚠ Confirm destructive rollback"
        hint="Enter:Select  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={6}
      >
        <Line
          segments={[
            {
              text: `This rollback will prune resources on "${app.name}". This cannot be undone.`,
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
        title="Confirm rollback"
        hint="Enter:Confirm  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={6}
      >
        <Line
          segments={[
            { text: "Rollback is permanent and affects a live application. Type ", fg: "error" },
            { text: `"${app.name}"`, fg: "error", bold: true },
            { text: " to confirm:", fg: "error" },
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
  const entryRevisions = entry.revisions && entry.revisions.length > 0 ? entry.revisions : [entry.revision]
  const currentRevisions =
    current?.revisions && current.revisions.length > 0 ? current.revisions : current ? [current.revision] : []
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
    [{ text: "Currently deployed: ", fg: "muted" }],
    ...currentRevisions.map((r): Segments => [{ text: `  ${shortRevision(r)}`, fg: "muted" }]),
    [{ text: "" }],
    [{ text: "Rolling back to: ", fg: "muted" }],
    ...entryRevisions.map((r): Segments => [{ text: `  ${shortRevision(r)}`, fg: "primary", bold: true }]),
    [{ text: "" }],
    [
      {
        text: "This re-applies that revision's manifests now. Any changes made to Git since then are not undone — the next sync (manual or automated) will move the application forward again.",
        fg: "warning",
      },
    ],
    [
      { text: "Options: ", fg: "muted" },
      { text: [options.prune && "prune", options.dryRun && "dry-run"].filter(Boolean).join(", ") || "none" },
    ],
  ]

  return (
    <Dialog
      title="Confirm Rollback"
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
