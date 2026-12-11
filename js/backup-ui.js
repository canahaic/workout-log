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

    // Keep this device's choices; only fill in what it doesn't have yet.
    if (data.settings) {
      const inc = normalizeSettings(data.settings);
      Object.entries(inc.exercises).forEach(([k, p]) => { if (!settings.exercises[k]) settings.exercises[k] = p; });
      MUSCLE_IDS.forEach(m => { if (!settings.goals[m] && inc.goals[m]) settings.goals[m] = inc.goals[m]; });
      saveSettings();
      renderGoalInputs();
    }
    saveWorkouts();
    updateExerciseInfo();
    alert(`Backup imported. ${added} new ${added === 1 ? 'entry' : 'entries'} added.`);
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
const isVisible = view => !document.querySelector(`[data-view="${view}"]`).classList.contains('hidden');

function setMenu(open) {
  $('menu').classList.toggle('hidden', !open);
  $('menuBtn').setAttribute('aria-expanded', String(open));
}
function show(view) {
  document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('hidden', s.dataset.view !== view));
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === view));
  setMenu(false);
  window.scrollTo({ top: 0 });
  if (view === 'progress') renderCharts();
  if (view === 'settings') { renderGoals(); renderExerciseList(); renderRecovery(); }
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
  document.querySelector('meta[name="theme-color"]').setAttribute('content', THEMES[settings.theme]);
  $('themeSetting').value = settings.theme;
  if (isVisible('progress')) renderCharts();
}

function applyUnit() {
  $('unitSetting').value = unit();
  $('weightHeader').textContent = unit().toUpperCase();
  document.querySelectorAll('#sets .weight-input').forEach(input => { input.step = unitStep(); });
}

/* =====================================================================
   Wiring
   ===================================================================== */
$('menuBtn').addEventListener('click', () => setMenu($('menu').classList.contains('hidden')));
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
document.addEventListener('click', e => { if (!e.target.closest('.menu-wrap')) setMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

$('workoutDate').value = localDateStr(new Date());
$('workoutDate').addEventListener('change', updateCountdown);
$('musclesBtn').addEventListener('click', () => openEditor($('exerciseName').value));
$('exerciseName').addEventListener('input', onExerciseInput);
$('exerciseName').addEventListener('change', () => loadExercise($('exerciseName').value));
attachSuggestions($('exerciseName'), $('exerciseSuggestions'), name => loadExercise(name, true));

$('addSet').addEventListener('click', () => {
  const prev = setRows().at(-1);
  addSet({ working: !!prev && isWorking(prev) });
});
$('discardExercise').addEventListener('click', discardExercise);
// Save the draft after anything in the log form changes (handlers on the
// inputs and buttons themselves run first, then the event reaches the card).
['input', 'change', 'click'].forEach(type => $('logCard').addEventListener(type, saveDraft));
window.addEventListener('pagehide', saveDraft);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });
$('saveExercise').addEventListener('click', saveExercise);

$('historyFilter').addEventListener('input', renderHistory);
$('progressFilter').addEventListener('input', renderCharts);
if ($('progressMuscleFilter')) {
  $('progressMuscleFilter').innerHTML = '<option value="">All muscle groups</option>' + MUSCLES.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  $('progressMuscleFilter').addEventListener('change', renderCharts);
}

$('goalsTen').addEventListener('click', () => setAllGoals(10));
$('goalsOff').addEventListener('click', () => setAllGoals(0));
$('exerciseFilter').addEventListener('input', renderExerciseList);
$('addExercise').addEventListener('click', () => openEditor($('exerciseFilter').value, { isNew: true }));
$('dialogName').addEventListener('input', updateRenameNote);
$('dialogDelete').addEventListener('click', deleteExerciseFromEditor);
$('entrySave').addEventListener('click', saveEntryEditor);
$('entryCancel').addEventListener('click', () => $('entryDialog').close());
$('entryDelete').addEventListener('click', deleteEntryFromEditor);
$('entryAddSet').addEventListener('click', () => {
  const last = $('entrySets').lastElementChild;
  entrySetRow(last ? { weight: last.querySelector('.weight-input').value, working: last.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true' } : {});
});
$('dialogSave').addEventListener('click', saveEditor);
$('dialogCancel').addEventListener('click', () => $('exerciseDialog').close());
$('dialogReset').addEventListener('click', resetEditor);

[['stallThreshold', 'stallThreshold'], ['soreThreshold', 'soreThreshold']].forEach(([id, keyName]) =>
  $(id).addEventListener('change', e => {
    settings[keyName] = Number(e.target.value);
    saveSettings();
    renderRecovery();
    updateGuidance($('exerciseName').value.trim());
  }));

// Collapsible settings sections remember whether they're open.
const UI_KEY = 'simpleWorkoutLog_ui_v1';
function applyFolds() {
  let open = {};
  try { open = JSON.parse(localStorage.getItem(UI_KEY) || '{}').folds || {}; } catch { /* default state */ }
  document.querySelectorAll('details.fold').forEach(d => {
    if (d.dataset.fold in open) d.open = !!open[d.dataset.fold];
    d.addEventListener('toggle', () => {
      const folds = {};
      document.querySelectorAll('details.fold').forEach(x => { folds[x.dataset.fold] = x.open; });
      localStorage.setItem(UI_KEY, JSON.stringify({ folds }));
    });
  });
}

$('themeSetting').addEventListener('change', e => {
  settings.theme = e.target.value;
  saveSettings();
  applyTheme();
});
$('unitSetting').addEventListener('change', e => {
  settings.unit = e.target.value;
  saveSettings();
  applyUnit();
  if (currentExercise) loadExercise(currentExercise, true); // re-prefill in the new unit
  else refreshSets();
});
$('showEstimate').checked = settings.showEstimate;
$('showEstimate').addEventListener('change', e => {
  settings.showEstimate = e.target.checked;
  saveSettings();
  refreshSets();
});
$('oneRmFormula').value = settings.formula;
$('oneRmFormula').addEventListener('change', e => {
  settings.formula = e.target.value;
  saveSettings();
  refreshSets();
});

$('exportBtn').addEventListener('click', exportBackup);
$('importFile').addEventListener('change', importBackup);
$('deleteAll').addEventListener('click', deleteAll);
window.addEventListener('resize', () => { if (isVisible('progress')) renderCharts(); });

saveSettings(); // persists migrated settings and the unit picked for older data
applyTheme();
applyUnit();
setRowsFrom(null);
renderGoalInputs();
applyFolds();
$('stallThreshold').value = settings.stallThreshold;
$('soreThreshold').value = settings.soreThreshold;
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
