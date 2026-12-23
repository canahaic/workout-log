// Backups: export / share, the "back up now" reminder, snapshots kept on this
// device (to undo mistakes), import (merge) and delete all.
import { MUSCLE_IDS } from './config.js';
import { $, entries, escapeHtml, localDateStr, longDate, plural } from './util.js';
import { workouts, settings, normalizeSettings, setWorkouts, saveAll, saveWorkouts, saveSettings } from './store.js';
import { cleanEntries } from './records.js';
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
  setTimeout(() => URL.revokeObjectURL(url), 60000); // some browsers read it after the click returns
}
function markBackedUp() {
  settings.lastBackup = new Date().toISOString();
  settings.backupSnooze = '';
  saveSettings();
  $('lastBackupText').textContent = lastBackupText();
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

/* ---------- Snapshots (IndexedDB) ----------
   One a day (key "YYYY-MM-DD"), plus one right before anything that replaces
   or deletes a lot at once (key "YYYY-MM-DDThh:mm:ss.sssZ", with a reason). */
const SNAP_DB = 'workoutLogSnapshots', SNAP_STORE = 'snapshots', KEEP_DAILY = 14, KEEP_SAFETY = 5;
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
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  });
}
const savedAt = s => String(s.savedAt || s.day);
export async function listSnapshots() {
  return ((await withStore('readonly', st => st.getAll())) || []).sort((a, b) => savedAt(b).localeCompare(savedAt(a)));
}
async function putSnapshot(snap) {
  await withStore('readwrite', st => st.put({ savedAt: new Date().toISOString(), workouts, settings, ...snap }));
  const all = await listSnapshots();
  const old = [...all.filter(s => !s.reason).slice(KEEP_DAILY), ...all.filter(s => s.reason).slice(KEEP_SAFETY)];
  if (old.length) await withStore('readwrite', st => { old.forEach(s => st.delete(s.day)); });
}
// Once a day, the first time the app is opened or returned to: a copy of
// everything as it was before that day's changes.
export async function takeDailySnapshot() {
  if (!workouts.length || !('indexedDB' in window)) return;
  const day = localDateStr(new Date());
  if ((await listSnapshots()).some(s => s.day === day)) return;
  await putSnapshot({ day });
}
// Right before replacing or deleting a lot. False if it couldn't be saved.
async function takeSafetySnapshot(reason) {
  if (!workouts.length) return true;
  try { await putSnapshot({ day: new Date().toISOString(), reason }); return true; } catch { return false; }
}
const snapTime = s => new Date(savedAt(s)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const snapLabel = s => (s.reason ? `${longDate(localDateStr(new Date(savedAt(s))))}, ${snapTime(s)}` : longDate(s.day));

// Restores the workouts and exercise library of a snapshot; your
// preferences (theme, unit, reminders…) stay as they are.
async function restoreSnapshot(day) {
  const snap = (await listSnapshots()).find(s => s.day === day);
  if (!snap) return;
  const list = cleanEntries(snap.workouts, { repairIds: true }).good;
  if (!confirm(`Replace the workouts on this device with the snapshot from ${snapLabel(snap)} (${list.length} ${entries(list.length)})? What you have now is kept as a snapshot too, so you can switch back.`)) return;
  if (!(await takeSafetySnapshot('Before restoring')) && !confirm('A copy of your current workouts could not be saved, so this can\'t be undone. Restore anyway?')) return;
  const inc = normalizeSettings(snap.settings);
  Object.assign(settings, { exercises: inc.exercises, hidden: inc.hidden, goals: inc.goals });
  setWorkouts(list);
  if (saveAll()) toast(`Restored the ${snapLabel(snap)} snapshot`);
  renderBackupSettings();
}
export async function renderBackupSettings() {
  $('lastBackupText').textContent = lastBackupText();
  let snaps = [];
  try { snaps = await listSnapshots(); } catch { /* storage unavailable */ }
  $('snapshotList').innerHTML = snaps.length ? snaps.map(s => `<div class="snap-row">
      <span>${escapeHtml(snapLabel(s))}<small>${s.reason ? `${escapeHtml(s.reason)} · ` : ''}${s.workouts.length} ${entries(s.workouts.length)}</small></span>
      <button type="button" class="link-btn" data-restore-snap="${escapeHtml(s.day)}">Restore</button>
    </div>`).join('') : '<p class="meta">The first snapshot is saved the next time you open the app with some workouts logged.</p>';
}

/* ---------- Import ---------- */
// Preferences a backup may set on a device that has nothing logged yet.
const PREFERENCES = ['unit', 'showEstimate', 'showVolume', 'showPRs', 'theme', 'stallThreshold', 'soreThreshold',
  'restSeconds', 'holdCountdown', 'haptics', 'clickSound', 'goalSort', 'recentWeeks', 'backupDays', 'hidden'];

// Merges a backup into this device: new entries are added (matched by id),
// and its exercise settings, goals and bodyweight only fill in what this
// device lacks. On a new device your preferences come along too. Every entry
// is checked first; unusable ones are left out. Returns { added, bad }.
export function mergeBackup(data) {
  const incoming = Array.isArray(data) ? data : data?.workouts;
  if (!Array.isArray(incoming)) throw new Error('This file does not look like a Workout Log backup.');
  const { good, bad } = cleanEntries(incoming);
  const seen = new Set(workouts.map(w => w.id)), newDevice = !workouts.length;
  const added = good.filter(w => !seen.has(w.id) && seen.add(w.id));
  if (data.settings && typeof data.settings === 'object') {
    const inc = normalizeSettings(data.settings);
    Object.entries(inc.exercises).forEach(([k, p]) => { settings.exercises[k] ||= p; });
    MUSCLE_IDS.forEach(m => { settings.goals[m] ||= inc.goals[m]; });
    if (!settings.bodyweight && inc.bodyweight) Object.assign(settings, { bodyweight: inc.bodyweight, bodyweightUnit: inc.bodyweightUnit });
    if (newDevice) PREFERENCES.forEach(k => { if (k in data.settings && inc[k] !== null) settings[k] = inc[k]; });
  }
  setWorkouts([...workouts, ...added]);
  return { added: added.length, bad: bad.length };
}
async function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    await takeSafetySnapshot('Before importing');
    const { added, bad } = mergeBackup(data);
    if (saveAll()) alert(`Backup imported. ${added} new ${entries(added)} added.${bad ? ` ${plural(bad, 'damaged record')} in the file couldn't be read and ${bad === 1 ? 'was' : 'were'} skipped.` : ''}`);
  } catch (err) {
    alert('Could not import backup: ' + (err instanceof SyntaxError ? 'the file is not a valid backup file.' : err.message));
  }
  e.target.value = '';
  renderBackupSettings();
}

async function deleteAll() {
  if (!workouts.length) return toast('There are no workouts to delete');
  if (!confirm(`Delete all ${workouts.length} logged ${entries(workouts.length)} from this browser? A snapshot is saved first, so you can restore them from this section.`)) return;
  if (!(await takeSafetySnapshot('Before deleting everything')) && !confirm('A snapshot could not be saved, so this can\'t be undone. Delete everything anyway?')) return;
  setWorkouts([]);
  if (saveWorkouts()) toast('All workout data deleted');
  renderBackupSettings();
}

export function initBackup() {
  // Ask the browser not to clear this app's data when the phone is low on space.
  navigator.storage?.persist?.().catch(() => {});
  takeDailySnapshot().catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') takeDailySnapshot().catch(() => {}); });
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
