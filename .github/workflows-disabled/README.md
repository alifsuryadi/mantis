# Disabled upstream workflows

GitHub only runs workflow files under `.github/workflows/`. This one is kept
here, unchanged from upstream ARTEX, so it does not run in the Mantis fork:

- `bot.yml` is the upstream issue/PR triage bot, tied to the BaaRai account.

The upstream `release.yml` was adapted for Mantis (images under
`ghcr.io/alifsuryadi`) and moved back to `.github/workflows/`.
