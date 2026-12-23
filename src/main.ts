import './style.css';
import { App } from './core/App';

const container = document.querySelector<HTMLDivElement>('#app');

if (!container) {
  throw new Error('Root element #app not found');
}

try {
  const app = new App(container);
  app.start();

  window.addEventListener(
    'pagehide',
    () => app.dispose(),
    { once: true },
  );

  if (import.meta.hot) {
    import.meta.hot.dispose(() => app.dispose());
  }
} catch (error) {
  container.textContent =
    'FLYBY could not start. WebGL may be unavailable in this browser.';
  console.error(error);
}
