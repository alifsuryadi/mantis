# Disabled upstream workflows

GitHub only runs workflow files under `.github/workflows/`. These two are kept
here, unchanged from upstream ARTEX, so they do not run in the Telisik fork:

- `release.yml` publishes release archives and images to `ghcr.io/baarai/*`
  (the upstream registry) and creates GitHub release attestations.
- `bot.yml` is the upstream issue/PR triage bot, tied to the BaaRai account.

To use them again, adapt the registry, image names and account checks first,
then move the file back to `.github/workflows/`.
