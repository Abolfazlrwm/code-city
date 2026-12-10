# 0014 · Framing the city around the interface

**Status:** accepted (v3.1.0)

## Context

The 3D canvas fills the window and the interface floats over it: the side panel (360 px on the
inline-start side), Insights and the Architecture Explorer on the other side, the toolbar, and
panels docked along the bottom (time bar, tour, quests, commit timeline). On phones the side
panel becomes a sheet along the bottom. The camera framed the city in the middle of the whole
canvas, so on an 820 px tablet the side panel hid about half of the city, the tour's overview sat
behind its own panel, and a building focused from Insights could land under a panel. Cities with
one dominant tower also lost its roof above the top of the picture.

## Decision

- **Shift the projection, not the camera.** The stage moves the rendered picture with
  `PerspectiveCamera.setViewOffset` so that the camera's target appears in the middle of the part
  of the map the panels leave free. The orbit pivot, the camera position, shared camera links and
  picking stay exactly as they were; picking, labels and markers use the same projection, so they
  follow automatically (overlays re-project when the view shifts). The shift eases over a few
  frames and jumps with reduced motion.
- **Measure the panels, keep the geometry pure.** The app measures the panels' rectangles
  (columns along the sides count by width, bars along the top and bottom by height, sheets on
  phones count as bars) and `panelInsets()` turns them into insets. It is a pure, tested function;
  an axis whose free part would be under a quarter of the map is left unshifted, because centring a
  city in a sliver only hides it behind the toolbar.
- **Frame into the free part.** `CameraRig.frame` fits the bounding sphere into the free width and
  height, then backs the camera off in small steps until the tallest roofs project inside that
  part with a margin.
- **The whole canvas when nothing covers it.** The start screen keeps its own hero shift; embeds,
  photo mode and video recording use no insets, and still exports clear the offset while they
  render, so pictures and clips are centred on the city.

## Consequences

- On desktop the city sits right of the side panel (left of it in Persian) and below the toolbar;
  on tablets it is fully visible; on phones it moves above an open sheet or docked panel.
- Opening Insights or the Explorer moves the picture rather than re-framing it, so the visitor
  keeps their zoom; the city can be partly behind a panel when both sides are open on a narrow
  screen.
- Panel moves without a size change (the language switch flips the side panel) are not seen by a
  `ResizeObserver`; the language switch re-measures explicitly.
- The live view and the exported picture differ by the shift: what is centred on screen is centred
  in the free part, what is centred in an export is the city.
