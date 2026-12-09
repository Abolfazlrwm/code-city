import { formatDate, t, textDirection } from '../i18n/i18n.ts';

/**
 * Draw the caption every exported picture carries (photos, screenshots and
 * each frame of a video): the repository and the date of the data it shows,
 * so a shared image always says what it is.
 */
export function drawCaption(canvas: HTMLCanvasElement, repo: string, date: number): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  const unit = Math.max(12, Math.round(Math.min(width, height) * 0.022));
  const band = unit * 4.2;
  const gradient = context.createLinearGradient(0, height - band * 1.6, 0, height);
  gradient.addColorStop(0, 'rgba(6, 12, 19, 0)');
  gradient.addColorStop(1, 'rgba(6, 12, 19, 0.78)');
  context.fillStyle = gradient;
  context.fillRect(0, height - band * 1.6, width, band * 1.6);
  const rtl = textDirection() === 'rtl';
  const x = rtl ? width - unit * 1.6 : unit * 1.6;
  context.textAlign = rtl ? 'right' : 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#ecf1f0';
  context.font = `650 ${String(Math.round(unit * 1.35))}px ui-monospace, SFMono-Regular, Consolas, monospace`;
  context.direction = 'ltr';
  context.fillText(repo, x, height - unit * 2.4);
  context.fillStyle = '#afc0ca';
  context.font = `500 ${String(Math.round(unit * 0.8))}px system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif`;
  context.direction = rtl ? 'rtl' : 'ltr';
  context.fillText(t('photo.caption', { date: formatDate(date) }), x, height - unit * 1.1);
}
