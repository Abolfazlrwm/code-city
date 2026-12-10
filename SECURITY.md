# Security policy

## Supported versions

Only the latest release, which is what the [live site](https://abolfazlrwm.github.io/code-city/)
serves, receives fixes.

## Reporting a vulnerability

Please report security problems **privately** through GitHub:
[Security → Report a vulnerability](https://github.com/Abolfazlrwm/code-city/security/advisories/new).
Do not open a public issue for them. Include the steps to reproduce, the affected page or link
and what an attacker could achieve. You can expect an acknowledgement within a week.

## How Code City handles data

- Code City has no backend. It reads **public** repository data from the GitHub REST API directly
  in your browser and does not support private repositories.
- An optional personal access token is kept **in memory only**: it is never written to storage,
  logs or URLs, and it is sent only to `api.github.com` (file downloads from
  `raw.githubusercontent.com` go without it). Reloading the page forgets it.
- Non-sensitive API responses are cached in `localStorage` to save requests; clearing site data
  removes them.
- Shared sessions run between tabs of one browser, or through a relay that **you** choose and
  run. A relay operator can read the messages that pass through it (display names, the city,
  camera views, selected files and districts, bookmarks and notes); nothing else is sent.
- Share links and embeds carry the public repository and, optionally, a camera view or a session
  invitation; never a token.

Reports about these guarantees (for example a token reaching storage or another host) are
especially welcome.
