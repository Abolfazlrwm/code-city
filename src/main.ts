import './styles.css';
import { App } from './app/app.ts';
import { useLocale } from './app/locale.ts';
import { loadPreferences, savePreferences } from './app/preferences.ts';
import type { Locale } from './i18n/i18n.ts';
import { detectLocale, getLocale, loadLocale } from './i18n/i18n.ts';
import { WebGLUnavailableError } from './render/graphicsError.ts';
import { h, relabel } from './ui/dom.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

/** Load a language's strings and use it; English (bundled) if they cannot be fetched. */
async function chooseLocale(locale: Locale): Promise<void> {
  try {
    await loadLocale(locale);
    useLocale(locale);
  } catch {
    useLocale('en');
  }
}

// The language must be known before the interface is built.
await chooseLocale(detectLocale(loadPreferences().locale, navigator.languages));

/** Resolves once the page has painted (or soon, in a tab that is not drawing). */
function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, 200);
    requestAnimationFrame(() => {
      setTimeout(() => {
        clearTimeout(fallback);
        resolve();
      }, 0);
    });
  });
}

class RendererDownloadError extends Error {}

try {
  const app = new App(root);
  // The interface paints first; the 3D stage (a WebGL context) is built next.
  await afterPaint();
  const runtime = await import('./app/sceneRuntime.ts').catch((error: unknown) => {
    throw new RendererDownloadError('Could not load the renderer', { cause: error });
  });
  app.start(runtime);
  if (import.meta.env.DEV) {
    // Available for local debugging only (once started); production has no global app object.
    (window as unknown as { codecity: App }).codecity = app;
  }
} catch (error) {
  const runtimeDownloadFailed = error instanceof RendererDownloadError;
  if (!runtimeDownloadFailed && !(error instanceof WebGLUnavailableError)) throw error;
  root.replaceChildren(
    h(
      'main',
      { class: 'card unsupported', attrs: { 'aria-labelledby': 'graphics-title' } },
      h('h1', { i18n: 'app.name' }),
      h('h2', {
        id: 'graphics-title',
        i18n: runtimeDownloadFailed ? 'error.download.title' : 'webgl.title',
      }),
      h('p', { i18n: runtimeDownloadFailed ? 'error.download.body' : 'webgl.body' }),
      h(
        'div',
        { class: 'action-row' },
        h('button', {
          class: 'button primary',
          i18n: 'error.retry',
          on: {
            click: () => {
              window.location.reload();
            },
          },
        }),
        h('button', {
          class: 'button',
          i18n: 'locale.other',
          i18nAttrs: { title: 'locale.switch', lang: 'locale.otherCode' },
          on: {
            click: () => {
              const locale = getLocale() === 'fa' ? 'en' : 'fa';
              void chooseLocale(locale).then(() => {
                savePreferences({ ...loadPreferences(), locale: getLocale() });
                relabel(document.body);
              });
            },
          },
        }),
      ),
    ),
  );
}
