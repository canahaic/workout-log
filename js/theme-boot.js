// Runs before first paint (classic script in <head>) so a saved light or
// AMOLED theme never flashes the default colors.
try {
  const theme = JSON.parse(localStorage.getItem('simpleWorkoutLog_settings_v1') || '{}').theme;
  if (theme === 'amoled' || theme === 'light') document.documentElement.dataset.theme = theme;
} catch { /* no saved settings yet */ }
