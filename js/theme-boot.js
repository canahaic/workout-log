// Runs before first paint (classic script in <head>) so a saved theme never
// flashes the default colors. Keep this list in step with THEMES in config.js.
try {
  const theme = JSON.parse(localStorage.getItem('simpleWorkoutLog_settings_v1') || '{}').theme;
  const colors = { amoled: '#000000', light: '#f2f6f6', desktop: '#000080', aerobics: '#fff4d6', lcd: '#9bbc0f', chrome: '#1d2228' };
  if (colors[theme]) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors[theme]);
  }
} catch { /* no saved settings yet */ }
