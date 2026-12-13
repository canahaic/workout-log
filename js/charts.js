// The Progress screen: one estimated-1RM line chart per exercise.
import { MUSCLES } from './config.js';
import { $, exKey, escapeHtml, round1, plural, shortDate } from './util.js';
import { workouts, unit } from './store.js';
import { profileFor, exerciseIndex, matchesSearch, exrxLink } from './exercises.js';
import { entryBest, formulaName, entryKind, formatScore } from './analysis.js';

// Best estimate per day from regular sessions, in the current unit.
function chartData(key) {
  const byDate = new Map();
  workouts.forEach(w => {
    if (w.isDeload || exKey(w.exercise) !== key) return;
    const value = entryBest(w);
    if (value !== null && !(byDate.get(w.date) >= value)) byDate.set(w.date, value);
  });
  return [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}
// How an exercise's chart is measured: by its latest entry (holds chart seconds).
const chartKind = key => entryKind([...workouts].filter(w => exKey(w.exercise) === key).sort((a, b) => b.date.localeCompare(a.date))[0]);

function drawChart(canvas, data) {
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const [lineColor, mutedColor, accentColor] = ['--line', '--muted', '--accent'].map(v => css.getPropertyValue(v).trim());
  const width = Math.max(260, canvas.getBoundingClientRect().width || 300), height = 180;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const values = data.map(d => d.value);
  const min = Math.min(...values), max = Math.max(...values);
  const pad = Math.max((max - min) * .18, max * .06, 2);
  const lo = Math.max(0, min - pad), hi = max + pad;
  const left = 40, right = 10, top = 12, bottom = 28;
  const plotW = width - left - right, plotH = height - top - bottom;
  const x = i => (data.length === 1 ? left + plotW / 2 : left + i * plotW / (data.length - 1));
  const y = v => top + (hi - v) / (hi - lo) * plotH;

  // Faint grid lines and y labels
  ctx.strokeStyle = lineColor; ctx.lineWidth = 1;
  ctx.fillStyle = mutedColor; ctx.font = '11px system-ui'; ctx.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const val = lo + (hi - lo) * i / 3, yy = Math.round(y(val)) + .5;
    ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(width - right, yy); ctx.stroke();
    ctx.fillText(String(Math.round(val)), left - 8, yy + 4);
  }
  // Soft fill under the line, then the line and the latest point
  const path = () => data.forEach((d, i) => (i ? ctx.lineTo(x(i), y(d.value)) : ctx.moveTo(x(i), y(d.value))));
  const fill = ctx.createLinearGradient(0, top, 0, top + plotH);
  fill.addColorStop(0, accentColor + '40');
  fill.addColorStop(1, accentColor + '00');
  ctx.beginPath(); path();
  ctx.lineTo(x(data.length - 1), top + plotH); ctx.lineTo(x(0), top + plotH); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = accentColor; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); path(); ctx.stroke();
  ctx.fillStyle = accentColor;
  data.forEach((d, i) => { ctx.beginPath(); ctx.arc(x(i), y(d.value), i === data.length - 1 ? 5 : 3, 0, Math.PI * 2); ctx.fill(); });
  // Ring around the all-time best
  const pr = data.reduce((b, d, i) => (d.value > data[b].value ? i : b), 0);
  ctx.strokeStyle = accentColor; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x(pr), y(data[pr].value), 8, 0, Math.PI * 2); ctx.stroke();
  // Date labels: first, middle, last
  ctx.fillStyle = mutedColor; ctx.font = '10px system-ui';
  const last = data.length - 1;
  [...new Set([0, Math.floor(last / 2), last])].forEach(i => {
    ctx.textAlign = data.length === 1 || (i > 0 && i < last) ? 'center' : i === 0 ? 'left' : 'right';
    ctx.fillText(shortDate(data[i].date), x(i) + (ctx.textAlign === 'left' ? -4 : ctx.textAlign === 'right' ? 4 : 0), height - 8);
  });
}

export function renderCharts() {
  const q = exKey($('progressFilter').value), muscle = $('progressMuscleFilter').value, u = unit();
  const all = exerciseIndex().map(e => ({ ...e, data: chartData(e.key) })).filter(e => e.data.length);
  const shown = all.filter(e => {
    const p = profileFor(e.name);
    return (!muscle || (p && [...p.primary, ...p.secondary].includes(muscle))) && matchesSearch(e.name, q);
  });

  $('progressSummary').textContent = !all.length ? 'Save an exercise to see its 1RM history.'
    : q ? `Showing ${shown.length} of ${plural(all.length, 'exercise')}` : '';
  $('chartList').innerHTML = all.length && !shown.length ? '<div class="empty">No exercises match.</div>' : shown.map((e, i) => {
    const latest = e.data[e.data.length - 1].value, change = latest - e.data[0].value;
    const best = Math.max(...e.data.map(d => d.value)), kind = chartKind(e.key), fs = v => formatScore(v, kind, u);
    const delta = kind === 'time' ? `${change >= 0 ? '+' : ''}${Math.round(change)} s` : `${change >= 0 ? '+' : ''}${round1(change).toFixed(1)} ${u}`;
    return `<div class="chart-card">
      <div class="chart-head"><strong>${exrxLink(e.name)}</strong><strong class="accent">${fs(latest)}</strong></div>
      <div class="meta">${plural(e.data.length, 'session')} · ${delta} since first · all-time best ${fs(best)}${kind === 'time' ? ' · longest hold' : kind === 'bodyweight' ? ' · incl. bodyweight' : ''}</div>
      <canvas data-chart="${i}" aria-label="${kind === 'time' ? 'Hold time' : 'Estimated one rep max'} progress for ${escapeHtml(e.name)}"></canvas>
    </div>`;
  }).join('');
  $('chartList').querySelectorAll('canvas').forEach(c => drawChart(c, shown[Number(c.dataset.chart)].data));
  $('chartLegend').textContent = all.length ? `${formulaName()} formula · best set per session (holds: longest, more with added weight) · ringed point = all-time best · deloads excluded` : '';
}

export function initCharts() {
  $('progressMuscleFilter').innerHTML = '<option value="">All muscles</option>' +
    MUSCLES.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  $('progressFilter').addEventListener('input', renderCharts);
  $('progressMuscleFilter').addEventListener('change', renderCharts);
}
