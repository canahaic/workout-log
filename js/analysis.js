// Training math: estimated 1RM, weekly set volume, and per-muscle
// progression (stalls) and recovery (soreness) tracking.
import { MUSCLE_IDS, SECONDARY_WEIGHT, SESSION_REGRESSION, muscleLabel } from './config.js';
import { exKey, sortNewest, convertWeight, round1, plural, cap, lastSevenDays } from './util.js';
import { workouts, settings, unit, unitStep } from './store.js';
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
export function bestEstimate(sets) {
  const values = sets.map(s => estimateOneRm(s.weight, s.reps)).filter(v => v !== null && Number.isFinite(v));
  return values.length ? Math.max(...values) : null;
}
// Best estimate of one logged entry, converted to the given unit.
export const entryBest = (w, u = unit()) => convertWeight(bestEstimate(w.sets || []), w.unit || 'lbs', u);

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

// One entry vs. the previous regular session of the same exercise:
// 'improved'  heavier or more reps without giving anything back, or a higher estimate;
// 'regressed' no improvement, and a set slipped or the estimate dropped;
// 'same'      neither.
function compareToPrevious(prev, cur) {
  const eps = 1e-6;
  const ps = judgedSets(prev).map(s => ({ weight: convertWeight(Number(s.weight), prev.unit || 'lbs', cur.unit || 'lbs'), reps: Number(s.reps) }));
  const cs = judgedSets(cur).map(s => ({ weight: Number(s.weight), reps: Number(s.reps) }));
  if (!ps.length || !cs.length) return 'none';
  const pBest = bestEstimate(ps), cBest = bestEstimate(cs);
  let better = false, worse = false;
  for (let i = 0; i < Math.min(ps.length, cs.length); i++) {
    const p = ps[i], c = cs[i], sameW = Math.abs(c.weight - p.weight) < eps;
    if ((c.weight > p.weight + eps && c.reps >= p.reps) || (sameW && c.reps > p.reps)) better = true;
    if ((c.weight < p.weight - eps && c.reps <= p.reps) || (sameW && c.reps < p.reps)) worse = true;
  }
  const estUp = pBest !== null && cBest !== null && cBest > pBest * 1.001;
  const estDown = pBest !== null && cBest !== null && cBest < pBest * (1 - SESSION_REGRESSION);
  if (estUp || (better && !worse)) return 'improved';
  if (estDown || (worse && !better)) return 'regressed';
  return 'same';
}

// Shared lookups for one analysis pass: entries oldest first, regular
// sessions per exercise, and each entry's previous regular session.
function analysisContext() {
  const ordered = [...workouts].sort((a, b) => sortNewest(b, a));
  const byExercise = new Map(), prevOf = new Map();
  ordered.forEach(w => {
    if (w.isDeload) return;
    const key = exKey(w.exercise), list = byExercise.get(key) || [];
    if (list.length) prevOf.set(w.id, list[list.length - 1]);
    list.push(w);
    byExercise.set(key, list);
  });
  return { ordered, byExercise, prevOf };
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
    const u = last.unit || 'lbs';
    const target = Math.max(...sessions.slice(-4).map(s => convertWeight(bestEstimate(judgedSets(s)), s.unit || 'lbs', u) || 0));
    const top = judgedSets(last).reduce((a, s) => ((estimateOneRm(s.weight, s.reps) || 0) > (estimateOneRm(a.weight, a.reps) || 0) ? s : a));
    const w = Number(top.weight), r = Number(top.reps);
    if (!(w > 0) || !(r > 0) || !(target > 0)) return;
    const step = unitStep(u);
    const next = r >= 12 ? { kind: 'weight', weight: w + step, reps: Math.max(1, r - 2) } : { kind: 'reps', weight: w, reps: r + 1 };
    const score = (estimateOneRm(next.weight, next.reps) || 0) / target;
    if (best && score <= best.score) return;
    const name = findExercise(key)?.name || last.exercise;
    const shown = v => round1(convertWeight(v, u, unit()));
    best = {
      key, score,
      text: next.kind === 'reps'
        ? `${name}: aim for ${shown(w)} × ${r + 1} on your top set (one more rep).`
        : `${name}: go up to ${shown(next.weight)} × ${next.reps} (+${shown(step)} ${unit()}, fewer reps).`,
    };
  });
  return best;
}

function analyzeMuscle(muscle, ctx) {
  const days = muscleDays(muscle, ctx);
  if (!days.length) return null;

  // Progress: consecutive most-recent regular sessions with no genuine
  // improvement in any of the muscle's exercises. Deload days and days with
  // only first-time exercises are skipped (nothing to compare against).
  let stalled = 0, latest = null;
  for (let i = days.length - 1; i >= 0; i--) {
    const results = days[i].filter(w => !w.isDeload)
      .map(w => (ctx.prevOf.has(w.id) ? compareToPrevious(ctx.prevOf.get(w.id), w) : 'none'));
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
  if (a.latest === 'improved') return { tone: 'good', pill: 'Progressing', text: 'Improved last session.' };
  if (a.stalled) return { tone: 'muted', pill: 'Watching', text: `${plural(a.stalled, 'session')} without progress (alert at ${settings.stallThreshold}).` };
  return { tone: 'muted', pill: 'Baseline', text: 'Log another session to compare.' };
}
