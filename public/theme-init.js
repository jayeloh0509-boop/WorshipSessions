// Runs before the stylesheet, including on a cached document. Keep the default
// and storage key in sync with getStoredTheme in src/lib/storage.ts.
try {
  if (localStorage.getItem('cv_theme') === 'light') document.documentElement.dataset.theme = 'light';
} catch {
  // Dark is the stylesheet and application default.
}
