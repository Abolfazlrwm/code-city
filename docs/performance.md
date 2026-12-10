# Performance: goals, method and measurements

## Goals for v3

1. The start screen is readable quickly, before the 3D stage is ready.
2. Heavy features (architecture explorer, quests, commit timeline, photo mode, sessions, exports,
   the Persian strings) load on first use, not at start-up.
3. Large repositories stay smooth: a building budget with aggregated blocks, instancing and
   on-demand rendering (ADR 0003), adaptive resolution and quality presets for phones (ADR 0007).
4. No GPU or memory growth when switching between cities; WebGL context loss recovers; browsers
   without WebGL get an explanation.
5. No improvement is claimed without a measurement taken the same way before and after.

## Method

`scripts/measure-load.mjs` loads a served production build in headless Chrome with a cold cache
per run and reports medians: JavaScript loaded before the landing city appears (uncompressed,
Resource Timing), first contentful paint, when the hero's headline was painted (Element Timing,
tagged by an init script so any build can be measured, v2 included), when a script could first
observe the hero, and when the background city has rendered.

v2.0.0 was built from its tag in a worktree with the same dependencies; both builds were served
by `vite preview` and measured alternately, three rounds of five loads each (n = 15 per build).

Environment: Windows 11 Pro (build 26300), Intel Core i5-1235U (12 threads), 15.7 GB RAM,
Chrome 158.0.8127.108 headless, **software WebGL (SwiftShader)**, Node 24.16, 2026-12-10. Software
rendering makes WebGL set-up and shader compilation far slower than on a real GPU, which
exaggerates absolute times; compare the two builds, not these numbers with a phone or a laptop
GPU.

## Results

| Median of 15 cold loads             | v2.0.0   | v3.0.0   | Change |
| ----------------------------------- | -------- | -------- | ------ |
| Hero headline painted               | 2,292 ms | 760 ms   | −67 %  |
| Hero observable by scripts          | 2,382 ms | 1,939 ms | −19 %  |
| Landing city rendered               | 5,178 ms | 4,974 ms | −4 %   |
| First contentful paint (boot shell) | 176 ms   | 244 ms   | +68 ms |
| JavaScript before the landing city  | 895 KiB  | 928 KiB  | +4 %   |

- **Where the time went** (CPU profile of the production build, navigation to hero): creating the
  WebGL context and its extensions (`getContext`, `getExtension`, `setSize`, about 0.5–0.7 s
  here) ran before the first paint, and the first frame compiled every shader program
  (`onFirstUse`, about 0.5 s) in the same frame as the hero's first paint.
- **What changed:** the interface is built and painted first and the 3D stage is created
  afterwards (`App.start()` after a paint), and the render loop starts only after the page has
  painted. The hero is visible about 1.5 s earlier here; the WebGL work still has to happen, so
  the landing city itself appears at about the same time.
- **Bundle:** the main chunk is 276 KB (85.5 KB gzip), down from 316 KB in v2 and 423 KB before
  the v3 performance pass, while v3 added the explorer, quests, timeline, photo mode, sessions,
  embeds and share pages, all loaded on first use. The Persian strings (75 KB) load only when
  Persian is used: JavaScript before the landing city fell from 999 KiB to 928 KiB with that
  change (measured the same way); English (56 KB) still loads at start-up. three.js is 601 KB
  (149 KB gzip) in its own cacheable chunk, as in v2.
- **First contentful paint** (the static boot screen) is 68 ms later in v3. The boot screen does
  not depend on any script; the render-blocking stylesheet is 3.5 KB larger (48.0 KB against
  44.5 KB) and more chunks are preloaded, but the cause was not investigated further.

## v3.1: shader warm-up

Lighthouse 12 (desktop preset, performance only) against `vite preview` of the production
build, headless Chrome 158 on the **hardware GPU** (ANGLE D3D11, Intel Iris Xe of the i5-1235U
above), three runs per build, alternating builds. The baseline is the same commit with the
warm-up call removed.

| Median of 3 runs     | Before   | After    | Change |
| -------------------- | -------- | -------- | ------ |
| Total Blocking Time  | 924 ms   | 694 ms   | −25 %  |
| Time to Interactive  | 1,699 ms | 1,520 ms | −11 %  |
| Longest task         | 609 ms   | 384 ms   | −37 %  |
| Performance score    | 72       | 74       | +2     |
| Largest Contentful P | 597 ms   | 635 ms   | +38 ms |

- **Where the time went:** the start screen's background city spent one 570–650 ms task on its
  first frame, mostly compiling and linking shader programs. Creating the WebGL context is a
  second long task (280–410 ms) that still runs after the first paint.
- **What changed:** a new city's shaders are compiled with `renderer.compileAsync`, which lets
  the browser compile them in parallel (`KHR_parallel_shader_compile`), and the stage holds back
  drawing until they are ready (giving up after 4 s); browsers without the extension compile on
  the first frame as before. The long task becomes two shorter ones
  (city construction ≈ 170–230 ms, first frame ≈ 175–195 ms); the WebGL context is now the
  longest task.
- Largest Contentful Paint (the hero headline) moved by less than its run-to-run variation, and
  first contentful paint by 17 ms (median 544 → 561 ms).
- On the deployed site the same Lighthouse version scores 100 for accessibility, best practices
  and SEO (desktop preset, 2026-12-10).

## Large repositories and stability

- **golang/go (16,779 files):** the gallery city opens in 2.8–4.2 s in the smoke test (SwiftShader,
  from navigation to the summary card). The whole analysis pipeline on it (model, layout, insights,
  architecture report, quests, tour, timeline) runs in about 0.5 s in Node (integration test).
- **Switching cities** (Express, Redis, Flask and Go, back and forth, 13 times): three.js resource
  counters stayed flat (at most 16 geometries, 4 textures and 15 shader programs).
- **JavaScript heap after forced garbage collection**, after each round of four cities: 40.3,
  40.6, 43.8, 44.1, 44.3, 44.4, 44.4, 44.5 and 44.2 MB over 36 city loads, a plateau rather than
  growth.
- **Context loss:** losing the WebGL context shows "Graphics paused"; restoring it hides the card
  and the city is drawn again (smoke test). A browser without WebGL gets "This browser cannot
  show 3D" instead of a blank page (smoke test).

## Not measured

- Real GPUs, phones and slow networks (no field data is collected; the site has no analytics).
- Frame rates during interaction on large cities beyond the dynamic-resolution behaviour
  described in ADR 0003.

## v4.0: cost of showing the first usable screen

The previous production HTML immediately referenced **958,158 bytes** of uncompressed JS (entry plus script preloads, including Three.js). The release candidate references **259,029 bytes**. The renderer and scene controllers are imported after the interface has painted. They still download to draw the city; this is not a reduction in the full scene payload.

`node scripts/measure-load.mjs http://127.0.0.1:4178/ 3`, production preview, cold browser contexts, Windows, Chrome 158, 1440 × 900, software WebGL. CPU: i5-1235U. Medians in milliseconds:

| Observation                                           | v3.1.0 | v4 candidate |
| ----------------------------------------------------- | -----: | -----------: |
| First contentful paint                                |  1,032 |          308 |
| Hero headline painted (Element Timing)                |  2,996 |        1,176 |
| Background snapshot downloaded + two animation frames |  4,979 |        5,878 |

Other processes shared the machine; these are observations, not a latency guarantee. In this run the form appeared earlier but the city milestone was **later**. That milestone is a browser-side proxy, not proof of a completed GPU frame. To reproduce the deterministic byte count, sum the decoded sizes of the entry script and the module preloads named in the built HTML (exclude CSS and maps).
