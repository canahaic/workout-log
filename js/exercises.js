'use strict';

const editor = { key: '', name: '', isNew: false, primary: [], secondary: [] };

function openEditor(name, { isNew = false } = {}) {
  name = String(name || '').trim();
  const known = !isNew && (findExercise(name)?.name || name);
  const p = (!isNew && profileFor(name)) || { primary: [], secondary: [] };
  Object.assign(editor, {
    key: exKey(name),
    name: known || name,
    isNew,
    primary: [...p.primary],
    secondary: [...p.secondary],
    original: { primary: [...p.primary], secondary: [...p.secondary] }
  });
  if ($('dialogTitle')) $('dialogTitle').textContent = isNew ? 'New exercise' : 'Edit exercise';
  if ($('dialogName')) $('dialogName').value = editor.name;
  if ($('dialogUrl')) $('dialogUrl').value = (!isNew && settings.exercises[editor.key]?.url) || '';
  const lib = !isNew && libraryDefault(editor.key);
  if ($('dialogUrlNote')) {
    $('dialogUrlNote').textContent = lib && lib.url
      ? 'Leave empty to use the built-in ExRx page.'
      : 'Leave empty to search ExRx for this name.';
  }
  if ($('dialogDelete')) $('dialogDelete').hidden = isNew;
  updateRenameNote();
  renderMuscleChips();
  if ($('exerciseDialog')) {
    $('exerciseDialog').showModal();
    if (isNew && $('dialogName')) $('dialogName').focus();
  }
}

function loggedCount(key) {
  return workouts.filter(w => exKey(w.exercise) === key).length;
}

function updateRenameNote() {
  const note = $('dialogRenameNote');
  if (!note) return;
  const name = ($('dialogName')?.value || '').trim();
  const n = editor.isNew ? 0 : loggedCount(editor.key);
  let text = '';
  if (!editor.isNew && name && name !== editor.name) {
    const other = exKey(name) !== editor.key && (findExercise(name) || settings.exercises[exKey(name)]);
    text = other
      ? `“${other.name || name}” already exists — saving will merge the two.`
      : n ? `Renames all ${n} logged ${n === 1 ? 'entry' : 'entries'}.` : '';
  }
  note.textContent = text;
  note.hidden = !text;
}

function renderMuscleChips() {
  const lib = !editor.isNew && libraryDefault(editor.key);
  const edited = !!settings.exercises[editor.key];
  if ($('dialogReset')) $('dialogReset').hidden = !(lib && edited);
  const grid = $('muscleGrid');
  if (!grid) return;
  grid.innerHTML = MUSCLES.map(([id, label]) => {
    const state = editor.primary.includes(id) ? 'primary' : editor.secondary.includes(id) ? 'secondary' : '';
    const desc = state === 'primary' ? 'primary' : state === 'secondary' ? 'secondary, half set' : 'not worked';
    return `<button type="button" class="pill-toggle ${state ? 'active' : ''}" data-muscle="${id}" data-role="${state}" aria-label="${label}: ${desc}">${label}${state === 'primary' ? ' ★' : state === 'secondary' ? ' ½' : ''}</button>`;
  }).join('');
  grid.querySelectorAll('[data-muscle]').forEach(chip => chip.addEventListener('click', () => {
    const id = chip.dataset.muscle;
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
  }));
}

function storeProfile(name, primary, secondary, url) {
  const key = exKey(name), lib = libraryDefault(key);
  const profile = cleanProfile({ name, primary, secondary, url }, name);
  if (lib && sameMuscles(lib, profile) && !profile.url) delete settings.exercises[key];
  else settings.exercises[key] = profile;
  settings.hidden = settings.hidden.filter(k => k !== key);
}

function renameExercise(oldKey, newName) {
  const newKey = exKey(newName);
  workouts.forEach(w => {
    const k = exKey(w.exercise);
    if (k === oldKey || k === newKey) w.exercise = newName;
  });
  if (newKey !== oldKey) delete settings.exercises[oldKey];
  if (exKey(currentExercise) === oldKey) {
    if ($('exerciseInput')) $('exerciseInput').value = newName;
    currentExercise = newName;
  }
}

function saveEditor() {
  const name = ($('dialogName')?.value || '').trim();
  const key = exKey(name);
  if (!key) { alert('Give the exercise a name.'); return; }
  const url = ($('dialogUrl')?.value || '').trim();
  if (url && !cleanUrl(url)) { alert('The ExRx link should start with http:// or https://'); return; }
  let keepTarget = false;
  if (!editor.isNew && name !== editor.name) {
    const other = key !== editor.key && (findExercise(name) || settings.exercises[key] || (libraryDefault(key) && loggedCount(key)));
    if (other && !confirm(`“${other.name || name}” already exists. Merge “${editor.name}” into it? All entries will use the name “${name}”.`)) return;
    keepTarget = !!other && sameMuscles(editor.original, { primary: editor.primary, secondary: editor.secondary });
    renameExercise(editor.key, name);
    localStorage.setItem(WORKOUTS_KEY, JSON.stringify(workouts));
  }
  if (keepTarget) {
    const target = profileFor(name);
    storeProfile(name, target ? target.primary : [], target ? target.secondary : [], url || (settings.exercises[key] && settings.exercises[key].url));
  } else {
    storeProfile(name, editor.primary, editor.secondary, url);
  }
  saveSettings();
  $('exerciseDialog')?.close();
  afterExerciseChange();
  toast(editor.isNew ? `${name} added` : 'Exercise saved');
}

function resetEditor() {
  delete settings.exercises[editor.key];
  saveSettings();
  $('exerciseDialog')?.close();
  afterExerciseChange();
}

function deleteExerciseFromEditor() {
  const n = loggedCount(editor.key), lib = libraryDefault(editor.key);
  const isLibraryEntry = lib && exKey(lib.name) === editor.key;
  const msg = `Delete “${editor.name}”?` +
    (n ? ` This also deletes its ${n} logged ${n === 1 ? 'entry' : 'entries'} and can't be undone.` : '') +
    (isLibraryEntry ? ' It will be hidden from the library (you can restore it).' : '');
  if (!confirm(msg)) return;
  workouts = workouts.filter(w => exKey(w.exercise) !== editor.key);
  delete settings.exercises[editor.key];
  if (isLibraryEntry && !settings.hidden.includes(editor.key)) settings.hidden.push(editor.key);
  saveSettings();
  if (exKey(currentExercise) === editor.key) resetLogForm();
  $('exerciseDialog')?.close();
  saveWorkouts();
  afterExerciseChange();
  toast(`${editor.name} deleted`);
}

function afterExerciseChange() {
  updateMusclesBtn();
  updateExerciseInfo();
  renderAll();
}
