# ADR 0003 — Rendering strategy for 10k+ buildings

- **Status:** accepted
- **Date:** 2026-12-09

## Context

A city can contain tens of thousands of buildings that must stay smooth to orbit, hover and click,
including on laptops and phones. Buildings change over time (heights refine, time travel grows and
collapses them), and the scene is mostly static between interactions.

## Decision

1. **Instancing.** All buildings are one `InstancedMesh` of a unit box (base at y = 0), scaled and
   positioned per instance; all district platforms are a second one. The draw-call count is
   constant regardless of repository size. Colors are per-instance attributes.
2. **On-demand rendering.** The render loop only draws when the camera moved, something requested
   a frame, or an animation reports it is still running. Residual orbit inertia is flushed when
   auto-rotation stops, otherwise the camera drifts and keeps re-rendering. Measured on an idle
   city: 0 renders in 3 seconds.
3. **CPU picking with a spatial grid.** `InstancedMesh.raycast` tests every instance on every pointer
   move. Instead, building and platform boxes are bucketed into a uniform ground-plane grid and a
   ray walks only the cells it crosses (2D DDA), stopping at the first possible hit. Heights can be
   updated in place without rebuilding the grid. Picking runs at most once per frame.
4. **Cheap highlights.** Hover changes update a 3-float range of the instance color buffer
   (`addUpdateRange`) instead of re-uploading it; hover and selection outlines are separate
   `LineSegments` boxes.
5. **Caps and level of detail.** A building cap with per-folder aggregation bounds instance count
   (see ADR 0002); device pixel ratio is capped at 2; per-pixel effects (lit windows, weather) live
   in shaders whose cost scales with screen pixels, not with building count, and fade out with
   distance.

## Consequences

- `golang/go` (16,771 files) builds its scene in ~90 ms and renders the whole city with two
  instanced draw calls (plus hover/selection outlines when visible).
- Per-building geometry variety is limited to what a shader can express on a box (windows, cracks,
  glow) — acceptable for this metaphor.
- Picking is exact for boxes; decorations (fire, rubble) are not pickable on their own, which is
  intended.

## Alternatives considered

- **One mesh per building:** simple, but draw-call bound beyond ~2k buildings.
- **Merged static geometry:** one draw call too, but every height or color change rewrites a large
  vertex buffer.
- **GPU picking (ID render pass):** exact for any shape but costs an extra render and an
  asynchronous read-back; the grid is simpler and fast enough (1,000 picks over 30,000 boxes in
  well under the test budget).
- **WebGPU renderer:** promising, but WebGL 2 is still the universally available target.
