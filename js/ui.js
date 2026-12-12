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

export function celebrate(message) {
  toast(message, true);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), '#ffd36e', '#7cc4ff', '#ff9bd2', '#b39dff'];
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < 70; i++) {
    const piece = document.createElement('i');
    // Random per piece, so these stay on the element rather than in the stylesheet.
    piece.style.left = Math.random() * 100 + 'vw';
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
    piece.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    piece.style.setProperty('--d', (1.4 + Math.random() * 1.2) + 's');
    piece.style.setProperty('--delay', (Math.random() * .3) + 's');
    box.appendChild(piece);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3200);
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
