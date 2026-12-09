# Code City · شهر کد

> Type a public GitHub repository and walk through it as an interactive 3D city.

[![Code City: the repository atlas in Persian](assets/atlas-preview.webp)](https://abolfazlrwm.github.io/code-city/)

<!-- Reserved animated demo slot. Uncomment when assets/demo.gif is supplied:
![Code City demo](assets/demo.gif)
-->

**[Live demo](https://abolfazlrwm.github.io/code-city/)** ·
**[Gallery (no API requests)](https://abolfazlrwm.github.io/code-city/#/gallery)** ·
**[Take the Express tour](https://abolfazlrwm.github.io/code-city/#/gallery/expressjs/express/tour)** ·
[Releases](https://github.com/Abolfazlrwm/code-city/releases)

**شهر کد:** نام یک مخزن عمومی گیت‌هاب را وارد کنید یا یکی از شهرهای آمادهٔ گالری را باز کنید.
با دکمهٔ **فارسی** زبان را عوض کنید؛ شهر، دوربین و توکنِ درون حافظه حفظ می‌شوند.

[![CI](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml)
[![Deploy](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## What it is

Code City turns a repository into a city: every folder becomes a neighborhood, every file a
building. It runs entirely in your browser — there is no backend — and reads public data from the
GitHub REST API.

## Features

Available in **v1.1**:

- [x] Repository atlas: preview the six frozen cities with genuine render plates or filter the
      collection by name and language. Each captured view is identified by its source commit.
- [x] Guided landmark tours: visit a city's leading towers, import hubs, fix hotspots and busiest
      district. Each stop explains its evidence; a file with multiple awards gets one stop.
      The camera tests sight lines before flying in. Step manually or choose autoplay, then exit
      to the camera view you started from.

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
- [x] English and Persian UI, live language switching, RTL, Persian digits and dates
- [x] Mobile details sheet; keyboard camera, replay controls and path-based file finder;
      localized loading/errors, reduced-motion support and WebGL troubleshooting

## Run locally

Use **Node.js 24 LTS** and npm (the version tested by CI), and a browser with WebGL 2 enabled.

```bash
git clone https://github.com/Abolfazlrwm/code-city.git
cd code-city
npm ci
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

### Capturing atlas plates

With `npm run dev` running locally, use `npm run atlas:plates` in a second terminal. The
maintainer tool uses an installed Chrome (or set `ATLAS_CHANNEL=msedge` for Edge) through
Playwright. It blocks GitHub requests, checks each snapshot's head SHA, and captures the
current geometry, activity and CI light in reduced-motion mode, with roads hidden so the
architecture is legible. It packs up to six views into one WebP; new or refreshed entries
use their computed skyline until a matching plate is captured. There is no Playwright code
in the deployed app and no browser download needed to build it.

## Controls

Drag to orbit, scroll or pinch to zoom. Hover a building to read its path and last known change;
click/tap to focus. On a phone, **Details** opens the sheet without leaving the map. **Find a file**
provides a searchable keyboard alternative to picking buildings with a pointer.

Choose **Guided tour** (or **تور راهنما**). A numbered pin identifies each stop. **Previous** /
**Next** work without autoplay; dragging the camera pauses autoplay, as does leaving the tab.
A gallery tour can be shared directly as `#/gallery/owner/repo/tour` and costs no API quota.
For a live city, wait until its activity and analysis have finished before starting the tour.

| Keys                         | Action                                                            |
| ---------------------------- | ----------------------------------------------------------------- |
| `/` · `F` · `G`              | Focus the repository input · find a file · open/close the gallery |
| Arrow keys · `+` / `-` · `R` | Orbit/tilt · zoom · reset to the overview                         |
| `T` · `J`                    | Enter/leave time travel · enter/leave the landmark tour           |
| `Space` · `[` / `]`          | Play/pause · step through history or between tour stops           |
| `D` · `W` · `H`              | Toggle roads · toggle weather/fire effects · cycle height scale   |
| `L` · `?` · `Esc`            | Switch language · list shortcuts · close/deselect                 |

Letter shortcuts leave text entry alone; buttons, sliders and dialogs keep their native keys.
Reduced motion skips camera flights and starts history paused. Tours start in manual mode for everyone.

## Record the demo GIF

1. Open the [Express gallery city](https://abolfazlrwm.github.io/code-city/#/gallery/expressjs/express)
   in desktop Chrome or Edge. No token is needed. Press **R** outside the input to frame the city;
   turn roads or effects off if you want a quieter shot.
2. In the project folder, create `.artifacts` and `assets` if needed. Click **Record video**,
   let the camera complete its ten-second turn, then use **Download WEBM** in the preview. Use
   **Save link as…** to save the clip as `.artifacts/demo.webm`. Only the 3D canvas is recorded,
   not the surrounding controls. If the browser records MP4, use that extension instead.
3. With [FFmpeg](https://ffmpeg.org/download.html#build-windows) on your PATH, run this in
   PowerShell from the project folder. It makes a 720-pixel-wide looping GIF at 12 frames/s,
   using a palette generated from the clip:

   ```powershell
   New-Item -ItemType Directory -Force -Path assets | Out-Null
   ffmpeg -i .artifacts/demo.webm -filter_complex "[0:v]fps=12,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" -loop 0 assets/demo.gif
   ```

4. Open `assets/demo.gif` to check it. Uncomment the reserved animated-demo line at the top of
   this README and commit the GIF and README when ready. Until then the atlas poster is shown
   instead of a broken image. The recording stays in the ignored `.artifacts` folder.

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
- Buildings and district platforms use two instanced draws. Roads and optional effects add a
  bounded number of draws. When nothing is moving or dirty, the stage does not redraw.
- Picking uses a ground-plane grid instead of testing every instance per pointer move.
- More than 30,000 buildings (12,000 on touch devices) are capped by merging each folder's
  smallest files into a block. When there are more leaf folders than lots, parent folders share blocks.
- Windows, cracks and burning floors are procedural (a fragment shader), so they cost screen pixels
  rather than geometry, and they fade to an average at a distance instead of shimmering.
- Rain, flames and stars animate on the GPU; the render loop only runs continuously while
  something moves (storm, clouds, fire) and everything is frozen for `prefers-reduced-motion`.
- The background road network uses one draw call and a fixed vertex buffer, capped at 12,000
  edges. Zoom changes its draw range, not its topology. In a local headless Chrome check with
  12,000 synthetic files and 12,000 edges, the overview drew 900 roads in a six-draw scene;
  zooming in revealed over 9,000 roads. Selection still uses the full resolved graph.
  This is a draw-count check, not a frame-rate guarantee for every GPU.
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
- Import extraction and resolution are heuristics: dynamic imports, custom aliases, generated
  code and similarly named modules can produce missing or extra roads. Repositories with more
  than 600 eligible source files get roads for a sample. Exact counts are physical source lines
  (including comments and blanks); other heights use byte-size estimates.
- Time travel samples 8 moments of history anonymously (24 with a token) and interpolates in
  between, so short-lived files that came and went between two samples never appear.
- Compare mode samples half the usual commit activity per city so both fit the quota; time travel
  is available for single cities only.
- Recorded WebM files carry no duration metadata (a MediaRecorder limitation), so some players
  cannot seek in them; Safari records MP4 instead.
- Gallery cities are frozen on the date shown on their card; "Build it live" loads today's
  version from GitHub (with the usual API cost).
- City life is approximate by design: "abandoned" means the blob matches the year-old tree
  probe (relative to the loaded head), not proof it was never changed and reverted; ruins cover files deleted since then (or during time travel); fires
  need two sampled bug-fix commits ("fix"/"bug" in the message); the weather reflects the head
  commit's checks, falling back to the latest workflow runs on the branch.

## Roadmap

| Shipped | Milestone                                                                       |
| ------- | ------------------------------------------------------------------------------- |
| v0.1.0  | Scaffold and public GitHub client                                               |
| v0.2.0  | Treemap, picking, dependency roads and activity windows                         |
| v0.3.0  | Sampled time travel                                                             |
| v0.4.0  | City life, twin cities, City card and video export                              |
| v1.0.0  | Static gallery, English/Persian, keyboard and mobile controls, performance pass |
| v1.1.0  | Repository atlas, real captured plates and evidence-backed guided tours         |

Possible next steps: additional import resolvers and more gallery snapshots. Private-repository
support and a hosted token proxy are deliberately out of scope.

## Contributing

For a bug report, include a **public** repository or gallery link, browser version, and what you
expected. Never include a token. For a change, add a focused Vitest regression test where
applicable, use a Conventional Commit, and run `npm run check` before opening the pull request.
Keep generated build output out of git; gallery snapshots are the intentional exception for data,
not a deployment artifact.

## License

[MIT](LICENSE) © Abolfazl Ranjbaran
