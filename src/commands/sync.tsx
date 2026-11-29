import { useCallback, useEffect } from "react"
import { describeError } from "../api/errors.ts"
import type { Application, OperationPhase } from "../domain/application.ts"
import type { RefreshMode, ResourceRef, SyncRequest } from "../domain/resource.ts"
import { useOperationQuery, useRefreshMutation, useSyncMutation } from "../hooks/queries.ts"
import { useActions, useActiveContext, useAppStore, useServices } from "../hooks/services.tsx"
import { redact } from "../utils/redact.ts"
import { mapWithConcurrency } from "./concurrency.ts"
import { canMutate } from "./guard.ts"

/** One application's outcome from a bulk sync submission. */
export interface BulkSyncResult {
  app: Application
  ok: boolean
  error?: string
}

function isTerminalPhase(phase: OperationPhase | undefined): boolean {
  return phase === "Succeeded" || phase === "Failed" || phase === "Error"
}

/**
 * Sync/refresh commands shared by the applications list and (later) the
 * detail screen. Confirmation is always required: `requestSync`/
 * `requestRefresh("hard")` only open the confirmation dialog (see
 * `screens/applications/sync-dialog.tsx`); the dialog calls `confirmSync`/
 * `confirmHardRefresh` once the user accepts. Plain refresh has no dialog
 * and runs immediately, per AGENTS.md rule 4.
 *
 * Call this once from a component that outlives the mutation (e.g. the
 * per-context view) and pass the result down. Calling it from the
 * confirmation dialog itself would drop the completion callback: `confirmSync`
 * closes the dialog as its first step, and an unmounted `useMutation`'s
 * per-call `onSuccess`/`onError` never fire once its observer unsubscribes.
 */
export interface SyncCommands {
  /** `resources` requests a selective sync (opens the dialog in its own mode, listing exactly those resources). */
  requestSync(app: Application, options?: { withOptions?: boolean; resources?: ResourceRef[] }): void
  requestRefresh(app: Application, mode: RefreshMode): void
  confirmSync(app: Application, request: SyncRequest): void
  confirmHardRefresh(app: Application): void
  isTracking(appKey: string): boolean
  /** Opens the bulk dialog, or explains why it can't (read-only context) and leaves it closed. */
  requestBulkSync(): void
  /**
   * Submits a sync for every app, at most `config.operations.maxConcurrency`
   * in flight. Never touches the overlay — the bulk dialog owns its own
   * lifecycle and renders progress/summary itself. One application's
   * failure never stops the others; the result array is in input order.
   */
  runBulkSync(
    apps: readonly Application[],
    request: SyncRequest,
    onProgress?: (done: number, total: number) => void,
  ): Promise<BulkSyncResult[]>
}

export function useSyncCommands(contextName: string): SyncCommands {
  const context = useActiveContext()
  const actions = useActions()
  const { config } = useServices()
  const trackedOperations = useAppStore((s) => s.trackedOperations)
  const syncMutation = useSyncMutation(contextName)
  const refreshMutation = useRefreshMutation(contextName)

  const blockedMessage = useCallback(
    (action: string) => `"${action}" is blocked: context "${contextName}" is read-only`,
    [contextName],
  )

  const requestSync = useCallback<SyncCommands["requestSync"]>(
    (app, options) => {
      if (!canMutate(context)) {
        actions.notify(blockedMessage("Sync"), "warning")
        return
      }
      actions.setOverlay({
        kind: "sync",
        appKey: app.key,
        mode: options?.resources ? "selectiveSync" : options?.withOptions ? "syncOptions" : "sync",
        resources: options?.resources,
      })
    },
    [context, actions, blockedMessage],
  )

  const requestRefresh = useCallback<SyncCommands["requestRefresh"]>(
    (app, mode) => {
      if (!canMutate(context)) {
        actions.notify(blockedMessage(mode === "hard" ? "Hard refresh" : "Refresh"), "warning")
        return
      }
      if (mode === "hard") {
        actions.setOverlay({ kind: "sync", appKey: app.key, mode: "hardRefresh" })
        return
      }
      refreshMutation.mutate(
        { ref: { name: app.name, namespace: app.namespace }, mode: "normal" },
        { onError: (error) => actions.notify(describeError(error).message, "error") },
      )
    },
    [context, actions, blockedMessage, refreshMutation],
  )

  const confirmSync = useCallback<SyncCommands["confirmSync"]>(
    (app, request) => {
      actions.setOverlay(null)
      const ref = { name: app.name, namespace: app.namespace }
      syncMutation.mutate(
        { ref, request },
        {
          onSuccess: () => actions.trackOperation({ appKey: app.key, ref, startedAt: Date.now() }),
          onError: (error) => actions.notify(describeError(error).message, "error"),
        },
      )
    },
    [actions, syncMutation],
  )

  const confirmHardRefresh = useCallback<SyncCommands["confirmHardRefresh"]>(
    (app) => {
      actions.setOverlay(null)
      refreshMutation.mutate(
        { ref: { name: app.name, namespace: app.namespace }, mode: "hard" },
        {
          onSuccess: () => actions.notify(`Hard refresh triggered for ${app.name}`, "success"),
          onError: (error) => actions.notify(describeError(error).message, "error"),
        },
      )
    },
    [actions, refreshMutation],
  )

  const isTracking = useCallback((appKey: string) => appKey in trackedOperations, [trackedOperations])

  const requestBulkSync = useCallback<SyncCommands["requestBulkSync"]>(() => {
    if (!canMutate(context)) {
      actions.notify(blockedMessage("Bulk sync"), "warning")
      return
    }
    actions.setOverlay({ kind: "bulk" })
  }, [context, actions, blockedMessage])

  const runBulkSync = useCallback<SyncCommands["runBulkSync"]>(
    async (apps, request, onProgress) => {
      const results = await mapWithConcurrency(
        apps,
        config.operations.maxConcurrency,
        async (app) => {
          const ref = { name: app.name, namespace: app.namespace }
          await syncMutation.mutateAsync({ ref, request })
          actions.trackOperation({ appKey: app.key, ref, startedAt: Date.now() })
        },
        onProgress,
      )
      return results.map((r) => ({
        app: r.item,
        ok: r.status === "fulfilled",
        error: r.status === "rejected" ? describeError(r.error).message : undefined,
      }))
    },
    [config.operations.maxConcurrency, syncMutation, actions],
  )

  return {
    requestSync,
    requestRefresh,
    confirmSync,
    confirmHardRefresh,
    isTracking,
    requestBulkSync,
    runBulkSync,
  }
}

/** Polls one tracked application until its operation settles, then reports the outcome as a toast. */
function OperationTracker({
  contextName,
  op,
}: {
  contextName: string
  op: { appKey: string; ref: { name: string; namespace?: string } }
}) {
  const { untrackOperation, notify } = useActions()
  const query = useOperationQuery(contextName, op.ref, { enabled: true })
  const phase = query.data?.operation?.phase
  const message = query.data?.operation?.message
  const { appKey, ref } = op

  useEffect(() => {
    if (!isTerminalPhase(phase)) return
    untrackOperation(appKey)
    if (phase === "Succeeded") {
      notify(`Sync succeeded: ${ref.name}`, "success")
    } else {
      notify(`Sync failed: ${ref.name}${message ? ` — ${redact(message)}` : ""}`, "error")
    }
  }, [phase, message, appKey, ref.name, untrackOperation, notify])

  return null
}

/** Mounts one poller per in-flight sync operation; keep this mounted regardless of screen. */
export function OperationTrackers({ contextName }: { contextName: string }) {
  const trackedOperations = useAppStore((s) => s.trackedOperations)
  return Object.values(trackedOperations).map((op) => (
    <OperationTracker key={op.appKey} contextName={contextName} op={op} />
  ))
}
