// Built-in library lookups and muscle-profile cleaning (no app state).
import { LIBRARY, EXRX_BASE, MUSCLE_IDS, UNITS } from './config.js';
import { exKey } from './util.js';

const index = new Map(); // exKey(any name or alias) → { name, primary, secondary, url, type, side }
LIBRARY.forEach(([names, primary, secondary, path, opts = {}]) => {
  const entry = { name: names[0], primary, secondary, url: path ? EXRX_BASE + path : '', type: opts.type || 'weight', side: !!opts.side };
  names.forEach(n => index.set(exKey(n), entry));
});

export const LIBRARY_NAMES = LIBRARY.map(([names]) => names[0]);
export const libraryDefault = name => index.get(exKey(name)) || null;
// True for the library's own entry (not an alias such as "barbell bench press").
export const isLibraryEntry = key => exKey(libraryDefault(key)?.name) === key;

export const cleanUrl = u => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

export const EXERCISE_TYPES = ['weight', 'bodyweight', 'time'];

// Your own rep ranges and weight step, where they make sense: reps = [from, to]
// when done fresh, repsLater = later in a workout, step = weight step in stepUnit.
export function cleanTraining(p) {
  const out = {}, range = r => {
    const [lo, hi] = Array.isArray(r) ? r.map(n => Math.round(Number(n))) : [];
    return lo >= 1 && hi >= lo && hi <= 100 ? [lo, hi] : null;
  };
  ['reps', 'repsLater'].forEach(k => { const r = range(p?.[k]); if (r) out[k] = r; });
  if (Number(p?.step) >= 0.25 && Number(p.step) <= 100 && UNITS.includes(p.stepUnit)) Object.assign(out, { step: Number(p.step), stepUnit: p.stepUnit });
  return out;
}

// Valid muscles only, at most two primaries, no muscle listed twice; how the
// exercise is measured (type) and whether it's done one side at a time.
export function cleanProfile(p, name) {
  const valid = list => [...new Set((Array.isArray(list) ? list : []).filter(m => MUSCLE_IDS.includes(m)))];
  const primary = valid(p?.primary).slice(0, 2);
  const secondary = valid(p?.secondary).filter(m => !primary.includes(m));
  const profile = { name: String(p?.name || name || '').trim(), primary, secondary };
  const url = cleanUrl(p?.url);
  if (url) profile.url = url;
  profile.type = EXERCISE_TYPES.includes(p?.type) ? p.type : 'weight';
  profile.side = !!p?.side;
  return Object.assign(profile, cleanTraining(p));
}
// Same type, per-side setting (missing = weight, not per side), rep ranges and step.
export const sameSetup = (a, b) => JSON.stringify(cleanTraining(a)) === JSON.stringify(cleanTraining(b)) &&
  (a?.type || 'weight') === (b?.type || 'weight') && !!a?.side === !!b?.side;

export function sameMuscles(a, b) {
  const norm = p => `${[...p.primary].sort()}|${[...p.secondary].sort()}`;
  return norm(a) === norm(b);
}
