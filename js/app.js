// Entry point: navigation, re-rendering after data changes, start-up and
// the service worker.
import { $ } from './util.js';
import { onChange, saveSettings } from './store.js';
import { nav, toast } from './ui.js';
import { initLog, refreshLog, showToday } from './log.js';
import { initHistory, renderHistory } from './history.js';
import { initCharts, renderCharts } from './charts.js';
import { initSettings, renderSettings, openEditor, applyTheme } from './settings.js';
import { initBackup } from './backup.js';

let lastTab = 'train';  // where Settings goes back to

function show(view) {
  if (view !== 'settings') lastTab = view;
  nav.view = view;
  document.body.dataset.active = view;
  document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('hidden', s.dataset.view !== view));
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === view);
    if (b.dataset.tab === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0 });
  if (view === 'train') refreshLog();
  if (view === 'progress') { renderSettings(); renderCharts(); } // the 7-day window may have moved
}

// Any change to workouts or settings re-renders every view that depends on them.
function renderAll() {
  renderHistory();
  renderSettings();
  refreshLog();
  if (nav.view === 'progress') renderCharts();
}

document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
$('openSettings').addEventListener('click', () => show('settings'));
$('closeSettings').addEventListener('click', () => show(lastTab));
document.addEventListener('edit-muscles', e => openEditor(e.detail));
window.addEventListener('resize', () => { if (nav.view === 'progress') renderCharts(); });

// Phone back button. The app keeps one spare history step (added on a tap, as
// Android ignores steps added without one). Each back press uses it up:
// an open sheet closes, any other screen returns to Train home, and on Train
// home the first press shows a hint and a second press within 2 s closes the app.
let armed = false;
let lastHomeBack = 0;
const isHome = () => nav.view === 'train' && document.body.dataset.mode === 'today' && !document.querySelector('dialog[open]');
const arm = () => { if (!armed) { history.pushState({ app: true }, ''); armed = true; } };
document.addEventListener('click', arm);
window.addEventListener('popstate', () => {
  armed = false;
  const open = [...document.querySelectorAll('dialog[open]')].pop();
  if (open) open.close();
  else if (!isHome()) { if (nav.view !== 'train') show('train'); showToday(); }
  else if (Date.now() - lastHomeBack < 2000) { history.back(); return; } // leave the app
  else { lastHomeBack = Date.now(); toast('Press back again to close'); }
  arm();
});

saveSettings({ quiet: true }); // persists settings converted from older versions
applyTheme();
initSettings();
initHistory();
initCharts();
initBackup();
initLog();
renderHistory();
renderSettings();
show('train');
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
