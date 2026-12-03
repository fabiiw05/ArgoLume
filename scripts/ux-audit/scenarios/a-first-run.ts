/** Audit A — first-time user, screen-only. */
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "A — First-time user"

const scenarios: Scenario[] = [
  {
    id: "a1",
    audit: AUDIT,
    title: "First frame: what is this and what can I do",
    run: async (env) => {
      const s = await startSession({
        id: "a1",
        audit: AUDIT,
        title: "First frame: what is this and what can I do",
        goal: "Look at the very first screen and decide what it is and what to do next.",
        ...env,
      })
      await s.begin()
      await s.shot("a1-startup", "First frame on launch, before any input")
      s.note("Recording raw first frame for inspection.")
      return s.finish()
    },
  },
  {
    id: "a2",
    audit: AUDIT,
    title: "Selecting a row and opening detail",
    run: async (env) => {
      const s = await startSession({
        id: "a2",
        audit: AUDIT,
        title: "Selecting a row and opening detail",
        goal: "Move to an interesting-looking row and open it.",
        ...env,
      })
      await s.begin("1/128")
      await s.pressSeq(["ARROW_DOWN", "ARROW_DOWN"], "arrow keys, the universal move-cursor convention")
      await s.shot("a2-cursor-moved", "After pressing Down twice")
      await s.press("RETURN", undefined, "Enter, hinted by the footer's 'Enter:Details'")
      await s.waitFor("Destination")
      await s.shot("a2-detail", "Application detail screen after Enter")
      return s.finish()
    },
  },
  {
    id: "a3",
    audit: AUDIT,
    title: "Getting back to the list",
    run: async (env) => {
      const s = await startSession({
        id: "a3",
        audit: AUDIT,
        title: "Getting back to the list",
        goal: "From the detail screen, find my way back to the application list.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN")
      await s.waitFor("Destination")
      await s.shot("a3-detail", "Detail screen before trying to go back")
      await s.press("q", undefined, "try q first, since the list footer showed 'q:Quit'")
      await s.shot("a3-after-q", "After pressing q on the detail screen")
      s.note(
        s.state().screen.name === "applications"
          ? "q on the detail screen goes back to the list rather than quitting the app."
          : "q on the detail screen did not return to the list.",
      )
      await s.press("RETURN")
      await s.waitFor("Destination")
      await s.press("BACKSPACE", undefined, "hunch: Backspace is a common 'go back' key elsewhere")
      await s.shot("a3-after-backspace", "After pressing Backspace on the detail screen")
      await s.press("ESCAPE", undefined, "footer shows 'Esc:Back'")
      await s.waitFor("128/128")
      await s.shot("a3-after-esc", "After pressing Esc on the detail screen")
      return s.finish()
    },
  },
  {
    id: "a4",
    audit: AUDIT,
    title: "Finding and using Help",
    run: async (env) => {
      const s = await startSession({
        id: "a4",
        audit: AUDIT,
        title: "Finding and using Help",
        goal: "Find the help screen from the list footer and see if it's usable.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("?", undefined, "footer shows '?:Help'")
      await s.shot("a4-help", "Help overlay after pressing ?")
      await s.press("ARROW_DOWN", undefined, "try scrolling the help with Down")
      await s.shot("a4-help-down", "Help overlay after pressing Down")
      await s.press("RETURN", undefined, "the overlay's own footer says 'Enter:Select'")
      await s.shot("a4-help-enter", "After pressing Enter on a help entry")
      await s.press("ESCAPE", undefined, "try Esc to close help")
      await s.shot("a4-help-closed", "After pressing Esc on the help overlay")
      return s.finish()
    },
  },
  {
    id: "a5",
    audit: AUDIT,
    title: "Finding the command palette",
    run: async (env) => {
      const s = await startSession({
        id: "a5",
        audit: AUDIT,
        title: "Finding the command palette",
        goal: "Find a command palette without being told it exists.",
        ...env,
      })
      await s.begin("1/128")
      await s.press(":", undefined, "hunch: vim-style command line, nothing on screen suggests this")
      await s.shot("a5-colon", "After pressing : on the list (pure hunch, no on-screen hint)")
      await s.press("p", { ctrl: true }, "hunch: Ctrl+P is a common palette shortcut elsewhere")
      await s.shot("a5-ctrlp", "After Ctrl+P (another hunch, no on-screen hint)")
      await s.press("k", { ctrl: true }, "footer shows 'Ctrl+K:Actions'")
      await s.shot("a5-palette", "Palette overlay after Ctrl+K")
      return s.finish()
    },
  },
  {
    id: "a6",
    audit: AUDIT,
    title: "Search and filter syntax discovery",
    run: async (env) => {
      const s = await startSession({
        id: "a6",
        audit: AUDIT,
        title: "Search and filter syntax discovery",
        goal: "Find how to filter the list, and whether qualifier syntax like health: is self-discoverable.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/", undefined, "the input box itself reads '/ Filter applications…'")
      await s.shot("a6-filter-empty", "Filter input focused, before typing")
      await s.type("health:deg", "hunch: try a qualifier syntax with no on-screen hint it exists")
      await s.shot("a6-filter-qualifier", "After typing a health: qualifier, to see if it's recognised")
      await s.press("RETURN")
      await s.shot("a6-filter-committed", "After committing the qualifier filter")
      await s.press("ESCAPE", undefined, "clear the text filter before trying the other filter hint")
      await s.press("f", undefined, "footer also shows 'f:Quick', a second filter mechanism")
      await s.shot("a6-quick-filter", "After pressing f, the quick-filter cycle hinted by the footer")
      return s.finish()
    },
  },
  {
    id: "a7",
    audit: AUDIT,
    title: "Identifying the instance and demo data",
    run: async (env) => {
      const s = await startSession({
        id: "a7",
        audit: AUDIT,
        title: "Identifying the instance and demo data",
        goal: "Tell which Argo CD instance is targeted, and whether this is real or demo data.",
        ...env,
      })
      await s.begin("1/128")
      await s.shot("a7-header", "Header row, read for instance identity")
      await s.press("c", undefined, "footer shows 'c:Context'")
      await s.shot("a7-context", "After pressing c, hinted by the footer")
      await s.press(
        "RETURN",
        undefined,
        "same 'Enter:Select' label as the help overlay, but here it should actually switch",
      )
      await s.shot("a7-context-selected", "After pressing Enter on the already-current context")
      return s.finish()
    },
  },
  {
    id: "a8",
    audit: AUDIT,
    title: "Detail tabs: are the numbers and Tab discoverable",
    run: async (env) => {
      const s = await startSession({
        id: "a8",
        audit: AUDIT,
        title: "Detail tabs: are the numbers and Tab discoverable",
        goal: "On the detail screen, work out that tabs are numbered and that Tab cycles them.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN")
      await s.waitFor("Destination")
      await s.shot("a8-detail-tabs", "Detail screen, read the tab row for numbers or hints")
      await s.press("TAB", undefined, "universal convention: Tab moves to the next thing")
      await s.shot("a8-tab-pressed", "After pressing Tab once")
      return s.finish()
    },
  },
  {
    id: "a9",
    audit: AUDIT,
    title: "Does the help overlay only describe keys, or also run them",
    run: async (env) => {
      const s = await startSession({
        id: "a9",
        audit: AUDIT,
        title: "Does the help overlay only describe keys, or also run them",
        goal: "Check whether pressing Enter on a help entry just views it, or actually performs the action.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("?", undefined, "footer shows '?:Help'")
      await s.shot("a9-help-first-entry", "Help overlay, cursor on the first entry (Ctrl+C Exit ArgoLume)")
      await s.press("RETURN", undefined, "the overlay's own footer says 'Enter:Select' on the first entry")
      await s.shot("a9-after-enter", "After pressing Enter on the first help entry")
      s.note(
        s.app.exited
          ? "Pressing Enter on the 'Ctrl+C Exit ArgoLume' help entry actually ran it and exited the app."
          : "Pressing Enter on the first help entry did not exit the app.",
      )
      return s.finish()
    },
  },
]

export default scenarios
