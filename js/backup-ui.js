'use strict';

function exportBackup() {
  const payload = { app: 'Workout Log', version: 4, exportedAt: new Date().toISOString(), workouts, settings };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `workout-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.workouts;
    if (!Array.isArray(incoming)) throw new Error('This file does not look like a Workout Log backup.');

    const seen = new Set(workouts.map(w => w.id));
    let added = 0;
    incoming.forEach(w => {
      if (!w || !w.id || seen.has(w.id) || typeof w.exercise !== 'string' || !Array.isArray(w.sets)) return;
      workouts.push({ ...w, isDeload: !!w.isDeload, sore: !!w.sore });
      seen.add(w.id);
      added++;
    });

    if (data.settings) {
      const inc = normalizeSettings(data.settings);
      Object.entries(inc.exercises).forEach(([k, p]) => { if (!settings.exercises[k]) settings.exercises[k] = p; });
      MUSCLE_IDS.forEach(m => { if (!settings.goals[m] && inc.goals[m]) settings.goals[m] = inc.goals[m]; });
      saveSettings();
      renderGoalInputs();
    }
    saveWorkouts();
    updateExerciseInfo();
    toast(`Imported ${added} new ${added === 1 ? 'entry' : 'entries'}`);
  } catch (err) {
    alert('Could not import backup: ' + err.message);
  }
  e.target.value = '';
}

function deleteAll() {
  if (!confirm('Permanently delete all workout data stored in this browser? Export a backup first if you may need it.')) return;
  workouts = [];
  saveWorkouts();
  toast('All workout data deleted');
}

/* =====================================================================
   Navigation & rendering
   ===================================================================== */
const VIEW_TITLES = { log: 'Log', history: 'History', progress: 'Progress', settings: 'Settings' };
const isVisible = view => {
  const el = $(`view-${view}`);
  return el && !el.hidden;
};

function show(view) {
  document.querySelectorAll('.view').forEach(s => {
    const active = s.id === `view-${view}`;
    s.hidden = !active;
    s.classList.toggle('active', active);
  });
  document.querySelectorAll('.nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  if ($('stickySaveBar')) $('stickySaveBar').hidden = view !== 'log';
  if ($('pageTitle')) $('pageTitle').textContent = VIEW_TITLES[view] || 'Log';
  const scroller = document.querySelector('.main-scroll');
  if (scroller) scroller.scrollTo({ top: 0 });
  if (view === 'progress') { renderCharts(); renderGoals(); renderRecovery(); }
  if (view === 'history') renderHistory();
  if (view === 'settings') renderExerciseList();
}

function renderAll() {
  renderRecent();
  renderHistory();
  renderGoals();
  renderExerciseList();
  renderRecovery();
  updateCountdown();
  if (isVisible('progress')) renderCharts();
}

function applyTheme() {
  if (settings.theme === 'default') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEMES[settings.theme] || THEMES.default);
  if ($('themeSelect')) $('themeSelect').value = settings.theme;
  if (isVisible('progress')) renderCharts();
}

function applyUnit() {
  if ($('unitSelect')) $('unitSelect').value = unit();
  document.querySelectorAll('#setsContainer .weight-input').forEach(input => { input.step = unitStep(); });
  document.querySelectorAll('#setsContainer .weight-unit-lbl').forEach(el => { el.textContent = unit(); });
}

/* =====================================================================
   Wiring
   ===================================================================== */
document.querySelectorAll('.nav-item').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));

if ($('themeBtn')) {
  $('themeBtn').addEventListener('click', () => {
    const order = ['default', 'amoled', 'light'];
    settings.theme = order[(order.indexOf(settings.theme) + 1) % order.length];
    saveSettings();
    applyTheme();
  });
}

if ($('workoutDate')) {
  $('workoutDate').value = localDateStr(new Date());
  $('workoutDate').addEventListener('change', updateCountdown);
}

if ($('exerciseInput')) {
  $('exerciseInput').addEventListener('input', onExerciseInput);
  $('exerciseInput').addEventListener('change', () => loadExercise($('exerciseInput').value));
  attachSuggestions($('exerciseInput'), $('exerciseSuggestions'), name => loadExercise(name, true));
}

if ($('clearExerciseBtn')) {
  $('clearExerciseBtn').addEventListener('click', () => {
    discardExercise();
    $('exerciseInput')?.focus();
  });
}

if ($('browseExercisesBtn')) {
  $('browseExercisesBtn').addEventListener('click', () => {
    if (typeof openExercisePicker === 'function') openExercisePicker();
    else openEditor($('exerciseInput')?.value || '');
  });
}

if ($('soreCheck')) {
  $('soreCheck').addEventListener('change', saveDraft);
}

if ($('addSetBtn')) {
  $('addSetBtn').addEventListener('click', () => {
    const prev = setRows().at(-1);
    const p = prev ? rowParts(prev) : null;
    addSet({
      weight: p ? p.weight.value : '',
      reps: '',
      working: prev ? isWorking(prev) : true,
    });
  });
}

if ($('copyLastSetBtn')) {
  $('copyLastSetBtn').addEventListener('click', () => {
    const prev = setRows().at(-1);
    if (!prev) return addSet({ working: true });
    const p = rowParts(prev);
    addSet({ weight: p.weight.value, reps: p.reps.value, working: isWorking(prev) });
  });
}

const logCard = document.querySelector('.entry-card');
if (logCard) {
  ['input', 'change', 'click'].forEach(type => logCard.addEventListener(type, saveDraft));
}
window.addEventListener('pagehide', saveDraft);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });

if ($('saveEntryBtn')) $('saveEntryBtn').addEventListener('click', saveExercise);
if ($('historySearchInput')) $('historySearchInput').addEventListener('input', renderHistory);
if ($('chartExerciseSelect')) $('chartExerciseSelect').addEventListener('change', renderCharts);
if ($('progressFilter')) $('progressFilter').addEventListener('input', renderCharts);

if ($('goalsTen')) $('goalsTen').addEventListener('click', () => setAllGoals(10));
if ($('goalsOff')) $('goalsOff').addEventListener('click', () => setAllGoals(0));
if ($('exerciseFilter')) $('exerciseFilter').addEventListener('input', renderExerciseList);
if ($('addExercise')) $('addExercise').addEventListener('click', () => openEditor($('exerciseFilter')?.value || '', { isNew: true }));
if ($('dialogName')) $('dialogName').addEventListener('input', updateRenameNote);
if ($('dialogDelete')) $('dialogDelete').addEventListener('click', deleteExerciseFromEditor);
if ($('entrySave')) $('entrySave').addEventListener('click', saveEntryEditor);
if ($('entryCancel')) $('entryCancel').addEventListener('click', () => $('entryDialog')?.close());
if ($('entryDelete')) $('entryDelete').addEventListener('click', deleteEntryFromEditor);
if ($('entryAddSet')) {
  $('entryAddSet').addEventListener('click', () => {
    const last = $('entrySets')?.lastElementChild;
    entrySetRow(last ? {
      weight: last.querySelector('.weight-input').value,
      working: last.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true',
    } : {});
  });
}
if ($('dialogSave')) $('dialogSave').addEventListener('click', saveEditor);
if ($('dialogCancel')) $('dialogCancel').addEventListener('click', () => $('exerciseDialog')?.close());
if ($('dialogReset')) $('dialogReset').addEventListener('click', resetEditor);

[['stallThreshold', 'stallThreshold'], ['soreThreshold', 'soreThreshold']].forEach(([id, keyName]) => {
  if ($(id)) {
    $(id).value = settings[keyName];
    $(id).addEventListener('change', e => {
      settings[keyName] = Number(e.target.value);
      saveSettings();
      renderRecovery();
      updateGuidance($('exerciseInput')?.value.trim() || '');
    });
  }
});

const UI_KEY = 'simpleWorkoutLog_ui_v1';
function applyFolds() {
  let open = {};
  try { open = JSON.parse(localStorage.getItem(UI_KEY) || '{}').folds || {}; } catch {}
  document.querySelectorAll('details.collapsible').forEach((d, idx) => {
    const key = d.id || `fold_${idx}`;
    if (key in open) d.open = !!open[key];
    d.addEventListener('toggle', () => {
      const folds = {};
      document.querySelectorAll('details.collapsible').forEach((x, i) => { folds[x.id || `fold_${i}`] = x.open; });
      localStorage.setItem(UI_KEY, JSON.stringify({ folds }));
    });
  });
}

if ($('themeSelect')) {
  $('themeSelect').addEventListener('change', e => {
    settings.theme = e.target.value;
    saveSettings();
    applyTheme();
  });
}
if ($('unitSelect')) {
  $('unitSelect').addEventListener('change', e => {
    settings.unit = e.target.value;
    saveSettings();
    applyUnit();
    if (currentExercise) loadExercise(currentExercise, true);
    else refreshSets();
  });
}
if ($('showEstimate')) {
  $('showEstimate').checked = settings.showEstimate;
  $('showEstimate').addEventListener('change', e => {
    settings.showEstimate = e.target.checked;
    saveSettings();
    refreshSets();
  });
}
if ($('oneRmFormula')) {
  $('oneRmFormula').value = settings.formula;
  $('oneRmFormula').addEventListener('change', e => {
    settings.formula = e.target.value;
    saveSettings();
    refreshSets();
  });
}

if ($('exportJsonBtn')) $('exportJsonBtn').addEventListener('click', exportBackup);
if ($('importJsonInput')) $('importJsonInput').addEventListener('change', importBackup);
if ($('deleteAll')) $('deleteAll').addEventListener('click', deleteAll);
window.addEventListener('resize', () => { if (isVisible('progress')) renderCharts(); });
saveSettings();
applyTheme();
applyUnit();
setRowsFrom(null);
renderGoalInputs();
applyFolds();
renderAll();
updateExerciseInfo();
restoreDraft();
/* =====================================================================
Service worker (offline + auto-update)
===================================================================== */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
let refreshing = false;
navigator.serviceWorker.addEventListener('controllerchange', () => {
if (refreshing) return;
refreshing = true;
window.location.reload();
});
navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
.then(reg => reg.update())
.catch(console.error);
}
