import { useState } from "react"
import { Dialog } from "../../components/dialog/dialog.tsx"
import { MaskedInput } from "../../components/dialog/masked-input.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import { useActions, useActiveContext } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"

/**
 * Interactive password prompt for session-login contexts without
 * `passwordEnv` (FAB-38). One instance is mounted (keyed by context, see
 * `app.tsx`) whenever the store's `credentialPrompt` is set; it owns the
 * `input` scope for as long as it is mounted — most-recently-registered
 * wins (`ActionRegistry`), so it takes Enter/Esc away from whatever else is
 * registered there (e.g. the applications screen's filter) and gives them
 * back on unmount. The typed password lives only in this component's own
 * state: it is never passed as a rendered value, never put in the app
 * store, and is dropped (component unmounts) the instant it is handed to
 * `submitCredentialPassword`.
 */
export function CredentialPromptDialog({
  screenWidth,
  screenHeight,
  contextName,
}: {
  screenWidth: number
  screenHeight: number
  contextName: string
}) {
  const actions = useActions()
  const context = useActiveContext()
  const [password, setPassword] = useState("")

  useKeyScope("input", {
    submit: () => {
      if (password.length === 0) return
      const typed = password
      setPassword("")
      actions.submitCredentialPassword(typed)
    },
    cancel: () => {
      setPassword("")
      actions.cancelCredentialPrompt()
    },
  })

  const width = Math.min(64, screenWidth - 4)
  const lines: Segments[] = [
    [
      { text: "Context: ", fg: "muted" },
      { text: contextName, bold: true },
    ],
    [{ text: context?.credentialSource ?? "session login", fg: "muted" }],
    [{ text: "" }],
    [{ text: "Password:", fg: "muted" }],
  ]

  return (
    <Dialog
      title="Sign In"
      hint="Enter:Sign in  Esc:Cancel"
      screenWidth={screenWidth}
      screenHeight={screenHeight}
      width={width}
      height={lines.length + 3}
    >
      {lines.map((segments, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
        <Line key={i} segments={segments} width={width - 2} />
      ))}
      <MaskedInput value={password} onChange={setPassword} width={width - 2} placeholder="Type password…" />
    </Dialog>
  )
}
