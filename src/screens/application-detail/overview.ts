import { healthSegment, operationSegment, syncSegment } from "../../components/status/status.ts"
import type { Segments } from "../../components/text/line.tsx"
import { type Application, destinationCluster, sourceTypeLabel } from "../../domain/application.ts"
import type { IconSet } from "../../themes/icons.ts"
import { formatAge, formatTimestamp } from "../../utils/time.ts"

const LABEL_WIDTH = 15

function field(label: string, ...value: Segments): Segments {
  return [{ text: `  ${label.padEnd(LABEL_WIDTH)}`, fg: "muted" }, ...value]
}

function section(title: string): Segments {
  return [{ text: title, fg: "primary", bold: true }]
}

const blank: Segments = [{ text: "" }]

export interface OverviewOptions {
  /** Compact preview omits long sections (history, images, …). */
  compact?: boolean
  now?: number
}

/** Overview lines for an application; shared by the detail screen and the preview pane. */
export function overviewLines(app: Application, icons: IconSet, options: OverviewOptions = {}): Segments[] {
  const now = options.now ?? Date.now()
  const lines: Segments[] = []
  const push = (...l: Segments[]) => lines.push(...l)

  push(section("Application"))
  push(field("Name", { text: app.name, bold: true }))
  push(field("Project", { text: app.project, fg: "secondary" }))
  if (!options.compact) push(field("App Namespace", { text: app.namespace || "-" }))
  push(field("Created", { text: `${formatTimestamp(app.createdAt)} (${formatAge(app.createdAt, now)} ago)` }))

  push(blank, section("Status"))
  push(field("Health", healthSegment(app, icons)))
  if (app.health.message) push(field("", { text: app.health.message, fg: "muted" }))
  push(field("Sync", syncSegment(app, icons)))
  const revisions =
    app.sync.revisions.length > 0 ? app.sync.revisions : app.sync.revision ? [app.sync.revision] : []
  revisions.forEach((rev, i) => {
    push(field(i === 0 ? "Revision" : "", { text: rev, fg: "muted" }))
  })
  if (app.reconciledAt)
    push(field("Reconciled", { text: `${formatAge(app.reconciledAt, now)} ago`, fg: "muted" }))

  push(blank, section("Destination"))
  push(field("Cluster", { text: destinationCluster(app) }))
  if (app.destination.server && app.destination.name)
    push(field("Server", { text: app.destination.server, fg: "muted" }))
  push(field("Namespace", { text: app.destination.namespace ?? "-" }))

  push(blank, section(app.multiSource ? `Sources (${app.sources.length}, multi-source)` : "Source"))
  if (app.sources.length === 0) push(field("", { text: "No source defined", fg: "muted" }))
  app.sources.forEach((src, i) => {
    if (app.multiSource)
      push(
        field(
          `#${i + 1}`,
          { text: src.type, fg: "info" },
          ...(src.ref ? [{ text: `  ref: ${src.ref}`, fg: "muted" as const }] : []),
        ),
      )
    else push(field("Type", { text: sourceTypeLabel(app), fg: "info" }))
    push(field("Repository", { text: src.repoURL || "-" }))
    if (src.chart) push(field("Chart", { text: src.chart }))
    if (src.path) push(field("Path", { text: src.path }))
    push(field("Target", { text: src.targetRevision }))
  })

  push(blank, section("Sync Policy"))
  push(
    field(
      "Auto Sync",
      app.autoSync.enabled ? { text: "Enabled", fg: "success" } : { text: "Disabled (manual)", fg: "muted" },
      ...(app.autoSync.enabled
        ? [
            {
              text: `  prune: ${app.autoSync.prune ? "on" : "off"}  self-heal: ${app.autoSync.selfHeal ? "on" : "off"}`,
              fg: "muted" as const,
            },
          ]
        : []),
    ),
  )
  if (app.syncOptions.length > 0)
    push(field("Sync Options", { text: app.syncOptions.join(", "), fg: "muted" }))

  push(blank, section("Last Operation"))
  if (!app.operation) {
    push(field("", { text: "No operation recorded", fg: "muted" }))
  } else {
    push(field("Phase", operationSegment(app, icons)))
    if (app.operation.message) push(field("Message", { text: app.operation.message }))
    const by = app.operation.automated ? "automated" : app.operation.initiatedBy
    if (by) push(field("Initiated by", { text: by, fg: "muted" }))
    push(field("Started", { text: formatTimestamp(app.operation.startedAt), fg: "muted" }))
    if (app.operation.finishedAt)
      push(field("Finished", { text: formatTimestamp(app.operation.finishedAt), fg: "muted" }))
  }

  push(blank, section(`Conditions (${app.conditions.length})`))
  if (app.conditions.length === 0) push(field("", { text: "None", fg: "muted" }))
  for (const c of app.conditions) {
    const isError = /error/i.test(c.type)
    push(field(c.type, { text: c.message ?? "", fg: isError ? "error" : "warning" }))
  }

  if (!options.compact) {
    if (app.images.length > 0) {
      push(blank, section("Images"))
      for (const img of app.images) push(field("", { text: `${icons.bullet} ${img}` }))
    }
    if (app.externalURLs.length > 0) {
      push(blank, section("External URLs"))
      for (const url of app.externalURLs) push(field("", { text: `${icons.bullet} ${url}`, fg: "info" }))
    }
    if (Object.keys(app.labels).length > 0) {
      push(blank, section("Labels"))
      for (const [k, v] of Object.entries(app.labels)) push(field("", { text: `${k}=${v}`, fg: "muted" }))
    }
  }
  return lines
}
