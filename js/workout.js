'use strict';

/* =====================================================================
   Autocomplete
   ===================================================================== */
function attachSuggestions(input, box, onChoose) {
  function close() {
    box.classList.add('hidden');
    box.innerHTML = '';
    input.setAttribute('aria-expanded', 'false');
  }
  function update() {
    const q = exKey(input.value);
    const pool = suggestionPool();
    const byName = pool.filter(e => !q || e.key.includes(q));
    // Prefix matches first, then other name matches, then exercises that work a
    // muscle you typed ("chest", "delts"...), each keeping the pool's order.
    const byMuscle = q ? pool.filter(e => !e.key.includes(q) && matchesSearch(e.name, q)) : [];
    const matches = [...byName.filter(e => e.key.startsWith(q)), ...byName.filter(e => !e.key.startsWith(q)), ...byMuscle].slice(0, 12);
    if (!matches.length || (matches.length === 1 && matches[0].name === input.value.trim())) return close();
    box.innerHTML = matches.map(e => `<button type="button" class="suggestion" role="option">${escapeHtml(e.name)}</button>`).join('');
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      input.value = b.textContent;
      close();
      onChoose(b.textContent);
    }));
    box.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
  }
  input.addEventListener('focus', update);
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown' && !box.classList.contains('hidden')) {
      e.preventDefault();
      box.querySelector('button')?.focus();
    }
  });
  document.addEventListener('click', e => { if (!box.parentElement.contains(e.target)) close(); });
}

/* =====================================================================
   Log form: set rows
   ===================================================================== */
const setRows = () => [...$('sets').children];
const rowParts = row => ({
  weight: row.querySelector('.weight-input'),
  reps: row.querySelector('.reps-input'),
  working: row.querySelector('.work-toggle'),
  feedback: row.querySelector('.set-feedback'),
  plusWeight: row.querySelector('[data-step="weight"][data-dir="1"]'),
  plusReps: row.querySelector('[data-step="reps"][data-dir="1"]'),
});
const isWorking = row => rowParts(row).working.getAttribute('aria-pressed') === 'true';

function addSet({ weight = '', reps = '', working = false } = {}) {
  const row = document.createElement('div');
  row.className = 'setrow';
  row.innerHTML = `
    <div class="metric-col set-weight-col">
      <div class="metric-value-wrap">
        <input class="weight-input metric-input" type="number" min="0" step="${unitStep()}" inputmode="decimal" placeholder="0" aria-label="Weight" value="${escapeHtml(weight)}">
        <span class="metric-unit">${unit()}</span>
      </div>
      <div class="nudge-capsule">
        <button class="step-btn nudge-btn" type="button" data-step="weight" data-dir="-1" aria-label="Decrease weight">−${unitStep()}</button>
        <button class="step-btn nudge-btn" type="button" data-step="weight" data-dir="1" aria-label="Increase weight">+${unitStep()}</button>
      </div>
    </div>
    <div class="metric-col set-reps-col">
      <div class="metric-value-wrap">
        <input class="reps-input metric-input" type="number" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="Reps" value="${escapeHtml(reps)}">
        <span class="metric-unit">reps</span>
      </div>
      <div class="nudge-capsule">
        <button class="step-btn nudge-btn" type="button" data-step="reps" data-dir="-1" aria-label="Decrease reps">−1</button>
        <button class="step-btn nudge-btn" type="button" data-step="reps" data-dir="1" aria-label="Increase reps">+1</button>
      </div>
    </div>
    <div class="set-meta-col">
      <span class="set-label">SET <span class="setnum"></span></span>
      <button class="work-toggle" type="button" aria-pressed="${working}" aria-label="Toggle working set">W</button>
      <button class="remove-set" type="button" aria-label="Remove set">×</button>
    </div>
    <div class="set-feedback" aria-live="polite"></div>`;

  const parts = rowParts(row);
  row.querySelector('.remove-set').addEventListener('click', () => { row.remove(); refreshSets(); });
  parts.working.addEventListener('click', () => {
    parts.working.setAttribute('aria-pressed', String(!isWorking(row)));
    row.classList.toggle('is-working', !isWorking(row));
    updateCountdown();
  });
  row.classList.toggle('is-working', working);
  row.querySelectorAll('[data-step]').forEach(btn => btn.addEventListener('click', () => {
    const dir = Number(btn.dataset.dir);
    if (btn.dataset.step === 'weight') {
      const step = unitStep();
      parts.weight.value = String(Math.max(0, roundTo(Number(parts.weight.value || 0) + dir * step, step)));
    } else {
      parts.reps.value = String(Math.max(0, Number(parts.reps.value || 0) + dir));
    }
    refreshSets();
  }));
  [parts.weight, parts.reps].forEach(input => input.addEventListener('input', refreshSets));
  $('sets').appendChild(row);
  refreshSets();
}
function setRowsFrom(sets) {
  $('sets').innerHTML = '';
  if (sets && sets.length) sets.forEach(s => addSet(s));
  else for (let i = 0; i < 3; i++) addSet();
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
  return setRows().map(row => {
    const p = rowParts(row);
    return { weight: Number(p.weight.value), reps: Number(p.reps.value), working: isWorking(row) };
  }).filter(s => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps > 0);
}

// Everything derived from the set rows is recomputed here, so adding,
// removing or editing a set can never leave stale numbering or hints behind.
function refreshSets() {
  setRows().forEach((row, i) => { row.querySelector('.setnum').textContent = i + 1; row.classList.toggle('is-working', isWorking(row)); });
  updateSetFeedback();
  updatePrHighlight();
  updateEstimateAndHints();
  updateCountdown();
}

function updatePrHighlight() {
  const name = $('exerciseName').value.trim();
  const history = name ? sessionsFor(name).filter(w => !w.isDeload) : [];
  const best = history.reduce((max, session) => Math.max(max, bestEstimate(session.sets) || 0), 0);
  setRows().forEach(row => {
    const { weight, reps } = rowParts(row);
    const estimate = estimateOneRm(Number(weight.value), Number(reps.value));
    const near = best > 0 && estimate !== null && estimate >= best * 0.97;
    const pr = best > 0 && estimate !== null && estimate > best + 1e-6;
    [weight, reps].forEach(input => {
      input.classList.toggle('near-pr', near && !pr);
      input.classList.toggle('new-pr', pr);
    });
  });
}

function updateSetFeedback() {
  const last = latestRegular($('exerciseName').value);
  setRows().forEach((row, i) => {
    const { weight, reps, feedback } = rowParts(row);
    const prior = last && last.sets[i];
    feedback.classList.remove('improved');
    if (!prior) { feedback.textContent = ''; return; }
    const pw = roundTo(convertWeight(Number(prior.weight), last.unit || 'lbs', unit()), unitStep() / 10);
    const priorText = `${pw} × ${prior.reps}`;
    if (!weight.value || !reps.value) { feedback.textContent = `Last time: ${priorText}`; return; }
    const w = Number(weight.value), r = Number(reps.value);
    const better = w > pw || (w === pw && r > prior.reps);
    const same = w === pw && r === prior.reps;
    feedback.textContent = better ? '↑ Improved' : same ? 'Matched last time' : `Last time: ${priorText}`;
    feedback.classList.toggle('improved', better);
  });
}

// Progressive-overload hints: a + button glows only when one tap on it would
// push today's best estimated 1RM above the previous regular session's.
// Once today's estimate is already ahead, the hints switch off.
function updateEstimateAndHints() {
  const u = unit();
  const current = bestEstimate(currentSets());
  const last = !isDeload && latestRegular($('exerciseName').value);
  const target = last ? convertWeight(bestEstimate(last.sets), last.unit || 'lbs', u) : null;
  const ahead = target !== null && current !== null && current > target + 1e-9;

  $('liveEstimate').classList.toggle('hidden', !settings.showEstimate || !$('exerciseName').value.trim());
  $('liveEstimate').classList.toggle('beating', ahead);
  $('liveEstimateValue').textContent = formatWeight(current, u);
  const status = $('liveEstimateStatus');
  status.classList.toggle('ahead', ahead);
  if (target === null) status.textContent = `${formulaName()} formula`;
  else if (ahead) status.textContent = `↑ ${formatWeight(current - target, u)} above last time`;
  else if (current !== null && Math.abs(current - target) < 1e-9) status.textContent = 'Matching last time · one more push';
  else status.textContent = `Last time ${formatWeight(target, u)}`;

  const step = unitStep();
  setRows().forEach(row => {
    const { weight, reps, plusWeight, plusReps } = rowParts(row);
    const w = Number(weight.value), r = Number(reps.value);
    const canHint = target !== null && !ahead && w > 0 && r > 0;
    plusWeight.classList.toggle('encourage', canHint && estimateOneRm(w + step, r) > target);
    plusReps.classList.toggle('encourage', canHint && estimateOneRm(w, r + 1) > target);
  });
}

/* =====================================================================
   Log form: exercise selection, deload, save
   ===================================================================== */
function updateMusclesBtn() {
  const name = $('exerciseName').value.trim(), p = name && profileFor(name), btn = $('musclesBtn');
  btn.classList.toggle('hidden', !name);
  btn.classList.toggle('unset', !hasMuscles(p));
  btn.textContent = hasMuscles(p) ? muscleSummary(p) : '+ Set muscles';
  const link = $('exrxLink');
  link.classList.toggle('hidden', !name);
  if (name) { link.href = exrxUrl(name); link.title = `Open ${name} on ExRx.net`; }
}

function updateExerciseInfo() {
  const name = $('exerciseName').value.trim();
  const last = name && latestRegular(name);
  $('lastEntry').textContent = !name ? ''
    : !last ? 'New exercise'
    : `Last · ${shortDate(last.date)} · ${last.sets.map(s => `${s.weight}×${s.reps}`).join(', ')} ${last.unit || 'lbs'}`;
  updateMusclesBtn();

  updateGuidance(name);
  refreshSets();
}

// Deload prompt and progression tip for the exercise being logged, based on
// how each of its primary muscles is doing across all of their exercises.
let deloadDismissed = '';
function updateGuidance(name) {
  const prompt = $('deloadPrompt'), tip = $('progressTip');
  const muscles = name ? primaryOf(name) : [];
  const ctx = analysisContext();
  const analyses = muscles.map(m => analyzeMuscle(m, ctx)).filter(Boolean);

  // Muscles with no assignment fall back to this exercise's own soreness.
  const needDeload = analyses.filter(a => a.deloadReason).map(a => `${a.label}: ${a.deloadReason}`);
  if (!muscles.length && name && needsDeload(name)) needDeload.push('sore two sessions in a row');
  if (name && !isDeload && needDeload.length && deloadDismissed !== exKey(name)) {
    prompt.innerHTML = `<strong>${escapeHtml(needDeload.join(' · '))}.</strong> <span class="meta">Consider a deload today.</span>
      <div class="actions" style="margin-top:10px">
        <button type="button" class="primary" id="startDeload">Start deload</button>
        <button type="button" class="secondary" id="skipDeload">Not now</button>
      </div>`;
    prompt.classList.remove('hidden');
    $('startDeload').onclick = applyDeload;
    $('skipDeload').onclick = () => { deloadDismissed = exKey(name); prompt.classList.add('hidden'); };
  } else {
    prompt.classList.add('hidden');
    prompt.textContent = '';
  }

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
  updateExerciseInfo();
}

function onExerciseInput() {
  const value = $('exerciseName').value.trim();
  const match = findExercise(value);
  if (match) return loadExercise(match.name);
  if (exKey(value) === exKey(currentExercise)) return updateMusclesBtn();
  // Leaving a logged exercise: its prefilled sets no longer apply.
  // Typing a brand-new name keeps whatever has been entered so far.
  if (findExercise(currentExercise)) setRowsFrom(null);
  currentExercise = value;
  isDeload = false;
  updateExerciseInfo();
}

function applyDeload() {
  const last = latestRegular($('exerciseName').value);
  if (!last) return;
  isDeload = true;
  // Halve, round up to the unit's step, and don't count deload sets as working sets.
  setRowsFrom(setsInUnit(last, w => Math.ceil((w / 2) / unitStep()) * unitStep()).map(s => ({ ...s, working: false })));
  updateExerciseInfo();
  toast('Deload: weights halved');
}

/* ---------- Draft persistence ----------
   The form is saved to localStorage on every change and restored on load.
   The draft's id becomes the saved entry's id, so a draft that was already
   saved (e.g. the page closed mid-save) is recognised and never saved twice. */
const DRAFT_KEY = 'simpleWorkoutLog_draft_v1';
let draftId = newId();

function formIsEmpty() {
  return !$('exerciseName').value.trim() && !$('soreCheck').checked &&
    setRows().every(r => { const p = rowParts(r); return !p.weight.value && !p.reps.value; });
}
function saveDraft() {
  try {
    if (formIsEmpty()) { localStorage.removeItem(DRAFT_KEY); return; }
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      id: draftId, savedAt: new Date().toISOString(),
      date: $('workoutDate').value, exercise: $('exerciseName').value, unit: unit(),
      isDeload, sore: $('soreCheck').checked,
      sets: setRows().map(r => { const p = rowParts(r); return { weight: p.weight.value, reps: p.reps.value, working: isWorking(r) }; }),
    }));
  } catch { /* storage full or unavailable: nothing else to do */ }
}
function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
  draftId = newId();
}
function restoreDraft() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { /* corrupt draft */ }
  if (!d || typeof d !== 'object') return;
  if (d.id && workouts.some(w => w.id === d.id)) { clearDraft(); return; } // already saved
  draftId = d.id || newId();
  $('exerciseName').value = String(d.exercise || '');
  currentExercise = $('exerciseName').value.trim();
  isDeload = !!d.isDeload;
  $('soreCheck').checked = !!d.sore;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) $('workoutDate').value = d.date;
  const sets = Array.isArray(d.sets) ? d.sets : [];
  $('sets').innerHTML = '';
  if (sets.length) sets.forEach(s => addSet({ weight: s.weight ?? '', reps: s.reps ?? '', working: !!s.working }));
  else setRowsFrom(null);
  updateExerciseInfo();
  if (!formIsEmpty()) toast('Unfinished exercise restored');
}
function discardExercise() {
  if (!formIsEmpty() && !confirm('Discard this exercise? The sets you entered will be cleared.')) return;
  resetLogForm();
  clearDraft();
}

function resetLogForm() {
  $('exerciseName').value = '';
  $('soreCheck').checked = false;
  currentExercise = '';
  isDeload = false;
  deloadDismissed = '';
  setRowsFrom(null);
  updateExerciseInfo();
}

let lastSaveAt = 0;
function saveExercise() {
  // A second tap right after saving lands on the now-empty form: ignore it.
  if (Date.now() - lastSaveAt < 1500 && formIsEmpty()) return;
  const typed = $('exerciseName').value.trim();
  const date = $('workoutDate').value;
  const sets = currentSets();
  if (!typed) { alert('Enter an exercise name first.'); $('exerciseName').focus(); return; }
  if (!date || !sets.length) { alert('Add at least one set with reps before saving.'); return; }

  // Reuse an existing spelling so "bench press" and "Bench Press" stay one exercise.
  const known = findExercise(typed) || suggestionPool().find(e => e.key === exKey(typed));
  const exercise = known ? known.name : typed;

  const before = weeklyVolume().counts;
  // The draft id makes saving idempotent: a double tap or a restored draft
  // that was already saved can't create a duplicate entry.
  if (!workouts.some(w => w.id === draftId)) {
    workouts.push({
      id: draftId, date, exercise, unit: unit(), sets,
      sore: $('soreCheck').checked, isDeload, createdAt: new Date().toISOString(),
    });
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
