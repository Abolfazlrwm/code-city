# Visual quality: the field edition

**Compared with published v4.0.0.** The cover now gives the live model, repo form, and dated snapshot plate distinct roles. Each city selector shows a real cross-section from its file-height bins. Phone layouts scroll instead of stacking absolute controls over one another; the city is lowered on portrait screens and shifted away from the text in landscape and RTL. The atlas uses the existing language colors, with mint for interaction and warm light for activity. Tower silhouettes retain their data-driven geometry: a distance-filtered recessed band separates the crown, without an extra mesh, texture or draw call.

**Media policy.** No player code, poster, movie or animated WebP is required to paint or use the landing form. Showing a film suspends the main renderer. On close the source is removed, the renderer resumes and keyboard focus returns to the opener. The same controls and descriptions are available in Persian. See the [capture register](visual-assets.md) for sizes and regeneration.

## Measurements

Budgets for this edition: entry + JS preloads ≤ 265 KiB decoded; no screening-room media requested on landing; posters < 100 KiB each; orbit < 2 MiB; walkthrough < 6 MiB. The package and lockfile have no new dependencies.

Five cold contexts per local production build, using `node scripts/measure-load.mjs <url> 5`, Chrome 158 on Windows, SwiftShader, 1440 × 900, i5-1235U. The control was built separately from the v4.0.0 tag. Runs were sequential after the UI audit. Times are medians on a shared machine, not frame-rate guarantees.

| Metric                                                |   v4.0.0 | Field edition |
| ----------------------------------------------------- | -------: | ------------: |
| Entry + JS preloads (decoded bytes, final build HTML) |  259,102 |       261,908 |
| First contentful paint                                |   664 ms |        232 ms |
| Headline paint                                        |   752 ms |        748 ms |
| Background snapshot received + two animation frames   | 4,514 ms |      4,990 ms |
| JS fetched by the background-city milestone           |  938 KiB |       941 KiB |

The headline result is effectively unchanged. The city milestone was **476 ms later**; it is a loading proxy, not the first completed GPU frame. A run overlapping multiple browser suites produced much slower times and was not used for the comparison. None of these observations establish a universal speedup. In a separate dev-browser resource check, nine switches across Flask, Go and Vite stabilized at 16 geometries, four textures and 18 programs for the last two rounds (34–35 draw calls). Stable counters are not proof that no memory leak is possible.

## Verification and limits

- Preview UI audit: 22 screens, four viewports (1440 × 900, 1280 × 720, 820 × 1180, 390 × 844), English and Persian: 176 combinations with no reported axe, layout or console findings. A separate 844 × 390 landscape inspection checked the scrollable cover.
- Preview smoke: 14 checks passed, including the 16,779-file Go snapshot, missing/empty repositories, rate limits, WebGL recovery, no-WebGL fallback and exports.
- Chrome 158, Firefox 159 and Playwright WebKit 27.2 on Windows played both MP4 files, decoded the animated WebP, returned to its still, closed the dialog with Escape, restored focus and completed the existing tour/RTL/Passport checks. Chromium also retried a deliberately interrupted film request. No browser-media requests were observed before the screening room was opened.
- The product recording uses a real anonymous live import and the dated Vite gallery snapshot. The compare plate is a separate real anonymous import. Films are silent and have bilingual text descriptions, not dubbed narration.
- No physical phone, Safari on Apple hardware, NVDA or VoiceOver result is claimed. GitHub's repository social image still requires a manual upload if desired. Existing import-analysis and API limitations remain.
