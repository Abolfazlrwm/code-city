import './styles.css';
import { App } from './app/app.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

new App(root).start();
