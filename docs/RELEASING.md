# Releasing ArgoLume

How to cut a release, what the workflow does, what to check before publishing the
draft, how to update the (currently deferred) Homebrew tap, and how to roll back
a bad release.

## 1. Cut a release

1. Bump `"version"` in `package.json` to the release version, e.g. `0.1.0`. Commit it to `main`.
2. Tag that commit `v<version>` (the `v` prefix is required, and the number after it
   must match `package.json` exactly):

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. Pushing the tag triggers `.github/workflows/release.yml`. Watch it in the Actions tab.

That's it — the workflow does the rest and stops at a **draft** release. Nothing is
public until you publish that draft by hand (see §3).

## 2. What the workflow does

- **`preflight`**: checks that the pushed tag's version matches `package.json`
  (via `scripts/release/check-version.ts`). A mismatch fails the whole run
  immediately, before any binaries are built, so you never end up with artifacts
  labelled with one version and a binary that reports another. Fix it by bumping
  `package.json` and re-tagging, or by deleting and re-pushing the tag.
- **`build`** (matrix of 4): for each of darwin/linux × arm64/amd64, on a runner of
  that actual architecture:
  1. `bun build --compile --minify --target=bun-<os>-<arch>` builds the standalone
     binary as `dist/pkg/argolume`.
  2. `scripts/release/smoke-test.ts` runs it and must pass before anything is
     packaged (see §2.1 — this is the part that actually catches a broken native
     OpenTUI build for that target).
  3. `tar -czf` packages it as `argolume-<version>-<os>-<arch>.tar.gz`
     containing that single executable (see §2.2 for why it is an archive).
  4. `scripts/release/verify-archive.ts` extracts the archive and fails unless it
     holds exactly one entry — an executable `argolume` — that reports the version
     being released.
  5. `sha256sum`/`shasum -a 256` produces a `.sha256` checksum file for the archive.
  6. Both files are uploaded as a workflow artifact named
     `argolume-<version>-<os>-<arch>.tar.gz`.
     A failing smoke test or archive check fails that matrix leg (and therefore
     the release).
- **`release`**: downloads every build artifact, writes release notes containing
  every checksum, and creates a **draft** GitHub Release with
  `softprops/action-gh-release` attaching all archives and checksum files. The
  executable bit does not need restoring here: it is stored inside each tar
  member, and artifact upload/download (which does not reliably preserve it)
  only ever sees the archive.

Runner labels used (verified against GitHub's current hosted-runner docs, not
assumed): `ubuntu-24.04` (linux/amd64), `ubuntu-24.04-arm` (linux/arm64),
`macos-15` (darwin/arm64 — arm64 is the default, unsuffixed macOS label today),
`macos-15-intel` (darwin/amd64). These labels move over time; if a build starts
failing to schedule, check
[GitHub's hosted runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
for the current label names before changing anything else.

### 2.1 What the smoke test actually proves

`--version` and `--help` return _before_ `createCliRenderer()` is ever called
(see `src/index.tsx`), so they cannot catch a missing or broken native OpenTUI
library — which is the actual risk this phase exists to cover. The smoke test
therefore does two things:

1. Runs `--version` and checks the output matches the version being released.
2. Runs `--demo --debug` (mock data, no network) with `stdin`/`stdout` redirected
   away from a TTY — exactly like a CI runner — and:
   - requires the process to **still be running** 6 seconds later (it is then
     sent `SIGTERM` to stop it cleanly). Exiting earlier than that means the
     renderer crashed on startup, almost always because the native library for
     that platform/architecture failed to load.
   - requires its log file (`$ARGOLUME_STATE_DIR/argolume.log`) to contain the
     "starting" line and no `ERROR` entries.

This was verified locally end-to-end on linux/amd64, including the failure path
(a stub binary that crashes on everything but `--version` correctly fails the
smoke test with a clear message). It could not be run on linux/arm64, darwin/arm64,
or darwin/amd64 locally — only a real tag push exercises those.

Cross-compiling was tried locally as a sanity check and it is worse than untested —
it does not even produce a binary: `bun install` only fetches the `@opentui/core-*`
optional dependency matching the _current_ host, so `bun build --compile
--target=bun-darwin-arm64` (etc.) from this linux/amd64 host fails at bundle time
with `Could not resolve: "@opentui/core-darwin-arm64"`. Building natively on each
target's own runner, as this workflow does, isn't just the safer choice — it's the
only one that works at all without also restructuring how dependencies are installed.

### 2.2 Why archives, not bare binaries

Installers derive the **command name** from the artifact. v0.1.0 attached bare
binaries called `argolume-<version>-<os>-<arch>`, and the result was unusable:

| Installer                                                | Installed the command as |
| -------------------------------------------------------- | ------------------------ |
| `mise use -g github:fabiiw05/ArgoLume`                   | `argolume-0.1.0`         |
| `mise use -g ubi:fabiiw05/ArgoLume` (deprecated backend) | `ArgoLume`               |

`mise x -- argolume --version` then failed with `"argolume" couldn't exec
process`, even though running the installed file directly printed the version.
Setting `exe`/`bin` in the consumer's `mise.toml` is a workaround, not a fix.

So every release now attaches a `.tar.gz` holding **exactly one executable named
`argolume`**. mise's `github:` backend extracts the archive and puts the install
directory on `PATH` because it directly contains an executable, giving the
command its intended name with no options in the consumer's config. Homebrew
behaves the same way, which is why the formula's `install` block is a plain
`bin.install "argolume"` with no rename.

This is why `scripts/release/verify-archive.ts` runs in CI: a stray second
member, a lost executable bit or a platform suffix left on the file name all
change the installed command name, and none of that is visible in the release UI.
Verified locally end-to-end by serving a built archive over `http://127.0.0.1`
and installing it with mise (same extraction and `PATH` logic the `github:`
backend uses after it picks the asset): `mise which argolume` resolved to
`<install-dir>/argolume` and `mise x -- argolume --version` printed the version.

## 3. Before you publish the draft

GitHub Releases created by the workflow are **drafts**: nothing is public yet.
Before clicking "Publish release":

- [ ] All four `build` matrix legs succeeded (check the Actions run — a
      skipped or failed leg means a missing archive in the draft).
- [ ] The draft has exactly 8 files attached: 4 `.tar.gz` archives + 4 `.sha256` files.
- [ ] Spot-check one checksum: download an archive and its `.sha256` file and run
      `sha256sum -c argolume-<version>-<os>-<arch>.tar.gz.sha256`.
- [ ] If you can, extract and run the archive for your own platform:
      `tar -xzf argolume-<version>-<os>-<arch>.tar.gz && ./argolume --version`.
- [ ] The release title/tag show the version you intended.

Only then publish it.

### 3.1 After publishing: check the mise install

The archive layout is checked in CI, but only a published release exercises
mise's asset selection. Once the draft is public, on each platform you can reach:

```bash
mise use -g github:fabiiw05/ArgoLume@<version>
argolume --version
```

Point mise's directories at a scratch path (`MISE_DATA_DIR`, `MISE_CACHE_DIR`,
`MISE_STATE_DIR`, `MISE_CONFIG_DIR`) if you would rather not touch your real
installation. `mise bin-paths` shows the install directory; its only entry should
be `argolume`. If the command name is wrong, the archive is wrong — see §2.2.

## 4. Homebrew tap (deferred — optional, do this later)

The `fabiiw05/homebrew-argolume` tap repository does not exist yet, and nothing
in the release workflow depends on it — the workflow will succeed and produce a
usable draft release with or without it. This section is for whenever that tap
is created.

The formula is **generated**, not hand-maintained, from the real checksums of a
published release:

```bash
# After downloading a release's archives and .sha256 files into some directory:
bun run scripts/release/render-homebrew-formula.ts <dir-with-the-.sha256-files> packaging/homebrew/argolume.rb
```

This reads `packaging/homebrew/argolume.rb.tmpl`, fills in the version and each
platform's URL/checksum from the four `.sha256` files, and fails loudly (rather
than emitting a half-filled formula) if any of the four platforms is missing. It
only accepts `argolume-<version>-<os>-<arch>.tar.gz` names, so a release that
went back to bare binaries fails here instead of producing a broken formula.
`tests/unit/release/render-homebrew-formula.test.ts` covers the renderer against
fixture checksums.

To publish it once the tap exists:

1. Create the `fabiiw05/homebrew-argolume` repository (maintainer action, not scripted here).
2. Copy the rendered file to `Formula/argolume.rb` in that repository.
3. If you have Ruby available, sanity-check it: `ruby -c Formula/argolume.rb`.
4. Commit and push. `brew install fabiiw05/argolume/argolume` then works.

Repeat steps 2–4 for every release. There is no "latest" indirection to maintain —
each release regenerates the formula from scratch.

## 5. Rolling back a bad release

- **Draft not yet published**: just delete the draft release in the GitHub UI
  (or delete the tag and re-push a corrected one — nothing public happened yet).
- **Already published, binary is broken**: don't delete the release out from
  under anyone who already downloaded it. Instead:
  1. Edit the release and mark it a **pre-release**, or edit the title/notes to
     say clearly that it's broken and point at the next good version.
  2. Fix the issue, bump `package.json`, tag a new patch version, and publish
     that one as the new recommended release.
  3. Only delete a published release if it's actively harmful (e.g. leaked a
     secret) and even then, delete the tag too and say so in a follow-up release's
     notes so Homebrew/users relying on that tag aren't left with a dangling ref.
- **Tap is out of sync** (if it has been created): re-render the formula for the
  correct release (§4) and push that to the tap; there's no cache to bust.
