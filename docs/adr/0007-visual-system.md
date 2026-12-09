# 0007 · One visual system: looks, light and quality

**Status:** accepted (v2.0.0)

## Context

v1 drew every city the same way: one palette, a fixed sky, weather from CI. v2 adds a day/night
cycle, architectural variety, street furniture, atmosphere and five visual presets, and it has to
stay smooth on phones and on repositories with 10k+ files.

## Decision

- **A `Look` is plain data** (`src/render/look.ts`): palette, time of day, weather mode, windows,
  street furniture, atmosphere, district names, density, camera speed, quality and motion. It is
  sanitized when read from `localStorage`, so an old or edited preference can never break a load.
- **Presets set only artistic choices.** Cinematic, Minimal, Cyberpunk, Realistic and Wireframe
  change palette, time of day, weather, windows, streets and atmosphere. Device choices (quality,
  density, camera speed, motion) and information choices (district names) stay with the visitor,
  and a preset is recognized again when its artistic values match.
- **Light is composed, not swapped** (`src/render/sky.ts`, `weather.ts`): time of day × CI weather ×
  palette yields one `Light` that the sky, fog, sun, lamps and windows all follow. The automatic
  cycle advances in steps (4 Hz), so a resting scene does not redraw every frame.
- **Architecture stays instanced.** Tower silhouettes (setbacks, crowns) come from a two-tier
  geometry and per-instance attributes in the building shader; windows, cracks and night lighting
  are procedural and fade to an average below one pixel (a shader-level LOD). Lamps, trees, rooftop
  plant and aviation lights are instanced or point sprites (`cityDressing.ts`).
- **Quality profiles** (low / medium / high, or automatic by device) cap the pixel ratio and choose
  shadow-map size, particles and clouds. Under sustained load the stage lowers its resolution and
  raises it again when frames are fast.
- **Motion is one decision.** `motion.ts` combines the visitor's setting with the system preference;
  the scene, the camera rig and the stylesheet (`html[data-motion]`) all read it.

## Consequences

- A city costs about 35 draw calls on desktop high quality (14 on the phone profile) regardless of
  its size; triangles scale with buildings (about 1.07 M for `golang/go`).
- Every visual is reversible at runtime; only density rebuilds the city.
- Per-instance frustum culling is not done: each layer is one instanced draw that the GPU clips.
  At these draw counts that is cheaper than culling on the CPU, but very large cities still pay
  vertex cost for off-screen buildings.
