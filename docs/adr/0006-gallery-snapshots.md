# ADR 0006 — A gallery of static city snapshots

- **Status:** accepted
- **Date:** 2026-12-09

## Context

The live demo must work for every visitor, including the ones whose IP address has already used
its 60 anonymous GitHub API requests this hour (a shared office or a conference Wi-Fi uses them up
quickly). There is no backend to proxy or cache GitHub, and the project should not ship a token.

## Decision

1. **Precompute, ship as static files.** `npm run snapshot -- owner/name …` runs the same loaders
   as the browser (repository, activity, source analysis, CI, history) in Node — the TypeScript
   sources run directly through Node's type stripping, so there is no second implementation — and
   writes `public/gallery/<owner>__<name>.json` plus `public/gallery/index.json`. Vite copies them
   into the site; opening a gallery city costs **zero** API requests.
2. **Snapshot = the inputs of a city, not its geometry.** A snapshot stores what the loaders
   return: the tree, languages, exact line counts and import edges, sampled activity, the age
   comparison, CI status and the sampled history. The browser rebuilds model, layout and scene
   with the normal code path, so gallery cities get every feature (time travel, City card, video)
   and stay correct when rendering changes.
3. **Compact, versioned format.** Every path is stored once, front-coded (each path keeps only
   what differs from the previous one), and referenced by index everywhere else; history is stored
   as the changes between consecutive moments. A `v` field versions the format and
   `readSnapshot` validates the JSON before use. The React snapshot (7,300 files plus 10,800
   historical paths) takes 1 MB, about 340 KB gzipped on the wire.
4. **Richer than a live load.** Generated with a token, snapshots sample 40 recent and 30 bug-fix
   commits, analyze up to 2,000 files and keep 24 moments of history.
5. **An index for the page.** The gallery page only downloads `index.json` (stats, top languages,
   CI state and a 28-tower skyline per city, ~2 KB gzipped) and fetches a snapshot when a card is
   opened.

## Consequences

- The gallery always works, offline from GitHub, and is the suggested way out of a rate-limit
  error.
- Snapshots are frozen: the date is shown on every card and city, and "Build it live" loads
  today's version from GitHub.
- Refreshing the gallery is a manual `npm run snapshot` with a token (about 130 API requests per
  repository); the JSON is marked `linguist-generated` so it stays out of diffs and language
  statistics.

## Alternatives considered

- **Screenshots or videos only:** cheap, but nothing to explore.
- **Serialized geometry (instance buffers):** larger, and it would freeze rendering decisions into
  the data.
- **A scheduled CI job refreshing snapshots:** possible later; it needs a token secret and creates
  churn in the repository, so refreshing stays a deliberate, reviewed change for now.
