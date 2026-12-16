# Code City · شهر کد

> Explore a public GitHub repository as a living 3D city: folders become districts, files become towers, imports become roads, recent
> commits light the windows and the latest CI run sets the weather.

[![Code City: a repository as a living 3D city](assets/screenshots/landing.webp)](https://abolfazlrwm.github.io/code-city/)

**[Live site](https://abolfazlrwm.github.io/code-city/)** ·
**[Discover 12 cities (no API requests)](https://abolfazlrwm.github.io/code-city/#/gallery)** ·
**[Take the Vite tour](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite/tour)** ·
[Releases](https://github.com/Abolfazlrwm/code-city/releases) ·
[Design notes](docs/README.md) ·
[فارسی](README.fa.md)

[![CI](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml)
[![Deploy](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**شهر کد:** نام یک مخزن عمومی گیت‌هاب را وارد کنید یا یکی از شهرهای آمادهٔ بخش «کشف شهرها» را باز
کنید. رابط کاربری کاملاً فارسی و راست‌به‌چپ است؛ با دکمهٔ **فارسی** زبان را عوض کنید.
[راهنمای کامل فارسی](README.fa.md)

**In one minute:** [open the saved Vite tour](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite/tour),
find the largest building, then inspect the dependency hub and its source paths.
A saved city describes a dated snapshot, not necessarily today's default branch.
No WebGL 2? [Watch the recorded walkthrough](https://github.com/Abolfazlrwm/code-city/releases/download/v4.0.0/code-city-4-walkthrough.webm) instead.

## What it is

Code City is a browser-only product (no backend) that reads public data from the GitHub REST API
and draws it with Three.js. It is built to be read, not only admired: every figure on screen comes
from the repository's own tree, commits, sources and CI, and every rule behind a judgement is shown.

![Code City in 18 seconds: the start screen, Vite's city, Insights flying to its most connected file with the import roads lit, the Architecture Explorer and time travel from 2020 to today](assets/demo.webp)

**Screening room:** On the [start screen](https://abolfazlrwm.github.io/code-city/), choose **Watch the films** for a silent [night orbit](https://abolfazlrwm.github.io/code-city/media/atlas/orbit.mp4), a [one-minute walkthrough](https://abolfazlrwm.github.io/code-city/media/atlas/walk.mp4) from public repo to Passport, or an interactive still/animation of sampled history. No recording is requested until you open it and press play. The foreground skyline profiles are derived from the selected snapshots, not stock illustrations. [Media and capture notes](docs/visual-assets.md).

**Present it:** [ten-stop demo guide](docs/presentation.md) · [download the 25-second walkthrough](https://github.com/Abolfazlrwm/code-city/releases/download/v4.0.0/code-city-4-walkthrough.webm). For a first visit, **Try a sample tour** opens a dated city without a token or GitHub quota.

## Features

**Version 4.0** separates the usable landing form from the 3D download. If the renderer download is interrupted, retry opens the original city URL. Source analysis now follows both the blob and its language, so a rename cannot carry TypeScript imports into a Rust file. The [three-engine launch check](scripts/launch-check.mjs) covers the tour, Insights, a Persian reload and an actual PNG download.

### New in v3.0: understand it, watch it change, explore it together

- **Architecture Explorer** (`A`): layers, import cycles, coupled modules, dependency hubs, large
  and complex files, identical files, isolated code and change hotspots. Every finding names the
  files involved, says why it matters, shows its evidence (metrics, the actual import chain or
  cycle) and whether it is **measured** or **heuristic**. Four views connected to the 3D city in
  both directions: findings, a city map with lenses (language, size, complexity, change activity,
  layers, importers), a module dependency graph and the folder tree, with search and filters. The analysis is
  deterministic rules running in your browser; **no AI model is called**, and a provider interface
  is ready for one ([ADR 0010](docs/adr/0010-architecture-analysis.md)).
- **City Quests** (`Q`): onboarding challenges built from the same analysis (the tallest tower, the
  busiest crossing, the biggest district, where the work happens, a circular dependency, an
  isolated module, the deepest import chain), answered by selecting buildings, with hints,
  "show me" and an explanation of why each answer matters.
- **A living city**: refresh a live city on demand (one request when nothing changed), watch new
  buildings rise and changed ones resize, see what changed (commits, files, import links) lit in
  the city; a **commit timeline** (`C`) of the commits actually fetched, replayable on the city;
  and in time travel, **two moments compared** with change colours and a before/after transition
  ([ADR 0012](docs/adr/0012-living-city.md)).
- **Explore together** (`M`): share a session link, see where the others look (a marker on the
  file they selected, their district), follow someone's camera or **guide** the group, and share
  saved views and notes. Out of the box a session connects tabs and windows of one browser; across
  devices it needs a relay you run (`npm run relay`). No hosted service is pretended
  ([ADR 0011](docs/adr/0011-shared-sessions.md)).
- **Photo mode** (`P`): five camera presets, light, 1080p to 4K and square output, captioned
  exports and links to the exact view. **Dependency traffic** flows along the roads.
- **Embeds and link previews**: `?embed` puts an interactive city on any website (iframe code in
  the share sheet); gallery cities are shared through pages with their own previews; every export
  (photo, screenshot, video, passport, comparison card, badge, embed) names the repository and the
  date of its data ([ADR 0013](docs/adr/0013-photos-sharing-and-embeds.md)).
- **A faster start**: the interface paints before the WebGL stage is built, and heavy features and
  the Persian strings load on first use. The hero appears in 760 ms instead of 2.3 s in the
  measured setup ([performance](docs/performance.md)).

![The Architecture Explorer on Flask: an import cycle of 20 files, measured](assets/screenshots/architecture.webp)

![City Quests on Express: the tallest tower, with the answer lit](assets/screenshots/quests.webp)

![The commit timeline on Vite: one commit's files lit in the city](assets/screenshots/commit-timeline.webp)

![Svelte between two moments of its history: added, removed, grew, shrank](assets/screenshots/compare-moments.webp)

![Exploring Express together: Ben's marker on lib/application.js, a shared view and a note](assets/screenshots/together.webp)

![Photo mode over golang/go, aerial preset](assets/screenshots/photo-mode.webp)

![Redis embedded in a blog post, with its repository and snapshot date](assets/screenshots/embed.webp)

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
- Try `python flask` or `flask python`. Every word must match the same city, but the order
  and spacing do not matter. You can combine names, descriptions, languages and the category
  shown in your interface: `وب python` in Persian finds Django and Flask. Search stays local.
- Shelves (UI libraries, web frameworks, build tooling, databases, systems, languages),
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
| `npm run audit:ui`       | Accessibility and layout audit of every screen (see below)      |
| `npm run snapshot`       | Freeze repositories into gallery snapshots                      |
| `npm run atlas:plates`   | Render each gallery city's plate from the real WebGL view       |
| `npm run social:preview` | Render `public/social-preview.png` from a real city             |
| `npm run share:pages`    | Render the gallery's share pages and link-preview cards         |
| `npm run relay`          | Run the reference session relay (port 8787) for other devices   |

### Maintaining the gallery

Snapshots are static files in `public/gallery/`, written by a Node script that runs the same
loaders as the browser. A token is optional but recommended (roughly 100–150 requests per
repository); it is read from the environment and never written anywhere.

```bash
export GITHUB_TOKEN=$(gh auth token)      # PowerShell: $env:GITHUB_TOKEN = gh auth token
npm run snapshot -- golang/go curl/curl   # freeze or refresh these repositories
npm run snapshot                          # only rebuild the index (no API requests)
npm run atlas:plates                      # with `npm run dev` running in another terminal
npm run share:pages                       # link previews for the gallery cities (same)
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
| `A` · `Q` · `C`              | Architecture Explorer · City Quests · commit timeline           |
| `P` · `M`                    | Photo mode · explore together                                   |
| `L` · `?` · `Esc`            | Switch language · list shortcuts (and replay the intro) · close |

Letter shortcuts leave text fields alone; buttons, sliders and dialogs keep their native keys.
Reduced motion (the system's or the one chosen in Settings) skips camera flights, stops ambient
animation and keeps the tour manual.

## Accessibility

- **Keyboard:** every feature has a button and a shortcut, and the file finder (`F`) selects any
  building by its path. Dialogs and panels take focus when they open and give it back when they
  close.
- **Screen readers:** the map is announced as an image named after the city. Loading progress,
  selections, tour narration and quest feedback are live regions, and controls are named by their
  visible text. Insights, the Architecture Explorer and the finder give text access to what the 3D
  view shows.
- **Vision and motion:** a visible focus ring, text contrast at WCAG AA, pointer targets of at
  least 24 × 24 CSS pixels and a reduced-motion mode. The city keeps itself centred in the part of
  the map that panels leave free.
- **Languages:** English (left to right) and Persian (right to left), with localised numbers and
  dates.

`npm run audit:ui -- [url] [viewports] [languages]` checks 21 screens, from the start screen to
the embed, with [axe-core](https://github.com/dequelabs/axe-core) (WCAG 2.0, 2.1 and 2.2 A/AA
rules) and with layout checks axe does not make: horizontal overflow, controls pushed off screen,
overlapping panels, clipped text and target size. It runs at four sizes (1440 × 900, 1280 × 720,
an 820 × 1180 tablet and a 390 × 844 phone) in both languages and exits non-zero on any finding;
reports and screenshots go to `.artifacts/audit/`. All 168 combinations pass. Automated checks do
not replace testing with real screen readers, which has not been done yet.

## Architecture

Everything runs in the browser; there is no server.

```
src/
  app/       controller, scene controller, router, loaders, and thin controls that load each
             v3 feature on first use (explorer, quests, timeline, photo, session)
  github/    REST client, tiered cache, typed errors, rate-limit parsing
  analysis/  regex import extraction, import resolution, dependency graph, branch counts
    architecture/  graph algorithms, modules, findings and rules, provider interface, cache
  explorer/  Architecture Explorer: findings, city map lenses, module graph, folder tree
  quests/    quest planning and checking, quest panel
  timeline/  commit timeline model and panel
  collab/    session protocol, transports (BroadcastChannel, WebSocket relay), client, card
  photo/     camera presets and the photo bar
  model/     city model, activity, age, insights, health, tours, refresh diff, moments compared
  layout/    nested squarified treemap, district terraces, road routing
  render/    stage, sky and weather, building shader, roads and traffic, dressing, labels
  export/    passport, comparison card, badge and embed code, captions, video recorder
  snapshot/  snapshot format, gallery index, Discover filters and sorting
  ui/        landing, insights, tour, share sheet, settings, onboarding, Discover and dialogs
  i18n/      English (bundled) and Persian (loaded when used) strings, plural rules, Intl
  integration/  the whole analysis pipeline on real snapshots
scripts/     snapshot freezer, plate, social-preview and share-page renderers, session relay,
             load measurement, browser smoke test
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
[insights, health and tours](docs/adr/0008-insights-health-and-tours.md),
[sharing and Discover](docs/adr/0009-sharing-and-discover.md),
[architecture analysis](docs/adr/0010-architecture-analysis.md),
[shared sessions](docs/adr/0011-shared-sessions.md),
[the living city](docs/adr/0012-living-city.md) and
[photos, sharing and embeds](docs/adr/0013-photos-sharing-and-embeds.md).

## Performance notes

Measured in headless Chrome with software WebGL (SwiftShader) on a laptop CPU, so frame rates
are not representative of a real GPU; counts and CPU timings are. Method, environment and the
full comparison with v2.0.0 are in [docs/performance.md](docs/performance.md).

| Median of 15 cold loads of the start page | v2.0.0   | v3.0.0   |
| ----------------------------------------- | -------- | -------- |
| Hero headline painted                     | 2,292 ms | 760 ms   |
| Landing city rendered                     | 5,178 ms | 4,974 ms |
| JavaScript before the landing city        | 895 KiB  | 928 KiB  |

- **`golang/go`, 16,774 files** (17,498 buildings with ruins, 1,933 districts): model 62 ms,
  layout 34 ms, scene 84 ms; **35 draw calls**, about 1.07 M triangles, 48 MB of JS heap; the
  gallery city appears in about 2.6 s from a local server including the 1.2 MB snapshot (about
  5–7 s from GitHub Pages in the same headless setup).
- **Phones**: a 12,000-building budget merges small files into blocks (6,117 of Go's files into
  619 blocks), the low-quality profile renders 14 draw calls without shadows at pixel ratio 1.
- **No leaks when switching cities**: thirteen switches between Express, Redis, Flask and Go keep
  at most 16 geometries, 4 textures and 15 shader programs alive, and the JavaScript heap after
  garbage collection levels off at about 44 MB over 36 city loads.
- Every layer is instanced (buildings, districts, lamps, trees, rooftop plant); windows, cracks and
  night lighting are procedural and fade to an average below one pixel. The stage only redraws
  while something moves and lowers its resolution under sustained load.
- Insights rank 17k buildings in one pass (about 30 ms in Node) and are memoized per city.
- The share sheet, passport, card, badge, captions and recorder load on demand (about 21 KB
  together), as do the explorer, quests, timeline, photo mode and sessions (about 98 KB of
  JavaScript and 24 KB of styles) and the Persian strings (75 KB); gallery plates are lazy-loaded
  WebP (about 60–80 KB each).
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
- **Architecture findings** rest on the regex import graph of an analysed sample and on stated
  thresholds; "heuristic" findings are judgement calls, labelled as such. No AI model is used.
- **Sessions** connect tabs and windows of one browser unless you run a relay; the reference relay
  is not hosted by this project, keeps nothing, and its operator can read what passes through it.
  Views and notes last as long as someone is in the session.
- The **commit timeline** shows file lists only for sampled commits; refresh diffs compare import
  links only for files analysed both times; sizes between two moments are estimates.
- Link previews show the city for **gallery** cities only; live repositories get the site's
  generic preview (a per-repository image would need a server). Embedded live cities spend each
  visitor's own GitHub quota.
- Photo mode has no depth of field and the city has no reflections: both were judged too costly
  for phones.

## Roadmap

| Shipped | Milestone                                                                                 |
| ------- | ----------------------------------------------------------------------------------------- |
| v0.1.0  | Scaffold and public GitHub client                                                         |
| v0.2.0  | Treemap, picking, dependency roads and activity windows                                   |
| v0.3.0  | Sampled time travel                                                                       |
| v0.4.0  | City life, twin cities, City card and video export                                        |
| v1.0.0  | Static gallery, English/Persian, keyboard and mobile controls, performance pass           |
| v1.1.0  | Repository atlas, real captured plates and evidence-backed guided tours                   |
| v2.0.0  | Cinematic city and landing, Insights, Tour 2.0, presets, passports and badges, Discover   |
| v3.0.0  | Architecture Explorer, City Quests, living city, sessions, photo mode, embeds, previews   |
| v3.1.0  | Framing around the interface, WCAG 2.2 AA audit, parallel shader compile, README demo     |
| v4.0.0  | Shell-first startup, language-aware source cache, cross-engine launch checks and demo kit |
| v4.1.0  | Bilingual gallery search, keyboard filters, responsive sorting and screening room         |

Possible next steps: import resolvers for more languages (Rust, Java, Ruby, C#), an optional AI
provider behind the architecture provider interface (with explicit consent and key handling), a
hosted session relay, testing with real screen readers (NVDA, VoiceOver), per-district culling
for very large cities, offline gallery cities through a service worker, and more gallery
snapshots. Private repositories and a hosted token proxy are deliberately out of scope.

## The demo animation

`assets/demo.webp` was captured from the real app on the dev server (Vite's gallery snapshot, no
GitHub requests): a scripted browser session stepped the 3D stage 1/10 s per frame, so the clip is
smooth even under software rendering, and the frames were encoded as an animated WebP (800 px,
10 fps). To show your own recording instead, open a gallery city (for example
[Vite](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite)), choose **Passport &
share → Record a turn (WebM)**, download the clip to `.artifacts/demo.webm`, convert it with
[FFmpeg](https://ffmpeg.org/download.html) and point the image near the top of this README at it:

```powershell
ffmpeg -i .artifacts/demo.webm -filter_complex "[0:v]fps=12,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" -loop 0 assets/demo.gif
```

## Contributing

For a bug report, include a **public** repository or gallery link, your browser, and what you
expected. Never include a token. For a change, add a focused Vitest test where it fits, use a
Conventional Commit, and run `npm run check` (and `npm run smoke` for visible changes) before
opening a pull request. Build output stays out of git; gallery snapshots and plates are the
intentional exception.

## License

[MIT](LICENSE) © Abolfazl Ranjbaran — designed and built by
[Abolfazl Ranjbaran](https://github.com/Abolfazlrwm).
