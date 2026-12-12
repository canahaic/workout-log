// Backups: export / share, the "back up now" reminder, daily snapshots kept
// on this device (to undo mistakes), import (merge) and delete all.
import { MUSCLE_IDS } from './config.js';
import { $, entries, escapeHtml, localDateStr, longDate, plural } from './util.js';
import { workouts, settings, normalizeSettings, setWorkouts, saveWorkouts, saveSettings } from './store.js';
import { toast } from './ui.js';

/* ---------- Export and share ---------- */
const backupJson = () => JSON.stringify({ app: 'Workout Log', version: 4, exportedAt: new Date().toISOString(), workouts, settings }, null, 2);
const backupName = () => `workout-backup-${localDateStr(new Date())}.json`;

function download(json) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = backupName();
  a.click();
  URL.revokeObjectURL(url);
}
function markBackedUp() {
  settings.lastBackup = new Date().toISOString();
  settings.backupSnooze = '';
  saveSettings();
}
function exportBackup() {
  download(backupJson());
  markBackedUp();
}
// Opens the phone's share menu with the backup file (Drive, email, Files…);
// browsers that can't share files download it instead. Cancelling the share
// menu doesn't count as a backup.
export async function shareBackup() {
  const json = backupJson(), file = new File([json], backupName(), { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Workout Log backup' });
      markBackedUp();
      toast('Backup saved');
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  download(json);
  markBackedUp();
  toast('Backup downloaded');
}

/* ---------- Reminder ---------- */
const DAY = 864e5;
// Due when there's data, reminders are on, the interval has passed since the
// last backup (or there never was one) and it isn't snoozed.
export function backupDue(now = Date.now()) {
  if (!settings.backupDays || !workouts.length) return false;
  if (settings.backupSnooze && now < Date.parse(settings.backupSnooze)) return false;
  return !settings.lastBackup || now - Date.parse(settings.lastBackup) >= settings.backupDays * DAY;
}
function lastBackupText() {
  if (!settings.lastBackup) return 'Not backed up yet';
  const days = Math.floor((Date.now() - Date.parse(settings.lastBackup)) / DAY);
  return `Last backup ${days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`;
}
// The banner on Today.
export function renderBackupBanner() {
  const due = backupDue();
  $('backupBanner').classList.toggle('hidden', !due);
  if (due) $('backupBannerText').textContent = lastBackupText();
}

/* ---------- Daily snapshots (IndexedDB, last 14 days) ---------- */
const SNAP_DB = 'workoutLogSnapshots', SNAP_STORE = 'snapshots', KEEP = 14;
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SNAP_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(SNAP_STORE, { keyPath: 'day' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SNAP_STORE, mode), req = fn(tx.objectStore(SNAP_STORE));
    tx.oncomplete = () => { db.close(); resolve(req?.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
export async function listSnapshots() {
  return ((await withStore('readonly', st => st.getAll())) || []).sort((a, b) => b.day.localeCompare(a.day));
}
// Once a day, the first time the app opens: a copy of everything as it was
// before that day's changes.
export async function takeDailySnapshot() {
  if (!workouts.length || !('indexedDB' in window)) return;
  const day = localDateStr(new Date()), all = await listSnapshots();
  if (all.some(s => s.day === day)) return;
  await withStore('readwrite', st => st.put({ day, savedAt: new Date().toISOString(), workouts, settings }));
  const old = [day, ...all.map(s => s.day)].slice(KEEP);
  if (old.length) await withStore('readwrite', st => { old.forEach(d => st.delete(d)); });
}
// Restores the workouts and exercise library of a snapshot; your
// preferences (theme, unit, reminders…) stay as they are.
async function restoreSnapshot(day) {
  const snap = (await listSnapshots()).find(s => s.day === day);
  if (!snap) return;
  if (!confirm(`Replace the workouts on this device with the snapshot from ${longDate(day)} (${snap.workouts.length} ${entries(snap.workouts.length)})? Anything logged since then will be lost.`)) return;
  const inc = normalizeSettings(snap.settings);
  settings.exercises = inc.exercises;
  settings.hidden = inc.hidden;
  settings.goals = inc.goals;
  setWorkouts(snap.workouts);
  saveSettings({ quiet: true });
  MUSCLE_IDS.forEach(m => { $('goal-' + m).value = settings.goals[m]; });
  saveWorkouts();
  toast(`Restored the ${longDate(day)} snapshot`);
}
export async function renderBackupSettings() {
  $('lastBackupText').textContent = lastBackupText();
  let snaps = [];
  try { snaps = await listSnapshots(); } catch { /* storage unavailable */ }
  $('snapshotList').innerHTML = snaps.length ? snaps.map(s => `<div class="snap-row">
      <span>${escapeHtml(longDate(s.day))}<small>${s.workouts.length} ${entries(s.workouts.length)}</small></span>
      <button type="button" class="link-btn" data-restore-snap="${escapeHtml(s.day)}">Restore</button>
    </div>`).join('') : '<p class="meta">The first snapshot is saved the next time you open the app with some workouts logged.</p>';
}

// Merges a backup into this device: new entries are added (matched by id),
// and its exercise settings and goals only fill in what this device lacks.
async function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.workouts;
    if (!Array.isArray(incoming)) throw new Error('This file does not look like a Workout Log backup.');
    const seen = new Set(workouts.map(w => w.id));
    let added = 0;
    incoming.forEach(w => {
      if (!w?.id || seen.has(w.id) || typeof w.exercise !== 'string' || !Array.isArray(w.sets)) return;
      workouts.push({ ...w, isDeload: !!w.isDeload, sore: !!w.sore });
      seen.add(w.id);
      added++;
    });
    if (data.settings) {
      const inc = normalizeSettings(data.settings);
      Object.entries(inc.exercises).forEach(([k, p]) => { settings.exercises[k] ||= p; });
      MUSCLE_IDS.forEach(m => { settings.goals[m] ||= inc.goals[m]; });
      saveSettings({ quiet: true });
      MUSCLE_IDS.forEach(m => { $('goal-' + m).value = settings.goals[m]; });
    }
    saveWorkouts();
    alert(`Backup imported. ${added} new ${entries(added)} added.`);
  } catch (err) {
    alert('Could not import backup: ' + err.message);
  }
  e.target.value = '';
}

function deleteAll() {
  if (!confirm('Delete all workout data stored in this browser? You can still restore a recent daily snapshot from this section afterwards.')) return;
  setWorkouts([]);
  saveWorkouts();
  toast('All workout data deleted');
}

export function initBackup() {
  // Ask the browser not to clear this app's data when the phone is low on space.
  navigator.storage?.persist?.().catch(() => {});
  takeDailySnapshot().catch(() => {});
  $('exportBtn').addEventListener('click', exportBackup);
  $('shareBackupBtn').addEventListener('click', shareBackup);
  $('backupNow').addEventListener('click', shareBackup);
  $('backupLater').addEventListener('click', () => {
    settings.backupSnooze = new Date(Date.now() + DAY).toISOString();
    saveSettings();
  });
  $('snapshotList').addEventListener('click', e => {
    const b = e.target.closest('[data-restore-snap]');
    if (b) restoreSnapshot(b.dataset.restoreSnap);
  });
  document.querySelector('[data-fold="backup"]').addEventListener('toggle', e => { if (e.target.open) renderBackupSettings(); });
  $('importFile').addEventListener('change', importBackup);
  $('deleteAll').addEventListener('click', deleteAll);
}
