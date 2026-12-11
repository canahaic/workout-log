'use strict';

/* =====================================================================
   Autocomplete & Bottom-Sheet Exercise Picker
   ===================================================================== */
function attachSuggestions(input, box, onChoose) {
  if (!input || !box) return;
  function update() {
    const q = exKey(input.value);
    const pool = suggestionPool();
    const byName = pool.filter(e => !q || e.key.includes(q));
    const byMuscle = q ? pool.filter(e => !e.key.includes(q) && matchesSearch(e.name, q)) : [];
    const matches = [...byName.filter(e => e.key.startsWith(q)), ...byName.filter(e => !e.key.startsWith(q)), ...byMuscle].slice(0, 20);
    box.innerHTML = matches.map(e => `<option value="${escapeHtml(e.name)}"></option>`).join('');
  }
  input.addEventListener('focus', update);
  input.addEventListener('input', update);
  input.addEventListener('change', () => {
    const val = input.value.trim();
    if (val) onChoose(val);
  });
}

function openExercisePicker() {
  const dlg = $('exercisePickerDialog');
  if (!dlg) return;
  const muscleFilter = $('pickerMuscleFilter');
  if (muscleFilter && muscleFilter.options.length <= 1) {
    muscleFilter.innerHTML = '<option value="">All Muscles</option>' +
      MUSCLES.map(([id, label]) => `<option value="${id}">${escapeHtml(label)}</option>`).join('');
  }
  if ($('pickerSearchInput')) $('pickerSearchInput').value = '';
  if (muscleFilter) muscleFilter.value = '';
  renderPickerList();
  dlg.showModal();
}

function renderPickerList() {
  const listEl = $('pickerList');
  if (!listEl) return;
  const q = exKey($('pickerSearchInput')?.value || '');
  const mFilter = $('pickerMuscleFilter')?.value || '';
  const pool = suggestionPool().filter(e => {
    if (q && !matchesSearch(e.name, q)) return false;
    if (mFilter) {
      const p = profileFor(e.name);
      if (!p || (!p.primary.includes(mFilter) && !p.secondary.includes(mFilter))) return false;
    }
    return true;
  });
  listEl.innerHTML = !pool.length
    ? '<div class="muted-text">No matching exercises.</div>'
    : pool.map(e => {
        const p = profileFor(e.name);
        const sub = hasMuscles(p) ? muscleSummary(p) : 'Custom / Unassigned';
        return `<button type="button" class="picker-item" data-pick="${escapeHtml(e.name)}">
          <div>
            <div style="font-weight:600">${escapeHtml(e.name)}</div>
            <div class="picker-item-sub">${escapeHtml(sub)}</div>
          </div>
          <span class="muted-text">›</span>
        </button>`;
      }).join('');
  listEl.querySelectorAll('[data-pick]').forEach(btn => btn.addEventListener('click', () => {
    const name = btn.dataset.pick;
    if ($('exerciseInput')) $('exerciseInput').value = name;
    $('exercisePickerDialog')?.close();
    loadExercise(name, true);
  }));
}

if ($('pickerSearchInput')) $('pickerSearchInput').addEventListener('input', renderPickerList);
if ($('pickerMuscleFilter')) $('pickerMuscleFilter').addEventListener('change', renderPickerList);
if ($('closePickerBtn')) $('closePickerBtn').addEventListener('click', () => $('exercisePickerDialog')?.close());

/* =====================================================================
   Rest Timer (Sticky Bar Pill)
   ===================================================================== */
let restRemaining = 90;
let restInterval = null;

function formatTimer(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getDefaultRest() {
  const v = Number($('restTimerDurationInput')?.value);
  return Number.isFinite(v) && v >= 5 ? Math.round(v) : 90;
}

function updateTimerDisplay() {
  const disp = $('restTimerDisplay');
  const pill = $('restTimerPill');
  if (disp) disp.textContent = formatTimer(restRemaining);
  if (pill) pill.classList.toggle('running', restInterval !== null);
}

function startRestTimer(seconds = getDefaultRest()) {
  clearInterval(restInterval);
  restRemaining = seconds;
  updateTimerDisplay();
  restInterval = setInterval(() => {
    restRemaining--;
    if (restRemaining <= 0) {
      clearInterval(restInterval);
      restInterval = null;
      restRemaining = getDefaultRest();
      toast('Rest complete');
    }
    updateTimerDisplay();
  }, 1000);
  updateTimerDisplay();
}

function stopRestTimer() {
  clearInterval(restInterval);
  restInterval = null;
  restRemaining = getDefaultRest();
  updateTimerDisplay();
}

if ($('restTimerPill')) {
  $('restTimerPill').addEventListener('click', () => {
    if (restInterval) stopRestTimer();
    else startRestTimer();
  });
}
if ($('restTimerDurationInput')) {
  $('restTimerDurationInput').addEventListener('change', () => {
    if (!restInterval) {
      restRemaining = getDefaultRest();
      updateTimerDisplay();
    }
  });
}

/* =====================================================================
   Log form: ergonomic two-tier set cards
   ===================================================================== */
const setRows = () => [...($('setsContainer')?.children || [])];
const rowParts = row => ({
  weight: row.querySelector('.weight-input'),
  reps: row.querySelector('.reps-input'),
  working: row.querySelector('.work-toggle'),
  feedback: row.querySelector('.set-feedback'),
  plusWeight: row.querySelector('[data-step="weight"][data-dir="1"]'),
  plusReps: row.querySelector('[data-step="reps"][data-dir="1"]'),
});
const isWorking = row => rowParts(row).working.getAttribute('aria-pressed') === 'true';

function activeWeightStep() {
  const custom = Number($('weightStepInput')?.value);
  return Number.isFinite(custom) && custom > 0 ? custom : unitStep();
}

function addSet({ weight = '', reps = '', working = true } = {}) {
  const container = $('setsContainer');
  if (!container) return;
  const row = document.createElement('div');
  row.className = `set-card${working ? '' : ' is-warmup'}`;
  row.innerHTML = `
    <div class="set-card-header">
      <div class="set-tag-group">
        <span class="set-num"></span>
        <button type="button" class="pill-toggle work-toggle ${working ? 'active' : ''}" aria-pressed="${!!working}">${working ? 'Working' : 'Warmup'}</button>
        <span class="set-feedback muted-text"></span>
      </div>
      <button type="button" class="remove-set-btn" aria-label="Remove set">×</button>
    </div>
    <div class="set-steppers-grid">
      <div class="stepper-box">
        <span class="stepper-label">Weight (<span class="weight-unit-lbl">${unit()}</span>)</span>
        <div class="stepper-control">
          <button class="step-btn" type="button" data-step="weight" data-dir="-1" aria-label="Decrease weight">−</button>
          <input class="step-input weight-input" type="number" min="0" step="${activeWeightStep()}" inputmode="decimal" placeholder="0" aria-label="Weight" value="${escapeHtml(weight)}">
          <button class="step-btn" type="button" data-step="weight" data-dir="1" aria-label="Increase weight">+</button>
        </div>
      </div>
      <div class="stepper-box">
        <span class="stepper-label">Reps</span>
        <div class="stepper-control">
          <button class="step-btn" type="button" data-step="reps" data-dir="-1" aria-label="Decrease reps">−</button>
          <input class="step-input reps-input" type="number" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="Reps" value="${escapeHtml(reps)}">
          <button class="step-btn" type="button" data-step="reps" data-dir="1" aria-label="Increase reps">+</button>
        </div>
      </div>
    </div>`;

  const parts = rowParts(row);
  row.querySelector('.remove-set-btn').addEventListener('click', () => { row.remove(); refreshSets(); });
  parts.working.addEventListener('click', () => {
    const next = !isWorking(row);
    parts.working.setAttribute('aria-pressed', String(next));
    parts.working.classList.toggle('active', next);
    parts.working.textContent = next ? 'Working' : 'Warmup';
    row.classList.toggle('is-warmup', !next);
    updateCountdown();
  });
  row.querySelectorAll('[data-step]').forEach(btn => btn.addEventListener('click', () => {
    const dir = Number(btn.dataset.dir);
    if (btn.dataset.step === 'weight') {
      const s = activeWeightStep();
      parts.weight.value = String(Math.max(0, roundTo(Number(parts.weight.value || 0) + dir * s, s)));
    } else {
      parts.reps.value = String(Math.max(0, Number(parts.reps.value || 0) + dir));
    }
    refreshSets();
    startRestTimer();
  }));
  [parts.weight, parts.reps].forEach(input => input.addEventListener('input', refreshSets));

  container.appendChild(row);
  refreshSets();
}

function setRowsFrom(sets) {
  const container = $('setsContainer');
  if (!container) return;
  container.innerHTML = '';
  if (sets && sets.length) sets.forEach(s => addSet(s));
  else for (let i = 0; i < 3; i++) addSet({ working: true });
}

function setsInUnit(session, transform = w => w) {
  return session.sets.map(s => ({
    weight: roundTo(transform(convertWeight(Number(s.weight), session.unit || 'lbs', unit())), activeWeightStep()),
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

function refreshSets() {
  setRows().forEach((row, i) => {
    const num = row.querySelector('.set-num');
    if (num) num.textContent = `Set ${i + 1}`;
  });
  updateSetFeedback();
  updateEstimateAndHints();
  updateCountdown();
}

function updateSetFeedback() {
  const last = latestRegular($('exerciseInput')?.value || '');
  setRows().forEach((row, i) => {
    const { weight, reps, feedback } = rowParts(row);
    if (!feedback) return;
    const prior = last && last.sets[i];
    feedback.style.color = '';
if (!prior) { feedback.textContent = ''; return; }
const pw = roundTo(convertWeight(Number(prior.weight), last.unit || 'lbs', unit()), activeWeightStep() / 10);
const priorText = Prev ${pw}×${prior.reps};
if (!weight.value || !reps.value) { feedback.textContent = priorText; return; }
const w = Number(weight.value), r = Number(reps.value);
const better = w > pw || (w === pw && r > prior.reps);
const same = w === pw && r === prior.reps;
if (better) {
feedback.textContent = '↑ PR';
feedback.style.color = 'var(--accent)';
} else if (same) {
feedback.textContent = 'Matched';
} else {
feedback.textContent = priorText;
}
});
}
function updateEstimateAndHints() {
const u = unit();
const name = ($('exerciseInput')?.value || '').trim();
const current = bestEstimate(currentSets());
const last = !isDeload && latestRegular(name);
const target = last ? convertWeight(bestEstimate(last.sets), last.unit || 'lbs', u) : null;
const ahead = target !== null && current !== null && current > target + 1e-9;
const badge = $('headerBadge');
if (badge) {
badge.textContent = name && current !== null && settings.showEstimate
? Est. 1RM ${formatWeight(current, u)}
: isDeload ? 'DELOAD' : '';
}
const step = activeWeightStep();
setRows().forEach(row => {
const { weight, reps, plusWeight, plusReps } = rowParts(row);
const w = Number(weight.value), r = Number(reps.value);
const canHint = target !== null && !ahead && w > 0 && r > 0;
plusWeight.style.boxShadow = canHint && estimateOneRm(w + step, r) > target ? 'inset 0 0 0 1px var(--accent)' : '';
plusReps.style.boxShadow = canHint && estimateOneRm(w, r + 1) > target ? 'inset 0 0 0 1px var(--accent)' : '';
});
}
/* =====================================================================
Log form: exercise selection, collapsible guidance, deload, save
===================================================================== */
function updateMusclesBtn() {
const name = ($('exerciseInput')?.value || '').trim();
if ($('clearExerciseBtn')) $('clearExerciseBtn').hidden = !name;
const p = name && profileFor(name);
const summaryEl = $('guidanceSummaryText');
if (summaryEl) {
if (!name) summaryEl.textContent = 'Guidance & Target';
else if (hasMuscles(p)) summaryEl.textContent = Target · ${muscleSummary(p)};
else summaryEl.textContent = 'Guidance & Muscle Setup';
}
}
function updateExerciseInfo() {
const name = ($('exerciseInput')?.value || '').trim();
updateMusclesBtn();
updateGuidance(name);
refreshSets();
}
let deloadDismissed = '';
function updateGuidance(name) {
const box = $('guidanceBox');
if (!box) return;
if (!name) {
box.innerHTML = 'Select or type an exercise to view previous sets and targets.';
return;
}
const last = latestRegular(name);
const muscles = primaryOf(name);
const ctx = analysisContext();
const analyses = muscles.map(m => analyzeMuscle(m, ctx)).filter(Boolean);
const lines = [];
if (last) {
lines.push(<strong>Last (${shortDate(last.date)}):</strong> ${last.sets.map(s => ${s.weight}×${s.reps}).join(', ')} ${escapeHtml(last.unit || 'lbs')});
} else {
lines.push('New exercise — log your baseline sets.');
}
const needDeload = analyses.filter(a => a.deloadReason).map(a => ${a.label}: ${a.deloadReason});
if (!muscles.length && needsDeload(name)) needDeload.push('sore two sessions in a row');
if (!isDeload && needDeload.length && deloadDismissed !== exKey(name)) {
lines.push(<div style="margin-top:6px;color:var(--warn)"><strong>Deload suggested</strong> (${escapeHtml(needDeload.join(' · '))})</div> <div style="display:flex;gap:8px;margin-top:6px"> <button type="button" class="mini-btn" id="startDeload" style="color:var(--accent);border-color:var(--accent-line)">Apply Deload (-50%)</button> <button type="button" class="mini-btn" id="skipDeload">Dismiss</button> </div>);
if ($('exerciseMetaDetails')) $('exerciseMetaDetails').open = true;
}
if (!isDeload) {
analyses.filter(a => a.stagnant && !a.deloadReason).forEach(a => {
if (a.fatigue) {
lines.push(<strong>${a.label}</strong> stalled (${plural(a.stalled, 'session')}), hold weights to recover.);
} else if (a.progression) {
lines.push(<strong>${a.label}</strong> target: ${escapeHtml(a.progression.text)});
}
});
}
lines.push(`
${hasMuscles(profileFor(name)) ? 'Edit Muscles' : '+ Assign Muscles'}
${exrxLink(name, 'ExRx Form ↗', 'mini-btn')}
`);
box.innerHTML = lines.join('
');
if ($('startDeload')) $('startDeload').onclick = applyDeload;
if ($('skipDeload')) $('skipDeload').onclick = () => { deloadDismissed = exKey(name); updateGuidance(name); };
if ($('inlineEditMusclesBtn')) $('inlineEditMusclesBtn').onclick = () => openEditor(name);
if ($('soreCheckInline')) {
$('soreCheckInline').checked = window._currentSoreFlag || false;
$('soreCheckInline').onchange = e => { window._currentSoreFlag = e.target.checked; saveDraft(); };
}
}
function loadExercise(name, force = false) {
name = name.trim();
if (!name || (!force && exKey(name) === exKey(currentExercise))) return;
currentExercise = name;
isDeload = false;
deloadDismissed = '';
window._currentSoreFlag = false;
const last = latestRegular(name);
setRowsFrom(last && setsInUnit(last));
updateExerciseInfo();
}
function onExerciseInput() {
const value = ($('exerciseInput')?.value || '').trim();
const match = findExercise(value);
if (match) return loadExercise(match.name);
if (exKey(value) === exKey(currentExercise)) return updateMusclesBtn();
if (findExercise(currentExercise)) setRowsFrom(null);
currentExercise = value;
isDeload = false;
updateExerciseInfo();
}
function applyDeload() {
const last = latestRegular($('exerciseInput')?.value || '');
if (!last) return;
isDeload = true;
setRowsFrom(setsInUnit(last, w => Math.ceil((w / 2) / activeWeightStep()) * activeWeightStep()).map(s => ({ ...s, working: false })));
updateExerciseInfo();
toast('Deload: weights halved');
}
/* ---------- Draft persistence ---------- */
const DRAFT_KEY = 'simpleWorkoutLog_draft_v1';
let draftId = newId();
function formIsEmpty() {
return !($('exerciseInput')?.value || '').trim() && !window._currentSoreFlag &&
setRows().every(r => { const p = rowParts(r); return !p.weight.value && !p.reps.value; });
}
function saveDraft() {
try {
if (formIsEmpty()) { localStorage.removeItem(DRAFT_KEY); return; }
localStorage.setItem(DRAFT_KEY, JSON.stringify({
id: draftId,
savedAt: new Date().toISOString(),
date: $('workoutDate')?.value || localDateStr(new Date()),
exercise: $('exerciseInput')?.value || '',
unit: unit(),
isDeload,
sore: !!window._currentSoreFlag,
sets: setRows().map(r => {
const p = rowParts(r);
return { weight: p.weight.value, reps: p.reps.value, working: isWorking(r) };
}),
}));
} catch {}
}
function clearDraft() {
localStorage.removeItem(DRAFT_KEY);
draftId = newId();
}
function restoreDraft() {
let d = null;
try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch {}
if (!d || typeof d !== 'object') return;
if (d.id && workouts.some(w => w.id === d.id)) { clearDraft(); return; }
draftId = d.id || newId();
if ($('exerciseInput')) $('exerciseInput').value = String(d.exercise || '');
currentExercise = ($('exerciseInput')?.value || '').trim();
isDeload = !!d.isDeload;
window._currentSoreFlag = !!d.sore;
if ($('workoutDate') && /^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) $('workoutDate').value = d.date;
const sets = Array.isArray(d.sets) ? d.sets : [];
if ($('setsContainer')) $('setsContainer').innerHTML = '';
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
if ($('exerciseInput')) $('exerciseInput').value = '';
window._currentSoreFlag = false;
currentExercise = '';
isDeload = false;
deloadDismissed = '';
setRowsFrom(null);
updateExerciseInfo();
}
let lastSaveAt = 0;
function saveExercise() {
if (Date.now() - lastSaveAt < 1500 && formIsEmpty()) return;
const typed = ($('exerciseInput')?.value || '').trim();
const date = $('workoutDate')?.value || '';
const sets = currentSets();
if (!typed) { alert('Enter an exercise name first.'); $('exerciseInput')?.focus(); return; }
if (!date || !sets.length) { alert('Add at least one set with reps before saving.'); return; }
const known = findExercise(typed) || suggestionPool().find(e => e.key === exKey(typed));
const exercise = known ? known.name : typed;
const before = weeklyVolume().counts;
if (!workouts.some(w => w.id === draftId)) {
workouts.push({
id: draftId,
date,
exercise,
unit: unit(),
sets,
sore: !!window._currentSoreFlag,
isDeload,
createdAt: new Date().toISOString(),
});
saveWorkouts();
}
clearDraft();
lastSaveAt = Date.now();
const after = weeklyVolume().counts;
const justMet = MUSCLES.filter(([m]) => settings.goals[m] && before[m] < settings.goals[m] && after[m] >= settings.goals[m]).map(([, l]) => l);
resetLogForm();
if (justMet.length) celebrate(🎉 ${justMet.join(' & ')} goal hit for the week!);
else toast(${exercise} saved);
const scroller = document.querySelector('.main-scroll');
if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
}
