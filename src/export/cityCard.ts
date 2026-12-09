import type { StringKey } from '../i18n/en.ts';
import { formatNumber, isolate, joinList, t, textDirection } from '../i18n/i18n.ts';
import type { Award, AwardId, CityStats } from '../model/awards.ts';
import type { CiStatus } from '../model/ci.ts';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** One city on the card. */
export interface CardCity {
  readonly title: string;
  readonly description: string | null;
  readonly stars: number;
  readonly stats: CityStats;
  readonly awards: readonly Award[];
  readonly ci: CiStatus | null;
}

export interface CardOptions {
  /** The rendered 3D view (drawn right after a render, so its buffer is still valid). */
  readonly snapshot: CanvasImageSource & { width: number; height: number };
  readonly cities: readonly CardCity[];
  readonly url: string;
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

const CI_TEXT: Record<CiStatus['state'], StringKey> = {
  passing: 'ci.passing',
  failing: 'ci.failing',
  running: 'ci.running',
  none: 'ci.none',
};

const FONT = `system-ui, -apple-system, 'Segoe UI', Roboto, Tahoma, 'Vazirmatn', sans-serif`;

/** Localized "label — value" lines for a city's awards. */
export function awardLines(awards: readonly Award[]): { label: string; value: string }[] {
  return awards.map((award) => ({
    label: `${award.icon} ${t(AWARD_LABEL[award.id])}`,
    value: t(AWARD_VALUE[award.id], {
      subject: award.subject,
      value: award.value,
    }),
  }));
}

function ellipsize(context: CanvasRenderingContext2D, text: string, width: number): string {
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
function wrap(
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
function drawCover(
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

function statLine(city: CardCity): string {
  return joinList([
    t('card.files', { count: city.stats.files }),
    t('card.lines', {
      count: formatNumber(city.stats.lines, { notation: 'compact', maximumFractionDigits: 1 }),
    }),
    `⭐ ${formatNumber(city.stars, { notation: 'compact', maximumFractionDigits: 1 })}`,
  ]);
}

/** Paint the shareable City card (1200×630) for one city or a comparison of two. */
export function drawCityCard(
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

  const background = context.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  background.addColorStop(0, '#0b1020');
  background.addColorStop(1, '#17203d');
  context.fillStyle = background;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  if (options.cities.length > 1) {
    drawCompare(context, options);
  } else {
    drawSingle(context, options);
  }

  context.textAlign = rtl ? 'left' : 'right';
  context.fillStyle = 'rgba(232, 236, 247, 0.55)';
  context.font = `500 16px ${FONT}`;
  context.fillText(options.url, rtl ? 36 : CARD_WIDTH - 36, CARD_HEIGHT - 26);
  return canvas;
}

function brand(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  align: CanvasTextAlign,
): void {
  context.textAlign = align;
  context.fillStyle = '#ffd27a';
  context.font = `700 18px ${FONT}`;
  context.fillText('CODE CITY  ·  شهر کد', x, y);
}

function drawSingle(context: CanvasRenderingContext2D, options: CardOptions): void {
  const city = options.cities[0];
  if (!city) {
    return;
  }
  const rtl = context.direction === 'rtl';
  const imageWidth = 600;
  const imageX = rtl ? CARD_WIDTH - imageWidth : 0;
  drawCover(context, options.snapshot, imageX, 0, imageWidth, CARD_HEIGHT);
  // Fade the picture into the text panel.
  const fade = context.createLinearGradient(
    rtl ? CARD_WIDTH - imageWidth : imageWidth - 160,
    0,
    rtl ? CARD_WIDTH - imageWidth + 160 : imageWidth,
    0,
  );
  fade.addColorStop(rtl ? 1 : 0, 'rgba(15, 21, 42, 0)');
  fade.addColorStop(rtl ? 0 : 1, 'rgba(15, 21, 42, 1)');
  context.fillStyle = fade;
  context.fillRect(rtl ? CARD_WIDTH - imageWidth : imageWidth - 160, 0, 160, CARD_HEIGHT);

  const left = rtl ? CARD_WIDTH - imageWidth - 40 : imageWidth + 40;
  const width = CARD_WIDTH - imageWidth - 80;
  const align: CanvasTextAlign = rtl ? 'right' : 'left';
  let y = 70;
  brand(context, left, y, align);
  y += 54;
  context.fillStyle = '#e8ecf7';
  context.font = `800 40px ${FONT}`;
  // Names and descriptions keep their own direction inside a Persian card.
  for (const line of wrap(context, city.title, width, 2)) {
    context.fillText(isolate(line), left, y);
    y += 46;
  }
  if (city.description) {
    context.fillStyle = 'rgba(232, 236, 247, 0.7)';
    context.font = `400 18px ${FONT}`;
    for (const line of wrap(context, city.description, width, 2)) {
      context.fillText(isolate(line), left, y);
      y += 26;
    }
  }
  y += 12;
  context.fillStyle = '#e8ecf7';
  context.font = `600 18px ${FONT}`;
  context.fillText(ellipsize(context, statLine(city), width), left, y);
  if (city.ci) {
    y += 30;
    context.fillStyle = city.ci.state === 'failing' ? '#ffb4ab' : '#b8f0c0';
    context.fillText(ellipsize(context, t(CI_TEXT[city.ci.state]), width), left, y);
  }
  y += 34;
  for (const line of awardLines(city.awards).slice(0, 6)) {
    context.fillStyle = '#ffd27a';
    context.font = `700 17px ${FONT}`;
    context.fillText(ellipsize(context, line.label, width), left, y);
    y += 22;
    context.fillStyle = 'rgba(232, 236, 247, 0.85)';
    context.font = `400 16px ${FONT}`;
    context.fillText(ellipsize(context, line.value, width), left, y);
    y += 28;
    if (y > CARD_HEIGHT - 60) {
      break;
    }
  }
}

function drawCompare(context: CanvasRenderingContext2D, options: CardOptions): void {
  const bandHeight = 260;
  drawCover(context, options.snapshot, 0, 0, CARD_WIDTH, bandHeight);
  const fade = context.createLinearGradient(0, bandHeight - 90, 0, bandHeight);
  fade.addColorStop(0, 'rgba(15, 21, 42, 0)');
  fade.addColorStop(1, 'rgba(15, 21, 42, 1)');
  context.fillStyle = fade;
  context.fillRect(0, bandHeight - 90, CARD_WIDTH, 90);
  brand(context, CARD_WIDTH / 2, 40, 'center');

  const columnWidth = CARD_WIDTH / 2 - 80;
  const rtl = context.direction === 'rtl';
  options.cities.slice(0, 2).forEach((city, index) => {
    const column = rtl ? 1 - index : index;
    const x = column === 0 ? 48 : CARD_WIDTH / 2 + 32;
    const align: CanvasTextAlign = rtl ? 'right' : 'left';
    const left = rtl ? x + columnWidth : x;
    let y = bandHeight + 40;
    context.textAlign = align;
    context.fillStyle = '#e8ecf7';
    context.font = `800 30px ${FONT}`;
    context.fillText(isolate(ellipsize(context, city.title, columnWidth)), left, y);
    y += 30;
    context.font = `600 16px ${FONT}`;
    context.fillStyle = 'rgba(232, 236, 247, 0.85)';
    context.fillText(ellipsize(context, statLine(city), columnWidth), left, y);
    y += 30;
    for (const line of awardLines(city.awards).slice(0, 5)) {
      context.fillStyle = '#ffd27a';
      context.font = `700 15px ${FONT}`;
      context.fillText(ellipsize(context, line.label, columnWidth), left, y);
      y += 19;
      context.fillStyle = 'rgba(232, 236, 247, 0.8)';
      context.font = `400 14px ${FONT}`;
      context.fillText(ellipsize(context, line.value, columnWidth), left, y);
      y += 24;
    }
  });
  context.textAlign = 'center';
  context.fillStyle = '#ffd27a';
  context.font = `800 28px ${FONT}`;
  context.fillText('vs', CARD_WIDTH / 2, bandHeight + 40);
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
