# Contributing to Code City

Thanks for helping. Code City is a browser-only app: it reads public data from the GitHub REST
API and draws it with Three.js, with no backend of its own. Contributions that keep it honest
(every figure comes from the repository), fast on phones and usable without a mouse are welcome.

## Getting started

Use Node.js 24 LTS, npm and a browser with WebGL 2.

```bash
git clone https://github.com/Abolfazlrwm/code-city.git
cd code-city
npm ci
npm run dev        # http://localhost:5173
```

The [gallery](https://abolfazlrwm.github.io/code-city/#/gallery) cities load from static
snapshots in `public/gallery/`, so you can work on almost everything without spending GitHub API
requests. A personal access token (Token button) raises the live limit; it stays in memory.

## Where things live

| Folder          | What it holds                                                          |
| --------------- | ---------------------------------------------------------------------- |
| `src/github/`   | REST client, two-level cache, rate-limit tracking, typed errors        |
| `src/model/`    | City model, activity, CI, insights, tours, timeline (pure, tested)     |
| `src/layout/`   | Squarified treemap and road layout                                     |
| `src/analysis/` | Regex import extraction, resolution, dependency graph, architecture    |
| `src/render/`   | Three.js stage, instanced city, roads, weather, sky, camera rig        |
| `src/app/`      | The application controller, loaders and feature controllers            |
| `src/ui/`       | Panels, dialogs and cards (plain DOM, no framework)                    |
| `src/explorer/` | Architecture Explorer views                                            |
| `src/quests/`   | City Quests                                                            |
| `src/timeline/` | Commit timeline                                                        |
| `src/collab/`   | Session protocol and transports for exploring together                 |
| `src/photo/`    | Photo mode presets and bar                                             |
| `src/export/`   | Passport, City card, badges, captions and video recording              |
| `src/i18n/`     | English and Persian strings (`fa.ts` must define every key in `en.ts`) |
| `src/snapshot/` | Gallery snapshots and Discover                                         |
| `scripts/`      | Snapshot builder, renderers, relay, smoke test and interface audit     |
| `docs/`         | Design notes (ADR style) and performance measurements                  |

## Before you open a pull request

```bash
npm run check                          # lint, format check, type check, tests, build
npm run smoke                          # browser smoke test (with npm run dev running;
                                       # SMOKE_GPU=1 renders on the GPU, for busy machines)
npm run audit:ui -- http://localhost:5173/ desktop,mobile all   # for visible changes
```

- **Tests:** add a focused Vitest test next to the module (`*.test.ts`) for logic you add or fix.
  Do not delete or weaken existing tests to make a change pass.
- **Style:** strict TypeScript, ESLint (typescript-eslint strict, type-checked) and Prettier. No
  `any`; prefer small modules with pure functions that can be tested without WebGL.
- **Strings:** every visible string goes through `t()` with a key in both `src/i18n/en.ts` and
  `src/i18n/fa.ts`. Check the Persian (RTL) layout with the language switch or `L`.
- **Accessibility:** everything works from the keyboard, focus is visible and returns where it
  came from, pointer targets are at least 24 × 24 CSS pixels and controls are named by their
  visible text. Respect reduced motion. `npm run audit:ui` checks most of this.
- **Performance:** keep the city instanced (no draw call per building), dispose GPU resources you
  create, render on demand, and measure before and after an optimisation (see
  [docs/performance.md](docs/performance.md)).
- **Honest data:** never invent numbers, history or analysis. Label estimates and heuristics as
  such, as the interface already does.
- **Commits:** small and focused, with [Conventional Commit](https://www.conventionalcommits.org/)
  messages (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `perf:`, `chore:`, `ci:`).
- **Never commit** tokens, `.env` files, `node_modules/` or `dist/`. Gallery snapshots and plates
  are the intentional exception to "no generated files".

## Reporting bugs and ideas

Use the issue templates. For a bug, include a **public** repository or gallery link, your browser
and device, what you expected and what happened. Never paste a token. Security problems go through
private reporting instead; see [SECURITY.md](SECURITY.md).

By contributing you agree that your work is released under the [MIT License](LICENSE) and that you
will follow the [Code of Conduct](CODE_OF_CONDUCT.md).
