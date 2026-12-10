# The atlas: visual assets

These are recordings of the actual app, not animated mock-ups. **Watch the films** opens a still-first screening room. The city pauses behind the dialog. Switching chapters or closing it releases the video element and its source. A visitor must explicitly start even the animated WebP; **Show still** stops it. Both films are silent, have native playback controls and a description in the active interface language. The captured UI itself is English.

| Asset (path from repository root)                                                           | Exact bytes | Placement / subject                                                   |
| ------------------------------------------------------------------------------------------- | ----------: | --------------------------------------------------------------------- |
| [`public/media/atlas/orbit.mp4`](../public/media/atlas/orbit.mp4)                           |   1,360,637 | Screening room · 13.88 s orbit of Vite at night                       |
| [`public/media/atlas/walk.mp4`](../public/media/atlas/walk.mp4)                             |   4,543,922 | Screening room and README · 59.68 s from a live import to a Passport  |
| [`public/media/atlas/history.webp`](../public/media/atlas/history.webp)                     |     358,828 | Screening room · 17 slider positions (5.4 s loop, visitor-controlled) |
| [`public/media/atlas/orbit-still.webp`](../public/media/atlas/orbit-still.webp)             |      51,200 | Default, motionless cover of the skyline study                        |
| [`public/media/atlas/walk-still.webp`](../public/media/atlas/walk-still.webp)               |      63,144 | Motionless walkthrough cover (frame at 22 s)                          |
| [`public/media/atlas/history-still.webp`](../public/media/atlas/history-still.webp)         |      71,306 | Motionless history cover (last slider position)                       |
| [`assets/screenshots/landing.webp`](../assets/screenshots/landing.webp)                     |     150,886 | README hero · English, 1440 × 900                                     |
| [`assets/screenshots/screening-room.webp`](../assets/screenshots/screening-room.webp)       |      58,400 | Visual guide · screening-room controls and poster                     |
| [`assets/screenshots/vite-city.webp`](../assets/screenshots/vite-city.webp)                 |     107,308 | Visual guide · main desktop city                                      |
| [`assets/screenshots/vite-insights.webp`](../assets/screenshots/vite-insights.webp)         |     107,838 | Visual guide · measurements and health signals                        |
| [`assets/screenshots/vite-architecture.webp`](../assets/screenshots/vite-architecture.webp) |      93,116 | Visual guide · module graph                                           |
| [`assets/screenshots/twin-city.webp`](../assets/screenshots/twin-city.webp)                 |      48,692 | Visual guide · live Spoon-Knife / Hello-World comparison              |
| [`assets/screenshots/flask-phone.webp`](../assets/screenshots/flask-phone.webp)             |      41,532 | Visual guide · Flask in a simulated phone viewport                    |
| [`public/social-preview.png`](../public/social-preview.png)                                 |   1,129,755 | Open Graph and Twitter/X card; optional manual GitHub social upload   |

![Architecture graph over the real Vite snapshot](../assets/screenshots/vite-architecture.webp)

## Capture and regenerate

1. Install the app dependencies with `npm ci`. Run `npm run build` and `npm run preview -- --port 4173`. Use installed Chrome and an empty Playwright context. Do **not** point capture tools at a personal browser profile or enter a token.
2. In PowerShell set `$env:ATLAS_URL = 'http://localhost:4173/'`. For Playwright video capture, install the matching helper once: `npx playwright-core install ffmpeg`.
3. `node scripts/capture-atlas.mjs plates` loads Vite from the packaged snapshot **with GitHub blocked**. It uses the app's own orbit recorder for the skyline film, opens Insights and Architecture, clicks through 17 real slider positions, then switches to Flask in a 390 × 844 viewport. Raw captures go under `.artifacts/atlas-film/`.
4. `node scripts/capture-atlas.mjs walk` records the real repository form, anonymous Spoon-Knife import, Discover, Vite camera, Insights, selection, module graph, sampled history and Passport PNG download. `node scripts/capture-atlas.mjs compare` captures the live twin cities. Only these two modes need GitHub. If quota is exhausted, wait for reset; do not replace the response with a fixture to record a demo. Timing, data and file sizes may change on regeneration.
5. Authoring tools only: Python with Pillow and an FFmpeg build with libx264. Set `$env:FFMPEG` to its executable if it is not on PATH. Run `py scripts/encode-atlas.py plates` and `py scripts/encode-atlas.py walk`. The orbit plays at a gentler speed than the real-time export. Encoding preserves the actual scene and its repository caption. The history animation shows discrete chosen moments, not a claim that every commit was captured.
6. For the README hero and room stills, run `npm run audit:ui -- http://localhost:4173/ desktop en landing screening-room`. Convert the two PNGs from `.artifacts/audit/desktop-en/` to RGB WebP (Pillow, quality 82, method 5). For the social card run `npm run dev`, point `ATLAS_URL` to that dev URL, and run `npm run social:preview`. That tool captures the real WebGL canvas and adds only typography and framing.

The older README animation, gallery plates, snapshot-specific social cards and v4.0 release video remain intact. Only the generic social card was replaced. The guide's screenshots live outside the website bundle. GitHub's repository social image is a separate manual setting; Pages metadata already references the generated card.
