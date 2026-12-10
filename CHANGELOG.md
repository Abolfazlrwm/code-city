# Changelog

All notable changes to Code City. Versions follow [Semantic Versioning](https://semver.org/);
each release has full notes, screenshots and known limitations on
[GitHub Releases](https://github.com/Abolfazlrwm/code-city/releases).

## [Unreleased]

### Added

- The city centres itself in the part of the map the panels leave free, and eases aside when
  Insights or the Architecture Explorer opens (desktop and tablet; exports stay centred).
- `npm run audit:ui`: an accessibility and layout audit of 21 screens in every viewport and both
  languages (axe-core WCAG 2.2 AA rules plus overflow, overlap, clipping and target-size checks).

### Fixed

- The overview keeps the tallest tower in the picture on cities with one dominant tower.
- On tablets the side panel no longer hides half of the city.
- The side panel scrolls back to its status card when progress or an error appears.
- On phones the sheet opens when a session starts, so its card is visible.
- Side and right panels end above docked panels (time bar, tour, quests, timeline), start below
  the real toolbar height and sit beside each other on tablets.
- English descriptions inside the Persian interface keep their own alignment and ellipsis.
- Architecture, Quests, Commits and Photo mode open from time travel by returning to today, as
  Insights already did.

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

[Unreleased]: https://github.com/Abolfazlrwm/code-city/compare/v3.0.0...HEAD
[3.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v3.0.0
[2.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v2.0.0
[1.1.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v1.1.0
[1.0.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v1.0.0
[0.4.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.4.0
[0.3.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.3.0
[0.2.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.2.0
[0.1.0]: https://github.com/Abolfazlrwm/code-city/releases/tag/v0.1.0
