/**
 * A README badge for a repository's city: a small, self-contained SVG that
 * the visitor commits next to their README, linked to the live 3D city.
 * Text widths are fixed with `textLength`, so the badge renders the same
 * whichever system font stands in for Verdana.
 */
export interface BadgeInfo {
  /** owner/name */
  readonly repo: string;
  readonly files: number;
  readonly language: string | null;
  /** When the data was taken (ms since 1970); shown as an ISO date. */
  readonly date: number;
}

const HEIGHT = 28;
const FONT_SIZE = 11;
const PAD = 10;
const MARK = 16;

/** Approximate Verdana 11px advance widths (px). */
function advance(char: string): number {
  if (' '.includes(char)) return 3.9;
  if ('iljI.,:;!|\'"'.includes(char)) return 3.4;
  if ('ft()[]{}r/'.includes(char)) return 4.6;
  if ('mwMW@'.includes(char)) return 10.2;
  if (/[0-9]/.test(char)) return 7;
  if (/[A-Z]/.test(char)) return 7.6;
  return 6.6;
}

export function textWidth(text: string, bold = false): number {
  let width = 0;
  for (const char of text) width += advance(char);
  return Math.ceil(width * (bold ? 1.08 : 1));
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function compact(files: number): string {
  if (files < 1000) return String(files);
  const thousands = files / 1000;
  return `${thousands >= 100 ? Math.round(thousands) : Math.round(thousands * 10) / 10}K`;
}

/** `2026-12-09`: short and unambiguous in any language (the local calendar day, as captions use). */
function isoDate(time: number): string {
  const date = new Date(time);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The badge's right-hand text, e.g. `vitejs/vite · 3K files · TypeScript · 2026-12-09`. */
export function badgeMessage(info: BadgeInfo): string {
  const parts = [info.repo, `${compact(info.files)} ${info.files === 1 ? 'file' : 'files'}`];
  if (info.language) parts.push(info.language);
  parts.push(isoDate(info.date));
  return parts.join(' · ');
}

export function badgeSvg(info: BadgeInfo): string {
  const label = 'CODE CITY';
  const message = badgeMessage(info);
  const labelWidth = textWidth(label, true);
  const messageWidth = textWidth(message);
  const left = PAD + MARK + 6 + labelWidth + PAD;
  const width = left + PAD + messageWidth + PAD;
  const title = escapeXml(`Code City: ${info.repo}, data of ${isoDate(info.date)}`);
  const baseline = 18;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(HEIGHT)}" viewBox="0 0 ${String(width)} ${String(HEIGHT)}" role="img" aria-label="${title}">`,
    `<title>${title}</title>`,
    `<rect width="${String(width)}" height="${String(HEIGHT)}" rx="5" fill="#0b151e"/>`,
    `<rect width="${String(left)}" height="${String(HEIGHT)}" rx="5" fill="#13302e"/>`,
    `<rect x="${String(left - 5)}" width="5" height="${String(HEIGHT)}" fill="#13302e"/>`,
    `<rect x="0.5" y="0.5" width="${String(width - 1)}" height="${String(HEIGHT - 1)}" rx="4.5" fill="none" stroke="#2f5a55"/>`,
    // The Code City mark: three towers on a ground line.
    `<g transform="translate(${String(PAD)} 6) scale(0.6667)" fill="none" stroke="#81dcc6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18V9l6-3v12m0-5 6-3v8m0-13 6-3v16M2 21h20"/></g>`,
    `<g font-family="Verdana,DejaVu Sans,Geneva,sans-serif" font-size="${String(FONT_SIZE)}">`,
    `<text x="${String(PAD + MARK + 6)}" y="${String(baseline)}" fill="#81dcc6" font-weight="bold" textLength="${String(labelWidth)}" lengthAdjust="spacingAndGlyphs">${label}</text>`,
    `<text x="${String(left + PAD)}" y="${String(baseline)}" fill="#e8f4f1" textLength="${String(messageWidth)}" lengthAdjust="spacingAndGlyphs">${escapeXml(message)}</text>`,
    `</g>`,
    `</svg>`,
  ].join('');
}

export type SnippetFormat = 'markdown' | 'html';

/**
 * Embed code for a README: the badge (or passport) image, committed next to
 * the README as `file`, linking to the live city at `url`.
 */
export function embedSnippet(
  format: SnippetFormat,
  file: string,
  url: string,
  alt: string,
  width?: number,
): string {
  if (format === 'html') {
    const size = width === undefined ? '' : ` width="${String(width)}"`;
    return `<a href="${escapeXml(url)}"><img src="${escapeXml(file)}" alt="${escapeXml(alt)}"${size}></a>`;
  }
  const safeAlt = alt.replace(/[[\]]/g, '');
  return `[![${safeAlt}](${file})](${url})`;
}

/**
 * Code to embed the interactive city in a web page: an iframe of the city in
 * embed mode, lazily loaded, with an accessible title.
 */
export function iframeSnippet(url: string, title: string, width = 800, height = 450): string {
  return (
    `<iframe src="${escapeXml(url)}" title="${escapeXml(title)}" width="${String(width)}" ` +
    `height="${String(height)}" style="border:0;border-radius:12px;max-width:100%" ` +
    `loading="lazy" allow="fullscreen" allowfullscreen></iframe>`
  );
}
