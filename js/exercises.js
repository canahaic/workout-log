// Exercises: muscle profiles, logged-exercise index, search, ExRx links,
// and renaming/merging/deleting.
import { muscleLabel, muscleRegion } from './config.js';
import { exKey, sortNewest, escapeHtml } from './util.js';
import { libraryDefault, LIBRARY_NAMES, cleanProfile, sameMuscles, sameSetup } from './library.js';
import { workouts, settings, setWorkouts, dataVersion } from './store.js';

/* ---------- Muscle profiles ---------- */
// Your own setting for an exercise wins over the library default.
export const profileFor = name => settings.exercises[exKey(name)] || libraryDefault(name) || null;
export const hasMuscles = p => !!p && p.primary.length + p.secondary.length > 0;
export const primaryOf = name => { const p = profileFor(name); return hasMuscles(p) ? p.primary : []; };
// How an exercise is measured: 'weight' (× reps), 'bodyweight' (added load × reps) or 'time' (a hold).
export const typeOf = name => profileFor(name)?.type || 'weight';
export const perSide = name => !!profileFor(name)?.side;

export function muscleSummary(p) {
  if (!hasMuscles(p)) return '';
  const parts = p.primary.map(muscleLabel);
  if (p.secondary.length) parts.push('½ ' + p.secondary.map(muscleLabel).join(', '));
  return parts.join(' · ');
}

// Matches by exercise name, or by any muscle or body region it works ("chest", "delts", "legs").
export function matchesSearch(name, q) {
  if (!q || exKey(name).includes(q)) return true;
  const p = profileFor(name);
  if (!hasMuscles(p)) return false;
  const ms = [...p.primary, ...p.secondary];
  const extra = [
    ms.some(m => m.endsWith('delt')) && 'delts deltoids',
    ms.includes('uback') && 'traps rhomboids',
    ms.includes('hams') && 'hams',
  ].filter(Boolean);
  return exKey([...ms.map(muscleLabel), ...ms.map(muscleRegion), ...extra].join(' ')).includes(q);
}

/* ---------- ExRx links ---------- */
// Your own link, the library's, or an ExRx site search.
export function exrxUrl(name) {
  return settings.exercises[exKey(name)]?.url || libraryDefault(name)?.url ||
    'https://www.google.com/search?q=' + encodeURIComponent('site:exrx.net ' + String(name).trim());
}
export function exrxLink(name, text = name, cls = 'ex-name') {
  return `<a class="${cls}" href="${escapeHtml(exrxUrl(name))}" target="_blank" rel="noopener" title="Open ${escapeHtml(name)} on ExRx.net">${escapeHtml(text)}</a>`;
}

export const isHidden = name => settings.hidden.includes(exKey(name));

/* ---------- Logged exercises (cached until workouts change) ---------- */
let cache = { version: -1 };
function logIndex() {
  if (cache.version === dataVersion()) return cache;
  // One entry per exercise regardless of letter case. The display name is the
  // spelling from the most recent non-deload session; entries are ordered by
  // most recent non-deload session (exercises only ever deloaded go last).
  const map = new Map(), counts = new Map();
  [...workouts].sort(sortNewest).forEach((w, i) => {
    const key = exKey(w.exercise);
    if (!key) return;
    counts.set(key, (counts.get(key) || 0) + 1);
    const rank = w.isDeload ? 1e9 + i : i, entry = map.get(key);
    if (!entry) map.set(key, { key, name: w.exercise.trim(), rank });
    else if (entry.rank >= 1e9 && !w.isDeload) Object.assign(entry, { name: w.exercise.trim(), rank });
  });
  const list = [...map.values()].sort((a, b) => a.rank - b.rank);
  cache = { version: dataVersion(), list, byKey: new Map(list.map(e => [e.key, e])), counts };
  return cache;
}
export const exerciseIndex = () => logIndex().list;
export const findExercise = name => logIndex().byKey.get(exKey(name)) || null;
export const loggedCount = key => logIndex().counts.get(key) || 0;
export const sessionsFor = name => workouts.filter(w => exKey(w.exercise) === exKey(name)).sort(sortNewest);
export const latestRegular = name => sessionsFor(name).find(w => !w.isDeload) || null;

// Logged exercises first, then your custom ones, then the rest of the library.
export function suggestionPool() {
  const pool = exerciseIndex().map(({ key, name }) => ({ key, name }));
  const seen = new Set(pool.map(e => e.key));
  const add = name => { const k = exKey(name); if (k && !seen.has(k)) { seen.add(k); pool.push({ key: k, name }); } };
  Object.values(settings.exercises).forEach(p => add(p.name));
  LIBRARY_NAMES.forEach(n => { if (!isHidden(n)) add(n); });
  return pool;
}
// The existing spelling of a typed name, so "bench press" and "Bench Press" stay one exercise.
export function canonicalName(typed) {
  const known = findExercise(typed) || suggestionPool().find(e => e.key === exKey(typed));
  return known ? known.name : typed.trim();
}

/* ---------- Editing exercises (callers save the store afterwards) ---------- */
// Store a profile only where it differs from the library default.
export function storeProfile(name, primary, secondary, url, type = 'weight', side = false, training = {}) {
  const key = exKey(name), lib = libraryDefault(key);
  const profile = cleanProfile({ name, primary, secondary, url, type, side, ...training }, name);
  if (lib && sameMuscles(lib, profile) && sameSetup(lib, profile) && !profile.url) delete settings.exercises[key];
  else settings.exercises[key] = profile;
  settings.hidden = settings.hidden.filter(k => k !== key);
}

// Marks an exercise's logged entries as measured another way (weight,
// bodyweight, timed hold), after you changed that setting.
export function convertEntries(key, type) {
  workouts.forEach(w => {
    if (exKey(w.exercise) !== key) return;
    if (type === 'weight') delete w.kind; else w.kind = type;
  });
}
// Renames every logged entry; if the new name already exists the two merge.
export function renameExercise(oldKey, newName) {
  const newKey = exKey(newName);
  workouts.forEach(w => { const k = exKey(w.exercise); if (k === oldKey || k === newKey) w.exercise = newName; });
  if (newKey !== oldKey) delete settings.exercises[oldKey];
}

// Removes the logged entries and settings. A built-in library exercise is
// hidden from the library and suggestions instead (restorable).
export function deleteExercise(key, hideFromLibrary) {
  setWorkouts(workouts.filter(w => exKey(w.exercise) !== key));
  delete settings.exercises[key];
  if (hideFromLibrary && !settings.hidden.includes(key)) settings.hidden.push(key);
}
