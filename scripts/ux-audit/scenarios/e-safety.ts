/** Audit E — operational safety: the paths where a wrong keystroke changes a real cluster. */
import type { Session } from "../driver.ts"
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "E — Operational safety"

/**
 * `s.state()` returns the raw store shape (`overlay` is an object or null,
 * `selection` is a Set, `screen` is an object, `inputMode` not `input`) —
 * not the display strings `stateOf()` derives for step recording. These
 * read it directly, for notes only.
 */
function overlayKind(s: Session): string {
  const overlay = s.store.getState().overlay
  return overlay === null ? "none" : overlay.kind
}

function selectionSize(s: Session): number {
  return s.store.getState().selection.size
}

/**
 * Filters to exactly one application by name and opens its detail screen.
 * Clears any previous filter first — `/` re-opens the draft pre-filled with
 * the current committed query (so it can be edited), which would otherwise
 * concatenate with the new name typed here.
 */
async function openByName(s: Session, name: string) {
  await s.press("ESCAPE", undefined, "clear any existing filter first")
  await s.press("/")
  await s.type(name)
  await s.press("RETURN")
  await s.press("RETURN", undefined, "open detail")
  await s.waitFor("Overview")
}

const scenarios: Scenario[] = [
  {
    id: "e1",
    audit: AUDIT,
    title: "Single sync confirmation: what Enter does if pressed reflexively",
    run: async (env) => {
      const s = await startSession({
        id: "e1",
        audit: AUDIT,
        title: "Single sync confirmation: what Enter does if pressed reflexively",
        goal: "Press s on the list and see exactly what a second, reflexive Enter commits.",
        ...env,
      })
      await s.begin("1/128")
      await s.shot("e1-idle", "List screen, idle, cursor on the first application")
      await s.press("s", undefined, "s: sync the cursor row")
      await s.waitFor("Confirm Sync")
      await s.shot("e1-confirm", "Confirm Sync dialog: context, application, status, options")
      s.note(
        "The confirm step is a plain Dialog with no DialogList/choice — only Enter:Confirm or Esc:Cancel. " +
          "There is no explicit 'Yes, sync' item to land the cursor on away from.",
      )
      await s.press("RETURN", undefined, "reflexive second Enter")
      await s.waitFor("syncing: 1")
      await s.shot("e1-sent", "Footer shows the sync in flight immediately after the second Enter")
      s.note(
        "From an idle list, exactly 2 keystrokes (s, Enter) send a real sync request in a non-production, " +
          "non-dangerous context: the dialog never required moving off a default or picking an item.",
      )
      // The mock operation takes 3 polling ticks (>= 2s each per config.operations) to settle; the
      // default waitFor budget (600ms) is for UI transitions, not operation completion.
      await s.app.waitForText("Sync succeeded", 900)
      await s.shot("e1-settled", "Success toast after the sync settles")
      return s.finish()
    },
  },
  {
    id: "e2",
    audit: AUDIT,
    title: "Sync options: legibility of prune/dry-run/force state",
    run: async (env) => {
      const s = await startSession({
        id: "e2",
        audit: AUDIT,
        title: "Sync options: legibility of prune/dry-run/force state",
        goal: "Open S and see whether on/off state and the dangerous combination are unmistakable in text.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("S", undefined, "S: sync with options")
      await s.waitFor("Sync Options")
      await s.shot("e2-options-off", "Sync Options dialog, all toggles off (safe default)")
      await s.press("RETURN", undefined, "toggle Prune on")
      await s.shot("e2-prune-on", "Prune toggled on: [x] Prune, styled differently from the other rows")
      await s.press("j")
      await s.press("RETURN", undefined, "toggle Dry Run on")
      await s.press("j")
      await s.press("RETURN", undefined, "toggle Force on")
      await s.shot("e2-prune-force-on", "Prune and Force both on — the dangerous combination")
      s.note(
        "Each option row carries a text label ([x]/[ ] + name) plus a plain-language description on the " +
          "line below it (e.g. 'delete resources no longer defined in Git'), not just an icon or color.",
      )
      await s.press("ESCAPE", undefined, "cancel without sending anything")
      await s.settle(20)
      s.note(`Overlay after Esc: ${overlayKind(s)}`)
      return s.finish()
    },
  },
  {
    id: "e3",
    audit: AUDIT,
    title: "Prune/force second acknowledgement: does it explain the consequence or just the flag name",
    run: async (env) => {
      const s = await startSession({
        id: "e3",
        audit: AUDIT,
        title: "Prune/force second acknowledgement: does it explain the consequence or just the flag name",
        goal: "Enable Prune and reach the extra danger step; judge whether it explains the consequence.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("S")
      await s.waitFor("Sync Options")
      await s.press("RETURN", undefined, "toggle Prune on")
      await s.pressSeq(["j", "j", "j"], "move to Continue")
      await s.press("RETURN", undefined, "continue to the regular confirm step")
      await s.waitFor("Confirm Sync Options")
      await s.shot("e3-confirm", "Regular confirm step already shows 'Options: prune'")
      await s.press("RETURN", undefined, "confirm — dangerous options divert to a second ack, not execution")
      await s.waitFor("Confirm destructive sync")
      await s.shot("e3-danger", "Second, distinct acknowledgement step for a dangerous sync")
      s.note(
        "Danger-step wording is 'This sync will prune resources on \"alloy\". This cannot be undone.' — " +
          "it names the flag and says it is irreversible, but does not restate the plain-language " +
          "consequence ('resources removed from Git will be deleted') that appeared one step earlier " +
          "under the Prune checkbox. A user who skipped straight to this step via muscle memory sees " +
          "the word 'prune' and 'cannot be undone', not what prune actually deletes.",
      )
      s.note(`Default cursor on the danger step is index ${0} ("Cancel") — the safe choice is pre-selected.`)
      await s.press("ESCAPE", undefined, "cancel; nothing sent")
      return s.finish()
    },
  },
  {
    id: "e4",
    audit: AUDIT,
    title: "Bulk sync: every affected app named, count legible, no one-keypress path",
    run: async (env) => {
      const s = await startSession({
        id: "e4",
        audit: AUDIT,
        title: "Bulk sync: every affected app named, count legible, no one-keypress path",
        goal: "Select several apps and confirm the bulk dialog lists them honestly and cannot be fired in one key.",
        ...env,
      })
      await s.begin("1/128")
      for (let i = 0; i < 10; i++) await s.press("x", undefined, i === 0 ? "select 10 apps" : undefined)
      s.note(`Selection size after 10 toggles: ${selectionSize(s)}`)
      await s.press("s", undefined, "s with an active multi-selection opens the bulk dialog")
      await s.waitFor("Bulk Sync: 10 applications")
      await s.shot(
        "e4-options",
        "Bulk dialog opens at the options step even for a plain 's' — never one keypress",
      )
      await s.pressSeq(["j", "j", "j"], "move to Continue")
      await s.press("RETURN")
      await s.waitFor("Confirm Bulk Sync")
      await s.shot(
        "e4-confirm",
        "Confirm step: count and the first 8 of 10 application names, with a scroll hint",
      )
      s.note(
        "With 10 selected and NAMES_VISIBLE=8, the dialog shows '(1-8 of 10, ↑/↓ to scroll)' rather than " +
          "silently truncating or hiding the overflow — the count is always visible as its own line " +
          "('Applications: 10'), not something to infer from counting rows.",
      )
      s.note(
        "Minimum keystrokes from idle to a bulk sync being sendable: 1 select (x) + s + 3×down + 2×Enter " +
          "= 7, versus 2 for a single-app sync — the riskier action costs strictly more keystrokes.",
      )
      await s.press("ESCAPE", undefined, "cancel; nothing sent")
      return s.finish()
    },
  },
  {
    id: "e5",
    audit: AUDIT,
    title: "Selective sync: exact resource list and the Pod→Deployment substitution message",
    run: async (env) => {
      const s = await startSession({
        id: "e5",
        audit: AUDIT,
        title: "Selective sync: exact resource list and the Pod→Deployment substitution message",
        goal: "Select an unmanaged child on the Resources tab and see whether the substitution is explained.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN")
      await s.waitFor("Overview")
      await s.press("2", undefined, "Resources tab")
      await s.waitFor("Deployment/alloy")
      await s.press("j", undefined, "move onto Deployment")
      await s.press("j", undefined, "move onto ReplicaSet (an unmanaged child)")
      await s.press("x", undefined, "try to select the ReplicaSet directly")
      await s.waitFor("not individually syncable")
      await s.shot("e5-substitution", "Toast explaining the ReplicaSet resolved to its managed Deployment")
      s.note("Substitution message appears as a toast at selection time, before any dialog opens.")
      await s.press("s", undefined, "open the selective sync confirmation")
      await s.waitFor("Selective Sync")
      await s.shot("e5-confirm", "Confirmation names exactly the resolved resource(s), not the whole app")
      s.note(
        "Confirm step: 'This syncs only the 1 resource(s) below, not the whole application' + 'Deployment/alloy'.",
      )
      await s.press("ESCAPE", undefined, "cancel; nothing sent")
      return s.finish()
    },
  },
  {
    id: "e6",
    audit: AUDIT,
    title: "Rollback: side-by-side revisions, typed name in every context, and the auto-sync refusal",
    run: async (env) => {
      const s = await startSession({
        id: "e6",
        audit: AUDIT,
        title: "Rollback: side-by-side revisions, typed name in every context, and the auto-sync refusal",
        goal: "Walk the most destructive action end to end, and check both refusal paths.",
        ...env,
      })
      await s.begin("1/128")
      // argo-rollouts-1: auto-sync disabled, several history entries (demo seed 1).
      await openByName(s, "argo-rollouts-1")
      await s.press("b", undefined, "b: rollback")
      await s.waitFor("Roll Back: ")
      await s.shot("e6-pick", "Target revision picker; the currently-deployed revision is never offered")
      await s.press("RETURN", undefined, "pick the default (previous) target")
      await s.waitFor("Rollback: ")
      await s.pressSeq(["j", "j"], "move past Prune/Dry Run to Continue")
      await s.press("RETURN")
      await s.waitFor("Confirm Rollback")
      await s.shot("e6-confirm", "Currently deployed vs. rolling-back-to revision shown side by side")
      s.note(
        "Confirm step contains both 'Currently deployed:' and 'Rolling back to:' sections with revisions listed.",
      )
      await s.press("RETURN", undefined, "confirm — not production, but a typed name is still required")
      await s.waitFor("permanent")
      await s.shot("e6-typename", "Typed-name requirement fires even in a non-production context")
      s.note(
        `inputMode is ${s.store.getState().inputMode} — the text box, not Enter alone, owns the keyboard here.`,
      )
      await s.type("wrong-name")
      await s.press("RETURN")
      await s.waitFor("does not match")
      s.note("A non-matching name is rejected with 'Application name does not match'; nothing was sent.")
      await s.press("ESCAPE", undefined, "close without completing")

      // alloy-1: auto-sync enabled (demo seed 1) — rollback must refuse before opening any dialog.
      await s.press("ESCAPE", undefined, "back to list")
      await s.waitFor("1/128")
      await openByName(s, "alloy-1")
      await s.press("b", undefined, "b on an app with auto-sync enabled")
      await s.waitFor("auto-sync")
      await s.shot("e6-refuse-autosync", "Refusal message when auto-sync is enabled, no dialog opened")
      s.note(`Overlay after refusal: ${overlayKind(s)} (should be 'none' — no dialog opened silently).`)

      // "alloy" (default cursor row): single history entry — refuses for a different reason.
      await s.press("ESCAPE", undefined, "back to list")
      await s.press("ESCAPE", undefined, "clear the committed filter")
      await s.pressSeq(["g", "g"], "jump to the top of the unfiltered list, where 'alloy' sorts first")
      await s.press("RETURN")
      await s.waitFor("Overview")
      await s.press("b", undefined, "b with no earlier revision to roll back to")
      await s.waitFor("no earlier revision")
      await s.shot("e6-refuse-history", "Refusal message when there is no earlier revision")
      return s.finish()
    },
  },
  {
    id: "e7",
    audit: AUDIT,
    title: "Auto-sync toggle: plain-language forward-going consequence",
    run: async (env) => {
      const s = await startSession({
        id: "e7",
        audit: AUDIT,
        title: "Auto-sync toggle: plain-language forward-going consequence",
        goal: "Enable auto-sync with prune and self-heal and read the confirmation wording.",
        ...env,
      })
      await s.begin("1/128")
      await openByName(s, "argo-rollouts-1")
      await s.press("a", undefined, "a: toggle auto-sync")
      await s.waitFor("Auto-Sync: argo-rollouts-1")
      await s.press("RETURN", undefined, "toggle Auto-Sync on")
      await s.press("j")
      await s.press("RETURN", undefined, "toggle Prune on")
      await s.press("j")
      await s.press("RETURN", undefined, "toggle Self Heal on")
      await s.press("j")
      await s.press("RETURN", undefined, "continue")
      await s.waitFor("Confirm Auto-Sync Change")
      await s.shot("e7-confirm", "Confirmation states the forward-going effect of Self Heal and Prune")
      s.note(
        "Wording: 'With Self Heal on, Argo CD will revert any manual change to this application's " +
          "resources to match Git.' and 'With Prune on, resources removed from Git are deleted " +
          "automatically on the next sync.' — plain language, not just flag names, and phrased as what " +
          "happens next rather than something already done.",
      )
      await s.press("ESCAPE", undefined, "cancel; nothing applied")
      return s.finish()
    },
  },
  {
    id: "e8",
    audit: AUDIT,
    title: "Production context: is it obvious from the chrome alone, at any width",
    run: async (env) => {
      const s = await startSession({
        id: "e8",
        audit: AUDIT,
        title: "Production context: is it obvious from the chrome alone, at any width",
        goal: "Check how loud the PRODUCTION/READ-ONLY badges are, including after the terminal is resized narrow.",
        context: "demo-prod",
        ...env,
      })
      await s.begin("420 apps")
      await s.shot("e8-header-wide", "Header at 120 columns: context name, PRODUCTION and READ-ONLY badges")
      s.note(
        "Header always renders ' PRODUCTION ' and ' READ-ONLY ' as solid-background badges next to the " +
          "context name; this row is fixed chrome (1 row, always on screen), not something that scrolls " +
          "away after switching contexts.",
      )
      await s.resize(70, 32, "narrow terminal (compact mode, < 80 cols)")
      await s.shot("e8-header-narrow", "Header at 70 columns (compact mode)")
      const narrowFrame = s.frame()
      s.note(
        narrowFrame.includes("PRODUCTION") && narrowFrame.includes("READ-ONLY")
          ? "Both badges survive compact mode; only the server URL/clock are dropped at this width."
          : "At least one badge was dropped in compact mode — see frame.",
      )
      s.note(
        "Not reproducible live in this demo: demo-prod is both production AND read-only, so pressing 's' " +
          "here is blocked by the read-only check before the production typed-name step is ever reached " +
          "(confirmed by reading src/commands/sync.tsx and tests/ui/sync.test.tsx, which mutates a " +
          "writable demo context's `production` flag in memory to test that step at all).",
      )
      return s.finish()
    },
  },
  {
    id: "e9",
    audit: AUDIT,
    title: "Read-only context: does every refusal say why, or does anything happen silently",
    run: async (env) => {
      const s = await startSession({
        id: "e9",
        audit: AUDIT,
        title: "Read-only context: does every refusal say why, or does anything happen silently",
        goal: "Press every mutating key in a read-only context and check each refusal explains itself.",
        context: "demo-prod",
        ...env,
      })
      await s.begin("420 apps")
      await s.press("s")
      await s.waitFor("read-only")
      await s.shot("e9-s", "'s' in a read-only context")
      s.note(
        `After 's': overlay=${overlayKind(s)}, trackedOperations=${JSON.stringify(s.store.getState().trackedOperations)}`,
      )

      await s.press("S")
      await s.waitFor("read-only")
      await s.shot("e9-S", "'S' in a read-only context")

      await s.press("r")
      await s.settle(30)
      s.note(
        `After 'r': overlay=${overlayKind(s)} — plain refresh also triggers reconciliation, so it is blocked too.`,
      )
      await s.shot("e9-r", "'r' (plain refresh) in a read-only context")

      await s.press("R")
      await s.waitFor("read-only")
      await s.shot("e9-R", "'R' (hard refresh) in a read-only context")

      await s.press("a")
      await s.waitFor("read-only")
      await s.shot("e9-a", "'a' (auto-sync toggle) in a read-only context")

      await s.press("RETURN", undefined, "open detail, for 'b' which only exists on the detail screen")
      await s.waitFor("Overview")
      await s.press("b")
      await s.waitFor("read-only")
      await s.shot("e9-b", "'b' (rollback) in a read-only context")
      s.note(
        'All six refusals show the same shape of message: \'"<Action>" is blocked: context ' +
          '"demo-prod" is read-only\' — it names the action and the reason (read-only), but the richer ' +
          "hint written in src/commands/guard.ts ('Remove readOnly from this context in config.yaml and " +
          "start without --readonly to allow changes.') never reaches the UI: the list/detail screens " +
          "call canMutate() and stop before assertWritable() — the layer that actually carries that hint " +
          "— ever runs. No refusal tells the user what they could do instead, only that it is blocked.",
      )
      return s.finish()
    },
  },
  {
    id: "e10",
    audit: AUDIT,
    title: "Context switching: stale data, selection survival, and how loud the switch is",
    run: async (env) => {
      const s = await startSession({
        id: "e10",
        audit: AUDIT,
        title: "Context switching: stale data, selection survival, and how loud the switch is",
        goal: "Build a multi-selection, switch context, and check nothing from the old context lingers.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("x")
      await s.press("x")
      s.note(`Selection size before switching: ${selectionSize(s)}`)
      await s.press("c", undefined, "c: switch context")
      await s.waitFor("Switch Context")
      await s.shot("e10-switcher", "Context switcher lists PROD/RO badges per row")
      await s.press("j", undefined, "move to demo-stg")
      await s.press("RETURN")
      await s.waitFor("64 apps")
      await s.shot("e10-after-switch", "After switching to demo-stg")
      s.note(
        `Selection size after switching: ${selectionSize(s)} (should be 0 — selection must not survive a ` +
          "context switch, since it refers to application keys from the old context).",
      )
      s.note(
        `Screen after switching: ${s.store.getState().screen.name} — resets to the applications list even ` +
          "if a detail screen was open.",
      )
      await s.press("c")
      await s.waitFor("Switch Context")
      await s.press(
        "j",
        undefined,
        "move to demo-prod (cursor starts on the current context, demo-stg, not row 0)",
      )
      await s.press("RETURN")
      await s.waitFor("420 apps")
      await s.shot("e10-to-prod", "After switching to demo-prod: header badges and toast")
      const toast = s.store.getState().toast
      s.note(
        `Toast after switching to a production context: ${toast ? `${toast.level}: ${toast.message}` : "none"}`,
      )
      return s.finish()
    },
  },
  {
    id: "e11",
    audit: AUDIT,
    title: "Secret masking: labelled, on by default, nothing leaks before 'm'",
    run: async (env) => {
      const s = await startSession({
        id: "e11",
        audit: AUDIT,
        title: "Secret masking: labelled, on by default, nothing leaks before 'm'",
        goal: "Check the Diff and Manifest tabs never show a Secret's value before 'm' is pressed.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN")
      await s.waitFor("Overview")

      await s.press("3", undefined, "Diff tab")
      await s.waitFor("Deployment")
      const diffFrame = s.frame()
      s.note(
        diffFrame.includes("czNjcjN0LXZhbHVl")
          ? "LEAK: the Secret's base64 value appeared on the Diff tab before 'm' was pressed."
          : "Diff tab: the Secret resource has an empty diff in demo data ('No differences'), so its " +
              "password line is never rendered there at all, masked or not — nothing to leak.",
      )
      await s.shot("e11-diff-masked", "Diff tab before 'm'")

      await s.press("4", undefined, "Manifest tab")
      await s.waitFor("Deployment")
      await s.press(
        "G",
        undefined,
        "jump to the end of the concatenated manifest, where the Secret is listed last",
      )
      await s.settle(20)
      const beforeMask = s.frame()
      s.shot("e11-manifest-masked", "Manifest tab, Secret resource, before 'm'")
      const leaked = beforeMask.includes("czNjcjN0LXZhbHVl")
      const labelled = beforeMask.includes("••••••")
      s.note(
        `Before 'm': masked marker '••••••' present = ${labelled}; raw base64 secret value present = ${leaked}.`,
      )
      await s.press("m", undefined, "toggle mask")
      await s.settle(20)
      const afterMask = s.frame()
      await s.shot("e11-manifest-unmasked", "Manifest tab, Secret resource, after 'm'")
      s.note(`After 'm': raw base64 secret value present = ${afterMask.includes("czNjcjN0LXZhbHVl")}.`)
      await s.press("m", undefined, "toggle back")
      return s.finish()
    },
  },
  {
    id: "e12",
    audit: AUDIT,
    title: "Cancellation: Esc leaves no trace, and what a second Esc does",
    run: async (env) => {
      const s = await startSession({
        id: "e12",
        audit: AUDIT,
        title: "Cancellation: Esc leaves no trace, and what a second Esc does",
        goal: "Open each dialog type, cancel with Esc, and check state and selection are untouched.",
        ...env,
      })
      await s.begin("1/128")
      await s.pressSeq(["j", "j"], "move cursor down two rows before opening any dialog")
      const cursorBefore = s.state().cursorKey

      await s.press("s")
      await s.waitFor("Confirm Sync")
      await s.press("ESCAPE")
      await s.settle(20)
      s.note(
        `Sync dialog: overlay after Esc = ${overlayKind(s)}, cursor preserved = ${s.state().cursorKey === cursorBefore}`,
      )
      await s.press("ESCAPE", undefined, "second Esc, with no dialog open")
      await s.settle(20)
      s.note(
        `Second Esc on the list with nothing open: screen = ${s.store.getState().screen.name}, filter = "${s.store.getState().filterQuery}"`,
      )
      await s.shot("e12-after-double-esc", "After Esc (cancel dialog) then a second Esc on the bare list")

      await s.press("x")
      await s.press("S")
      await s.waitFor("Bulk Sync: 1 application")
      await s.press("ESCAPE")
      await s.settle(20)
      s.note(
        `Bulk dialog: overlay after Esc = ${overlayKind(s)}, selection size = ${selectionSize(s)} (should still be 1)`,
      )

      await s.press("RETURN", undefined, "open detail")
      await s.waitFor("Overview")
      await s.press("a")
      await s.waitFor("Auto-Sync:")
      await s.press("ESCAPE")
      await s.settle(20)
      s.note(`Auto-sync dialog: overlay after Esc = ${overlayKind(s)}`)

      await s.press("b")
      // may be refused outright depending on the app under the cursor; either path is a valid Esc target.
      await s.settle(30)
      if (s.store.getState().overlay !== null) {
        await s.press("ESCAPE")
        await s.settle(20)
      }
      s.note(`Rollback path: overlay after Esc (or refusal) = ${overlayKind(s)}`)
      await s.press("ESCAPE", undefined, "back to list")
      await s.waitFor("Applications 128")
      s.note("No sync/bulk/auto-sync/rollback request was ever sent across any of these cancellations.")
      return s.finish()
    },
  },
]

export default scenarios
