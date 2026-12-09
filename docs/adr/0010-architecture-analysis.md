# 0010 · Architecture analysis from the import graph, with a provider seam for AI

**Status:** accepted (v3.0.0)

## Context

v3 adds an Architecture Explorer: layers, cycles, coupled modules, hubs, large and complex files,
duplicated structures, isolated code and change hotspots. The data behind it is what a city
already loads: today's file tree, exact line counts and resolved imports for an analyzed sample
(up to 600 files live, 2,000 in gallery snapshots), approximate branch counts, and sampled commit
activity. No AI model is available, and none may be pretended.

## Decision

- **One pure, deterministic function** (`analyzeArchitecture`, `src/analysis/architecture/`)
  turns that data into a report: coverage, modules, module links, layers, findings and per-file
  graph facts. It runs in the browser, needs no network and takes about 2 ms (Express) to
  300 ms (Go, 16.7k files) in Node.
- **Modules are folders**, chosen from the product code only: top-level folders, then any folder
  holding more than half of the code, any "container" (`packages/`, `src/`: several sub-folders and
  hardly any files of its own) holding a tenth, and folders whose only content is one sub-folder
  (`src` → `src/flask`). Tests, examples, playgrounds, benchmarks, fixtures, vendored code
  (`vendor/`, `third_party/`, `deps/`…) and repository tooling (top-level `scripts/`, `tools/`,
  `*.config.js`, `setup.py`…) are judged by their paths and kept out of layers, hubs and coupling.
- **Graph algorithms are iterative** (Tarjan's strongly connected components, condensation,
  longest-path layering, breadth-first reach), so deep graphs cannot overflow the stack.
- **Every finding carries evidence and a basis.** Files, an ordered chain (a concrete cycle or the
  deepest import chain, each step a real import), example links, metrics and caveats. `measured`
  findings state facts read from the data (a cycle exists, two files have the same blob, a file has
  N importers); `heuristic` ones rest on thresholds or estimates (what counts as a hotspot, parallel
  folders, isolated code, line counts estimated from size). Thresholds live in
  `ARCHITECTURE_RULES` and are shown next to the findings.
- **Caveats name the known blind spots**: sampled analysis, TypeScript type-only imports, Python
  imports inside functions, Go imports naming packages (linked to one representative file), C
  includes, commit messages classified as fixes by keywords, estimated line counts.
- **Coverage is part of the report**: analyzed vs. importable files per language family, code in
  languages without import support (Rust, Ruby, Java…), sampled commits, and whether real blob SHAs
  (needed for identical-file detection) and branch counts are present. Gallery snapshots carry
  placeholder SHAs, so identical files are only found in live cities.
- **Complexity is approximate and labelled so**: `countBranches` counts decision points (`if`,
  loops, `case`, `catch`, `&&`, `||`, `??`, ternaries; per-language rules) after removing comments
  and strings. It is a keyword scan, not a parser.
- **A provider seam for AI.** The explorer asks an `ArchitectureProvider` for a report;
  `localRulesProvider` (kind `local`, deterministic) is the only one registered. Each report names
  its provider and the interface shows it.

## Adding an AI provider later

1. Implement `ArchitectureProvider` with `kind: 'remote'` and `deterministic: false`.
2. Send a summary, not source code: the local report (modules, links, findings, metrics) plus the
   paths it mentions. Public repositories only; never send the visitor's GitHub token.
3. Return findings in the same shape. Model conclusions must use a new basis (for example
   `model`) and keep evidence that points at files and links from the local report, so the
   explorer can still show and verify it. Never relabel a model's opinion as `measured`.
4. Ask the visitor before the first request, show the provider's name on every finding, and keep
   the local rules as the fallback when the service is unavailable.

## Consequences

- Findings can be traced to files and links in the city and are covered by unit tests and by
  integration tests over real gallery snapshots (every chain step is a real import link).
- Repositories in languages without import extraction get size and activity findings only, and the
  explorer says why.
- The analysis is only as good as regex import extraction; type-only and lazy imports count as
  links, dynamic imports by computed names are missed.
