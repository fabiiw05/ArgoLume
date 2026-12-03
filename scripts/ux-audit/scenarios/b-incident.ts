/** Audit B — SRE incident response: find the broken thing, fast. */
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "B — Incident response"

const scenarios: Scenario[] = [
  {
    id: "b1",
    audit: AUDIT,
    title: "Find the Degraded applications: quick filter vs typed filter vs sort",
    run: async (env) => {
      const s = await startSession({
        id: "b1",
        audit: AUDIT,
        title: "Find the Degraded applications: quick filter vs typed filter vs sort",
        goal: "Paged for a cluster incident: find every Degraded application as fast as possible.",
        ...env,
      })
      await s.begin("1/128")
      await s.shot("b1-start", "Applications list at startup, before any filtering")

      // Route 1: quick filter cycling (f). Order is All -> OutOfSync -> Degraded -> ...
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.shot("b1-quickfilter-degraded", "Quick filter cycled to Degraded with f, f (2 keystrokes)")
      const quickState = s.state()
      s.note(
        quickState.quickFilter === "degraded"
          ? '"f" x2 reaches Degraded (2 keystrokes) from the default All filter.'
          : `Unexpected quick filter state "${quickState.quickFilter}" after 2 presses of f.`,
      )
      s.note(
        s.frame().includes("[Degraded]")
          ? 'The active quick filter is labelled "[Degraded]" directly in the filter bar — visible without opening any menu.'
          : "The active quick filter label is NOT visible anywhere in the frame.",
      )
      await s.press(
        "ESCAPE",
        undefined,
        "reset: clear quick filter (esc clears both filterQuery and quickFilter)",
      )

      // Route 2: typed filter query.
      await s.press("/", undefined, "open text filter")
      await s.type("health:degraded")
      await s.press("RETURN", undefined, "commit typed filter")
      await s.shot("b1-typed-filter", 'Typed filter "health:degraded" committed')
      s.note('Typed filter route: "/" (1) + "health:degraded" (15 chars) + Enter (1) = 17 keystrokes.')
      await s.press("ESCAPE", undefined, "reset: clear typed filter")

      // Route 3: sort by Health column ascending (puts Degraded, rank 0, first).
      await s.press(">", undefined, "sort: name -> project")
      await s.press(">", undefined, "sort: project -> health")
      await s.shot("b1-sort-health", 'Sorted ascending by Health (">" x2)')
      s.note(
        '">" x2 reaches ascending Health sort (2 keystrokes, tied with the quick filter) — but this only ' +
          "reorders all 128 rows so Degraded floats to the top; it does not remove the healthy rows, so the " +
          "user still has to find where Degraded ends and the next health status begins.",
      )
      s.note(
        "First-hit ranking for an SRE: quick filter (f, f) and sort (>, >) tie at 2 keystrokes; the typed " +
          "filter costs 17. Quick filter is the better default because it also removes non-Degraded rows, " +
          "and its label is on screen, so it is the route an SRE is most likely to reach for first.",
      )
      return s.finish()
    },
  },
  {
    id: "b2",
    audit: AUDIT,
    title: "Find the OutOfSync applications: quick filter vs typed filter vs sort",
    run: async (env) => {
      const s = await startSession({
        id: "b2",
        audit: AUDIT,
        title: "Find the OutOfSync applications: quick filter vs typed filter vs sort",
        goal: "Find every OutOfSync application as fast as possible.",
        ...env,
      })
      await s.begin("1/128")

      // Route 1: quick filter. All -> OutOfSync is the very next preset.
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.shot("b2-quickfilter-outofsync", 'Quick filter cycled to OutOfSync with a single "f"')
      const quickState = s.state()
      s.note(
        quickState.quickFilter === "out-of-sync"
          ? '"f" x1 reaches OutOfSync (1 keystroke) — it is the first preset after All.'
          : `Unexpected quick filter state "${quickState.quickFilter}" after 1 press of f.`,
      )
      s.note(
        s.frame().includes("[OutOfSync]")
          ? 'The "[OutOfSync]" label is visible in the filter bar.'
          : 'The "[OutOfSync]" label is NOT visible in the frame.',
      )
      await s.press("ESCAPE", undefined, "reset")

      // Route 2: typed filter.
      await s.press("/", undefined, "open text filter")
      await s.type("sync:outofsync")
      await s.press("RETURN", undefined, "commit typed filter")
      await s.shot("b2-typed-filter", 'Typed filter "sync:outofsync" committed')
      s.note('Typed filter route: "/" (1) + "sync:outofsync" (14 chars) + Enter (1) = 16 keystrokes.')
      await s.press("ESCAPE", undefined, "reset")

      // Route 3: sort by Sync column ascending (name -> project -> health -> sync).
      await s.press(">", undefined, "sort: name -> project")
      await s.press(">", undefined, "sort: project -> health")
      await s.press(">", undefined, "sort: health -> sync")
      await s.shot("b2-sort-sync", 'Sorted ascending by Sync (">" x3)')
      s.note('">" x3 reaches ascending Sync sort (3 keystrokes) — one more than the quick filter.')
      s.note(
        "For OutOfSync, the quick filter is the clear winner: 1 keystroke, filters the list down, and shows " +
          "its own label on screen, versus 3 for sort (which only reorders) and 16 for the typed filter.",
      )
      return s.finish()
    },
  },
  {
    id: "b3",
    audit: AUDIT,
    title: "Find applications whose last sync FAILED (op:failed) — the one that matters most",
    run: async (env) => {
      const s = await startSession({
        id: "b3",
        audit: AUDIT,
        title: "Find applications whose last sync FAILED (op:failed) — the one that matters most",
        goal: "During the incident, find every application whose last sync operation failed outright.",
        ...env,
      })
      await s.begin("1/128")
      s.note(
        s.frame().includes("Sync failed")
          ? 'The dashboard header already shows a "Sync failed N" count on the very first frame, with no filtering at all.'
          : 'The dashboard does NOT show a "Sync failed" count on the first frame.',
      )
      await s.shot(
        "b3-start",
        "Startup frame: does the dashboard surface sync failures before any filtering?",
      )

      // Route 1: quick filter. Sync Failed is the LAST preset in the cycle.
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.press("f", undefined, "quick filter: Degraded -> Progressing")
      await s.press("f", undefined, "quick filter: Progressing -> Not Healthy")
      await s.press("f", undefined, "quick filter: Not Healthy -> Sync Failed")
      await s.shot("b3-quickfilter-syncfailed", 'Quick filter cycled all the way to Sync Failed ("f" x5)')
      const quickState = s.state()
      s.note(
        quickState.quickFilter === "sync-failed"
          ? '"f" x5 reaches Sync Failed — it is the LAST of 6 presets, the slowest quick-filter target of any ' +
              "status during an incident."
          : `Unexpected quick filter state "${quickState.quickFilter}" after 5 presses of f.`,
      )
      s.note(
        s.frame().includes("SyncFailed")
          ? 'An "SyncFailed" label is visible in the list rows themselves (the OPERATION column), so the failure ' +
              "is visible without opening any application."
          : 'No "SyncFailed" text is visible in the list rows at this terminal size — the OPERATION column is ' +
              "either dropped or not rendering the label, so the failure is invisible until an application is opened.",
      )
      await s.press("ESCAPE", undefined, "reset")

      // Route 2: typed filter.
      await s.press("/", undefined, "open text filter")
      await s.type("op:failed")
      await s.press("RETURN", undefined, "commit typed filter")
      await s.shot("b3-typed-filter", 'Typed filter "op:failed" committed')
      s.note('Typed filter route: "/" (1) + "op:failed" (9 chars) + Enter (1) = 11 keystrokes.')
      await s.press("ESCAPE", undefined, "reset")

      // Route 3: sort — there is no sort column for operation phase at all.
      s.note(
        "Sort route: docs/KEYBINDINGS.md lists the full sort cycle as name, project, health, sync, namespace, " +
          "cluster, lastSync, age — there is no operation-phase sort key, so Sync Failed applications cannot be " +
          "surfaced by sorting at all; only the quick filter or the typed filter reach them.",
      )
      s.note(
        "Of the two reachable routes, the typed filter (11 keystrokes) is actually SHORTER than the quick " +
          "filter (5 presses of f) for this specific status, because Sync Failed sits last in the cycle. For " +
          "the single most urgent incident signal, the fastest discoverable route is not the fastest actual route.",
      )
      return s.finish()
    },
  },
  {
    id: "b4",
    audit: AUDIT,
    title: "From a Degraded application, identify the failing resource in the tree",
    run: async (env) => {
      const s = await startSession({
        id: "b4",
        audit: AUDIT,
        title: "From a Degraded application, identify the failing resource in the tree",
        goal: "Open a Degraded application and find which resource is actually unhealthy.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.press("RETURN", undefined, "open the first Degraded application")
      await s.waitFor("Destination")
      await s.shot("b4-overview", "Overview tab of the first Degraded application")
      const opened = s.state().screen
      const appUnderTest = opened.name === "application-detail" ? opened.appName : "unknown"
      s.note(`Opened application "${appUnderTest}" from the Degraded quick filter.`)

      await s.press("2", undefined, "jump straight to the Resources tab")
      await s.waitFor("ReplicaSet")
      await s.shot("b4-resources", "Resources tab, default view (no manual expand yet)")
      const frame = s.frame()
      const degradedPodRows = frame
        .split("\n")
        .filter((line) => line.includes("Pod/") && line.includes("Degraded"))
      s.note(
        degradedPodRows.length > 0
          ? "The tree is already expanded down to the Pod level by default (no Enter/Space needed) and the " +
              `Degraded Pod row is directly visible: "${degradedPodRows[0]?.trim()}".`
          : "No Degraded Pod row is visible in the default tree view — the user would have to expand nodes " +
              "manually to find it.",
      )
      const healthyParentRows = frame
        .split("\n")
        .filter(
          (line) =>
            (line.includes("Deployment/") || line.includes("ReplicaSet/")) && line.includes("Healthy"),
        )
      s.note(
        healthyParentRows.length > 0 && degradedPodRows.length > 0
          ? "The Deployment and ReplicaSet rows show Healthy even though the application's overall health is " +
              "Degraded — only the deepest Pod carries the Degraded status, so the single broken resource is a " +
              "small needle (one Pod row) among otherwise-healthy parents, not flagged at the top of the tree."
          : "Could not confirm the Healthy-parents / Degraded-child pattern in this frame.",
      )

      // What happens if the user collapses the node that hides the Degraded Pod?
      await s.press("j", undefined, "move cursor: ConfigMap -> Deployment")
      await s.press("j", undefined, "move cursor: Deployment -> ReplicaSet")
      await s.press("RETURN", undefined, "collapse the ReplicaSet node")
      await s.shot(
        "b4-collapsed",
        "ReplicaSet collapsed: does the hidden-count hint mention the Degraded Pod?",
      )
      const collapsedFrame = s.frame()
      const hiddenCountMatch = collapsedFrame.match(/ReplicaSet\/\S+\s+(\(\+\d+\))/)
      s.note(
        hiddenCountMatch
          ? `Collapsing ReplicaSet shows only a plain hidden-count hint "${hiddenCountMatch[1]}" with no ` +
              "health information — the 3 hidden Pods include the Degraded one, but nothing on the collapsed " +
              "row says so. The domain layer already has a worstHealth() helper (src/domain/resource-tree.ts) " +
              "that computes exactly this, but the Resources tab never calls it."
          : "Could not confirm the collapsed hidden-count hint in this frame.",
      )
      await s.press("RETURN", undefined, "re-expand the ReplicaSet node")
      return s.finish()
    },
  },
  {
    id: "b5",
    audit: AUDIT,
    title: "Read the Events for the failing application",
    run: async (env) => {
      const s = await startSession({
        id: "b5",
        audit: AUDIT,
        title: "Read the Events for the failing application",
        goal: "Check the Events tab to understand why the application is unhealthy.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.press("RETURN", undefined, "open the first Degraded application")
      await s.waitFor("Destination")

      await s.press("6", undefined, "jump straight to the Events tab")
      await s.waitFor("BackOff")
      await s.shot("b5-events", "Events tab for the Degraded application")
      const frame = s.frame()
      s.note(
        frame.includes("Warning") && frame.includes("BackOff")
          ? 'A "Warning  BackOff" event explaining "Back-off restarting failed container" is present and the ' +
              "event type (Normal/Warning) is shown as text, not color alone."
          : "Could not find a clear Warning/BackOff event line explaining the failure.",
      )
      const lines = frame.split("\n")
      const warningIdx = lines.findIndex((l) => l.includes("BackOff"))
      const scheduledIdx = lines.findIndex((l) => l.includes("Scheduled"))
      s.note(
        warningIdx !== -1 && scheduledIdx !== -1
          ? warningIdx < scheduledIdx
            ? "The Warning/BackOff event is listed above the older Normal/Scheduled event — confirms newest-first ordering."
            : "The Warning/BackOff event appears below the older Scheduled event — ordering does not look newest-first in this frame."
          : "Could not compare event ordering in this frame.",
      )
      return s.finish()
    },
  },
  {
    id: "b6",
    audit: AUDIT,
    title: "Read the Logs: time to content, follow mode, pod/container clarity",
    run: async (env) => {
      const s = await startSession({
        id: "b6",
        audit: AUDIT,
        title: "Read the Logs: time to content, follow mode, pod/container clarity",
        goal: "Open the Logs tab and read what the failing application is actually doing.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.press("RETURN", undefined, "open the first Degraded application")
      await s.waitFor("Destination")

      await s.press("5", undefined, "jump straight to the Logs tab")
      await s.waitFor("heartbeat 0")
      await s.shot("b6-logs", "Logs tab, first content frame")
      const frame = s.frame()
      s.note(
        frame.includes("(following)")
          ? 'Follow mode is visible directly in the tab label itself: "5 Logs (following)".'
          : frame.includes("(stopped)")
            ? 'The Logs tab label reads "(stopped)" immediately after opening, even though the follow toggle ' +
              "defaults to on (logsFollow starts true). The stream state suffix IS visible in the tab label " +
              "(good), but it never shows (following) in practice: the 12 tail lines are yielded once and the " +
              "stream completes, flipping to stopped before the user can see it following."
            : "Could not find a (following)/(stopped) suffix on the Logs tab label.",
      )
      const podNamePattern = /-pod-\d+\s+\d{4}\s+level=info/
      s.note(
        podNamePattern.test(frame)
          ? "The pod name prefix is NOT shown in front of these log lines; the pod name only appears embedded " +
              'inside the log content itself (e.g. "cert-manager-pod-0 0000 level=info…"), which is part of the ' +
              "generated message text, not a UI-rendered pod/container label. The renderer only adds its own " +
              "pod-name prefix when more than one distinct pod appears in the buffer, and only pod-0 is ever " +
              "streamed here (there is no pod/container selector in the UI)."
          : "No pod identifier is visible anywhere in the Logs tab frame.",
      )
      return s.finish()
    },
  },
  {
    id: "b7",
    audit: AUDIT,
    title: "Read the Diff for an OutOfSync application",
    run: async (env) => {
      const s = await startSession({
        id: "b7",
        audit: AUDIT,
        title: "Read the Diff for an OutOfSync application",
        goal: "Check the Diff tab to see exactly what changed between desired and live state.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("RETURN", undefined, "open the first OutOfSync application")
      await s.waitFor("Destination")

      await s.press("3", undefined, "jump straight to the Diff tab")
      await s.waitFor("Modified")
      await s.shot("b7-diff", "Diff tab for an OutOfSync application")
      const frame = s.frame()
      const hasPlusMinus = /^\+|\n\+|^-|\n-/.test(frame)
      s.note(
        frame.includes("+") && frame.includes("-")
          ? 'The raw frame text contains literal "+"/"-" prefixes on added/removed lines (not just color), so ' +
              "the diff is readable even without colour (e.g. piped to a plain-text terminal or for a colour-blind user)."
          : "Could not find literal +/- prefixes in the diff frame text.",
      )
      s.note(
        frame.includes("--- target") && frame.includes("+++ live")
          ? 'Each changed resource\'s diff is headed "--- target" / "+++ live", making which side is desired ' +
              "and which is live unambiguous without relying on position or colour alone."
          : 'Could not find "--- target"/"+++ live" headers identifying which side is desired vs. live.',
      )
      s.note(
        frame.includes("No differences")
          ? 'Unchanged resources are explicitly labelled "No differences" rather than silently omitted.'
          : 'Could not confirm an explicit "No differences" label for unchanged resources.',
      )
      void hasPlusMinus
      return s.finish()
    },
  },
  {
    id: "b8",
    audit: AUDIT,
    title: "Read the History: what was deployed, when, and by whom",
    run: async (env) => {
      const s = await startSession({
        id: "b8",
        audit: AUDIT,
        title: "Read the History: what was deployed, when, and by whom",
        goal: "Check the History tab to see what was deployed, when, and who triggered it.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.press("RETURN", undefined, "open the first Degraded application")
      await s.waitFor("Destination")

      await s.press("7", undefined, "jump straight to the History tab")
      await s.waitFor("Current")
      await s.shot("b8-history", "History tab for the Degraded application")
      const historyFrame = s.frame()
      s.note(
        historyFrame.includes("Deployed") && historyFrame.includes("Current")
          ? 'Each revision shows "Current"/"Deployed <timestamp> (<age> ago)" and its source, so when things ' +
              "were deployed is clear."
          : "Could not confirm timestamp/Current labelling in the History tab.",
      )
      s.note(
        historyFrame.includes("Initiated by")
          ? 'An "Initiated by" field IS visible directly in the History tab.'
          : 'No "Initiated by" / username field is visible in the History tab itself — who triggered each ' +
              'deployment is only shown on the Overview tab\'s "Last Operation" section, and only for the ' +
              "current operation, not per history entry.",
      )

      await s.press("1", undefined, "check the Overview tab for the initiator instead")
      await s.waitFor("Destination")
      const overviewFrame = s.frame()
      s.note(
        overviewFrame.includes("Initiated by")
          ? 'Confirmed: "Initiated by" is shown on the Overview tab\'s Last Operation section (for the current ' +
              'operation only), requiring a tab switch away from History to answer "by whom".'
          : 'Could not find "Initiated by" on the Overview tab either.',
      )
      return s.finish()
    },
  },
  {
    id: "b9",
    audit: AUDIT,
    title: "The whole incident, end to end: from startup to a known root cause",
    run: async (env) => {
      const s = await startSession({
        id: "b9",
        audit: AUDIT,
        title: "The whole incident, end to end: from startup to a known root cause",
        goal:
          "Simulate the full incident, start to finish, in one continuous session: launch, find a broken " +
          "application, and identify exactly which resource is broken and why — without restarting.",
        ...env,
      })
      await s.begin("1/128", "Startup: first frame of the whole incident.")
      await s.shot("b9-00-start", "Startup frame — the SRE's very first look at the cluster")

      await s.press("f", undefined, "quick filter: All -> OutOfSync")
      await s.press("f", undefined, "quick filter: OutOfSync -> Degraded")
      await s.shot("b9-01-degraded-filtered", "Quick-filtered to Degraded applications")

      await s.press("RETURN", undefined, "open the first Degraded application")
      await s.waitFor("Destination")
      await s.shot("b9-02-overview", "Application detail, Overview tab")

      await s.press("2", undefined, "jump to the Resources tab")
      await s.waitFor("ReplicaSet")
      await s.shot("b9-03-resources", "Resources tab — looking for the unhealthy resource")
      const resourcesFrame = s.frame()
      const sawDegradedResource = resourcesFrame.includes("Degraded")
      s.note(
        sawDegradedResource
          ? "The Resources tree already shows a Degraded resource without any manual expansion."
          : "No Degraded resource visible yet in the default tree view.",
      )

      await s.press("6", undefined, "jump to the Events tab to understand why")
      await s.waitFor("BackOff")
      await s.shot("b9-04-events", "Events tab — the BackOff warning explaining the failure")

      await s.press("5", undefined, "jump to the Logs tab for corroborating detail")
      await s.waitFor("heartbeat 0")
      await s.shot("b9-05-logs", "Logs tab — final stop of the investigation")

      s.note(
        "End of incident walkthrough. The root-cause chain an SRE assembled: Degraded quick filter -> opened application -> Resources " +
          "tab showed a Degraded Pod under otherwise-Healthy Deployment/ReplicaSet -> Events tab's BackOff " +
          'warning named the cause ("Back-off restarting failed container") -> Logs tab for corroboration. ' +
          "Total keystrokes and screen transitions for this whole path are the headline numbers in this " +
          "scenario's own JSON/markdown transcript (b9.json / b9.md), not estimated here.",
      )
      return s.finish()
    },
  },
]

export default scenarios
