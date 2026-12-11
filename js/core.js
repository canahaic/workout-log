'use strict';

/* =====================================================================
   Small helpers
   ===================================================================== */
// Case, extra spaces and hyphens don't matter: "Pull-up" = "pull up".
function exKey(name) { return String(name || '').trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' '); }
function unit() { return settings.unit; }
function unitStep(u = unit()) { return u === 'kg' ? 2.5 : 5; }
function roundTo(v, step) { return Math.round(v / step) * step; }
function round1(v) { return Math.round(v * 10) / 10; }
function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }
function fmtSets(n) { return String(round1(n)); }
function setsLabel(n) { return `${fmtSets(n)} set${n === 1 ? '' : 's'}`; }
function localDateStr(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function parseDate(s) { return new Date(s + 'T00:00:00'); }
function shortDate(s) {
  const d = parseDate(s), sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
}
function weekday(s) { return parseDate(s).toLocaleDateString(undefined, { weekday: 'long' }); }
function sortNewest(a, b) { return b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')); }
function formulaName() { return settings.formula[0].toUpperCase() + settings.formula.slice(1); }
function newId() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`; }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function convertWeight(value, from, to) {
  if (from === to || value === null) return value;
  return to === 'lbs' ? value * LBS_PER_KG : value / LBS_PER_KG;
}
function formatWeight(v, u) {
  return v === null || !Number.isFinite(v) ? '—' : `${round1(v).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${u}`;
}

let toastTimer;
function toast(message, party = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('party', party);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), party ? 3200 : 1800);
}
function celebrate(message) {
  toast(message, true);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), '#ffd36e', '#7cc4ff', '#ff9bd2', '#b39dff'];
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < 70; i++) {
    const piece = document.createElement('i');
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

/* =====================================================================
   Exercise library & muscle profiles
   ===================================================================== */
const EXRX_BASE = 'https://exrx.net/WeightExercises/';
const libraryIndex = new Map();   // exKey(any alias) → { name, primary, secondary, url }
LIBRARY.forEach(([names, primary, secondary, path]) => {
  const entry = { name: names[0], primary, secondary, url: path ? EXRX_BASE + path : '' };
  names.forEach(n => libraryIndex.set(exKey(n), entry));
});
const libraryDefault = name => libraryIndex.get(exKey(name)) || null;

function cleanMuscles(list) { return [...new Set((Array.isArray(list) ? list : []).filter(m => MUSCLE_IDS.includes(m)))]; }
function cleanUrl(u) {
  u = String(u || '').trim();
  return /^https?:\/\/\S+$/i.test(u) ? u : '';
}
function cleanProfile(p, name) {
  const primary = cleanMuscles(p && p.primary).slice(0, 2);
  const secondary = cleanMuscles(p && p.secondary).filter(m => !primary.includes(m));
  const profile = { name: String((p && p.name) || name || '').trim(), primary, secondary };
  const url = cleanUrl(p && p.url);
  if (url) profile.url = url;
  return profile;
}
function sameMuscles(a, b) {
  const norm = p => [[...p.primary].sort().join(), [...p.secondary].sort().join()].join('|');
  return norm(a) === norm(b);
}
// Your own setting for an exercise wins over the library default.
function profileFor(name) {
  return settings.exercises[exKey(name)] || libraryDefault(name) || null;
}
// The exercise's ExRx.net page: your own link, the library's, or a site search.
function exrxUrl(name) {
  const own = settings.exercises[exKey(name)], lib = libraryDefault(name);
  return (own && own.url) || (lib && lib.url) ||
    'https://www.google.com/search?q=' + encodeURIComponent('site:exrx.net ' + String(name).trim());
}
function exrxLink(name, text = name, cls = 'ex-name') {
  return `<a class="${cls}" href="${escapeHtml(exrxUrl(name))}" target="_blank" rel="noopener" title="Open ${escapeHtml(name)} on ExRx.net">${escapeHtml(text)}</a>`;
}
const isHidden = name => settings.hidden.includes(exKey(name));
function hasMuscles(p) { return !!p && (p.primary.length + p.secondary.length) > 0; }
// Text a search can match on: muscle names and the body regions they belong to.
function muscleSearchText(p) {
  if (!hasMuscles(p)) return '';
  const ms = [...p.primary, ...p.secondary];
  return exKey(ms.map(muscleLabel).join(' ') + ' ' + ms.map(muscleRegion).join(' ') + ' ' +
    (ms.some(m => ['fdelt', 'sdelt', 'rdelt'].includes(m)) ? 'delts deltoids' : '') + ' ' +
    (ms.includes('uback') ? 'traps rhomboids' : '') + ' ' + (ms.includes('hams') ? 'hams' : ''));
}
// Matches an exercise by its name, or by any muscle or body region it works.
function matchesSearch(name, q) {
  return !q || exKey(name).includes(q) || muscleSearchText(profileFor(name)).includes(q);
}
function muscleSummary(p) {
  if (!hasMuscles(p)) return '';
  const parts = p.primary.map(muscleLabel);
  if (p.secondary.length) parts.push('½ ' + p.secondary.map(muscleLabel).join(', '));
  return parts.join(' · ');
}

/* =====================================================================
   Storage
   ===================================================================== */
function loadWorkouts() {
  try {
    const v = JSON.parse(localStorage.getItem(WORKOUTS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function normalizeSettings(v) {
  v = v && typeof v === 'object' ? v : {};
  const goals = Object.fromEntries(MUSCLE_IDS.map(m => [m, 0]));
  const exercises = {};

  if (v.goals && typeof v.goals === 'object') {
    Object.entries(v.goals).forEach(([id, n]) => {
      n = Math.max(0, Math.floor(Number(n) || 0));
      if (MUSCLE_IDS.includes(id)) goals[id] = n;
      else if (OLD_GROUPS[id] && n) OLD_GROUPS[id].forEach(m => { goals[m] = goals[m] || n; });
    });
  }
  if (v.exercises && typeof v.exercises === 'object') {
    Object.entries(v.exercises).forEach(([k, p]) => { if (exKey(k)) exercises[exKey(k)] = cleanProfile(p, p && p.name); });
  }
  // Old six-group assignments: keep the library's muscles where it knows the
  // exercise, otherwise make the old group the primary muscle(s).
  if (v.groups && typeof v.groups === 'object') {
    Object.entries(v.groups).forEach(([k, g]) => {
      const key = exKey(k);
      if (!key || exercises[key] || libraryDefault(key) || !OLD_GROUPS[g]) return;
      exercises[key] = cleanProfile({ primary: OLD_GROUPS[g].slice(0, 2), secondary: OLD_GROUPS[g].slice(2) }, k);
    });
  }
  return {
    formula: FORMULAS.includes(v.formula) ? v.formula : 'epley',
    unit: UNITS.includes(v.unit) ? v.unit : null,
    showEstimate: v.showEstimate !== false,
    theme: v.theme in THEMES ? v.theme : 'default',
    hidden: Array.isArray(v.hidden) ? [...new Set(v.hidden.map(exKey).filter(k => libraryDefault(k)))] : [],
    stallThreshold: clampInt(v.stallThreshold, 2, 6, 3),
    soreThreshold: clampInt(v.soreThreshold, 2, 4, 2),
    goals,
    exercises,
  };
}
function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function loadSettings() {
  let s;
  try { s = normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
  catch { s = normalizeSettings({}); }
  // Older versions picked the unit per exercise: start from the most recent one.
  if (!s.unit) s.unit = ([...workouts].sort(sortNewest)[0] || {}).unit === 'kg' ? 'kg' : 'lbs';
  return s;
}
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
function saveWorkouts() { localStorage.setItem(WORKOUTS_KEY, JSON.stringify(workouts)); renderAll(); }

/* =====================================================================
   State
   ===================================================================== */
let workouts = loadWorkouts();
let settings = loadSettings();
let currentExercise = '';      // name the set rows were last loaded for
let isDeload = false;
const openDays = new Set();    // expanded day cards survive re-renders
