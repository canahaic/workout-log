// Training math: estimated 1RM, weekly set volume, and finding the earlier
// sessions that are fair to compare with. What to lift next is in plan.js;
// stalls, soreness and deloads are in recovery.js.
import { MUSCLE_IDS, SECONDARY_WEIGHT, SESSION_REGRESSION } from './config.js';
import { exKey, convertWeight, formatWeight, round1, lastSevenDays, addDays, localDateStr } from './util.js';
import { workouts, settings, unit, dataVersion } from './store.js';
import { profileFor, hasMuscles, primaryOf, typeOf } from './exercises.js';
import { averageRest } from './timing.js';

/* ---------- Estimated one-rep max ---------- */
// Epley's formula. Estimates get unreliable as reps go up (they're best at
// about 10 or fewer), so reps past 12 add only a little: more reps still count
// as progress, but a set of 20 can't pass for a heavy record.
const FULL_REPS = 12, EXTRA_REP = 0.3;
export function estimateOneRm(weight, reps) {
  weight = Number(weight); reps = Number(reps);
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps < 1) return null;
  if (reps === 1) return weight;
  return weight * (1 + Math.min(reps, FULL_REPS) / 30 + Math.max(0, reps - FULL_REPS) * EXTRA_REP / 30);
}

/* ---------- Exercise types ----------
   weight      est. 1RM from weight × reps
   bodyweight  est. 1RM from (bodyweight + added weight) × reps; added can be
               negative for assisted machines
   time        a hold: seconds (stored in the set's reps), worth more with
               added weight */
const TYPICAL_BW = { lbs: 150, kg: 70 };
export const entryKind = w => (w?.kind === 'bodyweight' || w?.kind === 'time' ? w.kind : 'weight');
// Bodyweight in unit u for an entry: the one saved with it, else your current
// one (Settings → Training), else a typical adult's, so progress still ranks.
export function bodyweightIn(u = unit(), w = null) {
  if (w && Number(w.bodyweight) > 0) return convertWeight(Number(w.bodyweight), w.unit || 'lbs', u);
  if (Number(settings.bodyweight) > 0) return convertWeight(Number(settings.bodyweight), settings.bodyweightUnit || 'lbs', u);
  return TYPICAL_BW[u] || 150;
}
export const hasBodyweight = () => Number(settings.bodyweight) > 0;
// One set's score: est. 1RM, or for a hold its seconds scaled up by added weight.
export function setScore(weight, reps, kind = 'weight', bw = bodyweightIn()) {
  const w = Number(weight) || 0, r = Number(reps);
  if (!(r > 0)) return null;
  if (kind === 'time') return r * (1 + Math.max(-0.9, w / bw));
  if (kind === 'bodyweight') return estimateOneRm(Math.max(1, bw + w), r);
  return estimateOneRm(w, r);
}
export function bestEstimate(sets, kind = 'weight', bw = bodyweightIn()) {
  const values = sets.map(s => setScore(s.weight, s.reps, kind, bw)).filter(v => v !== null && Number.isFinite(v));
  return values.length ? Math.max(...values) : null;
}
// Best score of one logged entry (all its sets or only the judged ones), in unit u. Holds stay in seconds.
function scoreOf(w, sets, u) {
  const kind = entryKind(w), from = w.unit || 'lbs', v = bestEstimate(sets, kind, bodyweightIn(from, w));
  return kind === 'time' ? v : convertWeight(v, from, u);
}
export const entryBest = (w, u = unit()) => scoreOf(w, w.sets || [], u);
// Sets that show performance: the working sets if any were tagged, otherwise all.
export function judgedSets(w) {
  const sets = (w.sets || []).filter(s => Number(s.reps) > 0), working = sets.filter(s => s.working);
  return working.length ? working : sets;
}
export function judgedBest(w, u) {
  const { judged } = logBook(), key = `${u} ${w.id}`;
  if (!judged.has(key)) judged.set(key, scoreOf(w, judgedSets(w), u));
  return judged.get(key);
}

// "185 × 8", "BW + 25 × 8", "BW × 12 / side", "+10 · 45 s"
export function formatSet(s, kind = 'weight', side = false) {
  const w = round1(Number(s.weight) || 0), per = side ? ' / side' : '';
  if (kind === 'time') return `${w ? `+${w} · ` : ''}${s.reps} s${per}`;
  if (kind === 'bodyweight') return `${w > 0 ? `BW + ${w}` : w < 0 ? `BW − ${-w}` : 'BW'} × ${s.reps}${per}`;
  return `${w} × ${s.reps}${per}`;
}
// A score for display: weight for 1RMs, seconds for holds.
export const formatScore = (v, kind = 'weight', u = unit()) => (v === null ? '—' : kind === 'time' ? `${Math.round(v)} s` : formatWeight(v, u));
// The best set of a list by score.
export function topSet(sets, kind = 'weight', bw = bodyweightIn()) {
  return sets.filter(x => Number(x.reps) > 0).reduce((a, x) => ((setScore(x.weight, x.reps, kind, bw) || 0) > (a ? setScore(a.weight, a.reps, kind, bw) || 0 : -1) ? x : a), null);
}

// Best set of an entry by its own type; formatted like "185 × 8" / "BW × 12" / "45 s".
export const entryTop = w => topSet(w.sets || [], entryKind(w), bodyweightIn(w.unit || 'lbs', w));
export const entryTopText = w => { const t = entryTop(w); return t ? formatSet(t, entryKind(w), !!w.side) : ''; };

/* ---------- Weekly volume (fractional set counting) ---------- */
// Each working set counts 1 for every primary muscle and ½ for every secondary one.
export function addVolume(counts, profile, workingSets) {
  profile.primary.forEach(m => { counts[m] += workingSets; });
  profile.secondary.forEach(m => { counts[m] += workingSets * SECONDARY_WEIGHT; });
}
export function volumeBetween(from, to) {
  const counts = Object.fromEntries(MUSCLE_IDS.map(m => [m, 0]));
  let unassigned = 0;
  workouts.forEach(w => {
    if (!w.date || w.date < from || w.date > to) return;
    const n = (w.sets || []).filter(s => s.working).length;
    if (!n) return;
    const p = profileFor(w.exercise);
    if (hasMuscles(p)) addVolume(counts, p, n); else unassigned += n;
  });
  return { counts, unassigned, from, to };
}
// For every day from..to, each muscle's sets in the 7 days up to it: [{ date, counts }].
export function rollingSets(from, to) {
  const perDay = new Map(), none = () => Object.fromEntries(MUSCLE_IDS.map(m => [m, 0])), run = none(), out = [];
  workouts.forEach(w => {
    const n = (w.sets || []).filter(s => s.working).length, p = profileFor(w.exercise);
    if (!n || !hasMuscles(p)) return;
    if (!perDay.has(w.date)) perDay.set(w.date, none());
    addVolume(perDay.get(w.date), p, n);
  });
  const shift = (date, by) => { const day = perDay.get(date); if (day) MUSCLE_IDS.forEach(m => { run[m] += by * day[m]; }); };
  for (let d = addDays(from, -6); d <= to; d = addDays(d, 1)) {
    shift(d, 1);
    shift(addDays(d, -7), d >= addDays(from, 1) ? -1 : 0);
    if (d >= from) out.push({ date: d, counts: { ...run } });
  }
  return out;
}
export function weeklyVolume() {
  const { from, to } = lastSevenDays();
  return volumeBetween(from, to);
}
// The next sets to leave the 7-day count: { muscle: { sets, day } }, from the
// oldest of the last 7 days with sets for it. day: the first one without them.
export function nextDrops() {
  const today = localDateStr(new Date()), out = {};
  for (let n = 6; n >= 0; n--) {
    const d = addDays(today, -n), { counts } = volumeBetween(d, d);
    MUSCLE_IDS.forEach(m => { if (counts[m] && !out[m]) out[m] = { sets: counts[m], day: addDays(d, 7) }; });
  }
  return out;
}
// Sets per week over the last 4 weeks, which training a day early or late
// barely moves. With less history, over the time there is; null under 2 weeks.
export function averageVolume() {
  const today = localDateStr(new Date()), first = workouts.reduce((a, w) => (w.date < a ? w.date : a), today);
  const days = Math.min(28, Math.round((new Date(today) - new Date(first)) / 864e5) + 1);
  if (days < 14) return null;
  const { counts } = volumeBetween(addDays(today, 1 - days), today);
  return Object.fromEntries(MUSCLE_IDS.map(m => [m, counts[m] / (days / 7)]));
}

/* =====================================================================
   Comparable sessions
   Heavy bench first thing and a tired set of bench at the end aren't the same
   test. Each entry gets a position in its workout: how many sets its main
   muscles had already done that day (1 as a primary muscle, ½ as a secondary;
   tired helper muscles, like the biceps in a row, count half of that) and
   whether the same exercise was done earlier that day. Only entries at a similar
   position are compared or built on.
   ===================================================================== */
const byLogTime = (a, b) => a.date.localeCompare(b.date) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
const NEAR = 1.5;                      // sets of difference that don't matter

// earlier = the day's entries logged before. In a superset both exercises are
// under way at once, so only those finished before this one started count.
function findPosition(name, earlier, startedAt = '') {
  const key = exKey(name), primary = primaryOf(name), muscles = primary.length ? [...primary, ...profileFor(name).secondary] : [], load = muscles.map(() => 0);
  let again = false, all = 0;
  earlier.forEach(w => {
    if (startedAt && w.createdAt && w.createdAt > startedAt) return;
    const n = judgedSets(w).length;
    if (!n) return;
    all += n;
    if (exKey(w.exercise) === key) again = true;
    const p = profileFor(w.exercise);
    if (hasMuscles(p)) muscles.forEach((m, i) => { load[i] += p.primary.includes(m) ? n : p.secondary.includes(m) ? n * SECONDARY_WEIGHT : 0; });
  });
  return { prior: primary.length ? Math.max(...load.map((n, i) => (i < primary.length ? n : n * SECONDARY_WEIGHT))) : all, again };
}
export const similar = (a, b) => a.again === b.again && Math.abs(a.prior - b.prior) <= Math.max(NEAR, 0.35 * Math.max(a.prior, b.prior));
// Not fresh: its muscles had already done some work, or it's a repeat.
export const isLater = pos => pos.again || pos.prior > NEAR;

// Everything derived from the whole log, worked out once per change: entries
// oldest first, regular (non-deload) sessions per exercise, and positions.
let book = { version: -1 };
export function logBook() {
  if (book.version === dataVersion()) return book;
  const ordered = [...workouts].sort(byLogTime), byExercise = new Map(), positions = new Map(), byDate = new Map();
  ordered.forEach(w => {
    const day = byDate.get(w.date) || [], key = exKey(w.exercise);
    positions.set(w.id, findPosition(w.exercise, day, w.startedAt));
    day.push(w);
    byDate.set(w.date, day);
    if (w.isDeload) return;
    if (!byExercise.has(key)) byExercise.set(key, []);
    byExercise.get(key).push(w);
  });
  book = { version: dataVersion(), ordered, byExercise, positions, judged: new Map(), drops: new Map() };
  return book;
}
export const positionOf = w => logBook().positions.get(w.id) || { prior: 0, again: false };
// For an exercise being logged now on `date`.
export const positionNow = (name, date, startedAt = '') => findPosition(name, workouts.filter(w => w.date === date), startedAt);

// Regular sessions of one exercise, oldest first. With a kind, only those
// measured that way: seconds held can't be compared with pounds lifted.
export const regularSessions = (key, kind = null) =>
  (logBook().byExercise.get(key) || []).filter(w => !kind || entryKind(w) === kind);

const scoresOf = (w, u) => { const from = w.unit || 'lbs', kind = entryKind(w), bw = bodyweightIn(from, w);
  return judgedSets(w).map(s => { const v = setScore(s.weight, s.reps, kind, bw) || 0; return kind === 'time' ? v : convertWeight(v, from, u); }); };
// Level on the best set, but nothing worse and something better on the others.
export function moreReps(a, b) {
  const u = a.unit || 'lbs', x = scoresOf(a, u), y = scoresOf(b, u);
  return x.length >= y.length && y.every((v, i) => x[i] >= v * 0.999) && y.some((v, i) => x[i] > v * 1.001);
}
// a's rests were clearly shorter than b's (under about 2 minutes, where it costs reps).
export function shortRest(a, b) {
  const x = averageRest(a.sets), y = averageRest(b.sets);
  return x !== null && y !== null && x < 120 && x < y * 0.7;
}

/* ---------- One yardstick for "weaker" ----------
   The plan and the progress tracking both use these, so doing what the app asked
   for can never count against you. */
// Did the entry reach what was asked of it? null when nothing was.
export function metGoal(w) {
  const kind = entryKind(w), bw = bodyweightIn(w.unit || 'lbs', w), goals = judgedSets(w).filter(s => s.goal).map(s => setScore(s.goal.weight, s.goal.reps, kind, bw) || 0);
  return goals.length ? bestEstimate(judgedSets(w), kind, bw) >= Math.max(...goals) * 0.999 : null;
}
const topWeight = (w, u) => convertWeight(Number(entryTop(w)?.weight) || 0, w.unit || 'lbs', u);
export const heavier = (a, b) => topWeight(a, a.unit || 'lbs') > topWeight(b, a.unit || 'lbs') + 1e-6;
// a is clearly weaker than b: its best set and its sets as a whole (as many as both
// have), allowing for being more tired. Not when it reached its target, or traded a
// rep or two for more weight.
export function weaker(a, b) {
  const u = a.unit || 'lbs', x = scoresOf(a, u).sort((p, q) => q - p), y = scoresOf(b, u).sort((p, q) => q - p), n = Math.min(x.length, y.length);
  const mean = v => v.slice(0, n).reduce((p, q) => p + q, 0) / n, tired = Math.min(1, tiredFactor(a.exercise, positionOf(a)) / tiredFactor(b.exercise, positionOf(b)));
  const low = (1 - SESSION_REGRESSION) * tired;
  if (!n || metGoal(a) || x[0] >= y[0] * low || mean(x) >= mean(y) * low) return false;
  return !(heavier(a, b) && x[0] >= y[0] * 0.95);
}

/* ---------- Strength when tired ----------
   How much of your fresh strength is left at a position: a modest drop to begin
   with, moved toward your own numbers as you do a lift both early and late. */
const TYPICAL_DROP = 0.1, FULL_AT = 8, TRUST = 0.5;   // 10% after 8 sets for its muscles
const tiredness = pos => Math.min(1, pos.prior / FULL_AT);
export function tiredFactor(name, pos) {
  const { byExercise, positions, drops } = logBook(), key = exKey(name);
  if (!drops.has(key)) {
    const list = (byExercise.get(key) || []).slice(-16).filter(w => !positions.get(w.id).again), reps = w => entryTop(w)?.reps || 0;
    let sum = TRUST * TYPICAL_DROP, weight = TRUST;
    list.forEach((a, i) => list.slice(i + 1).forEach(b => {
      const dx = tiredness(positions.get(b.id)) - tiredness(positions.get(a.id)), x = judgedBest(a, 'lbs'), y = judgedBest(b, 'lbs');
      // Close in time and in reps, or it's not tiredness that made the difference.
      if (Math.abs(dx) < 0.15 || entryKind(a) !== entryKind(b) || b.date > addDays(a.date, 28) || Math.abs(reps(a) - reps(b)) > 4 || !(x > 0 && y > 0)) return;
      sum += dx * Math.log(x / y); weight += dx * dx;
    }));
    drops.set(key, Math.min(0.3, Math.max(0, sum / weight)));
  }
  return 1 - drops.get(key) * tiredness(pos);
}
// How much stronger you got on a lift, at other points in a workout, since `ref`
// was logged there (1 = no news, at most 1.05). Only ever good news: a weak set
// while tired says little about your strength.
export function progressSince(ref) {
  const at = positionOf(ref), list = regularSessions(exKey(ref.exercise), entryKind(ref)), i = list.indexOf(ref), u = ref.unit || 'lbs';
  const now = list.slice(i + 1).reverse().find(w => !similar(positionOf(w), at));
  if (i < 0 || !now) return 1;
  const before = list.slice(0, i).filter(w => similar(positionOf(w), positionOf(now)) && w.date >= addDays(now.date, -7 * settings.recentWeeks)).map(w => judgedBest(w, u) || 0);
  return before.length ? Math.min(1.05, Math.max(1, judgedBest(now, u) / Math.max(...before))) : 1;
}

// The bar to beat for one exercise at a position in the workout: its best in
// the last few weeks (Settings → Training). ref = the entry being judged (only
// entries logged before it count) or null for the exercise being logged now.
// Returns { value (score in unit u), entry, kind } or null, where kind is
// 'match' (comparable, in the window), 'last' (the latest comparable one,
// older than that) or 'other' (nothing comparable: the closest there is).
export function recentBest(name, date, pos, ref = null, u = unit(), measured = ref ? entryKind(ref) : typeOf(name)) {
  const { byExercise, positions } = logBook(), list = byExercise.get(exKey(name)) || [], from = addDays(date, -7 * settings.recentWeeks);
  const total = w => scoresOf(w, u).reduce((a, b) => a + b, 0);
  let best = null, closest = null, gap = Infinity;
  for (let i = list.length - 1; i >= 0; i--) {
    const w = list[i];
    if (w.id === ref?.id || entryKind(w) !== measured) continue;
    if (!(w.date < date || (w.date === date && (!ref || String(w.createdAt || '') < String(ref.createdAt || ''))))) continue;
    if (w.date < from && best) break;
    const at = positions.get(w.id), value = judgedBest(w, u);
    if (value === null || !Number.isFinite(value)) continue;
    if (similar(at, pos)) {
      if (w.date < from) return { value, entry: w, kind: 'last' };
      if (!best || value > best.value * 1.0001 || (value > best.value * 0.9999 && total(w) > total(best.entry))) best = { value, entry: w, kind: 'match' };
    } else if (!best) {
      const d = Math.abs(at.prior - pos.prior) + (at.again === pos.again ? 0 : 2) + (w.date < from ? 100 : 0);
      if (d < gap) { gap = d; closest = { value, entry: w, kind: 'other' }; }
    }
  }
  return best || closest;
}
