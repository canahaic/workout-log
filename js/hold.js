// Timed holds: a get-ready countdown (Settings → Training), then a countdown
// from the planned seconds. At zero the screen flashes and the count carries
// on into overtime. On stop: past zero, the set gets the planned time and
// "+N s over" can add the rest (reaching for the phone shouldn't count);
// before zero, the time held.
import { $, num } from './util.js';
import { settings } from './store.js';
import { beep, fitInput, keepAwake } from './ui.js';

export const hold = { phase: '', start: 0, readyEnd: 0, timer: 0, target: 0, shown: null, zeroed: false }; // phase: '' | ready | hold
let over = 0;                          // seconds held past the target, offered as "+N s"
// Set by log.js: set() = the set on screen (null if none), perSide(),
// changed() after the seconds change, redraw() to put the planned value back.
let hooks = null;

const clock = secs => `${secs < 0 ? '+' : ''}${Math.floor(Math.abs(secs) / 60)}:${String(Math.abs(secs) % 60).padStart(2, '0')}`;

function startHold() {
  hideOver();
  Object.assign(hold, { target: Math.max(0, num(hooks.set().reps) || 0), shown: null, zeroed: false });
  clearInterval(hold.timer);
  $('holdBtn').classList.add('running');
  document.body.classList.add('holding');
  if (settings.holdCountdown > 0) {
    hold.phase = 'ready';
    hold.readyEnd = Date.now() + settings.holdCountdown * 1000;
  } else beginHold();
  hold.timer = setInterval(tickHold, 100);
  keepAwake('hold', true);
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
  fitInput($('repsInput'));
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
    showHold(secs, `SECONDS${hooks.perSide() ? ' / SIDE' : ''}`);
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
export function stopHold(keep) {
  if (!hold.phase) return;
  const phase = hold.phase, held = Math.floor((Date.now() - hold.start) / 1000);
  clearInterval(hold.timer);
  hold.phase = '';
  document.body.classList.remove('holding', 'hold-zero');
  $('holdBtn').classList.remove('running');
  $('holdLabel').textContent = 'Start hold';
  keepAwake('hold', false);
  const s = hooks.set();
  if (!s) return;
  if (keep && phase === 'hold' && held > 0) {
    if (hold.target && held >= hold.target) {
      s.reps = String(hold.target);
      over = held - hold.target;
      if (over > 0) showOver(s);
    } else s.reps = String(held);
    $('repsInput').value = s.reps;
    hooks.changed();
  } else {
    $('repsInput').value = s.reps;
    hooks.redraw();
  }
}
function showOver(s) {
  $('overBtn').innerHTML = `<svg class="icon"><use href="#i-plus"/></svg><span>${over} s over the target. Tap to add it (${num(s.reps) + over} s)</span>`;
  $('overBtn').classList.remove('hidden');
}
export function hideOver() { over = 0; $('overBtn').classList.add('hidden'); }

export function initHold(h) {
  hooks = h;
  $('holdBtn').addEventListener('click', () => (hold.phase ? stopHold(hold.phase === 'hold') : startHold()));
  $('overBtn').addEventListener('click', () => {
    const s = hooks.set();
    s.reps = String(num(s.reps) + over);
    $('repsInput').value = s.reps;
    hideOver();
    hooks.changed();
  });
}
