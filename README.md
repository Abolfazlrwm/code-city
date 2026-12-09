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

_Work in progress — see the [roadmap](#roadmap)._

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

_To be documented as the modules land._

## Performance notes

_To be documented._

## Limitations

- Only **public** repositories are supported.
- Anonymous GitHub API access is limited to **60 requests per hour per IP address**.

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
