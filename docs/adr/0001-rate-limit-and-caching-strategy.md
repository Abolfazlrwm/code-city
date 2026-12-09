# ADR 0001 — GitHub rate-limit and caching strategy

- **Status:** accepted
- **Date:** 2026-12-09

## Context

Code City has no backend. Everything comes from the public GitHub REST API, called directly
from the visitor's browser:

- Anonymous requests are limited to **60 per hour per IP address**, shared with every other
  anonymous GitHub client on that IP. With a personal access token the limit is 5,000/hour.
- GitHub also enforces _secondary_ rate limits against bursts of concurrent requests.
- `api.github.com` supports CORS. We verified (December 2026) that it allows the `Authorization`,
  `If-None-Match` and `X-GitHub-Api-Version` request headers and exposes `ETag`, `Link`,
  `Retry-After` and `X-RateLimit-*` response headers. An anonymous `GET` with only an `Accept`
  header is a CORS "simple" request and needs no preflight.
- We measured that an **anonymous** conditional request (`If-None-Match` with the previous ETag)
  returned `200` and still decremented `X-RateLimit-Remaining`, so ETag revalidation does not
  save anonymous quota (GitHub documents free `304`s for authenticated requests only).
- `raw.githubusercontent.com` serves file contents with `Access-Control-Allow-Origin: *` and is not
  counted against the API quota.

A city needs the repository metadata, the head commit, the full file tree, language statistics,
and later commit activity, history samples and CI status. Naively that is hundreds of requests.

## Decision

1. **Budget every feature in requests.** The basic city costs 4 requests on a cold cache
   (repository, first commit page, recursive tree, languages). Each later feature documents its own
   small, bounded budget and degrades instead of failing when the budget is not available.
2. **Cache by content address.** Git objects addressed by SHA never change, so trees (and later
   per-blob analysis and commit details) are cached _forever_. Only moving pointers have TTLs:
   repository metadata 10 min, commit pages 5 min, languages 24 h.
3. **Two-level cache.** An in-memory LRU (400 entries) in front of `localStorage`, under a versioned
   namespace (`codecity:v1:`). Trees are stored column-oriented with 12-character blob SHAs to
   fit the ~5 MB storage budget; entries above 1.5 M characters stay in memory only. When a write
   hits the quota, the oldest 30 % of our entries are evicted and the write is retried once.
   Corrupt entries are dropped silently.
4. **Never persist anything sensitive.** The optional token lives only in the client's memory
   (cleared on reload, never logged, never in the URL). Private repositories are refused, and the
   refusal happens before any of their data could be written to storage.
5. **Know the quota, then respect it.** Every response updates the known rate limit from its
   headers; the free `/rate_limit` endpoint is queried when a token is set or cleared. The home screen and gallery never need it. Once
   the quota is known to be exhausted, requests fail fast (no wasted round trip) and expired cache
   entries are served instead when available (stale-while-error).
6. **Be gentle.** At most 4 concurrent API requests; identical in-flight requests are shared.
   Anonymous requests send only `Accept` so they stay preflight-free; with a token we also send
   `If-None-Match` because authenticated `304`s are free.
7. **Read file contents from `raw.githubusercontent.com`** (8 concurrent downloads), keyed by commit
   SHA, and cache only the derived numbers, never the contents.
8. **Explain limits in plain language.** Failures are classified (`rate-limited`,
   `secondary-rate-limit`, `not-found`, `bad-token`, …) and shown with the reset time (relative and
   clock time) and concrete alternatives: open cached cities, add a memory-only token, or browse
   the precomputed gallery.

## Consequences

- Reopening a repository within its TTL costs no requests; reopening after the TTL costs at most the
  metadata and commit page, because the tree is immutable.
- Very large repositories (roughly 15–20 k files and up) are cached in memory only, so a reload
  costs their tree request again.
- Cached data can be up to one TTL old; the UI says when data came from cache or is stale.
- Visitors on a shared IP (offices, universities, VPNs) may find the anonymous quota already
  spent; the token dialog and the gallery exist for exactly that case.

## Alternatives considered

- **A proxy backend holding a server-side token.** Removes the 60/hour ceiling but requires hosting,
  abuse protection and custody of a secret. Rejected: the project is deliberately backend-free.
- **GraphQL API.** Could fetch more per request, but requires authentication for every call.
- **IndexedDB instead of localStorage.** More capacity, more complexity; localStorage is enough for
  the derived data we keep. Revisit if large repositories become the common case.
- **Relying on ETags.** Useful only with a token (see measurement above), so it is an optimisation,
  not the strategy.
