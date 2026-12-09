import './styles.css';
import { createPlaceholderSkyline } from './render/placeholder.ts';
import { Stage } from './render/stage.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

root.innerHTML = `
  <header class="topbar">
    <h1 class="brand">Code City <span class="brand-fa" lang="fa">شهر کد</span></h1>
  </header>
  <main class="viewport" id="viewport"></main>
`;

const viewport = root.querySelector<HTMLElement>('#viewport');
if (viewport) {
  const stage = new Stage(viewport);
  stage.scene.add(createPlaceholderSkyline());
  stage.controls.autoRotate = true;
  stage.controls.autoRotateSpeed = 0.4;
}
