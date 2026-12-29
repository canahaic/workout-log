// Per-muscle progress and recovery: stalls, dips, soreness and deloads.
// Every day on which any exercise with a muscle as a primary was logged is one
// session for it, however many of those exercises were done that day.
import { MUSCLE_IDS, muscleLabel } from './config.js';
import { exKey, convertWeight, round1, plural, cap, addDays, localDateStr, lastSevenDays, shortDate } from './util.js';
import { workouts, settings, unit, dataVersion } from './store.js';
import { primaryOf, findExercise, sessionsFor } from './exercises.js';
import {
  bodyweightIn, entryKind, formatSet, heavier, judgedBest, logBook, metGoal, moreReps, positionOf, recentBest, regularSessions, setScore, shortRest, similar, weaker,
} from './analysis.js';
import { nextStep } from './plan.js';

const RESTED = 10;                     // days without training a muscle that count as recovery

// For exercises without muscles: sore in the last two regular sessions.
export function needsDeload(name) {
  const sinceDeload = [];
  for (const s of sessionsFor(name)) { if (s.isDeload) break; sinceDeload.push(s); }
  return sinceDeload.length >= 2 && sinceDeload[0].sore && sinceDeload[1].sore;
}

// One entry vs. the recent best at the same point in a workout:
// 'improved'  beat it, matched it with more reps on the other sets, or reached a
//             target at a heavier weight;
// 'regressed' clearly weaker (see weaker() in analysis.js);
// 'same'      in between;  'none' nothing fair to compare with.
export function compareToRecent(cur) {
  const u = cur.unit || 'lbs', best = recentBest(cur.exercise, cur.date, positionOf(cur), cur, u), now = judgedBest(cur, u);
  if (!best || now === null) return 'none';
  const beat = now > best.value * 1.001;
  // Only sessions at another point in a workout: beating a fresher one still counts.
  if (best.kind === 'other') return beat && positionOf(best.entry).prior <= positionOf(cur).prior ? 'improved' : 'none';
  if (beat) return 'improved';
  if (metGoal(cur) && heavier(cur, best.entry)) return 'improved';
  // Weaker after clearly shorter rests says nothing about strength.
  if (weaker(cur, best.entry)) return shortRest(cur, best.entry) ? 'none' : 'regressed';
  return moreReps(cur, best.entry) ? 'improved' : 'same';
}

// How one day went for a muscle. A repeat later the same day can show
// progress, but it can't make the day look stalled or weak.
function dayStatus(items) {
  const regular = items.filter(w => !w.isDeload), first = regular.filter(w => !positionOf(w).again);
  const results = regular.map(w => (first.length && !first.includes(w) && compareToRecent(w) !== 'improved' ? 'none' : compareToRecent(w)));
  return ['improved', 'regressed', 'same'].find(s => results.includes(s)) || '';
}

function muscleDays(muscle) {
  const days = new Map();
  logBook().ordered.forEach(w => {
    if (!primaryOf(w.exercise).includes(muscle)) return;
    if (!days.has(w.date)) days.set(w.date, []);
    days.get(w.date).push(w);
  });
  return [...days.values()];
}

// The step most likely to set a new best among the muscle's recent exercises.
function pickProgression(days) {
  const keys = new Set();
  days.slice(-4).forEach(items => items.forEach(w => { if (!w.isDeload) keys.add(exKey(w.exercise)); }));
  let best = null;
  keys.forEach(key => {
    const last = regularSessions(key).at(-1);
    if (!last) return;
    const kind = entryKind(last), u = last.unit || 'lbs', pos = positionOf(last);
    const comparable = regularSessions(key, kind).filter(w => similar(positionOf(w), pos)).reverse();
    const { changes: [step] } = nextStep(last, comparable), target = Math.max(...comparable.slice(0, 4).map(w => judgedBest(w, u) || 0));
    if (!step || !(target > 0)) return;
    const reps = step.reps[step.at], score = (setScore(step.weight, reps, kind, bodyweightIn(u, last)) || 0) / target;
    if (best && score <= best.score) return;
    const show = formatSet({ weight: round1(convertWeight(step.weight, u, unit())), reps }, kind, !!last.side), name = findExercise(key)?.name || last.exercise;
    best = { key, score, text: step.how === 'time' ? `${name}: hold ${show} on set ${step.set + 1} (+5 s).`
      : step.how === 'reps' ? `${name}: aim for ${show} on set ${step.set + 1} (one more rep).` : `${name}: go up to ${show}.` };
  });
  return best;
}

function analyzeMuscle(muscle) {
  const days = muscleDays(muscle);
  if (!days.length) return null;
  const isDeload = items => items.some(w => w.isDeload), lastDate = days.at(-1)[0].date, today = localDateStr(new Date());

  // Progress: the latest sessions in a row in which nothing beat its recent
  // best, and how many of the latest in a row were weaker (up to the last deload).
  let stalled = 0, latest = '', dips = 0, counting = true;
  for (let i = days.length - 1; i >= 0; i--) {
    const afterDeload = days.slice(i).some(isDeload), status = dayStatus(days[i]);
    if (afterDeload) counting = false;
    if (!status) continue;
    latest ||= status;
    if (status !== 'regressed') counting = false;
    if (counting) dips++;
    if (status === 'improved') break;
    stalled++;
  }

  // Soreness: one observation per session, starting over after a deload.
  const sore = [];
  for (let i = days.length - 1; i >= 0 && !isDeload(days[i]); i--) sore.push(days[i].some(w => w.sore));
  const streak = sore.indexOf(false) < 0 ? sore.length : sore.indexOf(false);
  const recent = sore.slice(0, 4), soreRecent = recent.filter(Boolean).length;
  const soreness = streak >= settings.soreThreshold ? `sore ${streak} sessions in a row`
    : recent.length >= 4 && soreRecent >= 3 ? `sore in ${soreRecent} of the last ${recent.length} sessions` : '';

  // Getting weaker twice in a row is the main sign. Soreness backs it up, but
  // isn't enough while you're still improving. A long break is recovery already.
  const rested = lastDate < addDays(today, -RESTED);
  const deloadReason = rested ? ''
    : dips >= 2 ? `weaker ${dips} sessions in a row${sore[0] ? ' and sore' : ''}`
    : soreness && latest !== 'improved' ? soreness : '';
  const fatigue = rested ? '' : deloadReason ? 'needs a deload' : sore[0] ? 'was sore last session' : dips && dayStatus(days.at(-1)) === 'regressed' ? 'dipped last session' : '';
  // The latest exercise for it was a deload: keep the others light as well.
  const last = days.at(-1).at(-1), deloading = last.isDeload && last.date >= addDays(today, -7) ? last.date : '';
  const stagnant = stalled >= settings.stallThreshold;
  return {
    muscle, label: muscleLabel(muscle), stalled, latest, dips, deloadReason, fatigue, deloading, stagnant,
    progression: stagnant && !fatigue && !deloading ? pickProgression(days) : null,
  };
}

// Worked out once per change to the log (and per day).
let cache = { key: '', byMuscle: new Map() };
export function analyzeMuscles(muscles = MUSCLE_IDS) {
  const key = `${dataVersion()} ${localDateStr(new Date())}`;
  if (cache.key !== key) cache = { key, byMuscle: new Map() };
  return muscles.map(m => {
    if (!cache.byMuscle.has(m)) cache.byMuscle.set(m, analyzeMuscle(m));
    return cache.byMuscle.get(m);
  }).filter(Boolean);
}

// Muscles that had a deload in the last 7 days. Deload sets don't count
// toward the weekly goal, so being "behind" is the point.
export function deloadedMuscles() {
  const { from, to } = lastSevenDays();
  return new Set(workouts.filter(w => w.isDeload && w.date >= from && w.date <= to).flatMap(w => primaryOf(w.exercise)));
}
// Those, and the ones due a deload: nothing suggests extra work for them.
export const restingMuscles = () => new Set([...deloadedMuscles(), ...analyzeMuscles().filter(a => a.deloadReason).map(a => a.muscle)]);

export function recoveryStatus(a) {
  if (a.deloading) return { tone: 'muted', pill: 'Deloading', text: `Deload on ${shortDate(a.deloading)}. Keep it light until you feel fresh, then carry on.` };
  if (a.deloadReason) return { tone: 'alert', pill: 'Deload', text: `${cap(a.deloadReason)}. Take a deload: half the sets, a bit lighter.` };
  if (a.stagnant && a.fatigue) return { tone: 'warn', pill: 'Hold', text: `${plural(a.stalled, 'session')} without progress, but it ${a.fatigue}. Hold weights and recover first.` };
  if (a.stagnant && a.progression) return { tone: 'warn', pill: 'Stalled', text: `${plural(a.stalled, 'session')} without progress. ${a.progression.text}` };
  if (a.fatigue) return { tone: 'muted', pill: 'Recovering', text: `It ${a.fatigue}. No need to push this session.` };
  if (a.latest === 'improved') return { tone: 'good', pill: 'Progressing', text: `Beat its ${settings.recentWeeks}-week best last session.` };
  if (a.stalled) return { tone: 'muted', pill: 'Watching', text: `${plural(a.stalled, 'session')} without progress (alert at ${settings.stallThreshold}).` };
  return { tone: 'muted', pill: 'Baseline', text: 'Log another session to compare.' };
}
