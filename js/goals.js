'use strict';

// Each working set counts 1 for every primary muscle and ½ for every
// secondary muscle of its exercise, over today and the 6 days before.
function addVolume(counts, profile, workingSets) {
  profile.primary.forEach(m => { counts[m] += workingSets; });
  profile.secondary.forEach(m => { counts[m] += workingSets * SECONDARY_WEIGHT; });
}
function weeklyVolume() {
  const start = new Date();
  start.setDate(start.getDate() - 6);
  const from = localDateStr(start), to = localDateStr(new Date());
  const counts = Object.fromEntries(MUSCLE_IDS.map(m => [m, 0]));
  let unassigned = 0;
  workouts.forEach(w => {
    if (!w.date || w.date < from || w.date > to) return;
    const n = (w.sets || []).filter(s => s.working).length;
    if (!n) return;
    const p = profileFor(w.exercise);
    if (hasMuscles(p)) addVolume(counts, p, n); else unassigned += n;
  });
  return { counts, unassigned, from, to };
}

// Countdown under the exercise for each of its muscles that has a goal. It
// includes the working sets tagged in the form right now, so it ticks live.
function updateCountdown() {
  const el = $('groupCountdown');
  const p = profileFor($('exerciseName').value);
  const tracked = hasMuscles(p) ? [...p.primary, ...p.secondary].filter(m => settings.goals[m] > 0) : [];
  if (!tracked.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }

  const { counts, from, to } = weeklyVolume();
  const date = $('workoutDate').value;
  if (date >= from && date <= to) addVolume(counts, p, setRows().filter(isWorking).length);
  el.classList.remove('hidden');
  el.innerHTML = tracked.map(m => {
    const goal = settings.goals[m], done = counts[m], left = goal - done;
    return `<div class="cd-row${left <= 0 ? ' met' : ''}">
      <span>${muscleLabel(m)} <span class="cd-done">${fmtSets(done)} / ${goal}</span></span>
      <span>${left > 0 ? `${fmtSets(left)} left` : 'Met ✓'}</span>
      <div class="bar"><span style="width:${Math.min(100, done / goal * 100)}%"></span></div>
    </div>`;
  }).join('');
}

function renderGoals() {
  const { counts, unassigned } = weeklyVolume();
  const active = MUSCLES.filter(([id]) => settings.goals[id] > 0);
  let html = !active.length ? '<div class="empty">Set a goal below to track it here.</div>'
    : active.map(([id, label]) => {
      const done = counts[id], goal = settings.goals[id], met = done >= goal;
      return `<div class="goal-row">
        <div class="goal-head"><strong>${label}</strong><span class="${met ? 'done' : ''}">${fmtSets(done)} / ${goal}${met ? ' ✓' : ''}</span></div>
        <div class="bar" role="progressbar" aria-label="${label} working sets" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${round1(done)}"><span style="width:${Math.min(100, done / goal * 100)}%"></span></div>
      </div>`;
    }).join('');
  if (unassigned) html += `<p class="note">${plural(unassigned, 'working set')} from exercises without muscles set ${unassigned === 1 ? "isn't" : "aren't"} counted.</p>`;
  $('goalProgress').innerHTML = html;
}

function renderGoalInputs() {
  $('goalInputs').innerHTML = MUSCLES.map(([id, label]) =>
    `<div class="field"><label for="goal-${id}">${label}</label><input id="goal-${id}" data-goal="${id}" type="number" min="0" step="1" inputmode="numeric" value="${settings.goals[id]}"></div>`).join('');
  $('goalInputs').querySelectorAll('input').forEach(input => input.addEventListener('input', () => {
    settings.goals[input.dataset.goal] = Math.max(0, Math.floor(Number(input.value) || 0));
    saveSettings();
    renderGoals();
    updateCountdown();
  }));
}
function setAllGoals(n) {
  MUSCLE_IDS.forEach(m => { settings.goals[m] = n; });
  saveSettings();
  renderGoalInputs();
  renderGoals();
  updateCountdown();
}

/* =====================================================================
   Settings: exercise list
   ===================================================================== */
// Two alphabetical lists: your own exercises (custom, or logged under a name
// the library doesn't know) and the full built-in library. Both are searchable
// by exercise name or by muscle.
function renderExerciseList() {
  const q = exKey($('exerciseFilter').value);
  const custom = new Map();
  exerciseIndex().forEach(e => { if (!libraryDefault(e.key) || exKey(libraryDefault(e.key).name) !== e.key) custom.set(e.key, e.name); });
  Object.entries(settings.exercises).forEach(([k, p]) => { if (!libraryDefault(k) && !custom.has(k)) custom.set(k, p.name || k); });
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const customNames = [...custom.values()].filter(n => matchesSearch(n, q)).sort(byName);
  const libraryAll = LIBRARY.map(([names]) => names[0]);
  const libraryNames = libraryAll.filter(n => !isHidden(n) && matchesSearch(n, q)).sort(byName);
  const hidden = libraryAll.filter(isHidden);

  const row = name => {
    const p = profileFor(name), lib = libraryDefault(name), own = settings.exercises[exKey(name)];
    const tag = own ? (lib ? 'edited' : 'custom') : (lib && exKey(lib.name) !== exKey(name) ? 'alias' : '');
    const n = loggedCount(exKey(name));
    return `<div class="ex-row">
      <button type="button" class="ex-main" data-name="${escapeHtml(name)}">${escapeHtml(name)}${tag ? `<span class="tag">${tag}</span>` : ''}
        <small>${hasMuscles(p) ? escapeHtml(muscleSummary(p)) : 'No muscles set · tap to choose'}${n ? ` · ${n} logged` : ''}</small></button>
      ${exrxLink(name, '↗', 'ex-link')}
    </div>`;
  };
  const section = (title, names) => names.length ? `<div class="ex-section"><div class="ex-title">${title}</div>${names.map(row).join('')}</div>` : '';

  $('exerciseList').innerHTML = (section('Your exercises', customNames) + section(`Library · ${libraryNames.length}`, libraryNames) ||
    '<div class="empty">No exercises match.</div>') +
    (hidden.length && !q ? `<p class="note">${plural(hidden.length, 'library exercise')} hidden. <button type="button" class="link-btn" id="restoreHidden">Restore</button></p>` : '');
  $('exerciseList').querySelectorAll('.ex-main').forEach(b => b.addEventListener('click', () => openEditor(b.dataset.name)));
  $('restoreHidden')?.addEventListener('click', () => { settings.hidden = []; saveSettings(); renderExerciseList(); });
}
