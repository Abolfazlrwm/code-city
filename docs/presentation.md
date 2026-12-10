# Present Code City

**Audience:** a developer joining an unfamiliar project. **Question:** Which files would you read first, and what evidence points to them?

[Open the app](https://abolfazlrwm.github.io/code-city/) · [Open the Vite snapshot directly](https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite) · [Download the recorded walkthrough](https://github.com/Abolfazlrwm/code-city/releases/download/v4.0.0/code-city-4-walkthrough.webm)

| Stop | Show                                                                   | Explain                                                                                                                                |
| ---- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Start screen                                                           | A folder is a district. A file is a building. Height is measured lines where sources were analyzed, estimated otherwise.               |
| 2    | Enter `octocat/Hello-World` and build the city.                        | This imports a **live public repo**. If GitHub is unavailable or out of quota, use Discover. No token is needed for the demonstration. |
| 3    | In Discover, open **vitejs/vite**. Orbit, then reset the view.         | The rest of the presentation uses a dated, repeatable snapshot. It does not contact GitHub.                                            |
| 4    | Open **Insights** (`I`) and the connections ranking.                   | These are the imports found in the analyzed sample, not every runtime dependency.                                                      |
| 5    | Select a ranked file.                                                  | Read its path and line count in Details. The camera shows the building; the roads put the ranking in context.                          |
| 6    | Open **Architecture** (`A`), select the module graph, then a finding.  | Point to its evidence and whether it is a measurement or a heuristic.                                                                  |
| 7    | Open **Time travel** (`T`). Focus the slider and press Home, then End. | These are sampled historical trees, not a continuous record of every edit.                                                             |
| 8    | Choose **فارسی**.                                                      | Labels and panel placement follow the reading direction. The repository coordinate stays left to right.                                |
| 9    | Narrow the browser to a phone viewport. Open **Details**.              | The sheet leaves space for the camera. This is a viewport demonstration, not a physical-device benchmark.                              |
| 10   | Open **Passport & share**, then download the PNG.                      | Show the repo and snapshot date on the card. Copy the city link to hand the same starting point to a colleague.                        |

The release video is captured from the production preview, not a simulated interface. It shows the snapshot path on desktop; the live import and phone layout are separate demonstration steps. The existing 18-second animation remains the lightweight inline preview.

## Rehearsal

Build and serve the production bundle (`npm run build`, `npm run preview`). Use the URL Vite prints. Verify the sample flows with `npm run launch:check -- <preview-url>`; Firefox and WebKit need Playwright's matching browser builds (`npx playwright-core install firefox webkit`). The Chromium check uses installed Chrome. `npm run smoke -- <preview-url>` exercises richer features including video and context recovery; `npm run audit:ui -- <preview-url>` checks the desktop and mobile layouts in both languages.
