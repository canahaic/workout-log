// The "Log exercise" screen: exercise autocomplete, set cards, overload
// hints, weekly countdown, deload/progression guidance, drafts and saving.
import { STORAGE, MUSCLES, muscleLabel } from './config.js';
import {
  $, exKey, escapeHtml, convertWeight, formatWeight, round1, roundTo, plural, newId,
  shortDate, localDateStr, isDateStr,
} from './util.js';
import { workouts, settings, unit, unitStep, saveWorkouts } from './store.js';
import {
  profileFor, hasMuscles, primaryOf, muscleSummary, matchesSearch, exrxUrl,
  findExercise, sessionsFor, latestRegular, suggestionPool, canonicalName,
} from './exercises.js';
import {
  estimateOneRm, bestEstimate, entryBest, addVolume, weeklyVolume, needsDeload,
  analyzeMuscles, formulaName,
} from './analysis.js';
import { toast, celebrate, progressBar } from './ui.js';

let currentExercise = '';  // name the set cards were last loaded for
let isDeload = false;
let deloadDismissed = '';
let draftId = newId();     // becomes the saved entry's id (see drafts below)
let lastSaveAt = 0;

export const currentName = () => $('exerciseName').value.trim();

/* =====================================================================
   Set cards
   ===================================================================== */
const setRows = () => [...$('sets').children];
const isWorking = row => row.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true';
const field = (row, name) => row.querySelector(`.${name}-input`);
const plusButton = (row, kind) => row.querySelector(`[data-step="${kind}"][data-dir="1"]`);

function setCardHtml({ weight = '', reps = '', working = false }) {
  const step = unitStep();
  return `
    <div class="metric-col set-weight-col">
      <div class="metric-value-wrap">
        <input class="weight-input metric-input" type="number" min="0" step="${step}" inputmode="decimal" placeholder="0" aria-label="Weight" value="${escapeHtml(weight)}">
        <span class="metric-unit">${unit()}</span>
      </div>
      <div class="nudge-capsule">
        <button class="nudge-btn" type="button" data-step="weight" data-dir="-1" aria-label="Decrease weight">−${step}</button>
        <button class="nudge-btn" type="button" data-step="weight" data-dir="1" aria-label="Increase weight">+${step}</button>
      </div>
    </div>
    <div class="metric-col set-reps-col">
      <div class="metric-value-wrap">
        <input class="reps-input metric-input" type="number" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="Reps" value="${escapeHtml(reps)}">
        <span class="metric-unit">reps</span>
      </div>
      <div class="nudge-capsule">
        <button class="nudge-btn" type="button" data-step="reps" data-dir="-1" aria-label="Decrease reps">−1</button>
        <button class="nudge-btn" type="button" data-step="reps" data-dir="1" aria-label="Increase reps">+1</button>
      </div>
    </div>
    <div class="set-meta-col">
      <span class="set-label">SET <span class="setnum"></span></span>
      <button class="work-toggle" type="button" aria-pressed="${!!working}" aria-label="Toggle working set">W</button>
      <button class="remove-set" type="button" aria-label="Remove set">×</button>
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
  refreshSets();
}

// Everything derived from the set cards is recomputed here, so adding,
// removing or editing a set can never leave stale numbering or hints behind.
function refreshSets() {
  setRows().forEach((row, i) => {
    row.querySelector('.setnum').textContent = i + 1;
    row.classList.toggle('is-working', isWorking(row));
  });
  updateSetFeedback();
  updatePrHighlight();
  updateEstimateAndHints();
  updateCountdown();
}

// "Last time: 175 × 8" / "Matched last time" / "↑ Improved" under each card.
function updateSetFeedback() {
  const last = latestRegular(currentName());
  setRows().forEach((row, i) => {
    const feedback = row.querySelector('.set-feedback'), prior = last?.sets[i];
    feedback.classList.remove('improved');
    if (!prior) { feedback.textContent = ''; return; }
    const pw = roundTo(convertWeight(Number(prior.weight), last.unit || 'lbs', unit()), unitStep() / 10);
    const priorText = `Last time: ${pw} × ${prior.reps}`;
    const wv = field(row, 'weight').value, rv = field(row, 'reps').value;
    if (!wv || !rv) { feedback.textContent = priorText; return; }
    const w = Number(wv), r = Number(rv);
    const better = w > pw || (w === pw && r > prior.reps);
    feedback.textContent = better ? '↑ Improved' : w === pw && r === prior.reps ? 'Matched last time' : priorText;
    feedback.classList.toggle('improved', better);
  });
}

// Gold numbers within 3% of your best-ever estimated 1RM, green above it.
function updatePrHighlight() {
  const name = currentName();
  const best = name ? Math.max(0, ...sessionsFor(name).filter(w => !w.isDeload).map(w => entryBest(w) || 0)) : 0;
  setRows().forEach(row => {
    const estimate = estimateOneRm(field(row, 'weight').value, field(row, 'reps').value);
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
  const u = unit(), name = currentName();
  const current = bestEstimate(currentSets());
  const last = !isDeload && latestRegular(name);
  const target = last ? entryBest(last, u) : null;
  const ahead = target !== null && current !== null && current > target + 1e-9;

  $('liveEstimate').classList.toggle('hidden', !settings.showEstimate || !name);
  $('liveEstimateValue').textContent = formatWeight(current, u);
  $('liveEstimateStatus').textContent =
    target === null ? `${formulaName()} formula`
    : ahead ? `↑ ${formatWeight(current - target, u)} above last time`
    : current !== null && Math.abs(current - target) < 1e-9 ? 'Matching last time · one more push'
    : `Last time ${formatWeight(target, u)}`;

  const step = unitStep();
  setRows().forEach(row => {
    const w = Number(field(row, 'weight').value), r = Number(field(row, 'reps').value);
    const canHint = target !== null && !ahead && w > 0 && r > 0;
    plusButton(row, 'weight').classList.toggle('encourage', canHint && estimateOneRm(w + step, r) > target);
    plusButton(row, 'reps').classList.toggle('encourage', canHint && estimateOneRm(w, r + 1) > target);
  });
}

// Countdown for each of the exercise's muscles that has a weekly goal. It
// includes the working sets tagged on the cards right now, so it ticks live.
function updateCountdown() {
  const el = $('groupCountdown'), p = profileFor(currentName());
  const tracked = hasMuscles(p) ? [...p.primary, ...p.secondary].filter(m => settings.goals[m] > 0) : [];
  el.classList.toggle('hidden', !tracked.length);
  if (!tracked.length) { el.innerHTML = ''; return; }
  const { counts, from, to } = weeklyVolume();
  const date = $('workoutDate').value;
  if (date >= from && date <= to) addVolume(counts, p, setRows().filter(isWorking).length);
  el.innerHTML = tracked.map(m => {
    const goal = settings.goals[m], done = counts[m], left = goal - done;
    return `<div class="cd-row${left <= 0 ? ' met' : ''}">
      <span>${muscleLabel(m)} <span class="cd-done">${round1(done)} / ${goal}</span></span>
      <span>${left > 0 ? `${round1(left)} left` : 'Met ✓'}</span>
      ${progressBar(done, goal, muscleLabel(m))}
    </div>`;
  }).join('');
}

/* =====================================================================
   Exercise info, guidance and loading
   ===================================================================== */
// Re-renders everything about the current exercise (called after any data change).
export function refreshLog() {
  const name = currentName(), last = name && latestRegular(name), p = name && profileFor(name);
  $('lastEntry').textContent = !name ? '' : !last ? 'New exercise'
    : `Last · ${shortDate(last.date)} · ${last.sets.map(s => `${s.weight}×${s.reps}`).join(', ')} ${last.unit || 'lbs'}`;
  const btn = $('musclesBtn'), link = $('exrxLink');
  btn.classList.toggle('hidden', !name);
  btn.textContent = hasMuscles(p) ? muscleSummary(p) : '+ Set muscles';
  link.classList.toggle('hidden', !name);
  if (name) { link.href = exrxUrl(name); link.title = `Open ${name} on ExRx.net`; }
  updateGuidance(name);
  refreshSets();
}

// Deload prompt and progression tip, based on how each of the exercise's
// primary muscles is doing across all of their exercises.
function updateGuidance(name) {
  const prompt = $('deloadPrompt'), tip = $('progressTip');
  const muscles = name ? primaryOf(name) : [];
  const analyses = analyzeMuscles(muscles);

  // Exercises without muscles fall back to their own soreness history.
  const needDeload = analyses.filter(a => a.deloadReason).map(a => `${a.label}: ${a.deloadReason}`);
  if (!muscles.length && name && needsDeload(name)) needDeload.push('sore two sessions in a row');
  const showPrompt = name && !isDeload && needDeload.length && deloadDismissed !== exKey(name);
  prompt.classList.toggle('hidden', !showPrompt);
  prompt.innerHTML = !showPrompt ? '' : `<strong>${escapeHtml(needDeload.join(' · '))}.</strong> <span class="meta">Consider a deload today.</span>
    <div class="actions">
      <button type="button" class="primary" id="startDeload" data-deload="start">Start deload</button>
      <button type="button" class="secondary" id="skipDeload" data-deload="skip">Not now</button>
    </div>`;

  const tips = isDeload ? [] : analyses.filter(a => a.stagnant && !a.deloadReason).map(a => {
    if (a.fatigue) return `<strong>${a.label}</strong> has stalled for ${plural(a.stalled, 'session')}, but it ${a.fatigue}. Hold your weights today.`;
    if (!a.progression) return '';
    const here = a.progression.key === exKey(name);
    return `<strong>${a.label}</strong>: ${plural(a.stalled, 'session')} without progress. ${here ? 'Try this today: ' : 'Best bet: '}${escapeHtml(a.progression.text)}`;
  }).filter(Boolean);
  tip.innerHTML = tips.join('<br>');
  tip.classList.toggle('hidden', !tips.length);
}

function loadExercise(name, force = false) {
  name = name.trim();
  if (!name || (!force && exKey(name) === exKey(currentExercise))) return;
  currentExercise = name;
  isDeload = false;
  deloadDismissed = '';
  $('soreCheck').checked = false;
  const last = latestRegular(name);
  setRowsFrom(last && setsInUnit(last));
  refreshLog();
}

function onExerciseInput() {
  const value = currentName(), match = findExercise(value);
  if (match) return loadExercise(match.name);
  if (exKey(value) !== exKey(currentExercise)) {
    // Leaving a logged exercise: its prefilled sets no longer apply.
    // Typing a brand-new name keeps whatever has been entered so far.
    if (findExercise(currentExercise)) setRowsFrom(null);
    currentExercise = value;
    isDeload = false;
  }
  refreshLog();
}

function applyDeload() {
  const last = latestRegular(currentName());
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
  if (action === 'skip') { deloadDismissed = exKey(currentName()); $('deloadPrompt').classList.add('hidden'); }
}

/* =====================================================================
   Autocomplete
   ===================================================================== */
function initSuggestions(input, box) {
  const close = () => { box.classList.add('hidden'); box.innerHTML = ''; input.setAttribute('aria-expanded', 'false'); };
  const update = () => {
    const q = exKey(input.value), pool = suggestionPool();
    const byName = pool.filter(e => !q || e.key.includes(q));
    // Prefix matches, then other name matches, then exercises that work a
    // muscle you typed ("chest", "delts"...), each in the pool's order.
    const byMuscle = q ? pool.filter(e => !e.key.includes(q) && matchesSearch(e.name, q)) : [];
    const matches = [...byName.filter(e => e.key.startsWith(q)), ...byName.filter(e => !e.key.startsWith(q)), ...byMuscle].slice(0, 12);
    if (!matches.length || (matches.length === 1 && matches[0].name === input.value.trim())) return close();
    box.innerHTML = matches.map(e => `<button type="button" class="suggestion" role="option">${escapeHtml(e.name)}</button>`).join('');
    box.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('focus', update);
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown' && !box.classList.contains('hidden')) { e.preventDefault(); box.querySelector('button')?.focus(); }
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('.suggestion');
    if (!b) return;
    input.value = b.textContent;
    close();
    loadExercise(b.textContent, true);
  });
  document.addEventListener('click', e => { if (!box.parentElement.contains(e.target)) close(); });
}

/* =====================================================================
   Drafts: the form is saved on every change and restored on load. The
   draft's id becomes the saved entry's id, so a draft that was already saved
   (e.g. the page closed mid-save) is recognised and never saved twice.
   ===================================================================== */
const formIsEmpty = () => !currentName() && !$('soreCheck').checked &&
  setRows().every(r => !field(r, 'weight').value && !field(r, 'reps').value);

function saveDraft() {
  try {
    if (formIsEmpty()) return localStorage.removeItem(STORAGE.draft);
    localStorage.setItem(STORAGE.draft, JSON.stringify({
      id: draftId, savedAt: new Date().toISOString(),
      date: $('workoutDate').value, exercise: $('exerciseName').value, unit: unit(),
      isDeload, sore: $('soreCheck').checked,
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
  draftId = d.id || newId();
  $('exerciseName').value = String(d.exercise || '');
  currentExercise = currentName();
  isDeload = !!d.isDeload;
  $('soreCheck').checked = !!d.sore;
  if (isDateStr(d.date)) $('workoutDate').value = d.date;
  setRowsFrom(Array.isArray(d.sets) ? d.sets.map(s => ({ weight: s.weight ?? '', reps: s.reps ?? '', working: !!s.working })) : null);
  refreshLog();
  if (!formIsEmpty()) toast('Unfinished exercise restored');
}

export function resetLogForm() {
  $('exerciseName').value = '';
  $('soreCheck').checked = false;
  currentExercise = '';
  isDeload = false;
  deloadDismissed = '';
  setRowsFrom(null);
  refreshLog();
}

function discardExercise() {
  if (!formIsEmpty() && !confirm('Discard this exercise? The sets you entered will be cleared.')) return;
  resetLogForm();
  clearDraft();
}

function saveExercise() {
  // A second tap right after saving lands on the now-empty form: ignore it.
  if (Date.now() - lastSaveAt < 1500 && formIsEmpty()) return;
  const typed = currentName(), date = $('workoutDate').value, sets = currentSets();
  if (!typed) { alert('Enter an exercise name first.'); $('exerciseName').focus(); return; }
  if (!date || !sets.length) { alert('Add at least one set with reps before saving.'); return; }

  const exercise = canonicalName(typed);
  const before = weeklyVolume().counts;
  // The draft id makes saving idempotent: a double tap or a restored draft
  // that was already saved can't create a duplicate entry.
  if (!workouts.some(w => w.id === draftId)) {
    workouts.push({ id: draftId, date, exercise, unit: unit(), sets, sore: $('soreCheck').checked, isDeload, createdAt: new Date().toISOString() });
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
  if (exKey(currentExercise) !== oldKey) return;
  $('exerciseName').value = newName;
  currentExercise = newName;
}
// After an exercise is deleted in Settings.
export function onExerciseDeleted(key) {
  if (exKey(currentExercise) === key) resetLogForm();
}
// After the weight unit changes: re-prefill the exercise in the new unit,
// or relabel the empty cards.
export function onUnitChanged() {
  if (currentExercise) return loadExercise(currentExercise, true);
  const step = unitStep();
  setRows().forEach(row => {
    field(row, 'weight').step = step;
    row.querySelector('.set-weight-col .metric-unit').textContent = unit();
    row.querySelectorAll('[data-step="weight"]').forEach(b => { b.textContent = (b.dataset.dir === '1' ? '+' : '−') + step; });
  });
  refreshSets();
}

export function initLog() {
  $('workoutDate').value = localDateStr(new Date());
  $('workoutDate').addEventListener('change', updateCountdown);
  $('exerciseName').addEventListener('input', onExerciseInput);
  $('exerciseName').addEventListener('change', () => loadExercise($('exerciseName').value));
  initSuggestions($('exerciseName'), $('exerciseSuggestions'));
  $('sets').addEventListener('click', onSetsClick);
  $('sets').addEventListener('input', refreshSets);
  $('deloadPrompt').addEventListener('click', onGuidanceClick);
  $('addSet').addEventListener('click', () => {
    const prev = setRows().at(-1);
    addSet({ working: !!prev && isWorking(prev) });
  });
  $('discardExercise').addEventListener('click', discardExercise);
  $('saveExercise').addEventListener('click', saveExercise);
  // Save the draft after anything in the form changes (handlers on the
  // controls themselves run first, then the event reaches the card).
  ['input', 'change', 'click'].forEach(type => $('logCard').addEventListener(type, saveDraft));
  window.addEventListener('pagehide', saveDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });
  setRowsFrom(null);
  refreshLog();
  restoreDraft();
}
