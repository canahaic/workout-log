// The Workout screen: picking an exercise, set cards, overload hints, the
// exercise drawer (muscles, 1RM, weekly countdown), deload/progression
// guidance, drafts and saving.
import { STORAGE, MUSCLES, muscleLabel } from './config.js';
import {
  $, exKey, escapeHtml, convertWeight, formatWeight, round1, roundTo, plural, newId,
  localDateStr, longDate, isDateStr,
} from './util.js';
import { workouts, settings, unit, unitStep, saveWorkouts, uiState, saveUiState } from './store.js';
import {
  profileFor, hasMuscles, primaryOf, muscleSummary, matchesSearch, exrxUrl,
  exerciseIndex, findExercise, sessionsFor, latestRegular, suggestionPool, canonicalName,
} from './exercises.js';
import {
  estimateOneRm, bestEstimate, entryBest, addVolume, weeklyVolume, needsDeload,
  analyzeMuscles, formulaName,
} from './analysis.js';
import { openEntryEditor } from './history.js';
import { nav, setHeader, toast, celebrate, progressBar } from './ui.js';

let exName = '';           // the exercise being logged ('' = none: empty state)
let isDeload = false;
let deloadDismissed = '';
let edited = false;        // sets changed by hand since the exercise was loaded
let draftId = newId();     // becomes the saved entry's id (see drafts below)
let lastSaveAt = 0;

export const currentName = () => exName;

/* =====================================================================
   Set cards
   ===================================================================== */
const setRows = () => [...$('sets').children];
const isWorking = row => row.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true';
const field = (row, name) => row.querySelector(`.${name}-input`);
const plusButton = (row, kind) => row.querySelector(`[data-step="${kind}"][data-dir="1"]`);
const icon = id => `<svg class="icon"><use href="#i-${id}"/></svg>`;

function setCardHtml({ weight = '', reps = '', working = false }) {
  const step = unitStep();
  return `
    <div class="metric">
      <label class="metric-value">
        <input class="weight-input metric-input" type="number" min="0" step="${step}" inputmode="decimal" placeholder="0" aria-label="Weight" value="${escapeHtml(weight)}">
        <span class="metric-unit">${unit()}</span>
      </label>
      <div class="nudges">
        <button class="nudge" type="button" data-step="weight" data-dir="-1" aria-label="Decrease weight">−${step}</button>
        <button class="nudge" type="button" data-step="weight" data-dir="1" aria-label="Increase weight">+${step}</button>
      </div>
    </div>
    <div class="metric">
      <label class="metric-value">
        <input class="reps-input metric-input" type="number" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="Reps" value="${escapeHtml(reps)}">
        <span class="metric-unit">reps</span>
      </label>
      <div class="nudges">
        <button class="nudge" type="button" data-step="reps" data-dir="-1" aria-label="Decrease reps">−1</button>
        <button class="nudge" type="button" data-step="reps" data-dir="1" aria-label="Increase reps">+1</button>
      </div>
    </div>
    <div class="set-meta">
      <span class="set-label">SET <span class="setnum"></span></span>
      <button class="work-toggle" type="button" aria-pressed="${!!working}" aria-label="Working set">W</button>
      <button class="remove-set" type="button" aria-label="Remove set">${icon('x')}</button>
    </div>
    <div class="set-feedback" aria-live="polite"></div>`;
}

function addSet(set = {}, refresh = true) {
  const row = document.createElement('div');
  row.className = 'setrow';
  row.innerHTML = setCardHtml(set);
  $('sets').appendChild(row);
  if (refresh) refreshSets();
}
// Replaces the cards; no sets → three empty ones.
function setRowsFrom(sets) {
  $('sets').innerHTML = '';
  (sets?.length ? sets : [{}, {}, {}]).forEach(s => addSet(s, false));
  refreshSets();
}
// A previous session's sets, converted to the current unit and rounded to its step.
function setsInUnit(session, transform = w => w) {
  return session.sets.map(s => ({
    weight: roundTo(transform(convertWeight(Number(s.weight), session.unit || 'lbs', unit())), unitStep()),
    reps: s.reps,
    working: !!s.working,
  }));
}
function currentSets() {
  return setRows()
    .map(row => ({ weight: Number(field(row, 'weight').value), reps: Number(field(row, 'reps').value), working: isWorking(row) }))
    .filter(s => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps > 0);
}

// One delegated handler for every card: −/+ buttons, W toggle, remove.
function onSetsClick(e) {
  const btn = e.target.closest('button');
  const row = btn?.closest('.setrow');
  if (!row) return;
  if (btn.dataset.step === 'weight') {
    const step = unitStep(), input = field(row, 'weight');
    input.value = String(Math.max(0, roundTo(Number(input.value || 0) + Number(btn.dataset.dir) * step, step)));
  } else if (btn.dataset.step === 'reps') {
    const input = field(row, 'reps');
    input.value = String(Math.max(0, Number(input.value || 0) + Number(btn.dataset.dir)));
  } else if (btn.classList.contains('work-toggle')) {
    btn.setAttribute('aria-pressed', String(!isWorking(row)));
  } else if (btn.classList.contains('remove-set')) {
    row.remove();
  } else return;
  row.dataset.touched = '1';
  edited = true;
  refreshSets();
}

// Everything derived from the set cards is recomputed here, so adding,
// removing or editing a set can never leave stale numbering or hints behind.
function refreshSets() {
  setRows().forEach((row, i) => {
    row.querySelector('.setnum').textContent = i + 1;
    row.classList.toggle('is-working', isWorking(row));
    // Inputs size to their number so the unit sits right after it.
    row.querySelectorAll('.metric-input').forEach(inp => inp.style.setProperty('--chars', Math.max(1, inp.value.length)));
  });
  updateSetFeedback();
  updatePrHighlight();
  updateEstimateAndHints();
  updateCountdown();
}

// Under each card: last session's set when you're below it, "↑ Improved" above it.
function updateSetFeedback() {
  const last = latestRegular(exName);
  setRows().forEach((row, i) => {
    const feedback = row.querySelector('.set-feedback'), prior = last?.sets[i];
    let text = '', better = false;
    if (prior) {
      const pw = roundTo(convertWeight(Number(prior.weight), last.unit || 'lbs', unit()), unitStep() / 10);
      const wv = field(row, 'weight').value, rv = field(row, 'reps').value;
      const w = Number(wv), r = Number(rv);
      better = !!wv && !!rv && (w > pw || (w === pw && r > prior.reps));
      const same = !!wv && !!rv && w === pw && r === prior.reps;
      text = better ? '↑ Improved on last time' : same ? '' : `Last time ${pw} × ${prior.reps}`;
    }
    feedback.textContent = text;
    feedback.classList.toggle('improved', better);
  });
}

// On sets you've changed: gold numbers within 3% of your best-ever estimated
// 1RM, green above it. (Untouched prefilled sets stay plain.)
function updatePrHighlight() {
  const best = exName ? Math.max(0, ...sessionsFor(exName).filter(w => !w.isDeload).map(w => entryBest(w) || 0)) : 0;
  setRows().forEach(row => {
    const estimate = row.dataset.touched ? estimateOneRm(field(row, 'weight').value, field(row, 'reps').value) : null;
    const pr = best > 0 && estimate !== null && estimate > best + 1e-6;
    const near = best > 0 && estimate !== null && estimate >= best * 0.97 && !pr;
    ['weight', 'reps'].forEach(k => {
      field(row, k).classList.toggle('near-pr', near);
      field(row, k).classList.toggle('new-pr', pr);
    });
  });
}

// Live 1RM estimate, and progressive-overload hints: a + button glows only
// when one tap on it would push today's best estimate above last session's.
function updateEstimateAndHints() {
  const u = unit();
  const current = bestEstimate(currentSets());
  const last = !isDeload && latestRegular(exName);
  const target = last ? entryBest(last, u) : null;
  const ahead = target !== null && current !== null && current > target + 1e-9;

  $('liveEstimate').classList.toggle('hidden', !settings.showEstimate);
  $('liveEstimateValue').textContent = formatWeight(current, u);
  $('liveEstimateStatus').textContent =
    target === null ? `${formulaName()} formula`
    : ahead ? `↑ ${formatWeight(current - target, u)} over last time`
    : current !== null && Math.abs(current - target) < 1e-9 ? 'Matching last time'
    : `Last time ${formatWeight(target, u)}`;
  $('liveEstimateStatus').classList.toggle('good', ahead);

  const step = unitStep();
  setRows().forEach(row => {
    const w = Number(field(row, 'weight').value), r = Number(field(row, 'reps').value);
    const canHint = target !== null && !ahead && w > 0 && r > 0;
    plusButton(row, 'weight').classList.toggle('encourage', canHint && estimateOneRm(w + step, r) > target);
    plusButton(row, 'reps').classList.toggle('encourage', canHint && estimateOneRm(w, r + 1) > target);
  });
}

// Weekly sets for each of the exercise's muscles that has a goal. It includes
// the working sets tagged on the cards right now, so it ticks live.
function updateCountdown() {
  const el = $('groupCountdown'), p = profileFor(exName);
  const tracked = hasMuscles(p) ? [...p.primary, ...p.secondary].filter(m => settings.goals[m] > 0) : [];
  el.classList.toggle('hidden', !tracked.length);
  if (!tracked.length) { el.innerHTML = ''; return; }
  const { counts, from, to } = weeklyVolume();
  const date = $('workoutDate').value;
  if (date >= from && date <= to) addVolume(counts, p, setRows().filter(isWorking).length);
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
   Header, drawer, empty state and guidance
   ===================================================================== */
const drawerOpen = () => !!uiState.drawer;

// "Last: 225 lbs × 8": the best set (by estimated 1RM) of the last regular session.
function lastSummary(name) {
  const last = latestRegular(name);
  if (!last) return '';
  const best = setsInUnit(last).reduce((a, s) => (estimateOneRm(s.weight, s.reps) > estimateOneRm(a.weight, a.reps) ? s : a));
  return `Last: ${best.weight} ${unit()} × ${best.reps}`;
}

function renderHeader() {
  const date = $('workoutDate').value, today = date === localDateStr(new Date());
  $('dateText').textContent = isDateStr(date) ? longDate(date) : 'Pick a date';
  $('dateLine').classList.toggle('not-today', !today);
  document.body.classList.toggle('logging', !!exName);
  $('drawer').classList.toggle('hidden', !(nav.view === 'log' && exName && drawerOpen()));
  if (nav.view !== 'log') return;
  if (!exName) {
    const n = workouts.filter(w => w.date === date).length;
    return setHeader({ title: 'Workout', pill: `${n} ${n === 1 ? 'exercise' : 'exercises'} logged` });
  }
  setHeader({
    title: exName, expandable: true, expanded: drawerOpen(),
    pill: isDeload ? 'Deload · ½ weight' : lastSummary(exName) || 'New exercise',
    pillTone: isDeload ? 'warn' : '',
  });
}

// Muscle chips in the drawer; tapping one edits the exercise's muscles.
function renderDrawer() {
  const p = profileFor(exName);
  $('muscleChips').innerHTML = !hasMuscles(p)
    ? `<button type="button" class="chip" data-edit-muscles>${icon('plus')}Set muscles worked</button>`
    : [...p.primary.map(m => `<button type="button" class="chip primary" data-edit-muscles>${muscleLabel(m)} · Primary</button>`),
       ...p.secondary.map(m => `<button type="button" class="chip" data-edit-muscles>${muscleLabel(m)} · ½</button>`)].join('');
  const link = $('exrxLink');
  link.href = exrxUrl(exName);
  link.title = `Open ${exName} on ExRx.net`;
}

// The selected day's exercises, under the + on the empty screen.
function renderToday() {
  const date = $('workoutDate').value, list = workouts.filter(w => w.date === date);
  const today = date === localDateStr(new Date());
  $('todayList').classList.toggle('hidden', !!exName || !list.length);
  $('todayList').innerHTML = !list.length ? '' : `<h3>${today ? 'Logged today' : 'Logged this day'}</h3>` + list.map(w => {
    const name = findExercise(w.exercise)?.name || w.exercise;
    const top = w.sets.reduce((a, s) => (estimateOneRm(s.weight, s.reps) > estimateOneRm(a.weight, a.reps) ? s : a), w.sets[0]);
    return `<button type="button" class="today-row" data-edit="${escapeHtml(w.id)}" aria-label="Edit ${escapeHtml(name)} entry">
      <span>${escapeHtml(name)}${w.isDeload ? '<span class="badge">Deload</span>' : ''}</span>
      <span class="meta">${plural(w.sets.length, 'set')} · ${top.weight} × ${top.reps} ${escapeHtml(w.unit || 'lbs')}</span>
    </button>`;
  }).join('');
}

// Re-renders everything about the current exercise (called after any data change).
export function refreshLog() {
  $('emptyState').classList.toggle('hidden', !!exName);
  $('logCard').classList.toggle('hidden', !exName);
  renderHeader();
  renderToday();
  if (!exName) return;
  renderDrawer();
  updateGuidance();
  refreshSets();
}

// Deload prompt and progression tip, based on how each of the exercise's
// primary muscles is doing across all of their exercises.
function updateGuidance() {
  const prompt = $('deloadPrompt'), tip = $('progressTip');
  const muscles = primaryOf(exName);
  const analyses = analyzeMuscles(muscles);

  // Exercises without muscles fall back to their own soreness history.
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

function loadExercise(name) {
  name = canonicalName(name);
  if (!name) return;
  exName = name;
  isDeload = false;
  deloadDismissed = '';
  edited = false;
  $('soreCheck').checked = false;
  const last = latestRegular(name);
  setRowsFrom(last && setsInUnit(last));
  refreshLog();
  saveDraft();
}

function applyDeload() {
  const last = latestRegular(exName);
  if (!last) return;
  isDeload = true;
  // Halve, round up to the unit's step, and don't count deload sets as working sets.
  const step = unitStep();
  setRowsFrom(setsInUnit(last, w => Math.ceil(w / 2 / step) * step).map(s => ({ ...s, working: false })));
  refreshLog();
  toast('Deload: weights halved');
}

function onGuidanceClick(e) {
  const action = e.target.closest('[data-deload]')?.dataset.deload;
  if (action === 'start') applyDeload();
  if (action === 'skip') { deloadDismissed = exKey(exName); $('deloadPrompt').classList.add('hidden'); }
}

function toggleDrawer() {
  if (!exName) return;
  saveUiState({ drawer: !drawerOpen() });
  renderHeader();
}

/* =====================================================================
   Exercise picker: recent exercises first, then the whole library.
   Searches names and muscles; anything else typed becomes a new exercise.
   ===================================================================== */
function pickRow(name, sub = muscleSummary(profileFor(name))) {
  return `<button type="button" class="pick" role="option" data-pick="${escapeHtml(name)}">
    <span>${escapeHtml(name)}</span>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</button>`;
}

function renderPicker() {
  const typed = $('exerciseSearch').value.trim(), q = exKey(typed), pool = suggestionPool();
  let html = '';
  if (!q) {
    const recent = exerciseIndex().slice(0, 6);
    const rest = pool.filter(e => !recent.some(r => r.key === e.key)).sort((a, b) => a.name.localeCompare(b.name));
    if (recent.length) html += `<h3>Recent</h3>${recent.map(e => pickRow(e.name)).join('')}`;
    html += `<h3>All exercises</h3>${rest.map(e => pickRow(e.name)).join('')}`;
  } else {
    const byName = pool.filter(e => e.key.includes(q));
    // Prefix matches, then other name matches, then exercises that work a
    // muscle you typed ("chest", "delts"...), each in the pool's order.
    const byMuscle = pool.filter(e => !e.key.includes(q) && matchesSearch(e.name, q));
    const matches = [...byName.filter(e => e.key.startsWith(q)), ...byName.filter(e => !e.key.startsWith(q)), ...byMuscle];
    // Offer the typed name as a new exercise: first if nothing matches, else last.
    const add = pool.some(e => e.key === q) ? '' : pickRow(typed, 'New exercise').replace('class="pick"', 'class="pick new"');
    html = matches.length ? matches.map(e => pickRow(e.name)).join('') + add : add;
  }
  $('pickerList').innerHTML = html;
}

function openPicker() {
  $('exerciseSearch').value = '';
  renderPicker();
  $('pickerList').scrollTop = 0;
  $('pickerDialog').showModal();
  $('exerciseSearch').focus();
}

function choose(name) {
  if (exName && edited && exKey(name) !== exKey(exName) &&
      !confirm(`Switch to ${name}? The sets entered for ${exName} will be cleared.`)) return;
  $('pickerDialog').close();
  if (exKey(name) !== exKey(exName)) loadExercise(name);
}

/* =====================================================================
   Drafts: the form is saved on every change and restored on load. The
   draft's id becomes the saved entry's id, so a draft that was already saved
   (e.g. the page closed mid-save) is recognised and never saved twice.
   ===================================================================== */
const formIsEmpty = () => !exName && !$('soreCheck').checked;
const hasValues = () => setRows().some(r => field(r, 'weight').value || field(r, 'reps').value);

function saveDraft() {
  try {
    if (formIsEmpty()) return localStorage.removeItem(STORAGE.draft);
    localStorage.setItem(STORAGE.draft, JSON.stringify({
      id: draftId, savedAt: new Date().toISOString(),
      date: $('workoutDate').value, exercise: exName, unit: unit(),
      isDeload, sore: $('soreCheck').checked, edited,
      sets: setRows().map(r => ({ weight: field(r, 'weight').value, reps: field(r, 'reps').value, working: isWorking(r) })),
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
  if (!String(d.exercise || '').trim()) return clearDraft();
  draftId = d.id || newId();
  exName = String(d.exercise).trim();
  isDeload = !!d.isDeload;
  edited = d.edited ?? true;
  $('soreCheck').checked = !!d.sore;
  if (isDateStr(d.date)) $('workoutDate').value = d.date;
  setRowsFrom(Array.isArray(d.sets) ? d.sets.map(s => ({ weight: s.weight ?? '', reps: s.reps ?? '', working: !!s.working })) : null);
  refreshLog();
  toast('Unfinished exercise restored');
}

export function resetLogForm() {
  exName = '';
  $('soreCheck').checked = false;
  isDeload = false;
  deloadDismissed = '';
  edited = false;
  setRowsFrom(null);
  refreshLog();
}

function discardExercise() {
  if (edited && hasValues() && !confirm(`Discard ${exName}? The sets you entered will be cleared.`)) return;
  resetLogForm();
  clearDraft();
}

function saveExercise() {
  // A second tap right after saving lands on the now-empty screen: ignore it.
  if (Date.now() - lastSaveAt < 1500 && formIsEmpty()) return;
  const date = $('workoutDate').value, sets = currentSets();
  if (!exName) return openPicker();
  if (!date || !sets.length) { alert('Add at least one set with reps before saving.'); return; }

  const exercise = canonicalName(exName);
  const before = weeklyVolume().counts;
  // The draft id makes saving idempotent: a double tap or a restored draft
  // that was already saved can't create a duplicate entry.
  if (!workouts.some(w => w.id === draftId)) {
    workouts.push({ id: draftId, date, exercise, unit: unit(), sets, sore: $('soreCheck').checked, isDeload, createdAt: new Date().toISOString() });
    exName = '';           // so the re-render after saving shows the empty screen
    saveWorkouts();
  }
  clearDraft();
  lastSaveAt = Date.now();
  const after = weeklyVolume().counts;
  const justMet = MUSCLES.filter(([m]) => settings.goals[m] && before[m] < settings.goals[m] && after[m] >= settings.goals[m]).map(([, l]) => l);

  resetLogForm();
  if (justMet.length) celebrate(`🎉 ${justMet.join(' & ')} goal hit for the week!`);
  else toast(`${exercise} saved`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* =====================================================================
   Hooks for other screens
   ===================================================================== */
// After an exercise is renamed or merged in Settings.
export function onExerciseRenamed(oldKey, newName) {
  if (exKey(exName) === oldKey) exName = newName;
}
// After an exercise is deleted in Settings.
export function onExerciseDeleted(key) {
  if (exKey(exName) === key) { resetLogForm(); clearDraft(); }
}
// After the weight unit changes: re-prefill the exercise in the new unit,
// or relabel the empty cards.
export function onUnitChanged() {
  if (exName && !edited) return loadExercise(exName);
  const step = unitStep();
  setRows().forEach(row => {
    field(row, 'weight').step = step;
    row.querySelector('.metric-unit').textContent = unit();
    row.querySelectorAll('[data-step="weight"]').forEach(b => { b.textContent = (b.dataset.dir === '1' ? '+' : '−') + step; });
  });
  refreshLog();
}

export function initLog() {
  const date = $('workoutDate');
  date.value = localDateStr(new Date());
  date.addEventListener('change', () => {
    if (!isDateStr(date.value)) date.value = localDateStr(new Date());
    refreshLog();
  });
  // Tapping the date text opens the picker (the input itself is invisible).
  $('dateLine').addEventListener('click', e => {
    if (e.target === date) return;
    e.preventDefault();
    try { date.showPicker(); } catch { date.focus(); }
  });
  $('titleBtn').addEventListener('click', toggleDrawer);
  $('muscleChips').addEventListener('click', e => {
    if (e.target.closest('[data-edit-muscles]')) document.dispatchEvent(new CustomEvent('edit-muscles', { detail: exName }));
  });
  $('switchExercise').addEventListener('click', openPicker);
  $('addExerciseBtn').addEventListener('click', openPicker);
  $('todayList').addEventListener('click', e => {
    const row = e.target.closest('[data-edit]');
    if (row) openEntryEditor(row.dataset.edit);
  });

  $('exerciseSearch').addEventListener('input', renderPicker);
  $('exerciseSearch').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = $('pickerList').querySelector('[data-pick]');
    if (first) choose(first.dataset.pick);
  });
  $('pickerList').addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (b) choose(b.dataset.pick);
  });
  $('pickerClose').addEventListener('click', () => $('pickerDialog').close());
  // Tapping the dimmed area outside the sheet closes it.
  $('pickerDialog').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  $('sets').addEventListener('click', onSetsClick);
  $('sets').addEventListener('input', e => {
    e.target.closest('.setrow').dataset.touched = '1';
    edited = true;
    refreshSets();
  });
  $('deloadPrompt').addEventListener('click', onGuidanceClick);
  $('addSet').addEventListener('click', () => {
    const prev = setRows().at(-1);
    addSet({ working: !!prev && isWorking(prev) });
    edited = true;
    setRows().at(-1).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('discardExercise').addEventListener('click', discardExercise);
  $('saveExercise').addEventListener('click', saveExercise);
  // Save the draft after anything on the screen changes (handlers on the
  // controls themselves run first, then the event reaches the section).
  const view = document.querySelector('[data-view="log"]');
  ['input', 'change', 'click'].forEach(type => view.addEventListener(type, saveDraft));
  $('addSet').addEventListener('click', saveDraft);
  window.addEventListener('pagehide', saveDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });
  setRowsFrom(null);
  refreshLog();
  restoreDraft();
}
