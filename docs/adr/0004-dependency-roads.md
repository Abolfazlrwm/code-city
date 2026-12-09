# ADR 0004 — Dependency roads from regex-extracted imports

- **Status:** accepted
- **Date:** 2026-12-09

## Context

Roads should show which files import which. There is no backend, the API quota is tiny, and
repositories mix languages. Real parsers (TypeScript compiler, tree-sitter grammars) would add
megabytes to the bundle and still need every file's contents.

## Decision

1. **Contents come from `raw.githubusercontent.com`**, which does not consume API quota, at the
   exact head commit. At most 600 files per city are downloaded (8 at a time), chosen
   import-capable and recently active first and round-robin across top-level folders so every
   neighborhood gets roads. Results (exact line count + imports) are cached per **blob SHA**, so a
   file is never downloaded again until it changes.
2. **Lightweight regex extraction** after stripping comments (string literals preserved):
   ES modules, re-exports, `require`, dynamic `import()`, Vue/Svelte script blocks; Python
   `import`/`from … import` with relative levels and parenthesised lists; C/C++ `#include "…"` and
   `<…>`; Go single and grouped imports.
3. **Resolution against the file list**, not the file system: extension and `index` probing,
   TypeScript's `.js` → `.ts` convention, `@/` aliases, workspace packages from `package.json`
   names, a dotted-module index for Python, nearest-path matching for C/C++ headers, and `go.mod`
   module paths for Go (including the `std` and `cmd` modules of the Go repository itself).
   Anything that does not resolve is third-party and draws no road.
4. **Hierarchical edge bundling** (Holten 2006) for drawing: a road climbs from the importer's roof
   through its district chain to the lowest common ancestor and down again, smoothed by a clamped
   cubic B-spline (bundling strength β = 0.85). Roads are additive light trails, cyan at the
   importer and amber at the imported file; at most 12,000 are drawn, preferring roads into the
   most-imported buildings. The selected building's roads are redrawn thick and on top.

## Consequences

- Measured on `vitejs/vite`: 600 analyzed files produce 1,634 roads; the most-imported file is
  `packages/vite/src/node/utils.ts` with 98 importers — a plausible "downtown".
- Regexes can be fooled by unusual syntax (imports built from template strings, macros, build-time
  path mapping beyond `@/`). Missed imports mean missing roads, never wrong buildings.
- For repositories with more than 600 eligible files, roads cover a sample; the summary says how
  many files were analyzed.
- The roads float above the rooftops ("skyways") because ground-level routes would be hidden by
  buildings and terraces.

## Alternatives considered

- **tree-sitter in WebAssembly:** accurate, but several MB of grammars and the same download cost.
- **GitHub's dependency graph API:** package-level only (manifests), not file-level, and needs auth.
- **Straight arcs between buildings:** simpler, but thousands of crossing arcs become noise;
  bundling turns them into readable highways between neighborhoods.
