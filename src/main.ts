import './styles.css';
import { App } from './app/app.ts';
import { useLocale } from './app/locale.ts';
import { loadPreferences } from './app/preferences.ts';
import { detectLocale } from './i18n/i18n.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

// The language must be known before the interface is built.
useLocale(detectLocale(loadPreferences().locale, navigator.languages));

const app = new App(root);
app.start();

if (import.meta.env.DEV) {
  // Handle for manual debugging and local browser checks; not present in production builds.
  (window as unknown as { codecity: App }).codecity = app;
}
