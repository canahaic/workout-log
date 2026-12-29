// What to lift next: finds the most comparable earlier session and turns it
// into the next one (one more rep, or more weight once the sets are at the
// top of their rep range).
//
// "Comparable" matters more than "latest". Heavy bench first thing and a tired
// set of bench at the end are two different lifts here: each one follows its
// own history (see positionOf in analysis.js). They still share your strength: a
// gain on one moves the other along, and at a point in a workout that's new for a
// lift, the closest session is lowered by how much more tired you are.
import { exKey, convertWeight, round1, roundTo, stepBy, stepFor, addDays, shortDate } from './util.js';
import { settings, unit, dataVersion } from './store.js';
import { profileFor, typeOf } from './exercises.js';
import {
  bodyweightIn, entryKind, entryTop, formatSet, isLater, judgedBest, judgedSets, positionNow, positionOf, regularSessions,
  progressSince, setScore, similar, shortRest, tiredFactor, weaker,
} from './analysis.js';

// The weights an exercise can be done at: { step, origin }. Your own step
// (Settings → Exercises); else 15 lb when that's how its recent weights are
// spaced, as on many weight stacks (130, 145, 160); else 5 lb / 2.5 kg.
// Steps other than the usual one count from the weights you've used.
const STACK = 15;
let grids = { version: -1, map: new Map() };
export function gridOf(name, u = unit()) {
  if (grids.version !== dataVersion()) grids = { version: dataVersion(), map: new Map() };
  const id = `${u} ${exKey(name)}`;
  if (!grids.map.has(id)) grids.map.set(id, findGrid(name, u));
  return grids.map.get(id);
}
function findGrid(name, u) {
  const p = profileFor(name), usual = { step: stepFor(u), origin: 0 };
  const recent = regularSessions(exKey(name)).filter(w => (w.unit || 'lbs') === u).slice(-8);
  const used = [...new Set(recent.flatMap(w => w.sets.map(s => s.weight)).filter(v => v > 0))].sort((a, b) => a - b), last = recent.at(-1);
  if (p?.step && p.stepUnit === u) return { step: p.step, origin: last ? Math.max(0, Math.max(...last.sets.map(s => s.weight)) % p.step) : 0 };
  const gaps = used.slice(1).map((v, i) => v - used[i]);
  return u === 'lbs' && gaps.includes(STACK) && gaps.every(g => g % STACK === 0) ? { step: STACK, origin: used[0] % STACK } : usual;
}
export const stepOf = (name, u) => gridOf(name, u).step;
// A logged weight in the current unit: exactly as logged when the unit is the
// same, otherwise converted and rounded (to = whole steps, or a tenth of one).
export const inUnit = (v, from, to) => (from === unit() ? Number(v) || 0 : roundTo(convertWeight(Number(v) || 0, from, unit()), to));

/* ---------- Rep ranges ---------- */
// Without a range of your own, the usual one around the reps you normally do.
// Singles and doubles build up to 3–5 first; for heavier ones, set your own range.
const RANGES = [[3, 5], [5, 8], [8, 12], [12, 15], [15, 20], [20, 30]];
// The range that holds most of them; on a tie the lower one (always 5s = 3–5).
// Counting rather than averaging keeps the range steady while you move through
// it, from 8 reps after adding weight up to 12 and back.
export function usualRange(reps) {
  const holds = ([lo, hi]) => reps.filter(r => r >= lo && r <= hi).length;
  return RANGES.reduce((a, b) => (holds(b) > holds(a) ? b : a));
}

// The range for the sets starting at index i of `ref`. Your own range covers
// the first working sets; back-off sets after them follow what you usually do.
function rangeFor(ref, { start: i, reps: { length } }, first, comparable) {
  const p = profileFor(ref.exercise), own = isLater(positionOf(ref)) ? p?.repsLater : p?.reps;
  if (first && own) return { range: own, own: true };
  const w = Number(ref.sets[i].weight), near = Math.max(1, Math.abs(w) * 0.15);
  // Each session's best set of these: tired later sets don't lower the range.
  const reps = comparable.filter(x => (x.unit || 'lbs') === (ref.unit || 'lbs')).slice(0, 12)
    .map(x => Math.max(0, ...x.sets.slice(i, i + length).filter(s => Math.abs(s.weight - w) <= near).map(s => s.reps))).filter(r => r > 0);
  return { range: usualRange(reps), own: false };
}

/* ---------- One step forward ---------- */
// reps: the reps of sets done at the same weight.
// own: you set the range yourself, so its top means more weight even if you may
// land a rep or two under the bottom at first.
function advance(reps, weight, { range: [lo, hi], own }, { step, origin }, kind, bw) {
  const oneMore = at => ({ weight, reps: reps.map((r, i) => (i === at ? r + 1 : r)), at, how: 'reps' });
  if (kind === 'time') return { weight, reps: reps.map((r, i) => (i ? r : r + 5)), at: 0, how: 'time' };
  // Up to 3 sets: all of them have to reach the top. With 4 or more, most of
  // them: the last ones are too tired to ever get there.
  const full = reps.filter(r => r >= hi).length, short = reps.findIndex(r => r < hi);
  if (reps[0] < hi || full < (reps.length > 3 ? Math.ceil(reps.length * 0.6) : reps.length)) return oneMore(short);
  // They did. Add weight if the reps that should be left (by the same formula
  // as the 1RM estimate) stay near the range. When the step is too big for
  // that, as on small dumbbells, keep adding reps first.
  // Bodyweight-only sets keep adding reps until you add weight yourself.
  const low = Math.min(...reps.filter(r => r >= hi)), body = kind === 'bodyweight' ? bw : 0, next = stepBy(weight, 1, step, origin);
  if (!(kind === 'bodyweight' && weight === 0) && body + weight > 0) {
    // Rounded up from ¾, so the step doesn't ask for less than you just did.
    const left = Math.floor(30 * ((body + weight) * (1 + low / 30) / (body + next) - 1) + .25);
    const fits = left + (reps.length > 1 && short < 0 ? 1 : 0);   // all sets full: the first ones had some to spare
    const first = Math.max(own ? lo : 1, Math.min(hi, fits));
    // Sets that were already behind keep their reps.
    if (fits >= (own ? lo - 2 : Math.min(lo, 8))) return { weight: next, reps: reps.map(r => Math.min(r, first)), at: 0, how: 'weight' };
  }
  return oneMore(short >= 0 ? short : reps.indexOf(low));
}

// The next step after session `ref`, in the unit it was logged in: all its
// sets, and `changes`, best set first. Moves the sets that show your strength
// and, if they're different, the back-off sets at the end.
export function nextStep(ref, comparable = [ref]) {
  const u = ref.unit || 'lbs', kind = entryKind(ref), bw = bodyweightIn(u, ref), judged = new Set(judgedSets(ref));
  const blocks = [];
  ref.sets.forEach((s, i) => {
    if (!judged.has(s)) return;
    const b = blocks.at(-1);
    if (b && b.weight === s.weight && b.start + b.reps.length === i) b.reps.push(s.reps);
    else blocks.push({ start: i, weight: s.weight, reps: [s.reps] });
  });
  const sets = ref.sets.map(s => ({ ...s }));
  if (!blocks.length || (kind === 'weight' && !blocks.some(b => b.weight > 0))) return { sets, changes: [] };
  const value = b => Math.max(...b.reps.map(r => setScore(b.weight, r, kind, bw) || 0));
  const top = blocks.reduce((a, b) => (value(b) > value(a) ? b : a));
  const changes = [...new Set([top, blocks.at(-1)])].map(b => {
    const range = rangeFor(ref, b, b === blocks[0], comparable);
    const step = advance(b.reps, b.weight, range, gridOf(ref.exercise, u), kind, bw);
    step.reps.forEach((r, i) => Object.assign(sets[b.start + i], { weight: step.weight, reps: r }));
    return { ...step, range: range.range, from: b, set: b.start + step.at };
  });
  return { sets, changes };
}

/* ---------- Which session to build on ---------- */
// The latest comparable one, unless it was a one-off bad day: clearly weaker
// than the one before at the same or fewer reps. Weaker twice in a row is real.
function pickReference([a, b, c]) {
  const reps = w => entryTop(w)?.reps || 0, bad = (x, y) => weaker(x, y) && reps(x) <= reps(y);
  return b && bad(a, b) && !(c && bad(b, c) && !shortRest(b, c)) ? { ref: b, badDay: true } : { ref: a, badDay: false };
}
// Fresher now than last time (flys before bench instead of after): a better recent
// session done as fresh as today says more.
function asFresh(ref, comparable, pos, from) {
  const best = w => judgedBest(w, ref.unit || 'lbs') || 0;
  if (positionOf(ref).prior - pos.prior < 1) return null;
  return comparable.find(w => w.date >= from && positionOf(w).prior <= pos.prior + 0.5 && best(w) > best(ref) * 1.001) || null;
}
const distance = (a, b) => Math.abs(a.prior - b.prior) + (a.again === b.again ? 0 : 2);

// You got stronger on it at another point in a workout since `ref`: the top set
// asks for that much more, at most two reps past last time.
function carryOver(ref, { sets, changes: [top] }) {
  const gain = top && top.how === 'reps' ? progressSince(ref) : 1, kind = entryKind(ref), bw = bodyweightIn(ref.unit || 'lbs', ref);
  if (gain <= 1) return;
  const s = sets[top.set], was = ref.sets[top.set], able = (setScore(was.weight, was.reps, kind, bw) || 0) * gain * 1.002;
  while (s.reps < Math.min(was.reps + 2, top.range[1]) && setScore(s.weight, s.reps + 1, kind, bw) <= able) { s.reps++; top.how = 'carried'; }
}
// The sets of a session done fresher than you are now, brought down to match: a
// lighter weight where a step fits, else fewer reps.
function whenTired(ref, factor) {
  const kind = entryKind(ref), { step, origin } = gridOf(ref.exercise, ref.unit || 'lbs'), judged = new Set(judgedSets(ref));
  if (factor > 0.985) return ref.sets;
  return ref.sets.map(s => {
    if (!judged.has(s)) return s;
    const lighter = kind === 'weight' ? downTo(s.weight * factor, step, origin) : 0;
    if (lighter >= s.weight * (factor - 0.05)) return { ...s, weight: lighter };
    return { ...s, reps: Math.max(1, kind === 'time' ? roundTo(s.reps * factor, 5) : Math.floor(30 * ((1 + s.reps / 30) * factor - 1) + 1e-6)) };
  });
}

// How many working sets to plan: as many as last time, unless that was a one-off
// with 3 or more above your usual and the time before (catching up on a muscle).
// list: newest first.
const workingCount = w => w.sets.filter(s => s.working).length;
export function usualSets([last, ...before]) {
  const n = last ? workingCount(last) : 0, past = before.map(workingCount).filter(Boolean).slice(0, 5).sort((a, b) => a - b);
  const usual = past.length > 1 ? past[Math.floor(past.length / 2)] : n, prior = before.length ? workingCount(before[0]) : n;
  return n >= Math.max(usual, prior) + 3 ? usual : n;
}

// The planned sets for an exercise started now. hold = why not to push today
// ('' = push). Returns { ref, match, sets }: ref is the session it builds on;
// match = false when nothing comparable was found, so ref is only a reference;
// grows = a set can be added today.
// more: a reason to do one set more than last time (see dayPlan in suggest.js).
export function planNext(name, date, { startedAt = '', kind = typeOf(name), hold = '', more = '' } = {}) {
  const all = regularSessions(exKey(name), kind).filter(w => w.sets.some(s => s.reps > 0));
  const before = all.filter(w => w.date <= date), list = [...(before.length ? before : all)].reverse();
  if (!list.length) return { ref: null, match: false, grows: false, sets: [] };

  const pos = positionNow(name, date, startedAt), comparable = list.filter(w => similar(pos, positionOf(w))), match = comparable.length > 0;
  const window = addDays(date, -7 * settings.recentWeeks), latest = match ? pickReference(comparable) : null;
  const fresher = latest && asFresh(latest.ref, comparable, pos, window);
  const { ref, badDay } = fresher ? { ref: fresher, badDay: false } : latest ? latest
    : { ref: list.slice(0, 30).reduce((a, w) => (distance(positionOf(w), pos) < distance(positionOf(a), pos) ? w : a)), badDay: false };
  const from = ref.unit || 'lbs', step = stepOf(name), side = !!ref.side;
  const away = ref.date < window, when = fresher ? `${shortDate(ref.date)}, as fresh as today` : 'Last time';
  const push = match && !badDay && !hold && !away && from === unit();
  const tired = match ? 1 : tiredFactor(name, pos) / tiredFactor(name, positionOf(ref));
  // Reps you got while more tired don't set the range for today.
  const alike = fresher ? comparable.filter(w => positionOf(w).prior <= pos.prior + 0.5) : comparable;
  const next = push ? nextStep(ref, alike) :{ sets: whenTired(ref, tired), changes: [] };
  if (push) carryOver(ref, next);
  const show = s => formatSet({ weight: inUnit(s.weight, from, step / 10), reps: s.reps }, kind, side);

  const why = (s, i) => {
    const was = ref.sets[i], last = show(was);
    if (!match) return `No similar session yet. Closest: ${last}, done ${isLater(positionOf(ref)) ? 'later in a workout' : 'fresh'}. ${s.weight !== was.weight || s.reps !== was.reps ? 'Lowered for the work you\'ve already done.' : 'Go by feel.'}`;
    if (badDay) return `Last time was an off day, so this repeats ${shortDate(ref.date)}: ${last}.`;
    if (away) return `Last done ${shortDate(ref.date)}: ${last}. Ease back in; go lighter if it feels heavy.`;
    if (hold) return `${when}: ${last}. ${hold}, so match it rather than push.`;
    const c = next.changes.find(x => i >= x.from.start && i < x.from.start + x.reps.length);
    if (c?.how === 'weight') return `${when}: ${last}. Your sets reached the top of the ${c.range.join('–')} range: go up to ${round1(s.weight)}.`;
    if (c?.set === i && c.how === 'carried') return `Last time here: ${last}. You've got stronger on it since, so go for ${s.reps}.`;
    if (c?.set === i) return `${when}: ${last}. Go for ${c.how === 'time' ? '5 s longer' : 'one more rep'}.`;
    return fresher ? `${when}: ${last}. Match it.` : `Match last time: ${last}.`;
  };
  const sets = next.sets.map((s, i) => {
    const weight = inUnit(s.weight, from, step);
    return { weight: String(weight), reps: String(s.reps), working: !!s.working, done: false, touched: false, goal: { weight, reps: s.reps }, plan: why(s, i) };
  });
  const again = positionOf(ref).again, most = usualSets([ref, ...list.filter(w => w !== ref && positionOf(w).again === again)]);
  for (let i = sets.length - 1; i >= 0 && sets.filter(s => s.working).length > most; i--) if (sets[i].working) sets.splice(i, 1);
  const end = sets.map(s => s.working).lastIndexOf(true), grows = end >= 0 && !hold && !badDay && !away;
  if (more && grows) sets.splice(end + 1, 0, { ...sets[end], goal: { ...sets[end].goal }, plan: `One set more than last time: ${more}.` });
  return { ref, match, grows, sets };
}

// The heaviest weight on the grid that's no more than v (0 = none).
const downTo = (v, step, origin) => Math.max(0, Math.round((origin + Math.floor((v - origin) / step + 1e-9) * step) * 100) / 100);

/* ---------- Deload ---------- */
// Half the working sets, about 10% lighter, same reps: less work and further
// from failure, while the weight stays familiar. (Coaches agree on cutting sets
// and stopping further from failure; load may stay the same. Bell et al.,
// Sports Medicine - Open, 2023.) Bodyweight sets and holds get shorter instead.
// Deload sets don't count as working sets. already = sets logged before it began.
export function deloadSets(ref, already = 0) {
  const kind = entryKind(ref), { step, origin } = gridOf(ref.exercise), from = ref.unit || 'lbs', judged = judgedSets(ref);
  const keep = Math.max(1, Math.ceil(judged.length / 2) - already);
  return judged.slice(0, keep).map(s => {
    const w = inUnit(s.weight, from, step), lighter = w > 0 ? downTo(w * 0.9, step, origin) || w : w;
    const reps = kind === 'weight' ? s.reps : Math.max(1, Math.ceil(s.reps * 0.8));
    return { weight: String(lighter), reps: String(reps), working: false, done: false, touched: false };
  });
}

// Missed the plan by 2 or more reps: the weight that should give the planned
// reps on the sets still to come, or null.
export function easierWeight(weight, reps, goalReps, { step, origin }) {
  if (!(weight > 0) || !(reps > 0) || goalReps - reps < 2) return null;
  const w = Math.min(downTo(weight * (1 + reps / 30) / (1 + goalReps / 30), step, origin), stepBy(weight, -1, step, origin));
  return w > 0 ? w : null;
}
