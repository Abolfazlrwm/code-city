# Code City · شهر کد

> Every repository is a living city. Paste a public GitHub repository and explore it as an
> interactive 3D city: folders become districts, files become towers, imports become roads, recent
> commits light the windows and the latest CI run sets the weather.

[![Code City: a repository as a living 3D city](assets/screenshots/landing.webp)](https://abolfazlrwm.github.io/code-city/)

**[Live site](https://abolfazlrwm.github.io/code-city/)** ·
**[Discover 12 cities (no API requests)](https://abolfazlrwm.github.io/code-city/#/gallery)** ·
**[Take the Vite tour](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite/tour)** ·
[Releases](https://github.com/Abolfazlrwm/code-city/releases) ·
[Design notes](docs/README.md)

[![CI](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml)
[![Deploy](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**شهر کد:** نام یک مخزن عمومی گیت‌هاب را وارد کنید یا یکی از شهرهای آمادهٔ بخش «کشف شهرها» را باز
کنید. رابط کاربری کاملاً فارسی و راست‌به‌چپ است؛ با دکمهٔ **فارسی** زبان را عوض کنید.

## What it is

Code City is a browser-only product (no backend) that reads public data from the GitHub REST API
and draws it with Three.js. It is built to be read, not only admired: every figure on screen comes
from the repository's own tree, commits, sources and CI, and every rule behind a judgement is shown.

<!-- Reserved animated demo slot. Uncomment when assets/demo.gif is supplied:
![Code City demo](assets/demo.gif)
-->

## Features

### A living city (v2.0)

- **Cinematic landing** with a live gallery city turning behind the hero, a prominent repository
  input and featured cities that swap the background in place.
- **Architecture with variety**: tower silhouettes with setbacks and crowns, procedural windows that
  glow with recent commits, rooftop plant, aviation lights, street lamps, lane markings, trees,
  parks for documentation folders, plazas for test folders and named district landmarks.
- **Day, sunset and night**, or an automatic cycle: sky, fog, sun, lamps and windows follow one light.
- **Atmosphere**: fog, clouds, drifting motes, rain and lightning when CI fails, fire on files
  touched by repeated bug fixes, cracked abandoned buildings and ruins of deleted files.
- **Five presets** (Cinematic, Minimal, Cyberpunk, Realistic, Wireframe) plus settings for time of
  day, weather, windows, streets, atmosphere, district names, density, height scale, dependency
  roads, camera speed, graphics quality and reduced motion — all remembered locally.

![The same city in four presets](assets/screenshots/presets.webp)

### Insights you can check

- **City Insights panel**: files, folders, text lines, languages and size; language mix; rankings
  for tallest buildings, largest files, largest districts, most active files and neighborhoods,
  most connected buildings, dependency hotspots and most abandoned buildings; recent activity;
  and **project health** as six rule-based signals, each shown with its rule. Select any entry to
  fly to the building or district.
- **Guided tour 2.0**: an automatic, narrated flight through landmarks found in the data — overview,
  largest district, tallest tower, dependency hub, busiest file, bug-fix hotspot, most active
  neighborhood, a quiet corner and a health summary — with a route timeline, pause/resume,
  previous/next, a highlighted current building and "why it matters" for every stop. English and
  Persian. Nothing is invented: a stop without data is left out.

![City Insights next to the city](assets/screenshots/insights.webp)

![A tour stop at Vite's dependency hub](assets/screenshots/tour.webp)

### Share it

- **City Passport**: a 1200×630 card with the repository, owner, files, main language, largest
  district, tallest tower, most active file, a printed size classification (hamlet → megalopolis),
  health, survey date, commit and a picture of the city — download or copy it.
- **High-resolution screenshots** (up to 3840 px), a **rotating WebM** (MP4 on Safari),
  **shareable links**, copy to clipboard and native sharing on phones.
- **README badges**: a self-contained SVG and ready-to-paste Markdown or HTML that opens the live
  city. Example: `[![Explore vitejs/vite in Code City](code-city-vitejs-vite.svg)](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite)`

![A City Passport for golang/go](assets/screenshots/passport.webp)

### Discover

- **Twelve frozen cities** (React, Go, Django, Svelte, Gin, Vite, Redis, Flask, Express, Rails,
  curl, Tokio) that open with **zero** GitHub API requests, time travel included.
- Search, shelves (UI libraries, web frameworks, build tooling, databases, systems, languages),
  primary-language filters, featured picks, trending (highest recent commit pace) and sorting by
  stars, file count, complexity (import links per file) or activity (commits per week).
- Every card shows a plate rendered from the real WebGL view of that exact snapshot.

![Discover](assets/screenshots/discover.webp)

### Everything from v1

Time travel from the first commit, compare mode for two repositories, dependency roads from
regex-extracted imports (JS/TS, Python, C/C++, Go), activity windows, a rate-limit aware client
with a two-level cache and an optional in-memory token, file finder, keyboard control, English
and Persian with RTL, mobile sheets and a first-visit introduction.

![Persian, right-to-left](assets/screenshots/persian.webp)

![On a phone](assets/screenshots/mobile.webp)

## Run locally

Use **Node.js 24 LTS** and npm, and a browser with WebGL 2.

```bash
git clone https://github.com/Abolfazlrwm/code-city.git
cd code-city
npm ci
npm run dev        # http://localhost:5173
```

| Command                  | What it does                                                    |
| ------------------------ | --------------------------------------------------------------- |
| `npm run dev`            | Start the Vite dev server                                       |
| `npm run build`          | Production build into `dist/`                                   |
| `npm run preview`        | Serve the production build locally                              |
| `npm test`               | Run the Vitest unit tests                                       |
| `npm run lint`           | ESLint (typescript-eslint strict, type-checked rules)           |
| `npm run typecheck`      | TypeScript in strict mode, no emit                              |
| `npm run format:check`   | Prettier check                                                  |
| `npm run check`          | Everything CI runs, in order                                    |
| `npm run smoke -- <url>` | Browser smoke test of a running dev server or the deployed site |
| `npm run snapshot`       | Freeze repositories into gallery snapshots                      |
| `npm run atlas:plates`   | Render each gallery city's plate from the real WebGL view       |
| `npm run social:preview` | Render `public/social-preview.png` from a real city             |

### Maintaining the gallery

Snapshots are static files in `public/gallery/`, written by a Node script that runs the same
loaders as the browser. A token is optional but recommended (roughly 100–150 requests per
repository); it is read from the environment and never written anywhere.

```bash
export GITHUB_TOKEN=$(gh auth token)      # PowerShell: $env:GITHUB_TOKEN = gh auth token
npm run snapshot -- golang/go curl/curl   # freeze or refresh these repositories
npm run snapshot                          # only rebuild the index (no API requests)
npm run atlas:plates                      # with `npm run dev` running in another terminal
```

`scripts/gallery-catalog.json` holds the only editorial data — each city's shelf and whether it
is featured. Every number in the index is computed from the snapshot itself. The plate and social
preview renderers use an installed Chrome (`ATLAS_CHANNEL=msedge` for Edge), block GitHub requests
and capture the stored snapshot only.

## Controls

Drag to orbit, scroll or pinch to zoom, select a building to see its file (or a district to fly
over it). On a phone, **Details** opens the sheet without leaving the map.

| Keys                         | Action                                                          |
| ---------------------------- | --------------------------------------------------------------- |
| `/` · `F` · `G`              | Focus the repository input · find a file · open/close Discover  |
| `I` · `J` · `S`              | City insights · guided tour · settings                          |
| Arrow keys · `+` / `-` · `R` | Orbit/tilt · zoom · reset to the overview                       |
| `T`                          | Enter/leave time travel                                         |
| `Space` · `[` / `]`          | Play/pause · step through history or between tour stops         |
| `D` · `W` · `H`              | Toggle roads · toggle weather/fire effects · cycle height scale |
| `L` · `?` · `Esc`            | Switch language · list shortcuts (and replay the intro) · close |

Letter shortcuts leave text fields alone; buttons, sliders and dialogs keep their native keys.
Reduced motion (the system's or the one chosen in Settings) skips camera flights, stops ambient
animation and keeps the tour manual.

## Architecture

Everything runs in the browser; there is no server.

```
src/
  app/      controller, scene controller, router, loaders (repository, activity, analysis, CI)
  github/   REST client, tiered cache, typed errors, rate-limit parsing
  analysis/ regex import extraction, import resolution, dependency graph
  model/    city model, activity, age, insights, health rules, tour planning, classification
  layout/   nested squarified treemap, district terraces, road routing
  render/   stage, sky and weather, building shader, city dressing, atmosphere, looks, labels
  export/   City Passport, comparison card, README badge, video recorder (loaded on demand)
  snapshot/ snapshot format, gallery index, Discover filters and sorting
  ui/       landing, insights, tour, share sheet, settings, onboarding, Discover and dialogs
  i18n/     English and Persian strings, plural rules, Intl formatting
scripts/    snapshot freezer, plate and social-preview renderers, browser smoke test
```

Data flows one way: **GitHub → `RepoData` → `CityModel` → `CityLayout` → `CityView`**, and the
explanations are pure functions of the same data: `computeInsights` → Insights panel, `planTour` →
tour, `passportData` → passport. Design decisions are recorded in [`docs/`](docs/README.md):
[rate limits](docs/adr/0001-rate-limit-and-caching-strategy.md),
[layout](docs/adr/0002-city-layout-algorithm.md),
[rendering](docs/adr/0003-rendering-strategy.md),
[roads](docs/adr/0004-dependency-roads.md),
[time travel](docs/adr/0005-time-travel-sampling.md),
[snapshots](docs/adr/0006-gallery-snapshots.md),
[visual system](docs/adr/0007-visual-system.md),
[insights, health and tours](docs/adr/0008-insights-health-and-tours.md) and
[sharing and Discover](docs/adr/0009-sharing-and-discover.md).

## Performance notes

Measured in headless Chrome with software WebGL (SwiftShader) on a desktop CPU, so frame rates
are not representative of a real GPU; counts and CPU timings are.

- **`golang/go`, 16,774 files** (17,498 buildings with ruins, 1,933 districts): model 62 ms,
  layout 34 ms, scene 84 ms; **35 draw calls**, about 1.07 M triangles, 48 MB of JS heap; the
  gallery city appears in about 2.6 s from a local server including the 1.2 MB snapshot (about
  5–7 s from GitHub Pages in the same headless setup).
- **Phones**: a 12,000-building budget merges small files into blocks (6,117 of Go's files into
  619 blocks), the low-quality profile renders 14 draw calls without shadows at pixel ratio 1.
- **No GPU leaks**: switching between cities nine times keeps 16 geometries, 4 textures and
  15 shader programs alive.
- Every layer is instanced (buildings, districts, lamps, trees, rooftop plant); windows, cracks and
  night lighting are procedural and fade to an average below one pixel. The stage only redraws
  while something moves and lowers its resolution under sustained load.
- Insights rank 17k buildings in one pass (about 30 ms in Node) and are memoized per city.
- The share sheet, passport, card, badge and recorder load on demand (about 18 KB together);
  gallery plates are lazy-loaded WebP (about 60–80 KB each).
- A lost WebGL context (common on phones under memory pressure) pauses rendering with a notice and
  resumes when the browser restores it.

## Limitations

- Only **public** repositories; anonymous GitHub access allows **60 requests per hour** per IP
  (a cold city costs about 6 to appear and up to ~13 more for activity and CI). A token raises it to
  5,000 and is kept in memory only. Gallery cities need no requests at all.
- Activity is a **sample** (the last 100 commits compared as a whole; up to 9 inspected file by
  file anonymously, 35 with a token, 70 in gallery snapshots), so "most active", pace and fix pressure describe the recent window, not all history.
- Imports are read with regexes for JS/TS, Python, C/C++ and Go only; other languages get few or
  no roads, which also lowers their complexity and connection rankings.
- Line counts are exact only for analyzed files (up to 600 per live city, 2,000 per snapshot);
  the rest, including large data files such as JSON, are estimated from size and marked "≈".
- Health signals are rules of thumb over public data, not a verdict; time travel interpolates
  between sampled moments; gallery cities are frozen on their snapshot date.
- WebGL 2 is required. Culling is per instanced layer, not per building. Recorded WebM files have
  no duration metadata (a MediaRecorder limitation).
- README badges are static SVGs: regenerate them to update the numbers. The repository's GitHub
  social preview has to be uploaded manually (`public/social-preview.png`).

## Roadmap

| Shipped | Milestone                                                                               |
| ------- | --------------------------------------------------------------------------------------- |
| v0.1.0  | Scaffold and public GitHub client                                                       |
| v0.2.0  | Treemap, picking, dependency roads and activity windows                                 |
| v0.3.0  | Sampled time travel                                                                     |
| v0.4.0  | City life, twin cities, City card and video export                                      |
| v1.0.0  | Static gallery, English/Persian, keyboard and mobile controls, performance pass         |
| v1.1.0  | Repository atlas, real captured plates and evidence-backed guided tours                 |
| v2.0.0  | Cinematic city and landing, Insights, Tour 2.0, presets, passports and badges, Discover |

Possible next steps: import resolvers for more languages (Rust, Java, Ruby), per-district culling
for very large cities, and more gallery snapshots. Private repositories and a hosted token proxy
are deliberately out of scope.

## Record the demo GIF

Open a gallery city (for example
[Vite](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite)), choose **Passport &
share → Record a turn (WebM)**, download the clip to `.artifacts/demo.webm`, then convert it with
[FFmpeg](https://ffmpeg.org/download.html):

```powershell
New-Item -ItemType Directory -Force -Path assets | Out-Null
ffmpeg -i .artifacts/demo.webm -filter_complex "[0:v]fps=12,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" -loop 0 assets/demo.gif
```

Then uncomment the reserved demo line near the top of this README.

## Contributing

For a bug report, include a **public** repository or gallery link, your browser, and what you
expected. Never include a token. For a change, add a focused Vitest test where it fits, use a
Conventional Commit, and run `npm run check` (and `npm run smoke` for visible changes) before
opening a pull request. Build output stays out of git; gallery snapshots and plates are the
intentional exception.

## License

[MIT](LICENSE) © Abolfazl Ranjbaran — designed and built by
[Abolfazl Ranjbaran](https://github.com/Abolfazlrwm).
