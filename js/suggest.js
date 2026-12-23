// What to do next: the day's title, muscles behind on their weekly goal, and
// the day's plan on Today and in the exercise picker.
import { MUSCLES, muscleLabel, muscleRegion } from './config.js';
import { exKey, addDays, plural, round1, weekday } from './util.js';
import { workouts, settings } from './store.js';
import { profileFor, primaryOf, latestRegular, loggedCount, suggestionPool } from './exercises.js';
import { addVolume, volumeBetween } from './analysis.js';
import { ACCESSORY, focusMuscles, focusesOf, lean, musclesOf, plannedType, splitAfter, trainingDays, workingSets } from './split.js';
import { restingMuscles } from './recovery.js';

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
   order you usually do things. */
const RECENT = .85;                     // each older day counts this much of the one after it
const OTHER_FOCUS = .4;                 // the other focus day of the split
const OTHER_LIFT = .3;                  // and less again for lifts that belong to that focus
const ENOUGH = 10;                      // sets for a muscle in one day; more is better saved for another
const BORROWED = .3;                    // days of another kind, until there are two of this kind
const AGAIN = .5;                       // on upper and full-body days: a muscle that already had an exercise
const NEW = .6;                         // an exercise you've never logged, against one you have

// How regularly each exercise comes up on days like this, and how far into them.
function habits(date, type, done) {
  const seen = new Map(), days = trainingDays(date);
  const same = d => d.type?.split === type.split, own = type && musclesOf(type.split);
  // New to this split: go by the exercises for its muscles on other days.
  const borrow = type && days.filter(same).length < 2;
  const small = type && own.every(m => ACCESSORY.has(m));               // an arm day is all small muscles
  const mine = k => primaryOf(k).some(m => small || !ACCESSORY.has(m)) && primaryOf(k).every(m => own.includes(m));
  let total = 0, length = 0, usual = 0, i = 0;
  for (const d of days) {
    const other = type && !same(d);
    const like = type ? (other ? (borrow && d.items.some(x => mine(x.key)) ? BORROWED : 0) : d.type.focus === type.focus ? 1 : OTHER_FOCUS)
      : !done.size || d.items.some(x => done.has(x.key)) ? 1 : .15;      // no fixed plan: days with the same exercises
    if (!like) continue;
    const w = like * RECENT ** i++, keys = [...new Set(d.items.map(x => x.key))].filter(k => !other || primaryOf(k).some(m => own.includes(m)));
    total += w;
    if (!other) { usual += w; length += w * keys.length; }
    keys.forEach((k, at) => {
      const s = seen.get(k) || { w: 0, at: 0, n: 0 };
      // Bench on a chest day says little about shoulder days; pushdowns do.
      const against = type && like < 1 && focusesOf(type.split).length > 1 && lean(k, type.split) * (focusesOf(type.split)[0] === type.focus ? 1 : -1) < 0;
      s.w += w * (against ? OTHER_LIFT : 1); s.n += w; s.at += w * (keys.length > 1 ? at / (keys.length - 1) : 0);
      seen.set(k, s);
    });
  }
  return {
    rate: k => (total ? (seen.get(k)?.w || 0) / (total + .2) : 0),        // + .2: one day isn't a habit yet
    place: k => (seen.has(k) ? seen.get(k).at / seen.get(k).n : null),
    size: usual ? Math.min(8, Math.max(3, Math.round(length / usual))) : 5,
  };
}

// open: the exercises being logged now, as [{ name, sets }]. only: a filter for
// the exercises to choose from; more: how many to list instead of a day's worth.
// Returns { type, items: [{ name, why }], extra }; extra = your usual number is
// done, and these are optional.
export function dayPlan(date, { open = [], only = null, more = 0 } = {}) {
  const logged = trainingDays(addDays(date, 1)).find(d => d.date === date)?.items || [];
  const now = [...logged, ...open.map(x => ({ ...x, key: exKey(x.name) }))], done = new Set(now.map(x => x.key));
  const type = plannedType(date, now), habit = habits(date, type, done);
  const week = volumeBetween(addDays(date, -6), date).counts, day = volumeBetween(date, date).counts;
  open.forEach(({ name, sets }) => { const p = profileFor(name); if (p && sets) [week, day].forEach(c => addVolume(c, p, sets)); });
  const short = Object.fromEntries(behindMuscles(week).map(m => [m.id, m.short])), need = { ...short };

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
    const p = profileFor(e.name), last = latestRegular(e.name), rate = habit.rate(e.key);
    // Another day's big lifts stay on that day, unless you do them on this one too.
    const fits = !!p?.primary.length && (!own || !!only || p.primary.every(m => own.includes(m) || ACCESSORY.has(m)));
    // You've done something that usually comes later: probably skipping it today.
    const at = habit.place(e.key), passed = at !== null && at < reached - .1;
    return { ...e, p, rate, fits, passed, sets: (last && workingSets(last)) || 3, known: loggedCount(e.key) > 0 };
  }).filter(e => e.rate > 0 || e.fits);

  // Days that cover both chest and back spread over the body before doubling up.
  const broad = own?.includes('chest') && own.includes('lats'), hit = new Set(now.flatMap(x => primaryOf(x.name)));

  const left = habit.size - done.size, extra = !more && left <= 0, items = [];
  while (items.length < (more || (extra ? 3 : left))) {
    let best = null;
    for (const e of pool) {
      if (items.includes(e)) continue;
      const g = e.p ? gain(e.p, e.sets) : 0;
      // No plan, no goals: nothing you trained yesterday.
      const tired = !own && e.p?.primary.length && e.p.primary.every(m => yesterday.has(m)) ? .4 : 1;
      const again = broad && e.p?.primary.length && e.p.primary.every(m => hit.has(m)) ? AGAIN : 1;
      const score = (e.known ? (e.rate + g) / 2 * tired : g / 2 * NEW) * (e.passed ? .5 : 1) * again;
      if (score > (extra ? .15 : .08) && (!best || score > best.score + 1e-9)) best = Object.assign(e, { score });
    }
    if (!best) break;
    items.push(best);
    if (best.p) {
      best.p.primary.forEach(m => hit.add(m));
      best.gap = [...best.p.primary].filter(m => need[m] > 0 && weight(m) > 0).sort((a, b) => short[b] - short[a])[0];
      best.p.primary.forEach(m => { need[m] = Math.max(0, (need[m] || 0) - best.sets); });
      best.p.secondary.forEach(m => { need[m] = Math.max(0, (need[m] || 0) - best.sets / 2); });
    }
  }
  // Your usual order; exercises new to this day go after the big ones.
  const place = e => habit.place(e.key) ?? (e.p.primary.some(m => !ACCESSORY.has(m)) ? .45 : .85);
  if (!more && !extra) items.sort((a, b) => a.passed - b.passed || place(a) - place(b));
  return {
    type, extra,
    items: items.map(e => ({
      name: e.name,
      why: [e.rate >= .4 ? 'Your usual' : e.rate > 0 ? 'You do this some days' : e.known ? '' : 'New for you',
        e.gap ? `${muscleLabel(e.gap)} ${plural(round1(short[e.gap]), 'set')} short` : ''].filter(Boolean).join(' · ') || `Works ${e.p.primary.map(muscleLabel).join(' and ').toLowerCase()}`,
    })),
  };
}
