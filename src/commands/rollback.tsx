import { useCallback } from "react"
import { describeError } from "../api/errors.ts"
import { type Application, previousHistoryEntry, type RevisionHistoryEntry } from "../domain/application.ts"
import { useRollbackMutation } from "../hooks/queries.ts"
import { useActions, useActiveContext } from "../hooks/services.tsx"
import { canMutate } from "./guard.ts"

/**
 * Rollback (FAB-34). Like `SyncCommands`, instantiate once in a component
 * that outlives the mutation (`ContextView`) and pass the result down —
 * `confirmRollback` closes the dialog as its first step, so a hook owned by
 * the dialog itself would lose its `onSuccess`/`onError` callbacks.
 */
export interface RollbackCommands {
  /**
   * Opens the confirmation dialog, or explains why it can't: a read-only
   * context, no earlier revision to roll back to (a single history entry,
   * or none at all — rolling back to the revision already deployed is not
   * a rollback), or auto-sync being enabled on `app` — Argo CD does not
   * reject a rollback in that case, it just re-syncs forward again right
   * after, so this is refused before ever sending the request rather than
   * let that happen silently. `entryId` on the resulting overlay is always
   * an earlier revision, never the currently deployed one.
   */
  requestRollback(app: Application): void
  confirmRollback(
    app: Application,
    entry: RevisionHistoryEntry,
    options: { prune: boolean; dryRun: boolean },
  ): void
}

export function useRollbackCommands(contextName: string): RollbackCommands {
  const context = useActiveContext()
  const actions = useActions()
  const rollbackMutation = useRollbackMutation(contextName)

  const requestRollback = useCallback<RollbackCommands["requestRollback"]>(
    (app) => {
      if (!canMutate(context)) {
        actions.notify(`"Rollback" is blocked: context "${contextName}" is read-only`, "warning")
        return
      }
      const target = previousHistoryEntry(app)
      if (!target) {
        actions.notify(`There is no earlier revision to roll back "${app.name}" to`, "info")
        return
      }
      if (app.autoSync.enabled) {
        actions.notify(
          `Rollback is blocked while auto-sync is enabled on "${app.name}": the controller would immediately sync forward again. Disable auto-sync first.`,
          "warning",
        )
        return
      }
      actions.setOverlay({ kind: "rollback", appKey: app.key, entryId: target.id })
    },
    [context, actions, contextName],
  )

  const confirmRollback = useCallback<RollbackCommands["confirmRollback"]>(
    (app, entry, options) => {
      actions.setOverlay(null)
      const ref = { name: app.name, namespace: app.namespace }
      rollbackMutation.mutate(
        { ref, request: { id: entry.id, prune: options.prune, dryRun: options.dryRun } },
        {
          onSuccess: () => actions.trackOperation({ appKey: app.key, ref, startedAt: Date.now() }),
          onError: (error) => actions.notify(describeError(error).message, "error"),
        },
      )
    },
    [actions, rollbackMutation],
  )

  return { requestRollback, confirmRollback }
}
