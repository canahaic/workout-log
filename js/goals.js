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

// Live muscle goal countdown inside the collapsible guidance drawer
function updateCountdown() {
  const el = $('groupCountdown');
  if (!el) return;
  const input = $('exerciseInput');
  const p = profileFor(input ? input.value : '');
  const tracked = hasMuscles(p) ? [...p.primary, ...p.secondary].filter(m => settings.goals[m] > 0) : [];
  if (!tracked.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }

  const { counts, from, to } = weeklyVolume();
  const dateEl = $('workoutDate');
  const date = dateEl ? dateEl.value : localDateStr(new Date());
  if (date >= from && date <= to) addVolume(counts, p, setRows().filter(isWorking).length);
  el.hidden = false;
  el.innerHTML = tracked.map(m => {
    const goal = settings.goals[m], done = counts[m], left = goal - done;
    const pct = Math.min(100, (done / goal) * 100);
    return `<div class="cd-row${left <= 0 ? ' met' : ''}">
      <div class="cd-head">
        <span>${muscleLabel(m)} <strong>${fmtSets(done)}/${goal}</strong></span>
        <span class="muted-text">${left > 0 ? `${fmtSets(left)} left` : 'Met ✓'}</span>
      </div>
      <div class="bar"><span style="width:${pct}%"></span></div>
    </div>`;
  }).join('');
}

function renderGoals() {
  const listEl = $('goalsList');
  if (!listEl) return;
  const { counts, unassigned } = weeklyVolume();
  const active = MUSCLES.filter(([id]) => settings.goals[id] > 0);
  let html = !active.length
    ? '<div class="muted-text">No weekly set goals active.</div>'
    : active.map(([id, label]) => {
        const done = counts[id], goal = settings.goals[id], met = done >= goal;
        const pct = Math.min(100, (done / goal) * 100);
        return `<div class="goal-row" style="flex-direction:column;align-items:stretch;gap:6px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>${label}</strong>
            <span class="${met ? 'done' : 'muted-text'}">${fmtSets(done)} / ${goal}${met ? ' ✓' : ''}</span>
          </div>
          <div class="bar" role="progressbar" aria-label="${label} working sets" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${round1(done)}">
            <span style="width:${pct}%"></span>
          </div>
        </div>`;
      }).join('');
  if (unassigned) {
    html += `<p class="muted-text" style="margin:4px 0 0">${plural(unassigned, 'working set')} from exercises without muscles set ${unassigned === 1 ? "isn't" : "aren't"} counted.</p>`;
  }
  listEl.innerHTML = html;
}

function renderGoalInputs() {
  const container = $('goalInputs');
  if (!container) return;
  container.innerHTML = MUSCLES.map(([id, label]) =>
    `<label class="setting-row" for="goal-${id}">
      <span>${label}</span>
      <input id="goal-${id}" data-goal="${id}" type="number" min="0" step="1" inputmode="numeric" value="${settings.goals[id]}">
    </label>`
  ).join('');
  container.querySelectorAll('input').forEach(input => input.addEventListener('input', () => {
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
function renderExerciseList() {
  const listEl = $('customExercisesList');
  if (!listEl) return;
  const filterEl = $('exerciseFilter');
  const q = exKey(filterEl ? filterEl.value : '');
  const custom = new Map();
  exerciseIndex().forEach(e => {
    if (!libraryDefault(e.key) || exKey(libraryDefault(e.key).name) !== e.key) custom.set(e.key, e.name);
  });
  Object.entries(settings.exercises).forEach(([k, p]) => {
    if (!libraryDefault(k) && !custom.has(k)) custom.set(k, p.name || k);
  });
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const customNames = [...custom.values()].filter(n => matchesSearch(n, q)).sort(byName);
  const libraryAll = LIBRARY.map(([names]) => names[0]);
  const libraryNames = libraryAll.filter(n => !isHidden(n) && matchesSearch(n, q)).sort(byName);
  const hidden = libraryAll.filter(isHidden);

  const row = name => {
    const p = profileFor(name), lib = libraryDefault(name), own = settings.exercises[exKey(name)];
    const tag = own ? (lib ? 'edited' : 'custom') : (lib && exKey(lib.name) !== exKey(name) ? 'alias' : '');
    const n = loggedCount(exKey(name));
    return `<div class="custom-ex-row">
      <button type="button" class="ex-main" data-name="${escapeHtml(name)}" style="text-align:left;flex:1">
        <div style="font-weight:600">${escapeHtml(name)}${tag ? ` <span class="badge">${tag}</span>` : ''}</div>
        <div class="muted-text">${hasMuscles(p) ? escapeHtml(muscleSummary(p)) : 'No muscles set'}${n ? ` · ${n} logged` : ''}</div>
      </button>
      ${exrxLink(name, '↗', 'mini-btn')}
    </div>`;
  };

  const section = (title, names) => names.length
    ? `<div style="display:flex;flex-direction:column;gap:6px"><div class="muted-text" style="font-weight:600;margin-top:4px">${title}</div>${names.map(row).join('')}</div>`
    : '';

  listEl.innerHTML =
    (section('Your exercises', customNames) + section(`Library (${libraryNames.length})`, libraryNames) ||
      '<div class="muted-text">No exercises match.</div>') +
    (hidden.length && !q
      ? `<p class="muted-text">${plural(hidden.length, 'library exercise')} hidden. <button type="button" class="mini-btn" id="restoreHidden">Restore</button></p>`
      : '');

  listEl.querySelectorAll('.ex-main').forEach(b => b.addEventListener('click', () => openEditor(b.dataset.name)));
  const restoreBtn = $('restoreHidden');
  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      settings.hidden = [];
      saveSettings();
      renderExerciseList();
    });
  }
}
