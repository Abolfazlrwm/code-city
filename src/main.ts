import './styles.css';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root element');
}

root.innerHTML = `
  <header class="topbar">
    <h1 class="brand">Code City <span class="brand-fa" lang="fa">شهر کد</span></h1>
  </header>
`;
