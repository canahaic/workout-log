// What to do next: the day's title, muscles behind on their weekly goal, and
// the day's plan on Today and in the exercise picker.
import { MUSCLES, muscleLabel, muscleRegion } from './config.js';
import { exKey, addDays, localDateStr, plural, round1, weekday } from './util.js';
import { workouts, settings } from './store.js';
import { profileFor, primaryOf, loggedCount, suggestionPool } from './exercises.js';
import { addVolume, regularSessions, volumeBetween } from './analysis.js';
import { ACCESSORY, focusMuscles, focusesOf, lean, musclesOf, plannedType, splitAfter, trainingDays } from './split.js';
import { analyzeMuscles, restingMuscles } from './recovery.js';
import { planNext, usualSets } from './plan.js';

export function dayEntries(date) { return workouts.filter(w => w.date === date); }

// "Chest day": the body region worked as a primary muscle by the most exercises.
export function dayTitle(date, names) {
  const counts = new Map();
  names.forEach(n => new Set((profileFor(n)?.primary || []).map(muscleRegion)).forEach(r => counts.set(r, (counts.get(r) || 0) + 1)));
  const regions = [...counts].sort((a, b) => b[1] - a[1]).map(([r]) => r);
  const label = r => ({ Legs: 'Leg', Abs: 'Core', Arms: 'Arm' }[r] || r);
  return { title: regions.length ? `${label(regions[0])} day` : weekday(date), regions };
}

// Goal muscles still short this week, furthest behind first, leaving out the ones on
// (or due) a deload. counts = sets per muscle so far.
export function behindMuscles(counts) {
  const resting = restingMuscles();
  return MUSCLES.map(([id]) => ({ id, short: settings.goals[id] - counts[id] }))
    .filter(m => settings.goals[m.id] > 0 && m.short > 0 && !resting.has(m.id)).sort((a, b) => b.short - a.short);
}

/* ---------- The day's plan ----------
   Every exercise gets two scores from 0 to 1, and they count equally:
   habit   how regularly you do it on this kind of day (recent days count more,
           the other focus day of the same split less);
   gain    how much its sets would do for muscles short of their weekly goal.
   The best one is picked and its sets are counted as done before picking the
   next, so two exercises don't fill the same gap. The result is shown in the
   order you usually do things.

   How much to do comes from the goals: a muscle's weekly sets shared out over
   the days you train it. If your usual exercises fall short of today's share,
   the plan has one exercise more than usual, and then a set more here and there.

   It looks ahead too. Ten sets in one day fill the week's count, then drop out of
   it all at once a week later. After a day like that, a muscle also needs sets
   when its count will have dropped by the next time you train it. And when you're
   behind, today asks for a normal share and a little more, not everything at once. */
const RECENT = .85;                     // each older day counts this much of the one after it
const OTHER_FOCUS = .4;                 // the other focus day of the split
const OTHER_LIFT = .3;                  // and less again for lifts that belong to that focus
const ENOUGH = 10;                      // sets for a muscle in one day; more is better saved for another
const BORROWED = .3;                    // days of another kind, until there are two of this kind
const AGAIN = .5;                       // on upper and full-body days: a muscle that already had an exercise
const NEW = .6;                         // an exercise you've never logged, against one you have

const SHORT = 1.5;                      // sets missing from a muscle's share today that earn it another exercise
const CATCH_UP = 2.5;                   // sets above a normal share to ask for when you're behind
const CRAMMED = 3;                      // sets above a normal share that make a day a catch-up day
const MOST = 5, EXTRA_SETS = 2;         // working sets per exercise, and sets added in one go

// How often a week you train, over the last 4 weeks: the kind of day given, else
// each muscle. Null under 2 weeks, when it's too early to say.
function rhythm(date, type) {
  const all = trainingDays(date), from = addDays(date, -28), first = all.at(-1)?.date;
  if (!first || first > addDays(date, -14)) return null;
  const weeks = (first > from ? Math.round((new Date(date) - new Date(first)) / 864e5) : 28) / 7, days = all.filter(d => d.date >= from);
  return m => Math.max(1, days.filter(d => (type && musclesOf(type.split).includes(m) ? d.type?.split === type.split : d.items.some(x => x.sets && primaryOf(x.name).includes(m)))).length / weeks);
}
// Goals that would take more than 10 sets a workout at the pace you train, as muscle names.
export function crowdedGoals() {
  const often = rhythm(localDateStr(new Date()), null);
  return often ? MUSCLES.filter(([m]) => settings.goals[m] / often(m) > ENOUGH).map(([, label]) => label) : [];
}

// Sets each muscle needs today although its count looks fine, so that a normal share
// next time still makes the goal. full: the muscles bunched() found.
function needAhead(date, often, today, full) {
  return Object.fromEntries([...full.keys()].filter(() => often).map(m => {
    const goal = settings.goals[m], share = goal / often(m), gap = Math.max(1, Math.round(7 / often(m)));
    const kept = gap > 6 ? 0 : volumeBetween(addDays(date, gap - 6), date).counts[m];   // still counted next time
    return [m, Math.max(0, Math.min(share - today[m], goal - share - kept))];
  }));
}
// Muscles with so many of the week's sets on one day that the count will fall well
// short when that day drops out: Map of muscle → { sets, day (when), todo (before then) }.
export function bunched(date = localDateStr(new Date())) {
  const often = rhythm(date, null), out = new Map();
  if (!often) return out;
  const days = [6, 5, 4, 3, 2, 1, 0].map(n => addDays(date, -n)).map(d => ({ d, counts: volumeBetween(d, d).counts }));
  const resting = restingMuscles();
  MUSCLES.forEach(([m]) => {
    const goal = settings.goals[m], share = goal / often(m);
    if (!goal || resting.has(m)) return;
    const big = days.reduce((a, b) => (b.counts[m] > a.counts[m] ? b : a)), sets = big.counts[m];
    if (sets < share + CRAMMED) return;
    // Sets done after it are still there when it drops out.
    const todo = Math.round(share - days.filter(x => x.d > big.d).reduce((n, x) => n + x.counts[m], 0));
    if (todo >= 2) out.set(m, { sets, day: weekday(addDays(big.d, 7)), todo });
  });
  return out;
}

// How regularly each exercise comes up on days like this, and how far into them.
function habits(date, type, done) {
  const seen = new Map(), days = trainingDays(date);
  const same = d => d.type?.split === type.split, own = type && musclesOf(type.split);
  // New to this split: go by the exercises for its muscles on other days.
  const borrow = type && days.filter(same).length < 2;
  const small = type && own.every(m => ACCESSORY.has(m));               // an arm day is all small muscles
  const mine = k => primaryOf(k).some(m => small || !ACCESSORY.has(m)) && primaryOf(k).every(m => own.includes(m));
  const against = k => type && focusesOf(type.split).length > 1 && lean(k, type.split) * (focusesOf(type.split)[0] === type.focus ? 1 : -1) < 0;
  const here = new Set();                                                // done on this very focus day
  let total = 0, length = 0, usual = 0, alike = 0, i = 0;
  for (const d of days) {
    const other = type && !same(d);
    const like = type ? (other ? (borrow && d.items.some(x => mine(x.key)) ? BORROWED : 0) : d.type.focus === type.focus ? 1 : OTHER_FOCUS)
      : !done.size || d.items.some(x => done.has(x.key)) ? 1 : .15;      // no fixed plan: days with the same exercises
    if (!like) continue;
    const w = like * RECENT ** i++, keys = [...new Set(d.items.map(x => x.key))].filter(k => !other || primaryOf(k).some(m => own.includes(m)));
    total += w;
    if (like === 1) { alike++; keys.forEach(k => here.add(k)); }
    if (!other) { usual += w; length += w * keys.length; }
    keys.forEach((k, at) => {
      const s = seen.get(k) || { w: 0, at: 0, n: 0 };
      // Bench on a chest day says little about shoulder days; pushdowns do.
      s.w += w * (like < 1 && against(k) ? OTHER_LIFT : 1); s.n += w; s.at += w * (keys.length > 1 ? at / (keys.length - 1) : 0);
      seen.set(k, s);
    });
  }
  return {
    rate: k => (total ? (seen.get(k)?.w || 0) / (total + .2) : 0),        // + .2: one day isn't a habit yet
    place: k => (seen.has(k) ? seen.get(k).at / seen.get(k).n : null),
    // Belongs to the other focus day, and you keep it there.
    away: k => alike > 1 && against(k) && !here.has(k),
    size: usual ? Math.min(8, Math.max(3, Math.round(length / usual))) : 5,
  };
}

// open: the exercises being logged now, as [{ name, sets }]. only: a filter for
// the exercises to choose from; more: how many to list instead of a day's worth.
// Returns { type, items: [{ name, why, more }], extra }; more = why to do a set more
// than last time ('' = don't); extra = the day is done, and these are optional.
export function dayPlan(date, { open = [], only = null, more = 0 } = {}) {
  const logged = trainingDays(addDays(date, 1)).find(d => d.date === date)?.items || [];
  const now = [...logged, ...open.map(x => ({ ...x, key: exKey(x.name) }))], done = new Set(now.map(x => x.key));
  const type = plannedType(date, now), habit = habits(date, type, done);
  const week = volumeBetween(addDays(date, -6), date).counts, day = volumeBetween(date, date).counts;
  open.forEach(({ name, sets }) => { const p = profileFor(name); if (p && sets) [week, day].forEach(c => addVolume(c, p, sets)); });
  const short = Object.fromEntries(behindMuscles(week).map(m => [m.id, m.short]));
  const often = rhythm(date, type), full = bunched(date), ahead = needAhead(date, often, day, full);
  const need = Object.fromEntries(MUSCLES.map(([m]) => [m, Math.max(short[m] || 0, ahead[m] || 0)]));

  // How much each muscle's gap matters today.
  const yesterday = new Set(trainingDays(date).filter(d => d.date === addDays(date, -1)).flatMap(d => d.items.flatMap(x => primaryOf(x.name))));
  const own = type ? musclesOf(type.split) : null, focus = type ? focusMuscles(type.focus) : [];
  const off = type ? focusMuscles(focusesOf(type.split).find(f => f !== type.focus)) : [];   // the other focus
  const after = type && splitAfter(type.split, date), next = after ? musclesOf(after) : [];
  const weight = m => (day[m] >= ENOUGH ? 0
    : own?.includes(m) ? (focus.includes(m) ? 1.25 : off.includes(m) ? .7 : 1)
    : (own ? (ACCESSORY.has(m) ? (next.includes(m) ? .3 : .6) : 0) : 1) * (yesterday.has(m) ? .4 : 1));
  const gain = (p, sets) => {
    const part = (m, per) => (need[m] > 0 ? per * weight(m) * Math.min(1, need[m] / (sets * per)) * Math.sqrt(need[m] / settings.goals[m]) : 0);
    return Math.min(1, (p.primary.reduce((n, m) => n + part(m, 1), 0) + p.secondary.reduce((n, m) => n + part(m, .5), 0)) / 1.5);
  };

  const reached = Math.max(-1, ...[...done].map(k => habit.place(k) ?? -1));
  const pool = suggestionPool().filter(e => !done.has(e.key) && (!only || only(e.name))).map(e => {
    const p = profileFor(e.name), last = regularSessions(e.key).slice(-6).reverse(), rate = habit.rate(e.key);
    // Another day's big lifts stay on that day, unless you do them on this one too.
    const fits = !!p?.primary.length && (!own || !!only || p.primary.every(m => own.includes(m) || ACCESSORY.has(m)));
    // You've done something that usually comes later: probably skipping it today.
    const at = habit.place(e.key), passed = at !== null && at < reached - .1;
    return { ...e, p, rate, fits, passed, sets: usualSets(last) || 3, known: loggedCount(e.key) > 0 };
  }).filter(e => (e.rate > 0 || e.fits) && (only || more || !habit.away(e.key)));

  // Days that cover both chest and back spread over the body before doubling up.
  const broad = own?.includes('chest') && own.includes('lats'), hit = new Set(now.flatMap(x => primaryOf(x.name)));

  // What's still missing from a muscle's share today, with the plan so far done.
  const planned = { ...day }, share = m => settings.goals[m] / (often ? often(m) : 2);
  const missing = m => (need[m] > 0 ? Math.min(need[m], Math.min(ENOUGH, share(m) + ((short[m] || 0) > share(m) + 1 ? CATCH_UP : 0)) - planned[m]) : 0);
  const count = (p, sets) => {
    p.primary.forEach(m => { need[m] = Math.max(0, (need[m] || 0) - sets); planned[m] += sets; });
    p.secondary.forEach(m => { need[m] = Math.max(0, (need[m] || 0) - sets / 2); planned[m] += sets / 2; });
  };

  // "Chest 4 sets short", or full for now but not for long.
  const why = m => `${muscleLabel(m)} ${short[m] ? `${plural(round1(short[m]), 'set')} short` : full.has(m) ? `${round1(full.get(m).sets)} sets drop off ${full.get(m).day}` : 'due before older sets drop off'}`;

  const items = [];
  const add = (least, fits = () => true) => {
    let best = null;
    for (const e of pool) {
      if (items.includes(e) || !fits(e)) continue;
      const g = e.p ? gain(e.p, e.sets) : 0;
      // No plan, no goals: nothing you trained yesterday.
      const tired = !own && e.p?.primary.length && e.p.primary.every(m => yesterday.has(m)) ? .4 : 1;
      const again = broad && e.p?.primary.length && e.p.primary.every(m => hit.has(m)) ? AGAIN : 1;
      const score = (e.known ? (e.rate + g) / 2 * tired : g / 2 * NEW) * (e.passed ? .5 : 1) * again;
      if (score > least && (!best || score > best.score + 1e-9)) best = Object.assign(e, { score });
    }
    if (!best) return false;
    items.push(best);
    // As many sets as it will really open with.
    if (best.known) best.sets = planNext(best.name, date).sets.filter(s => s.working).length || best.sets;
    if (best.p) {
      best.p.primary.forEach(m => hit.add(m));
      best.gap = [...best.p.primary].filter(m => need[m] > 0 && weight(m) > 0).sort((a, b) => (short[b] || 0) - (short[a] || 0) || need[b] - need[a])[0];
      count(best.p, best.sets);
    }
    return true;
  };
  for (const n = more || habit.size - done.size; items.length < n;) if (!add(.08)) break;
  const room = !more && own && habit.size < 8;
  if (room && done.size + items.length <= habit.size) add(.08, e => e.known && !e.passed && e.p?.primary.some(m => own.includes(m) && missing(m) >= SHORT));
  const extra = !more && !items.length && done.size >= habit.size;
  while (extra && items.length < 3) if (!add(.15)) break;
  // Still short: one set more of what trains it, unless the muscle needs a break.
  if (!more && !extra && own) {
    const held = new Set(analyzeMuscles().filter(a => a.fatigue || a.deloading).map(a => a.muscle));
    const canGrow = (e, m) => e.known && !e.more && e.sets < MOST && e.p?.primary.includes(m) && !e.p.primary.some(x => held.has(x)) && planNext(e.name, date).grows;
    for (let n = 0; n < EXTRA_SETS; n++) {
      const [m] = own.filter(x => !held.has(x) && missing(x) >= 1 && items.some(e => canGrow(e, x))).sort((a, b) => missing(b) - missing(a));
      if (!m) break;
      const e = items.filter(x => canGrow(x, m)).sort((a, b) => a.p.primary.length - b.p.primary.length || a.sets - b.sets)[0];
      e.more = short[m] ? `${muscleLabel(m)} ${plural(round1(short[m]), 'set')} short this week` : why(m);
      count(e.p, 1);
    }
  }
  // Your usual order; exercises new to this day go after the big ones.
  const place = e => habit.place(e.key) ?? (e.p.primary.some(m => !ACCESSORY.has(m)) ? .45 : .85);
  if (!more && !extra) items.sort((a, b) => a.passed - b.passed || place(a) - place(b));
  return {
    type, extra,
    items: items.map(e => ({
      name: e.name, more: e.more || '',
      why: [e.rate >= .4 ? 'Your usual' : e.rate > 0 ? 'You do this some days' : e.known ? '' : 'New for you',
        e.gap ? why(e.gap) : '', e.more ? '1 more set' : ''].filter(Boolean).join(' · ') || `Works ${e.p.primary.map(muscleLabel).join(' and ').toLowerCase()}`,
    })),
  };
}
