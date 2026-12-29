// Shared bits of UI: toast messages, the goal celebration, progress bars.
import { $ } from './util.js';

// Which screen is showing (set by app.js).
export const nav = { view: 'train' };

let toastTimer;
export function toast(message, party = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('party', party);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), party ? 3200 : 1800);
}

// size: 'small' (a recent best: a quick sprinkle), 'normal' (a weekly goal)
// or 'big' (an all-time best: a long shower and a glow around the screen).
export function celebrate(message, { size = 'normal' } = {}) {
  toast(message, true);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const count = { small: 18, normal: 70, big: 160 }[size];
  const colors = [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), '#ffd36e', '#7cc4ff', '#ff9bd2', '#b39dff'];
  const box = document.createElement('div');
  box.className = `confetti ${size}`;
  if (size === 'big') box.appendChild(Object.assign(document.createElement('b'), { className: 'flash' }));
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('i');
    // Random per piece, so these stay on the element rather than in the stylesheet.
    piece.style.left = Math.random() * 100 + 'vw';
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
    piece.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    piece.style.setProperty('--d', (size === 'small' ? 0.9 + Math.random() * 0.5 : size === 'big' ? 2 + Math.random() * 1.6 : 1.4 + Math.random() * 1.2) + 's');
    piece.style.setProperty('--delay', (Math.random() * .3) + 's');
    box.appendChild(piece);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), size === 'big' ? 4200 : 3200);
}

// Number inputs size to their value so the unit sits right after it.
export const fitInput = input => input.style.setProperty('--chars', Math.max(1, input.value.length || 1));

// drop: sets about to leave the count, shown faded at the end of the bar.
// next: the next sets to leave it on a normal week. A tick marks where the bar will
// end then, unless it stays full or empties.
export function progressBar(done, goal, label, drop = 0, next = 0) {
  const bar = `<progress max="${goal}" value="${Math.min(done, goal)}" aria-label="${label} working sets"></progress>`;
  const end = Math.min(1, done / goal), from = Math.max(0, done - drop) / goal;
  const left = (done - next) / goal;
  if (!drop && next && left > 0 && left < 1) return `<div class="bar-tick">${bar}<i style="--at:${Math.round(left * 100)}%"></i></div>`;
  return drop && end > from ? `<div class="bar-drop">${bar}<i style="--from:${Math.round(from * 100)}%;--part:${Math.round((end - from) * 100)}%"></i></div>` : bar;
}

// Close a sheet when the dimmed area outside it is tapped. The tap must start
// there too: a layout change mid-tap (like the search box moving) can make the
// release land on the sheet's backdrop without the person aiming for it.
export function closeOnBackdrop(dialog) {
  let downOnBackdrop = false;
  dialog.addEventListener('pointerdown', e => { downOnBackdrop = e.target === dialog; });
  dialog.addEventListener('click', e => { if (e.target === dialog && downOnBackdrop) dialog.close(); downOnBackdrop = false; });
}

// Swipe down to dismiss (sheets, the rest timer). The element follows the
// finger; a long or quick enough pull calls dismiss(), anything less snaps
// back. canStart(event) decides whether a touch may begin a pull, e.g. only
// while the list inside is scrolled to the top, so scrolling still works.
export function swipeDown(el, dismiss, canStart = () => true) {
  let y0 = null, dy = 0, t0 = 0, pulling = false;
  const reset = () => { el.style.transform = ''; el.style.transition = ''; };
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !canStart(e)) { y0 = null; return; }
    y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; pulling = false;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (!pulling && dy < 10) { if (dy < -10) y0 = null; return; } // an upward move is a scroll
    pulling = true;
    e.preventDefault();
    el.style.transition = 'none';
    el.style.transform = `translateY(${Math.max(0, dy)}px)`;
  }, { passive: false });
  // The phone took over the touch (a call, a system gesture): snap back.
  el.addEventListener('touchcancel', () => { y0 = null; pulling = false; reset(); });
  el.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null;
    if (!pulling) return;
    const flick = dy > 50 && Date.now() - t0 < 250;
    el.style.transition = 'transform .2s ease-out';
    if (dy > 120 || flick) {
      el.style.transform = 'translateY(100%)';
      setTimeout(() => { reset(); dismiss(); }, 180);
    } else {
      el.style.transform = '';
      setTimeout(reset, 200);
    }
  });
}

/* ---------- Dial feedback: a tiny vibration and a short "tock" ---------- */
// The sound is synthesized (no audio file): a burst of filtered noise for the
// crisp edge plus a quick falling blip for body. Both can be switched off in
// Settings → Preferences.
let audio = null, noise = null, lastTick = 0;
function audioReady() {
  if (audio) return audio;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audio = new Ctx();
  noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.03), audio.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  return audio;
}
// Phones only allow sound after a tap; unlock it on the first one.
document.addEventListener('pointerdown', () => { const a = audioReady(); if (a?.state === 'suspended') a.resume(); }, { capture: true, passive: true });

export function tick({ haptics = true, sound = true } = {}) {
  const now = performance.now();
  if (now - lastTick < 28) return;      // a fast spin shouldn't buzz continuously
  lastTick = now;
  if (haptics) navigator.vibrate?.(6);
  if (!sound) return;
  const a = audioReady();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime;
  const src = a.createBufferSource(); src.buffer = noise;
  const band = a.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 3200; band.Q.value = 1.3;
  const g1 = a.createGain(); g1.gain.setValueAtTime(0.16, t); g1.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
  src.connect(band).connect(g1).connect(a.destination);
  src.start(t); src.stop(t + 0.03);
  const osc = a.createOscillator(); osc.type = 'sine';
  osc.frequency.setValueAtTime(1500, t); osc.frequency.exponentialRampToValueAtTime(650, t + 0.02);
  const g2 = a.createGain(); g2.gain.setValueAtTime(0.09, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  osc.connect(g2).connect(a.destination);
  osc.start(t); osc.stop(t + 0.035);
}
// A short beep for the get-ready countdown (higher on "go").
export function beep(high = false) {
  const a = audioReady();
  if (!a || a.state !== 'running') return;
  const t = a.currentTime, osc = a.createOscillator(), g = a.createGain();
  osc.frequency.value = high ? 1320 : 880;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + (high ? 0.35 : 0.12));
  osc.connect(g).connect(a.destination); osc.start(t); osc.stop(t + 0.4);
}

/* ---------- Keep the screen on while a timer runs ---------- */
// Each timer asks for itself; the screen may sleep once none needs it.
let lock = null;
const awakeFor = new Set();
export function keepAwake(who, on) {
  if (on) awakeFor.add(who); else awakeFor.delete(who);
  syncLock();
}
async function syncLock() {
  if (!awakeFor.size) { lock?.release(); lock = null; return; }
  if (lock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (lock || !awakeFor.size) { got.release(); return; }
    lock = got;
    got.addEventListener('release', () => { if (lock === got) lock = null; });
  } catch { /* not allowed (battery saver etc.): the timer still works */ }
}
// The browser drops the lock when the app is hidden; take it again on return.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncLock(); });
