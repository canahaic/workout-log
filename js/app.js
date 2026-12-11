// Entry point: navigation, re-rendering after data changes, start-up and
// the service worker.
import { plural } from './util.js';
import { workouts, onChange, saveSettings } from './store.js';
import { exerciseIndex } from './exercises.js';
import { nav, setHeader } from './ui.js';
import { initLog, refreshLog } from './log.js';
import { initHistory, renderHistory } from './history.js';
import { initCharts, renderCharts } from './charts.js';
import { initSettings, renderSettings, openEditor, applyTheme } from './settings.js';
import { initBackup } from './backup.js';

const HEADERS = {
  history: () => {
    const days = new Set(workouts.map(w => w.date)).size;
    return { title: 'History', sub: 'Your workouts, day by day', pill: days ? plural(days, 'workout') : '' };
  },
  progress: () => ({ title: 'Progress', sub: 'Estimated one-rep max over time', pill: exerciseIndex().length ? plural(exerciseIndex().length, 'exercise') : '' }),
  settings: () => ({ title: 'Settings', sub: 'Goals, recovery and preferences' }),
};

// Header for screens other than Workout (log.js draws that one).
function renderHeader() {
  if (HEADERS[nav.view]) setHeader(HEADERS[nav.view]());
}

function show(view) {
  nav.view = view;
  document.body.dataset.active = view;
  document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('hidden', s.dataset.view !== view));
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === view);
    if (b.dataset.tab === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0 });
  refreshLog();           // also hides the exercise drawer away from Workout
  renderHeader();
  if (view === 'progress') renderCharts();
  if (view === 'settings') renderSettings(); // the 7-day window may have moved
}

// Any change to workouts or settings re-renders every view that depends on them.
function renderAll() {
  renderHistory();
  renderSettings();
  refreshLog();
  renderHeader();
  if (nav.view === 'progress') renderCharts();
}

document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
document.addEventListener('edit-muscles', e => openEditor(e.detail));
window.addEventListener('resize', () => { if (nav.view === 'progress') renderCharts(); });

saveSettings({ quiet: true }); // persists settings converted from older versions
applyTheme();
initSettings();
initHistory();
initCharts();
initBackup();
initLog();
renderHistory();
renderSettings();
show('log');
onChange(renderAll);

// Offline support; reloads once when a new version takes over.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then(reg => reg?.update())
    .catch(console.error);
}
