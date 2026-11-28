import { useEffect, useMemo, useState } from "react"
import type { BulkSyncResult, SyncCommands } from "../../commands/sync.tsx"
import { Dialog, DialogList, type ListItem } from "../../components/dialog/dialog.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Application } from "../../domain/application.ts"
import { useActions, useActiveContext, useAppStore } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"

export interface BulkDialogProps {
  screenWidth: number
  screenHeight: number
  /** The current context's applications, to resolve the selected keys. */
  apps: Application[] | undefined
  /** Owned by `ContextView`; see `src/commands/sync.tsx` for why it must not be re-created here. */
  syncCommands: SyncCommands
}

interface Options {
  prune: boolean
  dryRun: boolean
  force: boolean
}

type Step = "options" | "confirm" | "danger" | "typeName" | "running" | "summary"

const NAMES_VISIBLE = 8
const FAILED_VISIBLE = 8

/**
 * Multi-application confirmation and execution for a bulk sync, driven by
 * the store's multi-selection. Always starts at the options step (prune /
 * dry-run / force), since the overlay carries no mode to distinguish a
 * plain "s" from "S" the way the single-application dialog does. Esc
 * cancels and fires nothing up through the confirm/danger/typeName steps;
 * once execution starts, Esc only hides this dialog — the submissions
 * already in flight are owned by `syncCommands`, not by this component.
 */
export function BulkDialog(props: BulkDialogProps) {
  const { screenWidth, screenHeight, apps, syncCommands } = props
  const actions = useActions()
  const context = useActiveContext()
  const selection = useAppStore((s) => s.selection)
  const inputMode = useAppStore((s) => s.inputMode)

  const selectedApps = useMemo(() => (apps ?? []).filter((a) => selection.has(a.key)), [apps, selection])

  const [step, setStep] = useState<Step>("options")
  const [options, setOptions] = useState<Options>({ prune: false, dryRun: false, force: false })
  const [optionsCursor, setOptionsCursor] = useState(0)
  const [dangerCursor, setDangerCursor] = useState(0)
  const [typed, setTyped] = useState("")
  const [namesOffset, setNamesOffset] = useState(0)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [results, setResults] = useState<BulkSyncResult[] | undefined>(undefined)

  // Safety net: if the selection emptied mid-dialog (e.g. context switch), close rather than hang open.
  useEffect(() => {
    if (step !== "running" && step !== "summary" && selectedApps.length === 0) actions.setOverlay(null)
  }, [selectedApps.length, step, actions])

  const close = () => {
    if (inputMode) actions.setInputMode(false)
    actions.setOverlay(null)
  }

  const execute = () => {
    actions.setInputMode(false)
    setStep("running")
    setProgress({ done: 0, total: selectedApps.length })
    syncCommands
      .runBulkSync(
        selectedApps,
        { prune: options.prune, dryRun: options.dryRun, force: options.force },
        (done, total) => setProgress({ done, total }),
      )
      .then((res) => {
        setResults(res)
        setStep("summary")
        const ok = res.filter((r) => r.ok).length
        const failed = res.length - ok
        actions.notify(
          failed === 0 ? `Bulk sync: ${ok} succeeded` : `Bulk sync: ${ok} succeeded, ${failed} failed`,
          failed === 0 ? "success" : "warning",
        )
      })
  }

  const dangerous = options.prune || options.force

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
      else if (step === "confirm")
        setNamesOffset((o) => Math.min(Math.max(0, selectedApps.length - NAMES_VISIBLE), o + 1))
    },
    moveUp: () => {
      if (step === "options") setOptionsCursor((c) => Math.max(0, c - 1))
      else if (step === "danger") setDangerCursor((c) => Math.max(0, c - 1))
      else if (step === "confirm") setNamesOffset((o) => Math.max(0, o - 1))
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
        return
      }
      if (step === "summary") close()
    },
  })

  useKeyScope("input", {
    submit: () => {
      if (context && typed === context.name) execute()
      else actions.notify("Context name does not match", "warning")
    },
    cancel: close,
  })

  if (selectedApps.length === 0) return null

  const width = Math.min(72, screenWidth - 4)
  const count = selectedApps.length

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
        title={`Bulk Sync: ${count} application${count === 1 ? "" : "s"}`}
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
      {
        id: "confirm",
        label: [
          { text: `Yes, ${what} ${count} application${count === 1 ? "" : "s"}`, fg: "error", bold: true },
        ],
      },
    ]
    return (
      <Dialog
        title="⚠ Confirm destructive bulk sync"
        hint="Enter:Select  Esc:Cancel"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={6}
      >
        <Line
          segments={[
            {
              text: `This sync will ${what} resources on ${count} applications. This cannot be undone.`,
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
    const contextName = context?.name ?? ""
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
            {
              text: `. Type "${contextName}" to confirm bulk sync of ${count} applications:`,
              fg: "production",
            },
          ]}
          width={width - 2}
        />
        <box flexDirection="row" height={1} width={width - 2}>
          <input focused value={typed} onInput={setTyped} placeholder={contextName} width={width - 4} />
        </box>
      </Dialog>
    )
  }

  if (step === "running") {
    return (
      <Dialog
        title="Bulk Sync"
        hint="Esc:Hide"
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        width={width}
        height={5}
      >
        <Line
          segments={[{ text: `Syncing ${progress.done}/${progress.total} applications…`, bold: true }]}
          width={width - 2}
        />
        <Line
          segments={[
            { text: "This continues in the background even if you close this dialog.", fg: "muted" },
          ]}
          width={width - 2}
        />
      </Dialog>
    )
  }

  if (step === "summary") {
    const all = results ?? []
    const succeeded = all.filter((r) => r.ok)
    const failed = all.filter((r) => !r.ok)
    const visibleFailed = failed.slice(0, FAILED_VISIBLE)
    const lines: Segments[] = [
      [{ text: "✓ Succeeded: ", fg: "success", bold: true }, { text: String(succeeded.length) }],
      [
        { text: "✖ Failed: ", fg: failed.length > 0 ? "error" : "muted", bold: true },
        { text: String(failed.length) },
      ],
      ...visibleFailed.map(
        (r): Segments => [
          { text: `  ${r.app.namespace}/${r.app.name}: `, fg: "error" },
          { text: r.error ?? "unknown error", fg: "muted" },
        ],
      ),
      ...(failed.length > visibleFailed.length
        ? [[{ text: `  …and ${failed.length - visibleFailed.length} more`, fg: "muted" }] as Segments]
        : []),
    ]
    return (
      <Dialog
        title="Bulk Sync Summary"
        hint="Enter/Esc:Close"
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

  // step === "confirm"
  const visibleNames = selectedApps.slice(namesOffset, namesOffset + NAMES_VISIBLE)
  const optionsSummary =
    [options.prune && "prune", options.dryRun && "dry-run", options.force && "force"]
      .filter(Boolean)
      .join(", ") || "none (safe defaults)"
  const headerLines: Segments[] = [
    [
      { text: "Operation: ", fg: "muted" },
      { text: "Bulk Sync", bold: true },
    ],
    [
      { text: "Context: ", fg: "muted" },
      { text: context?.name ?? "-", fg: context?.production ? "production" : "foreground", bold: true },
    ],
    [
      { text: "Applications: ", fg: "muted" },
      { text: String(count), bold: true },
    ],
    [{ text: "Options: ", fg: "muted" }, { text: optionsSummary }],
  ]
  const nameLines: Segments[] = visibleNames.map((a) => [{ text: `  ${a.namespace}/${a.name}` }])
  const scrollLine: Segments[] =
    count > NAMES_VISIBLE
      ? [
          [
            {
              text: `  (${namesOffset + 1}-${Math.min(namesOffset + NAMES_VISIBLE, count)} of ${count}, ↑/↓ to scroll)`,
              fg: "muted",
            },
          ],
        ]
      : []
  const lines = [...headerLines, [{ text: "" }] as Segments, ...nameLines, ...scrollLine]

  return (
    <Dialog
      title="Confirm Bulk Sync"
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
