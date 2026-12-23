// App state (workouts + settings), loading/saving, and change notifications.
// Views subscribe with onChange(); nothing here touches the page. Saving never
// throws: when storage is full it puts back what was last saved, tells
// onSaveError() listeners and returns false.
import { STORAGE, UNITS, THEMES, MUSCLE_IDS, OLD_GROUPS, PLANS } from './config.js';
import { exKey, sortNewest } from './util.js';
import { libraryDefault, cleanProfile } from './library.js';
import { cleanEntries, mergeEntries } from './records.js';

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, text) {
  try { localStorage.setItem(key, text); return true; } catch { return false; }
}
function parse(text, fallback) {
  try { return JSON.parse(text) ?? fallback; } catch { return fallback; }
}
const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

// Accepts current settings, settings from a backup, or settings written by
// older versions (six muscle groups, per-exercise units) and returns a clean copy.
export function normalizeSettings(v) {
  v = v && typeof v === 'object' ? v : {};
  const goals = Object.fromEntries(MUSCLE_IDS.map(m => [m, 0]));
  Object.entries(v.goals || {}).forEach(([id, n]) => {
    n = Math.max(0, Math.floor(Number(n) || 0));
    if (MUSCLE_IDS.includes(id)) goals[id] = n;
    else if (OLD_GROUPS[id] && n) OLD_GROUPS[id].forEach(m => { goals[m] ||= n; });
  });
  const exercises = {};
  Object.entries(v.exercises || {}).forEach(([k, p]) => { if (exKey(k)) exercises[exKey(k)] = cleanProfile(p); });
  // Old six-group assignments: the library knows most exercises; otherwise the
  // old group becomes the primary muscle(s).
  Object.entries(v.groups || {}).forEach(([k, g]) => {
    const key = exKey(k);
    if (key && !exercises[key] && !libraryDefault(key) && OLD_GROUPS[g]) {
      exercises[key] = cleanProfile({ primary: OLD_GROUPS[g].slice(0, 2), secondary: OLD_GROUPS[g].slice(2) }, k);
    }
  });
  return {
    unit: UNITS.includes(v.unit) ? v.unit : null,
    showEstimate: v.showEstimate !== false,
    showVolume: v.showVolume === true,
    showPRs: v.showPRs === true,
    theme: v.theme in THEMES ? v.theme : 'default',
    hidden: Array.isArray(v.hidden) ? [...new Set(v.hidden.map(exKey).filter(k => libraryDefault(k)))] : [],
    split: v.split === 'none' || Object.hasOwn(PLANS, v.split) ? v.split : 'ppl',   // training split, 'none' = no fixed plan
    splitFocus: v.splitFocus !== false,                    // alternate focus days, for splits that have them
    stallThreshold: clampInt(v.stallThreshold, 2, 6, 3),
    soreThreshold: clampInt(v.soreThreshold, 2, 4, 2),
    restSeconds: clampInt(v.restSeconds, 0, 600, 120),
    holdCountdown: clampInt(v.holdCountdown, 0, 30, 5),        // get-ready seconds before a timed hold
    haptics: v.haptics !== false,
    clickSound: v.clickSound !== false,
    goalSort: ['default', 'most', 'least'].includes(v.goalSort) ? v.goalSort : 'default',
    recentWeeks: clampInt(v.recentWeeks, 1, 26, 4),        // window for "recent best" comparisons
    bodyweight: Number(v.bodyweight) > 0 ? Number(v.bodyweight) : '',   // for bodyweight exercises; '' = not given
    bodyweightUnit: UNITS.includes(v.bodyweightUnit) ? v.bodyweightUnit : (UNITS.includes(v.unit) ? v.unit : 'lbs'),
    backupDays: clampInt(v.backupDays, 0, 90, 7),          // backup reminder interval, 0 = off
    lastBackup: typeof v.lastBackup === 'string' ? v.lastBackup : '',
    backupSnooze: typeof v.backupSnooze === 'string' ? v.backupSnooze : '',
    goals,
    exercises,
  };
}

// What storage held when we last read or wrote it, to notice other tabs' changes.
let savedWorkouts = read(STORAGE.workouts);
let savedSettings = read(STORAGE.settings);

const parseWorkouts = text => cleanEntries(parse(text, []), { repairIds: true }).good;
// Entries that can't be used would stop the app from starting. They're left
// out, and what was stored is kept aside in case it can be repaired by hand.
function firstLoad() {
  const stored = parse(savedWorkouts, null);
  const { good, bad } = cleanEntries(stored, { repairIds: true });
  if (bad.length || (savedWorkouts && !Array.isArray(stored))) write(STORAGE.damaged, Array.isArray(stored) ? JSON.stringify(bad) : savedWorkouts);
  return good;
}

export let workouts = firstLoad();
export const settings = normalizeSettings(parse(savedSettings, {}));
// Older versions chose the unit per exercise: start from the most recent one.
settings.unit ||= ([...workouts].sort(sortNewest)[0]?.unit === 'kg' ? 'kg' : 'lbs');

export const unit = () => settings.unit;

// Incremented whenever workouts or settings change, so derived data can be cached.
let version = 0;
export const dataVersion = () => version;

const listeners = [], errorListeners = [];
export const onChange = fn => listeners.push(fn);        // fn({ external }): external = changed in another tab
export const onSaveError = fn => errorListeners.push(fn);
const notify = (info = {}) => { version++; listeners.forEach(fn => fn(info)); };
const saveFailed = () => errorListeners.forEach(fn => fn());

export function setWorkouts(list) { workouts = list; version++; }

export function saveWorkouts() {
  // Saved by another tab in the meantime: keep its changes as well as ours.
  const stored = read(STORAGE.workouts);
  if (stored !== null && stored !== savedWorkouts) workouts = mergeEntries(parseWorkouts(savedWorkouts), workouts, parseWorkouts(stored));
  const text = JSON.stringify(workouts);
  if (!write(STORAGE.workouts, text)) {
    workouts = parseWorkouts(savedWorkouts);
    notify();
    saveFailed();
    return false;
  }
  savedWorkouts = text;
  notify();
  return true;
}
export function saveSettings({ quiet = false } = {}) {
  version++;
  const text = JSON.stringify(settings), ok = write(STORAGE.settings, text);
  if (ok) savedSettings = text;
  if (!quiet) { notify(); if (!ok) saveFailed(); }
  return ok;
}
// For changes that touch both (renaming, importing…): saves both or neither.
export function saveAll() {
  const before = savedSettings;
  if (saveSettings({ quiet: true }) && saveWorkouts()) return true;
  const settingsFailed = savedSettings === before;
  if (before !== null) { write(STORAGE.settings, before); savedSettings = before; Object.assign(settings, normalizeSettings(parse(before, {}))); }
  if (settingsFailed) { workouts = parseWorkouts(savedWorkouts); saveFailed(); }
  notify();
  return false;
}

// Picks up changes saved by another tab or window of the app.
export function syncFromStorage() {
  const w = read(STORAGE.workouts), s = read(STORAGE.settings);
  const newWorkouts = w !== null && w !== savedWorkouts, newSettings = s !== null && s !== savedSettings;
  if (newWorkouts) { savedWorkouts = w; workouts = parseWorkouts(w); }
  if (newSettings) { savedSettings = s; Object.assign(settings, normalizeSettings(parse(s, {}))); settings.unit ||= 'lbs'; }
  if (newWorkouts || newSettings) notify({ external: true });
}

// Remembered UI state (open Settings sections, the exercise drawer).
export const uiState = parse(read(STORAGE.ui), {}) || {};
export function saveUiState(patch) {
  Object.assign(uiState, patch);
  write(STORAGE.ui, JSON.stringify(uiState));
}
