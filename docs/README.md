# Design notes

Short architecture decision records (ADRs) for the choices that shape Code City.

| ADR                                                 | Decision                                             |
| --------------------------------------------------- | ---------------------------------------------------- |
| [0001](adr/0001-rate-limit-and-caching-strategy.md) | Stay within GitHub's API limits without a backend    |
| [0002](adr/0002-city-layout-algorithm.md)           | Nested squarified treemap with streets and terraces  |
| [0003](adr/0003-rendering-strategy.md)              | Instancing, on-demand rendering and grid picking     |
| [0004](adr/0004-dependency-roads.md)                | Regex-extracted imports drawn as bundled roads       |
| [0005](adr/0005-time-travel-sampling.md)            | Time travel from evenly sampled snapshots            |
| [0006](adr/0006-gallery-snapshots.md)               | A gallery of static city snapshots                   |
| [0007](adr/0007-visual-system.md)                   | One visual system: looks, light and quality          |
| [0008](adr/0008-insights-health-and-tours.md)       | Insights, health signals and tours from evidence     |
| [0009](adr/0009-sharing-and-discover.md)            | Passports, badges and Discover without a server      |
| [0010](adr/0010-architecture-analysis.md)           | Architecture analysis with a provider seam for AI    |
| [0011](adr/0011-shared-sessions.md)                 | Shared sessions: local by default, optional relay    |
| [0012](adr/0012-living-city.md)                     | Refresh, changes, commit timeline, moments compared  |
| [0013](adr/0013-photos-sharing-and-embeds.md)       | Traffic, photo mode, dated exports, embeds, previews |
| [0014](adr/0014-framing-around-the-interface.md)    | Frame the city in the space the panels leave free    |

Also: [visual assets](visual-assets.md), [visual quality report](visual-quality.md), [presentation guide](presentation.md), [performance goals, method and measurements](performance.md) and the
[v3 audit and plan](v3-plan.md).
