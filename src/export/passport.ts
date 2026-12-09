import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, isolate, t, textDirection, tn } from '../i18n/i18n.ts';
import type { CiState } from '../model/ci.ts';
import type { CityClass } from '../model/classification.ts';
import { classifyCity, classRange } from '../model/classification.ts';
import type { CityInsights } from '../model/insights.ts';
import { healthScore } from '../model/insights.ts';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  drawBrand,
  drawCover,
  drawGround,
  ellipsize,
  wrap,
} from './cityCard.ts';

/** Everything printed on a City Passport; every value comes from loaded data. */
export interface PassportData {
  readonly repo: string;
  readonly owner: string;
  readonly description: string | null;
  readonly files: number;
  readonly directories: number;
  readonly classification: CityClass;
  readonly language: {
    readonly name: string;
    readonly color: string;
    readonly share: number;
  } | null;
  readonly district: { readonly path: string; readonly files: number } | null;
  readonly tower: {
    readonly path: string;
    readonly lines: number;
    readonly estimated: boolean;
  } | null;
  /** Null when no commit activity was sampled. */
  readonly active: { readonly path: string; readonly commits: number } | null;
  readonly ci: CiState | null;
  readonly health: { readonly good: number; readonly known: number };
  /** When the city was surveyed: the snapshot date, or now for live cities. */
  readonly surveyed: number;
  readonly commit: string;
  /** Where the live city can be visited (shown without the scheme). */
  readonly url: string;
}

export interface PassportSource {
  readonly repo: string;
  readonly owner: string;
  readonly description: string | null;
  readonly insights: CityInsights;
  readonly ci: CiState | null;
  readonly surveyed: number;
  readonly commit: string;
  readonly url: string;
}

export function passportData(source: PassportSource): PassportData {
  const { insights } = source;
  const first = (id: string) =>
    insights.rankings.find((ranking) => ranking.id === id)?.items?.find((item) => item.path !== '');
  const language = insights.languages[0];
  const district = first('districts');
  const tower = first('tallest');
  const active = first('active');
  return {
    repo: source.repo,
    owner: source.owner,
    description: source.description,
    files: insights.totals.files,
    directories: insights.totals.directories,
    classification: classifyCity(insights.totals.files),
    language: language
      ? { name: language.info.name, color: language.info.color, share: language.share }
      : null,
    district: district ? { path: district.path, files: district.value } : null,
    tower: tower
      ? { path: tower.path, lines: tower.value, estimated: tower.estimated === true }
      : null,
    active: active ? { path: active.path, commits: active.value } : null,
    ci: source.ci,
    health: healthScore(insights.health),
    surveyed: source.surveyed,
    commit: source.commit.slice(0, 7),
    url: source.url.replace(/^https?:\/\//, ''),
  };
}

const MINT = '#81dcc6';
const TEXT = '#e8f1f2';
const MUTED = '#8fa3ad';
const RULE = 'rgba(129, 220, 198, 0.18)';
const SANS = `system-ui, -apple-system, 'Segoe UI', Roboto, Tahoma, 'Vazirmatn', sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace`;

const CLASS_KEYS: Record<CityClass, StringKey> = {
  hamlet: 'class.hamlet',
  village: 'class.village',
  town: 'class.town',
  city: 'class.city',
  metropolis: 'class.metropolis',
  megalopolis: 'class.megalopolis',
};

const CI_KEYS: Record<CiState, StringKey> = {
  passing: 'passport.ci.passing',
  failing: 'passport.ci.failing',
  running: 'passport.ci.running',
  none: 'passport.ci.none',
};

/** A file name and its folder; the folder is isolated left-to-right for RTL lines. */
function split(path: string): { name: string; folder: string } {
  const slash = path.lastIndexOf('/');
  return {
    name: path.slice(slash + 1),
    folder: slash > 0 ? `\u2066${path.slice(0, slash)}/\u2069` : '',
  };
}

interface Field {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly swatch?: string;
}

function fields(data: PassportData): Field[] {
  const none = t('passport.none');
  const tower = data.tower ? split(data.tower.path) : null;
  const active = data.active ? split(data.active.path) : null;
  return [
    {
      label: t('passport.files'),
      value: formatNumber(data.files),
      detail: tn('passport.folders', data.directories),
    },
    {
      label: t('passport.language'),
      value: data.language?.name ?? none,
      detail: data.language
        ? t('passport.languageShare', {
            share: formatNumber(data.language.share, { style: 'percent' }),
          })
        : '',
      swatch: data.language?.color,
    },
    {
      label: t('passport.district'),
      value: data.district ? `${data.district.path}/` : none,
      detail: data.district ? tn('summary.files', data.district.files) : '',
    },
    {
      label: t('passport.tower'),
      value: tower?.name ?? none,
      detail: data.tower
        ? `${data.tower.estimated ? '≈' : ''}${tn('insights.lineCount', data.tower.lines)}${
            tower?.folder ? ` · ${tower.folder}` : ''
          }`
        : '',
    },
    {
      label: t('passport.active'),
      value: active?.name ?? none,
      detail: data.active
        ? `${tn('insights.commitCount', data.active.commits)}${
            active?.folder ? ` · ${active.folder}` : ''
          }`
        : '',
    },
    {
      label: t('passport.health'),
      value:
        data.health.known > 0
          ? t('passport.healthValue', { good: data.health.good, known: data.health.known })
          : none,
      detail: data.ci ? t(CI_KEYS[data.ci]) : '',
    },
  ];
}

/**
 * Paint the City Passport (1200×630, the social-card size): the city on one
 * side, its papers on the other. Mirrored for right-to-left languages.
 */
export function drawPassport(
  data: PassportData,
  snapshot: CanvasImageSource & { width: number; height: number },
  canvas = document.createElement('canvas'),
): HTMLCanvasElement {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  const rtl = textDirection() === 'rtl';
  context.direction = rtl ? 'rtl' : 'ltr';
  // Mirror x for right-to-left: the picture moves right, the papers left.
  const X = (x: number): number => (rtl ? CARD_WIDTH - x : x);
  const start: CanvasTextAlign = rtl ? 'right' : 'left';
  const end: CanvasTextAlign = rtl ? 'left' : 'right';
  const labelFont = (size: number, weight = 600): string =>
    `${String(weight)} ${String(size)}px ${rtl ? SANS : MONO}`;

  drawGround(context);

  // The city.
  const photo = 620;
  const photoX = rtl ? CARD_WIDTH - photo : 0;
  drawCover(context, snapshot, photoX, 0, photo, CARD_HEIGHT);
  const fadeFrom = X(photo - 150);
  const fadeTo = X(photo);
  const fade = context.createLinearGradient(fadeFrom, 0, fadeTo, 0);
  fade.addColorStop(0, 'rgba(10, 20, 27, 0)');
  fade.addColorStop(1, 'rgba(10, 20, 27, 1)');
  context.fillStyle = fade;
  context.fillRect(Math.min(fadeFrom, fadeTo), 0, 150, CARD_HEIGHT);
  const shade = context.createLinearGradient(0, CARD_HEIGHT - 140, 0, CARD_HEIGHT);
  shade.addColorStop(0, 'rgba(10, 20, 27, 0)');
  shade.addColorStop(1, 'rgba(10, 20, 27, 0.75)');
  context.fillStyle = shade;
  context.fillRect(photoX, CARD_HEIGHT - 140, photo, 140);
  // Survey-plate corners.
  context.strokeStyle = 'rgba(232, 241, 242, 0.7)';
  context.lineWidth = 1.5;
  const corner = (x: number, y: number, dx: number, dy: number): void => {
    context.beginPath();
    context.moveTo(X(x + dx), y);
    context.lineTo(X(x), y);
    context.lineTo(X(x), y + dy);
    context.stroke();
  };
  corner(26, 26, 16, 16);
  corner(photo - 26, CARD_HEIGHT - 26, -16, -16);

  // The papers.
  const left = 668;
  const width = CARD_WIDTH - left - 44;
  const x = X(left);
  const xEnd = X(left + width);
  let y = 66;
  // Brand row: mark, wordmark, document type.
  drawBrand(context, x, y, rtl);
  context.textAlign = end;
  context.fillStyle = MUTED;
  context.font = labelFont(13);
  context.fillText(t('passport.title'), xEnd, y);

  y += 58;
  context.textAlign = start;
  context.fillStyle = TEXT;
  context.font = `700 38px ${SANS}`;
  for (const line of wrap(context, data.repo, width, 2)) {
    context.fillText(isolate(line), x, y);
    y += 44;
  }
  context.fillStyle = MUTED;
  context.font = `400 16px ${SANS}`;
  context.fillText(t('passport.owner', { owner: data.owner }), x, y - 6);
  y += 22;
  if (data.description) {
    context.fillStyle = 'rgba(232, 241, 242, 0.78)';
    context.font = `400 15px ${SANS}`;
    context.fillText(isolate(ellipsize(context, data.description, width)), x, y);
    y += 14;
  }

  // Classification stamp and the rule behind it.
  y += 18;
  const stamp = t(CLASS_KEYS[data.classification]).toLocaleUpperCase();
  context.font = `700 14px ${rtl ? SANS : MONO}`;
  const stampWidth = context.measureText(stamp).width + 26;
  context.strokeStyle = MINT;
  context.lineWidth = 1.5;
  context.beginPath();
  context.roundRect(rtl ? x - stampWidth : x, y - 20, stampWidth, 30, 4);
  context.stroke();
  context.fillStyle = MINT;
  context.textAlign = 'center';
  context.fillText(stamp, rtl ? x - stampWidth / 2 : x + stampWidth / 2, y);
  const [from, to] = classRange(data.classification);
  context.textAlign = start;
  context.fillStyle = MUTED;
  context.font = `400 14px ${SANS}`;
  context.fillText(
    to === null
      ? t('passport.classOpen', { from })
      : t('passport.classRange', { from, to: to - 1 }),
    rtl ? x - stampWidth - 14 : x + stampWidth + 14,
    y,
  );

  // Six fields in two columns.
  y += 30;
  context.strokeStyle = RULE;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(xEnd, y);
  context.stroke();
  y += 30;
  const column = (width - 28) / 2;
  fields(data).forEach((field, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const fx = X(left + col * (column + 28));
    const fy = y + row * 84;
    context.textAlign = start;
    context.fillStyle = MUTED;
    context.font = labelFont(11);
    context.fillText(field.label.toLocaleUpperCase(), fx, fy);
    context.fillStyle = TEXT;
    context.font = `700 20px ${SANS}`;
    let valueX = fx;
    if (field.swatch) {
      context.fillStyle = field.swatch;
      context.beginPath();
      context.arc(rtl ? fx - 6 : fx + 6, fy + 19, 5, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = TEXT;
      valueX = rtl ? fx - 18 : fx + 18;
    }
    const room = column - Math.abs(valueX - fx);
    context.fillText(isolate(ellipsize(context, field.value, room)), valueX, fy + 26);
    if (field.detail !== '') {
      context.fillStyle = MUTED;
      context.font = `400 13px ${SANS}`;
      context.fillText(isolate(ellipsize(context, field.detail, column)), fx, fy + 47);
    }
  });

  // Footer: when and from which commit, then where to visit the live city.
  const footer = CARD_HEIGHT - 34;
  context.strokeStyle = RULE;
  context.beginPath();
  context.moveTo(x, footer - 46);
  context.lineTo(xEnd, footer - 46);
  context.stroke();
  context.textAlign = start;
  context.fillStyle = MUTED;
  context.font = `400 13px ${SANS}`;
  context.fillText(
    `${t('passport.surveyed', { date: formatDate(data.surveyed) })} · ${t('passport.commit', {
      sha: data.commit,
    })}`,
    x,
    footer - 22,
  );
  context.fillStyle = MINT;
  context.font = `500 13px ${MONO}`;
  context.fillText(isolate(ellipsize(context, data.url, width)), x, footer);
  return canvas;
}
