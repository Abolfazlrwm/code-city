# ADR 0005 — Time travel from sampled snapshots

- **Status:** accepted
- **Date:** 2026-12-09

## Context

Time travel should replay a repository from its first commit to today: buildings appear, grow and
collapse. Reconstructing every commit is impossible within the API quota (large projects have tens
of thousands of commits), and the layout must not jump around while history plays.

## Decision

1. **Sample, don't replay every commit.** The first commit is the last entry on the last page of
   the commit list (1 request). Between it and the head we pick evenly spaced moments in time; each
   is resolved with `commits?until=<time>&per_page=1` (1 request) unless it falls inside the
   already-loaded page of recent commits (free). Quiet periods collapse into one snapshot. The tree
   of each sampled commit is fetched (1 request, cached forever by SHA).
2. **Budget:** 8 moments anonymously (at most 14 requests), 24 with a token (at most 46), fewer when
   the remaining quota is low, and none below 3 moments — then the UI explains why. History is
   loaded only when the visitor presses "Time travel".
3. **Stable ground plan:** the time-travel city is laid out over the union of every file that ever
   existed, each with its largest historical size as footprint. Nothing moves during playback;
   files that do not exist at the current moment are hidden, and so are folders without a
   standing building.
4. **Interpolation:** between two snapshots, line counts and presence are smoothstep-interpolated,
   so new files rise out of the ground and deleted files sink into it. Historical sizes are
   converted to lines with each file's own bytes-per-line ratio when its exact count is known
   today, otherwise with the language average.
5. **Playback:** a full replay takes 24 seconds at 1× (0.5×–4×), with a slider that has tick marks
   at the sampled moments and shows the date, file count and commit message.

## Consequences

- `expressjs/express` replays 24 moments from June 2009 to today for 45 requests with a token; a
  second replay of the same repository is almost free thanks to the SHA-addressed cache.
- Changes between two sampled moments are interpolated, not exact: a file created and deleted
  between samples never appears. More samples (a token) means a more faithful replay.
- History lookups are pinned to the head SHA the visitor loaded. During playback, deleted files
  leave ruins in the union layout. **Back to now** restores the original head model, so files
  that shrank do not inherit their largest historical size in today's skyline.

## Alternatives considered

- **Per-file history (`commits?path=`):** exact, but one request per file.
- **Replaying every commit's diff:** exact and smooth, but thousands of requests for most projects.
- **Re-laying out the city per snapshot:** always compact, but buildings would jump on every frame.
