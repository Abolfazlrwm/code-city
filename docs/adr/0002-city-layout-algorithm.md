# ADR 0002 — City layout: nested squarified treemap

- **Status:** accepted
- **Date:** 2026-12-09

## Context

Every folder must read as a neighborhood and every file as a building, for repositories from a
handful of files to tens of thousands. The layout has to be:

- **hierarchical** — a folder's buildings stay together, nested folders sit inside their parent;
- **readable** — lots close to square, so buildings do not become slivers;
- **fast** — well under a frame budget's worth of seconds for 10k+ files, on the main thread;
- **deterministic** — the same repository always produces the same city (shareable links);
- **stable under refinement** — exact line counts arrive after the first render (and time travel
  replays history), so the ground plan must not jump around when heights change.

## Decision

1. **Squarified treemap** (Bruls, Huizing & van Wijk, 2000) applied recursively: each folder's
   rectangle is split among its files and sub-folders. Items are placed largest-first; ties keep
   input order so the result is deterministic. The implementation is iterative and O(n log n).
2. **Streets via padded areas.** A folder's area is `(√(sum of children) + 2·padding)²`, so the
   street around its contents is budgeted bottom-up and deep folders are never squeezed to zero.
3. **Terraces.** Each nesting level stands on a platform `plinthHeight` thick, so the hierarchy is
   visible from any angle (as in Wettel & Lanza's CodeCity).
4. **Footprint from blob size only:** `2 + 2.2·√(estimated lines)`, where lines are estimated from
   bytes. Height uses the best known line count (estimated first, exact later), so refining counts
   only changes heights. Buildings keep a 14 % margin on each side of their lot.
5. **Absolute height scale.** Height is `0.8 + 1.1·√lines` by default (`linear` and `log` are
   selectable). The scale does not depend on the repository, so two cities can be compared side by
   side. Binary files are capped low, like warehouses.
6. **Collapse single-child folder chains** (`src/main/java/com/acme` becomes one district) — they
   add platforms without information.
7. **Cap the number of buildings** (30,000 on desktop, 12,000 on touch devices): above the cap, each
   folder's smallest files merge into one "block" building. A single size-sorted pass stops
   as soon as the model fits. If even the number of leaf folders exceeds the budget, parent
   folders become the buckets. Paths of merged files still resolve to their blocks.

## Consequences

- Measured on `golang/go` (16,771 files): model 102 ms, layout 77 ms. The layout unit tests check
  the paper's worked example, area proportionality, gap-free non-overlapping tiling, nesting,
  containment, elevation, determinism and a 10k-file time budget.
- Like any treemap, a large change in one file's size can reshuffle its siblings. Time travel
  therefore lays out the union of all files with their maximum historical size.
- Footprints say "how big is the file" and heights say "how many lines": a tall slim tower is a
  long file with short lines, a squat wide one is the opposite (or a binary).

## Alternatives considered

- **Slice-and-dice treemap:** simpler and order-preserving, but produces extreme aspect ratios.
- **Rectangle packing** (the original CodeCity): compact and pretty, but slower and less stable.
- **Voronoi treemaps:** beautiful organic districts, far too slow for 10k+ cells in the browser.
- **Force-directed placement:** non-deterministic and unstable between visits.
