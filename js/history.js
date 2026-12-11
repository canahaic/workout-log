// History and "Recent activity": exercises grouped into day workouts, plus
// the dialog for editing a past entry.
import { muscleRegion } from './config.js';
import { $, exKey, escapeHtml, sortNewest, weekday, shortDate, isDateStr } from './util.js';
import { workouts, setWorkouts, saveWorkouts } from './store.js';
import { profileFor, exerciseIndex, exrxLink, suggestionPool, canonicalName } from './exercises.js';
import { toast } from './ui.js';

const openDays = new Set(); // "listId:date" of expanded day cards, kept across re-renders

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
  items.forEach(w => new Set((profileFor(w.exercise)?.primary || []).map(muscleRegion))
    .forEach(r => counts.set(r, (counts.get(r) || 0) + 1)));
  let top = '', best = 0;
  counts.forEach((n, r) => { if (n > best) { top = r; best = n; } });
  return top ? `${weekday(date)} - ${top}` : weekday(date);
}

function entryHtml(w, name) {
  const sets = w.sets.map(s => `<span class="${s.working ? 'w' : ''}">${s.weight}×${s.reps}</span>`).join(', ');
  const badges = (w.isDeload ? '<span class="badge">DELOAD</span>' : '') + (w.sore ? '<span class="badge">SORE</span>' : '');
  const id = escapeHtml(w.id), label = escapeHtml(name);
  return `<div class="entry">
    <div class="entry-head"><strong>${exrxLink(name)}${badges}</strong>
      <span class="entry-actions">
        <button class="entry-btn" type="button" data-edit="${id}" aria-label="Edit ${label} entry">Edit</button>
        <button class="entry-delete" type="button" data-delete="${id}" aria-label="Delete ${label} entry">×</button>
      </span></div>
    <div class="entry-sets">${sets} ${escapeHtml(w.unit || 'lbs')}</div>
  </div>`;
}

function renderDays(el, days, emptyText) {
  // Show every entry under its current spelling, whatever case it was saved in.
  const names = new Map(exerciseIndex().map(e => [e.key, e.name]));
  const nameOf = w => names.get(exKey(w.exercise)) || w.exercise;
  el.innerHTML = !days.length ? `<div class="empty">${emptyText}</div>` : days.map(({ date, items }) => `
    <details class="day" data-date="${date}"${openDays.has(el.id + ':' + date) ? ' open' : ''}>
      <summary>
        <div class="day-head"><strong>${escapeHtml(dayTitle(date, items))}</strong><span class="meta">${shortDate(date)}</span></div>
        <div class="day-list">${[...new Set(items.map(nameOf))].map(escapeHtml).join(' · ')}</div>
      </summary>
      <div class="day-body">${items.map(w => entryHtml(w, nameOf(w))).join('')}<p class="note">Highlighted sets are working sets.</p></div>
    </details>`).join('');
}

export function renderHistory() {
  const q = exKey($('historyFilter').value), all = groupByDay(workouts);
  renderDays($('recentList'), all.slice(0, 3), 'Nothing logged yet.');
  renderDays($('historyList'), all.filter(d => !q || d.items.some(w => exKey(w.exercise).includes(q))),
    workouts.length ? 'No matching workouts.' : 'Nothing logged yet.');
}

// Edit / delete buttons and open/closed days, for both lists.
function onListClick(e) {
  const edit = e.target.closest('[data-edit]'), del = e.target.closest('[data-delete]');
  if (edit) openEntryEditor(edit.dataset.edit);
  if (del && confirm('Delete this exercise entry?')) {
    setWorkouts(workouts.filter(w => w.id !== del.dataset.delete));
    saveWorkouts();
  }
}
function onDayToggle(e) {
  const d = e.target;
  if (!d.matches?.('details.day')) return;
  const key = e.currentTarget.id + ':' + d.dataset.date;
  if (d.open) openDays.add(key); else openDays.delete(key);
}

/* ---------- Editing a past entry ---------- */
let editingId = '';

function entrySetRow(s = {}) {
  const row = document.createElement('div');
  row.className = 'entry-set';
  row.innerHTML = `<span class="setnum"></span>
    <input class="weight-input" type="number" min="0" step="any" inputmode="decimal" aria-label="Weight" placeholder="0" value="${escapeHtml(s.weight ?? '')}">
    <input class="reps-input" type="number" min="0" step="1" inputmode="numeric" aria-label="Reps" placeholder="0" value="${escapeHtml(s.reps ?? '')}">
    <button type="button" class="work-toggle" aria-pressed="${!!s.working}">W</button>
    <button type="button" class="remove-set" aria-label="Remove set">×</button>`;
  $('entrySets').appendChild(row);
  numberEntrySets();
}
const numberEntrySets = () => [...$('entrySets').children].forEach((r, i) => { r.querySelector('.setnum').textContent = i + 1; });
const entryRowWorking = r => r.querySelector('.work-toggle').getAttribute('aria-pressed') === 'true';

function onEntrySetsClick(e) {
  const btn = e.target.closest('button'), row = btn?.closest('.entry-set');
  if (!row) return;
  if (btn.classList.contains('work-toggle')) btn.setAttribute('aria-pressed', String(!entryRowWorking(row)));
  if (btn.classList.contains('remove-set')) { row.remove(); numberEntrySets(); }
}

function openEntryEditor(id) {
  const w = workouts.find(x => x.id === id);
  if (!w) return;
  editingId = id;
  $('entryName').value = canonicalName(w.exercise);
  $('entryNames').innerHTML = suggestionPool().map(e => `<option value="${escapeHtml(e.name)}"></option>`).join('');
  $('entryDate').value = w.date;
  $('entryUnit').value = w.unit === 'kg' ? 'kg' : 'lbs';
  $('entrySore').checked = !!w.sore;
  $('entryDeload').checked = !!w.isDeload;
  $('entrySets').innerHTML = '';
  (w.sets?.length ? w.sets : [{}]).forEach(entrySetRow);
  $('entryDialog').showModal();
}

function saveEntryEditor() {
  const w = workouts.find(x => x.id === editingId);
  if (!w) return $('entryDialog').close();
  const typed = $('entryName').value.trim(), date = $('entryDate').value;
  const sets = [...$('entrySets').children].map(r => ({
    weight: Number(r.querySelector('.weight-input').value),
    reps: Number(r.querySelector('.reps-input').value),
    working: entryRowWorking(r),
  })).filter(s => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps > 0);
  if (!typed) return alert('Enter an exercise name.');
  if (!isDateStr(date)) return alert('Pick a date.');
  if (!sets.length) return alert('Keep at least one set with reps, or delete the entry instead.');
  Object.assign(w, {
    exercise: canonicalName(typed), date, unit: $('entryUnit').value, sets,
    sore: $('entrySore').checked, isDeload: $('entryDeload').checked,
  });
  $('entryDialog').close();
  saveWorkouts();
  toast('Entry updated');
}

function deleteEntryFromEditor() {
  if (!confirm('Delete this entry? This can\'t be undone.')) return;
  setWorkouts(workouts.filter(w => w.id !== editingId));
  $('entryDialog').close();
  saveWorkouts();
  toast('Entry deleted');
}

export function initHistory() {
  ['recentList', 'historyList'].forEach(id => {
    $(id).addEventListener('click', onListClick);
    $(id).addEventListener('toggle', onDayToggle, true); // toggle doesn't bubble
  });
  $('historyFilter').addEventListener('input', renderHistory);
  $('entrySets').addEventListener('click', onEntrySetsClick);
  $('entryAddSet').addEventListener('click', () => {
    const last = $('entrySets').lastElementChild;
    entrySetRow(last ? { weight: last.querySelector('.weight-input').value, working: entryRowWorking(last) } : {});
  });
  $('entrySave').addEventListener('click', saveEntryEditor);
  $('entryCancel').addEventListener('click', () => $('entryDialog').close());
  $('entryDelete').addEventListener('click', deleteEntryFromEditor);
}
