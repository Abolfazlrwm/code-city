# Code City 3.0 · audit and plan

Written before the v3 work started, against the published v2.0.0 (`4e26b18`). It records what was
found, what is built first, and what is deliberately left out.

## Audit of v2.0.0

- **Size:** 98 source files (20.6k lines) and 52 test files (420 tests, all passing).
- **Architecture:** one-way data flow (GitHub → `RepoData` → `CityModel` → `CityLayout` → `CityView`)
  with pure, tested explainers (`computeInsights`, `planTour`, `passportData`). Exports are lazy chunks.
- **Debt:**
  1. `src/app/app.ts` is a 2,166-line controller. New features must live in their own modules behind
     narrow interfaces and load on demand, instead of growing it.
  2. The main chunk (316 KB, plus 600 KB of three.js) carries every v2 panel at start-up.
  3. Per-commit file lists are fetched for live cities but discarded after aggregation, and gallery
     snapshots do not store them, so any commit timeline must say which commits it really saw.
  4. Source analysis covers a sample (up to 600 files live, 2,000 in snapshots). Architecture findings
     must state their coverage.
  5. Some legacy CSS is defined twice (gallery rules from v1 and v2).
- **Already in place to build on:** conditional requests (`If-None-Match`, a 304 costs no quota),
  history samples with full trees (exact diffs by blob SHA), WebGL context-loss recovery, a browser
  smoke test.

### Baseline load (v2.0.0)

`scripts/measure-load.mjs` against `vite preview` of the production build, headless Chrome with
software WebGL (SwiftShader), median of five cold loads on the development machine:

| JS transferred | First contentful paint | Hero visible | Landing city rendered |
| -------------- | ---------------------- | ------------ | --------------------- |
| 895 KB         | 228 ms                 | 2,765 ms     | 6,368 ms              |

The boot screen paints quickly; the hero waits for the whole application, including the WebGL
stage, to be constructed.

## Priorities

1. **Architecture intelligence (highest value).** A deterministic analysis of the dependency graph and
   history — cycles (strongly connected components), layers, coupled modules, hubs with transitive
   reach, large files, identical files (same blob SHA), isolated modules, change hotspots — with
   evidence, coverage, and "measured" vs "heuristic" labels. An `ArchitectureProvider` interface so
   an AI provider can be added later; none is called or simulated.
2. **Architecture Explorer.** A 2D view linked to the city: findings, a treemap with colour modes
   (language, size, complexity, activity, layer), a module dependency graph and a searchable folder
   tree. Selection syncs both ways.
3. **City Quests.** Onboarding challenges generated from the same analysis, checked against what the
   visitor actually selects, with hints and explanations.
4. **Living city.** On-demand refresh with conditional requests and a visible cost, highlighted
   changes since the last load, a commit timeline from data actually fetched, and comparing two
   moments of the sampled history with a before/after transition.
5. **3D and photo mode.** Dependency traffic flowing along the roads, district identities, photo mode
   (camera presets, resolution, hidden UI, captioned exports) and shareable camera links.
6. **Collaboration foundation.** A session protocol (presence, follow, synchronized camera, shared
   bookmarks and annotations) over a transport interface. GitHub Pages has no backend, so the shipped
   transport is local (BroadcastChannel: tabs and windows of one browser), plus a small reference
   WebSocket relay for self-hosting. Nothing is presented as online multiplayer unless it is.
7. **Sharing.** Embed mode for other websites, camera in share links, repository and analysis date on
   every export.
8. **Engineering.** Profile the slow first paint before optimizing it, lazy-load heavy panels, more
   tests (integration over real snapshots, empty and malformed repositories, rate limits, WebGL loss).

## Deferred on purpose

- A hosted multiplayer service (needs a server, authentication and moderation).
- Calling an AI model: no provider, key handling or privacy review exists yet.
- Depth of field and screen-space reflections: costly post-processing for a modest gain.
- Per-repository Open Graph images: a static site cannot render them on request.

## Outcome at release

Built as planned: priorities 1–8 (ADRs [0010](adr/0010-architecture-analysis.md) to
[0013](adr/0013-photos-sharing-and-embeds.md), measurements in [performance](performance.md)).
Changed from the plan: gallery cities do get their own Open Graph previews, rendered at build
time as static share pages; live repositories keep the generic one. Still deferred: a hosted
multiplayer service, calls to an AI model, depth of field and screen-space reflections.
