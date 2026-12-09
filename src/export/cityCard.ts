import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, isolate, joinList, t, textDirection, tn } from '../i18n/i18n.ts';
import type { Award, AwardId, CityStats } from '../model/awards.ts';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** One city on the card. */
export interface CardCity {
  readonly title: string;
  readonly stars: number;
  readonly stats: CityStats;
  readonly awards: readonly Award[];
}

export interface CardOptions {
  /** The rendered 3D view (drawn right after a render, so its buffer is still valid). */
  readonly snapshot: CanvasImageSource & { width: number; height: number };
  readonly cities: readonly CardCity[];
  readonly url: string;
  /** When the data was taken (the older of the two cities). */
  readonly date: number;
}

const AWARD_LABEL: Record<AwardId, StringKey> = {
  tallest: 'award.tallest',
  district: 'award.district',
  ghost: 'award.ghost',
  fire: 'award.fire',
  crossroads: 'award.crossroads',
  lively: 'award.lively',
  polyglot: 'award.polyglot',
};

const AWARD_VALUE: Record<AwardId, StringKey> = {
  tallest: 'award.tallest.value',
  district: 'award.district.value',
  ghost: 'award.ghost.value',
  fire: 'award.fire.value',
  crossroads: 'award.crossroads.value',
  lively: 'award.lively.value',
  polyglot: 'award.polyglot.value',
};

const SANS = `system-ui, -apple-system, 'Segoe UI', Roboto, Tahoma, 'Vazirmatn', sans-serif`;

/** Localized "label — value" lines for a city's awards. */
export function awardLines(awards: readonly Award[]): { label: string; value: string }[] {
  return awards.map((award) => ({
    label: t(AWARD_LABEL[award.id]),
    value: t(AWARD_VALUE[award.id], {
      subject: award.subject,
      value: award.value,
    }),
  }));
}

export function ellipsize(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (context.measureText(text).width <= width) {
    return text;
  }
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (context.measureText(`${text.slice(0, mid)}…`).width <= width) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${text.slice(0, low)}…`;
}

/** Wrap text into at most `maxLines` lines of `width` pixels. */
export function wrap(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter((word) => word !== '');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line === '' ? word : `${line} ${word}`;
    if (context.measureText(candidate).width <= width || line === '') {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') {
    lines.push(line);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = ellipsize(context, `${kept[maxLines - 1] ?? ''} …`, width);
    return kept;
  }
  return lines;
}

/** Draw `image` to cover the rectangle (like CSS object-fit: cover). */
export function drawCover(
  context: CanvasRenderingContext2D,
  image: CardOptions['snapshot'],
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale;
  const sh = h / scale;
  context.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

const INK = '#0a141b';
const MINT = '#81dcc6';
const TEXT = '#e8f1f2';
const MUTED = '#8fa3ad';
const RULE = 'rgba(129, 220, 198, 0.18)';
const MONO = `ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace`;
const MARK = 'M3 18V9l6-3v12m0-5 6-3v8m0-13 6-3v16M2 21h20';

/** Ink and a faint survey grid: the ground shared by the passport and this card. */
export function drawGround(context: CanvasRenderingContext2D): void {
  context.fillStyle = INK;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  context.strokeStyle = 'rgba(129, 220, 198, 0.04)';
  context.lineWidth = 1;
  for (let x = 0.5; x < CARD_WIDTH; x += 40) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, CARD_HEIGHT);
    context.stroke();
  }
  for (let y = 0.5; y < CARD_HEIGHT; y += 40) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(CARD_WIDTH, y);
    context.stroke();
  }
}

/** The Code City mark and wordmark, starting at x (or ending there in RTL). */
export function drawBrand(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  rtl: boolean,
): void {
  context.save();
  context.translate(rtl ? x - 22 : x, y - 17);
  context.scale(22 / 24, 22 / 24);
  context.strokeStyle = MINT;
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.stroke(new Path2D(MARK));
  context.restore();
  context.textAlign = rtl ? 'right' : 'left';
  context.fillStyle = MINT;
  context.font = `700 15px ${MONO}`;
  context.fillText('CODE CITY', rtl ? x - 32 : x + 32, y);
}

function statLine(city: CardCity): string {
  const compact = { notation: 'compact', maximumFractionDigits: 1 } as const;
  return joinList([
    t('card.files', { count: city.stats.files }),
    t('card.lines', { count: formatNumber(city.stats.lines, compact) }),
    tn('summary.stars', city.stars, { count: formatNumber(city.stars, compact) }),
  ]);
}

/** Paint the comparison card (1200×630): both skylines above, their figures side by side. */
export function drawCompareCard(
  options: CardOptions,
  canvas = document.createElement('canvas'),
): HTMLCanvasElement {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas is not available');
  }
  const rtl = textDirection() === 'rtl';
  context.direction = rtl ? 'rtl' : 'ltr';
  const X = (x: number): number => (rtl ? CARD_WIDTH - x : x);
  const start: CanvasTextAlign = rtl ? 'right' : 'left';
  drawGround(context);

  const band = 300;
  drawCover(context, options.snapshot, 0, 0, CARD_WIDTH, band);
  const fade = context.createLinearGradient(0, band - 120, 0, band);
  fade.addColorStop(0, 'rgba(10, 20, 27, 0)');
  fade.addColorStop(1, 'rgba(10, 20, 27, 1)');
  context.fillStyle = fade;
  context.fillRect(0, band - 120, CARD_WIDTH, 120);

  let y = band + 40;
  drawBrand(context, X(48), y, rtl);
  context.textAlign = rtl ? 'left' : 'right';
  context.fillStyle = MUTED;
  context.font = `600 13px ${MONO}`;
  context.fillText(t('card.compareTitle'), X(CARD_WIDTH - 48), y);

  y += 50;
  const columnWidth = CARD_WIDTH / 2 - 84;
  options.cities.slice(0, 2).forEach((city, index) => {
    const left = X(index === 0 ? 48 : CARD_WIDTH / 2 + 36);
    let row = y;
    context.textAlign = start;
    context.fillStyle = TEXT;
    context.font = `700 30px ${SANS}`;
    context.fillText(isolate(ellipsize(context, city.title, columnWidth)), left, row);
    row += 28;
    context.fillStyle = MUTED;
    context.font = `400 15px ${SANS}`;
    context.fillText(ellipsize(context, statLine(city), columnWidth), left, row);
    row += 36;
    for (const line of awardLines(city.awards).slice(0, 3)) {
      context.fillStyle = MUTED;
      context.font = `600 11px ${rtl ? SANS : MONO}`;
      context.fillText(line.label.toLocaleUpperCase(), left, row);
      context.fillStyle = TEXT;
      context.font = `500 15px ${SANS}`;
      context.fillText(isolate(ellipsize(context, line.value, columnWidth)), left, row + 20);
      row += 46;
    }
  });
  // The divider and its "vs".
  context.strokeStyle = RULE;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(CARD_WIDTH / 2, y + 20);
  context.lineTo(CARD_WIDTH / 2, CARD_HEIGHT - 70);
  context.stroke();
  context.textAlign = 'center';
  context.fillStyle = MINT;
  context.font = `700 16px ${MONO}`;
  context.fillText('VS', CARD_WIDTH / 2, y);

  // Every shared card says when its data was taken.
  context.textAlign = rtl ? 'left' : 'right';
  context.fillStyle = MUTED;
  context.font = `500 13px ${SANS}`;
  const dated = t('card.dataDate', { date: formatDate(options.date) });
  context.fillText(dated, X(CARD_WIDTH - 48), CARD_HEIGHT - 30);
  const dateWidth = context.measureText(dated).width;
  context.textAlign = start;
  context.fillStyle = MINT;
  context.font = `500 13px ${MONO}`;
  context.fillText(
    isolate(ellipsize(context, options.url, CARD_WIDTH - 96 - dateWidth - 24)),
    X(48),
    CARD_HEIGHT - 30,
  );
  return canvas;
}

/** PNG bytes of a canvas. */
export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not encode the PNG'));
      }
    }, 'image/png');
  });
}

/** A safe download name such as `code-city-vitejs-vite.png`. */
export function exportFileName(titles: readonly string[], extension: string): string {
  const slug = titles
    .map((title) =>
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    )
    .join('-vs-');
  return `code-city-${slug || 'city'}.${extension}`;
}
