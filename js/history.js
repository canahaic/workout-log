'use strict';

let editingId = '';
function entrySetRow(s = {}) {
  const container = $('entrySets');
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'set-card';
  row.innerHTML = `<div class="set-card-header">
      <div class="set-tag-group">
        <span class="set-num"></span>
        <button type="button" class="pill-toggle work-toggle ${s.working ? 'active' : ''}" aria-pressed="${!!s.working}">Working</button>
      </div>
      <button type="button" class="remove-set-btn" aria-label="Remove set">×</button>
    </div>
    <div class="set-steppers-grid">
      <div class="stepper-box">
        <span class="stepper-label">Weight</span>
        <input class="weight-input" type="number" min="0" step="any" inputmode="decimal" aria-label="Weight" placeholder="0" value="${escapeHtml(s.weight ?? '')}">
      </div>
      <div class="stepper-box">
        <span class="stepper-label">Reps</span>
        <input class="reps-input" type="number" min="0" step="1" inputmode="numeric" aria-label="Reps" placeholder="0" value="${escapeHtml(s.reps ?? '')}">
      </div>
    </div>`;
  const w = row.querySelector('.work-toggle');
  w.addEventListener('click', () => {
    const next = w.getAttribute('aria-pressed') !== 'true';
    w.setAttribute('aria-pressed', String(next));
    w.classList.toggle('active', next);
  });
  row.querySelector('.remove-set-btn').addEventListener('click', () => { row.remove(); numberEntrySets(); });
  container.appendChild(row);
  numberEntrySets();
}

function numberEntrySets() {
  const container = $('entrySets');
  if (!container) return;
  [...container.children].forEach((r, i) => {
    const num = r.querySelector('.set-num');
    if (num) num.textContent = `Set ${i + 1}`;
  });
}

function openEntryEditor(id) {
  const w = workouts.find(x => x.id === id);
  if (!w || !$('entryDialog')) return;
  editingId = id;
  if ($('entryName')) $('entryName').value = findExercise(w.exercise)?.name || w.exercise;
  if ($('entryNames')) $('entryNames').innerHTML = suggestionPool().map(e => `<option value="${escapeHtml(e.name)}"></option>`).join('');
  if ($('entryDate')) $('entryDate').value = w.date;
  if ($('entryUnit')) $('entryUnit').value = w.unit === 'kg' ? 'kg' : 'lbs';
  if ($('entrySore')) $('entrySore').checked = !!w.sore;
  if ($('entryDeload')) $('entryDeload').checked = !!w.isDeload;
  if ($('entrySets')) $('entrySets').innerHTML = '';
  (w.sets || []).forEach(s => entrySetRow(s));
  if (!w.sets || !w.sets.length) entrySetRow();
  $('entryDialog').showModal();
}

function saveEntryEditor() {
  const w = workouts.find(x => x.id === editingId);
  if (!w) return $('entryDialog')?.close();
  const typed = ($('entryName')?.value || '').trim();
  const date = $('entryDate')?.value || '';
  const sets = [...($('entrySets')?.children || [])].map(r => ({
    weight: Number(r.querySelector('.weight-input').value),
    reps: Number(r.querySelector('.reps-input').value),
    working: r.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true',
  })).filter(s => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps > 0);
  if (!typed) { alert('Enter an exercise name.'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { alert('Pick a date.'); return; }
  if (!sets.length) { alert('Keep at least one set with reps, or delete the entry instead.'); return; }
  const known = findExercise(typed) || suggestionPool().find(e => e.key === exKey(typed));
  Object.assign(w, {
    exercise: known ? known.name : typed,
    date,
    unit: $('entryUnit')?.value || w.unit || 'lbs',
    sets,
    sore: !!$('entrySore')?.checked,
    isDeload: !!$('entryDeload')?.checked,
  });
  $('entryDialog')?.close();
  saveWorkouts();
  updateExerciseInfo();
  toast('Entry updated');
}

function deleteEntryFromEditor() {
  if (!confirm("Delete this entry? This can't be undone.")) return;
  workouts = workouts.filter(w => w.id !== editingId);
  $('entryDialog')?.close();
  saveWorkouts();
  updateExerciseInfo();
  toast('Entry deleted');
}

/* =====================================================================
   History & Today's Entries
   ===================================================================== */
function groupByDay(list) {
  const days = new Map();
  [...list].sort(sortNewest).forEach(w => {
    if (!days.has(w.date)) days.set(w.date, []);
    days.get(w.date).push(w);
  });
  return [...days].map(([date, items]) => ({ date, items: items.reverse() }));
}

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
  const u = escapeHtml(w.unit || 'lbs');
  const sets = (w.sets || []).map(s =>
    `<span class="set-pill${s.working ? '' : ' warmup'}">${s.weight}×${s.reps} ${u}</span>`
  ).join('');
  const badges = (w.isDeload ? ' <span class="badge">DELOAD</span>' : '') + (w.sore ? ' <span class="badge">SORE</span>' : '');
  return `<div class="entry-item">
    <div class="entry-top">
      <div class="entry-name">${exrxLink(name, name, 'entry-name')}${badges}</div>
      <div class="entry-actions">
        ${$('entryDialog') ? `<button class="mini-btn" type="button" data-edit="${escapeHtml(w.id)}">Edit</button>` : ''}
        <button class="mini-btn danger" type="button" data-delete="${escapeHtml(w.id)}" aria-label="Delete ${escapeHtml(name)}">×</button>
      </div>
    </div>
    <div class="entry-sets-pills">${sets}</div>
  </div>`;
}

function bindEntryButtons(container) {
  container.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEntryEditor(b.dataset.edit)));
  container.querySelectorAll('[data-delete]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Delete this exercise entry?')) return;
    workouts = workouts.filter(w => w.id !== b.dataset.delete);
    saveWorkouts();
    updateExerciseInfo();
  }));
}

function renderDays(el, days, emptyText) {
  if (!el) return;
  const names = new Map(exerciseIndex().map(e => [e.key, e.name]));
  const nameOf = w => names.get(exKey(w.exercise)) || w.exercise;
  el.innerHTML = !days.length ? `<div class="muted-text">${emptyText}</div>` : days.map(({ date, items }) => {
    const list = [...new Set(items.map(nameOf))].map(escapeHtml).join(' · ');
    return `<details class="collapsible card" data-date="${date}"${openDays.has(date) ? ' open' : ''}>
      <summary class="collapsible-summary">
        <div>
          <strong style="color:var(--text)">${escapeHtml(dayTitle(date, items))}</strong>
          <span class="muted-text" style="margin-left:6px">${shortDate(date)}</span>
          <div class="muted-text" style="font-weight:400;margin-top:2px">${list}</div>
        </div>
        <span class="chevron">▾</span>
      </summary>
      <div class="collapsible-body">
        ${items.map(w => entryHtml(w, nameOf(w))).join('')}
      </div>
    </details>`;
  }).join('');
  el.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => {
    if (d.open) openDays.add(d.dataset.date); else openDays.delete(d.dataset.date);
  }));
  bindEntryButtons(el);
}

function renderRecent() {
  const listEl = $('todayEntriesList');
  if (!listEl) return;
  const targetDate = $('workoutDate')?.value || localDateStr(new Date());
  const names = new Map(exerciseIndex().map(e => [e.key, e.name]));
  const nameOf = w => names.get(exKey(w.exercise)) || w.exercise;
  const todays = [...workouts].filter(w => w.date === targetDate).sort(sortNewest).reverse();
  const volLabel = $('todayVolumeLabel');
  if (volLabel) {
    const totalSets = todays.reduce((sum, w) => sum + (w.sets || []).filter(s => s.working).length, 0);
    volLabel.textContent = todays.length ? setsLabel(totalSets) : '';
  }
  listEl.innerHTML = !todays.length
    ? '<div class="muted-text">No sets logged for this date yet.</div>'
    : todays.map(w => entryHtml(w, nameOf(w))).join('');
  bindEntryButtons(listEl);
}

function renderHistory() {
  const listEl = $('historyDaysList');
  if (!listEl) return;
  const searchEl = $('historySearchInput');
  const q = exKey(searchEl ? searchEl.value : '');
  const days = groupByDay(workouts).filter(d => !q || d.items.some(w => matchesSearch(w.exercise, q)));
  renderDays(listEl, days, workouts.length ? 'No matching workouts.' : 'Nothing logged yet.');
}

/* =====================================================================
   1RM progress charts
   ===================================================================== */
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
  if (!canvas || !data.length) return;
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
const selectEl = $('chartExerciseSelect');
const canvas = $('progressCanvas');
const statsRow = $('chartStatsRow');
if (!selectEl || !canvas) return;
const all = exerciseIndex().map(e => ({ ...e, data: chartData(e.key) })).filter(e => e.data.length);
const prevChoice = selectEl.value;
selectEl.innerHTML = all.length
? all.map(e => <option value="${escapeHtml(e.key)}">${escapeHtml(e.name)}</option>).join('')
: 'No logged data yet';
if (!all.length) {
const ctx = canvas.getContext('2d');
ctx.clearRect(0, 0, canvas.width, canvas.height);
if (statsRow) statsRow.innerHTML = '';
return;
}
const chosen = all.find(e => e.key === prevChoice) || all[0];
selectEl.value = chosen.key;
drawChart(canvas, chosen.data);
if (statsRow) {
const u = unit();
const latest = chosen.data[chosen.data.length - 1].value;
const best = Math.max(...chosen.data.map(d => d.value));
const change = latest - chosen.data[0].value;
statsRow.innerHTML =  <div class="stat-cell"><div class="stat-val">${formatWeight(latest, u)}</div><div class="stat-lbl">Latest 1RM</div></div> <div class="stat-cell"><div class="stat-val">${formatWeight(best, u)}</div><div class="stat-lbl">All-Time Best</div></div> <div class="stat-cell"><div class="stat-val">${change >= 0 ? '+' : ''}${round1(change)} ${u}</div><div class="stat-lbl">${plural(chosen.data.length, 'session')}</div></div>;
}
}
