import './styles.css';
import { App } from './app/app.ts';
import { useLocale } from './app/locale.ts';
import { loadPreferences, savePreferences } from './app/preferences.ts';
import { detectLocale, getLocale } from './i18n/i18n.ts';
import { WebGLUnavailableError } from './render/stage.ts';
import { h, relabel } from './ui/dom.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

// The language must be known before the interface is built.
useLocale(detectLocale(loadPreferences().locale, navigator.languages));

try {
  const app = new App(root);
  app.start();
  if (import.meta.env.DEV) {
    // Available for local debugging only; production has no global app object.
    (window as unknown as { codecity: App }).codecity = app;
  }
} catch (error) {
  if (!(error instanceof WebGLUnavailableError)) throw error;
  root.replaceChildren(
    h(
      'main',
      { class: 'card unsupported', attrs: { 'aria-labelledby': 'graphics-title' } },
      h('h1', { i18n: 'app.name' }),
      h('h2', { id: 'graphics-title', i18n: 'webgl.title' }),
      h('p', { i18n: 'webgl.body' }),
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
              useLocale(locale);
              savePreferences({ ...loadPreferences(), locale });
              relabel(document.body);
            },
          },
        }),
      ),
    ),
  );
}
