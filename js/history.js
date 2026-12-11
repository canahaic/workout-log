'use strict';

let editingId = '';
function entrySetRow(s = {}) {
  const row = document.createElement('div');
  row.className = 'entry-set';
  row.innerHTML = `<span class="setnum"></span>
    <input class="weight-input" type="number" min="0" step="any" inputmode="decimal" aria-label="Weight" placeholder="0" value="${escapeHtml(s.weight ?? '')}">
    <input class="reps-input" type="number" min="0" step="1" inputmode="numeric" aria-label="Reps" placeholder="0" value="${escapeHtml(s.reps ?? '')}">
    <button type="button" class="work-toggle" aria-pressed="${!!s.working}">W</button>
    <button type="button" class="remove-set" aria-label="Remove set">×</button>`;
  const w = row.querySelector('.work-toggle');
  w.addEventListener('click', () => w.setAttribute('aria-pressed', String(w.getAttribute('aria-pressed') !== 'true')));
  row.querySelector('.remove-set').addEventListener('click', () => { row.remove(); numberEntrySets(); });
  $('entrySets').appendChild(row);
  numberEntrySets();
}
function numberEntrySets() { [...$('entrySets').children].forEach((r, i) => { r.querySelector('.setnum').textContent = i + 1; }); }
function openEntryEditor(id) {
  const w = workouts.find(x => x.id === id);
  if (!w) return;
  editingId = id;
  $('entryName').value = findExercise(w.exercise)?.name || w.exercise;
  $('entryNames').innerHTML = suggestionPool().map(e => `<option value="${escapeHtml(e.name)}"></option>`).join('');
  $('entryDate').value = w.date;
  $('entryUnit').value = w.unit === 'kg' ? 'kg' : 'lbs';
  $('entrySore').checked = !!w.sore;
  $('entryDeload').checked = !!w.isDeload;
  $('entrySets').innerHTML = '';
  (w.sets || []).forEach(s => entrySetRow(s));
  if (!w.sets || !w.sets.length) entrySetRow();
  $('entryDialog').showModal();
}
function saveEntryEditor() {
  const w = workouts.find(x => x.id === editingId);
  if (!w) return $('entryDialog').close();
  const typed = $('entryName').value.trim(), date = $('entryDate').value;
  const sets = [...$('entrySets').children].map(r => ({
    weight: Number(r.querySelector('.weight-input').value),
    reps: Number(r.querySelector('.reps-input').value),
    working: r.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true',
  })).filter(s => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps > 0);
  if (!typed) { alert('Enter an exercise name.'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { alert('Pick a date.'); return; }
  if (!sets.length) { alert('Keep at least one set with reps, or delete the entry instead.'); return; }
  const known = findExercise(typed) || suggestionPool().find(e => e.key === exKey(typed));
  Object.assign(w, {
    exercise: known ? known.name : typed, date, unit: $('entryUnit').value, sets,
    sore: $('entrySore').checked, isDeload: $('entryDeload').checked,
  });
  $('entryDialog').close();
  saveWorkouts();
  updateExerciseInfo();
  toast('Entry updated');
}
function deleteEntryFromEditor() {
  if (!confirm('Delete this entry? This can\'t be undone.')) return;
  workouts = workouts.filter(w => w.id !== editingId);
  $('entryDialog').close();
  saveWorkouts();
  updateExerciseInfo();
  toast('Entry deleted');
}

/* =====================================================================
   History: exercises grouped into day workouts
   ===================================================================== */
function groupByDay(list) {
  const days = new Map();
  [...list].sort(sortNewest).forEach(w => {
    if (!days.has(w.date)) days.set(w.date, []);
    days.get(w.date).push(w);
  });
  // Within a day, list exercises in the order they were done.
  return [...days].map(([date, items]) => ({ date, items: items.reverse() }));
}
// "Monday - Legs": the body region trained as a primary muscle by the most
// exercises that day (ties go to whichever came first). None → just the weekday.
function dayTitle(date, items) {
  const counts = new Map();
  items.forEach(w => {
    const p = profileFor(w.exercise);
    new Set((p ? p.primary : []).map(muscleRegion)).forEach(r => counts.set(r, (counts.get(r) || 0) + 1));
  });
  let top = '', best = 0;
  counts.forEach((n, r) => { if (n > best) { top = r; best = n; } });
  return top ? `${weekday(date)} - ${top}` : weekday(date);
}
function entryHtml(w, name) {
  const sets = w.sets.map(s => `<span class="${s.working ? 'w' : ''}">${s.weight}×${s.reps}</span>`).join(', ');
  const badges = (w.isDeload ? '<span class="badge">DELOAD</span>' : '') + (w.sore ? '<span class="badge">SORE</span>' : '');
  return `<div class="entry">
    <div class="entry-head"><strong>${exrxLink(name)}${badges}</strong>
      <span class="entry-actions">
        <button class="entry-btn" type="button" data-edit="${escapeHtml(w.id)}" aria-label="Edit ${escapeHtml(name)} entry">Edit</button>
        <button class="entry-delete" type="button" data-delete="${escapeHtml(w.id)}" aria-label="Delete ${escapeHtml(name)} entry">×</button>
      </span></div>
    <div class="entry-sets">${sets} ${escapeHtml(w.unit || 'lbs')}</div>
  </div>`;
}
function renderDays(el, days, emptyText) {
  // Show every entry under its current spelling, whatever case it was saved in.
  const names = new Map(exerciseIndex().map(e => [e.key, e.name]));
  const nameOf = w => names.get(exKey(w.exercise)) || w.exercise;
  el.innerHTML = !days.length ? `<div class="empty">${emptyText}</div>` : days.map(({ date, items }) => {
    const list = [...new Set(items.map(nameOf))].map(escapeHtml).join(' · ');
    return `<details class="day" data-date="${date}"${openDays.has(date) ? ' open' : ''}>
      <summary>
        <div class="day-head"><strong>${escapeHtml(dayTitle(date, items))}</strong><span class="meta">${shortDate(date)}</span></div>
        <div class="day-list">${list}</div>
      </summary>
      <div class="day-body">${items.map(w => entryHtml(w, nameOf(w))).join('')}<p class="note">Highlighted sets are working sets.</p></div>
    </details>`;
  }).join('');
  el.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => {
    if (d.open) openDays.add(d.dataset.date); else openDays.delete(d.dataset.date);
  }));
  el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEntryEditor(b.dataset.edit)));
  el.querySelectorAll('[data-delete]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Delete this exercise entry?')) return;
    workouts = workouts.filter(w => w.id !== b.dataset.delete);
    saveWorkouts();
  }));
}
function renderRecent() {
  renderDays($('recentList'), groupByDay(workouts).slice(0, 3), 'Nothing logged yet.');
}
function renderHistory() {
  const q = exKey($('historyFilter').value);
  const days = groupByDay(workouts).filter(d => !q || d.items.some(w => exKey(w.exercise).includes(q)));
  renderDays($('historyList'), days, workouts.length ? 'No matching workouts.' : 'Nothing logged yet.');
}

/* =====================================================================
   1RM progress charts
   ===================================================================== */
// Best estimate per day from regular sessions, in the current unit.
function chartData(name) {
  const byDate = new Map();
  workouts.filter(w => exKey(w.exercise) === exKey(name) && !w.isDeload).forEach(w => {
    const value = convertWeight(bestEstimate(w.sets || []), w.unit || 'lbs', unit());
    if (value === null) return;
    if (!byDate.has(w.date) || value > byDate.get(w.date)) byDate.set(w.date, value);
  });
  return [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}

function drawChart(canvas, data) {
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const [lineColor, mutedColor, accentColor] = ['--line', '--muted', '--accent'].map(v => css.getPropertyValue(v).trim());
  const width = Math.max(260, canvas.getBoundingClientRect().width || 300), height = 200;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const values = data.map(d => d.value);
  const min = Math.min(...values), max = Math.max(...values);
  const pad = Math.max((max - min) * .18, max * .06, 2);
  const lo = Math.max(0, min - pad), hi = max + pad;
  const left = 48, right = 14, top = 14, bottom = 32;
  const plotW = width - left - right, plotH = height - top - bottom;
  const x = i => data.length === 1 ? left + plotW / 2 : left + i * plotW / (data.length - 1);
  const y = v => top + (hi - v) / (hi - lo) * plotH;

  ctx.strokeStyle = lineColor; ctx.lineWidth = 1;
  ctx.fillStyle = mutedColor; ctx.font = '11px system-ui'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = lo + (hi - lo) * i / 4, yy = y(val);
    ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(width - right, yy); ctx.stroke();
    ctx.fillText(String(round1(val)), left - 7, yy + 4);
  }
  ctx.strokeStyle = accentColor; ctx.lineWidth = 2.5; ctx.beginPath();
  data.forEach((d, i) => i ? ctx.lineTo(x(i), y(d.value)) : ctx.moveTo(x(i), y(d.value)));
  ctx.stroke();
  ctx.fillStyle = accentColor;
  data.forEach((d, i) => { ctx.beginPath(); ctx.arc(x(i), y(d.value), 4, 0, Math.PI * 2); ctx.fill(); });
  ctx.fillStyle = mutedColor; ctx.font = '10px system-ui'; ctx.textAlign = 'center';
  [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])]
    .forEach(i => ctx.fillText(data[i].date.slice(5), x(i), height - 10));
}

function renderCharts() {
  const q = exKey($('progressFilter').value);
  const muscle = $('progressMuscleFilter')?.value || '';
  const all = exerciseIndex().map(e => ({ ...e, data: chartData(e.key) })).filter(e => e.data.length);
  const shown = all.filter(e => {
    const p = profileFor(e.name);
    const muscleMatch = !muscle || (p && [...p.primary, ...p.secondary].includes(muscle));
    return muscleMatch && (!q || matchesSearch(e.name, q));
  });
  const u = unit();

  $('progressSummary').textContent = !all.length ? 'Save an exercise to see its 1RM history.'
    : q ? `Showing ${shown.length} of ${plural(all.length, 'exercise')}` : '';

  $('chartList').innerHTML = all.length && !shown.length ? '<div class="empty">No exercises match.</div>' : shown.map((e, i) => {
    const latest = e.data[e.data.length - 1].value, change = latest - e.data[0].value;
    return `<div class="chart-card">
      <div class="chart-head"><strong>${exrxLink(e.name)}</strong><strong style="color:var(--accent)">${formatWeight(latest, u)}</strong></div>
      <div class="meta">${plural(e.data.length, 'session')} · ${change >= 0 ? '+' : ''}${round1(change).toFixed(1)} ${u} since first</div>
      <canvas data-chart="${i}" aria-label="Estimated one rep max progress for ${escapeHtml(e.name)}"></canvas>
    </div>`;
  }).join('');
  $('chartList').querySelectorAll('canvas').forEach(c => drawChart(c, shown[Number(c.dataset.chart)].data));
  $('chartLegend').textContent = all.length ? `${formulaName()} formula · best set per session · deloads excluded` : '';
}
