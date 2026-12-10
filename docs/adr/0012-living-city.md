# 0012 · The living city: refresh, changes, commit timeline and moments compared

**Status:** accepted (v3.0.0)

## Context

v3 asks for a city that lives: refresh on demand, highlight what changed, animate new and deleted
files, show changed dependency roads, a visual commit timeline, two snapshots compared and a
before/after transition. Anonymous visitors have 60 GitHub API requests per hour, gallery cities
must stay free of API calls, and no commit or activity may be invented.

## Decision

- **Refresh is explicit and priced.** The Refresh action (live cities only; gallery snapshots are
  frozen and offer "Build it live") marks cached responses for revalidation and asks GitHub for
  the latest commits page: one request when nothing changed (with a token, an unchanged ETag
  answers 304 and costs no quota). The timeline panel reports when it checked and how many
  requests it used.
- **A moved head rebuilds through the cache.** Unchanged trees and source analyses come from the
  cache; the city is rebuilt, new buildings rise from the ground and changed ones grow or shrink
  to their new height (`growIn`, skipped with reduced motion), ruins stay ruins.
- **Changes are computed, not guessed** (`diffCities`): new commits (the earlier head located in
  the latest list, or "more than 100 commits" said plainly), files added, removed and modified by
  blob SHA, and import links added or removed, counted only where the importing file was
  analysed both times (analysis samples differ between loads). "Show changes" lights the added
  and modified buildings and draws the added links as highlighted routes; removed links are
  counted, since their roads no longer exist.
- **The commit timeline shows what was fetched** (`buildTimeline`): sampled commits with their
  file lists, plus, for live cities, the other recent commits without files, drawn differently
  and labelled "not sampled". Fix commits are recognised by keywords in their messages, which is
  stated. Positions are three quarters by order (busy days do not pile up) and a quarter by time
  (quiet weeks still show). Playing the timeline lights each commit's files in the city. Gallery
  snapshots store their sampled commits since v3 (all twelve were regenerated on 2026-12-09).
- **Two moments compared** (time travel): history samples carry full trees, so each building is
  classified between two sampled moments as added, removed, grew, shrank or unchanged (sizes are
  estimated from bytes; a change smaller than 3 lines or 5 %, whichever is larger, counts as
  unchanged), coloured by change, with
  totals, and a before/after transition replays the growth (instant with reduced motion).

## Consequences

- Every number on the timeline and in the change report can be traced to responses GitHub sent;
  the interface says how much of the history was sampled.
- A refresh of an unchanged city costs one anonymous request; a changed one costs what the new
  tree and analysis need, minus what the cache already holds.
- Limits: file lists exist only for sampled commits; links are compared only for files analysed
  both times; sizes between moments are estimates; more than 100 new commits are summarised,
  not listed one by one.
