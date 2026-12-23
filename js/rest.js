// The rest timer: countdown ring, the small pill when minimized, and keeping
// it going if the phone closes the app in the background.
import { STORAGE } from './config.js';
import { $ } from './util.js';
import { keepAwake } from './ui.js';

const RING = 2 * Math.PI * 124;        // rest ring circumference
export const rest = { on: false, end: 0, total: 0, timer: 0, buzzed: false }; // on: running, open or minimized

const showing = () => document.body.dataset.mode === 'rest';
const clock = secs => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

function remember() {
  try {
    if (rest.on) localStorage.setItem(STORAGE.rest, JSON.stringify({ end: rest.end, total: rest.total, sub: $('restSub').textContent }));
    else localStorage.removeItem(STORAGE.rest);
  } catch { /* storage unavailable: the timer still runs */ }
}
function run() {
  rest.on = true;
  keepAwake('rest', true);
  clearInterval(rest.timer);
  rest.timer = setInterval(tickRest, 250);
  tickRest();
}

export function startTimer(seconds, sub) {
  Object.assign(rest, { total: seconds, end: Date.now() + seconds * 1000, buzzed: false });
  $('restSub').textContent = sub;
  run();
  remember();
}
// Picks up a timer that was running when the app was closed.
export function restoreTimer() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE.rest)); } catch { /* unreadable: no timer */ }
  if (!saved || !(Number(saved.end) > Date.now()) || !(Number(saved.total) > 0)) return endRest();
  Object.assign(rest, { total: Number(saved.total), end: Number(saved.end), buzzed: false });
  $('restSub').textContent = String(saved.sub || '');
  run();
}

export function tickRest() {
  const left = Math.max(0, (rest.end - Date.now()) / 1000);
  $('restTime').textContent = clock(Math.ceil(left));
  $('restOf').textContent = left > 0 ? `of ${clock(rest.total)} rest` : 'Time to lift';
  $('restRing').style.strokeDashoffset = String(RING * (1 - left / Math.max(1, rest.total)));
  document.body.classList.toggle('rest-over', rest.on && left <= 0);
  if (left <= 0 && !rest.buzzed) { rest.buzzed = true; navigator.vibrate?.([200, 100, 200]); }
  $('restPillTime').textContent = left > 0 ? $('restTime').textContent : 'Rest over';
  syncPill();
}
export function syncPill() {
  $('restPill').classList.toggle('hidden', !rest.on || showing());
  document.body.classList.toggle('rest-min', rest.on && !showing());
}
export function adjustRest(sec) {
  rest.end = Math.max(Date.now(), rest.end + sec * 1000);
  rest.total = Math.max(rest.total, Math.ceil((rest.end - Date.now()) / 1000));
  if (sec > 0) rest.buzzed = false;
  tickRest();
  remember();
}
// Done resting (start the set, finish, discard): the timer goes away.
export function endRest() {
  rest.on = false;
  keepAwake('rest', false);
  clearInterval(rest.timer);
  document.body.classList.remove('rest-over');
  syncPill();
  remember();
}
