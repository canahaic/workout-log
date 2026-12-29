// Workout entries as data: checking entries that come from outside the app
// (storage, backups, snapshots) and merging changes made in two open tabs.
// Pure functions, no app state.
import { UNITS } from './config.js';
import { isDateStr, newId } from './util.js';

const finite = (v, fallback = 0) => (v !== '' && v !== null && Number.isFinite(Number(v)) ? Number(v) : fallback);

// Timing saved with a set (see timing.js), where there is any.
export const cleanTiming = s => Object.fromEntries(['at', 'secs', 'rest'].filter(k => finite(s?.[k]) > 0).map(k => [k, Math.round(finite(s[k]))]));

// What the app had asked for on a set ({ weight, reps }), and the timing: everything
// kept with a set besides what you lifted.
const cleanGoal = s => (finite(s?.goal?.reps) > 0 && Number.isFinite(Number(s.goal.weight)) ? { goal: { weight: finite(s.goal.weight), reps: finite(s.goal.reps) } } : {});
export const cleanExtras = s => ({ ...cleanTiming(s), ...cleanGoal(s) });

// A safe copy of one entry, or null when it can't be used (no id, exercise,
// real date or sets). Everything the app reads has the right type afterwards.
export function cleanEntry(w) {
  if (!w || typeof w !== 'object' || !['string', 'number'].includes(typeof w.id) || w.id === '') return null;
  if (typeof w.exercise !== 'string' || !w.exercise.trim() || !isDateStr(w.date) || !Array.isArray(w.sets)) return null;
  const out = {
    ...w,
    id: String(w.id),
    exercise: w.exercise.trim(),
    unit: UNITS.includes(w.unit) ? w.unit : 'lbs',
    sets: w.sets.filter(s => s && typeof s === 'object')
      .map(s => ({ weight: finite(s.weight), reps: Math.max(0, finite(s.reps)), working: !!s.working, ...cleanExtras(s) })),
    sore: !!w.sore,
    isDeload: !!w.isDeload,
  };
  if (!['bodyweight', 'time'].includes(out.kind)) delete out.kind;
  if (out.side) out.side = true; else delete out.side;
  if (!(Number(out.bodyweight) > 0)) delete out.bodyweight; else out.bodyweight = Number(out.bodyweight);
  if (typeof out.note !== 'string' || !out.note) delete out.note;
  // The day it was planned as: { plan, split, focus } (see split.js).
  if (out.day && ['plan', 'split', 'focus'].every(k => typeof out.day[k] === 'string')) out.day = { plan: out.day.plan, split: out.day.split, focus: out.day.focus }; else delete out.day;
  if (typeof out.createdAt !== 'string') delete out.createdAt;
  if (typeof out.startedAt !== 'string' || Number.isNaN(Date.parse(out.startedAt))) delete out.startedAt;
  return out;
}

// Splits a list into usable entries and the ones that had to be left out.
// repairIds: give entries without an id a new one (this device's own data)
// instead of leaving them out (a backup, where ids prevent duplicates).
export function cleanEntries(list, { repairIds = false } = {}) {
  const good = [], bad = [];
  (Array.isArray(list) ? list : []).forEach(w => {
    const entry = cleanEntry(repairIds && w && typeof w === 'object' && !w.id ? { ...w, id: newId() } : w);
    if (entry) good.push(entry); else bad.push(w);
  });
  return { good, bad };
}

// Another tab saved since we last read: keep both sides' changes. base is what
// both started from. Entries changed on both sides keep this tab's version.
export function mergeEntries(base, mine, theirs) {
  const before = new Map(base.map(w => [w.id, JSON.stringify(w)]));
  const ours = new Map(mine.map(w => [w.id, w])), other = new Set(theirs.map(w => w.id));
  const changed = w => JSON.stringify(w) !== before.get(w.id);
  return [
    ...theirs.filter(w => ours.has(w.id) || !before.has(w.id))   // drop what we deleted
      .map(w => (ours.has(w.id) && changed(ours.get(w.id)) ? ours.get(w.id) : w)),
    ...mine.filter(w => !other.has(w.id) && changed(w)),         // add what we added
  ];
}
