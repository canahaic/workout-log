// Shared bits of UI: toast messages, the goal celebration, progress bars.
import { $ } from './util.js';

// Which screen is showing (set by app.js).
export const nav = { view: 'log' };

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

export const progressBar = (done, goal, label) =>
  `<progress max="${goal}" value="${Math.min(done, goal)}" aria-label="${label} working sets"></progress>`;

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
