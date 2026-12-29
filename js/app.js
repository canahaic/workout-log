// Entry point: navigation, re-rendering after data changes, start-up and
// the service worker.
import { onChange, onSaveError, saveSettings, syncFromStorage } from './store.js';
import { nav, toast } from './ui.js';
import { initLog, refreshLog, showToday, isLogging } from './log.js';
import { initHistory, renderHistory } from './history.js';
import { initCharts, renderCharts } from './charts.js';
import { initSetsChart, renderSetsChart } from './setschart.js';
import { initSettings, renderSettings, renderProgress, openEditor, applyTheme } from './settings.js';
import { initBackup } from './backup.js';

function show(view) {
  nav.view = view;
  document.body.dataset.active = view;
  document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('hidden', s.dataset.view !== view));
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === view);
    if (b.dataset.tab === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0 });
  renderView();
}

// Draws the screen that's showing; the others are drawn when they're opened.
function renderView(info) {
  if (nav.view === 'train') refreshLog(info);
  if (nav.view === 'progress') { renderProgress(); renderSetsChart(); renderCharts(); }
  if (nav.view === 'history') renderHistory();
  if (nav.view === 'settings') renderSettings();
}
// Any change to workouts or settings. The Train tab also keeps the open
// exercise in step (its unit, for one), so it always hears about it.
function renderAll(info) {
  applyTheme();
  if (nav.view !== 'train') refreshLog(info);
  renderView(info);
}

document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
document.addEventListener('edit-muscles', e => openEditor(e.detail));
window.addEventListener('resize', () => { if (nav.view === 'progress') { renderSetsChart(); renderCharts(); } });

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

// Another tab or window of the app saved something.
window.addEventListener('storage', syncFromStorage);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncFromStorage(); });

onSaveError(() => alert('This couldn\'t be saved: the browser\'s storage is full or turned off. Your last change was not kept, but everything saved before is safe. Make a backup in Settings → Backup & data, then free up some space and try again.'));

saveSettings({ quiet: true }); // persists settings converted from older versions
applyTheme();
initSettings();
initHistory();
initCharts();
initSetsChart();
initBackup();
initLog();
show('train');
onChange(renderAll);

/* ---------- Offline support and updates ----------
   The app opens from its saved copy (instant, even with one bar of signal)
   and asks the service worker to look for a newer version in the background.
   A new version is loaded right away when nothing is going on, otherwise the
   next time the app is opened or returned to with no exercise open. */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const sw = navigator.serviceWorker;
  let updateReady = false, lastCheck = 0;
  const busy = () => isLogging() || nav.view !== 'train' || !!document.querySelector('dialog[open]');
  const applyUpdate = () => { if (updateReady && !busy()) location.reload(); };
  const check = async () => {
    if (Date.now() - lastCheck < 36e5) return;
    lastCheck = Date.now();
    const reg = await sw.ready;
    reg.update().catch(() => {});      // offline: try again later
    reg.active?.postMessage('check-for-update');
  };
  sw.addEventListener('message', e => {
    if (e.data !== 'updated') return;
    updateReady = true;
    applyUpdate();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    applyUpdate();
    check().catch(() => {});
  });
  sw.register('./sw.js', { updateViaCache: 'none' }).then(check).catch(console.error);
}
