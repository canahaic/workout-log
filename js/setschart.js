// Weekly sets over time, on the Progress screen: each muscle's working sets in
// the 7 days up to a date, as one line per muscle. The buttons under it turn
// muscles on and off, and are also the legend and the readout.
// Up to 4 weeks there's a point for every day. That count jumps up and down with
// every workout, so longer ranges get one point a week, counting each set once.
import { MUSCLES, MUSCLE_IDS, muscleLabel } from './config.js';
import { $, addDays, localDateStr, longDate, round1, shortDate } from './util.js';
import { workouts, settings, uiState, saveUiState } from './store.js';
import { rollingSets } from './analysis.js';
import { toast } from './ui.js';

// More lines than this can't be told apart. Each muscle that's on holds one of
// the line styles (--s0 to --s5 in style.css) until it's turned off, so the
// others never change color. The last three are dashed as well.
const MOST = 6;
const FIRST = ['chest', 'lats', 'quads', 'hams'];       // on to begin with
const RANGES = [4, 12, 26, 52, 0];                      // weeks; 0 = everything
const HEIGHT = 210;

let days = [], at = -1, layout = null;                  // what's drawn; at = the day looked at (-1 = latest)

// { muscle: style }, checked, as it comes from storage.
function shown() {
  const saved = uiState.setsChart?.on, used = new Set();
  if (!saved || typeof saved !== 'object') return Object.fromEntries(FIRST.map((m, i) => [m, i]));
  return Object.fromEntries(Object.entries(saved).filter(([m, s]) =>
    MUSCLE_IDS.includes(m) && Number.isInteger(s) && s >= 0 && s < MOST && !used.has(s) && used.add(s)));
}
const weeks = () => (RANGES.includes(uiState.setsChart?.weeks) ? uiState.setsChart.weeks : 12);
const save = patch => saveUiState({ setsChart: { on: shown(), weeks: weeks(), ...patch } });

function toggle(m) {
  const on = shown();
  if (m in on) delete on[m];
  else {
    const free = Array.from({ length: MOST }, (_, i) => i).find(i => !Object.values(on).includes(i));
    if (free === undefined) { toast(`Up to ${MOST} at a time. Turn one off first.`); return; }
    on[m] = free;
  }
  save({ on });
  renderSetsChart();
}

const styleOf = css => i => ({ color: css.getPropertyValue(`--s${i}`).trim(), dash: css.getPropertyValue(`--d${i}`).trim().split(/\s+/).map(Number).filter(n => n > 0) });

export function renderSetsChart() {
  const today = localDateStr(new Date()), on = shown(), n = weeks();
  const first = workouts.reduce((a, w) => (w.date < a ? w.date : a), today), start = n ? addDays(today, 1 - 7 * n) : first;
  days = workouts.length ? rollingSets(start > first ? start : first, today) : [];
  if (days.length > 28) {
    const full = addDays(first, 6);                     // the first whole week logged
    days = days.filter((d, i) => (days.length - 1 - i) % 7 === 0 && d.date >= full);
  }
  at = -1;
  $('setsRange').value = String(n);
  $('setsCard').classList.toggle('hidden', !workouts.length);
  $('setsTitle').classList.toggle('hidden', !workouts.length);
  $('setsToggles').innerHTML = MUSCLES.map(([m, label]) => `<button type="button" class="muscle-switch" data-muscle="${m}" aria-pressed="${m in on}">
      ${m in on ? `<svg viewBox="0 0 18 4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" style="stroke:var(--s${on[m]});stroke-dasharray:var(--d${on[m]})"/></svg>` : ''}${label}<b></b></button>`).join('');
  draw();
}

// The day looked at, in words and on the buttons.
function readout() {
  const d = days.at(at), on = shown();
  if (!d) return;
  $('setsWhen').textContent = d.date === days.at(-1).date ? 'Last 7 days' : `7 days to ${longDate(d.date)}`;
  $('setsToggles').querySelectorAll('[data-muscle]').forEach(b => {
    const m = b.dataset.muscle, goal = settings.goals[m];
    b.querySelector('b').textContent = m in on ? `${round1(d.counts[m])}${goal ? `/${goal}` : ''}` : '';
  });
  const c = $('setsCanvas'), i = at < 0 ? days.length - 1 : at;
  c.setAttribute('aria-valuemax', String(days.length - 1));
  c.setAttribute('aria-valuenow', String(i));
  c.setAttribute('aria-valuetext', `${longDate(d.date)}: ${Object.keys(on).map(m => `${muscleLabel(m)} ${round1(d.counts[m])}`).join(', ') || 'no muscles on'}`);
}

function draw() {
  readout();
  const canvas = $('setsCanvas'), ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  const [line, muted, soft, surface] = ['--line', '--muted', '--soft', '--plot'].map(v => css.getPropertyValue(v).trim());
  const style = styleOf(css), on = Object.entries(shown()), dpr = window.devicePixelRatio || 1;
  const width = Math.max(260, canvas.getBoundingClientRect().width || 300);
  canvas.width = width * dpr;
  canvas.height = HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!days.length) return;

  // Names at the line ends, while there are few enough to fit.
  const named = on.length <= 4 ? on : [];
  ctx.font = '11px system-ui';
  const left = 26, right = 12 + Math.max(0, ...named.map(([m]) => ctx.measureText(muscleLabel(m)).width + 6)), top = 12, bottom = 26;
  const plotW = width - left - right, plotH = HEIGHT - top - bottom, last = days.length - 1;
  // One goal line when everything shown has the same goal.
  const goals = new Set(on.map(([m]) => settings.goals[m])), goal = goals.size === 1 ? [...goals][0] : 0;
  const max = Math.max(goal, 5, ...on.flatMap(([m]) => days.map(d => d.counts[m]))), step = [2, 5, 10, 20, 50].find(s => max / s <= 5) || 100;
  const hi = Math.ceil(max / step) * step;
  const x = i => (last ? left + i * plotW / last : left + plotW), y = v => top + (1 - v / hi) * plotH;
  layout = { left, plotW, last };

  ctx.lineWidth = 1; ctx.strokeStyle = line; ctx.fillStyle = muted; ctx.textAlign = 'right';
  for (let v = 0; v <= hi; v += step) {
    const yy = Math.round(y(v)) + .5;
    ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(left + plotW, yy); ctx.stroke();
    ctx.fillText(String(v), left - 7, yy + 4);
  }
  ctx.font = '10px system-ui';
  [...new Set([0, Math.floor(last / 2), last])].forEach(i => {
    ctx.textAlign = i === last ? 'right' : i ? 'center' : 'left';
    ctx.fillText(shortDate(days[i].date), x(i), HEIGHT - 7);
  });
  if (goal) {
    const yy = Math.round(y(goal)) + .5;
    ctx.strokeStyle = muted; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(left + plotW, yy); ctx.stroke();
    ctx.setLineDash([]); ctx.textAlign = 'left';
    ctx.fillText(`Goal ${goal}`, left + 4, yy - 4);
  }

  const dot = (i, v, color) => {
    ctx.fillStyle = surface; ctx.beginPath(); ctx.arc(x(i), y(v), 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x(i), y(v), 4, 0, Math.PI * 2); ctx.fill();
  };
  if (at >= 0) {
    ctx.strokeStyle = soft; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x(at), top); ctx.lineTo(x(at), top + plotH); ctx.stroke();
  }
  ctx.lineWidth = 2; ctx.lineJoin = 'round';
  on.forEach(([m, s]) => {
    const { color, dash } = style(s);
    ctx.strokeStyle = color; ctx.setLineDash(dash);
    ctx.beginPath();
    days.forEach((d, i) => (i ? ctx.lineTo(x(i), y(d.counts[m])) : ctx.moveTo(x(i), y(d.counts[m]))));
    ctx.stroke();
  });
  ctx.setLineDash([]);
  on.forEach(([m, s]) => dot(at < 0 ? last : at, days.at(at).counts[m], style(s).color));

  // Names pushed apart where lines end close together.
  const labels = named.map(([m]) => ({ m, y: y(days[last].counts[m]) })).sort((a, b) => a.y - b.y);
  labels.forEach((l, i) => { if (i) l.y = Math.max(l.y, labels[i - 1].y + 13); });
  for (let i = labels.length - 1, floor = top + plotH; i >= 0; i--, floor -= 13) labels[i].y = Math.min(labels[i].y, floor);
  ctx.fillStyle = soft; ctx.font = '11px system-ui'; ctx.textAlign = 'left';
  labels.forEach(l => ctx.fillText(muscleLabel(l.m), left + plotW + 10, l.y + 4));
}

function look(i) {
  const next = Math.min(days.length - 1, Math.max(0, i)), value = next === days.length - 1 ? -1 : next;
  if (value !== at) { at = value; draw(); }
}

export function initSetsChart() {
  const canvas = $('setsCanvas');
  $('setsToggles').addEventListener('click', e => {
    const m = e.target.closest('[data-muscle]')?.dataset.muscle;
    if (!m) return;
    toggle(m);
    $('setsToggles').querySelector(`[data-muscle="${m}"]`).focus({ preventScroll: true });
  });
  $('setsRange').addEventListener('change', e => { save({ weeks: Number(e.target.value) }); renderSetsChart(); });
  const point = e => { if (layout && days.length) look(Math.round((e.clientX - canvas.getBoundingClientRect().left - layout.left) / layout.plotW * layout.last)); };
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('pointermove', point);
  // A mouse that leaves goes back to today; after a finger lifts, the day stays.
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') look(days.length - 1); });
  canvas.addEventListener('keydown', e => {
    const now = at < 0 ? days.length - 1 : at, to = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: days.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    look(to);
  });
}
