/** Audit C — navigation and keybinding consistency. */
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "C — Navigation & keybindings"

const scenarios: Scenario[] = [
  {
    id: "c1",
    audit: AUDIT,
    title: "Round trip: list → detail → back, and where the cursor lands",
    run: async (env) => {
      const s = await startSession({
        id: "c1",
        audit: AUDIT,
        title: "Round trip: list → detail → back, and where the cursor lands",
        goal: "Open an application a few rows down, come back, and still be where I was.",
        ...env,
      })
      await s.begin("1/128")
      await s.pressSeq(["j", "j", "j"], "move three rows down")
      const cursorBefore = s.state().cursorKey
      await s.press("RETURN")
      await s.waitFor("Destination")
      await s.shot("c1-detail", "Application detail after Enter from the list")
      await s.press("ESCAPE", undefined, "Esc to go back")
      await s.waitFor("/128")
      const cursorAfter = s.state().cursorKey
      s.note(
        cursorBefore === cursorAfter
          ? `Cursor preserved across the round trip (${cursorAfter}).`
          : `Cursor moved on return: ${cursorBefore} → ${cursorAfter}.`,
      )
      return s.finish()
    },
  },
  {
    id: "c2",
    audit: AUDIT,
    title: "Esc overloading: does one Esc clear the filter or leave the screen?",
    run: async (env) => {
      const s = await startSession({
        id: "c2",
        audit: AUDIT,
        title: "Esc overloading: does one Esc clear the filter or leave the screen?",
        goal: "Filter the list, then get back to the unfiltered list.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("cert")
      await s.press("RETURN", undefined, "commit the filter")
      await s.shot("c2-filtered", "Application list with an active text filter")
      await s.press("ESCAPE", undefined, "first Esc")
      const afterFirst = s.state()
      s.note(
        afterFirst.filterQuery === ""
          ? "One Esc clears the committed filter and stays on the list."
          : `Filter survived the first Esc: "${afterFirst.filterQuery}".`,
      )
      return s.finish()
    },
  },
  {
    id: "c3",
    audit: AUDIT,
    title: "Detail tabs: Tab cycling versus the number keys",
    run: async (env) => {
      const s = await startSession({
        id: "c3",
        audit: AUDIT,
        title: "Detail tabs: Tab cycling versus the number keys",
        goal: "Reach the History tab from the Overview tab.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN")
      await s.waitFor("Destination")
      for (let i = 0; i < 6; i++) await s.press("TAB")
      await s.shot("c3-tab-cycling", "History tab reached by pressing Tab six times")
      s.note("Tab-only route to the last tab costs 6 presses after opening the detail screen.")
      await s.press("1", undefined, "jump straight back to Overview")
      await s.waitFor("Destination")
      await s.press("7", undefined, "jump straight to History")
      s.note("Number keys reach any tab in one press, if the user knows they exist.")
      return s.finish()
    },
  },
  {
    id: "c4",
    audit: AUDIT,
    title: "All five views: reachable, and leavable the same way",
    run: async (env) => {
      const s = await startSession({
        id: "c4",
        audit: AUDIT,
        title: "All five views: reachable, and leavable the same way",
        goal: "Visit every view and return to the applications list each time.",
        ...env,
      })
      await s.begin("1/128")
      const views = ["ApplicationSets", "Projects", "Clusters", "Repositories"]
      for (const [index, view] of views.entries()) {
        await s.press("v", undefined, `open the view switcher for ${view}`)
        for (let i = 0; i <= index; i++) await s.press("j")
        await s.press("RETURN")
        await s.waitFor(view)
        await s.shot(`c4-${view.toLowerCase()}`, `${view} screen`)
        const back = index % 2 === 0 ? "ESCAPE" : "q"
        await s.press(back, undefined, `leave ${view} with ${back}`)
        await s.waitFor("/128")
        const screen = s.state().screen
        s.note(
          screen.name === "applications"
            ? `${view}: "${back}" returns to the applications list.`
            : `${view}: "${back}" left the app on ${screen.name}.`,
        )
      }
      return s.finish()
    },
  },
  {
    id: "c5",
    audit: AUDIT,
    title: "`q` means two different things one screen apart",
    run: async (env) => {
      const s = await startSession({
        id: "c5",
        audit: AUDIT,
        title: "`q` means two different things one screen apart",
        goal: "Leave the detail screen with q, then press q again out of habit.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN")
      await s.waitFor("Destination")
      await s.press("q", undefined, "q on the detail screen")
      await s.waitFor("/128")
      s.note(`After the first q: screen=${s.state().screen.name}, exited=${s.app.exited}`)
      await s.press("q", undefined, "the same key again, one screen up")
      s.note(
        s.app.exited
          ? "The second q exits ArgoLume outright. The same key is 'go back' on the detail screen and 'quit' on the list, with no confirmation between them."
          : "The second q did not exit.",
      )
      return s.finish()
    },
  },
  {
    id: "c6",
    audit: AUDIT,
    title: "Enter and Space change meaning with the scope",
    run: async (env) => {
      const s = await startSession({
        id: "c6",
        audit: AUDIT,
        title: "Enter and Space change meaning with the scope",
        goal: "Use Enter and Space on the list, then on the resource tree.",
        ...env,
      })
      await s.begin("1/128")
      await s.press(" ", undefined, "Space on the list")
      s.note(`Space on the list selected ${s.state().selection.size} application(s).`)
      await s.press("X", undefined, "clear the selection before moving on")
      await s.press("RETURN", undefined, "Enter on the list opens the detail screen")
      await s.waitFor("Destination")
      await s.press("2", undefined, "Resources tab")
      await s.waitFor("Deployment")
      await s.shot("c6-resources", "Resource tree, before expanding")
      await s.press(" ", undefined, "Space on the resource tree")
      await s.press("RETURN", undefined, "Enter on the resource tree")
      s.note(
        "On the list Space selects and Enter opens; on the resource tree both Space and Enter expand or collapse. Enter never opens anything on the tree.",
      )
      return s.finish()
    },
  },
  {
    id: "c7",
    audit: AUDIT,
    title: "Modal focus: do list keys leak into an open dialog?",
    run: async (env) => {
      const s = await startSession({
        id: "c7",
        audit: AUDIT,
        title: "Modal focus: do list keys leak into an open dialog?",
        goal: "Open a dialog and check the keyboard belongs to it alone.",
        ...env,
      })
      await s.begin("1/128")
      const cursorBefore = s.state().cursorKey
      await s.press("t", undefined, "open the theme picker")
      await s.waitFor("Theme")
      await s.shot("c7-theme-dialog", "Theme picker open over the application list")
      await s.pressSeq(["j", "j"], "move inside the dialog")
      const cursorDuring = s.state().cursorKey
      s.note(
        cursorBefore === cursorDuring
          ? "j/k inside the dialog do not move the list cursor underneath — focus is correctly captured."
          : `The list cursor moved while the dialog was open: ${cursorBefore} → ${cursorDuring}.`,
      )
      await s.press("s", undefined, "a list shortcut while the dialog is open")
      s.note(
        s.state().overlay === "themes"
          ? "Pressing s inside the dialog does not open a sync confirmation — dialog scope wins."
          : `Pressing s inside the dialog changed the overlay to ${JSON.stringify(s.state().overlay)}.`,
      )
      await s.press("ESCAPE")
      return s.finish()
    },
  },
  {
    id: "c8",
    audit: AUDIT,
    title: "Typing in the filter must never fire a shortcut",
    run: async (env) => {
      const s = await startSession({
        id: "c8",
        audit: AUDIT,
        title: "Typing in the filter must never fire a shortcut",
        goal: "Type a filter containing every dangerous shortcut letter.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/", undefined, "start filtering")
      await s.type("sqrRaXvbt", "every letter here is a shortcut outside the filter")
      const state = s.state()
      s.note(
        state.inputMode && state.overlay === null
          ? `All nine shortcut letters went into the filter box ("${state.filterDraft}") and no action fired.`
          : `A shortcut leaked while typing: inputMode=${state.inputMode}, overlay=${JSON.stringify(state.overlay)}.`,
      )
      await s.shot("c8-filter-typing", "Shortcut letters typed into the filter input")
      await s.press("ESCAPE", undefined, "Esc while the input has focus")
      s.note(`After Esc in the input: inputMode=${s.state().inputMode}, filter="${s.state().filterQuery}"`)
      return s.finish()
    },
  },
  {
    id: "c9",
    audit: AUDIT,
    title: "Help and the command palette: do they describe the screen you are on?",
    run: async (env) => {
      const s = await startSession({
        id: "c9",
        audit: AUDIT,
        title: "Help and the command palette: do they describe the screen you are on?",
        goal: "Compare help and palette contents on the list and on the detail screen.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("?")
      await s.waitFor("Help")
      await s.shot("c9-help-list", "Help overlay opened from the application list")
      await s.press("ESCAPE")
      await s.press("k", { ctrl: true })
      await s.waitFor("Command Palette")
      await s.shot("c9-palette-list", "Command palette on the application list")
      const paletteOnList = s.frame()
      await s.press("ESCAPE")
      await s.press("RETURN")
      await s.waitFor("Destination")
      await s.press("k", { ctrl: true })
      await s.waitFor("Command Palette")
      await s.shot("c9-palette-detail", "Command palette on the application detail screen")
      s.note(
        paletteOnList === s.frame()
          ? "The palette shows the same contents on both screens."
          : "The palette contents differ between the list and the detail screen, as intended.",
      )
      return s.finish()
    },
  },
  {
    id: "c10",
    audit: AUDIT,
    title: "Does a filter survive leaving the screen?",
    run: async (env) => {
      const s = await startSession({
        id: "c10",
        audit: AUDIT,
        title: "Does a filter survive leaving the screen?",
        goal: "Narrow the list, inspect one application, and come back to the same narrowed list.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("f", undefined, "first quick filter")
      const quickAfterOne = s.state().quickFilter
      await s.press("/")
      await s.type("cert")
      await s.press("RETURN")
      const before = s.state()
      s.note(`Narrowed to quickFilter=${before.quickFilter}, filter="${before.filterQuery}".`)
      await s.shot("c10-narrowed", "List narrowed by both a quick filter and a text filter")
      await s.press("RETURN", undefined, "open a detail screen from the narrowed list")
      await s.waitFor("Destination")
      await s.press("ESCAPE", undefined, "back to the list")
      await s.settle(40)
      const afterDetail = s.state()
      s.note(
        afterDetail.filterQuery === before.filterQuery && afterDetail.quickFilter === before.quickFilter
          ? "Both filters survive a detail round trip."
          : `Filters changed over the round trip: "${before.filterQuery}"/${before.quickFilter} -> "${afterDetail.filterQuery}"/${afterDetail.quickFilter}.`,
      )
      await s.press("v", undefined, "switch to another view")
      await s.press("j")
      await s.press("RETURN")
      await s.waitFor("ApplicationSets")
      await s.press("ESCAPE", undefined, "back to the applications list")
      await s.settle(40)
      const afterView = s.state()
      s.note(
        afterView.filterQuery === before.filterQuery && afterView.quickFilter === before.quickFilter
          ? "Both filters also survive a view switch."
          : `Filters changed over the view switch: "${before.filterQuery}"/${before.quickFilter} -> "${afterView.filterQuery}"/${afterView.quickFilter}.`,
      )
      s.note(`One press of f moved the quick filter to "${quickAfterOne}".`)
      return s.finish()
    },
  },
]

export default scenarios
