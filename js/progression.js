'use strict';

/* =====================================================================
   1RM math
   ===================================================================== */
function estimateOneRm(weight, reps, formula = settings.formula) {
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
function bestEstimate(sets) {
  const values = sets.map(s => estimateOneRm(s.weight, s.reps)).filter(v => v !== null && Number.isFinite(v));
  return values.length ? Math.max(...values) : null;
}

/* =====================================================================
   Logged exercises
   ===================================================================== */
// One entry per logged exercise regardless of letter case. The display name is
// the spelling from the most recent non-deload session, and entries are ordered
// by most recent non-deload session (exercises only ever deloaded go last).
function exerciseIndex() {
  const map = new Map();
  [...workouts].sort(sortNewest).forEach((w, i) => {
    const key = exKey(w.exercise);
    if (!key) return;
    const rank = w.isDeload ? 1e9 + i : i;
    const entry = map.get(key);
    if (!entry) map.set(key, { key, name: w.exercise.trim(), rank });
    else if (entry.rank >= 1e9 && !w.isDeload) Object.assign(entry, { name: w.exercise.trim(), rank });
  });
  return [...map.values()].sort((a, b) => a.rank - b.rank);
}
function findExercise(name) { return exerciseIndex().find(e => e.key === exKey(name)) || null; }
function sessionsFor(name) { return workouts.filter(w => exKey(w.exercise) === exKey(name)).sort(sortNewest); }
function latestRegular(name) { return sessionsFor(name).find(w => !w.isDeload) || null; }

// Logged exercises first, then your custom ones, then the rest of the library.
function suggestionPool() {
  const pool = exerciseIndex().map(e => ({ key: e.key, name: e.name }));
  const seen = new Set(pool.map(e => e.key));
  const add = name => { const k = exKey(name); if (k && !seen.has(k)) { seen.add(k); pool.push({ key: k, name }); } };
  Object.values(settings.exercises).forEach(p => add(p.name));
  LIBRARY.forEach(([names]) => { if (!isHidden(names[0])) add(names[0]); });
  return pool;
}

// Two consecutive sore regular sessions since the last deload → suggest a deload.
function needsDeload(name) {
  const sessions = sessionsFor(name);
  if (!sessions.length || sessions[0].isDeload) return false;
  const sinceDeload = [];
  for (const s of sessions) { if (s.isDeload) break; sinceDeload.push(s); }
  return sinceDeload.length >= 2 && sinceDeload[0].sore === true && sinceDeload[1].sore === true;
}

/* =====================================================================
   Muscle progression & recovery
   ---------------------------------------------------------------------
   Both trackers work per primary muscle and per session day: every day on
   which any exercise with that muscle as a primary was logged is one
   session, however many of those exercises were done that day.
   ===================================================================== */
const SESSION_REGRESSION = 0.025; // a 2.5% drop in best estimated 1RM counts as a dip

function primaryOf(name) { const p = profileFor(name); return hasMuscles(p) ? p.primary : []; }

// Sets that show performance: the working sets if any were tagged, otherwise all.
function judgedSets(w) {
  const sets = (w.sets || []).filter(s => Number(s.reps) > 0);
  const working = sets.filter(s => s.working);
  return working.length ? working : sets;
}

// One exercise entry vs. the previous regular session of the same exercise.
// 'improved': heavier or more reps without giving anything back, or a higher
//             estimated 1RM.
// 'regressed': no improvement, and a set slipped or the estimate dropped.
// 'same': neither.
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

// Shared lookups for one analysis pass.
function analysisContext() {
  const ordered = [...workouts].sort((a, b) => -sortNewest(a, b)); // oldest first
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
  return [...days].map(([date, items]) => ({ date, items }));
}

// The progression most likely to set a new best among the muscle's recent
// exercises: one more rep on the top set, or — once the top set reaches 12
// reps — one weight step with two fewer reps (double progression).
function pickProgression(days, ctx) {
  const keys = new Set();
  days.slice(-4).forEach(d => d.items.forEach(w => { if (!w.isDeload) keys.add(exKey(w.exercise)); }));
  let best = null;
  keys.forEach(key => {
    const sessions = ctx.byExercise.get(key) || [];
    const last = sessions[sessions.length - 1];
    if (!last) return;
    const u = last.unit || 'lbs';
    const target = Math.max(...sessions.slice(-4).map(s => convertWeight(bestEstimate(judgedSets(s)), s.unit || 'lbs', u) || 0));
    const top = judgedSets(last).reduce((a, s) => (estimateOneRm(s.weight, s.reps) || 0) > (estimateOneRm(a.weight, a.reps) || 0) ? s : a);
    const w = Number(top.weight), r = Number(top.reps);
    if (!(w > 0) || !(r > 0) || !(target > 0)) return;
    const step = unitStep(u);
    const s = r >= 12 ? { kind: 'weight', weight: w + step, reps: Math.max(1, r - 2) } : { kind: 'reps', weight: w, reps: r + 1 };
    const score = (estimateOneRm(s.weight, s.reps) || 0) / target;
    if (!best || score > best.score) {
      const name = findExercise(key)?.name || last.exercise;
      const shown = v => round1(convertWeight(v, u, unit()));
      best = {
        key, name, score, ...s,
        text: s.kind === 'reps'
          ? `${name}: aim for ${shown(w)} × ${r + 1} on your top set (one more rep).`
          : `${name}: go up to ${shown(s.weight)} × ${s.reps} (+${round1(convertWeight(step, u, unit()))} ${unit()}, fewer reps).`,
      };
    }
  });
  return best;
}

function analyzeMuscle(muscle, ctx = analysisContext()) {
  const days = muscleDays(muscle, ctx);
  if (!days.length) return null;

  // Progress: consecutive most-recent regular sessions with no genuine
  // improvement in any of the muscle's exercises. Deload days and days with
  // only first-time exercises are skipped (nothing to compare against).
  let stalled = 0, latest = null;
  for (let i = days.length - 1; i >= 0; i--) {
    const results = days[i].items.filter(w => !w.isDeload)
      .map(w => ctx.prevOf.has(w.id) ? compareToPrevious(ctx.prevOf.get(w.id), w) : 'none');
    const status = results.includes('improved') ? 'improved' : results.includes('regressed') ? 'regressed'
      : results.includes('same') ? 'same' : 'none';
    if (status === 'none') continue;
    latest = latest || status;
    if (status === 'improved') break;
    stalled++;
  }

  // Soreness: one observation per session (sore if any of the muscle's
  // exercises that day was marked sore). A deload session resets it.
  const sinceDeload = [];
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].items.some(w => w.isDeload)) break;
    sinceDeload.push(days[i].items.some(w => w.sore));
  }
  let soreStreak = 0;
  for (const sore of sinceDeload) { if (!sore) break; soreStreak++; }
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

  return { muscle, label: muscleLabel(muscle), sessions: days.length, lastDate: days[days.length - 1].date,
    stalled, latest, soreStreak, deloadReason, fatigue, stagnant, progression };
}

function analyzeAll() {
  const ctx = analysisContext();
  return MUSCLE_IDS.map(m => analyzeMuscle(m, ctx)).filter(Boolean);
}

function recoveryStatus(a) {
  if (a.deloadReason) return { tone: 'alert', pill: 'Deload', text: `${cap(a.deloadReason)}. Take a deload session.` };
  if (a.stagnant && a.fatigue) return { tone: 'warn', pill: 'Hold', text: `${plural(a.stalled, 'session')} without progress, but it ${a.fatigue}. Hold weights and recover first.` };
  if (a.stagnant && a.progression) return { tone: 'warn', pill: 'Stalled', text: `${plural(a.stalled, 'session')} without progress. ${a.progression.text}` };
  if (a.fatigue) return { tone: 'muted', pill: 'Recovering', text: `It ${a.fatigue}. No need to push this session.` };
  if (a.latest === 'improved') return { tone: 'good', pill: 'Progressing', text: 'Improved last session.' };
  if (a.stalled) return { tone: 'muted', pill: 'Watching', text: `${plural(a.stalled, 'session')} without progress (alert at ${settings.stallThreshold}).` };
  return { tone: 'muted', pill: 'Baseline', text: 'Log another session to compare.' };
}
function cap(s) { return s[0].toUpperCase() + s.slice(1); }

function renderRecovery() {
  const order = { alert: 0, warn: 1, muted: 2, good: 3 };
  const rows = analyzeAll().map(a => ({ a, s: recoveryStatus(a) }))
    .sort((x, y) => order[x.s.tone] - order[y.s.tone] || MUSCLE_IDS.indexOf(x.a.muscle) - MUSCLE_IDS.indexOf(y.a.muscle));
  $('recoveryList').innerHTML = !rows.length ? '<div class="empty">Log a few sessions to see how each muscle is progressing.</div>'
    : rows.map(({ a, s }) => `<div class="rec-row"><div><strong>${a.label}</strong><small>${escapeHtml(s.text)}</small></div><span class="rec-pill ${s.tone}">${s.pill}</span></div>`).join('');
}
