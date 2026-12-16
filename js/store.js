// App state (workouts + settings), loading/saving, and change notifications.
// Views subscribe with onChange(); nothing here touches the page.
import { STORAGE, FORMULAS, UNITS, THEMES, MUSCLE_IDS, OLD_GROUPS } from './config.js';
import { exKey, sortNewest, stepFor } from './util.js';
import { libraryDefault, cleanProfile } from './library.js';

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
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
    formula: FORMULAS.includes(v.formula) ? v.formula : 'epley',
    unit: UNITS.includes(v.unit) ? v.unit : null,
    showEstimate: v.showEstimate !== false,
    showVolume: v.showVolume === true,
    showPRs: v.showPRs === true,
    theme: v.theme in THEMES ? v.theme : 'default',
    hidden: Array.isArray(v.hidden) ? [...new Set(v.hidden.map(exKey).filter(k => libraryDefault(k)))] : [],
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

export let workouts = (a => (Array.isArray(a) ? a : []))(readJson(STORAGE.workouts, []));
export const settings = normalizeSettings(readJson(STORAGE.settings, {}));
// Older versions chose the unit per exercise: start from the most recent one.
settings.unit ||= ([...workouts].sort(sortNewest)[0]?.unit === 'kg' ? 'kg' : 'lbs');

export const unit = () => settings.unit;
export const unitStep = (u = settings.unit) => stepFor(u);

// Incremented whenever workouts change, so derived data can be cached.
let version = 0;
export const dataVersion = () => version;

const listeners = [];
export const onChange = fn => listeners.push(fn);
const notify = () => listeners.forEach(fn => fn());

export function setWorkouts(list) { workouts = list; }

export function saveWorkouts() {
  localStorage.setItem(STORAGE.workouts, JSON.stringify(workouts));
  version++;
  notify();
}
export function saveSettings({ quiet = false } = {}) {
  localStorage.setItem(STORAGE.settings, JSON.stringify(settings));
  if (!quiet) notify();
}

// Remembered UI state (open Settings sections, the exercise drawer).
export const uiState = readJson(STORAGE.ui, {}) || {};
export function saveUiState(patch) {
  Object.assign(uiState, patch);
  try { localStorage.setItem(STORAGE.ui, JSON.stringify(uiState)); } catch { /* storage unavailable */ }
}
