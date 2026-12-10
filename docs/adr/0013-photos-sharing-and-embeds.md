# 0013 · Traffic, photo mode, dated exports, embeds and share pages

**Status:** accepted (v3.0.0)

## Context

v3 asks for dependency flow in the 3D city, cinematic camera presets and a professional photo
mode, high-resolution exports, interactive share links, Open Graph previews and an embed mode for
other websites, and that every shared result identifies the repository and the date of its data.
The site is static (GitHub Pages), the renderer draws on demand, and phones must stay smooth.

## Decision

- **Traffic is a shader, not geometry.** Pulses travel along the existing road lines from the
  importing file to the imported one: a time uniform and a per-road phase in the road material,
  so it costs no draw calls or buffers. It runs only while roads are visible and the look allows
  it, and never with reduced motion. Highlighted routes (a dependency chain, changed links after a
  refresh) flow as dashes.
- **Photo mode** (key P) hides the interface, offers five camera presets computed from the city's
  bounds and tallest tower (classic, aerial, skyline, street, plan), a light override and output
  sizes of 1080p, 1440p, 4K (3840 × 2160) and a 2048 px square, renders the shot at that size off
  screen and captions it. "Copy link to
  this view" puts the camera in the address (`?view=x,y,z,tx,ty,tz`), and any link with a view
  opens on it.
- **No depth of field or screen-space reflections.** Both need full-screen post-processing passes
  on every frame and render targets that a phone pays for; a still photo would be the only
  beneficiary. Deferred, not faked.
- **Every export says what and when.** Photos, 4K screenshots and every frame of the recorded
  video carry a caption with the repository and "data of <date>" (the snapshot's date, or when a
  live city was loaded); the City Passport prints the survey date and commit; comparison cards
  print "Data of <date>"; README badges end with the date (`… · 2026-12-09`). Frames for video are
  copied right after each render onto a 2D canvas with the caption, then recorded.
- **Embed mode** (`?embed` on any city link, iframe code in the share sheet): the city, its loading
  and error card, and a badge naming the repository and data date that opens the full app in a
  new tab. The city turns slowly until the visitor takes the camera; only camera keys work; there
  are no tours, sessions or onboarding. It works when the host page's browser blocks third-party
  storage. Live cities in embeds load from GitHub in each visitor's browser, which the share
  sheet says; gallery cities need no requests.
- **Share pages give gallery cities their own previews.** Every hash route is the same
  `index.html` to a link-preview crawler. `npm run share:pages` writes
  `public/s/<owner>/<name>/index.html` for each gallery city, with its title, description and a
  1200×630 card rendered from the real WebGL view of the stored snapshot, and a redirect into the
  app. Production builds share gallery cities through these pages; a test checks that every
  gallery city has one. Live repositories keep the generic site preview: rendering one per
  repository on request needs a server.

## Consequences

- A shared picture, clip, card, badge, embed or link preview always names the repository and the
  date of the data shown.
- The share pages and their cards are build artifacts committed with the snapshots (about 1.3 MB
  for twelve cities) and must be regenerated with them.
- Measured effect of the v3 performance work is in [performance](../performance.md).
