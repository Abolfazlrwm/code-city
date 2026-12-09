import type { StringKey } from '../i18n/en.ts';
import { formatNumber, t } from '../i18n/i18n.ts';
import type { TourFact, TourFactKind, TourStop } from '../model/tour.ts';

/** What the guide says at one stop, in the current language. */
export interface Narration {
  readonly title: string;
  /** The file or folder visited (null for the whole city). */
  readonly place: string | null;
  /** The evidence, one sentence per fact. */
  readonly story: string;
  /** Why a place like this deserves attention (general, never invented specifics). */
  readonly why: string;
  /** One word for the timeline. */
  readonly label: string;
}

function percent(share: number): string {
  return formatNumber(share, { style: 'percent', maximumFractionDigits: 0 });
}

function sentence(fact: TourFact): string {
  switch (fact.kind) {
    case 'overview': {
      const parts = [
        t(fact.estimated ? 'tour.fact.overviewEstimated' : 'tour.fact.overview', {
          files: fact.files,
          directories: fact.directories,
          lines: fact.lines,
        }),
      ];
      if (fact.language !== null) {
        parts.push(
          t('tour.fact.language', { language: fact.language, share: percent(fact.share) }),
        );
      }
      if (fact.ci === 'passing' || fact.ci === 'failing' || fact.ci === 'running') {
        parts.push(t(`tour.fact.ci.${fact.ci}`));
      }
      return parts.join(' ');
    }
    case 'district':
      return t('tour.fact.district', { count: fact.files });
    case 'tower':
      return t(fact.estimated ? 'tour.fact.towerEstimated' : 'tour.fact.tower', {
        count: fact.lines,
      });
    case 'hub':
      return t('tour.fact.hub', { count: fact.importers });
    case 'active':
      return t('tour.fact.active', { count: fact.commits, sampled: fact.sampled });
    case 'fire':
      return t('tour.fact.fire', { count: fact.fixes });
    case 'neighborhood':
      return t('tour.fact.neighborhood', { count: fact.commits, files: fact.files });
    case 'dormant':
      return t(fact.estimated ? 'tour.fact.dormantEstimated' : 'tour.fact.dormant', {
        count: fact.lines,
      });
    case 'finale':
      return t('tour.fact.finale', { good: fact.good, known: fact.known });
  }
}

export function narrate(stop: TourStop): Narration {
  const primary: TourFactKind = stop.facts[0]?.kind ?? 'overview';
  return {
    title: t(`tour.kind.${primary}` as StringKey),
    place: stop.target === 'city' ? null : stop.target === 'district' ? `${stop.path}/` : stop.path,
    story: stop.facts.map(sentence).join(' '),
    why: t(`tour.why.${primary}` as StringKey),
    label: t(`tour.short.${primary}` as StringKey),
  };
}

/** Time to read a stop before autoplay moves on (milliseconds). */
export function dwellFor(narration: Narration): number {
  const characters = narration.story.length + narration.why.length;
  return Math.round(Math.min(15_000, Math.max(7_000, 3_500 + characters * 45)));
}
