// Training math: estimated 1RM, weekly set volume, and per-muscle
// progression (stalls) and recovery (soreness) tracking.
import { MUSCLE_IDS, SECONDARY_WEIGHT, SESSION_REGRESSION, muscleLabel } from './config.js';
import { exKey, sortNewest, convertWeight, formatWeight, round1, plural, cap, lastSevenDays, addDays } from './util.js';
import { workouts, settings, unit, unitStep, dataVersion } from './store.js';
import { profileFor, hasMuscles, primaryOf, findExercise, sessionsFor } from './exercises.js';

/* ---------- Estimated one-rep max ---------- */
export const formulaName = () => settings.formula[0].toUpperCase() + settings.formula.slice(1);
export function estimateOneRm(weight, reps, formula = settings.formula) {
  weight = Number(weight); reps = Number(reps);
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps < 1) return null;
  if (reps === 1) return weight;
  if (formula === 'brzycki') return reps >= 37 ? null : weight * 36 / (37 - reps);
  if (formula === 'lander') {
    const d = 101.3 - 2.67123 * reps;
    return d <= 0 ? null : weight * 100 / d;
  }
  return weight * (1 + reps / 30); // Epley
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
const judgedBest = (w, u) => scoreOf(w, judgedSets(w), u);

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

/* ---------- Weekly volume (fractional set counting) ---------- */
// Each working set counts 1 for every primary muscle and ½ for every secondary one.
export function addVolume(counts, profile, workingSets) {
  profile.primary.forEach(m => { counts[m] += workingSets; });
  profile.secondary.forEach(m => { counts[m] += workingSets * SECONDARY_WEIGHT; });
}
export function weeklyVolume() {
  const { from, to } = lastSevenDays();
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

/* ---------- Per-exercise soreness (for exercises without muscles) ---------- */
// Two consecutive sore regular sessions since the last deload.
export function needsDeload(name) {
  const sinceDeload = [];
  for (const s of sessionsFor(name)) { if (s.isDeload) break; sinceDeload.push(s); }
  return sinceDeload.length >= 2 && sinceDeload[0].sore && sinceDeload[1].sore;
}

/* =====================================================================
   Recent best, matched for freshness
   Progress is judged against the best estimated 1RM in the last few weeks
   (Settings → Training), not just the last session, and fresh sessions are
   compared with fresh ones: an exercise done after other work for the same
   muscle that day is "tired" and is compared with tired sessions.
   ===================================================================== */
const byLogTime = (a, b) => a.date.localeCompare(b.date) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
const overlaps = (a, b) => a.some(m => b.includes(m));

// Fresh = nothing earlier that day worked any of its primary muscles (for an
// exercise without muscles: it was the day's first exercise).
function freshFor(name, earlierToday) {
  const prim = primaryOf(name);
  return !earlierToday.some(w => (prim.length ? overlaps(prim, primaryOf(w.exercise)) : true));
}
let freshCache = { version: -1, map: new Map() };
function freshness() {
  if (freshCache.version === dataVersion()) return freshCache.map;
  const map = new Map(), byDate = new Map();
  [...workouts].sort(byLogTime).forEach(w => {
    const day = byDate.get(w.date) || [];
    map.set(w.id, freshFor(w.exercise, day));
    day.push(w);
    byDate.set(w.date, day);
  });
  freshCache = { version: dataVersion(), map };
  return map;
}
// Freshness of an exercise being logged now on `date` (every saved entry that day came first).
export const freshNow = (name, date) => freshFor(name, workouts.filter(w => w.date === date));

// The bar to beat for one exercise. ref = the entry being judged (only
// entries logged before it count) or null for the exercise being logged now.
// Returns { value (est. 1RM in unit u), entry, kind } or null, where kind is
// 'fresh' / 'tired' (matched), 'any' (no matching session in the window)
// or 'last' (nothing in the window: the last regular session).
export function recentBest(name, date, fresh, ref = null, u = unit()) {
  const key = exKey(name), fmap = freshness(), from = addDays(date, -7 * settings.recentWeeks);
  const before = workouts.filter(w => !w.isDeload && w.id !== ref?.id && exKey(w.exercise) === key &&
    (w.date < date || (w.date === date && (!ref || String(w.createdAt || '') < String(ref.createdAt || '')))));
  const inWindow = before.filter(w => w.date >= from);
  const matched = inWindow.filter(w => fmap.get(w.id) === fresh);
  const pool = matched.length ? matched : inWindow;
  const kind = matched.length ? (fresh ? 'fresh' : 'tired') : inWindow.length ? 'any' : 'last';
  const candidates = pool.length ? pool : before.sort(byLogTime).slice(-1);
  let best = null;
  candidates.forEach(w => {
    const value = judgedBest(w, u);
    if (value !== null && Number.isFinite(value) && (!best || value > best.value)) best = { value, entry: w, kind };
  });
  return best;
}
export const isFresh = w => freshness().get(w.id) ?? true;

/* =====================================================================
   Muscle progression & recovery
   Both trackers work per primary muscle and per session day: every day on
   which any exercise with that muscle as a primary was logged is one
   session, however many of those exercises were done that day.
   ===================================================================== */

// Sets that show performance: the working sets if any were tagged, otherwise all.
function judgedSets(w) {
  const sets = (w.sets || []).filter(s => Number(s.reps) > 0);
  const working = sets.filter(s => s.working);
  return working.length ? working : sets;
}

// One entry vs. the recent best of the same exercise (same freshness):
// 'improved'  beat it;
// 'regressed' more than 2.5% below it (a dip worth holding back for);
// 'same'      in between;  'none' nothing comparable earlier.
function compareToRecent(cur) {
  const best = recentBest(cur.exercise, cur.date, isFresh(cur), cur, cur.unit || 'lbs');
  const now = judgedBest(cur, cur.unit || 'lbs');
  if (!best || now === null) return 'none';
  if (now > best.value * 1.001) return 'improved';
  // A tired session with only fresh ones to compare with: beating them counts,
  // falling short says nothing. (Fresh vs. an earlier tired best is judged in
  // full: fresh should do at least as well.)
  if (best.kind === 'any' && !isFresh(cur)) return 'none';
  if (now < best.value * (1 - SESSION_REGRESSION)) return 'regressed';
  return 'same';
}

// Shared lookups for one analysis pass: entries oldest first, and regular
// sessions per exercise.
function analysisContext() {
  const ordered = [...workouts].sort((a, b) => sortNewest(b, a));
  const byExercise = new Map();
  ordered.forEach(w => {
    if (w.isDeload) return;
    const key = exKey(w.exercise), list = byExercise.get(key) || [];
    list.push(w);
    byExercise.set(key, list);
  });
  return { ordered, byExercise };
}

// Session days for one muscle, oldest first.
function muscleDays(muscle, ctx) {
  const days = new Map();
  ctx.ordered.forEach(w => {
    if (!primaryOf(w.exercise).includes(muscle)) return;
    if (!days.has(w.date)) days.set(w.date, []);
    days.get(w.date).push(w);
  });
  return [...days.values()];
}

// The progression most likely to set a new best among the muscle's recent
// exercises: one more rep on the top set, or — once the top set reaches 12
// reps — one weight step with two fewer reps (double progression).
function pickProgression(days, ctx) {
  const keys = new Set();
  days.slice(-4).forEach(items => items.forEach(w => { if (!w.isDeload) keys.add(exKey(w.exercise)); }));
  let best = null;
  keys.forEach(key => {
    const sessions = ctx.byExercise.get(key) || [];
    const last = sessions[sessions.length - 1];
    if (!last) return;
    const u = last.unit || 'lbs', kind = entryKind(last), bw = bodyweightIn(u, last), side = !!last.side;
    const target = Math.max(...sessions.slice(-4).map(x => judgedBest(x, u) || 0));
    const top = topSet(judgedSets(last), kind, bw);
    if (!top) return;
    const w = Number(top.weight) || 0, r = Number(top.reps);
    if ((kind === 'weight' && !(w > 0)) || !(r > 0) || !(target > 0)) return;
    const step = unitStep(u);
    // Holds: 5 s longer. Reps: one more, until 12, then more load and 2 fewer reps.
    const next = kind === 'time' ? { kind: 'time', weight: w, reps: r + 5 }
      : r >= 12 ? { kind: 'weight', weight: w + step, reps: Math.max(1, r - 2) } : { kind: 'reps', weight: w, reps: r + 1 };
    const score = (setScore(next.weight, next.reps, kind, bw) || 0) / target;
    if (best && score <= best.score) return;
    const name = findExercise(key)?.name || last.exercise;
    const shown = v => round1(convertWeight(v, u, unit()));
    const show = x => formatSet({ weight: shown(x.weight), reps: x.reps }, kind, side);
    best = {
      key, score,
      text: next.kind === 'time' ? `${name}: hold ${show(next)} on your top set (+5 s).`
        : next.kind === 'reps' ? `${name}: aim for ${show(next)} on your top set (one more rep).`
        : `${name}: go up to ${show(next)} (+${shown(step)} ${unit()}, fewer reps).`,
    };
  });
  return best;
}

function analyzeMuscle(muscle, ctx) {
  const days = muscleDays(muscle, ctx);
  if (!days.length) return null;

  // Progress: consecutive most-recent regular sessions in which none of the
  // muscle's exercises beat its recent best (same freshness). Deload days and
  // days with only first-time exercises are skipped (nothing to compare against).
  let stalled = 0, latest = null;
  for (let i = days.length - 1; i >= 0; i--) {
    const results = days[i].filter(w => !w.isDeload)
      .map(compareToRecent);
    const status = ['improved', 'regressed', 'same'].find(s => results.includes(s));
    if (!status) continue;
    latest ||= status;
    if (status === 'improved') break;
    stalled++;
  }

  // Soreness: one observation per session (sore if any of the muscle's
  // exercises that day was marked sore). A deload session resets it.
  const sinceDeload = [];
  for (let i = days.length - 1; i >= 0 && !days[i].some(w => w.isDeload); i--) sinceDeload.push(days[i].some(w => w.sore));
  const soreStreak = sinceDeload.findIndex(sore => !sore) === -1 ? sinceDeload.length : sinceDeload.findIndex(sore => !sore);
  const recent = sinceDeload.slice(0, 4), soreRecent = recent.filter(Boolean).length;
  const deloadReason = soreStreak >= settings.soreThreshold ? `sore ${soreStreak} sessions in a row`
    : recent.length >= 4 && soreRecent >= 3 ? `sore in ${soreRecent} of the last ${recent.length} sessions` : '';

  // Don't push progression through fatigue: a needed deload, soreness last
  // session, or a performance dip last session means hold instead.
  const fatigue = deloadReason ? 'needs a deload'
    : sinceDeload[0] ? 'was sore last session'
    : latest === 'regressed' ? 'dipped last session' : '';
  const stagnant = stalled >= settings.stallThreshold;
  const progression = stagnant && !fatigue ? pickProgression(days, ctx) : null;
  return { muscle, label: muscleLabel(muscle), stalled, latest, deloadReason, fatigue, stagnant, progression };
}

export function analyzeMuscles(muscles = MUSCLE_IDS) {
  const ctx = analysisContext();
  return muscles.map(m => analyzeMuscle(m, ctx)).filter(Boolean);
}

export function recoveryStatus(a) {
  if (a.deloadReason) return { tone: 'alert', pill: 'Deload', text: `${cap(a.deloadReason)}. Take a deload session.` };
  if (a.stagnant && a.fatigue) return { tone: 'warn', pill: 'Hold', text: `${plural(a.stalled, 'session')} without progress, but it ${a.fatigue}. Hold weights and recover first.` };
  if (a.stagnant && a.progression) return { tone: 'warn', pill: 'Stalled', text: `${plural(a.stalled, 'session')} without progress. ${a.progression.text}` };
  if (a.fatigue) return { tone: 'muted', pill: 'Recovering', text: `It ${a.fatigue}. No need to push this session.` };
  if (a.latest === 'improved') return { tone: 'good', pill: 'Progressing', text: `Beat its ${settings.recentWeeks}-week best last session.` };
  if (a.stalled) return { tone: 'muted', pill: 'Watching', text: `${plural(a.stalled, 'session')} without progress (alert at ${settings.stallThreshold}).` };
  return { tone: 'muted', pill: 'Baseline', text: 'Log another session to compare.' };
}
