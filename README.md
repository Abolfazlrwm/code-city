# Code City · شهر کد

> Type a public GitHub repository and walk through it as an interactive 3D city.

![Code City demo](assets/demo.gif)

<!-- The demo GIF (assets/demo.gif) is recorded separately and will be added soon. -->

**Live demo:** https://abolfazlrwm.github.io/code-city/

[![CI](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/ci.yml)
[![Deploy](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abolfazlrwm/code-city/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## What it is

Code City turns a repository into a city: every folder becomes a neighborhood, every file a
building. It runs entirely in your browser — there is no backend — and reads public data from the
GitHub REST API.

## Features

Code City is being built in public, phase by phase (see the [roadmap](#roadmap)).

- [x] Paste `owner/name`, any github.com URL (deep links are fine) or an SSH remote
- [x] Repository summary: file count, Linguist-colored language breakdown, stars
- [x] Rate-limit aware GitHub client: live quota pill, plain-language errors with reset time
- [x] Two-level cache (memory + localStorage); SHA-addressed data is cached forever
- [x] Optional personal access token, kept in memory only
- [x] Shareable links: `#/repo/owner/name`
- [ ] 3D city: folders as neighborhoods, files as buildings
- [ ] Dependency roads and glowing windows from commit activity
- [ ] Time travel through the commit history
- [ ] Weather from CI, fires on bug-fix hotspots, abandoned buildings and ruins
- [ ] Compare mode, City card PNG and WebM export
- [ ] Gallery of precomputed famous repositories
- [ ] Persian + English UI, mobile layout, keyboard shortcuts

## Run locally

Requirements: Node.js 22.12+ (CI uses Node 24) and npm.

```bash
git clone https://github.com/Abolfazlrwm/code-city.git
cd code-city
npm install
npm run dev        # http://localhost:5173
```

| Command                | What it does                                          |
| ---------------------- | ----------------------------------------------------- |
| `npm run dev`          | Start the Vite dev server                             |
| `npm run build`        | Production build into `dist/`                         |
| `npm run preview`      | Serve the production build locally                    |
| `npm test`             | Run the Vitest unit tests                             |
| `npm run lint`         | ESLint (typescript-eslint strict, type-checked rules) |
| `npm run typecheck`    | TypeScript in strict mode, no emit                    |
| `npm run format:check` | Prettier check                                        |
| `npm run check`        | Everything CI runs, in order                          |

## Architecture

Everything runs in the browser; there is no server.

```
src/
  app/      application controller, hash router, repository loader
  github/   REST client, tiered cache, typed errors, rate-limit parsing, response mappers
  model/    language detection (Linguist colors, categories, import families)
  render/   Three.js stage with on-demand rendering
  ui/       DOM helper and widgets (status card, token dialog, quota pill, error messages)
  i18n/     string tables, plural rules and Intl formatting
  util/     formatting, deterministic PRNG, semaphore
```

Design decisions are recorded in [`docs/`](docs/README.md), starting with the
[rate-limit and caching strategy](docs/adr/0001-rate-limit-and-caching-strategy.md).

## Performance notes

_To be documented._

## Limitations

- Only **public** repositories are supported.
- Anonymous GitHub API access is limited to **60 requests per hour per IP address** (shared with
  everything else on that IP). A cold load costs 4 requests; cached repositories cost none. Add a
  token for 5,000 requests per hour.
- GitHub truncates recursive trees for very large repositories (~100k entries); the app says so
  when it happens.

## Roadmap

1. Scaffold (Vite, TypeScript, Three.js, lint/test/CI)
2. GitHub client with caching and rate-limit handling
3. City layout and rendering
4. Dependency roads and glowing windows from commit activity
5. Time travel through the commit history
6. City life: weather from CI, fires, abandoned buildings and ruins
7. Compare mode, shareable City card PNG and WebM export
8. Gallery of precomputed famous repositories
9. Polish: loading/error states, mobile, shortcuts, accessibility, Persian + English UI

## Contributing

Issues and pull requests are welcome. Please run `npm run check` before opening a PR.

## License

[MIT](LICENSE) © Abolfazl Ranjbaran
