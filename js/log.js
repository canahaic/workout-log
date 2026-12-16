// The Train tab: Today (the day's exercises), logging an exercise one set at
// a time (weight ruler, reps ±, overload hints, guidance), the rest timer,
// the exercise picker and details sheet, drafts and saving.
import { STORAGE, MUSCLES, muscleLabel, muscleRegion } from './config.js';
import {
  $, exKey, escapeHtml, convertWeight, formatWeight, round1, roundTo, plural, newId,
  localDateStr, longDate, shortDate, isDateStr, weekday, cap,
} from './util.js';
import { workouts, settings, unit, unitStep, saveWorkouts, saveSettings } from './store.js';
import {
  profileFor, hasMuscles, primaryOf, muscleSummary, matchesSearch, exrxUrl,
  exerciseIndex, findExercise, sessionsFor, latestRegular, suggestionPool, canonicalName, typeOf, perSide,
} from './exercises.js';
import {
  estimateOneRm, bestEstimate, entryBest, addVolume, weeklyVolume, needsDeload,
  analyzeMuscles, formulaName, recentBest, freshNow, setScore, formatSet, formatScore, topSet, entryKind,
  bodyweightIn, hasBodyweight,
} from './analysis.js';
import { openEntryEditor, openDayNotes } from './history.js';
import { renderBackupBanner } from './backup.js';
import { toast, celebrate, progressBar, closeOnBackdrop, swipeDown, tick, beep, keepAwake, swipeSideways } from './ui.js';

const icon = id => `<svg class="icon"><use href="#i-${id}"/></svg>`;
const TICK = 11;                       // px per weight step on the ruler
const RING = 2 * Math.PI * 124;        // rest ring circumference

// The exercise being logged ('' = none). Sets: { weight, reps, working, done, touched }.
let exName = '';
let exDate = '';                       // the day the open exercise is logged on
let sets = [];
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
let bwPromptHidden = false;            // "Not now" on the bodyweight question, until the app reopens
// Timed holds: a get-ready countdown, then a countdown from the planned
// seconds that flashes at zero and keeps going into overtime until stopped.
const hold = { phase: '', start: 0, readyEnd: 0, timer: 0, target: 0, saved: '', shown: null, zeroed: false };
let over = 0;                          // seconds held past the target, offered as "+N s"
// Superset: the other exercise's whole logging state, swapped in and out.
// lead = the exercise the round starts with; rest comes after the other one.
let superset = null;                   // { other: slot, lead: key }
let pickerMode = 'add';                // add | partner (choosing a superset partner)
let mode = 'today';                    // today | log | rest
const rest = { on: false, end: 0, total: 0, timer: 0, buzzed: false }; // on: running, open or minimized

export const currentName = () => exName;

const slot = () => ({ exName, sets, active, isDeload, sore, note, deloadDismissed, edited, draftId, recentCelebrated, kind, side });
function applySlot(o) {
  ({ exName, sets, active, isDeload, sore, note, deloadDismissed, edited, draftId, recentCelebrated, kind, side } = o);
}
// Both open exercises (the one on screen first).
const openSlots = () => (exName ? [slot(), ...(superset ? [superset.other] : [])] : []);
const workingDone = o => o.sets.filter(s => s.done && s.working && Number(s.reps) > 0).length;
const loggedCount = o => o.sets.filter(s => s.done).length;
function swapSlots() {
  if (!superset) return;
  if (hold.phase) stopHold(true);
  hideOver();
  const cur = slot();
  applySlot(superset.other);
  superset.other = cur;
}
const feel = () => tick({ haptics: settings.haptics, sound: settings.clickSound });
const syncWake = () => keepAwake(rest.on || !!hold.phase);

/* =====================================================================
   Helpers
   ===================================================================== */
const num = v => (v === '' || v === null || v === undefined ? NaN : Number(v));
// Added weight left blank on a bodyweight exercise or hold means none (0).
const wNum = s => (s.weight === '' && kind !== 'weight' ? 0 : num(s.weight));
const valid = s => Number.isFinite(wNum(s)) && (kind === 'bodyweight' || wNum(s) >= 0) && Number.isFinite(num(s.reps)) && num(s.reps) > 0;
const clean = s => ({ weight: wNum(s), reps: num(s.reps), working: !!s.working });
const bw = () => bodyweightIn(unit());
const score = (w, r) => setScore(w, r, kind, bw());
const fmt = s => formatSet(s, kind, side);
const repStep = () => (kind === 'time' ? 5 : 1);
const doneSets = () => sets.filter(s => s.done && valid(s)).map(clean);
const shortUnit = () => (unit() === 'lbs' ? 'lb' : 'kg');

// A previous session's sets in the current unit, rounded to its step, as planned sets.
function setsInUnit(session, transform = w => w) {
  return session.sets.map(s => ({
    weight: String(roundTo(transform(convertWeight(Number(s.weight), session.unit || 'lbs', unit())), unitStep())),
    reps: String(s.reps), working: !!s.working, done: false, touched: false,
  }));
}
// "185 × 8" for a logged session's set i, in the current unit.
function priorSet(i) {
  const last = isDeload ? null : latestRegular(exName), p = last?.sets?.[i];
  if (!p) return null;
  return { weight: roundTo(convertWeight(Number(p.weight), last.unit || 'lbs', unit()), unitStep() / 10), reps: Number(p.reps) };
}
// Best set of an entry by its own type; formatted like "185 × 8" / "BW × 12" / "45 s".
const entryTop = w => topSet(w.sets || [], entryKind(w), bodyweightIn(w.unit || 'lbs', w));
const entryTopText = w => { const t = entryTop(w); return t ? formatSet(t, entryKind(w), !!w.side) : ''; };

function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  $('todayScreen').classList.toggle('hidden', m !== 'today');
  $('logScreen').classList.toggle('hidden', m !== 'log');
  $('restScreen').classList.toggle('hidden', m !== 'rest');
  $('restPill').classList.toggle('hidden', !rest.on || m === 'rest');
  document.body.classList.toggle('rest-min', rest.on && m !== 'rest');
  window.scrollTo({ top: 0 });
}

/* =====================================================================
   Overload: compare today with your recent best (Settings → Training),
   matched for freshness: done fresh, it's compared with fresh sessions;
   done after other work for the same muscle, with those.
   ===================================================================== */
const baseline = () => (isDeload || !exName ? null : recentBest(exName, exDate, freshNow(exName, exDate)));
// How the bar to beat is described, and its best set ("185 × 8").
function describe(base) {
  if (!base) return null;
  const wk = `${settings.recentWeeks}-week best`;
  const phrase = { fresh: `your ${wk} (fresh)`, tired: `your ${wk} after other work`, any: `your ${wk}`, last: 'last time' }[base.kind];
  const e = base.entry, top = entryTop(e);
  const w = top ? roundTo(convertWeight(Number(top.weight) || 0, e.unit || 'lbs', unit()), unitStep() / 10) : null;
  return { phrase, short: base.kind === 'last' ? 'Last time' : wk[0].toUpperCase() + wk.slice(1), set: top ? formatSet({ weight: w, reps: top.reps }, entryKind(e), !!e.side) : '' };
}
// Today's best estimate (logged sets + the one being edited), the bar to
// beat, and whether one tap on weight + or reps + would beat it.
function overload() {
  const u = unit(), step = unitStep(), a = sets[active];
  const counted = sets.filter((s, i) => (s.done || i === active) && valid(s)).map(clean);
  const current = bestEstimate(counted, kind, bw());
  const base = baseline();
  const target = base ? base.value : null;
  const ahead = target !== null && current !== null && current > target + 1e-9;
  const w = a ? wNum(a) : NaN, r = num(a?.reps);
  const can = target !== null && !ahead && r > 0 && Number.isFinite(w) && (kind !== 'weight' || w > 0);
  return {
    current, target, ahead, base, about: describe(base),
    weight: can && score(w + step, r) > target,
    reps: can && score(w, r + repStep()) > target,
  };
}

/* =====================================================================
   Logging screen
   ===================================================================== */
function renderSetList() {
  $('setList').innerHTML = sets.map((s, i) => {
    const prior = priorSet(i);
    const better = s.done && prior && valid(s) && score(wNum(s), num(s.reps)) > (score(prior.weight, prior.reps) || 0) + 1e-9;
    const value = s.weight === '' && kind === 'weight' ? `— × ${s.reps === '' ? '—' : s.reps}`
      : fmt({ weight: wNum(s) || 0, reps: s.reps === '' ? '—' : s.reps });
    const state = s.done ? (better ? `<span class="set-up" title="Beat last time">${icon('up')}</span>` : icon('check')) : i === active ? '<span class="now">Now</span>' : '';
    return `<div class="set-row${s.done ? ' done' : ''}${i === active ? ' active' : ''}">
      <button type="button" class="set-sel" data-sel="${i}" aria-label="Set ${i + 1}: ${value}${s.done ? ', logged' : ''}">
        <span class="set-n">Set ${i + 1}</span><span class="set-v">${value}</span>${s.working ? '' : '<span class="badge muted">Warm-up</span>'}${state}
      </button>
      ${i === active && sets.length > 1 ? `<button type="button" class="set-del" data-del="${i}" aria-label="Remove set ${i + 1}">${icon('x')}</button>` : ''}
    </div>`;
  }).join('');
}

// The two dials: weight (one tick per weight step, a label every 4) and
// reps / seconds (one tick per rep or second, a label every 5).
const DIALS = {
  weight: { ruler: 'ruler', track: 'rulerTrack', step: () => unitStep(), every: 4, min: () => (kind === 'bodyweight' ? -Math.floor(bw()) : 0), field: 'weight', input: 'weightInput' },
  reps: { ruler: 'repsRuler', track: 'repsTrack', step: () => 1, every: 5, min: () => 0, field: 'reps', input: 'repsInput' },
};
function drawDial(d, value) {
  const step = d.step(), v = Number(value) || 0, base = roundTo(v, step), ticks = [], min = d.min();
  for (let i = -16; i <= 16; i++) {
    const tv = base + i * step;
    if (tv < min) continue;
    const major = Math.abs(roundTo(tv / (step * d.every), 1) - tv / (step * d.every)) < 1e-9;
    const x = (i - (v - base) / step) * TICK;
    ticks.push(`<span class="tick${major ? ' major' : ''}" style="--x:${x}px">${major && i ? `<b>${round1(tv)}</b>` : ''}</span>`);
  }
  $(d.track).innerHTML = ticks.join('');
  $(d.ruler).setAttribute('aria-valuenow', String(v));
}
const renderRuler = value => drawDial(DIALS.weight, value);

// Inputs size to their number so the unit sits right after it.
const fit = input => input.style.setProperty('--chars', Math.max(1, input.value.length || 1));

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
  $('weightInput').step = unitStep();
  fit($('weightInput')); fit($('repsInput'));
  $('unitLabel').textContent = shortUnit();
  document.querySelectorAll('[data-nudge="weight"]').forEach(b => {
    b.setAttribute('aria-label', `${b.dataset.dir === '1' ? 'Add' : 'Remove'} ${unitStep()} ${unit()}`);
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
// "Finish Bench Press · 3 sets" (or "Finish both · 3 + 2 sets" in a superset),
// on the logging screen and the rest timer.
function renderFinishLabels() {
  const name = superset ? 'Finish both' : `Finish ${exName}`;
  const count = superset ? `${loggedCount(slot())} + ${loggedCount(superset.other)} sets` : plural(loggedCount(slot()), 'set');
  $('finishName').textContent = name;
  $('finishCount').textContent = count;
  $('restFinish').querySelector('.finish-name').textContent = name;
  $('restFinish').querySelector('small').textContent = count;
  $('finishExercise').setAttribute('aria-label', `${name}, ${count}`);
  $('restFinish').setAttribute('aria-label', `${name}, ${count}`);
}

// Estimate, PR colours, glowing + buttons and the hint under the sets.
function renderHints() {
  const u = unit(), o = overload(), s = sets[active];
  const fs = v => formatScore(v, kind, u);
  $('liveEstimate').classList.toggle('hidden', !settings.showEstimate);
  $('estLabel').textContent = kind === 'time' ? 'Best hold' : 'Est. 1RM';
  $('liveEstimateValue').textContent = fs(o.current);
  $('liveEstimateStatus').textContent =
    o.target === null ? (kind === 'weight' ? `${formulaName()} formula`
      : kind === 'bodyweight' ? `${hasBodyweight() ? 'with' : 'assumes'} ${formatWeight(bw(), u)} bodyweight` : '')
    : o.ahead ? `↑ ${fs(o.current - o.target)} over ${o.about.short.toLowerCase()}`
    : o.current !== null && Math.abs(o.current - o.target) < 1e-9 ? `Matching ${o.about.phrase}`
    : `${o.about.short} ${fs(o.target)}`;
  $('liveEstimateStatus').classList.toggle('good', o.ahead);

  $('weightPlus').classList.toggle('encourage', o.weight);
  $('repsPlus').classList.toggle('encourage', o.reps);

  // Gold within 3% of your best-ever estimate, teal above it (sets you changed only).
  const best = Math.max(0, ...sessionsFor(exName).filter(w => !w.isDeload).map(w => entryBest(w) || 0));
  const est = s.touched && valid(s) ? score(wNum(s), num(s.reps)) : null;
  const pr = best > 0 && est !== null && est > best + 1e-6, near = best > 0 && est !== null && est >= best * 0.97 && !pr;
  ['weightInput', 'repsInput'].forEach(id => { $(id).classList.toggle('new-pr', pr); $(id).classList.toggle('near-pr', near); });

  const chip = $('overloadChip'), about = o.about, bar = about && `${cap(about.phrase)}: ${about.set}.`;
  const text = !about ? ''
    : o.ahead ? `Ahead of ${about.phrase}. Nice work.`
    : o.reps ? `${bar} ${kind === 'time' ? '5 more seconds' : 'One more rep'} beats it.`
    : o.weight ? `${bar} +${unitStep()} ${shortUnit()} beats it.`
    : bar;
  chip.innerHTML = text ? `${icon(o.ahead || o.reps || o.weight ? 'up' : 'cal')}<span>${escapeHtml(text)}</span>` : '';
  chip.classList.toggle('hidden', !text);
}

// Deload prompt and progression tip, based on how each of the exercise's
// primary muscles is doing across all of their exercises.
function renderGuidance() {
  const prompt = $('deloadPrompt'), tip = $('progressTip');
  const muscles = primaryOf(exName);
  const analyses = analyzeMuscles(muscles);
  const needDeload = analyses.filter(a => a.deloadReason).map(a => `${a.label}: ${a.deloadReason}`);
  if (!muscles.length && needsDeload(exName)) needDeload.push('sore two sessions in a row');
  const showPrompt = !isDeload && needDeload.length && deloadDismissed !== exKey(exName);
  prompt.classList.toggle('hidden', !showPrompt);
  prompt.innerHTML = !showPrompt ? '' : `<strong>${escapeHtml(needDeload.join(' · '))}.</strong> Consider a deload today.
    <div class="actions">
      <button type="button" class="btn ghost" id="skipDeload" data-deload="skip">Not now</button>
      <button type="button" class="btn primary" id="startDeload" data-deload="start">Start deload</button>
    </div>`;

  const tips = isDeload ? [] : analyses.filter(a => a.stagnant && !a.deloadReason).map(a => {
    if (a.fatigue) return `<strong>${a.label}</strong> has stalled for ${plural(a.stalled, 'session')}, but it ${a.fatigue}. Hold your weights today.`;
    if (!a.progression) return '';
    const here = a.progression.key === exKey(exName);
    return `<strong>${a.label}</strong>: ${plural(a.stalled, 'session')} without progress. ${here ? 'Try this today: ' : 'Best bet: '}${escapeHtml(a.progression.text)}`;
  }).filter(Boolean);
  tip.innerHTML = tips.join('<br>');
  tip.classList.toggle('hidden', !tips.length);
}

function renderLog() {
  if (!exName) return;
  const p = profileFor(exName);
  $('exTitle').textContent = exName;
  $('exMuscles').textContent = isDeload ? 'Deload · half weight' : hasMuscles(p) ? muscleSummary(p) : 'Tap to set muscles';
  $('bwPrompt').classList.toggle('hidden', !(kind === 'bodyweight' && !hasBodyweight() && !bwPromptHidden));
  $('bwUnit').textContent = shortUnit();
  renderSetList();
  renderEditor();
  renderHints();
  renderGuidance();
}

/* ---------- Timed holds ---------- */
// Get ready (Settings → Training), then count down from the planned seconds.
// At zero the screen flashes and the count carries on into overtime. On stop:
// past zero, the set gets the planned time and "+N s over" can add the rest
// (reaching for the phone shouldn't count); before zero, the time held.
const clock = secs => `${secs < 0 ? '+' : ''}${Math.floor(Math.abs(secs) / 60)}:${String(Math.abs(secs) % 60).padStart(2, '0')}`;
function startHold() {
  hideOver();
  const s = sets[active];
  Object.assign(hold, { target: Math.max(0, num(s.reps) || 0), saved: s.reps, shown: null, zeroed: false });
  clearInterval(hold.timer);
  $('holdBtn').classList.add('running');
  document.body.classList.add('holding');
  if (settings.holdCountdown > 0) {
    hold.phase = 'ready';
    hold.readyEnd = Date.now() + settings.holdCountdown * 1000;
  } else beginHold();
  hold.timer = setInterval(tickHold, 100);
  syncWake();
  tickHold();
}
function beginHold() {
  hold.phase = 'hold';
  hold.start = Date.now();
  hold.shown = null;
  navigator.vibrate?.(180);
  beep(true);
}
function showHold(value, label) {
  $('repsInput').value = String(value);
  fit($('repsInput'));
  $('repsLabel').textContent = label;
}
function tickHold() {
  const now = Date.now();
  if (hold.phase === 'ready') {
    const left = Math.ceil((hold.readyEnd - now) / 1000);
    if (left <= 0) { beginHold(); return tickHold(); }
    if (left !== hold.shown) { hold.shown = left; navigator.vibrate?.(30); beep(); }
    showHold(left, 'GET READY');
    $('holdLabel').textContent = 'Cancel';
    return;
  }
  const secs = Math.floor((now - hold.start) / 1000);
  if (!hold.target) {                  // nothing planned: just count up
    showHold(secs, `SECONDS${side ? ' / SIDE' : ''}`);
    $('holdLabel').textContent = `Stop · ${clock(secs)}`;
    return;
  }
  const left = hold.target - secs;
  showHold(left, left > 0 ? 'SECONDS LEFT' : 'OVERTIME');
  $('holdLabel').textContent = left > 0 ? `Stop · ${clock(left)} left` : `Stop · ${clock(left)} over`;
  if (left <= 0 && !hold.zeroed) {
    hold.zeroed = true;
    navigator.vibrate?.([250, 100, 250, 100, 250]);
    beep(true);
    document.body.classList.add('hold-zero');
  }
}
// keep: put the result into the set; otherwise put the planned value back.
function stopHold(keep) {
  if (!hold.phase) return;
  const phase = hold.phase, held = Math.floor((Date.now() - hold.start) / 1000);
  clearInterval(hold.timer);
  hold.phase = '';
  document.body.classList.remove('holding', 'hold-zero');
  $('holdBtn').classList.remove('running');
  $('holdLabel').textContent = 'Start hold';
  syncWake();
  if (!exName) return;
  const s = sets[active];
  if (keep && phase === 'hold' && held > 0) {
    if (hold.target && held >= hold.target) {
      s.reps = String(hold.target);
      over = held - hold.target;
      if (over > 0) showOver();
    } else s.reps = String(held);
    $('repsInput').value = s.reps;
    afterEdit();
  } else {
    s.reps = hold.saved;
    $('repsInput').value = s.reps ?? '';
    renderEditor({ keepInputs: true });
  }
}
function showOver() {
  $('overBtn').innerHTML = `${icon('plus')}<span>${over} s over the target. Tap to add it (${num(sets[active].reps) + over} s)</span>`;
  $('overBtn').classList.remove('hidden');
}
function hideOver() { over = 0; $('overBtn')?.classList.add('hidden'); }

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
    const step = unitStep(), min = kind === 'bodyweight' ? -Math.floor(bw()) : 0;
    s.weight = String(Math.max(min, roundTo((wNum(s) || 0) + dir * step, step)));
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
  if (hold.phase) stopHold(true);
  hideOver();
  const s = sets[active];
  if (!valid(s)) { toast(kind === 'time' ? 'Enter the seconds first' : 'Enter the reps first'); $('repsInput').focus(); return; }
  const wasDone = s.done;
  s.done = true;
  s.touched = true;
  edited = true;
  if (wasDone) { toast(`Set ${active + 1} updated`); renderLog(); saveDraft(); return; }
  let next = sets.findIndex((x, i) => i > active && !x.done);
  if (next < 0) next = sets.findIndex(x => !x.done);
  if (next < 0) { sets.push({ weight: s.weight, reps: s.reps, working: s.working, done: false, touched: false }); next = sets.length - 1; }
  const logged = active;
  const cheered = cheer(logged);
  active = next;
  if (s.working && !cheered) weeklyToast();
  const sub = `${superset ? `${exName} · ` : ''}Set ${logged + 1} logged · ${fmt(clean(s))}`;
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

// A just-logged set that beats your all-time best estimated 1RM (counting
// earlier sets today) gets the big celebration; one that beats your recent
// best (the bar the + buttons aim at) gets a small one, once per exercise.
function cheer(i) {
  if (isDeload) return false;
  const s = sets[i], est = score(wNum(s), num(s.reps)), u = unit(), shown = fmt(clean(s));
  if (est === null) return false;
  const history = sessionsFor(exName).filter(w => !w.isDeload).map(w => entryBest(w, u) || 0);
  const today = sets.filter((x, j) => j !== i && x.done && valid(x)).map(x => score(wNum(x), num(x.reps)) || 0);
  const allTime = Math.max(0, ...history, ...today);
  if (history.length && est > allTime + 1e-6) {
    celebrate(`🏆 New all-time best! ${shown}${kind === 'time' ? '' : ` · est. 1RM ${formatScore(est, kind, u)}`}`, { size: 'big' });
    recentCelebrated = true;
    return true;
  }
  const base = baseline();
  if (base && !recentCelebrated && est > base.value + 1e-6) {
    const about = describe(base);
    celebrate(base.kind === 'last' ? `↑ Beat last time: ${shown}` : `↑ New ${about.phrase.replace('your ', '')}: ${shown}`, { size: 'small' });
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
   Rest timer
   ===================================================================== */
function startRest(sub) {
  rest.total = settings.restSeconds;
  rest.end = Date.now() + rest.total * 1000;
  rest.buzzed = false;
  $('restSub').textContent = sub;
  renderLog();                         // keeps the logging screen current underneath
  renderRestNext();
  setMode('rest');
  rest.on = true;
  syncWake();
  clearInterval(rest.timer);
  rest.timer = setInterval(tickRest, 250);
  tickRest();
}
function renderRestNext() {
  const n = sets[active], o = overload();
  $('restNextSet').textContent = superset ? `${exName} · set ${active + 1}` : `Set ${active + 1}`;
  renderFinishLabels();
  $('restNextValue').textContent = n.reps === '' ? '—' : fmt(clean(n));
  $('restNextHint').textContent = !o.about ? ''
    : o.reps ? `${kind === 'time' ? '5 seconds more' : 'One more rep'} than this beats ${o.about.phrase}`
    : o.weight ? `+${unitStep()} ${shortUnit()} beats ${o.about.phrase}`
    : o.ahead ? `Already ahead of ${o.about.phrase}` : `${cap(o.about.phrase)}: ${o.about.set}`;
  $('restSkip').textContent = `Start set ${active + 1}`;
}
function tickRest() {
  const left = Math.max(0, (rest.end - Date.now()) / 1000), secs = Math.ceil(left);
  $('restTime').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  $('restOf').textContent = left > 0 ? `of ${Math.floor(rest.total / 60)}:${String(rest.total % 60).padStart(2, '0')} rest` : 'Time to lift';
  $('restRing').style.strokeDashoffset = String(RING * (1 - left / Math.max(1, rest.total)));
  document.body.classList.toggle('rest-over', left <= 0);
  if (left <= 0 && !rest.buzzed) { rest.buzzed = true; navigator.vibrate?.([200, 100, 200]); }
  $('restPillTime').textContent = left > 0 ? $('restTime').textContent : 'Rest over';
  $('restPill').classList.toggle('hidden', !rest.on || mode === 'rest');
  document.body.classList.toggle('rest-min', rest.on && mode !== 'rest');
}
function adjustRest(sec) {
  rest.end = Math.max(Date.now(), rest.end + sec * 1000);
  rest.total = Math.max(rest.total, Math.ceil((rest.end - Date.now()) / 1000));
  if (sec > 0) rest.buzzed = false;
  tickRest();
}
// Back out of the timer: it keeps running as a small pill that reopens it.
function minimizeRest() {
  setMode('log');
  renderLog();
  tickRest();
}
function openRest() {
  if (!rest.on) return;
  if (exName && $('workoutDate').value !== exDate) { $('workoutDate').value = exDate; renderToday(); }
  renderRestNext();
  setMode('rest');
  tickRest();
}
// Done resting (start the set, finish, discard): the timer goes away.
function endRest() {
  rest.on = false;
  syncWake();
  clearInterval(rest.timer);
  document.body.classList.remove('rest-over', 'rest-min');
  $('restPill').classList.add('hidden');
}
function startNextSet() {
  endRest();
  setMode('log');
  renderLog();
}

/* =====================================================================
   Today
   ===================================================================== */
function dayEntries(date) { return workouts.filter(w => w.date === date); }

// "Chest day": the body region worked as a primary muscle by the most exercises.
function dayTitle(date, names) {
  const counts = new Map();
  names.forEach(n => new Set((profileFor(n)?.primary || []).map(muscleRegion)).forEach(r => counts.set(r, (counts.get(r) || 0) + 1)));
  const regions = [...counts].sort((a, b) => b[1] - a[1]).map(([r]) => r);
  const label = r => ({ Legs: 'Leg', Abs: 'Core', Arms: 'Arm' }[r] || r);
  return { title: regions.length ? `${label(regions[0])} day` : weekday(date), regions };
}

// Working sets each muscle got on this day (primary 1, secondary ½), with
// the open exercise's logged sets when it belongs to this day.
function dayMuscles(date, live) {
  const counts = Object.fromEntries(MUSCLES.map(([m]) => [m, 0]));
  const add = (name, n) => { const p = profileFor(name); if (n && hasMuscles(p)) addVolume(counts, p, n); };
  dayEntries(date).forEach(w => add(w.exercise, w.sets.filter(x => x.working).length));
  if (live) openSlots().forEach(o => add(o.exName, workingDone(o)));
  return MUSCLES.filter(([m]) => counts[m] > 0).map(([m, label]) => ({ m, label, n: counts[m] })).sort((a, b) => b.n - a.n);
}

// Optional extras (Settings → Preferences): weight moved and new PRs.
function dayExtras(date, entries, live) {
  const u = unit(), out = [];
  if (settings.showVolume) {
    let volume = 0;
    // Bodyweight exercises count bodyweight + added weight; holds don't count.
    [...entries.map(w => ({ sets: w.sets, unit: w.unit || 'lbs', kind: entryKind(w), bw: bodyweightIn(w.unit || 'lbs', w) })),
      ...(live ? [{ sets: doneSets(), unit: u, kind, bw: bw() }] : [])]
      .forEach(e => e.kind !== 'time' && e.sets.forEach(x => {
        volume += convertWeight(((e.kind === 'bodyweight' ? e.bw : 0) + Number(x.weight)) * Number(x.reps), e.unit, u);
      }));
    out.push([volume >= 1000 ? `${round1(volume / 1000)}k` : String(Math.round(volume)), `${shortUnit()} moved`]);
  }
  if (settings.showPRs) {
    const prs = entries.filter(w => {
      if (w.isDeload) return false;
      const earlier = workouts.filter(x => !x.isDeload && x.id !== w.id && exKey(x.exercise) === exKey(w.exercise) &&
        (x.date < w.date || (x.date === w.date && String(x.createdAt) < String(w.createdAt))));
      return earlier.length && (entryBest(w) || 0) > Math.max(...earlier.map(x => entryBest(x) || 0)) + 1e-6;
    }).length;
    out.push([prs, prs === 1 ? 'New PR' : 'New PRs', prs > 0]);
  }
  return out;
}

function renderToday() {
  const date = $('workoutDate').value, today = localDateStr(new Date());
  $('dateText').textContent = isDateStr(date) ? longDate(date) : 'Pick a date';
  $('dateLine').classList.toggle('not-today', date !== today);
  renderBackupBanner();

  const entries = dayEntries(date);
  const live = !!exName && exDate === date;   // the open exercise belongs to this day
  const names = [...entries.map(w => w.exercise), ...(live ? openSlots().map(o => o.exName) : [])];
  const { title, regions } = dayTitle(date, names);
  $('dayTitle').textContent = title;
  $('daySub').textContent = names.length ? `${regions.join(' · ')}${regions.length ? ' · ' : ''}${plural(new Set(names.map(exKey)).size, 'exercise')}` : 'Nothing logged yet';

  // Monday-first week around the chosen date; tap a day to log there.
  const d = new Date(date + 'T00:00:00'), monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const trained = new Set(workouts.map(w => w.date));
  $('weekStrip').dataset.week = localDateStr(monday);
  $('weekStrip').innerHTML = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday); day.setDate(monday.getDate() + i);
    const ds = localDateStr(day), label = day.toLocaleDateString(undefined, { weekday: 'narrow' });
    const cls = `${trained.has(ds) ? ' trained' : ''}${ds === date ? ' selected' : ''}${ds === today ? ' today' : ''}`;
    return `<button type="button" class="day-dot${cls}" data-date="${ds}" aria-label="${longDate(ds)}${trained.has(ds) ? ', trained' : ''}" ${ds > today ? 'disabled' : ''}><span>${label}</span><i></i></button>`;
  }).join('');

  // Each muscle's bar: this day's sets as a share of its weekly goal.
  const muscles = dayMuscles(date, live);
  $('dayMuscles').innerHTML = muscles.map(({ m, label, n }) => {
    const goal = settings.goals[m];
    return `<div class="dm-row"><span class="dm-name">${label}</span>
      <span class="dm-n">${round1(n)}${goal ? `<small> / ${goal} wk</small>` : ''}</span>
      ${goal ? `<progress max="${goal}" value="${Math.min(n, goal)}" aria-label="${label}: ${round1(n)} of ${goal} weekly sets today"></progress>` : '<span class="dm-nogoal"></span>'}</div>`;
  }).join('');
  $('dayMuscles').classList.toggle('hidden', !muscles.length);
  const extras = dayExtras(date, entries, live);
  $('dayStats').innerHTML = extras.map(([v, l, hi]) => `<div class="stat"><strong${hi ? ' class="accent"' : ''}>${v}</strong><span>${l}</span></div>`).join('');
  $('dayStats').classList.toggle('hidden', !extras.length);
  $('dayStats').style.setProperty('--cols', extras.length || 1);

  const notes = entries.filter(w => w.note).length + (live && note ? 1 : 0);
  $('dayNotesBtn').classList.toggle('hidden', !notes);
  $('dayNotesBtn').querySelector('span').textContent = `${notes} ${notes === 1 ? 'note' : 'notes'}`;

  const rows = entries.map(w => {
    const name = findExercise(w.exercise)?.name || w.exercise;
    const pips = w.sets.map(s => `<i${s.working ? '' : ' class="warm"'}></i>`).join('');
    return `<button type="button" class="ex-card" data-edit="${escapeHtml(w.id)}" aria-label="Edit ${escapeHtml(name)} entry">
      <span class="ex-main"><strong>${escapeHtml(name)}</strong><small>${plural(w.sets.length, 'set')} · best ${escapeHtml(entryTopText(w))}${w.isDeload ? ' · deload' : ''}</small></span>
      <span class="pips" aria-hidden="true">${pips}</span></button>`;
  });
  if (live) {
    const n = sets.filter(s => s.done).length;
    rows.unshift(`<button type="button" class="ex-card live" id="resumeExercise">
      <span class="ex-main"><strong>${escapeHtml(exName)}${superset ? ` + ${escapeHtml(superset.other.exName)}` : ''}</strong><small>${superset ? 'Superset' : 'In progress'} · ${n ? `${plural(n, 'set')} logged, ` : ''}set ${active + 1} next</small></span>
      <span class="resume">Resume</span></button>`);
  }
  // A faint suggestion for what to do next, today only, when nothing is open.
  const tip = date === today && !exName ? todaySuggestion(date) : null;
  $('todayList').innerHTML = (rows.join('') || (tip ? '' : '<p class="empty">Nothing logged on this day yet.</p>')) +
    (tip ? `<button type="button" class="suggest-line" data-suggest="${escapeHtml(tip.name)}">
      <span>${rows.length ? 'Next' : 'Try'}: <b>${escapeHtml(tip.name)}</b></span><small>${escapeHtml(tip.why)}</small></button>` : '');
  // While an exercise is open, the main button goes back to it instead.
  $('addExerciseBtn').innerHTML = exName
    ? `${icon('back')}<span>Resume ${escapeHtml(exName)}</span>${exDate !== date ? `<small>${escapeHtml(shortDate(exDate))}</small>` : ''}`
    : `${icon('plus')}<span>Add exercise</span>`;
  $('addExerciseBtn').classList.toggle('resume-btn', !!exName);
}

/* =====================================================================
   Loading, switching, saving
   ===================================================================== */
function loadExercise(name) {
  exName = canonicalName(name);
  recentCelebrated = false;
  exDate = $('workoutDate').value;
  isDeload = false;
  sore = false;
  note = '';
  deloadDismissed = '';
  edited = false;
  kind = typeOf(exName);
  side = perSide(exName);
  hideOver();
  const last = latestRegular(exName);
  sets = last ? setsInUnit(last) : [{ weight: kind === 'weight' ? '' : '0', reps: '', working: true, done: false, touched: false }];
  active = 0;
  saveDraft();
}

function applyDeload() {
  const last = latestRegular(exName);
  if (!last) return;
  isDeload = true;
  // Halve (weight, or reps / seconds for bodyweight and holds), round up, and
  // don't count deload sets as working sets.
  const step = unitStep();
  const half = setsInUnit(last).map(s => (kind === 'weight'
    ? { ...s, weight: String(Math.ceil(Number(s.weight) / 2 / step) * step) }
    : { ...s, reps: String(Math.max(1, Math.ceil(Number(s.reps) / 2))) }));
  sets = [...sets.filter(s => s.done), ...half.map(s => ({ ...s, working: false }))];
  active = sets.findIndex(s => !s.done);
  renderLog();
  saveDraft();
  toast(kind === 'weight' ? 'Deload: weights halved' : kind === 'time' ? 'Deload: holds halved' : 'Deload: reps halved');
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
    workouts.push({
      id: draftId, date: exDate, exercise, unit: unit(), sets: done, sore, isDeload,
      ...(kind !== 'weight' ? { kind } : {}), ...(side ? { side } : {}),
      // Bodyweight at the time, so later changes to it don't rewrite history.
      ...(kind !== 'weight' && hasBodyweight() ? { bodyweight: round1(bw()) } : {}),
      ...(note ? { note } : {}), createdAt: new Date().toISOString(),
    });
  }
  return exercise;
}
function saveEntry({ cheered = false } = {}) {
  if (!exName) return;
  if (!openSlots().some(o => o.sets.some(x => x.done))) { toast('Log at least one set first'); return; }
  endRest();
  const before = weeklyVolume().counts;
  const saved = [pushEntry()];
  if (superset) { applySlot(superset.other); superset = null; saved.push(pushEntry()); }
  exName = '';                         // so the re-render after saving shows Today
  saveWorkouts();
  clearDraft();
  lastSaveAt = Date.now();
  const after = weeklyVolume().counts;
  const justMet = MUSCLES.filter(([m]) => settings.goals[m] && before[m] < settings.goals[m] && after[m] >= settings.goals[m]).map(([, l]) => l);
  resetLogForm();
  if (justMet.length) celebrate(`🎉 ${justMet.join(' & ')} goal hit for the week!`);
  else if (!cheered) toast(`${saved.filter(Boolean).join(' & ')} saved`);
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
  if (o.sets.some(x => x.done)) {
    const cur = slot();
    applySlot(o);
    const name = pushEntry();
    saveWorkouts();
    applySlot(cur);
    msg = `${name} saved; carrying on with ${exName}`;
  }
  superset = null;
  saveDraft();
  renderLog();
  toast(msg);
}

/* =====================================================================
   Exercise picker: suggestion, recent, then the library. Filter by body
   region, search by name or muscle; anything else typed becomes new.
   ===================================================================== */
const REGIONS = ['All', 'Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Abs'];
let region = 'All';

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

// The goal muscle furthest behind this week (that this filter can show), and
// the most recently used exercise that works it as a primary muscle.
const shortText = m => `${muscleLabel(m.id)} ${m.short === 1 ? 'is 1 set' : `is ${round1(m.short)} sets`} short of this week's goal`;
// Goal muscles still short this week, furthest behind first.
function behindMuscles() {
  const counts = liveWeekly();
  return MUSCLES.map(([id]) => ({ id, short: settings.goals[id] - counts[id] }))
    .filter(m => settings.goals[m.id] > 0 && m.short > 0).sort((a, b) => b.short - a.short);
}
// The first muscle in the list with an exercise in the pool (most recently used first).
function goalPick(pool, muscles) {
  for (const m of muscles) {
    const pick = pool.find(e => profileFor(e.name)?.primary.includes(m.id));
    if (pick) return { name: pick.name, m };
  }
  return null;
}
function suggestion() {
  const pool = suggestionPool().filter(e => inRegion(e.name) && exKey(e.name) !== exKey(exName));
  const pick = goalPick(pool, behindMuscles());
  return pick ? `<h3>Suggested</h3>${pickRow(pick.name, shortText(pick.m), ' suggest')}` : '';
}

// Today's faint suggestion. Mixes what's done today with what's behind:
// once you've started, stay on the day's muscle group (your usual next
// exercise if it helps a goal, else the group's furthest-behind muscle);
// on an empty day, the muscle furthest behind that you didn't train
// yesterday; with no goals set, the group you trained longest ago.
function todaySuggestion(date) {
  const done = new Set(dayEntries(date).map(w => exKey(w.exercise)));
  const pool = suggestionPool().filter(e => !done.has(e.key));
  const behind = behindMuscles();
  const primary = name => profileFor(name)?.primary || [];
  if (done.size) {
    const plan = dayPlan(date), { regions } = dayTitle(date, dayEntries(date).map(w => w.exercise));
    const helps = plan?.next && behind.find(m => primary(plan.next.name).includes(m.id));
    if (helps) return { name: plan.next.name, why: `Your usual next after ${plan.next.after} · ${shortText(helps)}` };
    const here = goalPick(pool, behind.filter(m => regions.includes(muscleRegion(m.id))));
    if (here) return { name: here.name, why: shortText(here.m) };
    if (plan?.next) return { name: plan.next.name, why: `You did this after ${plan.next.after} last time` };
  }
  const y = new Date(date + 'T00:00:00'); y.setDate(y.getDate() - 1);
  const yesterday = new Set(dayEntries(localDateStr(y)).flatMap(w => primary(w.exercise)));
  const pick = goalPick(pool, behind.filter(m => !yesterday.has(m.id))) || goalPick(pool, behind);
  if (pick) return { name: pick.name, why: shortText(pick.m) };
  if (behind.length || !workouts.length) return null;
  // No goals: rotate to the body region trained longest ago.
  const lastDone = new Map(), uses = new Map();
  [...workouts].sort((a, b) => a.date.localeCompare(b.date)).forEach(w => primary(w.exercise).forEach(m => {
    const r = muscleRegion(m);
    lastDone.set(r, w.date);
    if (!done.has(exKey(w.exercise))) uses.set(r, [...(uses.get(r) || []), w.exercise]);
  }));
  const [region, last] = [...lastDone].filter(([r]) => uses.get(r)?.length).sort((a, b) => a[1].localeCompare(b[1]))[0] || [];
  if (!region || last >= date) return null;
  const counts = new Map(); uses.get(region).forEach(n => counts.set(exKey(n), (counts.get(exKey(n)) || 0) + 1));
  const key = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const days = Math.round((new Date(date) - new Date(last)) / 864e5);
  return { name: findExercise(key)?.name || key, why: `${region} last trained ${days === 1 ? 'yesterday' : `${days} days ago`}` };
}

// When the day already has exercises: what you did right after the latest one
// the last time you did it, then what you usually do for the day's main
// muscle group (most-logged first). Exercises done today are left out.
function dayPlan(date) {
  const byTime = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  const today = dayEntries(date).sort(byTime);
  if (!today.length) return null;
  const doneToday = new Set([...today.map(w => exKey(w.exercise)), exKey(exName)]);
  const lastKey = exKey(today.at(-1).exercise);
  const nameOf = k => findExercise(k)?.name || k;

  let next = null;
  const earlier = [...new Set(workouts.filter(w => w.date < date && exKey(w.exercise) === lastKey).map(w => w.date))].sort().reverse();
  for (const d of earlier) {
    const seq = dayEntries(d).sort(byTime).map(w => exKey(w.exercise));
    const after = seq.slice(seq.indexOf(lastKey) + 1).find(k => !doneToday.has(k));
    if (after) { next = { name: nameOf(after), after: nameOf(lastKey), date: d }; break; }
  }

  const { regions } = dayTitle(date, today.map(w => w.exercise));
  const region = regions[0];
  const counts = new Map();
  if (region) workouts.forEach(w => {
    const k = exKey(w.exercise);
    if (doneToday.has(k) || (next && k === exKey(next.name))) return;
    if ((profileFor(w.exercise)?.primary || []).some(m => muscleRegion(m) === region)) counts.set(k, (counts.get(k) || 0) + 1);
  });
  const usual = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => nameOf(k));
  return next || usual.length ? { next, usual, region } : null;
}

function renderPicker() {
  $('regionChips').innerHTML = REGIONS.map(r => `<button type="button" class="chip${r === region ? ' on' : ''}" data-region="${r}" aria-pressed="${r === region}">${r}</button>`).join('');
  const typed = $('exerciseSearch').value.trim(), q = exKey(typed), pool = suggestionPool().filter(e => inRegion(e.name));
  let html = '';
  if (!q) {
    const plan = region === 'All' ? dayPlan($('workoutDate').value) : null;
    const shown = new Set([...(plan?.next ? [exKey(plan.next.name)] : []), ...(plan?.usual || []).map(exKey)]);
    const recent = exerciseIndex().filter(e => inRegion(e.name) && !shown.has(e.key)).slice(0, 6);
    const rest = pool.filter(e => !recent.some(r => r.key === e.key) && !shown.has(e.key)).sort((a, b) => a.name.localeCompare(b.name));
    html = (plan?.next ? `<h3>Up next</h3>${pickRow(plan.next.name, `You did this after ${plan.next.after} on ${shortDate(plan.next.date)}`, ' suggest')}` : '') +
      (plan?.usual.length ? `<h3>Your usual ${plan.region.toLowerCase()} exercises</h3>${plan.usual.map(n => pickRow(n)).join('')}` : '') +
      (plan?.next ? '' : suggestion()) + (recent.length ? `<h3>Recent</h3>${recent.map(e => pickRow(e.name)).join('')}` : '') +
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

function openPicker(mode = 'add') {
  pickerMode = mode;
  $('pickerTitle').textContent = mode === 'partner' ? `Superset with ${exName}` : 'Add exercise';
  $('pickerDialog').classList.remove('searching');
  $('exerciseSearch').value = '';
  region = 'All';
  renderPicker();
  $('pickerDialog').showModal();
  $('pickerList').scrollTop = 0;
}

function choose(name) {
  if (pickerMode === 'partner') {
    $('pickerDialog').close();
    pickerMode = 'add';
    if (exKey(name) === exKey(exName)) { toast('Pick a different exercise'); return; }
    startSuperset(name);
    return;
  }
  if (exName && exKey(name) !== exKey(exName) && hasProgress() &&
      !confirm(`Switch to ${canonicalName(name)}? The sets logged for ${exName} will be discarded.`)) return;
  $('pickerDialog').close();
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
  if ($('workoutDate').value !== exDate) $('workoutDate').value = exDate;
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
  try {
    if (!exName) return localStorage.removeItem(STORAGE.draft);
    localStorage.setItem(STORAGE.draft, JSON.stringify({
      id: draftId, savedAt: new Date().toISOString(), date: exDate,
      exercise: exName, unit: unit(), kind, side, isDeload, sore, note, edited, active, sets,
      ...(superset ? { superset: { lead: superset.lead, other: superset.other } } : {}),
    }));
  } catch { /* storage full or unavailable: nothing else to do */ }
}
function clearDraft() {
  localStorage.removeItem(STORAGE.draft);
  draftId = newId();
}
function restoreDraft() {
  let d;
  try { d = JSON.parse(localStorage.getItem(STORAGE.draft)); } catch { /* corrupt draft */ }
  if (!d || typeof d !== 'object') return;
  if (d.id && workouts.some(w => w.id === d.id)) return clearDraft(); // already saved
  if (!String(d.exercise || '').trim() || !Array.isArray(d.sets) || !d.sets.length) return clearDraft();
  draftId = d.id || newId();
  exName = String(d.exercise).trim();
  kind = ['weight', 'bodyweight', 'time'].includes(d.kind) ? d.kind : typeOf(exName);
  side = d.side ?? perSide(exName);
  isDeload = !!d.isDeload;
  sore = !!d.sore;
  note = String(d.note || '');
  edited = d.edited ?? true;
  sets = d.sets.map(s => ({ weight: String(s.weight ?? ''), reps: String(s.reps ?? ''), working: !!s.working, done: !!s.done, touched: !!s.touched }));
  active = Math.min(Math.max(0, Number(d.active) || 0), sets.length - 1);
  const o = d.superset?.other;
  if (o && String(o.exName || '').trim() && Array.isArray(o.sets) && o.sets.length && !workouts.some(w => w.id === o.draftId)) {
    superset = { lead: String(d.superset.lead || exKey(exName)), other: {
      ...o, exName: String(o.exName).trim(), draftId: o.draftId || newId(), active: Math.min(Math.max(0, Number(o.active) || 0), o.sets.length - 1),
      kind: ['weight', 'bodyweight', 'time'].includes(o.kind) ? o.kind : typeOf(o.exName), side: !!o.side,
      sets: o.sets.map(s => ({ weight: String(s.weight ?? ''), reps: String(s.reps ?? ''), working: !!s.working, done: !!s.done, touched: !!s.touched })),
    } };
  }
  if (isDateStr(d.date)) $('workoutDate').value = d.date;
  exDate = $('workoutDate').value;
  setMode('log');
  refreshLog();
  toast('Unfinished exercise restored');
}

/* =====================================================================
   Hooks for other screens
   ===================================================================== */
// Re-renders the Train tab (called after any data change).
export function refreshLog() {
  renderToday();
  if (exName && mode !== 'today') renderLog();
}
export function onExerciseRenamed(oldKey, newName) {
  if (exKey(exName) === oldKey) exName = newName;
  if (superset && exKey(superset.other.exName) === oldKey) superset.other.exName = newName;
  if (superset?.lead === oldKey) superset.lead = exKey(newName);
}
export function onExerciseDeleted(key) {
  if (superset && exKey(superset.other.exName) === key) superset = null;
  if (exKey(exName) === key) { if (superset) { applySlot(superset.other); superset = null; } else { resetLogForm(); clearDraft(); } }
}
// After the weight unit changes: re-prefill an untouched exercise in the new unit.
export function onUnitChanged() {
  if (exName && !edited) loadExercise(exName);
  refreshLog();
}

// Back to the Today screen (used by the phone's back button). An exercise in
// progress stays open, and a running rest timer keeps going as the small pill.
export function showToday() {
  if (hold.phase) stopHold(true);
  setMode('today');
  renderToday();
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
    const step = d.step();
    const v = Math.max(d.min(), roundTo(drag.start - Math.round((e.clientX - drag.x) / TICK) * step, step));
    if (String(v) === sets[active][d.field]) return;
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
  const date = $('workoutDate');
  date.value = localDateStr(new Date());
  date.addEventListener('change', () => {
    if (!isDateStr(date.value)) date.value = localDateStr(new Date());
    refreshLog();
  });
  $('dateLine').addEventListener('click', e => {
    if (e.target === date) return;
    e.preventDefault();
    try { date.showPicker(); } catch { date.focus(); }
  });
  // Swipe the week strip for the previous / next week (same weekday, never past today).
  const justSwiped = swipeSideways($('weekStrip'), dir => {
    const d = new Date(date.value + 'T00:00:00'), today = localDateStr(new Date());
    d.setDate(d.getDate() - 7 * dir);
    let next = localDateStr(d);
    if (next > today) next = today;
    if (next === date.value) return;
    date.value = next;
    feel();
    refreshLog();
    const strip = $('weekStrip');
    strip.classList.remove('slide-left', 'slide-right');
    void strip.offsetWidth;
    strip.classList.add(dir > 0 ? 'slide-right' : 'slide-left');
  });
  $('weekStrip').addEventListener('click', e => {
    if (justSwiped()) return;
    const b = e.target.closest('[data-date]');
    if (!b || b.disabled) return;
    date.value = b.dataset.date;
    refreshLog();
  });
  $('todayList').addEventListener('click', e => {
    if (e.target.closest('#resumeExercise')) { resume(); return; }
    const tip = e.target.closest('[data-suggest]');
    if (tip) { choose(tip.dataset.suggest); return; }
    const row = e.target.closest('[data-edit]');
    if (row) openEntryEditor(row.dataset.edit);
  });
  $('addExerciseBtn').addEventListener('click', () => (exName ? resume() : openPicker()));

  // Logging screen
  $('logHome').addEventListener('click', showToday);
  $('logTitle').addEventListener('click', openDetails);
  $('logMore').addEventListener('click', openDetails);
  $('setList').addEventListener('click', e => {
    const del = e.target.closest('[data-del]'), sel = e.target.closest('[data-sel]');
    if (del) removeSet(Number(del.dataset.del));
    else if (sel) select(Number(sel.dataset.sel));
  });
  document.querySelectorAll('[data-nudge]').forEach(b => b.addEventListener('click', () => nudge(b.dataset.nudge, Number(b.dataset.dir))));
  $('weightInput').addEventListener('input', e => { sets[active].weight = e.target.value; afterEdit(); });
  $('repsInput').addEventListener('input', e => { if (hold.phase) stopHold(false); hideOver(); sets[active].reps = e.target.value; drawDial(DIALS.reps, e.target.value); afterEdit(); });
  $('overBtn').addEventListener('click', () => {
    sets[active].reps = String(num(sets[active].reps) + over);
    $('repsInput').value = sets[active].reps;
    hideOver();
    afterEdit();
  });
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
    const date = $('workoutDate').value;
    openDayNotes(date, exName && exDate === date && note ? [{ name: `${exName} (in progress)`, note }] : []);
  });
  $('logSet').addEventListener('click', logSet);
  $('holdBtn').addEventListener('click', () => (hold.phase === 'ready' ? stopHold(false) : hold.phase ? stopHold(true) : startHold()));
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
    saveEntry({ cheered: cheer(active) });
  });
  $('finishSkip').addEventListener('click', () => { $('finishDialog').close(); saveEntry(); });
  $('finishCancel').addEventListener('click', () => $('finishDialog').close());
  $('finishExercise').addEventListener('click', finishExercise);

  // Rest timer
  $('restMinus').addEventListener('click', () => adjustRest(-15));
  $('restPlus').addEventListener('click', () => adjustRest(15));
  $('restSkip').addEventListener('click', startNextSet);
  $('restMin').addEventListener('click', minimizeRest);
  swipeDown($('restScreen'), minimizeRest);
  $('restPill').addEventListener('click', openRest);
  $('restFinish').addEventListener('click', finishExercise);
  document.addEventListener('visibilitychange', () => { if (mode === 'rest') tickRest(); });

  // Picker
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
    if (first) choose(first.dataset.pick);
  });
  $('regionChips').addEventListener('click', e => {
    const b = e.target.closest('[data-region]');
    if (b) { region = b.dataset.region; renderPicker(); }
  });
  $('pickerList').addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (b) choose(b.dataset.pick);
  });
  $('pickerClose').addEventListener('click', () => $('pickerDialog').close());
  $('pickerDialog').addEventListener('close', () => { pickerMode = 'add'; });
  // Pull the picker down to close it, but only from the top of the list, so
  // scrolling the list (and the search row at the bottom) still works.
  swipeDown($('pickerDialog'), () => $('pickerDialog').close(),
    e => !e.target.closest('.sheet-bottom') && (!e.target.closest('#pickerList') || $('pickerList').scrollTop <= 0));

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
  ['pickerDialog', 'detailSheet'].forEach(id => closeOnBackdrop($(id)));

  window.addEventListener('pagehide', saveDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(); });
  setMode('today');
  renderToday();
  restoreDraft();
}
