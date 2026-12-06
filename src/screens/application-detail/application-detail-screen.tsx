import { useEffect, useMemo, useRef, useState } from "react"
import type { AutoSyncCommands } from "../../commands/auto-sync.tsx"
import { canMutate } from "../../commands/guard.ts"
import { applicationWebUrl } from "../../commands/open-browser.ts"
import type { RollbackCommands } from "../../commands/rollback.tsx"
import type { SyncCommands } from "../../commands/sync.tsx"
import type { Layout } from "../../components/layout/compute-layout.ts"
import { Panel } from "../../components/layout/panel.tsx"
import { errorLines, MessageBlock, staleLine } from "../../components/status/message-block.tsx"
import { scrollWindow } from "../../components/table/columns.ts"
import { Line, type Segments } from "../../components/text/line.tsx"
import { type Application, previousHistoryEntry } from "../../domain/application.ts"
import {
  type FlatResourceRow,
  flattenResourceTree,
  mergeResourceStatuses,
  resourceKey,
} from "../../domain/resource-tree.ts"
import {
  useApplicationEventsQuery,
  useApplicationQuery,
  useManagedResourcesQuery,
  useResourceTreeQuery,
} from "../../hooks/queries.ts"
import { useActions, useActiveContext, useServices, useTheme } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { useLogStream } from "../../hooks/use-log-stream.ts"
import { computeResourceDiffs, diffLines, diffSummary } from "./diff.ts"
import { eventsLines } from "./events.ts"
import { historyLines } from "./history.ts"
import { logLines, logWindow } from "./logs.ts"
import { manifestLines } from "./manifest.ts"
import { overviewLines } from "./overview.ts"
import {
  defaultExpanded,
  descendantCountMap,
  managedResourceKeySet,
  moveResourceSelection,
  resolveSelectableResource,
  resourcesFromSelection,
  resourceTreeLines,
} from "./resources.ts"
import { detailTabBarSegments } from "./tab-bar.ts"
import { type DetailTabId, nextTab, prevTab } from "./tabs.ts"

type ScrollableTabId = Exclude<DetailTabId, "resources">
const SCROLLABLE_TAB_IDS: ScrollableTabId[] = ["overview", "diff", "manifest", "logs", "events", "history"]

interface Props {
  layout: Layout
  width: number
  contextName: string
  appName: string
  appNamespace: string
  /** Row from the list, shown instantly while the detail request is in flight. */
  placeholder?: Application
  now: number
  syncCommands: SyncCommands
  rollbackCommands: RollbackCommands
  autoSyncCommands: AutoSyncCommands
}

export function ApplicationDetailScreen({
  layout,
  width,
  contextName,
  appName,
  appNamespace,
  placeholder,
  now,
  syncCommands,
  rollbackCommands,
  autoSyncCommands,
}: Props) {
  const { icons } = useTheme()
  const services = useServices()
  const actions = useActions()
  const context = useActiveContext()
  // `useLogStream`'s start/stop callbacks key off this object's identity, so
  // it must stay stable across renders instead of being a literal.
  const ref = useMemo(() => ({ name: appName, namespace: appNamespace }), [appName, appNamespace])

  const query = useApplicationQuery(contextName, ref, placeholder)
  const app = query.data
  const appKey = app?.key ?? placeholder?.key

  const [activeTab, setActiveTab] = useState<DetailTabId>("overview")
  const [offsets, setOffsets] = useState<Record<ScrollableTabId, number>>(
    () => Object.fromEntries(SCROLLABLE_TAB_IDS.map((id) => [id, 0])) as Record<ScrollableTabId, number>,
  )

  const [expanded, setExpanded] = useState<Set<string> | undefined>(undefined)
  const [selectedResourceKey, setSelectedResourceKey] = useState<string | undefined>(undefined)
  const [resourceSelection, setResourceSelection] = useState<Set<string>>(() => new Set())
  const resourceOffsetRef = useRef(0)

  const [maskSecrets, setMaskSecrets] = useState(true)
  const [manifestMode, setManifestMode] = useState<"target" | "live">("live")

  const [logsFollow, setLogsFollow] = useState(true)

  const resourceTree = useResourceTreeQuery(contextName, ref, { enabled: activeTab === "resources" })
  const managedResources = useManagedResourcesQuery(contextName, ref, {
    enabled: activeTab === "diff" || activeTab === "manifest",
  })
  const eventsQuery = useApplicationEventsQuery(contextName, ref, { enabled: activeTab === "events" })
  const logStream = useLogStream(contextName, ref, {}, { enabled: activeTab === "logs" && logsFollow })

  // Per-resource sync status only exists on `Application.status.resources[]`;
  // merge it into the tree built from `/resource-tree`, which has none.
  const resourceTreeData = useMemo(
    () =>
      resourceTree.data && app ? mergeResourceStatuses(resourceTree.data, app.resources) : resourceTree.data,
    [resourceTree.data, app],
  )

  useEffect(() => {
    if (resourceTreeData && expanded === undefined) setExpanded(defaultExpanded(resourceTreeData))
  }, [resourceTreeData, expanded])

  useEffect(() => {
    if (!logsFollow) return
    setOffsets((o) => (o.logs === logStream.lines.length ? o : { ...o, logs: logStream.lines.length }))
  }, [logStream.lines.length, logsFollow])

  const innerWidth = width - 2
  const viewport = Math.max(1, layout.bodyHeight - 3)

  // Diffing and YAML conversion are per-response work; redoing them on every
  // keypress would make scrolling a large application crawl.
  const resourceDiffs = useMemo(
    () => (managedResources.data ? computeResourceDiffs(managedResources.data) : undefined),
    [managedResources.data],
  )
  const diffTabLines = useMemo(
    () => (resourceDiffs ? diffLines(resourceDiffs, icons, { maskSecrets, width: innerWidth }) : []),
    [resourceDiffs, icons, maskSecrets, innerWidth],
  )
  const manifestTabLines = useMemo(() => {
    const resources = managedResources.data
    if (!resources) return []
    if (resources.length === 0) return [[{ text: "No managed resources", fg: "muted" }]] as Segments[]
    const out: Segments[] = []
    resources.forEach((r, i) => {
      if (i > 0) out.push([{ text: "" }])
      out.push(...manifestLines(r, icons, { mode: manifestMode, maskSecrets, width: innerWidth }))
    })
    return out
  }, [managedResources.data, icons, manifestMode, maskSecrets, innerWidth])

  const banner: Segments | undefined = (() => {
    if (activeTab === "resources")
      return resourceTreeData && resourceTree.error ? staleLine(resourceTree.error) : undefined
    if (activeTab === "diff" || activeTab === "manifest")
      return managedResources.data && managedResources.error ? staleLine(managedResources.error) : undefined
    if (activeTab === "events")
      return eventsQuery.data && eventsQuery.error ? staleLine(eventsQuery.error) : undefined
    if (activeTab === "logs")
      return logStream.lines.length > 0 && logStream.error ? staleLine(logStream.error) : undefined
    return app && query.error ? staleLine(query.error) : undefined
  })()
  const contentRows = Math.max(1, viewport - (banner ? 1 : 0))

  // Resources tab: flatten the tree, keep a selection cursor, and let the
  // row window follow it (same pattern as the applications table).
  const flatRows: FlatResourceRow[] = resourceTreeData
    ? flattenResourceTree(resourceTreeData, expanded ?? new Set())
    : []
  const resourceCounts = resourceTreeData ? descendantCountMap(resourceTreeData) : undefined
  const managedKeys = useMemo(() => (app ? managedResourceKeySet(app.resources) : new Set<string>()), [app])
  const selectedIndex = selectedResourceKey
    ? flatRows.findIndex((r) => resourceKey(r.node) === selectedResourceKey)
    : flatRows.length > 0
      ? 0
      : -1
  const resolvedIndex = selectedIndex === -1 && flatRows.length > 0 ? 0 : selectedIndex
  if (resourceTreeData) {
    resourceOffsetRef.current = scrollWindow(
      Math.max(0, resolvedIndex),
      resourceOffsetRef.current,
      contentRows,
      flatRows.length,
    )
  }
  const resourceBaseLines = resourceTreeLines(flatRows, icons, {
    width: Math.max(0, innerWidth - 2),
    counts: resourceCounts,
    // Most resources live in the app's destination namespace; only show the
    // ones that differ.
    namespace: app?.destination.namespace,
    selection: resourceSelection,
    managedKeys,
  })
  const resourceLines: Segments[] = resourceBaseLines.map((segments, i) =>
    flatRows.length > 0
      ? [{ text: i === resolvedIndex ? `${icons.cursor} ` : "  ", fg: "primary", bold: true }, ...segments]
      : segments,
  )

  const moveResourceCursor = (delta: number) => {
    const next = moveResourceSelection(flatRows, selectedResourceKey, delta)
    if (next !== undefined) setSelectedResourceKey(next)
  }
  const resourceJumpTop = () => {
    const first = flatRows[0]
    if (first) setSelectedResourceKey(resourceKey(first.node))
  }
  const resourceJumpBottom = () => {
    const last = flatRows[flatRows.length - 1]
    if (last) setSelectedResourceKey(resourceKey(last.node))
  }

  let lines: Segments[] = []
  let loadingLabel: string | undefined
  let errorNoData: unknown

  switch (activeTab) {
    case "overview":
      if (app) lines = overviewLines(app, icons, { now })
      else if (query.error) errorNoData = query.error
      else loadingLabel = "application"
      break
    case "resources":
      if (resourceTreeData) lines = resourceLines
      else if (resourceTree.error) errorNoData = resourceTree.error
      else loadingLabel = "resource tree"
      break
    case "diff":
      if (managedResources.data) lines = diffTabLines
      else if (managedResources.error) errorNoData = managedResources.error
      else loadingLabel = "managed resources"
      break
    case "manifest":
      if (managedResources.data) lines = manifestTabLines
      else if (managedResources.error) errorNoData = managedResources.error
      else loadingLabel = "managed resources"
      break
    case "logs":
      lines = logLines(logStream.lines, { width: innerWidth, showTimestamp: true })
      if (logStream.lines.length === 0) {
        if (logStream.error) errorNoData = logStream.error
        else if (logStream.streaming) loadingLabel = "logs"
      }
      break
    case "events":
      if (eventsQuery.data) lines = eventsLines(eventsQuery.data, icons, { width: innerWidth, now })
      else if (eventsQuery.error) errorNoData = eventsQuery.error
      else loadingLabel = "events"
      break
    case "history":
      if (app) lines = historyLines(app.history, icons, { width: innerWidth, now })
      else if (query.error) errorNoData = query.error
      else loadingLabel = "history"
      break
  }

  let offset: number
  let maxOffset: number
  if (activeTab === "resources") {
    maxOffset = Math.max(0, flatRows.length - contentRows)
    offset = resourceOffsetRef.current
  } else {
    maxOffset = Math.max(0, lines.length - contentRows)
    offset =
      activeTab === "logs"
        ? logWindow(lines.length, offsets.logs, contentRows).start
        : Math.min(offsets[activeTab], maxOffset)
  }

  const mutationDisabledReason = canMutate(context) ? undefined : `context "${contextName}" is read-only`
  const rollbackDisabledReason =
    mutationDisabledReason ??
    (app?.autoSync.enabled
      ? "blocked while auto-sync is enabled"
      : app && !previousHistoryEntry(app)
        ? "no earlier revision to roll back to"
        : undefined)

  const scrollActive = (to: number) => {
    if (activeTab === "resources") return
    const clamped = Math.max(0, Math.min(maxOffset, to))
    setOffsets((o) => ({ ...o, [activeTab]: clamped }))
  }

  useKeyScope("detail", {
    scrollDown: () => (activeTab === "resources" ? moveResourceCursor(1) : scrollActive(offset + 1)),
    scrollUp: () => (activeTab === "resources" ? moveResourceCursor(-1) : scrollActive(offset - 1)),
    top: () => (activeTab === "resources" ? resourceJumpTop() : scrollActive(0)),
    bottom: () => (activeTab === "resources" ? resourceJumpBottom() : scrollActive(maxOffset)),
    pageDown: () =>
      activeTab === "resources" ? moveResourceCursor(contentRows) : scrollActive(offset + contentRows),
    pageUp: () =>
      activeTab === "resources" ? moveResourceCursor(-contentRows) : scrollActive(offset - contentRows),
    back: () => actions.back(),
    openBrowser: () => {
      const base = services.contexts.dataSource(contextName).webUrl
      if (!base) return actions.notify("Demo mode: no Argo CD Web UI to open", "warning")
      const url = applicationWebUrl(base, { name: appName, namespace: appNamespace })
      services.openUrl(url).then(
        () => actions.notify(`Opened ${url}`, "success"),
        (e: Error) => actions.notify(`Cannot open browser: ${e.message}`, "error"),
      )
    },
    nextTab: () => setActiveTab((t) => nextTab(t)),
    prevTab: () => setActiveTab((t) => prevTab(t)),
    tabOverview: () => setActiveTab("overview"),
    tabResources: () => setActiveTab("resources"),
    tabDiff: () => setActiveTab("diff"),
    tabManifest: () => setActiveTab("manifest"),
    tabLogs: () => setActiveTab("logs"),
    tabEvents: () => setActiveTab("events"),
    tabHistory: () => setActiveTab("history"),
    toggleExpand: () => {
      if (activeTab === "resources") {
        const row = selectedResourceKey
          ? flatRows.find((r) => resourceKey(r.node) === selectedResourceKey)
          : flatRows[0]
        if (!row?.hasChildren) return
        const key = resourceKey(row.node)
        setExpanded((prev) => {
          const next = new Set(prev ?? [])
          if (next.has(key)) next.delete(key)
          else next.add(key)
          return next
        })
      } else if (activeTab === "manifest") {
        setManifestMode((m) => (m === "live" ? "target" : "live"))
      }
    },
    toggleFollow: () => setLogsFollow((f) => !f),
    toggleMask: () => setMaskSecrets((m) => !m),
    sync: () =>
      app &&
      (resourceSelection.size > 0
        ? syncCommands.requestSync(app, { resources: resourcesFromSelection(flatRows, resourceSelection) })
        : syncCommands.requestSync(app)),
    syncOptions: () => app && syncCommands.requestSync(app, { withOptions: true }),
    refresh: () => app && syncCommands.requestRefresh(app, "normal"),
    hardRefresh: () => app && syncCommands.requestRefresh(app, "hard"),
    toggleSelect: () => {
      if (activeTab !== "resources") return
      const row = selectedResourceKey
        ? flatRows.find((r) => resourceKey(r.node) === selectedResourceKey)
        : flatRows[0]
      if (!row) return
      const startKey = resourceKey(row.node)
      const resolved = resolveSelectableResource(flatRows, managedKeys, startKey)
      if (!resolved) {
        actions.notify(
          `${row.node.kind}/${row.node.name} has no managed resource to sync — nothing to select`,
          "warning",
        )
        return
      }
      if (resolved.resolvedFromChild) {
        actions.notify(
          `${row.node.kind}/${row.node.name} is not individually syncable; selected its managed resource ${resolved.ref.kind}/${resolved.ref.name} instead`,
          "info",
        )
      }
      setResourceSelection((prev) => {
        const next = new Set(prev)
        if (next.has(resolved.key)) next.delete(resolved.key)
        else next.add(resolved.key)
        return next
      })
    },
    clearSelection: () => {
      if (activeTab === "resources") setResourceSelection(new Set())
    },
    rollback: {
      run: () => app && rollbackCommands.requestRollback(app),
      disabledReason: rollbackDisabledReason,
    },
    toggleAutoSync: {
      run: () => app && autoSyncCommands.requestToggleAutoSync(app),
      disabledReason: mutationDisabledReason,
    },
  })

  const diffChangedCount = resourceDiffs ? diffSummary(resourceDiffs).changedResources : 0
  const logsState = logStream.error ? "error" : logStream.streaming ? "following" : "stopped"
  const tabBarSegments = detailTabBarSegments(activeTab, {
    width: innerWidth,
    runningIcon: icons.operation.Running,
    tracking: Boolean(appKey && syncCommands.isTracking(appKey)),
    fetching: query.isFetching,
    diffChangedCount,
    logsState,
  })

  const totalForPosition = activeTab === "resources" ? flatRows.length : lines.length
  const position =
    totalForPosition > contentRows
      ? `${offset + 1}-${Math.min(totalForPosition, offset + contentRows)}/${totalForPosition}`
      : ""

  const body = (() => {
    if (loadingLabel)
      return (
        <MessageBlock lines={[[{ text: `  Loading ${loadingLabel}…`, fg: "muted" }]]} width={innerWidth} />
      )
    if (errorNoData !== undefined) return <MessageBlock lines={errorLines(errorNoData)} width={innerWidth} />
    return lines.slice(offset, offset + contentRows).map((segments, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
      <Line key={offset + i} segments={segments} width={innerWidth} />
    ))
  })()

  return (
    <Panel
      title={`${appNamespace ? `${appNamespace}/` : ""}${appName}`}
      bottomTitle={position}
      width={width}
      height={layout.bodyHeight}
      focused
    >
      <Line segments={tabBarSegments} width={innerWidth} />
      {banner ? <Line segments={banner} width={innerWidth} /> : null}
      {body}
    </Panel>
  )
}
