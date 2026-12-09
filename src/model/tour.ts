import type { CityStats } from './awards.ts';
import type { CiState } from './ci.ts';
import { fireLevel } from './glow.ts';
import type { CityInsights, RankedItem, RankingId } from './insights.ts';
import { healthScore } from './insights.ts';

/** One piece of evidence about a stop. Every number comes from loaded data. */
export type TourFact =
  | {
      readonly kind: 'overview';
      readonly files: number;
      readonly directories: number;
      readonly lines: number;
      readonly estimated: boolean;
      /** The language with the most text lines, and its share of them. */
      readonly language: string | null;
      readonly share: number;
      readonly ci: CiState | null;
    }
  | { readonly kind: 'district'; readonly files: number }
  | { readonly kind: 'tower'; readonly lines: number; readonly estimated: boolean }
  | { readonly kind: 'hub'; readonly importers: number }
  | { readonly kind: 'active'; readonly commits: number; readonly sampled: number }
  | { readonly kind: 'fire'; readonly fixes: number }
  | { readonly kind: 'neighborhood'; readonly commits: number; readonly files: number }
  | { readonly kind: 'dormant'; readonly lines: number; readonly estimated: boolean }
  | { readonly kind: 'finale'; readonly good: number; readonly known: number };

export type TourFactKind = TourFact['kind'];

/** A place the camera visits; its first fact says why it is on the route. */
export interface TourStop {
  readonly target: 'city' | 'building' | 'district';
  /** File or folder path (`''` for the whole city). */
  readonly path: string;
  readonly facts: readonly TourFact[];
}

export interface TourInput {
  readonly insights: CityInsights;
  /** The hottest file by bug-fix commits comes from the city statistics. */
  readonly stats: CityStats;
  readonly ci: CiState | null;
  /** Commits sampled for activity (null without activity). */
  readonly sampledCommits: number | null;
  /** End with the health summary (single-city tours). */
  readonly finale: boolean;
}

/**
 * The route through a city, in narrative order: an overview, the largest
 * district, the tallest tower, the dependency hub, the busiest file, the
 * bug-fix hotspot, the most active neighborhood, a quiet corner and the
 * health summary. A place that wins twice is visited once with both facts;
 * a stop without data is left out rather than invented.
 */
export function planTour(input: TourInput): TourStop[] {
  const { insights, stats } = input;
  const leader = (id: RankingId): RankedItem | undefined =>
    insights.rankings.find((ranking) => ranking.id === id)?.items?.[0];

  const places = new Map<string, { target: TourStop['target']; facts: TourFact[] }>();
  const visit = (target: TourStop['target'], path: string, fact: TourFact): void => {
    const key = `${target}:${path}`;
    const place = places.get(key);
    if (place) place.facts.push(fact);
    else places.set(key, { target, facts: [fact] });
  };

  const language = insights.languages[0];
  visit('city', '', {
    kind: 'overview',
    files: insights.totals.files,
    directories: insights.totals.directories,
    lines: insights.totals.lines,
    estimated: insights.totals.linesEstimated,
    language: language?.info.name ?? null,
    share: language?.share ?? 0,
    ci: input.ci,
  });

  // The root is the whole city, already seen in the overview.
  const district = insights.rankings
    .find((ranking) => ranking.id === 'districts')
    ?.items?.find((item) => item.path !== '');
  if (district) visit('district', district.path, { kind: 'district', files: district.value });

  const tower = leader('tallest');
  if (tower) {
    visit('building', tower.path, {
      kind: 'tower',
      lines: tower.value,
      estimated: tower.estimated === true,
    });
  }
  const hub = leader('hotspots');
  if (hub && hub.value >= 2) visit('building', hub.path, { kind: 'hub', importers: hub.value });

  const active = leader('active');
  if (active && active.value >= 2 && input.sampledCommits !== null) {
    visit('building', active.path, {
      kind: 'active',
      commits: active.value,
      sampled: input.sampledCommits,
    });
  }
  const hottest = stats.hottest;
  if (hottest && fireLevel(hottest.fixes) > 0) {
    visit('building', hottest.path, { kind: 'fire', fixes: hottest.fixes });
  }

  const neighborhood = insights.rankings
    .find((ranking) => ranking.id === 'neighborhoods')
    ?.items?.find((item) => item.path !== '');
  if (neighborhood && neighborhood.value >= 2) {
    visit('district', neighborhood.path, {
      kind: 'neighborhood',
      commits: neighborhood.value,
      files: neighborhood.extra ?? 0,
    });
  }

  const dormant = leader('abandoned');
  if (dormant) {
    visit('building', dormant.path, {
      kind: 'dormant',
      lines: dormant.value,
      estimated: dormant.estimated === true,
    });
  }

  const stops: TourStop[] = [...places].map(([key, place]) => ({
    target: place.target,
    path: key.slice(key.indexOf(':') + 1),
    facts: place.facts,
  }));
  if (input.finale) {
    const score = healthScore(insights.health);
    if (score.known > 0) {
      stops.push({
        target: 'city',
        path: '',
        facts: [{ kind: 'finale', good: score.good, known: score.known }],
      });
    }
  }
  return stops;
}
