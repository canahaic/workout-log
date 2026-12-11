// The Train tab: Today (the day's exercises), logging an exercise one set at
// a time (weight ruler, reps ±, overload hints, guidance), the rest timer,
// the exercise picker and details sheet, drafts and saving.
import { STORAGE, MUSCLES, muscleLabel, muscleRegion } from './config.js';
import {
  $, exKey, escapeHtml, convertWeight, formatWeight, round1, roundTo, plural, newId,
  localDateStr, longDate, isDateStr, weekday,
} from './util.js';
import { workouts, settings, unit, unitStep, saveWorkouts } from './store.js';
import {
  profileFor, hasMuscles, primaryOf, muscleSummary, matchesSearch, exrxUrl,
  exerciseIndex, findExercise, sessionsFor, latestRegular, suggestionPool, canonicalName,
} from './exercises.js';
import {
  estimateOneRm, bestEstimate, entryBest, addVolume, weeklyVolume, needsDeload,
  analyzeMuscles, formulaName,
} from './analysis.js';
import { openEntryEditor } from './history.js';
import { toast, celebrate, progressBar } from './ui.js';

const icon = id => `<svg class="icon"><use href="#i-${id}"/></svg>`;
const TICK = 11;                       // px per weight step on the ruler
const RING = 2 * Math.PI * 124;        // rest ring circumference

// The exercise being logged ('' = none). Sets: { weight, reps, working, done, touched }.
let exName = '';
let sets = [];
let active = 0;                        // the set shown in the big editor
let isDeload = false;
let sore = false;
let deloadDismissed = '';
let edited = false;                    // changed by hand since it was loaded
let draftId = newId();                 // becomes the saved entry's id
let lastSaveAt = 0;
let mode = 'today';                    // today | log | rest
const rest = { end: 0, total: 0, timer: 0, buzzed: false };

export const currentName = () => exName;

/* =====================================================================
   Helpers
   ===================================================================== */
const num = v => (v === '' || v === null || v === undefined ? NaN : Number(v));
const valid = s => Number.isFinite(num(s.weight)) && num(s.weight) >= 0 && Number.isFinite(num(s.reps)) && num(s.reps) > 0;
const clean = s => ({ weight: num(s.weight), reps: num(s.reps), working: !!s.working });
const doneSets = () => sets.filter(s => s.done && valid(s)).map(clean);
const shortUnit = () => (unit() === 'lbs' ? 'lb' : 'kg');

// A previous session's sets in the current unit, rounded to its step, as planned sets.
function setsInUnit(session, transform = w => w) {
  return session.sets.map(s => ({
    weight: String(roundTo(transform(convertWeight(Number(s.weight), session.unit || 'lbs', unit())), unitStep())),
    reps: String(s.reps), working: !!s.working, done: false, touched: false,
  }));
}
// "185 × 8" for a logged session's set i, in the current unit.
function priorSet(i) {
  const last = isDeload ? null : latestRegular(exName), p = last?.sets?.[i];
  if (!p) return null;
  return { weight: roundTo(convertWeight(Number(p.weight), last.unit || 'lbs', unit()), unitStep() / 10), reps: Number(p.reps) };
}
const bestSet = list => list.reduce((a, s) => (estimateOneRm(s.weight, s.reps) > estimateOneRm(a.weight, a.reps) ? s : a), list[0]);

function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  $('todayScreen').classList.toggle('hidden', m !== 'today');
  $('logScreen').classList.toggle('hidden', m !== 'log');
  $('restScreen').classList.toggle('hidden', m !== 'rest');
  window.scrollTo({ top: 0 });
}

/* =====================================================================
   Overload: compare today with the last regular session
   ===================================================================== */
// Today's best estimate (logged sets + the one being edited), last session's,
// and whether one tap on weight + or reps + would beat it.
function overload() {
  const u = unit(), step = unitStep(), a = sets[active];
  const counted = sets.filter((s, i) => (s.done || i === active) && valid(s)).map(clean);
  const current = bestEstimate(counted);
  const last = !isDeload && latestRegular(exName);
  const target = last ? entryBest(last, u) : null;
  const ahead = target !== null && current !== null && current > target + 1e-9;
  const w = num(a?.weight), r = num(a?.reps);
  const can = target !== null && !ahead && w > 0 && r > 0;
  return {
    current, target, ahead,
    weight: can && estimateOneRm(w + step, r) > target,
    reps: can && estimateOneRm(w, r + 1) > target,
  };
}

/* =====================================================================
   Logging screen
   ===================================================================== */
function renderSetList() {
  $('setList').innerHTML = sets.map((s, i) => {
    const prior = priorSet(i);
    const better = s.done && prior && valid(s) && (num(s.weight) > prior.weight || (num(s.weight) === prior.weight && num(s.reps) > prior.reps));
    const value = `${s.weight === '' ? '—' : s.weight} × ${s.reps === '' ? '—' : s.reps}`;
    const state = s.done ? (better ? `<span class="set-up" title="Beat last time">${icon('up')}</span>` : icon('check')) : i === active ? '<span class="now">Now</span>' : '';
    return `<div class="set-row${s.done ? ' done' : ''}${i === active ? ' active' : ''}">
      <button type="button" class="set-sel" data-sel="${i}" aria-label="Set ${i + 1}: ${value}${s.done ? ', logged' : ''}">
        <span class="set-n">Set ${i + 1}</span><span class="set-v">${value}</span>${s.working ? '' : '<span class="badge muted">Warm-up</span>'}${state}
      </button>
      ${i === active && sets.length > 1 ? `<button type="button" class="set-del" data-del="${i}" aria-label="Remove set ${i + 1}">${icon('x')}</button>` : ''}
    </div>`;
  }).join('');
}

function renderRuler(value) {
  const step = unitStep(), v = Number(value) || 0, base = roundTo(v, step), ticks = [];
  for (let i = -16; i <= 16; i++) {
    const tv = base + i * step;
    if (tv < 0) continue;
    const major = Math.abs(roundTo(tv / (step * 4), 1) - tv / (step * 4)) < 1e-9;
    const x = (i - (v - base) / step) * TICK;
    ticks.push(`<span class="tick${major ? ' major' : ''}" style="--x:${x}px">${major && i ? `<b>${round1(tv)}</b>` : ''}</span>`);
  }
  $('rulerTrack').innerHTML = ticks.join('');
  $('ruler').setAttribute('aria-valuenow', String(v));
}

// Inputs size to their number so the unit sits right after it.
const fit = input => input.style.setProperty('--chars', Math.max(1, input.value.length || 1));

function renderEditor({ keepInputs = false } = {}) {
  const s = sets[active];
  $('editorLabel').textContent = `SET ${active + 1} · WEIGHT`;
  if (!keepInputs) {
    $('weightInput').value = s.weight;
    $('repsInput').value = s.reps;
  }
  $('weightInput').step = unitStep();
  fit($('weightInput')); fit($('repsInput'));
  $('unitLabel').textContent = shortUnit();
  document.querySelectorAll('[data-nudge="weight"]').forEach(b => {
    b.setAttribute('aria-label', `${b.dataset.dir === '1' ? 'Add' : 'Remove'} ${unitStep()} ${unit()}`);
  });
  $('workingToggle').setAttribute('aria-pressed', String(!!s.working));
  $('soreToggle').setAttribute('aria-pressed', String(sore));
  renderRuler(s.weight);
  $('logSetLabel').textContent = s.done ? `Update set ${active + 1}` : `Log set ${active + 1}`;
  $('finishExercise').classList.toggle('hidden', !sets.some(x => x.done));
}

// Estimate, PR colours, glowing + buttons and the hint under the sets.
function renderHints() {
  const u = unit(), o = overload(), s = sets[active];
  $('liveEstimate').classList.toggle('hidden', !settings.showEstimate);
  $('liveEstimateValue').textContent = formatWeight(o.current, u);
  $('liveEstimateStatus').textContent =
    o.target === null ? `${formulaName()} formula`
    : o.ahead ? `↑ ${formatWeight(o.current - o.target, u)} over last time`
    : o.current !== null && Math.abs(o.current - o.target) < 1e-9 ? 'Matching last time'
    : `Last time ${formatWeight(o.target, u)}`;
  $('liveEstimateStatus').classList.toggle('good', o.ahead);

  $('weightPlus').classList.toggle('encourage', o.weight);
  $('repsPlus').classList.toggle('encourage', o.reps);

  // Gold within 3% of your best-ever estimate, teal above it (sets you changed only).
  const best = Math.max(0, ...sessionsFor(exName).filter(w => !w.isDeload).map(w => entryBest(w) || 0));
  const est = s.touched && valid(s) ? estimateOneRm(s.weight, s.reps) : null;
  const pr = best > 0 && est !== null && est > best + 1e-6, near = best > 0 && est !== null && est >= best * 0.97 && !pr;
  ['weightInput', 'repsInput'].forEach(id => { $(id).classList.toggle('new-pr', pr); $(id).classList.toggle('near-pr', near); });

  const prior = priorSet(active), chip = $('overloadChip');
  const text = o.ahead ? 'Ahead of last session. Nice work.'
    : o.reps ? `${prior ? `Last time ${prior.weight} × ${prior.reps}. ` : ''}One more rep beats last session.`
    : o.weight ? `+${unitStep()} ${shortUnit()} beats last session.`
    : prior ? `Last time ${prior.weight} × ${prior.reps}.` : '';
  chip.innerHTML = text ? `${icon(o.ahead || o.reps || o.weight ? 'up' : 'cal')}<span>${escapeHtml(text)}</span>` : '';
  chip.classList.toggle('hidden', !text);
}

// Deload prompt and progression tip, based on how each of the exercise's
// primary muscles is doing across all of their exercises.
function renderGuidance() {
  const prompt = $('deloadPrompt'), tip = $('progressTip');
  const muscles = primaryOf(exName);
  const analyses = analyzeMuscles(muscles);
  const needDeload = analyses.filter(a => a.deloadReason).map(a => `${a.label}: ${a.deloadReason}`);
  if (!muscles.length && needsDeload(exName)) needDeload.push('sore two sessions in a row');
  const showPrompt = !isDeload && needDeload.length && deloadDismissed !== exKey(exName);
  prompt.classList.toggle('hidden', !showPrompt);
  prompt.innerHTML = !showPrompt ? '' : `<strong>${escapeHtml(needDeload.join(' · '))}.</strong> Consider a deload today.
    <div class="actions">
      <button type="button" class="btn ghost" id="skipDeload" data-deload="skip">Not now</button>
      <button type="button" class="btn primary" id="startDeload" data-deload="start">Start deload</button>
    </div>`;

  const tips = isDeload ? [] : analyses.filter(a => a.stagnant && !a.deloadReason).map(a => {
    if (a.fatigue) return `<strong>${a.label}</strong> has stalled for ${plural(a.stalled, 'session')}, but it ${a.fatigue}. Hold your weights today.`;
    if (!a.progression) return '';
    const here = a.progression.key === exKey(exName);
    return `<strong>${a.label}</strong>: ${plural(a.stalled, 'session')} without progress. ${here ? 'Try this today: ' : 'Best bet: '}${escapeHtml(a.progression.text)}`;
  }).filter(Boolean);
  tip.innerHTML = tips.join('<br>');
  tip.classList.toggle('hidden', !tips.length);
}

function renderLog() {
  if (!exName) return;
  const p = profileFor(exName);
  $('exTitle').textContent = exName;
  $('exMuscles').textContent = isDeload ? 'Deload · half weight' : hasMuscles(p) ? muscleSummary(p) : 'Tap to set muscles';
  renderSetList();
  renderEditor();
  renderHints();
  renderGuidance();
}

// After the big editor changes: everything except the inputs being typed in.
function afterEdit() {
  sets[active].touched = true;
  edited = true;
  renderSetList();
  renderEditor({ keepInputs: true });
  renderHints();
  saveDraft();
}

function nudge(kind, dir) {
  const s = sets[active];
  if (kind === 'weight') {
    const step = unitStep();
    s.weight = String(Math.max(0, roundTo((num(s.weight) || 0) + dir * step, step)));
    $('weightInput').value = s.weight;
  } else {
    s.reps = String(Math.max(0, (num(s.reps) || 0) + dir));
    $('repsInput').value = s.reps;
  }
  afterEdit();
}

function select(i) {
  active = Math.max(0, Math.min(i, sets.length - 1));
  renderLog();
  saveDraft();
}

function removeSet(i) {
  if (sets.length < 2) return;
  sets.splice(i, 1);
  edited = true;
  select(Math.min(i, sets.length - 1));
}

// Marks the set in the editor as done, moves on to the next one (adding a
// copy of this set if none is left) and starts the rest timer.
function logSet() {
  const s = sets[active];
  if (!valid(s)) { toast('Enter the reps first'); $('repsInput').focus(); return; }
  const wasDone = s.done;
  s.done = true;
  s.touched = true;
  edited = true;
  if (wasDone) { toast(`Set ${active + 1} updated`); renderLog(); saveDraft(); return; }
  let next = sets.findIndex((x, i) => i > active && !x.done);
  if (next < 0) next = sets.findIndex(x => !x.done);
  if (next < 0) { sets.push({ weight: s.weight, reps: s.reps, working: s.working, done: false, touched: false }); next = sets.length - 1; }
  const logged = active;
  active = next;
  saveDraft();
  if (s.working) weeklyToast();
  if (settings.restSeconds > 0) startRest(logged);
  else renderLog();
}

// "Chest · 10 / 12 this week" after a working set, when the muscle has a goal.
function weeklyToast() {
  const p = profileFor(exName);
  const m = hasMuscles(p) ? p.primary.find(x => settings.goals[x] > 0) : null;
  if (!m || !inWeek()) return;
  const counts = liveWeekly();
  toast(`${muscleLabel(m)} · ${round1(counts[m])} / ${settings.goals[m]} this week`);
}
const inWeek = () => { const { from, to } = weeklyVolume(); const d = $('workoutDate').value; return d >= from && d <= to; };
function liveWeekly() {
  const { counts } = weeklyVolume();
  const p = exName && profileFor(exName);
  if (hasMuscles(p) && inWeek() && !isDeload) addVolume(counts, p, sets.filter(s => s.done && s.working && valid(s)).length);
  return counts;
}

/* =====================================================================
   Rest timer
   ===================================================================== */
function startRest(loggedIndex) {
  const s = sets[loggedIndex];
  rest.total = settings.restSeconds;
  rest.end = Date.now() + rest.total * 1000;
  rest.buzzed = false;
  $('restSub').textContent = `Set ${loggedIndex + 1} logged · ${s.weight} × ${s.reps}`;
  renderLog();                         // keeps the logging screen current underneath
  renderRestNext();
  setMode('rest');
  clearInterval(rest.timer);
  rest.timer = setInterval(tickRest, 250);
  tickRest();
}
function renderRestNext() {
  const n = sets[active], o = overload(), prior = priorSet(active);
  $('restNextSet').textContent = `Set ${active + 1}`;
  $('restNextValue').textContent = `${n.weight || '—'} × ${n.reps || '—'}`;
  $('restNextHint').textContent = o.reps ? 'One more rep than this beats last session'
    : o.weight ? `+${unitStep()} ${shortUnit()} beats last session`
    : prior ? `Last time ${prior.weight} × ${prior.reps}` : '';
  $('restSkip').textContent = `Start set ${active + 1}`;
}
function tickRest() {
  const left = Math.max(0, (rest.end - Date.now()) / 1000), secs = Math.ceil(left);
  $('restTime').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  $('restOf').textContent = left > 0 ? `of ${Math.floor(rest.total / 60)}:${String(rest.total % 60).padStart(2, '0')} rest` : 'Time to lift';
  $('restRing').style.strokeDashoffset = String(RING * (1 - left / Math.max(1, rest.total)));
  document.body.classList.toggle('rest-over', left <= 0);
  if (left <= 0 && !rest.buzzed) { rest.buzzed = true; navigator.vibrate?.([200, 100, 200]); }
}
function adjustRest(sec) {
  rest.end = Math.max(Date.now(), rest.end + sec * 1000);
  rest.total = Math.max(rest.total, Math.ceil((rest.end - Date.now()) / 1000));
  if (sec > 0) rest.buzzed = false;
  tickRest();
}
function stopRest() {
  clearInterval(rest.timer);
  document.body.classList.remove('rest-over');
  setMode('log');
  renderLog();
}

/* =====================================================================
   Today
   ===================================================================== */
function dayEntries(date) { return workouts.filter(w => w.date === date); }

// "Chest day": the body region worked as a primary muscle by the most exercises.
function dayTitle(date, names) {
  const counts = new Map();
  names.forEach(n => new Set((profileFor(n)?.primary || []).map(muscleRegion)).forEach(r => counts.set(r, (counts.get(r) || 0) + 1)));
  const regions = [...counts].sort((a, b) => b[1] - a[1]).map(([r]) => r);
  const label = r => ({ Legs: 'Leg', Abs: 'Core', Arms: 'Arm' }[r] || r);
  return { title: regions.length ? `${label(regions[0])} day` : weekday(date), regions };
}

function dayStats(date, entries) {
  const u = unit();
  let working = 0, volume = 0, prs = 0;
  const all = [...entries.map(w => ({ sets: w.sets, unit: w.unit || 'lbs', deload: w.isDeload })),
    ...(exName && date === $('workoutDate').value ? [{ sets: doneSets(), unit: u, deload: isDeload }] : [])];
  all.forEach(e => e.sets.forEach(s => {
    if (s.working && !e.deload) working++;
    volume += convertWeight(Number(s.weight) * Number(s.reps), e.unit, u);
  }));
  entries.forEach(w => {
    if (w.isDeload) return;
    const earlier = workouts.filter(x => !x.isDeload && x.id !== w.id && exKey(x.exercise) === exKey(w.exercise) &&
      (x.date < w.date || (x.date === w.date && String(x.createdAt) < String(w.createdAt))));
    if (earlier.length && (entryBest(w) || 0) > Math.max(...earlier.map(x => entryBest(x) || 0)) + 1e-6) prs++;
  });
  const vol = volume >= 1000 ? `${round1(volume / 1000)}k` : String(Math.round(volume));
  return [[working, 'Working sets'], [vol, `${shortUnit()} moved`], [prs, prs === 1 ? 'New PR' : 'New PRs']];
}

function renderToday() {
  const date = $('workoutDate').value, today = localDateStr(new Date());
  $('dateText').textContent = isDateStr(date) ? longDate(date) : 'Pick a date';
  $('dateLine').classList.toggle('not-today', date !== today);

  const entries = dayEntries(date);
  const names = [...entries.map(w => w.exercise), ...(exName ? [exName] : [])];
  const { title, regions } = dayTitle(date, names);
  $('dayTitle').textContent = title;
  $('daySub').textContent = names.length ? `${regions.join(' · ')}${regions.length ? ' · ' : ''}${plural(new Set(names.map(exKey)).size, 'exercise')}` : 'Nothing logged yet';

  // Monday-first week around the chosen date; tap a day to log there.
  const d = new Date(date + 'T00:00:00'), monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const trained = new Set(workouts.map(w => w.date));
  $('weekStrip').innerHTML = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday); day.setDate(monday.getDate() + i);
    const ds = localDateStr(day), label = day.toLocaleDateString(undefined, { weekday: 'narrow' });
    const cls = `${trained.has(ds) ? ' trained' : ''}${ds === date ? ' selected' : ''}${ds === today ? ' today' : ''}`;
    return `<button type="button" class="day-dot${cls}" data-date="${ds}" aria-label="${longDate(ds)}${trained.has(ds) ? ', trained' : ''}" ${ds > today ? 'disabled' : ''}><span>${label}</span><i></i></button>`;
  }).join('');

  $('dayStats').innerHTML = dayStats(date, entries).map(([v, l], i) =>
    `<div class="stat"><strong${i === 2 && Number(v) > 0 ? ' class="accent"' : ''}>${v}</strong><span>${l}</span></div>`).join('');

  const rows = entries.map(w => {
    const name = findExercise(w.exercise)?.name || w.exercise, top = bestSet(w.sets);
    const pips = w.sets.map(s => `<i${s.working ? '' : ' class="warm"'}></i>`).join('');
    return `<button type="button" class="ex-card" data-edit="${escapeHtml(w.id)}" aria-label="Edit ${escapeHtml(name)} entry">
      <span class="ex-main"><strong>${escapeHtml(name)}</strong><small>${plural(w.sets.length, 'set')} · best ${top.weight} × ${top.reps}${w.isDeload ? ' · deload' : ''}</small></span>
      <span class="pips" aria-hidden="true">${pips}</span></button>`;
  });
  if (exName) {
    const n = sets.filter(s => s.done).length;
    rows.unshift(`<button type="button" class="ex-card live" id="resumeExercise">
      <span class="ex-main"><strong>${escapeHtml(exName)}</strong><small>In progress · ${n ? `${plural(n, 'set')} logged, ` : ''}set ${active + 1} next</small></span>
      <span class="resume">Resume</span></button>`);
  }
  $('todayList').innerHTML = rows.join('') || '<p class="empty">Nothing logged on this day yet.</p>';
}

/* =====================================================================
   Loading, switching, saving
   ===================================================================== */
function loadExercise(name) {
  exName = canonicalName(name);
  isDeload = false;
  sore = false;
  deloadDismissed = '';
  edited = false;
  const last = latestRegular(exName);
  sets = last ? setsInUnit(last) : [{ weight: '', reps: '', working: true, done: false, touched: false }];
  active = 0;
  saveDraft();
}

function applyDeload() {
  const last = latestRegular(exName);
  if (!last) return;
  isDeload = true;
  // Halve, round up to the unit's step, and don't count deload sets as working sets.
  const step = unitStep();
  sets = [...sets.filter(s => s.done), ...setsInUnit(last, w => Math.ceil(w / 2 / step) * step).map(s => ({ ...s, working: false }))];
  active = sets.findIndex(s => !s.done);
  renderLog();
  saveDraft();
  toast('Deload: weights halved');
}

const hasProgress = () => sets.some(s => s.done) || edited;

export function resetLogForm() {
  exName = '';
  sets = [];
  active = 0;
  isDeload = false;
  sore = false;
  deloadDismissed = '';
  edited = false;
  clearInterval(rest.timer);
  setMode('today');
  refreshLog();
}

function discardExercise() {
  if (hasProgress() && !confirm(`Discard ${exName}? Its logged sets will be cleared.`)) return;
  $('detailSheet').close();
  resetLogForm();
  clearDraft();
}

function finishExercise() {
  // A second tap right after saving lands on the Today screen: ignore it.
  if (Date.now() - lastSaveAt < 1500 && !exName) return;
  const date = $('workoutDate').value, done = doneSets();
  if (!exName) return;
  if (!done.length) { toast('Log at least one set first'); return; }

  const exercise = canonicalName(exName);
  const before = weeklyVolume().counts;
  // The draft id makes saving idempotent: a double tap or a restored draft
  // that was already saved can't create a duplicate entry.
  if (!workouts.some(w => w.id === draftId)) {
    workouts.push({ id: draftId, date, exercise, unit: unit(), sets: done, sore, isDeload, createdAt: new Date().toISOString() });
    exName = '';                       // so the re-render after saving shows Today
    saveWorkouts();
  }
  clearDraft();
  lastSaveAt = Date.now();
  const after = weeklyVolume().counts;
  const justMet = MUSCLES.filter(([m]) => settings.goals[m] && before[m] < settings.goals[m] && after[m] >= settings.goals[m]).map(([, l]) => l);
  resetLogForm();
  if (justMet.length) celebrate(`🎉 ${justMet.join(' & ')} goal hit for the week!`);
  else toast(`${exercise} saved`);
}

/* =====================================================================
   Exercise picker: suggestion, recent, then the library. Filter by body
   region, search by name or muscle; anything else typed becomes new.
   ===================================================================== */
const REGIONS = ['All', 'Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Abs'];
let region = 'All';

function lastBest(name) {
  const last = latestRegular(name);
  if (!last) return '';
  const top = bestSet(last.sets);
  return `${top.weight} × ${top.reps}`;
}
function pickRow(name, sub = muscleSummary(profileFor(name)), cls = '') {
  const best = cls ? '' : lastBest(name);
  return `<button type="button" class="pick${cls}" data-pick="${escapeHtml(name)}">
    <span class="pick-main"><span>${escapeHtml(name)}</span>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>${best ? `<span class="pick-best">${best}</span>` : ''}</button>`;
}
const inRegion = name => region === 'All' || (profileFor(name)?.primary || []).some(m => muscleRegion(m) === region);

// The goal muscle furthest behind this week (that this filter can show), and
// the most recently used exercise that works it as a primary muscle.
function suggestion() {
  const counts = liveWeekly(), pool = suggestionPool().filter(e => inRegion(e.name) && exKey(e.name) !== exKey(exName));
  const behind = MUSCLES.map(([id]) => ({ id, short: settings.goals[id] - counts[id] }))
    .filter(m => settings.goals[m.id] > 0 && m.short > 0).sort((a, b) => b.short - a.short);
  for (const m of behind) {
    const pick = pool.find(e => profileFor(e.name)?.primary.includes(m.id));
    if (pick) return `<h3>Suggested</h3>${pickRow(pick.name, `${muscleLabel(m.id)} ${m.short === 1 ? 'is 1 set' : `is ${round1(m.short)} sets`} short of this week's goal`, ' suggest')}`;
  }
  return '';
}

function renderPicker() {
  $('regionChips').innerHTML = REGIONS.map(r => `<button type="button" class="chip${r === region ? ' on' : ''}" data-region="${r}" aria-pressed="${r === region}">${r}</button>`).join('');
  const typed = $('exerciseSearch').value.trim(), q = exKey(typed), pool = suggestionPool().filter(e => inRegion(e.name));
  let html = '';
  if (!q) {
    const recent = exerciseIndex().filter(e => inRegion(e.name)).slice(0, 6);
    const rest = pool.filter(e => !recent.some(r => r.key === e.key)).sort((a, b) => a.name.localeCompare(b.name));
    html = suggestion() + (recent.length ? `<h3>Recent</h3>${recent.map(e => pickRow(e.name)).join('')}` : '') +
      `<h3>${region === 'All' ? 'All exercises' : region}</h3>${rest.map(e => pickRow(e.name)).join('')}`;
  } else {
    const byName = pool.filter(e => e.key.includes(q));
    const byMuscle = pool.filter(e => !e.key.includes(q) && matchesSearch(e.name, q));
    const matches = [...byName.filter(e => e.key.startsWith(q)), ...byName.filter(e => !e.key.startsWith(q)), ...byMuscle];
    // Offer the typed name as a new exercise: first if nothing matches, else last.
    const add = suggestionPool().some(e => e.key === q) ? '' : pickRow(typed, 'New exercise', ' new');
    html = matches.length ? matches.map(e => pickRow(e.name)).join('') + add : add;
  }
  $('pickerList').innerHTML = html;
}

function openPicker() {
  $('exerciseSearch').value = '';
  region = 'All';
  renderPicker();
  $('pickerDialog').showModal();
  $('pickerList').scrollTop = 0;
}

function choose(name) {
  if (exName && exKey(name) !== exKey(exName) && hasProgress() &&
      !confirm(`Switch to ${canonicalName(name)}? The sets logged for ${exName} will be discarded.`)) return;
  $('pickerDialog').close();
  if (exKey(name) !== exKey(exName)) { clearDraft(); loadExercise(name); }
  setMode('log');
  renderLog();
}

/* ---------- Details sheet ---------- */
function openDetails() {
  const p = profileFor(exName);
  $('detailTitle').textContent = exName;
  $('muscleChips').innerHTML = !hasMuscles(p)
    ? `<button type="button" class="chip" data-edit-muscles>${icon('plus')}Set muscles worked</button>`
    : [...p.primary.map(m => `<button type="button" class="chip on" data-edit-muscles>${muscleLabel(m)} · Primary</button>`),
       ...p.secondary.map(m => `<button type="button" class="chip" data-edit-muscles>${muscleLabel(m)} · ½</button>`)].join('');
  const link = $('exrxLink');
  link.href = exrxUrl(exName);
  renderCountdown();
  $('detailSheet').showModal();
}

// Weekly sets for each of the exercise's muscles that has a goal, counting
// the working sets logged so far today.
function renderCountdown() {
  const el = $('groupCountdown'), p = profileFor(exName);
  const tracked = hasMuscles(p) ? [...p.primary, ...p.secondary].filter(m => settings.goals[m] > 0) : [];
  el.classList.toggle('hidden', !tracked.length);
  if (!tracked.length) { el.innerHTML = ''; return; }
  const counts = liveWeekly();
  el.innerHTML = '<h3>Weekly sets</h3>' + tracked.map(m => {
    const goal = settings.goals[m], done = counts[m], left = goal - done;
    return `<div class="cd-row${left <= 0 ? ' met' : ''}">
      <span>${muscleLabel(m)} <strong>${round1(done)} / ${goal}</strong></span>
      <span class="cd-left">${left > 0 ? `${round1(left)} left` : 'Goal met ✓'}</span>
      ${progressBar(done, goal, muscleLabel(m))}
    </div>`;
  }).join('');
}

/* =====================================================================
   Drafts: saved on every change and restored on load. The draft's id
   becomes the saved entry's id, so a draft that was already saved (e.g.
   the page closed mid-save) is recognised and never saved twice.
   ===================================================================== */
function saveDraft() {
  try {
    if (!exName) return localStorage.removeItem(STORAGE.draft);
    localStorage.setItem(STORAGE.draft, JSON.stringify({
      id: draftId, savedAt: new Date().toISOString(), date: $('workoutDate').value,
      exercise: exName, unit: unit(), isDeload, sore, edited, active, sets,
    }));
  } catch { /* storage full or unavailable: nothing else to do */ }
}
function clearDraft() {
  localStorage.removeItem(STORAGE.draft);
  draftId = newId();
}
function restoreDraft() {
  let d;
  try { d = JSON.parse(localStorage.getItem(STORAGE.draft)); } catch { /* corrupt draft */ }
  if (!d || typeof d !== 'object') return;
  if (d.id && workouts.some(w => w.id === d.id)) return clearDraft(); // already saved
  if (!String(d.exercise || '').trim() || !Array.isArray(d.sets) || !d.sets.length) return clearDraft();
  draftId = d.id || newId();
  exName = String(d.exercise).trim();
  isDeload = !!d.isDeload;
  sore = !!d.sore;
  edited = d.edited ?? true;
  sets = d.sets.map(s => ({ weight: String(s.weight ?? ''), reps: String(s.reps ?? ''), working: !!s.working, done: !!s.done, touched: !!s.touched }));
  active = Math.min(Math.max(0, Number(d.active) || 0), sets.length - 1);
  if (isDateStr(d.date)) $('workoutDate').value = d.date;
  setMode('log');
  refreshLog();
  toast('Unfinished exercise restored');
}

/* =====================================================================
   Hooks for other screens
   ===================================================================== */
// Re-renders the Train tab (called after any data change).
export function refreshLog() {
  renderToday();
  if (exName && mode !== 'today') renderLog();
}
export function onExerciseRenamed(oldKey, newName) {
  if (exKey(exName) === oldKey) exName = newName;
}
export function onExerciseDeleted(key) {
  if (exKey(exName) === key) { resetLogForm(); clearDraft(); }
}
// After the weight unit changes: re-prefill an untouched exercise in the new unit.
export function onUnitChanged() {
  if (exName && !edited) loadExercise(exName);
  refreshLog();
}

/* ---------- Weight ruler: drag sideways, or arrow keys ---------- */
function initRuler() {
  const ruler = $('ruler');
  let drag = null;
  ruler.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, start: num(sets[active].weight) || 0 };
    ruler.setPointerCapture(e.pointerId);
  });
  ruler.addEventListener('pointermove', e => {
    if (!drag) return;
    const step = unitStep(), v = Math.max(0, roundTo(drag.start - Math.round((e.clientX - drag.x) / TICK) * step, step));
    if (String(v) === sets[active].weight) return;
    sets[active].weight = String(v);
    $('weightInput').value = sets[active].weight;
    navigator.vibrate?.(4);
    afterEdit();
  });
  const end = () => { drag = null; };
  ruler.addEventListener('pointerup', end);
  ruler.addEventListener('pointercancel', end);
  ruler.addEventListener('keydown', e => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (dir) { e.preventDefault(); nudge('weight', dir); }
  });
}

export function initLog() {
  const date = $('workoutDate');
  date.value = localDateStr(new Date());
  date.addEventListener('change', () => {
    if (!isDateStr(date.value)) date.value = localDateStr(new Date());
    refreshLog();
    saveDraft();
  });
  $('dateLine').addEventListener('click', e => {
    if (e.target === date) return;
    e.preventDefault();
    try { date.showPicker(); } catch { date.focus(); }
  });
  $('weekStrip').addEventListener('click', e => {
    const b = e.target.closest('[data-date]');
    if (!b || b.disabled) return;
    date.value = b.dataset.date;
    refreshLog();
    saveDraft();
  });
  $('todayList').addEventListener('click', e => {
    if (e.target.closest('#resumeExercise')) { setMode('log'); renderLog(); return; }
    const row = e.target.closest('[data-edit]');
    if (row) openEntryEditor(row.dataset.edit);
  });
  $('addExerciseBtn').addEventListener('click', openPicker);

  // Logging screen
  $('logBack').addEventListener('click', () => { setMode('today'); renderToday(); });
  $('logTitle').addEventListener('click', openDetails);
  $('logMore').addEventListener('click', openDetails);
  $('setList').addEventListener('click', e => {
    const del = e.target.closest('[data-del]'), sel = e.target.closest('[data-sel]');
    if (del) removeSet(Number(del.dataset.del));
    else if (sel) select(Number(sel.dataset.sel));
  });
  document.querySelectorAll('[data-nudge]').forEach(b => b.addEventListener('click', () => nudge(b.dataset.nudge, Number(b.dataset.dir))));
  $('weightInput').addEventListener('input', e => { sets[active].weight = e.target.value; afterEdit(); });
  $('repsInput').addEventListener('input', e => { sets[active].reps = e.target.value; afterEdit(); });
  $('workingToggle').addEventListener('click', () => { sets[active].working = !sets[active].working; afterEdit(); });
  $('soreToggle').addEventListener('click', () => { sore = !sore; edited = true; renderEditor({ keepInputs: true }); saveDraft(); });
  $('deloadPrompt').addEventListener('click', e => {
    const action = e.target.closest('[data-deload]')?.dataset.deload;
    if (action === 'start') applyDeload();
    if (action === 'skip') { deloadDismissed = exKey(exName); $('deloadPrompt').classList.add('hidden'); }
  });
  initRuler();
  $('logSet').addEventListener('click', logSet);
  $('finishExercise').addEventListener('click', finishExercise);

  // Rest timer
  $('restMinus').addEventListener('click', () => adjustRest(-15));
  $('restPlus').addEventListener('click', () => adjustRest(15));
  $('restSkip').addEventListener('click', stopRest);
  $('restBack').addEventListener('click', stopRest);
  $('restFinish').addEventListener('click', () => { clearInterval(rest.timer); finishExercise(); });
  document.addEventListener('visibilitychange', () => { if (mode === 'rest') tickRest(); });

  // Picker
  $('exerciseSearch').addEventListener('input', renderPicker);
  $('exerciseSearch').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = $('pickerList').querySelector('[data-pick]');
    if (first) choose(first.dataset.pick);
  });
  $('regionChips').addEventListener('click', e => {
    const b = e.target.closest('[data-region]');
    if (b) { region = b.dataset.region; renderPicker(); }
  });
  $('pickerList').addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (b) choose(b.dataset.pick);
  });
  $('pickerClose').addEventListener('click', () => $('pickerDialog').close());

  // Details sheet
  $('detailClose').addEventListener('click', () => $('detailSheet').close());
  $('muscleChips').addEventListener('click', e => {
    if (!e.target.closest('[data-edit-muscles]')) return;
    $('detailSheet').close();
    document.dispatchEvent(new CustomEvent('edit-muscles', { detail: exName }));
  });
  $('switchExercise').addEventListener('click', () => { $('detailSheet').close(); openPicker(); });
  $('discardExercise').addEventListener('click', discardExercise);
  // Tapping the dimmed area outside a sheet closes it.
  ['pickerDialog', 'detailSheet'].forEach(id => $(id).addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); }));

  window.addEventListener('pagehide', saveDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });
  setMode('today');
  renderToday();
  restoreDraft();
}
