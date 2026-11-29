import { useCallback } from "react"
import { describeError } from "../api/errors.ts"
import type { Application } from "../domain/application.ts"
import type { AutoSyncUpdate } from "../domain/resource.ts"
import { useAutoSyncMutation } from "../hooks/queries.ts"
import { useActions, useActiveContext } from "../hooks/services.tsx"
import { canMutate } from "./guard.ts"

/**
 * Auto-sync toggle (FAB-36): a spec change, not a tracked operation, so
 * there is no `trackOperation` here — the applications list and the
 * overview tab already read `app.autoSync` live from the query cache, which
 * `useAutoSyncMutation` invalidates on settle.
 */
export interface AutoSyncCommands {
  /** Opens the confirmation dialog, or explains why it can't (read-only context). */
  requestToggleAutoSync(app: Application): void
  confirmAutoSync(app: Application, update: AutoSyncUpdate): void
}

export function useAutoSyncCommands(contextName: string): AutoSyncCommands {
  const context = useActiveContext()
  const actions = useActions()
  const autoSyncMutation = useAutoSyncMutation(contextName)

  const requestToggleAutoSync = useCallback<AutoSyncCommands["requestToggleAutoSync"]>(
    (app) => {
      if (!canMutate(context)) {
        actions.notify(`"Auto-sync" is blocked: context "${contextName}" is read-only`, "warning")
        return
      }
      actions.setOverlay({ kind: "autoSync", appKey: app.key })
    },
    [context, actions, contextName],
  )

  const confirmAutoSync = useCallback<AutoSyncCommands["confirmAutoSync"]>(
    (app, update) => {
      actions.setOverlay(null)
      const ref = { name: app.name, namespace: app.namespace }
      autoSyncMutation.mutate(
        { ref, update },
        {
          onSuccess: () =>
            actions.notify(`Auto-sync ${update.enabled ? "enabled" : "disabled"} for ${app.name}`, "success"),
          onError: (error) => actions.notify(describeError(error).message, "error"),
        },
      )
    },
    [actions, autoSyncMutation],
  )

  return { requestToggleAutoSync, confirmAutoSync }
}
