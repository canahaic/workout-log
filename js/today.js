// The Today screen: the chosen day, its week, muscles, stats and exercises.
// The exercise being logged belongs to log.js, which passes it in as
// open = { name, date, active, note, slots, unit } (name '' = none).
import { MUSCLES } from './config.js';
import {
  $, addDays, exKey, escapeHtml, convertWeight, isDateStr, localDateStr, longDate, plural, round1, shortDate,
} from './util.js';
import { workouts, settings, unit } from './store.js';
import { profileFor, hasMuscles, findExercise } from './exercises.js';
import { addVolume, volumeBetween, weeklyVolume, bodyweightIn, entryBest, entryKind, entryTopText, regularSessions } from './analysis.js';
import { dayEntries, dayPlan, dayTitle } from './suggest.js';
import { allTypes, chooseType, dayType, focusText, plannedType, splitTitle, trainingDays, typeName, typeOn, typeText, workingSets } from './split.js';
import { renderBackupBanner } from './backup.js';
import { tick } from './ui.js';
import { timeSets, timeSpent, timeText } from './timing.js';

const icon = id => `<svg class="icon"><use href="#i-${id}"/></svg>`;
const doneSets = o => o.sets.filter(s => s.done && Number(s.reps) > 0);
const workingDone = o => doneSets(o).filter(s => s.working).length;

/* ---------- Which day is shown ----------
   Phones keep the app in memory overnight, so "today" can change while it's
   open. Coming back on a new day moves the date along, unless an exercise is
   still open (it belongs to the day it was started; the date moves once it's
   finished) or you were logging in the last few hours (a workout that runs
   past midnight stays one workout). */
const SAME_WORKOUT = 3 * 36e5;
let knownToday = localDateStr(new Date()), lastActive = 0, dayOver = false;

export const chosenDate = () => $('workoutDate').value;
export const markActive = () => { lastActive = Date.now(); };
export function showDate(date) { $('workoutDate').value = date; }
// An unfinished exercise was restored: what counted as today, and as recent, back then.
export function wasActiveAt(time) {
  if (!Number.isFinite(time)) return;
  lastActive = time;
  knownToday = localDateStr(new Date(time));
}
export function rollDate(busy) {
  const today = localDateStr(new Date());
  $('workoutDate').max = today;
  if (today === knownToday) return;
  if (Date.now() - lastActive >= SAME_WORKOUT) dayOver = true;
  if (!dayOver || busy) return;
  showDate(today);
  knownToday = today;
  dayOver = false;
}
// Picking a day yourself settles it.
function pickDate(date) {
  showDate(isDateStr(date) ? date : localDateStr(new Date()));
  knownToday = localDateStr(new Date());
  dayOver = false;
}

/* ---------- Rendering ---------- */
// Working sets each muscle worked this day got (primary 1, secondary ½): n that
// day, week in the 7 days up to it. Both include the open exercise's logged sets
// when it belongs to this day.
function dayMuscles(date, slots) {
  const day = volumeBetween(date, date).counts, week = volumeBetween(addDays(date, -6), date).counts;
  slots.forEach(o => {
    const p = profileFor(o.exName), n = workingDone(o);
    if (n && hasMuscles(p)) [day, week].forEach(counts => addVolume(counts, p, n));
  });
  return MUSCLES.filter(([m]) => day[m] > 0).map(([m, label]) => ({ m, label, n: day[m], week: week[m] })).sort((a, b) => b.n - a.n);
}

// Optional extras (Settings → Preferences): weight moved and new PRs.
function dayExtras(entries, slots, slotUnit) {
  const u = unit(), out = [];
  if (settings.showVolume) {
    let volume = 0;
    // Bodyweight exercises count bodyweight + added weight; holds don't count.
    [...entries.map(w => ({ sets: w.sets, unit: w.unit || 'lbs', kind: entryKind(w), bw: bodyweightIn(w.unit || 'lbs', w) })),
      ...slots.map(o => ({ sets: doneSets(o), unit: slotUnit, kind: o.kind, bw: bodyweightIn(slotUnit) }))]
      .forEach(e => e.kind !== 'time' && e.sets.forEach(x => {
        volume += convertWeight(((e.kind === 'bodyweight' ? e.bw : 0) + Number(x.weight)) * Number(x.reps), e.unit, u);
      }));
    out.push([volume >= 1000 ? `${round1(volume / 1000)}k` : String(Math.round(volume)), `${u === 'lbs' ? 'lb' : 'kg'} moved`]);
  }
  if (settings.showPRs) {
    const prs = entries.filter(w => {
      if (w.isDeload) return false;
      const earlier = regularSessions(exKey(w.exercise), entryKind(w)).filter(x => x.id !== w.id &&
        (x.date < w.date || (x.date === w.date && String(x.createdAt) < String(w.createdAt))));
      return earlier.length && (entryBest(w) || 0) > Math.max(...earlier.map(x => entryBest(x) || 0)) + 1e-6;
    }).length;
    out.push([prs, prs === 1 ? 'New PR' : 'New PRs', prs > 0]);
  }
  return out;
}

/* ---------- The days on top ----------
   A row of weeks that scrolls under the finger and settles on a whole week.
   Scrolling only looks around; tapping a day opens it. */
const WEEKS = 52;                                       // how far back it scrolls
const strip = () => $('weekStrip');
const mondayOf = s => addDays(s, -((new Date(s + 'T00:00:00').getDay() + 6) % 7));
let shown = { weeks: '', date: '' }, byTouch = false;

// First and last week to offer: back to your first workout (at least 4 weeks, at
// most a year), or around a day outside that, picked in the calendar.
function weekRange(date, today, oldest) {
  const chosen = mondayOf(date), least = addDays(mondayOf(today), -28), span = 7 * WEEKS;
  let last = mondayOf(today), first = mondayOf(oldest) < least ? mondayOf(oldest) : least;
  if (first < addDays(last, -span)) first = addDays(last, -span);
  if (chosen < first) { first = addDays(chosen, -28); if (addDays(first, span) < last) last = addDays(first, span); }
  if (chosen > last) { last = chosen; first = addDays(last, -span); }
  return [first, last];
}
function renderStrip(date, today) {
  const trained = new Set(workouts.map(w => w.date));
  const [first, last] = weekRange(date, today, workouts.reduce((a, w) => (isDateStr(w.date) && w.date < a ? w.date : a), today));
  const weeks = `${first} ${last} ${today}`, rebuilt = weeks !== shown.weeks;
  if (rebuilt) {
    let html = '';
    for (let week = first; week <= last; week = addDays(week, 7)) {
      html += `<div class="week-page" data-week="${week}">${Array.from({ length: 7 }, (_, i) => {
        const ds = addDays(week, i), d = new Date(ds + 'T00:00:00');
        return `<button type="button" class="day-dot${ds === today ? ' today' : ''}" data-date="${ds}"${ds > today ? ' disabled' : ''}><span>${d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span><b>${d.getDate()}</b><i></i></button>`;
      }).join('')}</div>`;
    }
    strip().innerHTML = html;
  }
  strip().querySelectorAll('[data-date]').forEach(b => {
    const ds = b.dataset.date, did = trained.has(ds);
    b.classList.toggle('trained', did);
    b.classList.toggle('selected', ds === date);
    b.setAttribute('aria-pressed', String(ds === date));
    b.setAttribute('aria-label', `${longDate(ds)}${ds === today ? ', today' : ''}${did ? ', trained' : ''}`);
  });
  const moved = shown.date !== date;
  shown = { weeks, date };
  if (rebuilt || moved) showWeek(mondayOf(date), !rebuilt);
  if (moved && !rebuilt) {                              // the day's content follows
    $('dayBody').classList.remove('day-in');
    void $('dayBody').offsetWidth;
    $('dayBody').classList.add('day-in');
  }
  labelStrip();
}
const weekInView = () => strip().children[Math.round(strip().scrollLeft / (strip().clientWidth || 1))]?.dataset.week || mondayOf(shown.date);
function showWeek(week, smooth) {
  const page = strip().querySelector(`[data-week="${week}"]`);
  if (!page) return;
  byTouch = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  strip().scrollTo({ left: page.offsetLeft, behavior: smooth && !calm ? 'smooth' : 'instant' });
}
// The month of the week in view, and a way back when that's not today.
function labelStrip() {
  const week = weekInView(), today = localDateStr(new Date());
  $('dateText').textContent = new Date(addDays(week, 3) + 'T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('todayBtn').classList.toggle('hidden', shown.date === today && week === mondayOf(today));
  $('weekPrev').disabled = week === strip().firstElementChild?.dataset.week;
  $('weekNext').disabled = week === strip().lastElementChild?.dataset.week;
}
function initStrip(go) {
  let last = '', waiting = false;
  strip().addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (!strip().clientWidth) return;                 // hidden while logging
      const week = weekInView();
      if (week === last) return;
      if (last && byTouch) tick({ haptics: settings.haptics, sound: settings.clickSound });
      last = week;
      labelStrip();
    });
  }, { passive: true });
  strip().addEventListener('touchstart', () => { byTouch = true; }, { passive: true });
  strip().addEventListener('click', e => {
    const b = e.target.closest('[data-date]');
    if (b && !b.disabled) go(b.dataset.date);
  });
  const turn = n => showWeek(addDays(weekInView(), 7 * n), true);
  $('weekPrev').addEventListener('click', () => turn(-1));
  $('weekNext').addEventListener('click', () => turn(1));
  $('todayBtn').addEventListener('click', () => {
    const today = localDateStr(new Date());
    if (shown.date !== today) go(today); else showWeek(mondayOf(today), true);
  });
  // Back from another screen, or the phone was turned: the chosen week again.
  let width = 0;
  new ResizeObserver(() => {
    const now = strip().clientWidth;
    if (now && now !== width) { showWeek(mondayOf(shown.date), false); labelStrip(); }
    width = now;
  }).observe(strip());
}

// What to do next, today only and when nothing is open: the whole plan before
// you start, the next three once you have.
function renderPlan(date, today, open, type, started) {
  const plan = date === today && !open.name ? dayPlan(date) : null, items = plan?.items.slice(0, started ? 3 : 8) || [];
  $('planBox').classList.toggle('hidden', !plan || (!items.length && !type && workouts.length > 0));
  if (!plan) return;
  $('planTitle').textContent = plan.extra ? 'If you want more' : 'Up next';
  const types = type ? allTypes() : [];
  $('planType').classList.toggle('hidden', types.length < 2);
  if (type) {
    const value = t => `${t.split}:${t.focus}`;
    $('planTypeText').textContent = typeName(type);
    $('planTypeSelect').innerHTML = '<option value="">Automatic</option>' + types.map(t => `<option value="${value(t)}">${typeName(t)}</option>`).join('');
    $('planTypeSelect').value = type.chosen ? value(type) : '';
  }
  $('planList').innerHTML = items.map((x, i) => `<button type="button" class="plan-row${i ? '' : ' first'}" data-suggest="${escapeHtml(x.name)}">
      <span class="pick-main"><span>${escapeHtml(x.name)}</span><small>${escapeHtml(x.why)}</small></span>${icon('chevron')}</button>`).join('') ||
    `<p class="empty">${started ? 'You\'re done for today.' : 'Pick any exercise. Suggestions start after your first workout.'}</p>`;
}

export function renderToday(open) {
  const date = chosenDate(), today = localDateStr(new Date());
  renderStrip(date, today);
  renderBackupBanner();

  const entries = dayEntries(date);
  const live = !!open.name && open.date === date;   // the open exercise belongs to this day
  const slots = live ? open.slots : [];             // it, and its superset partner
  const names = [...entries.map(w => w.exercise), ...slots.map(o => o.exName)];
  const { title, regions } = dayTitle(date, names);
  // The split's day: today's is worked out ahead, past days from what was done.
  const items = [...entries.map(w => ({ name: w.exercise, sets: workingSets(w) })), ...slots.map(o => ({ name: o.exName, sets: workingDone(o) || 1 }))];
  const type = date === today ? plannedType(date, items) : slots.length ? dayType(items, undefined, trainingDays(date)) : typeOn(date);
  const ago = date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : '';
  $('dayWhen').textContent = names.length || type || !ago ? [ago, longDate(date)].filter(Boolean).join(' · ') : longDate(date);
  $('dayWhen').classList.toggle('past', date !== today);   // a reminder that you'd be logging on another day
  $('dayTitle').textContent = type ? splitTitle(type) : names.length ? title : ago || 'No workout';
  $('daySub').textContent = names.length ? `${type ? (type.focus ? `${focusText(type)} · ` : '') : regions.length ? `${regions.join(' · ')} · ` : ''}${plural(new Set(names.map(exKey)).size, 'exercise')}` : type ? typeText(type) : date === today ? 'Nothing logged yet' : 'Nothing logged';
  renderPlan(date, today, open, type, entries.length);

  // Time spent, with the open exercise's sets so far.
  const time = timeText(timeSpent([...entries.map(w => ({ ...w, kind: entryKind(w) })),
    ...slots.map(o => { const t = timeSets(o.sets, o.kind, o.side); return { ...o, sets: o.sets.map((s, i) => ({ reps: s.reps, ...t[i] })) }; })]));
  $('dayTime').textContent = time;
  $('dayTime').classList.toggle('hidden', !time);

  // Each muscle worked: what this day added, and the 7-day total against its goal.
  const muscles = dayMuscles(date, slots);
  $('dayMuscles').innerHTML = muscles.map(({ m, label, n, week }) => {
    const goal = settings.goals[m];
    return `<div class="dm-row"><span class="dm-name">${label} <small>+${round1(n)}</small></span>
      <span class="dm-n${goal && week >= goal ? ' met' : ''}">${round1(week)}<small> ${goal ? `/ ${goal} ` : ''}wk</small></span>
      ${goal ? `<progress max="${goal}" value="${Math.min(week, goal)}" aria-label="${label}: ${round1(week)} of ${goal} weekly sets, ${round1(n)} from this day"></progress>` : '<span class="dm-nogoal"></span>'}</div>`;
  }).join('');
  $('dayMuscles').classList.toggle('hidden', !muscles.length);
  const extras = dayExtras(entries, slots, open.unit);
  $('dayStats').innerHTML = extras.map(([v, l, hi]) => `<div class="stat"><strong${hi ? ' class="accent"' : ''}>${v}</strong><span>${l}</span></div>`).join('');
  $('dayStats').classList.toggle('hidden', !extras.length);
  $('dayStats').style.setProperty('--cols', extras.length || 1);

  const notes = entries.filter(w => w.note).length + slots.filter(o => o.note).length;
  $('dayNotesBtn').classList.toggle('hidden', !notes);
  $('dayNotesBtn').querySelector('span').textContent = `${notes} ${notes === 1 ? 'note' : 'notes'}`;

  const rows = entries.map(w => {
    const name = findExercise(w.exercise)?.name || w.exercise;
    const pips = w.sets.map(s => `<i${s.working ? '' : ' class="warm"'}></i>`).join('');
    return `<button type="button" class="ex-card" data-edit="${escapeHtml(w.id)}" aria-label="Edit ${escapeHtml(name)} entry">
      <span class="ex-main"><strong>${escapeHtml(name)}</strong><small>${plural(w.sets.length, 'set')} · best ${escapeHtml(entryTopText(w))}${w.isDeload ? ' · deload' : ''}</small></span>
      <span class="pips" aria-hidden="true">${pips}</span></button>`;
  });
  if (live) {
    const n = doneSets(slots[0]).length, partner = slots[1]?.exName;
    rows.unshift(`<button type="button" class="ex-card live" id="resumeExercise">
      <span class="ex-main"><strong>${escapeHtml(open.name)}${partner ? ` + ${escapeHtml(partner)}` : ''}</strong><small>${partner ? 'Superset' : 'In progress'} · ${n ? `${plural(n, 'set')} logged, ` : ''}set ${open.active + 1} next</small></span>
      <span class="resume">Resume</span></button>`);
  }
  $('todayList').innerHTML = rows.join('') || (date === today ? '' : '<p class="empty">Nothing logged on this day yet.</p>');
  $('listHead').classList.toggle('hidden', !rows.length);
  // While an exercise is open, the main button goes back to it instead.
  $('addExerciseBtn').innerHTML = open.name
    ? `${icon('back')}<span>Resume ${escapeHtml(open.name)}</span>${open.date !== date ? `<small>${escapeHtml(shortDate(open.date))}</small>` : ''}`
    : `${icon('plus')}<span>Add exercise</span>${date !== today ? `<small>${escapeHtml(shortDate(date))}</small>` : ''}`;
  $('addExerciseBtn').classList.toggle('resume-btn', !!open.name);
}

// refresh() re-renders after the date changed.
export function initToday(refresh) {
  const date = $('workoutDate');
  showDate(localDateStr(new Date()));
  const go = to => { pickDate(to); refresh(); };
  date.addEventListener('change', () => go(date.value));
  $('dateLine').addEventListener('click', e => {
    if (e.target === date) return;
    e.preventDefault();
    try { date.showPicker(); } catch { date.focus(); }
  });
  initStrip(go);
  $('planTypeSelect').addEventListener('change', e => { chooseType(chosenDate(), e.target.value); refresh(); });
  // Back to the app, maybe on another day.
  const back = () => { if (document.visibilityState === 'visible' && localDateStr(new Date()) !== knownToday) refresh(); };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
}
