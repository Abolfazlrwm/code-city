# 0008 · Insights, health signals and tours from evidence only

**Status:** accepted (v2.0.0)

## Context

v2 explains cities: an Insights panel with rankings and project health, and a narrated guided
tour. A product like this is tempting to fill with impressive-sounding conclusions. Code City only
sees what the GitHub API and the downloaded sources show, often sampled.

## Decision

- **One pure function computes the panel** (`computeInsights`, `src/model/insights.ts`): totals
  (files, folders, text lines, languages, size), language shares by lines, eight rankings (tallest,
  largest files, districts, active files, active neighborhoods, most connected, dependency hotspots,
  most abandoned), recent changes grouped by commit, and health signals. A ranking whose data has
  not arrived is `null` ("waiting"), never an empty list pretending to be a result.
- **Health is a set of rules, each shown with its threshold** (`HEALTH_RULES`): CI on the default
  branch passes; a commit within 90 days and not archived; at least 5 % of code files are tests
  (by folder or name); a README at the root; under 40 % of at least 10 sampled commits are fixes;
  at most 75 % of files untouched for a year. A signal without data is "unknown" and not counted.
  The panel says "rules of thumb over public data, not a verdict".
- **Lockfiles are left out of activity**, unknown formats are not ranked by line estimates, and
  estimated values carry "≈".
- **The tour is planned from the same data** (`planTour`, `src/model/tour.ts`): overview, largest
  district, tallest tower, dependency hub, busiest file, bug-fix hotspot, most active neighborhood,
  a quiet corner and the health summary. A place that wins twice is visited once with both facts;
  deleted files are never visited; a stop without data is left out.
- **Narration states the evidence and a general reason** (`tourNarration.ts`). "Why it matters"
  lines are general engineering truths ("a change here can reach every file that imports it"),
  never claims about a specific repository's architecture.
- **City classification is a printed rule**: hamlet < 50 files ≤ village < 250 ≤ town < 1,000 ≤
  city < 5,000 ≤ metropolis < 20,000 ≤ megalopolis. It describes size, not quality.

## Consequences

- Every number on the panel, the tour and the passport can be traced to loaded data and is
  covered by unit tests with fixtures.
- Ranking uses a one-pass top-k selection and the result is memoized per city until its data
  changes (about 30 ms for 16.7k files in Node).
- Import-based measures (connections, hotspots, coupling) only cover JS/TS, Python, C/C++ and Go;
  cities in other languages honestly show few links.
