// The Settings screen: weekly goals, progress & recovery, the exercise list
// and editor dialog, preferences, and remembering which sections are open.
import { MUSCLES, MUSCLE_IDS, THEMES } from './config.js';
import { $, exKey, escapeHtml, round1, plural, entries, convertWeight } from './util.js';
import { settings, saveSettings, saveWorkouts, uiState, saveUiState, unit } from './store.js';
import { LIBRARY_NAMES, libraryDefault, isLibraryEntry, cleanUrl, sameMuscles } from './library.js';
import {
  profileFor, hasMuscles, muscleSummary, matchesSearch, exrxLink, isHidden,
  exerciseIndex, findExercise, loggedCount, storeProfile, renameExercise, deleteExercise,
} from './exercises.js';
import { weeklyVolume, analyzeMuscles, recoveryStatus } from './analysis.js';
import { onExerciseRenamed, onExerciseDeleted, onUnitChanged } from './log.js';
import { toast, progressBar } from './ui.js';

/* ---------- This week & goals ---------- */
const SORT_NEXT = { default: 'most', most: 'least', least: 'default' };
const SORT_LABEL = { default: '⇅ Muscle order', most: '↓ Most progress first', least: '↑ Least progress first' };
function renderGoals() {
  const { counts, unassigned } = weeklyVolume();
  const active = MUSCLES.filter(([id]) => settings.goals[id] > 0);
  const total = active.reduce((n, [id]) => n + Math.min(counts[id], settings.goals[id]), 0);
  const goal = active.reduce((n, [id]) => n + settings.goals[id], 0);
  const met = active.filter(([id]) => counts[id] >= settings.goals[id]).length;
  // Tap the summary to sort: muscle order → most progress → least progress.
  const share = id => counts[id] / settings.goals[id];
  const sorted = settings.goalSort === 'default' ? active
    : [...active].sort((a, b) => (settings.goalSort === 'most' ? share(b[0]) - share(a[0]) : share(a[0]) - share(b[0])));
  $('weekTotal').classList.toggle('hidden', !active.length);
  $('weekTotal').innerHTML = active.length
    ? `<span><strong>${round1(total)}</strong> of ${goal} sets · ${met} of ${active.length} muscles on track</span><small>${SORT_LABEL[settings.goalSort]}</small>` : '';
  $('goalProgress').innerHTML = (!active.length ? '<div class="empty">Set weekly goals in Settings to track sets per muscle here.</div>'
    : sorted.map(([id, label]) => {
      const done = counts[id], goal = settings.goals[id], met = done >= goal;
      return `<div class="goal-row${met ? ' met' : ''}">
        <div class="goal-head"><strong>${label}</strong><span class="${met ? 'done' : ''}">${round1(done)} / ${goal}${met ? ' ✓' : ''}</span></div>
        ${progressBar(done, goal, label)}
      </div>`;
    }).join('')) +
    (unassigned ? `<p class="note">${plural(unassigned, 'working set')} from exercises without muscles set ${unassigned === 1 ? "isn't" : "aren't"} counted.</p>` : '');
}

function renderGoalInputs() {
  $('goalInputs').innerHTML = MUSCLES.map(([id, label]) =>
    `<div class="field"><label for="goal-${id}">${label}</label><input id="goal-${id}" data-goal="${id}" type="number" min="0" step="1" inputmode="numeric" value="${settings.goals[id]}"></div>`).join('');
}
function setAllGoals(n) {
  MUSCLE_IDS.forEach(m => { settings.goals[m] = n; });
  renderGoalInputs();
  saveSettings();
}

/* ---------- Progress & recovery ---------- */
function renderRecovery() {
  const order = { alert: 0, warn: 1, muted: 2, good: 3 };
  const rows = analyzeMuscles().map(a => ({ a, s: recoveryStatus(a) }))
    .sort((x, y) => order[x.s.tone] - order[y.s.tone] || MUSCLE_IDS.indexOf(x.a.muscle) - MUSCLE_IDS.indexOf(y.a.muscle));
  $('recoveryList').innerHTML = !rows.length ? '<div class="empty">Log a few sessions to see how each muscle is progressing.</div>'
    : rows.map(({ a, s }) => `<div class="rec-row"><div><strong>${a.label}</strong><small>${escapeHtml(s.text)}</small></div><span class="rec-pill ${s.tone}">${s.pill}</span></div>`).join('');
}

/* ---------- Exercise list ---------- */
// Two alphabetical lists, both searchable by name or muscle: your own
// exercises (custom, or logged under a name/alias the library doesn't own)
// and the built-in library.
function renderExerciseList() {
  const q = exKey($('exerciseFilter').value);
  const custom = new Map();
  exerciseIndex().forEach(e => { if (!isLibraryEntry(e.key)) custom.set(e.key, e.name); });
  Object.entries(settings.exercises).forEach(([k, p]) => { if (!libraryDefault(k) && !custom.has(k)) custom.set(k, p.name || k); });
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const customNames = [...custom.values()].filter(n => matchesSearch(n, q)).sort(byName);
  const libraryNames = LIBRARY_NAMES.filter(n => !isHidden(n) && matchesSearch(n, q)).sort(byName);
  const hidden = LIBRARY_NAMES.filter(isHidden).length;

  const row = name => {
    const key = exKey(name), p = profileFor(name), lib = libraryDefault(name), n = loggedCount(key);
    const tag = settings.exercises[key] ? (lib ? 'edited' : 'custom') : lib && !isLibraryEntry(key) ? 'alias' : '';
    return `<div class="ex-row">
      <button type="button" class="ex-main" data-name="${escapeHtml(name)}">${escapeHtml(name)}${tag ? `<span class="tag">${tag}</span>` : ''}
        <small>${hasMuscles(p) ? escapeHtml(muscleSummary(p)) : 'No muscles set · tap to choose'}${TYPE_LABEL[p?.type] ? ` · ${TYPE_LABEL[p.type]}` : ''}${p?.side ? ' · per side' : ''}${n ? ` · ${n} logged` : ''}</small></button>
      ${exrxLink(name, '↗', 'ex-link')}
    </div>`;
  };
  const section = (title, names) => (names.length ? `<div class="ex-section"><div class="ex-title">${title}</div>${names.map(row).join('')}</div>` : '');
  $('exerciseList').innerHTML =
    (section('Your exercises', customNames) + section(`Library · ${libraryNames.length}`, libraryNames) || '<div class="empty">No exercises match.</div>') +
    (hidden && !q ? `<p class="note">${plural(hidden, 'library exercise')} hidden. <button type="button" class="link-btn" id="restoreHidden" data-restore>Restore</button></p>` : '');
}

function onExerciseListClick(e) {
  const main = e.target.closest('.ex-main');
  if (main) return openEditor(main.dataset.name);
  if (e.target.closest('[data-restore]')) { settings.hidden = []; saveSettings(); }
}

/* ---------- Exercise editor dialog: name, muscles, ExRx link ---------- */
const TYPE_LABEL = { bodyweight: 'bodyweight', time: 'timed hold' };
const TYPE_NOTE = {
  weight: 'Log weight and reps.',
  bodyweight: 'Log reps; weight is extra load (a belt or vest), 0 for none, negative for an assisted machine.',
  time: 'Log seconds held, with optional extra weight. A stopwatch can time the hold for you.',
};
const editor = { key: '', name: '', isNew: false, primary: [], secondary: [], type: 'weight', side: false, original: null };

export function openEditor(name, { isNew = false } = {}) {
  name = String(name || '').trim();
  const p = (!isNew && profileFor(name)) || { primary: [], secondary: [] };
  Object.assign(editor, {
    key: exKey(name), name: (!isNew && findExercise(name)?.name) || name, isNew,
    primary: [...p.primary], secondary: [...p.secondary], type: p.type || 'weight', side: !!p.side,
    original: { primary: [...p.primary], secondary: [...p.secondary], type: p.type || 'weight', side: !!p.side },
  });
  $('dialogSide').checked = editor.side;
  renderType();
  const libUrl = !isNew && libraryDefault(editor.key)?.url;
  $('dialogTitle').textContent = isNew ? 'New exercise' : 'Edit exercise';
  $('dialogName').value = editor.name;
  $('dialogUrl').value = (!isNew && settings.exercises[editor.key]?.url) || '';
  $('dialogUrlNote').textContent = libUrl ? 'Leave empty to use the built-in ExRx page.' : 'Leave empty to search ExRx for this name.';
  $('dialogDelete').classList.toggle('hidden', isNew);
  $('dialogReset').classList.toggle('hidden', !(!isNew && libraryDefault(editor.key) && settings.exercises[editor.key]));
  updateRenameNote();
  renderMuscleChips();
  $('exerciseDialog').showModal();
  if (isNew) $('dialogName').focus();
}

// The existing exercise a new name would merge into, if any.
const mergeTarget = name => {
  const key = exKey(name);
  return key !== editor.key && (findExercise(name) || settings.exercises[key] || (libraryDefault(key) && loggedCount(key) && { name }));
};

function updateRenameNote() {
  const note = $('dialogRenameNote'), name = $('dialogName').value.trim(), n = editor.isNew ? 0 : loggedCount(editor.key);
  const other = !editor.isNew && name && name !== editor.name && mergeTarget(name);
  const text = !editor.isNew && name && name !== editor.name
    ? (other ? `“${other.name || name}” already exists — saving will merge the two.` : n ? `Renames all ${n} logged ${entries(n)}.` : '')
    : '';
  note.textContent = text;
  note.classList.toggle('hidden', !text);
}

// "Measured by": weight × reps, bodyweight, or a timed hold.
function renderType() {
  document.querySelectorAll('#dialogType [data-type]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.type === editor.type)));
  $('dialogTypeNote').textContent = TYPE_NOTE[editor.type];
}

function renderMuscleChips() {
  $('muscleGrid').innerHTML = MUSCLES.map(([id, label]) => {
    const state = editor.primary.includes(id) ? 'primary' : editor.secondary.includes(id) ? 'secondary' : '';
    const desc = state === 'primary' ? 'primary' : state === 'secondary' ? 'secondary, half set' : 'not worked';
    return `<button type="button" class="muscle-chip${state ? ' is-' + state : ''}" data-muscle="${id}" aria-label="${label}: ${desc}">${label}</button>`;
  }).join('');
}
// Tap cycles a muscle: off → primary (max 2) → secondary → off.
function onChipClick(e) {
  const id = e.target.closest('[data-muscle]')?.dataset.muscle;
  if (!id) return;
  if (editor.primary.includes(id)) {
    editor.primary = editor.primary.filter(m => m !== id);
    editor.secondary.push(id);
  } else if (editor.secondary.includes(id)) {
    editor.secondary = editor.secondary.filter(m => m !== id);
  } else if (editor.primary.length < 2) {
    editor.primary.push(id);
  } else {
    editor.secondary.push(id);
  }
  renderMuscleChips();
}

function saveEditor() {
  const name = $('dialogName').value.trim(), key = exKey(name), url = $('dialogUrl').value.trim();
  if (!key) return alert('Give the exercise a name.');
  if (url && !cleanUrl(url)) return alert('The ExRx link should start with http:// or https://');
  let primary = editor.primary, secondary = editor.secondary, link = url, type = editor.type, side = $('dialogSide').checked;
  if (!editor.isNew && name !== editor.name) {
    const other = mergeTarget(name);
    if (other && !confirm(`“${other.name || name}” already exists. Merge “${editor.name}” into it? All entries will use the name “${name}”.`)) return;
    // Merging without touching the muscles keeps the existing exercise's muscles and link
    // (and its type, unless you changed that too).
    if (other && sameMuscles(editor.original, editor)) {
      const target = profileFor(name);
      ({ primary = [], secondary = [] } = target || {});
      link ||= settings.exercises[key]?.url;
      if (type === editor.original.type && side === editor.original.side && target) ({ type = 'weight', side = false } = target);
    }
    renameExercise(editor.key, name);
    onExerciseRenamed(editor.key, name);
  }
  storeProfile(name, primary, secondary, link, type, side);
  $('exerciseDialog').close();
  saveSettings({ quiet: true });
  saveWorkouts();
  toast(editor.isNew ? `${name} added` : 'Exercise saved');
}

function resetEditor() {
  delete settings.exercises[editor.key];
  $('exerciseDialog').close();
  saveSettings();
}

function deleteFromEditor() {
  const n = loggedCount(editor.key), hide = isLibraryEntry(editor.key);
  const msg = `Delete “${editor.name}”?` + (n ? ` This also deletes its ${n} logged ${entries(n)} and can't be undone.` : '') +
    (hide ? ' It will be hidden from the library (you can restore it).' : '');
  if (!confirm(msg)) return;
  deleteExercise(editor.key, hide);
  onExerciseDeleted(editor.key);
  $('exerciseDialog').close();
  saveSettings({ quiet: true });
  saveWorkouts();
  toast(`${editor.name} deleted`);
}

/* ---------- Preferences ---------- */
export function applyTheme() {
  if (settings.theme === 'default') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', THEMES[settings.theme]);
}

// Collapsible sections remember whether they're open.
function initFolds() {
  const open = uiState.folds || {};
  const folds = [...document.querySelectorAll('details.fold')];
  folds.forEach(d => {
    if (d.dataset.fold in open) d.open = !!open[d.dataset.fold];
    d.addEventListener('toggle', () => saveUiState({ folds: Object.fromEntries(folds.map(x => [x.dataset.fold, x.open])) }));
  });
}

// Shown in the current unit; stored with the unit it was entered in.
function renderBodyweight() {
  const bw = Number(settings.bodyweight);
  $('bodyweightSetting').value = bw > 0 ? round1(convertWeight(bw, settings.bodyweightUnit || 'lbs', unit())) : '';
  $('bodyweightUnit').textContent = unit() === 'lbs' ? 'lb' : 'kg';
}

export function renderSettings() {
  renderBodyweight();
  renderGoals();
  renderRecovery();
  renderExerciseList();
}

export function initSettings() {
  renderGoalInputs();
  $('goalInputs').addEventListener('input', e => {
    const id = e.target.dataset.goal;
    if (!id) return;
    settings.goals[id] = Math.max(0, Math.floor(Number(e.target.value) || 0));
    saveSettings();
  });
  $('goalsTen').addEventListener('click', () => setAllGoals(10));
  $('goalsOff').addEventListener('click', () => setAllGoals(0));

  $('exerciseFilter').addEventListener('input', renderExerciseList);
  $('exerciseList').addEventListener('click', onExerciseListClick);
  $('addExercise').addEventListener('click', () => openEditor($('exerciseFilter').value, { isNew: true }));
  $('muscleGrid').addEventListener('click', onChipClick);
  $('dialogType').addEventListener('click', e => {
    const b = e.target.closest('[data-type]');
    if (b) { editor.type = b.dataset.type; renderType(); }
  });
  $('dialogName').addEventListener('input', updateRenameNote);
  $('dialogSave').addEventListener('click', saveEditor);
  $('dialogCancel').addEventListener('click', () => $('exerciseDialog').close());
  $('dialogReset').addEventListener('click', resetEditor);
  $('dialogDelete').addEventListener('click', deleteFromEditor);

  // Preference controls: [element id, setting, how to read the control]
  const prefs = [
    ['themeSetting', 'theme', el => el.value],
    ['unitSetting', 'unit', el => el.value],
    ['showEstimate', 'showEstimate', el => el.checked],
    ['showVolume', 'showVolume', el => el.checked],
    ['showPRs', 'showPRs', el => el.checked],
    ['oneRmFormula', 'formula', el => el.value],
    ['stallThreshold', 'stallThreshold', el => Number(el.value)],
    ['soreThreshold', 'soreThreshold', el => Number(el.value)],
    ['restSeconds', 'restSeconds', el => Number(el.value)],
    ['holdCountdown', 'holdCountdown', el => Number(el.value)],
    ['haptics', 'haptics', el => el.checked],
    ['clickSound', 'clickSound', el => el.checked],
    ['recentWeeks', 'recentWeeks', el => Number(el.value)],
    ['backupDays', 'backupDays', el => Number(el.value)],
  ];
  prefs.forEach(([id, key, read]) => {
    const el = $(id);
    el[el.type === 'checkbox' ? 'checked' : 'value'] = settings[key];
    el.addEventListener('change', () => {
      settings[key] = read(el);
      if (key === 'theme') applyTheme();
      if (key === 'unit') onUnitChanged();
      saveSettings();
    });
  });
  $('bodyweightSetting').addEventListener('change', e => {
    const v = Number(e.target.value);
    settings.bodyweight = v > 0 ? round1(v) : '';
    settings.bodyweightUnit = unit();
    saveSettings();
  });
  $('weekTotal').addEventListener('click', () => {
    settings.goalSort = SORT_NEXT[settings.goalSort];
    saveSettings();
    renderGoals();
  });
  initFolds();
}
