// Runs before the first paint, so that no other theme flashes. Desktop windows get theirs from Electron.
if (!window.desktop) {
  let theme = null;
  try {
    theme = localStorage.getItem('theme');
  } catch {
    // Storage is blocked: use the default.
  }
  // Dark is the default. "system" leaves the choice to the browser.
  if (theme !== 'system') document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
}
