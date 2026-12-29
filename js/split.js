// The training split from Settings: what kind of day a workout was, and which one
// is next. Days with two focuses take turns. Each entry is saved with the day it
// was planned as; days without that are recognized by the muscles they trained.
import { PLANS } from './config.js';
import { exKey, cap } from './util.js';
import { workouts, settings, uiState, saveUiState, dataVersion } from './store.js';
import { primaryOf } from './exercises.js';

const days = () => PLANS[settings.split]?.days || {};
export const musclesOf = split => days()[split].muscles;
// A day's focuses, or [''] when it has none (or you turned them off).
export const focusesOf = split => (settings.splitFocus && days()[split]?.focuses) || [''];
// How much a set for each muscle says about the day's focus.
const FOCUS = {
  chest: { label: 'Chest', of: { chest: 1 } },
  back: { label: 'Back', of: { lats: 1, uback: 1 } },
  delts: { label: 'Shoulder', of: { fdelt: 1, sdelt: 1 } },
  uback: { label: 'Upper back', short: 'Upper', of: { uback: 1, rdelt: .5 } },
  lats: { label: 'Lat', of: { lats: 1 } },
  quads: { label: 'Quad', of: { quads: 1 } },
  hams: { label: 'Hamstring', of: { hams: 1, glutes: .5 } },
};
// Small muscles that fit in on any day.
export const ACCESSORY = new Set(['sdelt', 'rdelt', 'biceps', 'triceps', 'forearms', 'abs', 'calves']);

export const focusMuscles = focus => Object.keys(FOCUS[focus]?.of || {});
export const splitTitle = type => days()[type.split].title;
export const typeName = ({ split, focus }) => `${days()[split].label}${focus ? ` · ${FOCUS[focus].short || FOCUS[focus].label}` : ''}`;
// "Chest focus", '' for a day without one.
export const focusText = type => (type.focus ? `${FOCUS[type.focus].label} focus` : '');
export const usesSplit = () => settings.split !== 'none';
// Every kind of day there is to pick from.
export const allTypes = () => Object.keys(days()).flatMap(split => focusesOf(split).map(focus => ({ split, focus })));
export const workingSets = w => (w.sets || []).filter(s => s.working).length;
const byTime = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''));

// How much of the work (0 to 1) belongs to a day. Small muscles count half,
// since they get added to any day; abs don't count.
function share(items, split) {
  let mine = 0, total = 0;
  items.forEach(({ name, sets }) => {
    const primary = primaryOf(name).filter(m => m !== 'abs');
    primary.forEach(m => {
      const n = sets / primary.length * (ACCESSORY.has(m) ? .5 : 1);
      total += n;
      if (musclesOf(split).includes(m)) mine += n;
    });
  });
  return total ? mine / total : 0;
}
// The day the work belongs to; '' when it's a mix. When it fits several (push
// also fits upper), the most specific one; when two are the same (legs and
// lower), the first in order: the one you did longest ago.
const CLEAR = .65;
function mainSplit(items, order = Object.keys(days())) {
  const fits = order.map(split => ({ split, part: share(items, split), size: musclesOf(split).length })).filter(x => x.part > .5);
  const clear = fits.filter(x => x.part >= CLEAR);
  return (clear.length ? clear.sort((a, b) => a.size - b.size) : fits.sort((a, b) => b.part - a.part))[0]?.split || '';
}
// Toward the split's first focus (above 0) or its second (below 0).
export function lean(name, split) {
  const [a, b] = focusesOf(split).map(f => primaryOf(name).reduce((n, m) => n + (FOCUS[f]?.of[m] || 0), 0));
  return a - (b || 0);
}
const nextFocus = (split, past) => {
  const last = past.find(d => d.type?.split === split)?.type.focus, [a, b] = focusesOf(split);
  return last === a && b ? b : a;
};
// Which focus day it was: the one that was due, unless what you did clearly says
// otherwise. What you open with counts double. A lift that suits both (rows), or
// that you do on both (leg press), goes by how often you've done it on each.
// past: earlier days, newest first.
const CONTRARY = 3;                     // sets toward the other focus it takes
function focusFor(split, items, past) {
  const [a, b] = focusesOf(split);
  if (!b) return a;
  const due = nextFocus(split, past), same = past.filter(d => d.type?.split === split);
  const main = name => primaryOf(name).some(m => !ACCESSORY.has(m) && musclesOf(split).includes(m));
  const says = ({ name, sets }) => {
    const n = lean(name, split), on = same.filter(d => d.items.some(x => x.key === exKey(name)));
    if (!main(name) || (n && new Set(on.map(d => d.type.focus)).size < 2)) return n * sets;
    return on.reduce((sum, d) => sum + (d.type.focus === a ? 1 : -1), 0) / (on.length + 1) * sets;
  };
  const opener = items.find(x => main(x.name));
  const sum = items.reduce((n, x) => n + says(x) * (x === opener ? 2 : 1), 0), against = due === a ? -sum : sum;
  return against >= (same.length ? CONTRARY : .01) ? (due === a ? b : a) : due;
}
// items: [{ name, sets }] in the order they were done.
export function dayType(items, order, past = []) {
  items = items.filter(x => x.sets > 0);
  const split = mainSplit(items, order);
  return split ? { split, focus: focusFor(split, items, past) } : null;
}
// The day as it was planned, saved with its entries. Not used when the split was
// changed since, or most of the work belongs to another day after all.
function savedType(day, items, past) {
  if (!day || day.plan !== settings.split || !days()[day.split]) return null;
  if (share(items.map(x => ({ ...x, sets: x.sets || 1 })), day.split) <= .5) return null;
  return { split: day.split, focus: focusesOf(day.split).includes(day.focus) ? day.focus : focusFor(day.split, items, past) };
}

/* ---------- Every logged day, newest first (kept until the log changes) ---------- */
let cache = { version: -1, days: [] };
export function trainingDays(before) {
  if (cache.version !== dataVersion()) {
    const map = new Map();
    const saved = new Map();
    [...workouts].sort(byTime).forEach(w => { if (w.day) saved.set(w.date, w.day); if (!map.has(w.date)) map.set(w.date, []); map.get(w.date).push({ name: w.exercise, key: exKey(w.exercise), sets: workingSets(w) }); });
    // Oldest first, so days that look the same can take turns.
    const list = [];
    [...map].sort((a, b) => a[0].localeCompare(b[0])).forEach(([date, items]) => list.unshift({ date, items, type: savedType(saved.get(date), items, list) || dayType(items, splitQueue(list), list) }));
    cache = { version: dataVersion(), days: list };
  }
  return cache.days.filter(d => d.date < before);
}
export const typeOn = date => trainingDays(date + '~').find(d => d.date === date)?.type || null;

/* ---------- The day you're on ---------- */
function splitQueue(past) {
  const last = s => past.find(d => d.type?.split === s)?.date || '';
  return Object.keys(days()).sort((a, b) => last(a).localeCompare(last(b)));   // longest ago first
}
// The day after this one, so its muscles aren't tired out the day before; '' if there's only one kind.
export const splitAfter = (split, date) => splitQueue(trainingDays(date)).find(s => s !== split) || '';

// Your choice for the day if you made one; else the split you trained longest
// ago with the focus it didn't have last time. Once you've started, what you do
// can change that (see focusFor).
export function plannedType(date, items = []) {
  if (!usesSplit()) return null;
  const mine = uiState.dayType;
  if (mine?.date === date && days()[mine.split] && focusesOf(mine.split).includes(mine.focus)) return { split: mine.split, focus: mine.focus, chosen: true };
  const past = trainingDays(date), queue = splitQueue(past);
  if (!items.length && !past.length) return null;                 // nothing to go by yet
  // One small exercise says nothing; two that make up a day of their own (arms) do.
  const done = items.map(x => ({ ...x, sets: x.sets || 1 })), belongs = mainSplit(done, queue);
  const started = belongs && (items.some(x => primaryOf(x.name).some(m => !ACCESSORY.has(m))) ||
    (items.length > 1 && musclesOf(belongs).every(m => ACCESSORY.has(m))));
  // What's due stays as long as everything fits it: benching first can still be an upper day.
  const split = started && share(done, queue[0]) < CLEAR ? belongs : queue[0];
  // A set or two into the first exercise already says what it is.
  const focus = started ? focusFor(split, done.map(x => ({ ...x, sets: Math.max(2, x.sets) })), past) : nextFocus(split, past);
  return { split, focus, chosen: false };
}
// Saved with each entry: the day it's part of, going by everything done so far.
export function dayStamp(date, items) {
  const type = plannedType(date, items);
  return type ? { plan: settings.split, split: type.split, focus: type.focus } : null;
}
// The line under the day's title before you start.
export const typeText = type => cap([focusText(type), type.chosen ? 'your pick' : Object.keys(days()).length > 1 ? 'next in your rotation' : 'planned for today'].filter(Boolean).join(' · '));
// value: 'pull:lats', or '' to go back to automatic.
export function chooseType(date, value) {
  const [split, focus = ''] = value.split(':');
  saveUiState({ dayType: value ? { date, split, focus } : null });
}
