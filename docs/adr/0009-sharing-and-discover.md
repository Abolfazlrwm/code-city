# 0009 · Passports, badges and a Discover gallery without a server

**Status:** accepted (v2.0.0)

## Context

Cities should be easy to share and to discover. There is no backend: nothing can render images
on request, store uploads or proxy the GitHub API, and the gallery must keep working when the
visitor's hourly API quota is gone.

## Decision

- **Everything is rendered in the visitor's browser.** The City Passport (1200×630) is painted on
  a 2D canvas from a higher-resolution capture of the WebGL view (`Stage.captureFrame`), with real
  figures from the insights, the head commit and the survey date. Screenshots render one frame at
  up to 3840 px on the long side (2560 on phones, within the GPU's limits). Videos use
  MediaRecorder (WebM, MP4 on Safari).
- **README badges are self-contained SVG files** (`src/export/badge.ts`) the visitor commits next
  to the README, with Markdown or HTML that links the badge (or the passport image) to the live
  city. Text widths are fixed with `textLength`, so the badge looks the same with any fallback
  font. No image is hot-linked from a server that does not exist.
- **Export code is loaded on demand.** The share sheet, passport, card, badge and recorder are
  separate chunks fetched the first time they are used.
- **Discover reads only the static index** (`public/gallery/index.json`): search, shelves, primary
  language, featured picks, trending (the three highest recent paces) and sorts by stars, files,
  complexity (import links per file) and activity (commits per week over the sampled window).
- **Editorial and measured data are kept apart.** `scripts/gallery-catalog.json` sets only the
  shelf and the featured flag; the snapshot script computes every number from the snapshot itself
  and can rebuild the index without any API request.
- **Each city has its own plate**, a WebP rendered from the real WebGL view by
  `npm run atlas:plates` with GitHub blocked, tied to the snapshot's head commit and lazy-loaded
  by the card. The social preview is rendered the same way (`npm run social:preview`).

## Consequences

- Opening Discover and any gallery city costs zero GitHub API requests (checked by `npm run smoke`).
- Badges are static: they show the numbers of the moment they were made and need to be regenerated
  to change.
- The GitHub repository's own social preview image cannot be set from the API; it has to be
  uploaded in the repository settings.
