# Code City · شهر کد

> Type a public GitHub repository and walk through it as an interactive 3D city.

![Code City demo](assets/demo.gif)

<!-- The demo GIF (assets/demo.gif) is recorded separately and will be added soon. -->

**Live demo:** https://abolfazlrwm.github.io/code-city/

[![CI](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml)
[![Deploy](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## What it is

Code City turns a repository into a city: every folder becomes a neighborhood, every file a
building. It runs entirely in your browser — there is no backend — and reads public data from the
GitHub REST API.

## Features

Code City is being built in public, phase by phase (see the [roadmap](#roadmap)).

- [x] Paste `owner/name`, any github.com URL (deep links are fine) or an SSH remote
- [x] Repository summary: file count, Linguist-colored language breakdown, stars
- [x] Rate-limit aware GitHub client: live quota pill, plain-language errors with reset time
- [x] Two-level cache (memory + localStorage); SHA-addressed data is cached forever
- [x] Optional personal access token, kept in memory only
- [x] Shareable links: `#/repo/owner/name`
- [x] 3D city: folders become terraced neighborhoods (nested squarified treemap), files become
      buildings colored by language; height follows lines of code (√, linear or log scale)
- [x] Hover any building for path, size, lines and last change; click to fly to it and open it on
      GitHub; click a district to zoom into it
- [x] Smooth on 10k+ files: instanced rendering, on-demand frames, grid picking, building cap
- [x] Dependency roads: imports extracted with lightweight regexes (JS/TS, Python, C/C++, Go),
      resolved to files (aliases, workspace packages, Python modules, go.mod) and drawn as bundled
      light trails; select a building to highlight its own imports and importers
- [x] Glowing windows: recently and frequently changed files are lit, forgotten files go dark
- [x] Exact line counts for up to 600 files per city (downloaded from raw.githubusercontent.com,
      which does not use API quota, and cached per blob SHA)
- [x] Time travel: replay the city from its first commit — buildings rise, grow and sink as
      files are created, change and get deleted; play/pause, 0.5×–4× speed and a history slider
- [x] City life: the weather follows the latest CI run (sunny = passing, storm with rain and
      lightning = failing, clouds = running, starry night = no CI); fires burn on files touched by
      repeated bug-fix commits; buildings unchanged for over a year look abandoned and cracked;
      deleted files leave ruins
- [x] Compare mode: two repositories side by side on one stage (same height scale, a river
      between them) with a comparison table — shareable as `#/compare/owner/repo/owner/repo`
- [x] City card: a 1200×630 PNG with stats and awards (tallest tower, biggest district, ghost-town
      score, hottest spot, busiest crossroads…), downloadable or copyable
- [x] Video export: record one turn around the city as WebM (MP4 on Safari) with MediaRecorder
- [x] Gallery: six famous repositories (express, flask, gin, redis, vite and react) frozen into
      static JSON snapshots — they open instantly with **zero** API requests, time travel
      included, so the demo works even when the hourly quota is gone (`#/gallery`)
- [ ] Persian + English UI, mobile layout, keyboard shortcuts

## Run locally

Requirements: Node.js 22.12+ (CI uses Node 24) and npm.

```bash
git clone https://github.com/Abolfazlrwm/code-city.git
cd code-city
npm install
npm run dev        # http://localhost:5173
```

| Command                | What it does                                          |
| ---------------------- | ----------------------------------------------------- |
| `npm run dev`          | Start the Vite dev server                             |
| `npm run build`        | Production build into `dist/`                         |
| `npm run preview`      | Serve the production build locally                    |
| `npm test`             | Run the Vitest unit tests                             |
| `npm run lint`         | ESLint (typescript-eslint strict, type-checked rules) |
| `npm run typecheck`    | TypeScript in strict mode, no emit                    |
| `npm run format:check` | Prettier check                                        |
| `npm run check`        | Everything CI runs, in order                          |
| `npm run snapshot`     | Freeze repositories into gallery snapshots (below)    |

### Refreshing the gallery

Gallery cities are static files in `public/gallery/`, written by a Node script that runs the same
loaders as the browser. A token is optional but strongly recommended (about 130 requests per
repository); it is read from the environment and never written anywhere.

```bash
export GITHUB_TOKEN=$(gh auth token)      # PowerShell: $env:GITHUB_TOKEN = gh auth token
npm run snapshot -- expressjs/express pallets/flask
npm run snapshot                          # only rebuild public/gallery/index.json
```

## Architecture

Everything runs in the browser; there is no server.

```
src/
  app/      application controller, scene controller, router, repository/activity loaders
  github/   REST client, tiered cache, typed errors, rate-limit parsing, response mappers
  analysis/ regex import extraction, import resolution, dependency graph
  model/    file tree, city model (buildings, metrics, aggregation), languages, activity, glow
  layout/   squarified treemap, nested city layout (districts, streets, lots), road routing
  export/   City card (2D canvas) and video recording (MediaRecorder)
  snapshot/ gallery snapshot format (compact, versioned JSON) and gallery index
  render/   Three.js stage, instanced city view, camera rig, grid-accelerated picking
  ui/       DOM helper and widgets (cards, tooltip, token dialog, quota pill, error messages)
  i18n/     string tables, plural rules and Intl formatting
  util/     formatting, deterministic PRNG, semaphore
scripts/
  snapshot.ts  Node script that freezes repositories into public/gallery/
```

Data flows one way: **GitHub → `RepoData` → `CityModel` → `CityLayout` → `CityView`**. The
model decides what a building is (file or merged block, lines, footprint), the layout decides
where it stands, and the view only draws. Design decisions are recorded in [`docs/`](docs/README.md):
[rate limits and caching](docs/adr/0001-rate-limit-and-caching-strategy.md),
[layout algorithm](docs/adr/0002-city-layout-algorithm.md),
[rendering strategy](docs/adr/0003-rendering-strategy.md),
[dependency roads](docs/adr/0004-dependency-roads.md),
[time travel](docs/adr/0005-time-travel-sampling.md) and
[gallery snapshots](docs/adr/0006-gallery-snapshots.md).

## Performance notes

- Measured on `golang/go` (16,771 files): building the model takes ~100 ms, the layout ~80 ms and
  the scene ~90 ms on a desktop browser. Open DevTools → Performance to see the `codecity:*` marks.
- The whole city is drawn with two instanced draw calls; idle cities render **no** frames.
- Picking uses a ground-plane grid instead of testing every instance per pointer move.
- More than 30,000 buildings (12,000 on touch devices) are capped by merging each folder's
  smallest files into a block.
- Windows, cracks and burning floors are procedural (a fragment shader), so they cost screen pixels
  rather than geometry, and they fade to an average at a distance instead of shimmering.
- Rain, flames and stars animate on the GPU; the render loop only runs continuously while
  something moves (storm, clouds, fire) and everything is frozen for `prefers-reduced-motion`.
- All dependency roads are a single draw call; at most 12,000 are drawn.
- Gallery snapshots store each path once, front-coded: the biggest one (React: 7,300 files and
  5,700 roads) is 1 MB, about 340 KB gzipped, and opens in about 1.5 s from a cold page load.

## Limitations

- Only **public** repositories are supported.
- Anonymous GitHub API access is limited to **60 requests per hour per IP address** (shared with
  everything else on that IP). A cold city costs about 6 requests to appear and up to ~13 more for
  activity and CI in the background; cached repositories cost little or nothing. Add a token for
  5,000 requests per hour.
- GitHub truncates recursive trees for very large repositories (~100k entries); the app says so
  when it happens.
- Commit activity is a sample: the last 100 commits are compared as a whole, and only the newest
  few (plus some bug-fix commits) are inspected file by file — 6 + 3 anonymously, 20 + 15 with a
  token. "Last change" is stated as a bound when a file was not in the sample.
- Import extraction is regex-based: unusual syntax can hide an import (a missing road, never a
  wrong one). Repositories with more than 600 eligible source files get roads for a sample.
- Time travel samples 8 moments of history anonymously (24 with a token) and interpolates in
  between, so short-lived files that came and went between two samples never appear.
- Compare mode samples half the usual commit activity per city so both fit the quota; time travel
  is available for single cities only.
- Recorded WebM files carry no duration metadata (a MediaRecorder limitation), so some players
  cannot seek in them; Safari records MP4 instead.
- Gallery cities are frozen on the date shown on their card; "Build it live" loads today's
  version from GitHub (with the usual API cost).
- City life is approximate by design: "abandoned" means identical to the tree from the first day
  of the month a year ago; ruins cover files deleted since then (or during time travel); fires
  need two sampled bug-fix commits ("fix"/"bug" in the message); the weather reflects the head
  commit's checks, falling back to the latest workflow runs on the branch.

## Roadmap

1. Scaffold (Vite, TypeScript, Three.js, lint/test/CI)
2. GitHub client with caching and rate-limit handling
3. City layout and rendering
4. Dependency roads and glowing windows from commit activity
5. Time travel through the commit history
6. City life: weather from CI, fires, abandoned buildings and ruins
7. Compare mode, shareable City card PNG and WebM export
8. Gallery of precomputed famous repositories
9. Polish: loading/error states, mobile, shortcuts, accessibility, Persian + English UI

## Contributing

Issues and pull requests are welcome. Please run `npm run check` before opening a PR.

## License

[MIT](LICENSE) © Abolfazl Ranjbaran
