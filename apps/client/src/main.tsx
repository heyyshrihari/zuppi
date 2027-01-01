import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { connectDesktop, controller, desktop } from './dictation';
import { startHistory } from './history';
import { rememberLanguage } from './languages';
import { startTheme } from './theme';
import './tokens.css';
import './styles.css';

if (desktop) {
  document.documentElement.dataset.desktop = desktop.platform;
  document.documentElement.dataset.material = String(desktop.hasMaterial);
  connectDesktop(desktop);
  startHistory();
}
startTheme();
rememberLanguage();
// Release the microphone even if the page is kept in the back/forward cache.
window.addEventListener('pagehide', () => controller.cancel());
void controller.initialize();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
