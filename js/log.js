// Logging an exercise one set at a time (weight ruler, reps ±, overload hints,
// guidance), supersets, the details sheet, drafts and saving. Today, the rest
// timer, timed holds and the exercise picker live in their own files.
import { STORAGE, MUSCLES, UNITS, muscleLabel } from './config.js';
import {
  $, exKey, escapeHtml, convertWeight, formatWeight, round1, roundTo, stepBy, plural, newId, num,
  localDateStr, shortDate, isDateStr, cap,
} from './util.js';
import { workouts, settings, unit, saveWorkouts, saveSettings } from './store.js';
import { profileFor, hasMuscles, primaryOf, muscleSummary, exrxUrl, canonicalName, typeOf, perSide } from './exercises.js';
import {
  bestEstimate, entryBest, addVolume, weeklyVolume, recentBest, positionNow, isLater,
  setScore, formatSet, formatScore, entryTop, entryKind, bodyweightIn, hasBodyweight, regularSessions,
} from './analysis.js';
import { analyzeMuscles, needsDeload } from './recovery.js';
import { dayPlan } from './suggest.js';
import { dayStamp, workingSets } from './split.js';
import { planNext, deloadSets, easierWeight, gridOf, stepOf, inUnit } from './plan.js';
import { timeSets, isLive, clock } from './timing.js';
import { openEntryEditor, openDayNotes } from './history.js';
import { toast, celebrate, progressBar, closeOnBackdrop, swipeDown, tick, fitInput as fit } from './ui.js';
import { rest, startTimer, restoreTimer, tickRest, syncPill, adjustRest, endRest } from './rest.js';
import { hold, stopHold, hideOver, initHold } from './hold.js';
import { openPicker as showPicker, closePicker, initPicker } from './picker.js';
import { chosenDate, showDate, markActive, wasActiveAt, rollDate, renderToday as drawToday, initToday } from './today.js';

const icon = id => `<svg class="icon"><use href="#i-${id}"/></svg>`;
const TICK = 11;                       // px per weight step on the ruler

// The exercise being logged ('' = none). Sets: { weight, reps, working, done,
// touched }, plus goal and plan (what was suggested, and why) and from / at
// (when it was started and logged).
let exName = '';
let exDate = '';                       // the day the open exercise is logged on
let sets = [];
let draftUnit = unit();                // the unit the open sets' weights are in
let active = 0;                        // the set shown in the big editor
let isDeload = false;
let sore = false;
let note = '';                         // free-text note saved with the entry
let deloadDismissed = '';
let edited = false;                    // changed by hand since it was loaded
let draftId = newId();                 // becomes the saved entry's id
let lastSaveAt = 0;
let recentCelebrated = false;           // the small "recent best" celebration, once per exercise
let kind = 'weight';                   // weight | bodyweight | time (see analysis.js)
let side = false;                      // sets are per side
let startedAt = '';                    // when it was opened: what was done before it, and time spent
let base = { id: '', match: false };   // the session the plan builds on; match: a fair comparison
let ease = null;                       // after a missed set: { from, to }, a lighter weight for the rest
let bwPromptHidden = false;            // "Not now" on the bodyweight question, until the app reopens
// Superset: the other exercise's whole logging state, swapped in and out.
// lead = the exercise the round starts with; rest comes after the other one.
let superset = null;                   // { other: slot, lead: key }
let mode = 'today';                    // today | log | rest

export const isLogging = () => !!exName;

const slot = () => ({ exName, sets, active, isDeload, sore, note, deloadDismissed, edited, draftId, recentCelebrated, kind, side, startedAt, base, ease });
function applySlot(o) {
  ({ exName, sets, active, isDeload, sore, note, deloadDismissed, edited, draftId, recentCelebrated, kind, side, startedAt, base, ease } = o);
}
// Both open exercises (the one on screen first).
const openSlots = () => (exName ? [slot(), ...(superset ? [superset.other] : [])] : []);
// Logged sets of an open exercise. One you've since emptied doesn't count.
const loggedSets = o => o.sets.filter(s => s.done && usable(s, o.kind));
const loggedCount = o => loggedSets(o).length;
const workingDone = o => loggedSets(o).filter(s => s.working).length;
function swapSlots() {
  if (!superset) return;
  if (hold.phase) stopHold(true);
  hideOver();
  const cur = slot();
  applySlot(superset.other);
  superset.other = cur;
}
const feel = () => tick({ haptics: settings.haptics, sound: settings.clickSound });
// What the Today screen shows about the open exercise.
const openState = () => ({ name: exName, date: exDate, active, slots: openSlots(), unit: draftUnit });
const renderToday = () => drawToday(openState());

/* =====================================================================
   Helpers
   ===================================================================== */
// Added weight left blank on a bodyweight exercise or hold means none (0).
const weightOf = (s, k) => (s.weight === '' && k !== 'weight' ? 0 : num(s.weight));
const usable = (s, k) => Number.isFinite(weightOf(s, k)) && (k === 'bodyweight' || weightOf(s, k) >= 0) && num(s.reps) > 0 && Number.isFinite(num(s.reps));
const wNum = s => weightOf(s, kind);
const valid = s => usable(s, kind);
const clean = s => ({ weight: wNum(s), reps: num(s.reps), working: !!s.working });
const bw = () => bodyweightIn(unit());
const score = (w, r) => setScore(w, r, kind, bw());
const fmt = s => formatSet(s, kind, side);
const repStep = () => (kind === 'time' ? 5 : 1);
const exStep = () => stepOf(exName), exOrigin = () => gridOf(exName).origin;
// Logged sets as they're saved, with their timing and what was asked for (unless
// that was only a guess, or a deload).
function doneSets() {
  const times = timeSets(sets, kind, side);
  return sets.map((s, i) => (s.done && valid(s) ? { ...clean(s), ...times[i], ...(s.goal && base.match && !isDeload ? { goal: s.goal } : {}) } : null)).filter(Boolean);
}
const shortUnit = () => (unit() === 'lbs' ? 'lb' : 'kg');

// The earlier session this one is compared with set by set (null if there's no fair one).
const lastSession = () => (base.match && workouts.find(w => w.id === base.id)) || null;
// The last session's set i, to compare with.
function priorSet(last, i) {
  const p = last?.sets[i];
  return p ? { weight: inUnit(p.weight, last.unit || 'lbs', exStep() / 10), reps: Number(p.reps), rest: p.rest } : null;
}

function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  $('todayScreen').classList.toggle('hidden', m !== 'today');
  $('logScreen').classList.toggle('hidden', m !== 'log');
  $('restScreen').classList.toggle('hidden', m !== 'rest');
  syncPill();
  window.scrollTo({ top: 0 });
}

/* =====================================================================
   Overload: compare today with your recent best (Settings → Training) at a
   similar point in a workout (see "Comparable sessions" in analysis.js).
   ===================================================================== */
const position = () => positionNow(exName, exDate, startedAt);
const baseline = () => {
  const best = isDeload || !exName ? null : recentBest(exName, exDate, position(), null, unit(), kind);
  return best?.kind === 'other' ? null : best;      // only fair comparisons
};
// How the bar to beat is described, and its best set ("185 × 8").
function describe(best) {
  if (!best) return null;
  const wk = `${settings.recentWeeks}-week best`, pos = position(), when = pos.again ? ' as a repeat' : isLater(pos) ? ' after other work' : ' (fresh)';
  const e = best.entry, top = entryTop(e), old = best.kind === 'last';
  const w = top ? inUnit(top.weight, e.unit || 'lbs', exStep() / 10) : null;
  return { phrase: old ? 'last time' : `your ${wk}${when}`, short: old ? 'Last time' : wk[0].toUpperCase() + wk.slice(1), set: top ? formatSet({ weight: w, reps: top.reps }, entryKind(e), !!e.side) : '' };
}
// Today's best estimate (logged sets + the one being edited), the bar to
// beat, and whether one tap on weight + or reps + would beat it.
function overload() {
  const step = exStep(), a = sets[active];
  const counted = sets.filter((s, i) => (s.done || i === active) && valid(s)).map(clean);
  const logged = bestEstimate(sets.filter(s => s.done && valid(s)).map(clean), kind, bw());
  const current = bestEstimate(counted, kind, bw());
  const best = baseline();
  const target = best ? best.value : null;
  const ahead = target !== null && current !== null && current > target + 1e-9;
  const w = a ? wNum(a) : NaN, r = num(a?.reps);
  const heavier = Number.isFinite(w) ? stepBy(w, 1, step, exOrigin()) : w;   // where one tap on + lands
  const can = target !== null && !ahead && r > 0 && Number.isFinite(w) && (kind !== 'weight' || w > 0);
  return {
    current, target, ahead, about: describe(best),
    did: target !== null && logged !== null && logged > target + 1e-9,   // already, not just if this set works out
    weight: can && score(heavier, r) > target,
    more: round1(heavier - w),
    reps: can && score(w, r + repStep()) > target,
  };
}

/* =====================================================================
   Logging screen
   ===================================================================== */
function renderSetList() {
  const last = isDeload ? null : lastSession();
  // One compact row, so weight, reps and Log set stay on screen together.
  $('setList').innerHTML = sets.map((s, i) => {
    const prior = priorSet(last, i);
    const better = s.done && prior && valid(s) && score(wNum(s), num(s.reps)) > (score(prior.weight, prior.reps) || 0) + 1e-9;
    const value = s.weight === '' && kind === 'weight' ? `— × ${s.reps === '' ? '—' : s.reps}`
      : fmt({ weight: wNum(s) || 0, reps: s.reps === '' ? '—' : s.reps });
    // "225 × 5" on two lines; the "/ side" part only fits in the label below.
    const [top, reps] = value.replace(' / side', '').split(/ (?=×)| · /);
    const mark = s.done ? (better ? `<i class="set-up">${icon('up')}</i>` : icon('check')) : '';
    return `<button type="button" class="set-row${s.done ? ' done' : ''}${i === active ? ' active' : ''}${s.working ? '' : ' warm'}" data-sel="${i}"
      aria-label="Set ${i + 1}: ${value}${s.working ? '' : ', warm-up'}${s.done ? `, logged${better ? ', beat last time' : ''}` : ''}"${i === active ? ' aria-current="true"' : ''}>
      <span class="set-n">${s.working ? i + 1 : 'W'}${mark}</span><span class="set-v">${top.replace('BW ', '')}</span><span class="set-r">${reps || '&nbsp;'}</span></button>`;
  }).join('');
  $('removeSet').classList.toggle('hidden', sets.length < 2);
  $('removeSet').setAttribute('aria-label', `Remove set ${active + 1}`);
  const list = $('setList'), on = list.querySelector('.active');
  if (on) list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;   // with many sets the row scrolls
}

// The two dials: weight (one tick per weight step, a label every 4) and
// reps / seconds (one tick per rep or second, a label every 5).
const DIALS = {
  weight: { ruler: 'ruler', track: 'rulerTrack', step: () => exStep(), origin: () => exOrigin(), every: 4, min: () => (kind === 'bodyweight' ? -Math.floor(bw()) : 0), field: 'weight', input: 'weightInput' },
  reps: { ruler: 'repsRuler', track: 'repsTrack', step: () => 1, origin: () => 0, every: 5, min: () => 0, field: 'reps', input: 'repsInput' },
};
function drawDial(d, value) {
  const step = d.step(), v = Number(value) || 0, origin = d.origin(), base = origin + roundTo(v - origin, step), ticks = [], min = d.min();
  for (let i = -16; i <= 16; i++) {
    const tv = base + i * step;
    if (tv < min) continue;
    const at = (tv - origin) / (step * d.every), major = Math.abs(Math.round(at) - at) < 1e-9;
    const x = (i - (v - base) / step) * TICK;
    ticks.push(`<span class="tick${major ? ' major' : ''}" style="--x:${x}px">${major && i ? `<b>${round1(tv)}</b>` : ''}</span>`);
  }
  $(d.track).innerHTML = ticks.join('');
  $(d.ruler).setAttribute('aria-valuenow', String(v));
}
const renderRuler = value => drawDial(DIALS.weight, value);

function renderEditor({ keepInputs = false } = {}) {
  const s = sets[active];
  $('editorLabel').textContent = kind === 'weight' ? `SET ${active + 1} · WEIGHT` : `SET ${active + 1} · ADDED WEIGHT${kind === 'bodyweight' ? ' (0 = BODYWEIGHT)' : ''}`;
  $('repsLabel').textContent = `${kind === 'time' ? 'SECONDS' : 'REPS'}${side ? ' / SIDE' : ''}`;
  $('weightInput').min = kind === 'bodyweight' ? String(-Math.floor(bw())) : '0';
  $('holdBtn').classList.toggle('hidden', kind !== 'time');
  document.querySelectorAll('[data-nudge="reps"]').forEach(b => {
    b.setAttribute('aria-label', kind === 'time' ? `${b.dataset.dir === '1' ? 'Add' : 'Remove'} 5 seconds` : b.dataset.dir === '1' ? 'One more rep' : 'One fewer rep');
  });
  if (!keepInputs) {
    $('weightInput').value = s.weight;
    $('repsInput').value = s.reps;
  }
  $('weightInput').step = 'any';
  fit($('weightInput')); fit($('repsInput'));
  $('unitLabel').textContent = shortUnit();
  document.querySelectorAll('[data-nudge="weight"]').forEach(b => {
    b.setAttribute('aria-label', `${b.dataset.dir === '1' ? 'Add' : 'Remove'} ${exStep()} ${unit()}`);
  });
  $('workingToggle').setAttribute('aria-pressed', String(!!s.working));
  $('soreToggle').setAttribute('aria-pressed', String(sore));
  $('logMore').classList.toggle('has-note', !!note);
  renderRuler(s.weight);
  if (!hold.phase) drawDial(DIALS.reps, s.reps);
  $('repsRuler').setAttribute('aria-label', `${kind === 'time' ? 'Seconds' : 'Reps'}, drag to change`);
  $('logSetLabel').textContent = s.done ? `Update set ${active + 1}` : `Log set ${active + 1}`;
  const logged = openSlots().reduce((n, o) => n + loggedCount(o), 0);
  $('finishExercise').classList.toggle('hidden', !logged);
  renderFinishLabels();
  $('ssSwap').classList.toggle('hidden', !superset);
  if (superset) {
    $('ssName').textContent = superset.other.exName;
    $('ssSwap').setAttribute('aria-label', `Superset: switch to ${superset.other.exName}`);
  }
}
// "Finish · 3 sets" (or "Finish both · 3 + 2 sets" in a superset), on the
// logging screen and the rest timer. Screen readers hear the exercise too.
function renderFinishLabels() {
  const name = superset ? 'Finish both' : `Finish ${exName}`;
  const count = superset ? `${loggedCount(slot())} + ${loggedCount(superset.other)} sets` : plural(loggedCount(slot()), 'set');
  const short = superset ? name : 'Finish';
  $('finishName').textContent = short;
  $('finishCount').textContent = count;
  $('restFinish').querySelector('.finish-name').textContent = short;
  $('restFinish').querySelector('small').textContent = count;
  $('finishExercise').setAttribute('aria-label', `${name}, ${count}`);
  $('restFinish').setAttribute('aria-label', `${name}, ${count}`);
}

// Estimate, PR colours, glowing + buttons and the hint under the sets.
function renderHints() {
  const u = unit(), o = overload(), s = sets[active];
  const fs = v => formatScore(v, kind, u);
  // Means nothing until a working set is on screen or logged.
  $('liveEstimate').classList.toggle('hidden', !settings.showEstimate || !(s.working || sets.some(x => x.done && x.working)));
  $('estLabel').textContent = kind === 'time' ? 'Best hold' : 'Est. 1RM';
  $('liveEstimateValue').textContent = fs(o.current);
  $('liveEstimateStatus').textContent =
    o.target === null ? (kind === 'weight' ? (num(s.reps) > 12 ? 'rough above 12 reps' : '')
      : kind === 'bodyweight' ? `${hasBodyweight() ? 'with' : 'assumes'} ${formatWeight(bw(), u)} bodyweight` : '')
    : o.ahead ? `↑ ${fs(o.current - o.target)} over ${o.about.short.toLowerCase()}`
    : o.current !== null && Math.abs(o.current - o.target) < 1e-9 ? `Matching ${o.about.phrase}`
    : `${o.about.short} ${fs(o.target)}`;
  $('liveEstimateStatus').classList.toggle('good', o.ahead);

  $('weightPlus').classList.toggle('encourage', o.weight);
  $('repsPlus').classList.toggle('encourage', o.reps);

  // Gold within 3% of your best-ever estimate, teal above it (sets you changed only).
  const best = Math.max(0, ...regularSessions(exKey(exName), kind).map(w => entryBest(w) || 0));
  const est = s.touched && valid(s) ? score(wNum(s), num(s.reps)) : null;
  const pr = best > 0 && est !== null && est > best + 1e-6, near = best > 0 && est !== null && est >= best * 0.97 && !pr;
  ['weightInput', 'repsInput'].forEach(id => { $(id).classList.toggle('new-pr', pr); $(id).classList.toggle('near-pr', near); });

  const chip = $('overloadChip'), about = o.about, bar = about && `${cap(about.phrase)}: ${about.set}.`;
  // An untouched planned set says what the plan is and why.
  const text = s.plan && !s.done && !s.touched && !isDeload ? s.plan
    : !about ? ''
    : o.did ? `Ahead of ${about.phrase}. Nice work.`
    : o.ahead ? `${bar} This set beats it.`
    : o.reps ? `${bar} ${kind === 'time' ? '5 more seconds' : 'One more rep'} beats it.`
    : o.weight ? `${bar} +${o.more} ${shortUnit()} beats it.`
    : bar;
  chip.innerHTML = text ? `${icon(o.ahead || o.reps || o.weight ? 'up' : 'cal')}<span>${escapeHtml(text)}</span>` : '';
  chip.classList.toggle('hidden', !text);
  renderEase();
}
// "Lower the rest to 175", after a set that fell short.
function renderEase() {
  document.querySelectorAll('[data-ease]').forEach(b => {
    b.classList.toggle('hidden', !ease);
    b.textContent = ease ? `${ease.short} reps short. Lower the rest to ${round1(ease.to)} ${shortUnit()}?` : '';
  });
}
const easeSets = from => sets.filter(s => !s.done && !s.touched && wNum(s) === from);
function applyEase() {
  if (!ease) return;
  const { from, to } = ease;
  easeSets(from).forEach(s => { s.weight = String(to); s.goal = null; s.plan = `Lowered from ${round1(from)} so the reps stay on target.`; });
  ease = null;
  edited = true;
  renderLog();
  renderRestNext();
  saveDraft();
  toast(`Remaining sets lowered to ${round1(to)} ${shortUnit()}`);
}

// Deload prompt and progression tip, based on how each of the exercise's
// primary muscles is doing across all of their exercises.
function renderGuidance() {
  const prompt = $('deloadPrompt'), tip = $('progressTip');
  const muscles = primaryOf(exName);
  const analyses = analyzeMuscles(muscles);
  const needDeload = analyses.filter(a => a.deloadReason).map(a => `${a.label}: ${a.deloadReason}`);
  if (!muscles.length && needsDeload(exName)) needDeload.push('sore two sessions in a row');
  const during = analyses.filter(a => a.deloading && a.deloading <= exDate).map(a => `${a.label} is on a deload since ${shortDate(a.deloading)}`);
  const showPrompt = !isDeload && (needDeload.length || during.length) && deloadDismissed !== exKey(exName);
  prompt.classList.toggle('hidden', !showPrompt);
  prompt.innerHTML = !showPrompt ? '' : `<strong>${escapeHtml([...needDeload, ...during].join(' · '))}.</strong> ${needDeload.length ? 'Consider a deload today' : 'Keep this one light too'}: half the sets, a bit lighter.
    
    <div class="actions">
      <button type="button" class="btn ghost" id="skipDeload" data-deload="skip">Not now</button>
      <button type="button" class="btn primary" id="startDeload" data-deload="start">Start deload</button>
    </div>`;

  const tips = isDeload ? [] : analyses.filter(a => a.stagnant && !a.deloadReason && !a.deloading).map(a => {
    if (a.fatigue) return `<strong>${a.label}</strong> has stalled for ${plural(a.stalled, 'session')}, but it ${a.fatigue}. Hold your weights today.`;
    if (!a.progression) return '';
    const here = a.progression.key === exKey(exName);
    return `<strong>${a.label}</strong>: ${plural(a.stalled, 'session')} without progress. ${here ? 'Worth pushing today. ' : 'Best bet: '}${escapeHtml(a.progression.text)}`;
  }).filter(Boolean);
  tip.innerHTML = tips.join('<br>');
  tip.classList.toggle('hidden', !tips.length);
}

function renderLog() {
  if (!exName) return;
  const p = profileFor(exName);
  $('exTitle').textContent = exName;
  $('exMuscles').textContent = isDeload ? 'Deload · fewer sets, lighter' : hasMuscles(p) ? muscleSummary(p) : 'Tap to set muscles';
  $('bwPrompt').classList.toggle('hidden', !(kind === 'bodyweight' && !hasBodyweight() && !bwPromptHidden));
  $('bwUnit').textContent = shortUnit();
  renderSetList();
  renderEditor();
  renderHints();
  renderGuidance();
}

// After the big editor changes: everything except the inputs being typed in.
function afterEdit() {
  sets[active].touched = true;
  edited = true;
  renderSetList();
  renderEditor({ keepInputs: true });
  renderHints();
  saveDraft();
}

function nudge(what, dir) {
  const s = sets[active];
  if (what === 'weight') {
    s.weight = String(Math.max(DIALS.weight.min(), stepBy(wNum(s) || 0, dir, exStep(), exOrigin())));
    $('weightInput').value = s.weight;
  } else {
    if (hold.phase) stopHold(false);
    hideOver();
    s.reps = String(Math.max(0, (num(s.reps) || 0) + dir * repStep()));
    $('repsInput').value = s.reps;
  }
  afterEdit();
}

function select(i) {
  if (hold.phase) stopHold(true);
  hideOver();
  active = Math.max(0, Math.min(i, sets.length - 1));
  renderLog();
  saveDraft();
}

function removeSet(i) {
  if (sets.length < 2) return;
  sets.splice(i, 1);
  edited = true;
  select(Math.min(i, sets.length - 1));
}

// Marks the set in the editor as done, moves on to the next one (adding a
// copy of this set if none is left) and starts the rest timer.
function logSet() {
  // Still getting ready: nothing has been held yet, so don't log the plan as done.
  if (hold.phase === 'ready') { stopHold(false); toast('Hold cancelled'); return; }
  if (hold.phase) stopHold(true);
  hideOver();
  const s = sets[active];
  if (!valid(s)) { toast(kind === 'time' ? 'Enter the seconds first' : 'Enter the reps first'); $('repsInput').focus(); return; }
  const wasDone = s.done;
  s.done = true;
  s.touched = true;
  edited = true;
  if (!wasDone && isLive(exDate)) s.at = Date.now();
  if (wasDone) { toast(`Set ${active + 1} updated`); renderLog(); saveDraft(); return; }
  let next = sets.findIndex((x, i) => i > active && !x.done);
  if (next < 0) next = sets.findIndex(x => !x.done);
  if (next < 0) { sets.push({ weight: s.weight, reps: s.reps, working: s.working, done: false, touched: false }); next = sets.length - 1; }
  const logged = active;
  const cheered = cheer(logged);
  active = next;
  offerEase(s);
  if (s.working && !cheered && !ease) weeklyToast();   // it would cover the offer
  const sub = `${superset ? `${exName} · ` : ''}Set ${logged + 1} logged · ${fmt(clean(s))}${restNote(logged)}`;
  // Superset: straight on to the other exercise; rest after each round.
  if (superset) {
    const fromLead = exKey(exName) === superset.lead;
    swapSlots();
    saveDraft();
    if (fromLead) { renderLog(); if (!cheered) toast(`Superset · ${exName}, set ${active + 1}`); return; }
  }
  saveDraft();
  if (settings.restSeconds > 0) startRest(sub);
  else renderLog();
}

// Two or more reps short of the plan: offer a lighter weight for the sets left.
function offerEase(s) {
  ease = null;
  const w = wNum(s);
  if (kind !== 'weight' || isDeload || !s.goal || s.goal.weight !== w || !easeSets(w).length) return;
  const to = easierWeight(w, num(s.reps), s.goal.reps, gridOf(exName));
  if (to) ease = { from: w, to, short: s.goal.reps - num(s.reps) };
}
// A weaker set after a much shorter rest than last time says so.
function restNote(i) {
  const s = sets[i], p = priorSet(lastSession(), i), took = timeSets(sets, kind, side)[i].rest;
  if (!p?.rest || !took || took >= p.rest * 0.7 || score(wNum(s), num(s.reps)) >= score(p.weight, p.reps)) return '';
  return ` · rested ${clock(took)}, last time ${clock(p.rest)}`;
}

// A just-logged set that beats your all-time best estimated 1RM (counting
// earlier sets today) gets the big celebration; one that beats your recent
// best (the bar the + buttons aim at) gets a small one, once per exercise.
function cheer(i) {
  if (isDeload) return false;
  const s = sets[i], est = score(wNum(s), num(s.reps)), u = unit(), shown = fmt(clean(s));
  if (est === null) return false;
  const history = regularSessions(exKey(exName), kind).map(w => entryBest(w, u) || 0);
  const today = sets.filter((x, j) => j !== i && x.done && valid(x)).map(x => score(wNum(x), num(x.reps)) || 0);
  const allTime = Math.max(0, ...history, ...today);
  if (history.length && est > allTime + 1e-6) {
    celebrate(`🏆 New all-time best! ${shown}${kind === 'time' ? '' : ` · est. 1RM ${formatScore(est, kind, u)}`}`, { size: 'big' });
    recentCelebrated = true;
    return true;
  }
  const best = baseline();
  if (best && !recentCelebrated && est > best.value + 1e-6) {
    const about = describe(best);
    celebrate(best.kind === 'last' ? `↑ Beat last time: ${shown}` : `↑ New ${about.phrase.replace('your ', '')}: ${shown}`, { size: 'small' });
    recentCelebrated = true;
    return true;
  }
  return false;
}

// "Chest · 10 / 12 this week" after a working set, when the muscle has a goal.
function weeklyToast() {
  const p = profileFor(exName);
  const m = hasMuscles(p) ? p.primary.find(x => settings.goals[x] > 0) : null;
  if (!m || !inWeek()) return;
  const counts = liveWeekly();
  toast(`${muscleLabel(m)} · ${round1(counts[m])} / ${settings.goals[m]} this week`);
}
const inWeek = () => { const { from, to } = weeklyVolume(); return exDate >= from && exDate <= to; };
function liveWeekly() {
  const { counts } = weeklyVolume();
  const p = exName && profileFor(exName);
  if (hasMuscles(p) && inWeek() && !isDeload) addVolume(counts, p, sets.filter(s => s.done && s.working && valid(s)).length);
  const o = superset?.other, po = o && profileFor(o.exName);
  if (hasMuscles(po) && inWeek() && !o.isDeload) addVolume(counts, po, workingDone(o));
  return counts;
}

/* =====================================================================
   Rest screen (the timer itself is in rest.js)
   ===================================================================== */
function startRest(sub) {
  renderLog();                         // keeps the logging screen current underneath
  renderRestNext();
  startTimer(settings.restSeconds, sub);
  setMode('rest');
}
function renderRestNext() {
  const n = sets[active], o = overload();
  $('restNextSet').textContent = superset ? `${exName} · set ${active + 1}` : `Set ${active + 1}`;
  renderFinishLabels();
  $('restNextValue').textContent = n.reps === '' ? '—' : fmt(clean(n));
  $('restNextHint').textContent = n.plan && !n.touched && !isDeload ? n.plan : !o.about ? ''
    : o.reps ? `${kind === 'time' ? '5 seconds more' : 'One more rep'} than this beats ${o.about.phrase}`
    : o.weight ? `+${o.more} ${shortUnit()} beats ${o.about.phrase}`
    : o.did ? `Already ahead of ${o.about.phrase}` : o.ahead ? `This beats ${o.about.phrase}` : `${cap(o.about.phrase)}: ${o.about.set}`;
  $('restSkip').textContent = `Start set ${active + 1}`;
  renderEase();
}
// Back out of the timer: it keeps running as a small pill that reopens it.
function minimizeRest() {
  setMode('log');
  renderLog();
  tickRest();
}
function openRest() {
  if (!rest.on) return;
  if (exName && chosenDate() !== exDate) { showDate(exDate); renderToday(); }
  renderRestNext();
  setMode('rest');
  tickRest();
}
function startNextSet() {
  endRest();
  const s = sets[active];
  if (s && !s.done) s.from = Date.now();      // times the set until it's logged
  setMode('log');
  renderLog();
  saveDraft();
}

/* =====================================================================
   Loading, switching, saving
   ===================================================================== */
function loadExercise(name) {
  exName = canonicalName(name);
  recentCelebrated = false;
  exDate = chosenDate();
  draftUnit = unit();
  isDeload = false;
  sore = false;
  note = '';
  deloadDismissed = '';
  edited = false;
  kind = typeOf(exName);
  side = perSide(exName);
  hideOver();
  startedAt = new Date().toISOString();
  ease = null;
  const more = dayPlan(exDate).items.find(x => exKey(x.name) === exKey(exName))?.more || '';
  const plan = planNext(exName, exDate, { startedAt, kind, hold: whyHold(), more });
  base = { id: plan.ref?.id || '', match: plan.match };
  sets = plan.sets.length ? plan.sets : [{ weight: kind === 'weight' ? '' : '0', reps: '', working: true, done: false, touched: false }];
  active = 0;
  saveDraft();
}

// Why today isn't the day to push this exercise: "Chest was sore last session".
function whyHold() {
  const muscles = primaryOf(exName), a = analyzeMuscles(muscles).find(x => x.fatigue || x.deloading);
  if (a) return `${a.label} ${a.fatigue || 'is on a deload'}`;
  return !muscles.length && needsDeload(exName) ? 'You were sore two sessions in a row' : '';
}

function applyDeload() {
  const ref = workouts.find(w => w.id === base.id);
  if (!ref) return;
  isDeload = true;
  ease = null;
  sets = [...sets.filter(s => s.done), ...deloadSets(ref, loggedSets(slot()).length)];
  active = sets.findIndex(s => !s.done);
  renderLog();
  saveDraft();
  toast(kind === 'weight' ? 'Deload: half the sets, about 10% lighter' : 'Deload: half the sets, a bit shorter');
}

const hasProgress = () => sets.some(s => s.done) || edited;

export function resetLogForm() {
  exName = '';
  exDate = '';
  sets = [];
  active = 0;
  isDeload = false;
  sore = false;
  note = '';
  deloadDismissed = '';
  edited = false;
  superset = null;
  stopHold(false);
  hideOver();
  endRest();
  setMode('today');
  refreshLog();
}

function discardExercise() {
  if (hasProgress() && !confirm(`Discard ${exName}? Its logged sets will be cleared.`)) return;
  $('detailSheet').close();
  if (superset) {                      // keep going with the other exercise on its own
    const gone = exName;
    applySlot(superset.other);
    superset = null;
    saveDraft();
    renderLog();
    toast(`${gone} discarded`);
    return;
  }
  resetLogForm();
  clearDraft();
}

// The set on screen holds values you entered (or is the only set, with
// nothing logged yet) but wasn't logged with "Log set".
function pendingSet() {
  const s = sets[active];
  return s && !s.done && valid(s) && (s.touched || !sets.some(x => x.done)) ? s : null;
}
function finishExercise() {
  // A second tap right after saving lands on the Today screen: ignore it.
  if (Date.now() - lastSaveAt < 1500 && !exName) return;
  if (!exName) return;
  if (hold.phase) stopHold(true);
  const s = pendingSet();
  if (s) {
    $('finishTitle').textContent = `Set ${active + 1} isn't logged`;
    $('finishText').textContent = `${fmt(clean(s))} is filled in but wasn't saved with "Log set".`;
    $('finishDialog').showModal();
    return;
  }
  saveEntry();
}
// Adds the exercise on screen to the log (once: the draft id makes saving
// idempotent, so a double tap or an already-saved draft can't duplicate it).
function pushEntry() {
  const done = doneSets(), exercise = canonicalName(exName);
  if (!done.length) return '';
  if (!workouts.some(w => w.id === draftId)) {
    const items = [...workouts.filter(w => w.date === exDate).map(w => ({ name: w.exercise, sets: workingSets(w) })), { name: exercise, sets: workingSets({ sets: done }) }];
    const day = dayStamp(exDate, items);
    workouts.push({
      id: draftId, date: exDate, exercise, unit: draftUnit, sets: done, sore, isDeload,
      ...(kind !== 'weight' ? { kind } : {}), ...(side ? { side } : {}),
      // Bodyweight at the time, so later changes to it don't rewrite history.
      ...(kind !== 'weight' && hasBodyweight() ? { bodyweight: round1(bw()) } : {}),
      ...(day ? { day } : {}), ...(note ? { note } : {}), ...(startedAt ? { startedAt } : {}), createdAt: new Date().toISOString(),
    });
  }
  return exercise;
}
function saveEntry({ cheered = false } = {}) {
  if (!exName) return;
  if (!openSlots().some(loggedCount)) { toast('Log at least one set first'); return; }
  const before = weeklyVolume().counts, onScreen = slot(), partner = superset, date = exDate;
  const saved = [pushEntry()];
  if (superset) { applySlot(superset.other); superset = null; saved.push(pushEntry()); }
  exName = '';                         // so the re-render after saving shows Today
  if (!saveWorkouts()) {               // storage full: nothing was saved, so keep the exercise open
    applySlot(onScreen);
    superset = partner;
    setMode('log');
    renderLog();
    saveDraft();
    return;
  }
  clearDraft();
  lastSaveAt = Date.now();
  markActive();
  const after = weeklyVolume().counts;
  const justMet = MUSCLES.filter(([m]) => settings.goals[m] && before[m] < settings.goals[m] && after[m] >= settings.goals[m]).map(([, l]) => l);
  resetLogForm();
  const on = date === localDateStr(new Date()) ? '' : ` to ${shortDate(date)}`;
  if (justMet.length) celebrate(`🎉 ${justMet.join(' & ')} goal hit for the week!`);
  else if (!cheered) toast(`${saved.filter(Boolean).join(' & ')} saved${on}`);
}

/* ---------- Superset ---------- */
function startSuperset(name) {
  const a = slot();
  draftId = newId();
  loadExercise(name);
  const b = slot();
  applySlot(a);
  superset = { other: b, lead: exKey(a.exName) };
  saveDraft();
  renderLog();
  toast(`Superset: ${exName} + ${b.exName}. Logging a set switches exercise.`);
}
// Ending it saves the other exercise if it has logged sets.
function endSuperset() {
  const o = superset.other;
  let msg = `${o.exName} dropped from the superset`;
  if (loggedCount(o)) {
    const cur = slot();
    applySlot(o);
    const name = pushEntry();
    applySlot(cur);
    if (!saveWorkouts()) return;       // storage full: the superset stays open
    msg = `${name} saved; carrying on with ${exName}`;
  }
  superset = null;
  saveDraft();
  renderLog();
  toast(msg);
}

function openPicker(mode = 'add') {
  rollDate(!!exName);
  // What's being logged counts toward the plan when it's on the same day.
  const slots = exName && exDate === chosenDate() ? openState().slots.map(o => ({ name: o.exName, sets: workingDone(o) })) : [];
  showPicker({ mode, open: exName, date: chosenDate(), slots });
}
function choose(name, purpose = 'add') {
  if (purpose === 'partner') {
    closePicker();
    if (exKey(name) === exKey(exName)) { toast('Pick a different exercise'); return; }
    startSuperset(name);
    return;
  }
  if (exName && exKey(name) !== exKey(exName) && hasProgress() &&
      !confirm(`Switch to ${canonicalName(name)}? The sets logged for ${exName} will be discarded.`)) return;
  closePicker();
  if (exKey(name) !== exKey(exName)) {
    const wasLead = superset && exKey(exName) === superset.lead;
    if (superset && exKey(name) === exKey(superset.other.exName)) { swapSlots(); }
    else {
      clearDraft(); loadExercise(name);
      if (wasLead) superset.lead = exKey(exName);
    }
  }
  setMode('log');
  renderLog();
}

// Back to the open exercise, on the day it belongs to.
function resume() {
  if (!exName) return;
  showDate(exDate);
  setMode('log');
  refreshLog();
}

/* ---------- Details sheet ---------- */
function openDetails() {
  const p = profileFor(exName);
  $('detailTitle').textContent = exName;
  $('muscleChips').innerHTML = !hasMuscles(p)
    ? `<button type="button" class="chip" data-edit-muscles>${icon('plus')}Set muscles worked</button>`
    : [...p.primary.map(m => `<button type="button" class="chip on" data-edit-muscles>${muscleLabel(m)} · Primary</button>`),
       ...p.secondary.map(m => `<button type="button" class="chip" data-edit-muscles>${muscleLabel(m)} · ½</button>`)].join('');
  const link = $('exrxLink');
  link.href = exrxUrl(exName);
  $('noteRowLabel').textContent = note ? 'Edit note' : 'Add a note';
  $('noteRow').classList.toggle('has-note', !!note);
  $('supersetLabel').textContent = superset ? `End superset with ${superset.other.exName}` : 'Superset with…';
  renderCountdown();
  $('detailSheet').showModal();
}

// Weekly sets for each of the exercise's muscles that has a goal, counting
// the working sets logged so far today.
function renderCountdown() {
  const el = $('groupCountdown'), p = profileFor(exName);
  const tracked = hasMuscles(p) ? [...p.primary, ...p.secondary].filter(m => settings.goals[m] > 0) : [];
  el.classList.toggle('hidden', !tracked.length);
  if (!tracked.length) { el.innerHTML = ''; return; }
  const counts = liveWeekly();
  el.innerHTML = '<h3>Weekly sets</h3>' + tracked.map(m => {
    const goal = settings.goals[m], done = counts[m], left = goal - done;
    return `<div class="cd-row${left <= 0 ? ' met' : ''}">
      <span>${muscleLabel(m)} <strong>${round1(done)} / ${goal}</strong></span>
      <span class="cd-left">${left > 0 ? `${round1(left)} left` : 'Goal met ✓'}</span>
      ${progressBar(done, goal, muscleLabel(m))}
    </div>`;
  }).join('');
}

/* =====================================================================
   Drafts: saved on every change and restored on load. The draft's id
   becomes the saved entry's id, so a draft that was already saved (e.g.
   the page closed mid-save) is recognised and never saved twice.
   ===================================================================== */
function saveDraft() {
  if (!exName) return;                 // clearDraft() removes it; another tab may have one open
  markActive();
  try {
    localStorage.setItem(STORAGE.draft, JSON.stringify({
      id: draftId, savedAt: new Date().toISOString(), date: exDate,
      exercise: exName, unit: draftUnit, kind, side, isDeload, sore, note, edited, active, sets, startedAt, base, ease,
      ...(superset ? { superset: { lead: superset.lead, other: superset.other } } : {}),
    }));
  } catch { /* storage full or unavailable: nothing else to do */ }
}
function clearDraft() {
  try { localStorage.removeItem(STORAGE.draft); } catch { /* storage unavailable */ }
  draftId = newId();
}
const draftSet = s => ({
  weight: String(s.weight ?? ''), reps: String(s.reps ?? ''), working: !!s.working, done: !!s.done, touched: !!s.touched,
  ...(typeof s.plan === 'string' ? { plan: s.plan } : {}),
  ...(s.goal && Number.isFinite(s.goal.weight) && Number.isFinite(s.goal.reps) ? { goal: { weight: s.goal.weight, reps: s.goal.reps } } : {}),
  ...(s.at > 0 ? { at: Number(s.at) } : {}), ...(s.from > 0 ? { from: Number(s.from) } : {}),
});
const draftExtras = d => ({
  startedAt: Number.isNaN(Date.parse(d.startedAt)) ? '' : String(d.startedAt),
  base: { id: String(d.base?.id || ''), match: !!d.base?.match },
  ease: d.ease?.to > 0 && d.ease.from > 0 && d.ease.short > 0 ? { from: Number(d.ease.from), to: Number(d.ease.to), short: Number(d.ease.short) } : null,
});
function restoreDraft() {
  let d;
  try { d = JSON.parse(localStorage.getItem(STORAGE.draft)); } catch { /* corrupt draft */ }
  if (!d || typeof d !== 'object') return;
  if (d.id && workouts.some(w => w.id === d.id)) return clearDraft(); // already saved
  if (!String(d.exercise || '').trim() || !Array.isArray(d.sets) || !d.sets.length) return clearDraft();
  draftId = d.id || newId();
  draftUnit = UNITS.includes(d.unit) ? d.unit : unit();
  exName = String(d.exercise).trim();
  kind = ['weight', 'bodyweight', 'time'].includes(d.kind) ? d.kind : typeOf(exName);
  side = d.side ?? perSide(exName);
  isDeload = !!d.isDeload;
  sore = !!d.sore;
  note = String(d.note || '');
  edited = d.edited ?? true;
  sets = d.sets.map(draftSet);
  ({ startedAt, base, ease } = draftExtras(d));
  active = Math.min(Math.max(0, Number(d.active) || 0), sets.length - 1);
  const o = d.superset?.other;
  if (o && String(o.exName || '').trim() && Array.isArray(o.sets) && o.sets.length && !workouts.some(w => w.id === o.draftId)) {
    superset = { lead: String(d.superset.lead || exKey(exName)), other: {
      ...o, exName: String(o.exName).trim(), draftId: o.draftId || newId(), active: Math.min(Math.max(0, Number(o.active) || 0), o.sets.length - 1),
      kind: ['weight', 'bodyweight', 'time'].includes(o.kind) ? o.kind : typeOf(o.exName), side: !!o.side,
      sets: o.sets.map(draftSet), ...draftExtras(o),
    } };
  }
  if (isDateStr(d.date)) showDate(d.date);
  exDate = chosenDate();
  wasActiveAt(Date.parse(d.savedAt));
  setMode('log');
  refreshLog();
  restoreTimer();
  toast('Unfinished exercise restored');
}

/* =====================================================================
   Hooks for other screens
   ===================================================================== */
// Re-renders the Train tab (called after any data change). external: the
// change was made in another tab.
export function refreshLog({ external = false } = {}) {
  syncUnit();
  if (external && dropSavedElsewhere()) return;
  rollDate(!!exName);
  renderToday();
  if (exName && mode !== 'today') renderLog();
}
// The weight unit changed while an exercise is open: convert its sets, so 185
// lb becomes 83.9 kg instead of 185 kg. Planned sets go to whole steps.
function syncUnit() {
  const from = draftUnit, to = unit();
  if (from === to) return;
  draftUnit = to;
  ease = null;
  if (superset) superset.other.ease = null;
  openSlots().forEach(o => o.sets.forEach(s => {
    s.goal = null; s.plan = '';          // written in the old unit
    if (s.weight === '' || !Number.isFinite(num(s.weight))) return;
    const v = convertWeight(num(s.weight), from, to);
    s.weight = String(s.done || s.touched ? round1(v) : roundTo(v, stepOf(o.exName)));
  }));
  saveDraft();
}
// Both tabs had the same exercise open and the other one finished it.
function dropSavedElsewhere() {
  const saved = id => workouts.some(w => w.id === id);
  if (superset && saved(superset.other.draftId)) superset = null;
  if (!exName || !saved(draftId)) return false;
  toast(`${exName} was finished in another tab`);
  draftId = newId();
  if (superset) { applySlot(superset.other); superset = null; saveDraft(); return false; }
  resetLogForm();
  return true;
}
export function onExerciseRenamed(oldKey, newName) {
  if (exKey(exName) === oldKey) exName = newName;
  if (superset && exKey(superset.other.exName) === oldKey) superset.other.exName = newName;
  if (superset?.lead === oldKey) superset.lead = exKey(newName);
  saveDraft();
  refreshLog();
}
export function onExerciseDeleted(key) {
  if (!exName) return;
  if (superset && exKey(superset.other.exName) === key) superset = null;
  if (exKey(exName) === key) {
    if (!superset) { resetLogForm(); clearDraft(); return; }
    applySlot(superset.other);
    superset = null;
  }
  saveDraft();
  refreshLog();
}
// Back to the Today screen (used by the phone's back button). An exercise in
// progress stays open, and a running rest timer keeps going as the small pill.
export function showToday() {
  if (hold.phase) stopHold(true);
  setMode('today');
  refreshLog();
}

/* ---------- Dials: drag sideways, or arrow keys ---------- */
function initDial(d) {
  const el = $(d.ruler);
  let drag = null;
  el.addEventListener('pointerdown', e => {
    if (hold.phase && d.field === 'reps') return;
    drag = { x: e.clientX, start: (d.field === 'weight' ? wNum(sets[active]) : num(sets[active].reps)) || 0 };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const v = Math.max(d.min(), stepBy(drag.start, -Math.round((e.clientX - drag.x) / TICK), d.step(), d.origin()));
    if (v === (num(sets[active][d.field]) || 0)) return;
    sets[active][d.field] = String(v);
    $(d.input).value = sets[active][d.field];
    if (d.field === 'reps') { hideOver(); drawDial(d, v); }
    feel();
    afterEdit();
  });
  const end = () => { drag = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    if (d.field === 'weight') nudge('weight', dir);
    else { sets[active].reps = String(Math.max(0, (num(sets[active].reps) || 0) + dir)); $('repsInput').value = sets[active].reps; drawDial(d, sets[active].reps); afterEdit(); }
  });
}

export function initLog() {
  initToday(refreshLog);
  initPicker(choose);
  initHold({
    set: () => (exName ? sets[active] : null),
    perSide: () => side,
    changed: afterEdit,
    redraw: () => renderEditor({ keepInputs: true }),
  });
  $('todayList').addEventListener('click', e => {
    if (e.target.closest('#resumeExercise')) { resume(); return; }
    const row = e.target.closest('[data-edit]');
    if (row) openEntryEditor(row.dataset.edit);
  });
  $('planList').addEventListener('click', e => {
    const tip = e.target.closest('[data-suggest]');
    if (tip) choose(tip.dataset.suggest);
  });
  $('addExerciseBtn').addEventListener('click', () => (exName ? resume() : openPicker()));

  // Logging screen
  $('logHome').addEventListener('click', showToday);
  $('logTitle').addEventListener('click', openDetails);
  $('logMore').addEventListener('click', openDetails);
  $('setList').addEventListener('click', e => {
    const sel = e.target.closest('[data-sel]');
    if (sel) select(Number(sel.dataset.sel));
  });
  $('removeSet').addEventListener('click', () => removeSet(active));
  document.querySelectorAll('[data-nudge]').forEach(b => b.addEventListener('click', () => nudge(b.dataset.nudge, Number(b.dataset.dir))));
  $('weightInput').addEventListener('input', e => { sets[active].weight = e.target.value; afterEdit(); });
  $('repsInput').addEventListener('input', e => { if (hold.phase) stopHold(false); hideOver(); sets[active].reps = e.target.value; drawDial(DIALS.reps, e.target.value); afterEdit(); });
  $('ssSwap').addEventListener('click', () => { swapSlots(); feel(); renderLog(); saveDraft(); });
  $('supersetRow').addEventListener('click', () => {
    $('detailSheet').close();
    if (superset) endSuperset(); else openPicker('partner');
  });
  $('workingToggle').addEventListener('click', () => { sets[active].working = !sets[active].working; afterEdit(); });
  $('soreToggle').addEventListener('click', () => { sore = !sore; edited = true; renderEditor({ keepInputs: true }); saveDraft(); });
  $('deloadPrompt').addEventListener('click', e => {
    const action = e.target.closest('[data-deload]')?.dataset.deload;
    if (action === 'start') applyDeload();
    if (action === 'skip') { deloadDismissed = exKey(exName); $('deloadPrompt').classList.add('hidden'); }
  });
  initDial(DIALS.weight);
  initDial(DIALS.reps);
  $('noteRow').addEventListener('click', () => {
    $('detailSheet').close();
    $('noteFor').textContent = exName;
    $('noteText').value = note;
    $('noteDialog').showModal();
    $('noteText').focus();
  });
  $('noteCancel').addEventListener('click', () => $('noteDialog').close());
  $('noteSave').addEventListener('click', () => {
    note = $('noteText').value.trim();
    edited = true;
    $('noteDialog').close();
    renderEditor({ keepInputs: true });
    saveDraft();
    if (note) toast('Note saved');
  });
  $('dayNotesBtn').addEventListener('click', () => {
    const date = chosenDate();
    openDayNotes(date, exDate === date ? openSlots().filter(o => o.note).map(o => ({ name: `${o.exName} (in progress)`, note: o.note })) : []);
  });
  $('logSet').addEventListener('click', logSet);
  // Bodyweight question (bodyweight exercises, while none is saved)
  $('bwSave').addEventListener('click', () => {
    const v = Number($('bwInput').value);
    if (!(v > 0)) { $('bwInput').focus(); return; }
    settings.bodyweight = round1(v);
    settings.bodyweightUnit = unit();
    saveSettings();
    toast('Bodyweight saved');
  });
  $('bwSkip').addEventListener('click', () => { bwPromptHidden = true; $('bwPrompt').classList.add('hidden'); });
  // Finish with a filled-in set that wasn't logged
  $('finishLog').addEventListener('click', () => {
    $('finishDialog').close();
    const s = sets[active];
    s.done = true;
    s.touched = true;
    if (isLive(exDate)) s.at = Date.now();
    saveEntry({ cheered: cheer(active) });
  });
  $('finishSkip').addEventListener('click', () => { $('finishDialog').close(); saveEntry(); });
  $('finishCancel').addEventListener('click', () => $('finishDialog').close());
  $('finishExercise').addEventListener('click', finishExercise);
  document.querySelectorAll('[data-ease]').forEach(b => b.addEventListener('click', applyEase));

  // Rest timer
  $('restMinus').addEventListener('click', () => adjustRest(-15));
  $('restPlus').addEventListener('click', () => adjustRest(15));
  $('restSkip').addEventListener('click', startNextSet);
  $('restMin').addEventListener('click', minimizeRest);
  swipeDown($('restScreen'), minimizeRest);
  $('restPill').addEventListener('click', openRest);
  $('restFinish').addEventListener('click', finishExercise);
  document.addEventListener('visibilitychange', () => { if (mode === 'rest') tickRest(); });

  // Details sheet
  $('detailClose').addEventListener('click', () => $('detailSheet').close());
  swipeDown($('detailSheet'), () => $('detailSheet').close());
  $('muscleChips').addEventListener('click', e => {
    if (!e.target.closest('[data-edit-muscles]')) return;
    $('detailSheet').close();
    document.dispatchEvent(new CustomEvent('edit-muscles', { detail: exName }));
  });
  $('switchExercise').addEventListener('click', () => { $('detailSheet').close(); openPicker(); });
  $('discardExercise').addEventListener('click', discardExercise);
  // Tapping the dimmed area outside a sheet closes it.
  closeOnBackdrop($('detailSheet'));

  window.addEventListener('pagehide', saveDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });
  setMode('today');
  renderToday();
  restoreDraft();
}
