import { ArgoApiError } from "../api/errors.ts"
import type { ContextInfo } from "../runtime/contexts.ts"

/**
 * Application-layer guard for every state-changing command (Sync, Refresh,
 * Rollback, ... in later phases). This is the second line of defence after
 * the UI; the HTTP client enforces read-only mode a third time.
 */
export function assertWritable(
  context: ContextInfo | undefined,
  action: string,
): asserts context is ContextInfo {
  if (!context) throw new ArgoApiError("read-only", `No active context; "${action}" is not possible`)
  if (context.readOnly) {
    throw new ArgoApiError("read-only", `"${action}" is blocked: context "${context.name}" is read-only`, {
      hint: "Remove readOnly from this context in config.yaml and start without --readonly to allow changes.",
    })
  }
}

export function canMutate(context: ContextInfo | undefined): boolean {
  return Boolean(context && !context.readOnly)
}
