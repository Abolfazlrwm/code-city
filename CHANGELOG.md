# Changelog

All notable changes to Code City. Versions follow [Semantic Versioning](https://semver.org/);
each release has full notes, screenshots and known limitations on
[GitHub Releases](https://github.com/Abolfazlrwm/code-city/releases).

## [Unreleased]

## [4.1.0] — 2026-12-16

- Search across repository names, descriptions, languages and localized category labels in any word order. Arabic and Persian keyboard variants and mixed digits match the same entry. No query goes to GitHub.
- Activating a shelf or a language now keeps keyboard focus on the button. Clear filters is available while results are still visible, restores the default sort and returns focus to search.
- The sort control fits narrow screens in both languages, including right-to-left layouts. Full complexity definitions are available on the card metrics.
- A repository atlas with skyline profiles derived from gallery data, a dated plate and import count, portrait camera composition and a scrollable compact cover.
- A bilingual, still-first screening room with two real recordings and a sampled-history animation. No autoplay or new media dependency. See the [asset register](docs/visual-assets.md).
- Cooler dusk fill, quieter showcase motion and a distance-filtered crown detail on the existing tower material. New desktop, mobile and social captures.

## [4.0.0] — 2026-12-10

- The repository form paints before Three.js downloads. The toolbar waits for its controllers; a failed renderer download offers a localized retry at the original address. The landing city uses measured heights on its first pass.
- The sample tour now has a working destination even before the featured index arrives. Correcting an invalid repository clears the old error and the input identifies its message for assistive technology.
- Cached imports and branch counts are tied to both blob and language. Oversized manifests skip source analysis. Repository visibility must be explicit and CI links are limited to credential-free web URLs.
- Added a repeatable Chromium / Firefox / WebKit first-visit check, interrupted-download recovery check, refreshed screenshots and a [presentation guide](docs/presentation.md). The release includes a recorded walkthrough.
- Graphs still describe sampled imports in JS/TS, Python, Go and C/C++. WebKit automation on Windows does not certify Safari on Apple hardware. See [performance observations](docs/performance.md) and [limitations](README.md#limitations).

## [3.1.0] — 2026-12-10

A polish release: the city stays in view around the interface, every screen passes an automated
accessibility audit, the first frame no longer blocks the page, and the repository gained a demo
animation and the usual community files.

### Added

- The city centres itself in the part of the map that panels leave free (side panel, Insights,
  the Architecture Explorer, the toolbar, docked panels and the phone sheet) and eases aside when
  one opens. Framing fits the city into that space; exports and videos stay centred.
- Escape on the map closes the open panel once nothing is selected.
- Home-screen icons and a web app manifest.
- `npm run audit:ui`: an accessibility and layout audit of 21 screens at four viewport sizes in
  both languages (axe-core WCAG 2.2 AA rules plus overflow, overlap, clipping and target-size
  checks); all 168 combinations pass.
- An 18-second demo of the real app in the README, a full Persian README, a contributing guide,
  security policy, code of conduct, this changelog, issue forms, a pull request checklist and a
  design note on framing (ADR 0014).

### Changed

- A new city's shaders compile in parallel before its first frame
  (`KHR_parallel_shader_compile`): Total Blocking Time on the start screen fell from 924 to 694 ms
  (median of three Lighthouse runs, hardware GPU; see `docs/performance.md`).
- Toolbar heights come from the resize observer, avoiding forced layouts.

### Fixed

- A feature whose code fails to download (a dropped connection, or files replaced by a new
  deployment) now says so and loads on the next try; before, its button did nothing until the
  page was reloaded.
- The overview keeps the tallest tower in the picture on cities with one dominant tower.
- On tablets the side panel no longer hides half of the city, and the tour frames its overview in
  the free part of the map.
- Switching language re-centres the city when the panels change sides; district labels, tour
  pins and markers follow the view as it shifts.
- On phones the sheet opens when a session starts and while the introduction explains its
  controls.
- The side panel scrolls back to its status card when progress or an error appears.
- Side and right panels end above docked panels, start below the real toolbar and sit beside each
  other on tablets.
- English descriptions inside the Persian interface keep their own alignment and ellipsis.
- Architecture, Quests, Commits and Photo mode open from time travel by returning to today.
- The embed badge is a real link and stays hidden until a city names it (no empty pill while
  loading).

### Accessibility

- Every pointer target is at least 24 × 24 CSS pixels (WCAG 2.5.8), including links, summaries,
  sliders, tour stops and timeline ticks.
- Featured cities, tour stops and the embed badge are named by their visible text; the badge says
  that it opens a new tab.
- Settings switches no longer carry a conflicting `aria-pressed`.
- The start screen input shows a focus ring, and its decorative background city is skipped by Tab.

## [3.0.0] — 2026-12-10

Architecture Explorer (layers, import cycles, coupled modules, hubs, hotspots, each with its
evidence), City Quests for onboarding, a living city that refreshes and shows what changed, a
commit timeline, exploring together through shared sessions, photo mode, dependency traffic,
embeds and per-city link previews. 572 tests.

## [2.0.0] — 2026-12-09

Cinematic landing and city (silhouettes, rooftops, street lamps, parks, landmarks), day/night
cycle and weather, five visual presets with persistent settings, City Insights, Guided Tour 2.0,
City Passport, 4K screenshots and README badges, and Discover with 12 frozen cities.

## [1.1.0] — 2026-12-09

Repository Atlas with real WebGL plates of the gallery cities, and evidence-backed guided tours.

## [1.0.0] — 2026-12-09

Static gallery snapshots (no GitHub requests), English and Persian (RTL) interface, phone layout,
keyboard shortcuts and a performance pass.

## [0.4.0] — 2026-12-09

City life (CI weather, fix fires, abandoned buildings, ruins), compare mode, City card PNG and
rotating video export.

## [0.3.0] — 2026-12-09

Time travel: replay a repository from its first commit with sampled history.

## [0.2.0] — 2026-12-09

The 3D city: treemap districts, instanced towers, dependency roads and windows lit by recent
commits.

## [0.1.0] — 2026-12-09

Project scaffold, CI and Pages deployment, and the GitHub client with caching and rate-limit
handling.

[Unreleased]: https://github.com/Abolfazlrwm/code-city/compare/v4.1.0...HEAD
[4.1.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v4.1.0
[4.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v4.0.0
[3.1.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v3.1.0
[3.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v3.0.0
[2.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v2.0.0
[1.1.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v1.1.0
[1.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v1.0.0
[0.4.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.4.0
[0.3.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.3.0
[0.2.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.2.0
[0.1.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.1.0
