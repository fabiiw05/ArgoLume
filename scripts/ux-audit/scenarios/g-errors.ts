/** Audit G — error and recovery experience. */
import { startMockArgoCd } from "../../../tests/integration/mock-argocd-server.ts"
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "G — Error & recovery experience"

const scenarios: Scenario[] = [
  {
    id: "g1",
    audit: AUDIT,
    title: "401 Unauthorized — demo-auth-error context",
    run: async (env) => {
      const s = await startSession({
        id: "g1",
        audit: AUDIT,
        title: "401 Unauthorized — demo-auth-error context",
        goal: "Find out why nothing loads and what to do about it.",
        context: "demo-auth-error",
        ...env,
      })
      await s.begin("Authentication error")
      await s.shot("g1-401", "Applications list on the demo-auth-error context")
      const frame = s.frame()
      s.note(
        /demo-token|Bearer [A-Za-z0-9._-]+|eyJ[A-Za-z0-9_-]{8,}/.test(frame)
          ? "SECURITY P0: a credential-shaped string is visible in the frame."
          : "No token or credential-shaped string found anywhere in the frame.",
      )
      s.note(
        /\$[A-Z_]{3,}|ARGOCD_[A-Z_]+/.test(frame)
          ? "The message names a specific env var to fix."
          : "The message names the context but not which env var to check or fix.",
      )
      await s.press("r", { ctrl: true }, "retry via Ctrl+R")
      await s.settle(400)
      await s.shot("g1-401-retry", "After Ctrl+R — demo-auth-error always rejects, so it fails again")
      s.note(`Frame after Ctrl+R retry:\n${s.frame()}`)
      return s.finish()
    },
  },
  {
    id: "g2",
    audit: AUDIT,
    title: "Network error — demo-network-error context",
    run: async (env) => {
      const s = await startSession({
        id: "g2",
        audit: AUDIT,
        title: "Network error — demo-network-error context",
        goal: "Tell whether the server is unreachable or the account just has no apps.",
        context: "demo-network-error",
        ...env,
      })
      await s.begin("Network error")
      await s.shot("g2-network", "Applications list on the demo-network-error context")
      const frame = s.frame()
      s.note(
        frame.includes("No applications")
          ? "Ambiguous: also reads like an empty-account message."
          : "Clearly distinguishes 'unreachable' from 'empty' (title says Network error, not an empty-list message).",
      )
      s.note(
        /Ctrl\+R to retry now/.test(frame)
          ? "A retry path is explicitly offered: 'Ctrl+R to retry now'."
          : "No explicit retry instruction found in the frame.",
      )
      return s.finish()
    },
  },
  {
    id: "g3",
    audit: AUDIT,
    title: "403 Forbidden — application list and an entity screen",
    run: async (env) => {
      const TOKEN = "g3-forbidden-token-0000000000"
      const server = startMockArgoCd({ token: TOKEN })
      try {
        server.state.denyPaths = ["/api/v1/applications"]
        const s = await startSession({
          id: "g3",
          audit: AUDIT,
          title: "403 Forbidden — application list and an entity screen",
          goal: "See whether a permissions problem on the app list, and later on Projects, is explained clearly.",
          config: { contexts: [{ name: "g3-ctx", server: server.url, tokenEnv: "ARGOLUME_G3_TOKEN" }] },
          registry: { demo: false, env: { ARGOLUME_G3_TOKEN: TOKEN } },
          ...env,
        })
        await s.begin("Permission denied")
        await s.shot("g3-list-403", "Applications list with the server returning 403 on /api/v1/applications")
        s.note(`List 403 frame:\n${s.frame()}`)

        // Fix the applications endpoint, break Projects instead, then reload.
        server.state.denyPaths = ["/api/v1/projects"]
        await s.press("r", { ctrl: true }, "reload after the applications endpoint recovers")
        await s.waitFor("/25")
        await s.press("v", undefined, "open the view switcher")
        await s.pressSeq(["j", "j"], "move to Projects")
        await s.press("RETURN", undefined, "enter Projects")
        await s.waitFor("Permission denied")
        await s.shot("g3-projects-403", "Projects screen with the server returning 403 on /api/v1/projects")
        s.note(`Projects 403 frame:\n${s.frame()}`)
        s.note(
          "Caveat: the mock server's canned 403 body text always reads 'permission denied: applications, get' regardless of which path was denied — a limitation of the test fixture, not of ArgoLume's rendering (title/hint still come from ArgoLume's own error taxonomy, not from that fixture string).",
        )
        return s.finish()
      } finally {
        server.stop()
      }
    },
  },
  {
    id: "g4",
    audit: AUDIT,
    title: "Timeout against a very slow server",
    run: async (env) => {
      const TOKEN = "g4-timeout-token-0000000000"
      const server = startMockArgoCd({ token: TOKEN })
      try {
        server.state.delayMs = 3000
        const s = await startSession({
          id: "g4",
          audit: AUDIT,
          title: "Timeout against a very slow server",
          goal: "Check the app stays usable while waiting, and eventually gives up with a useful message.",
          config: {
            contexts: [
              { name: "g4-ctx", server: server.url, tokenEnv: "ARGOLUME_G4_TOKEN", timeout: "500ms" },
            ],
          },
          registry: { demo: false, env: { ARGOLUME_G4_TOKEN: TOKEN } },
          ...env,
        })
        await s.begin()
        await s.shot("g4-loading", "Right after startup, still waiting on the slow server")
        s.note(`Frame while waiting:\n${s.frame()}`)

        // Responsiveness check: a global shortcut must still work while the request is in flight.
        await s.press("?", undefined, "open Help while the request is still pending")
        await s.app.waitForText("Global", 100)
        await s.shot("g4-help-while-waiting", "Help dialog opens on top of the still-loading screen")
        await s.press("ESCAPE", undefined, "close Help")

        await s.app.waitForText("Request timed out", 300)
        await s.shot("g4-timeout", "The client gives up after its configured timeout")
        s.note(`Frame after timeout:\n${s.frame()}`)
        return s.finish()
      } finally {
        server.stop()
      }
    },
  },
  {
    id: "g5",
    audit: AUDIT,
    title: "Loading states — startup and lazy detail tabs",
    run: async (env) => {
      const s = await startSession({
        id: "g5",
        audit: AUDIT,
        title: "Loading states — startup and lazy detail tabs",
        goal: "See whether every loading moment says what it's waiting for, with no flash of a false-empty state.",
        context: "demo-dev",
        registry: { mockLatencyMs: 900 },
        ...env,
      })
      await s.begin()
      await s.shot("g5-startup-loading", "First frame after startup, before the application list arrives")
      s.note(`Startup loading frame:\n${s.frame()}`)
      await s.app.waitForText("1/128", 200)

      await s.press("RETURN", undefined, "open the first application (placeholder data shows instantly)")
      await s.app.waitForText("Destination", 100)

      await s.press("2", undefined, "jump to Resources tab")
      await s.shot("g5-resources-loading", "Resources tab right after switching, before the tree arrives")
      s.note(`Resources loading frame:\n${s.frame()}`)
      await s.app.waitForText("Deployment", 200)

      await s.press("3", undefined, "jump to Diff tab")
      await s.shot("g5-diff-loading", "Diff tab right after switching, before managed resources arrive")
      s.note(`Diff loading frame:\n${s.frame()}`)
      await s.app.settle(1200)

      await s.press("6", undefined, "jump to Events tab")
      await s.shot("g5-events-loading", "Events tab right after switching, before events arrive")
      s.note(`Events loading frame:\n${s.frame()}`)
      await s.app.settle(1200)

      await s.press("5", undefined, "jump to Logs tab")
      await s.shot("g5-logs-loading", "Logs tab right after switching, before log lines arrive")
      s.note(`Logs loading frame:\n${s.frame()}`)
      await s.app.settle(1200)

      return s.finish()
    },
  },
  {
    id: "g6",
    audit: AUDIT,
    title: "Empty results — filtered to nothing, and a genuinely empty account",
    run: async (env) => {
      const s = await startSession({
        id: "g6",
        audit: AUDIT,
        title: "Empty results — filtered to nothing, and a genuinely empty account",
        goal: "Check an empty list explains itself and offers a way out.",
        context: "demo-dev",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("zzz-nothing-matches-zzz")
      await s.press("RETURN", undefined, "commit a filter that matches nothing")
      await s.shot("g6-empty-filter", "Application list filtered down to zero matches")
      s.note(`Empty-filter frame:\n${s.frame()}`)
      await s.press("ESCAPE", undefined, "clear the filter, the way out the message points to")
      await s.app.waitForText("1/128", 100)
      s.note("Esc did clear the filter and restore the full list, as the empty-state message said it would.")
      return s.finish()
    },
  },
  {
    id: "g6b",
    audit: AUDIT,
    title: "Empty results — a genuinely empty application list",
    run: async (env) => {
      const TOKEN = "g6-empty-token-0000000000"
      const server = startMockArgoCd({ token: TOKEN, apps: [] })
      try {
        const s = await startSession({
          id: "g6b",
          audit: AUDIT,
          title: "Empty results — a genuinely empty application list",
          goal: "Check a real empty account (not a filter) explains itself.",
          config: { contexts: [{ name: "g6b-ctx", server: server.url, tokenEnv: "ARGOLUME_G6B_TOKEN" }] },
          registry: { demo: false, env: { ARGOLUME_G6B_TOKEN: TOKEN } },
          ...env,
        })
        await s.begin("No applications visible")
        await s.shot("g6-empty-account", "A context whose Argo CD account has zero applications")
        s.note(`Genuinely-empty frame:\n${s.frame()}`)
        return s.finish()
      } finally {
        server.stop()
      }
    },
  },
  {
    id: "g7",
    audit: AUDIT,
    title: "A sync that fails",
    run: async (env) => {
      const s = await startSession({
        id: "g7",
        audit: AUDIT,
        title: "A sync that fails",
        goal: "Trigger a sync on an app with a pre-existing ComparisonError and judge the failure report.",
        context: "demo-dev",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("falco-1")
      await s.press("RETURN", undefined, "filter down to the one app known to fail its sync")
      await s.press("s", undefined, "open the sync confirmation")
      await s.app.waitForText("Confirm Sync", 100)
      await s.shot("g7-confirm", "Sync confirmation naming the app before anything is sent")
      await s.press("RETURN", undefined, "confirm the sync")
      await s.app.waitForText("syncing: 1", 100)
      await s.shot("g7-in-flight", "Footer tracker while the sync is running")
      await s.app.waitForText("Sync failed", 900)
      await s.shot("g7-toast", "Toast the instant the failure is reported")
      const toastFrame = s.frame()
      s.note(`Toast frame:\n${toastFrame}`)
      s.note(
        toastFrame.includes("falco-1")
          ? "The toast names the application."
          : "The toast does not name the application.",
      )
      s.note(
        /admission webhook denied the request|failed to apply/.test(toastFrame)
          ? "The toast includes the underlying reason, not just 'failed'."
          : "The toast gives no reason beyond 'failed'.",
      )
      await s.app.settle(3600)
      await s.shot("g7-after-dismiss", "Footer ~3.6s later, after the toast's own dismiss timer")
      s.note(
        s.frame().includes("Sync failed")
          ? "The failure is still visible after the toast would have dismissed."
          : "The toast is gone ~3.6s later; no persistent record of the failure remains in the footer.",
      )
      await s.press(
        "RETURN",
        undefined,
        "open the detail screen to check whether Overview records the failure",
      )
      await s.app.waitForText("Last Operation", 100)
      await s.shot("g7-overview-after", "Overview tab's Last Operation section after the failed sync")
      s.note(`Overview after failure:\n${s.frame()}`)
      return s.finish()
    },
  },
  {
    id: "g8",
    audit: AUDIT,
    title: "Partial data failure — one tab down, the rest working",
    run: async (env) => {
      const TOKEN = "g8-partial-token-0000000000"
      const server = startMockArgoCd({ token: TOKEN })
      try {
        server.state.denyPaths = ["/api/v1/applications/alloy/events"]
        const s = await startSession({
          id: "g8",
          audit: AUDIT,
          title: "Partial data failure — one tab down, the rest working",
          goal: "See whether one failing endpoint (Events) takes down the whole detail screen or stays scoped to its tab.",
          config: { contexts: [{ name: "g8-ctx", server: server.url, tokenEnv: "ARGOLUME_G8_TOKEN" }] },
          registry: { demo: false, env: { ARGOLUME_G8_TOKEN: TOKEN } },
          ...env,
        })
        await s.begin("/25")
        await s.press("RETURN", undefined, "open alloy (first row, sorted alphabetically)")
        await s.app.waitForText("Destination", 100)
        await s.shot("g8-overview-ok", "Overview tab loads fine")

        await s.press("6", undefined, "jump to Events, the tab whose endpoint is denied")
        await s.app.waitForText("Permission denied", 100)
        await s.shot("g8-events-403", "Events tab shows its own error")
        s.note(`Events-tab error frame:\n${s.frame()}`)

        await s.press("1", undefined, "back to Overview")
        await s.app.waitForText("Destination", 100)
        const overviewFrame = s.frame()
        s.note(
          overviewFrame.includes("Permission denied")
            ? "The Events tab's error leaked into Overview."
            : "Overview is unaffected by the Events tab's error — the failure stayed scoped to its tab.",
        )
        await s.shot("g8-overview-after", "Overview after visiting the broken Events tab")

        await s.press("2", undefined, "check Resources, another working endpoint")
        await s.app.waitForText("Deployment", 100)
        await s.shot("g8-resources-ok", "Resources tab still loads fine")
        s.note(`Resources-tab frame:\n${s.frame()}`)
        return s.finish()
      } finally {
        server.stop()
      }
    },
  },
  {
    id: "g9",
    audit: AUDIT,
    title: "Recovery — switching away from a broken context",
    run: async (env) => {
      const s = await startSession({
        id: "g9",
        audit: AUDIT,
        title: "Recovery — switching away from a broken context",
        goal: "After an error, confirm the app returns cleanly to a good state with no stale error left behind.",
        context: "demo-network-error",
        ...env,
      })
      await s.begin("Network error")
      await s.shot("g9-broken", "Starting on the broken demo-network-error context")
      s.note(`Broken frame:\n${s.frame()}`)

      await s.press("c", undefined, "open the context switcher")
      await s.pressSeq(["k", "k", "k", "k"], "move up from demo-network-error to demo-dev")
      await s.press("RETURN", undefined, "switch to demo-dev")
      await s.app.waitForText("1/128", 200)
      await s.shot("g9-recovered", "After switching to demo-dev")
      const recoveredFrame = s.frame()
      s.note(
        recoveredFrame.includes("Network error") || recoveredFrame.includes("Cannot reach")
          ? "A stale error from the previous context is still visible after switching."
          : "No stale error remains; the screen cleanly shows the new context's data.",
      )
      return s.finish()
    },
  },
  {
    id: "g10",
    audit: AUDIT,
    title: "Watch disconnection — silent fallback to polling?",
    run: async (env) => {
      const TOKEN = "g10-watch-token-0000000000"
      const server = startMockArgoCd({ token: TOKEN })
      try {
        server.state.denyPaths = ["/api/v1/stream/applications"]
        const s = await startSession({
          id: "g10",
          audit: AUDIT,
          title: "Watch disconnection — silent fallback to polling?",
          goal: "Check whether the user is ever told live updates stopped and the app fell back to polling.",
          config: {
            contexts: [{ name: "g10-ctx", server: server.url, tokenEnv: "ARGOLUME_G10_TOKEN" }],
            refresh: { strategy: "watch" },
          },
          registry: { demo: false, env: { ARGOLUME_G10_TOKEN: TOKEN } },
          ...env,
        })
        await s.begin("/25")
        s.note("Applications list loaded fine over plain GET; only the watch stream (403) is broken.")
        await s.app.waitForText("polling fallback", 300)
        await s.shot("g10-fallback", "Header after the watch stream fails and falls back to polling")
        const frame = s.frame()
        s.note(`Fallback frame:\n${frame}`)
        s.note(
          /notif|toast|fell back|live updates/i.test(frame)
            ? "An explicit notification about the fallback was found."
            : "No toast or notification announces the fallback — the only signal is a small header suffix.",
        )
        return s.finish()
      } finally {
        server.stop()
      }
    },
  },
]

export default scenarios
