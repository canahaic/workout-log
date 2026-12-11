// Entry point: navigation, re-rendering after data changes, start-up and
// the service worker.
import { $ } from './util.js';
import { onChange, saveSettings } from './store.js';
import { initLog, refreshLog, currentName } from './log.js';
import { initHistory, renderHistory } from './history.js';
import { initCharts, renderCharts } from './charts.js';
import { initSettings, renderSettings, openEditor, applyTheme } from './settings.js';
import { initBackup } from './backup.js';

const isVisible = view => !document.querySelector(`[data-view="${view}"]`).classList.contains('hidden');

function setMenu(open) {
  $('menu').classList.toggle('hidden', !open);
  $('menuBtn').setAttribute('aria-expanded', String(open));
}

function show(view) {
  document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('hidden', s.dataset.view !== view));
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === view));
  setMenu(false);
  window.scrollTo({ top: 0 });
  if (view === 'progress') renderCharts();
  if (view === 'settings') renderSettings(); // the 7-day window may have moved
}

// Any change to workouts or settings re-renders every view that depends on them.
function renderAll() {
  renderHistory();
  renderSettings();
  refreshLog();
  if (isVisible('progress')) renderCharts();
}

// Navigation: hamburger menu and bottom pills share data-tab buttons.
$('menuBtn').addEventListener('click', () => setMenu($('menu').classList.contains('hidden')));
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
document.addEventListener('click', e => { if (!e.target.closest('.menu-wrap')) setMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
$('musclesBtn').addEventListener('click', () => openEditor(currentName()));
window.addEventListener('resize', () => { if (isVisible('progress')) renderCharts(); });

saveSettings({ quiet: true }); // persists settings converted from older versions
applyTheme();
initSettings();
initHistory();
initCharts();
initBackup();
initLog();
renderHistory();
renderSettings();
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
