import { useEffect, useMemo, useRef, useState } from "react"
import type { AutoSyncCommands } from "../../commands/auto-sync.tsx"
import { canMutate } from "../../commands/guard.ts"
import { applicationWebUrl } from "../../commands/open-browser.ts"
import type { SyncCommands } from "../../commands/sync.tsx"
import type { Layout } from "../../components/layout/compute-layout.ts"
import { Panel } from "../../components/layout/panel.tsx"
import { errorLines, MessageBlock, staleLine } from "../../components/status/message-block.tsx"
import { scrollWindow } from "../../components/table/columns.ts"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Application } from "../../domain/application.ts"
import { filterApplications, QUICK_FILTERS, sortApplications } from "../../domain/filter.ts"
import type { ConnectionStatus } from "../../hooks/queries.ts"
import { useActions, useActiveContext, useAppStore, useServices, useTheme } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { overviewLines } from "../application-detail/overview.ts"
import { ApplicationTable } from "./application-table.tsx"
import { applicationColumns } from "./columns.ts"

const FILTER_DEBOUNCE_MS = 120

interface Props {
  layout: Layout
  width: number
  apps: Application[] | undefined
  connection: ConnectionStatus | undefined
  now: number
  syncCommands: SyncCommands
  autoSyncCommands: AutoSyncCommands
}

/** Derives the visible list; exported for tests. */
export function visibleApplications(
  apps: readonly Application[],
  quickQuery: string,
  query: string,
  sort: Parameters<typeof sortApplications>[1],
): Application[] {
  return sortApplications(filterApplications(filterApplications(apps, quickQuery), query), sort)
}

export function ApplicationsScreen({
  layout,
  width,
  apps,
  connection,
  now,
  syncCommands,
  autoSyncCommands,
}: Props) {
  const { colors, icons } = useTheme()
  const services = useServices()
  const context = useActiveContext()
  const actions = useActions()
  const inputMode = useAppStore((s) => s.inputMode)
  const draft = useAppStore((s) => s.filterDraft)
  const query = useAppStore((s) => s.filterQuery)
  const quickFilter = useAppStore((s) => s.quickFilter)
  const sort = useAppStore((s) => s.sort)
  const cursorKey = useAppStore((s) => s.cursorKey)
  const selection = useAppStore((s) => s.selection)
  const showPreview = useAppStore((s) => s.showPreview)

  // Live, debounced filtering while typing.
  const [liveQuery, setLiveQuery] = useState(query)
  useEffect(() => {
    if (!inputMode) {
      setLiveQuery(query)
      return
    }
    const timer = setTimeout(() => setLiveQuery(draft), FILTER_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [inputMode, draft, query])

  const quick = QUICK_FILTERS.find((q) => q.id === quickFilter) ?? QUICK_FILTERS[0]
  const list = useMemo(
    () => visibleApplications(apps ?? [], quick.query, liveQuery, sort),
    [apps, quick.query, liveQuery, sort],
  )
  // Stable identity so unaffected rows keep their memoized render across
  // cursor/selection-only re-renders.
  const columns = useMemo(
    () => applicationColumns({ showNamespace: services.config.ui.showNamespace }),
    [services.config.ui.showNamespace],
  )

  const lastIndex = useRef(0)
  const found = cursorKey ? list.findIndex((a) => a.key === cursorKey) : -1
  const cursor = found >= 0 ? found : Math.min(lastIndex.current, Math.max(0, list.length - 1))
  lastIndex.current = cursor
  const selected = list[cursor]

  const staleBanner =
    apps && connection?.error ? staleLine(connection.error, connection.nextRetryMs) : undefined
  const offsetRef = useRef(0)
  const rows = Math.max(1, layout.tableRows - (staleBanner ? 1 : 0))
  offsetRef.current = scrollWindow(cursor, offsetRef.current, rows, list.length)

  const moveTo = (index: number) => {
    const target = list[Math.max(0, Math.min(list.length - 1, index))]
    if (target) actions.setCursor(target.key)
  }

  const syncDisabledReason = canMutate(context)
    ? undefined
    : `context "${context?.name ?? "current"}" is read-only`

  useKeyScope("list", {
    moveDown: () => moveTo(cursor + 1),
    moveUp: () => moveTo(cursor - 1),
    top: () => moveTo(0),
    bottom: () => moveTo(list.length - 1),
    pageDown: () => moveTo(cursor + rows),
    pageUp: () => moveTo(cursor - rows),
    open: () => selected && actions.openDetail(selected),
    filter: () => actions.startFilter(),
    clearFilter: () => actions.clearFilter(),
    cyclePreset: () => actions.cycleQuickFilter(),
    sortNext: () => actions.cycleSort(1),
    sortPrev: () => actions.cycleSort(-1),
    sortReverse: () => actions.reverseSort(),
    togglePreview: () => actions.togglePreview(),
    openBrowser: () => {
      if (!selected) return
      const base = services.contexts.dataSource(context?.name ?? "").webUrl
      if (!base) {
        actions.notify("Demo mode: no Argo CD Web UI to open", "warning")
        return
      }
      const url = applicationWebUrl(base, selected)
      services.openUrl(url).then(
        () => actions.notify(`Opened ${url}`, "success"),
        (e: Error) => actions.notify(`Cannot open browser: ${e.message}`, "error"),
      )
    },
    quit: () => services.exit(),
    sync: {
      run: () =>
        selection.size > 0 ? syncCommands.requestBulkSync() : selected && syncCommands.requestSync(selected),
      disabledReason: syncDisabledReason,
    },
    syncOptions: {
      run: () =>
        selection.size > 0
          ? syncCommands.requestBulkSync()
          : selected && syncCommands.requestSync(selected, { withOptions: true }),
      disabledReason: syncDisabledReason,
    },
    refresh: () => selected && syncCommands.requestRefresh(selected, "normal"),
    hardRefresh: () => selected && syncCommands.requestRefresh(selected, "hard"),
    toggleSelect: () => {
      if (!selected) return
      actions.toggleSelection(selected.key)
      moveTo(cursor + 1)
    },
    selectAll: () => actions.selectAll(list.map((a) => a.key)),
    clearSelection: () => actions.clearSelection(),
    toggleAutoSync: {
      run: () => selected && autoSyncCommands.requestToggleAutoSync(selected),
      disabledReason: syncDisabledReason,
    },
  })
  useKeyScope("input", {
    submit: () => actions.commitFilter(),
    cancel: () => actions.cancelFilter(),
  })

  const listWidth = layout.listWidth
  const innerWidth = listWidth - 2
  const panelHeight = layout.bodyHeight - layout.bottomPreviewHeight
  const total = apps?.length ?? 0

  // Filter bar
  const countText = `${list.length}/${total}`
  const quickText = quick.id === "all" ? "" : `[${quick.label}] `
  const filterBarRight: Segments = [
    { text: quickText, fg: "warning", bold: true },
    { text: countText, fg: "muted" },
  ]
  const rightWidth = quickText.length + countText.length + 1
  const activeQuery = inputMode ? draft : query

  const body = (() => {
    if (!apps && connection?.error)
      return <MessageBlock lines={errorLines(connection.error, connection)} width={innerWidth} />
    if (!apps)
      return <MessageBlock lines={[[{ text: "  Loading applications…", fg: "muted" }]]} width={innerWidth} />
    if (total === 0)
      return (
        <MessageBlock
          lines={[[{ text: "  No applications visible for this account.", fg: "muted" }]]}
          width={innerWidth}
        />
      )
    if (list.length === 0)
      return (
        <MessageBlock
          lines={[[{ text: "  No applications match the current filter. Press Esc to clear.", fg: "muted" }]]}
          width={innerWidth}
        />
      )
    return (
      <ApplicationTable
        apps={list}
        columns={columns}
        width={innerWidth}
        rows={rows}
        offset={offsetRef.current}
        cursor={cursor}
        sort={sort}
        now={now}
        selection={selection}
      />
    )
  })()

  const title = `Applications ${list.length}${list.length !== total ? `/${total}` : ""}${
    selection.size > 0 ? ` (${selection.size} selected)` : ""
  }`
  const position = list.length > 0 ? `${cursor + 1}/${list.length}` : ""

  return (
    <box flexDirection="column" width={width} height={layout.bodyHeight}>
      <box flexDirection="row" width={width} height={panelHeight}>
        <Panel title={title} bottomTitle={position} width={listWidth} height={panelHeight} focused>
          <box flexDirection="row" height={1} width={innerWidth}>
            <text fg={colors.primary} height={1}>
              {"/ "}
            </text>
            {inputMode ? (
              <input
                focused
                value={draft}
                onInput={actions.setFilterDraft}
                placeholder="name, health:degraded sync:outofsync project:… ns:… -health:healthy"
                width={Math.max(4, innerWidth - 2 - rightWidth)}
                backgroundColor={colors.surface}
                focusedBackgroundColor={colors.surface}
                textColor={colors.foreground}
                focusedTextColor={colors.foreground}
                placeholderColor={colors.muted}
                cursorColor={colors.primary}
              />
            ) : (
              <Line
                segments={
                  activeQuery ? [{ text: activeQuery }] : [{ text: "Filter applications…", fg: "muted" }]
                }
                width={Math.max(4, innerWidth - 2 - rightWidth)}
              />
            )}
            <Line segments={[{ text: " " }, ...filterBarRight]} width={rightWidth} />
          </box>
          {staleBanner ? <Line segments={staleBanner} width={innerWidth} /> : null}
          {body}
        </Panel>
        {layout.previewMode === "side" && showPreview ? (
          <Panel title="Preview" width={layout.previewWidth} height={panelHeight}>
            {selected ? (
              overviewLines(selected, icons, { compact: true, now })
                .slice(0, panelHeight - 2)
                // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
                .map((segments, i) => <Line key={i} segments={segments} width={layout.previewWidth - 2} />)
            ) : (
              <Line
                segments={[{ text: "No application selected", fg: "muted" }]}
                width={layout.previewWidth - 2}
              />
            )}
          </Panel>
        ) : null}
      </box>
      {layout.previewMode === "bottom" && showPreview ? (
        <Panel title="Selected" width={width} height={layout.bottomPreviewHeight}>
          {selected ? (
            <BottomPreview app={selected} width={width - 2} />
          ) : (
            <Line segments={[{ text: "-", fg: "muted" }]} width={width - 2} />
          )}
        </Panel>
      ) : null}
    </box>
  )
}

function BottomPreview({ app, width }: { app: Application; width: number }) {
  const src = app.sources[0]
  return (
    <>
      <Line
        segments={[
          { text: app.name, bold: true },
          { text: `  project: `, fg: "muted" },
          { text: app.project, fg: "secondary" },
          { text: `  dest: `, fg: "muted" },
          {
            text: `${app.destination.name || app.destination.server || "-"}/${app.destination.namespace ?? "-"}`,
          },
        ]}
        width={width}
      />
      <Line
        segments={[
          { text: "source: ", fg: "muted" },
          {
            text: app.multiSource
              ? `${app.sources.length} sources (multi-source)`
              : `${src?.repoURL ?? "-"} ${src?.path ?? src?.chart ?? ""}@${src?.targetRevision ?? "-"}`,
          },
        ]}
        width={width}
      />
      <Line
        segments={[
          { text: "message: ", fg: "muted" },
          {
            text: app.conditions[0]?.message ?? app.health.message ?? app.operation?.message ?? "-",
            fg: app.conditions.length ? "warning" : "foreground",
          },
        ]}
        width={width}
      />
    </>
  )
}
