// The exercise picker sheet: the day's plan, recent, then the library. Filter by
// body region, search by name or muscle; anything else typed becomes new.
import { muscleRegion } from './config.js';
import { $, exKey, escapeHtml } from './util.js';
import { profileFor, muscleSummary, matchesSearch, exerciseIndex, latestRegular, suggestionPool } from './exercises.js';
import { entryTopText } from './analysis.js';
import { dayPlan } from './suggest.js';
import { typeName } from './split.js';
import { closeOnBackdrop, swipeDown } from './ui.js';

const REGIONS = ['All', 'Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Abs'];
let region = 'All';
// Why it was opened: mode 'add' or 'partner' (for a superset), the exercise
// already open, the day, and what's being logged as [{ name, sets }].
let ctx = { mode: 'add', open: '', date: '', slots: [] };
let onChoose = null;

function lastBest(name) {
  const last = latestRegular(name);
  return last ? entryTopText(last) : '';
}
function pickRow(name, sub = muscleSummary(profileFor(name)), cls = '') {
  const best = cls ? '' : lastBest(name);
  return `<button type="button" class="pick${cls}" data-pick="${escapeHtml(name)}">
    <span class="pick-main"><span>${escapeHtml(name)}</span>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>${best ? `<span class="pick-best">${best}</span>` : ''}</button>`;
}
const inRegion = name => region === 'All' || (profileFor(name)?.primary || []).some(m => muscleRegion(m) === region);

// The day's plan, or the best three for the body region being browsed.
function planHtml() {
  const all = region === 'All', plan = dayPlan(ctx.date, { open: ctx.slots, ...(all ? {} : { only: inRegion, more: 3 }) });
  const title = !all ? 'Best for today' : `${plan.extra ? 'If you want more' : 'Up next'}${plan.type ? ` · ${escapeHtml(typeName(plan.type))}` : ''}`;
  return { names: plan.items.map(x => exKey(x.name)),
    html: plan.items.length ? `<h3>${title}</h3>${plan.items.map((x, i) => pickRow(x.name, x.why, i ? ' planned' : ' suggest')).join('')}` : '' };
}

function renderPicker() {
  $('regionChips').innerHTML = REGIONS.map(r => `<button type="button" class="chip${r === region ? ' on' : ''}" data-region="${r}" aria-pressed="${r === region}">${r}</button>`).join('');
  const typed = $('exerciseSearch').value.trim(), q = exKey(typed), pool = suggestionPool().filter(e => inRegion(e.name));
  let html = '';
  if (!q) {
    const plan = planHtml(), shown = new Set(plan.names);
    const recent = exerciseIndex().filter(e => inRegion(e.name) && !shown.has(e.key)).slice(0, 6);
    const rest = pool.filter(e => !recent.some(r => r.key === e.key) && !shown.has(e.key)).sort((a, b) => a.name.localeCompare(b.name));
    html = plan.html + (recent.length ? `<h3>Recent</h3>${recent.map(e => pickRow(e.name)).join('')}` : '') +
      `<h3>${region === 'All' ? 'All exercises' : region}</h3>${rest.map(e => pickRow(e.name)).join('')}`;
  } else {
    const byName = pool.filter(e => e.key.includes(q));
    const byMuscle = pool.filter(e => !e.key.includes(q) && matchesSearch(e.name, q));
    const matches = [...byName.filter(e => e.key.startsWith(q)), ...byName.filter(e => !e.key.startsWith(q)), ...byMuscle];
    // Offer the typed name as a new exercise: first if nothing matches, else last.
    const add = suggestionPool().some(e => e.key === q) ? '' : pickRow(typed, 'New exercise', ' new');
    html = matches.length ? matches.map(e => pickRow(e.name)).join('') + add : add;
  }
  $('pickerList').innerHTML = html;
}

export function openPicker({ mode = 'add', open = '', date, slots = [] }) {
  ctx = { mode, open, date, slots };
  $('pickerTitle').textContent = mode === 'partner' ? `Superset with ${open}` : 'Add exercise';
  $('pickerDialog').classList.remove('searching');
  $('exerciseSearch').value = '';
  region = 'All';
  renderPicker();
  $('pickerDialog').showModal();
  $('pickerList').scrollTop = 0;
}
export const closePicker = () => $('pickerDialog').close();

// choose(name, mode) runs when an exercise is tapped; it closes the picker.
export function initPicker(choose) {
  onChoose = name => choose(name, ctx.mode);
  $('exerciseSearch').addEventListener('input', renderPicker);
  // While typing, the search box moves to the top and the sheet shrinks to the
  // space above the keyboard, so the best matches stay in view.
  const vv = window.visualViewport, picker = $('pickerDialog');
  const fitViewport = () => {
    if (!vv) return;
    picker.style.setProperty('--vvh', `${vv.height}px`);
    picker.style.setProperty('--vvt', `${vv.offsetTop}px`);
  };
  vv?.addEventListener('resize', fitViewport);
  vv?.addEventListener('scroll', fitViewport);
  $('exerciseSearch').addEventListener('focus', () => { fitViewport(); picker.classList.add('searching'); $('pickerList').scrollTop = 0; });
  $('exerciseSearch').addEventListener('blur', () => { if (!$('exerciseSearch').value.trim()) picker.classList.remove('searching'); });
  $('exerciseSearch').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = $('pickerList').querySelector('[data-pick]');
    if (first) onChoose(first.dataset.pick);
  });
  $('regionChips').addEventListener('click', e => {
    const b = e.target.closest('[data-region]');
    if (b) { region = b.dataset.region; renderPicker(); }
  });
  $('pickerList').addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (b) onChoose(b.dataset.pick);
  });
  $('pickerClose').addEventListener('click', closePicker);
  // Pull the picker down to close it, but only from the top of the list, so
  // scrolling the list (and the search row at the bottom) still works.
  swipeDown($('pickerDialog'), () => $('pickerDialog').close(),
    e => !e.target.closest('.sheet-bottom') && (!e.target.closest('#pickerList') || $('pickerList').scrollTop <= 0));
  closeOnBackdrop($('pickerDialog'));
}
