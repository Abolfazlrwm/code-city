# 0011 · Shared sessions: local by default, an optional relay for other devices

**Status:** accepted (v3.0.0)

## Context

v3 asks for multiplayer exploring: shareable sessions, other explorers shown in the city with
their district and selected file, following someone's camera, an optional synchronized camera,
shared bookmarks and notes, presence indicators. Code City is a static site on GitHub Pages with
no backend, and this project runs no server. Real-time collaboration between devices needs some
server to pass messages; pretending otherwise (simulated "other users") is not acceptable.

## Decision

- **A session is a link.** `?session=<id>` in the address names it; the id is 72 random bits
  (`crypto.getRandomValues`, 18 base-36 characters). Anyone with the link can join: the link is
  the capability, like an unlisted document. The session stays in the address as the explorer
  moves between cities, and leaves it only with **Leave**.
- **Two transports behind one interface** (`src/collab/transport.ts`):
  - **Local (default):** `BroadcastChannel`. Tabs and windows of the same browser profile that
    open the link join each other. Nothing leaves the device. This is what the site offers out of
    the box, and the card says so in those words.
  - **Relay (opt-in):** `&relay=wss://…` in the link (or "Explore across devices" in the card)
    sends the same messages through a WebSocket relay someone runs. Reconnects with growing pauses
    (1 s doubling to 30 s), including when the browser refuses to open the socket; after a
    reconnect the client announces itself again, so the others see it at once.
- **A small, validated protocol** (`src/collab/protocol.ts`, version 1): `hello`, `presence`
  (camera position and target, selected file, district under the camera target, guiding flag,
  city), `state` (the bookmarks and notes a member knows, sent to newcomers), `bookmark`,
  `annotation`, `remove`, `bye`. Every incoming message is parsed field by field: strings
  without control characters and within limits (names 32, paths 400, notes 500), finite
  coordinates within ±10⁶, integer timestamps, `#rrggbb` colours, at most 100 views and 300
  notes. Anything else is dropped. Text is only ever rendered as text.
- **Presence is soft state.** Sent at most every 250 ms while the camera moves (100 ms while
  guiding), repeated every 5 s as a heartbeat; an explorer not heard from for 15 s is forgotten;
  `bye` on Leave and on `pagehide` removes them at once. Views and notes live in the members'
  memory only: each member answers a newcomer's `hello` with what it knows, and the session's
  shared state ends when its last member leaves.
- **Cities are routes.** Presence carries the route of what is on stage (`#/gallery/redis/redis`,
  `#/repo/vitejs/vite`, a comparison), plus `~time` during time travel, whose layout differs.
  Markers are drawn only for explorers in the same place; others are listed with **Go there**,
  which opens their city (rebuilt from a validated route, never navigated to verbatim) and then
  follows them. Views and notes carry their city; opening one from elsewhere goes there first.
- **Following and guiding.** Following eases the camera towards the followed explorer's camera
  every frame (a jump with reduced motion) and stops as soon as the explorer grabs the camera,
  uses camera keys, resets the view or picks a building; a banner says whom you follow and offers
  **Stop**. **Guide** marks an explorer as leading: others in the same city who follow nobody
  start following them, and stop when guiding ends.
- **Markers are DOM labels** in the existing label layer (no GPU resources): a glowing dot on the
  roof of the explorer's selected file, or on the spot they look at, with their name and file.
  They glide between updates and are hidden in photo mode; exports never contain other people's
  names.
- **The session code loads on first use**: four chunks of 24.7 KB minified, 8.2 KB gzipped
  (protocol, transports, client, card with its styles; measured in the v3 production build). The
  main bundle holds only the link parsing and a thin controller.

## Reference relay and what a hosted service needs

`scripts/relay.ts` (`npm run relay`, port 8787) is a dependency-free WebSocket relay of about 270
lines: rooms keyed by session id, text frames forwarded to the other members, nothing stored or
logged, 64 KB per message, 30 messages per second per connection, 50 members per session, 2,000
connections, pings every 30 s, and an optional origin allow-list (`RELAY_ORIGINS`). It is a
reference for self-hosting and for tests, not a service this project operates. A public
deployment additionally needs:

- **TLS** (`wss://`): pages served over HTTPS cannot open plain `ws://` sockets to other hosts;
- the **origin allow-list** set to the sites that may use it;
- **per-IP connection and message limits** at the proxy, and monitoring for abuse;
- for more than one instance, **sticky routing by session id** or a shared pub/sub between them;
- a written **privacy note**: the operator can read everything that passes (names, camera
  positions, notes). Messages are not end-to-end encrypted.

## Consequences

- Without a relay, collaboration is honest but limited to one browser profile (two windows side
  by side, a presenter's screen and a second window, a demo). The card states the scope; no
  feature claims more.
- With a relay, explorers on different devices see each other within a heartbeat. Verified with
  two separate browser contexts through the reference relay, including a relay restart (status
  shows "Relay unreachable, retrying", reconnected about 2 s after it came back, presence
  resumed).
- Anyone in a session can send a `remove` for any view or note; the interface only offers to
  remove one's own. Sessions are meant for people who share a link, not for strangers.
- Two explorers whose data differ (a gallery snapshot and the live repository are different
  routes; live data loaded at different times or other height scales) can see slightly different
  cities; positions are compared as numbers, not as files, except for selected files.
- Deferred: a hosted relay, accounts or invitations with permissions, persistence of views and
  notes, end-to-end encryption, voice or chat.
