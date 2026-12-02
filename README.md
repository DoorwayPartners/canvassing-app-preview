# Canvassing App — preview (fake data only)

Unlisted web preview of the Canvassing App 3.0. **Everything in it is fake**: demo reps, made-up streets, DEMO packs, no real leads, no server.
The real server code runs inside the browser on a local fake database (Me › Reset preview data starts over).

- Live: https://doorwaypartners.github.io/canvassing-app-preview/  (noindex; not linked anywhere)
- Edit + deploy in one command: `bash tools/deploy.sh "what changed"`
- Roll back: `bash tools/rollback.sh <tag>` (tags look like `v3.0.0-<sha>`; `bash tools/rollback.sh --list`)
- Brand: edit `app/brand/brands.js` (one file), then deploy. Checks: `bash tools/ship.sh test`.
- CI (`.github/workflows/deploy.yml`): lint + real-data scan + all tests on every push; Pages deploys only if they all pass.
