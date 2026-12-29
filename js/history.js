// History: exercises grouped into day workouts, plus the dialog for editing
// a past entry (also opened from the Workout screen's day list).
import { muscleRegion } from './config.js';
import { $, exKey, escapeHtml, sortNewest, weekday, shortDate, isDateStr, convertWeight, round1 } from './util.js';
import { workouts, setWorkouts, saveWorkouts } from './store.js';
import { profileFor, exerciseIndex, exrxLink, suggestionPool, canonicalName, typeOf, perSide } from './exercises.js';
import { toast, closeOnBackdrop, swipeDown } from './ui.js';
import { entryKind, formatSet } from './analysis.js';
import { cleanExtras } from './records.js';
import { typeName, typeOn } from './split.js';
import { averageRest, clock, timeSpent, timeText } from './timing.js';

const openDays = new Set(); // dates of expanded day cards, kept across re-renders
const PAGE = 60;            // days shown before "Show older workouts"
let limit = PAGE;

function groupByDay(list) {
  const days = new Map();
  [...list].sort(sortNewest).forEach(w => {
    if (!days.has(w.date)) days.set(w.date, []);
    days.get(w.date).push(w);
  });
  // Within a day, list exercises in the order they were done.
  return [...days].map(([date, items]) => ({ date, items: items.reverse() }));
}

// "Monday - Push · Chest", from your training split. Otherwise, or on a mixed
// day, "Monday - Legs": the body region trained as a primary muscle by the most
// exercises that day (ties go to whichever came first). None → just the weekday.
function dayTitle(date, items) {
  const type = typeOn(date);
  if (type) return `${weekday(date)} - ${typeName(type)}`;
  const counts = new Map();
  items.forEach(w => new Set((profileFor(w.exercise)?.primary || []).map(muscleRegion))
    .forEach(r => counts.set(r, (counts.get(r) || 0) + 1)));
  let top = '', best = 0;
  counts.forEach((n, r) => { if (n > best) { top = r; best = n; } });
  return top ? `${weekday(date)} - ${top}` : weekday(date);
}

// "9 min · 2:10 average rest"
function entryTime(w) {
  const t = timeSpent([w]), rest = averageRest(w.sets);
  return [t && `${Math.max(1, Math.round(t.total / 60))} min`, rest && `${clock(rest)} average rest`].filter(Boolean).join(' · ');
}
function entryHtml(w, name) {
  const sets = w.sets.map(s => `<span class="set-chip${s.working ? ' w' : ''}">${escapeHtml(formatSet(s, entryKind(w), !!w.side))}</span>`).join('');
  const badges = (w.isDeload ? '<span class="badge">Deload</span>' : '') + (w.sore ? '<span class="badge warn">Sore</span>' : '');
  const id = escapeHtml(w.id), label = escapeHtml(name);
  return `<div class="entry">
    <div class="entry-head"><strong>${exrxLink(name)}</strong>${badges}
      <span class="entry-actions">
        <button class="entry-btn" type="button" data-edit="${id}" aria-label="Edit ${label} entry">Edit</button>
        <button class="entry-btn danger" type="button" data-delete="${id}" aria-label="Delete ${label} entry"><svg class="icon"><use href="#i-x"/></svg></button>
      </span></div>
    <div class="entry-sets">${sets}<span class="meta">${escapeHtml(w.unit || 'lbs')}</span></div>
    ${entryTime(w) ? `<p class="entry-time">${entryTime(w)}</p>` : ''}
    ${w.note ? `<p class="entry-note-text">${escapeHtml(w.note)}</p>` : ''}
  </div>`;
}

const dayTime = items => { const t = timeText(timeSpent(items)); return t ? `<p class="entry-time">${t}</p>` : ''; };
const noteCount = items => { const n = items.filter(w => w.note).length; return `${n} ${n === 1 ? 'note' : 'notes'}`; };

// Every note for one day, each under the exercise it was written for.
// extra: notes not saved yet (the exercise being logged), as { name, note }.
export function openDayNotes(date, extra = []) {
  const names = new Map(exerciseIndex().map(e => [e.key, e.name]));
  const list = [...[...workouts].filter(w => w.date === date && w.note).sort(sortNewest).reverse()
    .map(w => ({ name: names.get(exKey(w.exercise)) || w.exercise, note: w.note })), ...extra.filter(x => x.note)];
  $('dayNotesTitle').textContent = `Notes · ${shortDate(date)}`;
  $('dayNotesList').innerHTML = list.map(x => `<div class="day-note"><strong>${escapeHtml(x.name)}</strong><p>${escapeHtml(x.note)}</p></div>`).join('')
    || '<p class="empty">No notes on this day.</p>';
  $('dayNotesSheet').showModal();
}

function renderDays(el, days, emptyText) {
  // Show every entry under its current spelling, whatever case it was saved in.
  const names = new Map(exerciseIndex().map(e => [e.key, e.name]));
  const nameOf = w => names.get(exKey(w.exercise)) || w.exercise;
  el.innerHTML = !days.length ? `<div class="empty">${emptyText}</div>` : days.map(({ date, items }) => `
    <details class="day" data-date="${escapeHtml(date)}"${openDays.has(date) ? ' open' : ''}>
      <summary>
        <div class="day-head"><strong>${escapeHtml(dayTitle(date, items))}</strong><span class="day-date">${escapeHtml(shortDate(date))}</span><svg class="icon chevron"><use href="#i-chevron"/></svg></div>
        <div class="day-list">${[...new Set(items.map(nameOf))].map(escapeHtml).join(' · ')}</div>
      </summary>
      <div class="day-body">${dayTime(items)}${items.some(w => w.note) ? `<button type="button" class="note-link" data-notes="${escapeHtml(date)}"><svg class="icon"><use href="#i-note"/></svg>${noteCount(items)}</button>` : ''}${items.map(w => entryHtml(w, nameOf(w))).join('')}</div>
    </details>`).join('');
}

export function renderHistory() {
  const q = exKey($('historyFilter').value), all = groupByDay(workouts);
  $('historySub').textContent = all.length ? `${all.length} ${all.length === 1 ? 'workout' : 'workouts'} logged` : 'Your workouts, day by day';
  const shown = all.filter(d => !q || d.items.some(w => exKey(w.exercise).includes(q)));
  renderDays($('historyList'), shown.slice(0, limit), workouts.length ? 'No matching workouts.' : 'Nothing logged yet.');
  if (shown.length > limit) {
    $('historyList').insertAdjacentHTML('beforeend', `<button type="button" class="btn ghost block" data-older>Show older workouts (${shown.length - limit})</button>`);
  }
}

// Edit / delete buttons and open/closed days.
function onListClick(e) {
  if (e.target.closest('[data-older]')) { limit += PAGE; return renderHistory(); }
  const edit = e.target.closest('[data-edit]'), del = e.target.closest('[data-delete]'), notes = e.target.closest('[data-notes]');
  if (notes) return openDayNotes(notes.dataset.notes);
  if (edit) openEntryEditor(edit.dataset.edit);
  if (del && confirm('Delete this exercise entry?')) {
    setWorkouts(workouts.filter(w => w.id !== del.dataset.delete));
    saveWorkouts();
  }
}
function onDayToggle(e) {
  const d = e.target;
  if (!d.matches?.('details.day')) return;
  if (d.open) openDays.add(d.dataset.date); else openDays.delete(d.dataset.date);
}

/* ---------- Editing a past entry ---------- */
let editingKind = 'weight';   // how the entry being edited is measured
let editingSide = false;
let editingId = '';

function entrySetRow(s = {}) {
  const row = document.createElement('div');
  row.className = 'entry-set';
  row.extras = cleanExtras(s);         // kept with the set when it's edited
  row.innerHTML = `<span class="setnum"></span>
    <input class="weight-input" type="number" ${editingKind === 'bodyweight' ? '' : 'min="0" '}step="any" inputmode="decimal" aria-label="${editingKind === 'weight' ? 'Weight' : 'Added weight'}" placeholder="${editingKind === 'weight' ? 'weight' : '+ kg/lb'}" value="${escapeHtml(s.weight ?? '')}">
    <input class="reps-input" type="number" min="0" step="1" inputmode="numeric" aria-label="${editingKind === 'time' ? 'Seconds' : 'Reps'}" placeholder="${editingKind === 'time' ? 'secs' : 'reps'}" value="${escapeHtml(s.reps ?? '')}">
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

export function openEntryEditor(id) {
  const w = workouts.find(x => x.id === id);
  if (!w) return;
  editingId = id;
  editingKind = entryKind(w);
  editingSide = !!w.side;
  labelSets();
  $('entryName').value = canonicalName(w.exercise);
  $('entryNames').innerHTML = suggestionPool().map(e => `<option value="${escapeHtml(e.name)}"></option>`).join('');
  $('entryDate').value = w.date;
  $('entryUnit').value = w.unit === 'kg' ? 'kg' : 'lbs';
  $('entrySore').checked = !!w.sore;
  $('entryNote').value = w.note || '';
  $('entryDeload').checked = !!w.isDeload;
  $('entrySets').innerHTML = '';
  (w.sets?.length ? w.sets : [{}]).forEach(entrySetRow);
  $('entryDialog').showModal();
}

function labelSets() {
  $('entrySetsLabel').textContent = { weight: 'Sets (weight × reps)', bodyweight: 'Sets (added weight × reps; 0 = bodyweight)', time: 'Sets (added weight · seconds held)' }[editingKind];
}
// Moving an entry to another exercise measures it the way that one is.
function onEntryNameChange() {
  const w = workouts.find(x => x.id === editingId), name = $('entryName').value;
  if (!w) return;
  const same = exKey(name) === exKey(w.exercise), known = profileFor(name);
  editingKind = same || !known ? entryKind(w) : typeOf(name);
  editingSide = same || !known ? !!w.side : perSide(name);
  const rows = [...$('entrySets').children].map(r => ({ weight: r.querySelector('.weight-input').value, reps: r.querySelector('.reps-input').value, working: entryRowWorking(r), ...r.extras }));
  $('entrySets').innerHTML = '';
  rows.forEach(entrySetRow);
  labelSets();
}

function saveEntryEditor() {
  const w = workouts.find(x => x.id === editingId);
  if (!w) return $('entryDialog').close();
  const typed = $('entryName').value.trim(), date = $('entryDate').value;
  const sets = [...$('entrySets').children].map(r => ({
    weight: Number(r.querySelector('.weight-input').value),
    reps: Number(r.querySelector('.reps-input').value),
    working: entryRowWorking(r), ...r.extras,
  })).filter(s => Number.isFinite(s.weight) && (editingKind === 'bodyweight' || s.weight >= 0) && Number.isFinite(s.reps) && s.reps > 0);
  if (!typed) return alert('Enter an exercise name.');
  if (!isDateStr(date)) return alert('Pick a date.');
  if (!sets.length) return alert('Keep at least one set with reps, or delete the entry instead.');
  const newUnit = $('entryUnit').value;
  // Another exercise or unit: the targets no longer apply. Another day: nor does the day's plan.
  if (exKey(typed) !== exKey(w.exercise) || newUnit !== (w.unit || 'lbs')) sets.forEach(s => { delete s.goal; });
  if (date !== w.date) delete w.day;
  // The bodyweight saved with it was right in the old unit: same weight, new unit.
  if (Number(w.bodyweight) > 0) w.bodyweight = round1(convertWeight(Number(w.bodyweight), w.unit || 'lbs', newUnit));
  if (editingKind === 'weight') delete w.kind; else w.kind = editingKind;
  if (editingSide) w.side = true; else delete w.side;
  Object.assign(w, {
    exercise: canonicalName(typed), date, unit: newUnit, sets,
    sore: $('entrySore').checked, isDeload: $('entryDeload').checked,
    note: $('entryNote').value.trim(),
  });
  if (!saveWorkouts()) return;         // the dialog stays open with your changes
  $('entryDialog').close();
  toast('Entry updated');
}

function deleteEntryFromEditor() {
  if (!confirm('Delete this entry? This can\'t be undone.')) return;
  setWorkouts(workouts.filter(w => w.id !== editingId));
  $('entryDialog').close();
  if (saveWorkouts()) toast('Entry deleted');
}

export function initHistory() {
  $('dayNotesClose').addEventListener('click', () => $('dayNotesSheet').close());
  closeOnBackdrop($('dayNotesSheet'));
  swipeDown($('dayNotesSheet'), () => $('dayNotesSheet').close(), () => $('dayNotesList').scrollTop <= 0);
  $('historyList').addEventListener('click', onListClick);
  $('historyList').addEventListener('toggle', onDayToggle, true); // toggle doesn't bubble
  $('historyFilter').addEventListener('input', () => { limit = PAGE; renderHistory(); });
  $('entryName').addEventListener('change', onEntryNameChange);
  $('entrySets').addEventListener('click', onEntrySetsClick);
  $('entryAddSet').addEventListener('click', () => {
    const last = $('entrySets').lastElementChild;
    entrySetRow(last ? { weight: last.querySelector('.weight-input').value, working: entryRowWorking(last) } : {});
  });
  $('entrySave').addEventListener('click', saveEntryEditor);
  $('entryCancel').addEventListener('click', () => $('entryDialog').close());
  $('entryDelete').addEventListener('click', deleteEntryFromEditor);
}
