import { useTerminalDimensions } from "@opentui/react"
import { type QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query"
import { Component, type ReactNode, useEffect, useMemo, useState } from "react"
import { describeError } from "./api/errors.ts"
import { useAutoSyncCommands } from "./commands/auto-sync.tsx"
import { useRollbackCommands } from "./commands/rollback.tsx"
import { OperationTrackers, useSyncCommands } from "./commands/sync.tsx"
import { computeLayout } from "./components/layout/compute-layout.ts"
import { Dashboard } from "./components/layout/dashboard.tsx"
import { Footer } from "./components/layout/footer.tsx"
import { Header } from "./components/layout/header.tsx"
import { Line } from "./components/text/line.tsx"
import { summarizeApplications } from "./domain/application.ts"
import {
  connectionStatus,
  queryKeys,
  useApplicationSetsQuery,
  useApplicationsQuery,
  useClustersQuery,
  useProjectsQuery,
  useRepositoriesQuery,
  useVersionQuery,
} from "./hooks/queries.ts"
import {
  type AppServices,
  ServicesProvider,
  useActions,
  useActiveContext,
  useAppStore,
  useServices,
  useTheme,
} from "./hooks/services.tsx"
import { activeScopes, KeymapProvider, useKeyScope } from "./hooks/use-keymap.tsx"
import { ApplicationDetailScreen } from "./screens/application-detail/application-detail-screen.tsx"
import { AutoSyncDialog } from "./screens/application-detail/auto-sync-dialog.tsx"
import { RollbackDialog } from "./screens/application-detail/rollback-dialog.tsx"
import { ApplicationSetsScreen } from "./screens/application-sets/application-sets-screen.tsx"
import { ApplicationsScreen } from "./screens/applications/applications-screen.tsx"
import { BulkDialog } from "./screens/applications/bulk-dialog.tsx"
import { SyncDialog } from "./screens/applications/sync-dialog.tsx"
import { ClustersScreen } from "./screens/clusters/clusters-screen.tsx"
import { ContextSwitcher } from "./screens/contexts/context-switcher.tsx"
import { CredentialPromptDialog } from "./screens/contexts/credential-prompt-dialog.tsx"
import { HelpDialog } from "./screens/help/help-dialog.tsx"
import { CommandPalette } from "./screens/palette/command-palette.tsx"
import { ProjectsScreen } from "./screens/projects/projects-screen.tsx"
import { RepositoriesScreen } from "./screens/repositories/repositories-screen.tsx"
import { ThemePicker } from "./screens/settings/theme-picker.tsx"
import { ViewSwitcher } from "./screens/views/view-switcher.tsx"

/** Keeps a render-time error in one screen from taking down the whole TUI. */
class ScreenErrorBoundary extends Component<
  { children: ReactNode; resetKey: string; width: number },
  { error?: unknown }
> {
  override state: { error?: unknown } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: undefined })
  }

  override render() {
    if (this.state.error === undefined) return this.props.children
    const { title, message } = describeError(this.state.error)
    return (
      <box flexDirection="column" paddingTop={1}>
        <Line
          segments={[{ text: `  ✖ ${title} while rendering this screen`, fg: "error", bold: true }]}
          width={this.props.width}
        />
        <Line segments={[{ text: `    ${message}` }]} width={this.props.width} />
        <Line
          segments={[{ text: "    Press Esc to go back or Ctrl+C to exit.", fg: "muted" }]}
          width={this.props.width}
        />
      </box>
    )
  }
}

/** Ticks every few seconds so relative times stay fresh without refetching. */
function useNow(intervalMs = 5000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

function ContextView({ contextName, width, height }: { contextName: string; width: number; height: number }) {
  const services = useServices()
  const context = useActiveContext()
  const screen = useAppStore((s) => s.screen)
  const showPreview = useAppStore((s) => s.showPreview)
  const overlay = useAppStore((s) => s.overlay)
  const credentialPrompt = useAppStore((s) => s.credentialPrompt)
  const now = useNow()
  // Owned here (long-lived) rather than in the dialog itself: a `useMutation`
  // instance stops delivering its per-call onSuccess/onError once its owner
  // unmounts, and confirming a sync closes the dialog as its first step.
  const syncCommands = useSyncCommands(contextName)
  const rollbackCommands = useRollbackCommands(contextName)
  const autoSyncCommands = useAutoSyncCommands(contextName)
  const apps = useApplicationsQuery(contextName)
  const version = useVersionQuery(contextName)
  const applicationSets = useApplicationSetsQuery(contextName, { enabled: screen.name === "applicationsets" })
  const projects = useProjectsQuery(contextName, { enabled: screen.name === "projects" })
  const clusters = useClustersQuery(contextName, { enabled: screen.name === "clusters" })
  const repositories = useRepositoriesQuery(contextName, { enabled: screen.name === "repositories" })
  const layout = computeLayout({
    width,
    height,
    showDashboard: services.config.ui.showDashboard,
    showPreview: services.config.ui.showPreview && showPreview,
  })
  const connection = connectionStatus(apps, services.config.refresh.interval, now)
  const summary = useMemo(() => (apps.data ? summarizeApplications(apps.data) : undefined), [apps.data])
  const scope = useAppStore((s) => activeScopes(s)[0] ?? "list")

  if (layout.tooSmall) {
    return (
      <Line
        segments={[{ text: `Terminal too small (${width}x${height}); need at least 40x10`, fg: "warning" }]}
        width={width}
      />
    )
  }

  return (
    <box flexDirection="column" width={width} height={height}>
      <Header
        width={width}
        compact={layout.compact}
        context={context}
        argoVersion={version.data?.version}
        connection={connection}
        demo={services.demo}
      />
      {layout.dashboardHeight > 0 ? (
        <Dashboard width={width} compact={layout.compact} summary={summary} />
      ) : null}
      <ScreenErrorBoundary resetKey={`${contextName}:${screen.name}`} width={width}>
        {screen.name === "application-detail" ? (
          <ApplicationDetailScreen
            key={`${contextName}/${screen.appKey}`}
            layout={layout}
            width={width}
            contextName={contextName}
            appName={screen.appName}
            appNamespace={screen.appNamespace}
            placeholder={apps.data?.find((a) => a.key === screen.appKey)}
            now={now}
            syncCommands={syncCommands}
            rollbackCommands={rollbackCommands}
            autoSyncCommands={autoSyncCommands}
          />
        ) : screen.name === "applicationsets" ? (
          <ApplicationSetsScreen
            layout={layout}
            width={width}
            items={applicationSets.data}
            error={applicationSets.error}
          />
        ) : screen.name === "projects" ? (
          <ProjectsScreen layout={layout} width={width} items={projects.data} error={projects.error} />
        ) : screen.name === "clusters" ? (
          <ClustersScreen layout={layout} width={width} items={clusters.data} error={clusters.error} />
        ) : screen.name === "repositories" ? (
          <RepositoriesScreen
            layout={layout}
            width={width}
            items={repositories.data}
            error={repositories.error}
          />
        ) : (
          <ApplicationsScreen
            layout={layout}
            width={width}
            apps={apps.data}
            connection={connection}
            now={now}
            syncCommands={syncCommands}
            autoSyncCommands={autoSyncCommands}
          />
        )}
      </ScreenErrorBoundary>
      <Footer width={width} scope={scope} />
      <OperationTrackers contextName={contextName} />
      {typeof overlay === "object" && overlay?.kind === "sync" ? (
        <SyncDialog
          screenWidth={width}
          screenHeight={height}
          contextName={contextName}
          context={context}
          app={apps.data?.find((a) => a.key === overlay.appKey)}
          mode={overlay.mode}
          resources={overlay.resources}
          syncCommands={syncCommands}
        />
      ) : null}
      {typeof overlay === "object" && overlay?.kind === "palette" ? (
        <CommandPalette screenWidth={width} screenHeight={height} apps={apps.data} />
      ) : null}
      {typeof overlay === "object" && overlay?.kind === "bulk" ? (
        <BulkDialog screenWidth={width} screenHeight={height} apps={apps.data} syncCommands={syncCommands} />
      ) : null}
      {typeof overlay === "object" && overlay?.kind === "rollback" ? (
        <RollbackDialog
          screenWidth={width}
          screenHeight={height}
          contextName={contextName}
          context={context}
          app={apps.data?.find((a) => a.key === overlay.appKey)}
          entryId={overlay.entryId}
          now={now}
          rollbackCommands={rollbackCommands}
        />
      ) : null}
      {typeof overlay === "object" && overlay?.kind === "autoSync" ? (
        <AutoSyncDialog
          screenWidth={width}
          screenHeight={height}
          contextName={contextName}
          context={context}
          app={apps.data?.find((a) => a.key === overlay.appKey)}
          autoSyncCommands={autoSyncCommands}
        />
      ) : null}
      {credentialPrompt && credentialPrompt.contextName === contextName ? (
        <CredentialPromptDialog screenWidth={width} screenHeight={height} contextName={contextName} />
      ) : null}
    </box>
  )
}

function Root() {
  const { width, height } = useTerminalDimensions()
  const { colors } = useTheme()
  const services = useServices()
  const actions = useActions()
  const queryClient = useQueryClient()
  const contextName = useAppStore((s) => s.contextName)
  const overlay = useAppStore((s) => s.overlay)

  useKeyScope("global", {
    help: () => actions.setOverlay("help"),
    contexts: () => actions.setOverlay("contexts"),
    themes: () => actions.setOverlay("themes"),
    reload: () => {
      if (!contextName) return
      void queryClient.invalidateQueries({ queryKey: queryKeys.context(contextName) })
      actions.notify("Reloading…")
    },
    palette: () => {
      if (!contextName) return
      actions.setOverlay({ kind: "palette" })
    },
    views: () => {
      if (!contextName) return
      actions.setOverlay("views")
    },
  })
  // Fallback so "back" works even if the detail screen failed to render.
  useKeyScope("detail", { back: () => actions.back() })

  useEffect(() => {
    for (const warning of services.startupWarnings) actions.notify(warning, "warning")
  }, [services.startupWarnings, actions])

  return (
    <box width={width} height={height} flexDirection="column" backgroundColor={colors.background}>
      {contextName ? (
        <ContextView key={contextName} contextName={contextName} width={width} height={height} />
      ) : (
        <NoContext width={width} />
      )}
      {overlay === "help" ? <HelpDialog screenWidth={width} screenHeight={height} /> : null}
      {overlay === "contexts" ? <ContextSwitcher screenWidth={width} screenHeight={height} /> : null}
      {overlay === "themes" ? <ThemePicker screenWidth={width} screenHeight={height} /> : null}
      {overlay === "views" ? <ViewSwitcher screenWidth={width} screenHeight={height} /> : null}
    </box>
  )
}

function NoContext({ width }: { width: number }) {
  return (
    <box flexDirection="column" padding={1}>
      <Line
        segments={[{ text: "No Argo CD context configured.", fg: "warning", bold: true }]}
        width={width - 2}
      />
      <Line
        segments={[
          { text: "Create ~/.config/argolume/config.yaml (see docs/CONFIGURATION.md),", fg: "muted" },
        ]}
        width={width - 2}
      />
      <Line
        segments={[{ text: "run with --server https://argocd.example.com, or try --demo.", fg: "muted" }]}
        width={width - 2}
      />
      <Line segments={[{ text: "Press Ctrl+C to exit.", fg: "muted" }]} width={width - 2} />
    </box>
  )
}

export function App({ services, queryClient }: { services: AppServices; queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ServicesProvider services={services}>
        <KeymapProvider>
          <Root />
        </KeymapProvider>
      </ServicesProvider>
    </QueryClientProvider>
  )
}
