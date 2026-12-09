import './styles.css';
import { App } from './app/app.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

const app = new App(root);
app.start();

if (import.meta.env.DEV) {
  // Handle for manual debugging and local browser checks; not present in production builds.
  (window as unknown as { codecity: App }).codecity = app;
}
