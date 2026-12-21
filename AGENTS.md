# Notes for AI agents

## Releases
- Release notes MUST be written in English (both the versioned release and the "latest" release).
- Publishing flow: commit to `main`, push, then `gh release create <version> --target main --latest`. The release workflow (.github/workflows/release.yml) builds module.zip, fills the `#{...}#` placeholders in module.json, updates the "latest" release, and publishes to the Foundry package manager.
- The git remote URL embeds an expired token; push with `git -c credential.helper= -c credential.helper="!gh auth git-credential" push https://github.com/FR4NC35CO/fantastic-depths-dm-screen.git main`.
- module.json keeps tokenized placeholders (`#{VERSION}#`, `#{MANIFEST}#`, `#{DOWNLOAD}#`) on purpose — do NOT replace them with real values in the repo.
- Always keep `DEVLOG.md` (Italian design/progress log) up to date: update it during each work session and ALWAYS before creating a release. It is a LOCAL-ONLY file (gitignored) — never commit or push it.
- ALWAYS ask the user before any git commit or push to GitHub — no autonomous commits.
- After a release, bump the INSTALLED module.json `version` to the next `X.Y.Z-dev` (e.g. released 1.4.5 → installed `1.4.6-dev`) so Foundry never offers an update that would wipe local dev files. Foundry deletes the whole module folder on update.

## Metric conversion (scripts/metric-converter.mjs)
- Only `system.movement.modes.N.base` is converted; turn/round/day/run are derived by the system's prepareMovementRates.
- Always read system data via `doc.toObject().system` — deepClone of data-model instances shares state with the live document and the payload silently loses changes.
- `verifyModesApplied` retries docs whose modes update was silently dropped by the batch.

## Test environment
- Installed module mirror: `C:\Users\Francesco\AppData\Local\FoundryVTT\Data\modules\fantastic-depths-dm-screen` — sync edited files there for in-game testing.
- Setting hints in Foundry v13 render as plain text: no HTML tags in lang strings.
