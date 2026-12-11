/* =====================================================================
   Constants
   ===================================================================== */
const WORKOUTS_KEY = 'simpleWorkoutLog_v1';
const SETTINGS_KEY = 'simpleWorkoutLog_settings_v1';
const FORMULAS = ['epley', 'brzycki', 'lander'];
const UNITS = ['lbs', 'kg'];
const THEMES = { default: '#101827', amoled: '#000000', light: '#f3f5f9' };
const LBS_PER_KG = 2.20462262;
const SECONDARY_WEIGHT = 0.5;

const MUSCLES = [
  ['chest', 'Chest', 'Chest'],
  ['fdelt', 'Front delts', 'Shoulders'],
  ['sdelt', 'Side delts', 'Shoulders'],
  ['rdelt', 'Rear delts', 'Shoulders'],
  ['lats', 'Lats', 'Back'],
  ['uback', 'Upper back', 'Back'],
  ['biceps', 'Biceps', 'Arms'],
  ['triceps', 'Triceps', 'Arms'],
  ['forearms', 'Forearms', 'Arms'],
  ['abs', 'Abs', 'Abs'],
  ['quads', 'Quads', 'Legs'],
  ['hams', 'Hamstrings', 'Legs'],
  ['glutes', 'Glutes', 'Legs'],
  ['calves', 'Calves', 'Legs'],
];
const MUSCLE_IDS = MUSCLES.map(([id]) => id);
const muscleLabel = id => (MUSCLES.find(([m]) => m === id) || [, id])[1];
const muscleRegion = id => (MUSCLES.find(([m]) => m === id) || [, , ''])[2];

const LIBRARY = [
  // Chest
  [['Bench Press', 'Barbell Bench Press', 'Flat Bench Press', 'Flat Bench'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BBBenchPress'],
  [['Incline Bench Press', 'Incline Barbell Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/BBInclineBenchPress'],
  [['Decline Bench Press'], ['chest'], ['triceps'], 'PectoralSternal/BBDeclineBenchPress'],
  [['Dumbbell Bench Press', 'DB Bench Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/DBBenchPress'],
  [['Incline Dumbbell Press', 'Incline DB Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/DBInclineBenchPress'],
  [['Machine Chest Press', 'Chest Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/LVChestPress'],
  [['Push-Up', 'Pushup', 'Push Up'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BWPushup'],
  [['Dips', 'Dip', 'Chest Dip'], ['chest', 'triceps'], ['fdelt'], 'PectoralSternal/BWChestDip'],
  [['Cable Fly', 'Cable Crossover', 'Dumbbell Fly', 'Chest Fly'], ['chest'], ['fdelt'], 'PectoralSternal/CBStandingFly'],
  [['Pec Deck', 'Machine Fly'], ['chest'], ['fdelt'], 'PectoralSternal/LVPecDeckFly'],
  // Shoulders
  [['Overhead Press', 'OHP', 'Military Press', 'Standing Press', 'Barbell Overhead Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/BBMilitaryPress'],
  [['Dumbbell Shoulder Press', 'Seated Dumbbell Press', 'DB Shoulder Press', 'Shoulder Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/DBShoulderPress'],
  [['Arnold Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/DBArnoldPress'],
  [['Lateral Raise', 'Dumbbell Lateral Raise', 'Side Raise', 'Cable Lateral Raise'], ['sdelt'], [], 'DeltoidLateral/DBLateralRaise'],
  [['Front Raise'], ['fdelt'], [], 'DeltoidAnterior/DBFrontRaise'],
  [['Upright Row'], ['sdelt'], ['uback'], 'DeltoidLateral/DBUprightRow'],
  [['Rear Delt Fly', 'Reverse Fly', 'Reverse Pec Deck'], ['rdelt'], ['uback'], 'DeltoidPosterior/DBRearLateralRaise'],
  [['Face Pull'], ['rdelt'], ['uback']],
  // Back
  [['Pull-Up', 'Pullup', 'Pull Up'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/BWPullup'],
  [['Chin-Up', 'Chinup', 'Chin Up'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/BWUnderhandChinup'],
  [['Lat Pulldown', 'Lat Pull Down', 'Pulldown'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/CBFrontPulldown'],
  [['Straight-Arm Pulldown', 'Straight Arm Pulldown'], ['lats'], [], 'LatissimusDorsi/CBBentoverPullover'],
  [['Barbell Row', 'Bent-Over Row', 'Bent Over Row', 'Pendlay Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/BBBentOverRow'],
  [['Dumbbell Row', 'One-Arm Dumbbell Row', 'DB Row'], ['lats', 'uback'], ['rdelt', 'biceps'], 'BackGeneral/DBBentOverRow'],
  [['Seated Cable Row', 'Cable Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/CBSeatedRow'],
  [['Chest-Supported Row', 'T-Bar Row', 'Machine Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/LVTBarRow'],
  [['Shrug', 'Barbell Shrug', 'Dumbbell Shrug'], ['uback'], ['forearms'], 'TrapeziusUpper/BBShrug'],
  [['Deadlift', 'Conventional Deadlift'], ['glutes', 'hams'], ['quads', 'uback', 'forearms'], 'GluteusMaximus/BBDeadlift'],
  [['Sumo Deadlift'], ['glutes', 'quads'], ['hams', 'uback', 'forearms'], 'ErectorSpinae/BBSumoDeadlift'],
  // Arms
  [['Barbell Curl', 'EZ-Bar Curl', 'EZ Bar Curl'], ['biceps'], ['forearms'], 'Biceps/BBCurl'],
  [['Dumbbell Curl', 'Bicep Curl', 'Biceps Curl', 'Incline Dumbbell Curl'], ['biceps'], ['forearms'], 'Biceps/DBCurl'],
  [['Hammer Curl'], ['biceps'], ['forearms'], 'Brachioradialis/DBHammerCurl'],
  [['Preacher Curl'], ['biceps'], [], 'Brachialis/BBPreacherCurl'],
  [['Cable Curl'], ['biceps'], [], 'Biceps/CBCurl'],
  [['Tricep Pushdown', 'Triceps Pushdown', 'Cable Pushdown', 'Rope Pushdown'], ['triceps'], [], 'Triceps/CBPushdown'],
  [['Skull Crusher', 'Lying Triceps Extension'], ['triceps'], [], 'Triceps/BBLyingTriExtSC'],
  [['Overhead Tricep Extension', 'Overhead Triceps Extension'], ['triceps'], [], 'Triceps/CBTriExt'],
  [['Close-Grip Bench Press', 'Close Grip Bench'], ['triceps', 'chest'], ['fdelt'], 'Triceps/BBCloseGripBenchPress'],
  [['Wrist Curl'], ['forearms'], [], 'WristFlexors/BBWristCurl'],
  [['Reverse Curl'], ['forearms'], ['biceps'], 'Brachioradialis/BBReverseCurl'],
  // Legs
  [['Squat', 'Back Squat', 'Barbell Squat'], ['quads', 'glutes'], [], 'Quadriceps/BBSquat'],
  [['Front Squat'], ['quads'], ['glutes', 'abs'], 'Quadriceps/BBFrontSquat'],
  [['Hack Squat'], ['quads'], ['glutes'], 'Quadriceps/SLHackSquat'],
  [['Leg Press'], ['quads'], ['glutes'], 'Quadriceps/SL45LegPress'],
  [['Bulgarian Split Squat', 'Split Squat'], ['quads', 'glutes'], [], 'Quadriceps/DBSingleLegSplitSquat'],
  [['Lunge', 'Walking Lunge', 'Lunges'], ['quads', 'glutes'], [], 'Quadriceps/DBLunge'],
  [['Leg Extension'], ['quads'], [], 'Quadriceps/LVLegExtension'],
  [['Romanian Deadlift', 'RDL', 'Stiff-Leg Deadlift'], ['hams', 'glutes'], ['uback', 'forearms'], 'OlympicLifts/RomanianDeadlift'],
  [['Good Morning'], ['hams'], ['glutes'], 'Hamstrings/BBGoodMorning'],
  [['Leg Curl', 'Lying Leg Curl', 'Seated Leg Curl', 'Hamstring Curl'], ['hams'], [], 'Hamstrings/LVLyingLegCurl'],
  [['Hip Thrust', 'Barbell Hip Thrust'], ['glutes'], ['hams'], 'GluteusMaximus/BBHipThrust'],
  [['Glute Bridge'], ['glutes'], ['hams']],
  [['Calf Raise', 'Standing Calf Raise', 'Seated Calf Raise'], ['calves'], [], 'Gastrocnemius/BBStandingCalfRaise'],
  // Abs
  [['Hanging Leg Raise', 'Leg Raise'], ['abs'], [], 'HipFlexors/BWHangingLegRaiseAbStrap'],
  [['Cable Crunch'], ['abs'], [], 'RectusAbdominis/CBKneelingCrunch'],
  [['Crunch', 'Sit-Up', 'Situp'], ['abs'], [], 'RectusAbdominis/BWCrunch'],
  [['Ab Wheel Rollout', 'Ab Wheel'], ['abs'], []],
  [['Plank'], ['abs'], [], 'RectusAbdominis/BWFrontPlank'],
];

const OLD_GROUPS = {
  chest: ['chest'], back: ['lats', 'uback'], arms: ['biceps', 'triceps'],
  legs: ['quads', 'hams', 'glutes'], shoulders: ['fdelt', 'sdelt', 'rdelt'], abs: ['abs'],
};

const $ = id => document.getElementById(id);

/* =====================================================================
   Small helpers
   ===================================================================== */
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
function cap(s) { return s[0].toUpperCase() + s.slice(1); }

/* =====================================================================
   Exercise library & muscle profiles
   ===================================================================== */
const EXRX_BASE = 'https://exrx.net';
const libraryIndex = new Map();
LIBRARY.forEach(([names, primary, secondary, path]) => {
  const entry = { name: names[0], primary, secondary, url: path ? EXRX_BASE + path : '' };
  names.forEach(n => libraryIndex.set(exKey(n), entry));
});
const libraryDefault = name => libraryIndex.get(exKey(name)) || null;

function cleanMuscles(list) { return [...new Set((Array.isArray(list) ? list : []).filter(m => MUSCLE_IDS.includes(m)))]; }
function cleanUrl(u) {
u = String(u || '').trim();
return /^https?://\S+$/i.test(u) ? u : '';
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
function profileFor(name) {
return settings.exercises[exKey(name)] || libraryDefault(name) || null;
}
function exrxUrl(name) {
const own = settings.exercises[exKey(name)], lib = libraryDefault(name);
return (own && own.url) || (lib && lib.url) ||
'google.com' + encodeURIComponent('site:exrx.net ' + String(name).trim());
}
function exrxLink(name, text = name, cls = 'ex-name') {
return <a class="${cls}" href="${escapeHtml(exrxUrl(name))}" target="_blank" rel="noopener" title="Open ${escapeHtml(name)} on ExRx.net">${escapeHtml(text)}</a>;
}
const isHidden = name => settings.hidden.includes(exKey(name));
function hasMuscles(p) { return !!p && (p.primary.length + p.secondary.length) > 0; }
function muscleSearchText(p) {
if (!hasMuscles(p)) return '';
const ms = [...p.primary, ...p.secondary];
return exKey(ms.map(muscleLabel).join(' ') + ' ' + ms.map(muscleRegion).join(' ') + ' ' +
(ms.some(m => ['fdelt', 'sdelt', 'rdelt'].includes(m)) ? 'delts deltoids' : '') + ' ' +
(ms.includes('uback') ? 'traps rhomboids' : '') + ' ' + (ms.includes('hams') ? 'hams' : ''));
}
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
Storage & State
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
if (!s.unit) s.unit = ([...workouts].sort(sortNewest)[0] || {}).unit === 'kg' ? 'kg' : 'lbs';
return s;
}
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
function saveWorkouts() { localStorage.setItem(WORKOUTS_KEY, JSON.stringify(workouts)); if (typeof renderAll === 'function') renderAll(); }
let workouts = loadWorkouts();
let settings = loadSettings();
let currentExercise = '';
let isDeload = false;
const openDays = new Set();
/* =====================================================================
1RM math & Logged exercises
===================================================================== */
function estimateOneRm(weight, reps, formula = settings.formula) {
weight = Number(weight); reps = Number(reps);
if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps < 1) return null;
if (reps === 1) return weight;
if (formula === 'brzycki') return reps >= 37 ? null : weight * 36 / (37 - reps);
if (formula === 'lander') {
const d = 101.3 - 2.67123 * reps;
return d <= 0 ? null : weight * 100 / d;
}
return weight * (1 + reps / 30);
}
function bestEstimate(sets) {
const values = sets.map(s => estimateOneRm(s.weight, s.reps)).filter(v => v !== null && Number.isFinite(v));
return values.length ? Math.max(...values) : null;
}
function exerciseIndex() {
const map = new Map();
[...workouts].sort(sortNewest).forEach((w, i) => {
const key = exKey(w.exercise);
if (!key) return;
const rank = w.isDeload ? 1e9 + i : i;
const entry = map.get(key);
if (!entry) map.set(key, { key, name: w.exercise.trim(), rank });
else if (entry.rank >= 1e9 && !w.isDeload) Object.assign(entry, { name: w.exercise.trim(), rank });
});
return [...map.values()].sort((a, b) => a.rank - b.rank);
}
function findExercise(name) { return exerciseIndex().find(e => e.key === exKey(name)) || null; }
function sessionsFor(name) { return workouts.filter(w => exKey(w.exercise) === exKey(name)).sort(sortNewest); }
function latestRegular(name) { return sessionsFor(name).find(w => !w.isDeload) || null; }
function suggestionPool() {
const pool = exerciseIndex().map(e => ({ key: e.key, name: e.name }));
const seen = new Set(pool.map(e => e.key));
const add = name => { const k = exKey(name); if (k && !seen.has(k)) { seen.add(k); pool.push({ key: k, name }); } };
Object.values(settings.exercises).forEach(p => add(p.name));
LIBRARY.forEach(([names]) => { if (!isHidden(names[0])) add(names[0]); });
return pool;
}
function needsDeload(name) {
const sessions = sessionsFor(name);
if (!sessions.length || sessions[0].isDeload) return false;
const sinceDeload = [];
for (const s of sessions) { if (s.isDeload) break; sinceDeload.push(s); }
return sinceDeload.length >= 2 && sinceDeload[0].sore === true && sinceDeload[1].sore === true;
}
/* =====================================================================
Muscle progression & recovery
===================================================================== */
const SESSION_REGRESSION = 0.025;
function primaryOf(name) { const p = profileFor(name); return hasMuscles(p) ? p.primary : []; }
function judgedSets(w) {
const sets = (w.sets || []).filter(s => Number(s.reps) > 0);
const working = sets.filter(s => s.working);
return working.length ? working : sets;
}
function compareToPrevious(prev, cur) {
const eps = 1e-6;
const ps = judgedSets(prev).map(s => ({ weight: convertWeight(Number(s.weight), prev.unit || 'lbs', cur.unit || 'lbs'), reps: Number(s.reps) }));
const cs = judgedSets(cur).map(s => ({ weight: Number(s.weight), reps: Number(s.reps) }));
if (!ps.length || !cs.length) return 'none';
const pBest = bestEstimate(ps), cBest = bestEstimate(cs);
let better = false, worse = false;
for (let i = 0; i < Math.min(ps.length, cs.length); i++) {
const p = ps[i], c = cs[i], sameW = Math.abs(c.weight - p.weight) < eps;
if ((c.weight > p.weight + eps && c.reps >= p.reps) || (sameW && c.reps > p.reps)) better = true;
if ((c.weight < p.weight - eps && c.reps <= p.reps) || (sameW && c.reps < p.reps)) worse = true;
}
const estUp = pBest !== null && cBest !== null && cBest > pBest * 1.001;
const estDown = pBest !== null && cBest !== null && cBest < pBest * (1 - SESSION_REGRESSION);
if (estUp || (better && !worse)) return 'improved';
if (estDown || (worse && !better)) return 'regressed';
return 'same';
}
function analysisContext() {
const ordered = [...workouts].sort((a, b) => -sortNewest(a, b));
const byExercise = new Map(), prevOf = new Map();
ordered.forEach(w => {
if (w.isDeload) return;
const key = exKey(w.exercise), list = byExercise.get(key) || [];
if (list.length) prevOf.set(w.id, list[list.length - 1]);
list.push(w);
byExercise.set(key, list);
});
return { ordered, byExercise, prevOf };
}
function muscleDays(muscle, ctx) {
const days = new Map();
ctx.ordered.forEach(w => {
if (!primaryOf(w.exercise).includes(muscle)) return;
if (!days.has(w.date)) days.set(w.date, []);
days.get(w.date).push(w);
});
return [...days].map(([date, items]) => ({ date, items }));
}
function pickProgression(days, ctx) {
const keys = new Set();
days.slice(-4).forEach(d => d.items.forEach(w => { if (!w.isDeload) keys.add(exKey(w.exercise)); }));
let best = null;
keys.forEach(key => {
const sessions = ctx.byExercise.get(key) || [];
const last = sessions[sessions.length - 1];
if (!last) return;
const u = last.unit || 'lbs';
const target = Math.max(...sessions.slice(-4).map(s => convertWeight(bestEstimate(judgedSets(s)), s.unit || 'lbs', u) || 0));
const top = judgedSets(last).reduce((a, s) => (estimateOneRm(s.weight, s.reps) || 0) > (estimateOneRm(a.weight, a.reps) || 0) ? s : a);
const w = Number(top.weight), r = Number(top.reps);
if (!(w > 0) || !(r > 0) || !(target > 0)) return;
const step = unitStep(u);
const s = r >= 12 ? { kind: 'weight', weight: w + step, reps: Math.max(1, r - 2) } : { kind: 'reps', weight: w, reps: r + 1 };
const score = (estimateOneRm(s.weight, s.reps) || 0) / target;
if (!best || score > best.score) {
const name = findExercise(key)?.name || last.exercise;
const shown = v => round1(convertWeight(v, u, unit()));
best = {
key, name, score, ...s,
text: s.kind === 'reps'
? ${name}: aim for ${shown(w)} × ${r + 1} on your top set (one more rep).
: ${name}: go up to ${shown(s.weight)} × ${s.reps} (+${round1(convertWeight(step, u, unit()))} ${unit()}, fewer reps).,
};
}
});
return best;
}
function analyzeMuscle(muscle, ctx = analysisContext()) {
const days = muscleDays(muscle, ctx);
if (!days.length) return null;
let stalled = 0, latest = null;
for (let i = days.length - 1; i >= 0; i--) {
const results = days[i].items.filter(w => !w.isDeload)
.map(w => ctx.prevOf.has(w.id) ? compareToPrevious(ctx.prevOf.get(w.id), w) : 'none');
const status = results.includes('improved') ? 'improved' : results.includes('regressed') ? 'regressed'
: results.includes('same') ? 'same' : 'none';
if (status === 'none') continue;
latest = latest || status;
if (status === 'improved') break;
stalled++;
}
const sinceDeload = [];
for (let i = days.length - 1; i >= 0; i--) {
if (days[i].items.some(w => w.isDeload)) break;
sinceDeload.push(days[i].items.some(w => w.sore));
}
let soreStreak = 0;
for (const sore of sinceDeload) { if (!sore) break; soreStreak++; }
const recent = sinceDeload.slice(0, 4), soreRecent = recent.filter(Boolean).length;
const deloadReason = soreStreak >= settings.soreThreshold ? sore ${soreStreak} sessions in a row
: recent.length >= 4 && soreRecent >= 3 ? sore in ${soreRecent} of the last ${recent.length} sessions : '';
const fatigue = deloadReason ? 'needs a deload'
: sinceDeload[0] ? 'was sore last session'
: latest === 'regressed' ? 'dipped last session' : '';
const stagnant = stalled >= settings.stallThreshold;
const progression = stagnant && !fatigue ? pickProgression(days, ctx) : null;
return { muscle, label: muscleLabel(muscle), sessions: days.length, lastDate: days[days.length - 1].date,
stalled, latest, soreStreak, deloadReason, fatigue, stagnant, progression };
}
function analyzeAll() {
const ctx = analysisContext();
return MUSCLE_IDS.map(m => analyzeMuscle(m, ctx)).filter(Boolean);
}
function recoveryStatus(a) {
if (a.deloadReason) return { tone: 'alert', pill: 'Deload', text: ${cap(a.deloadReason)}. Take a deload session. };
if (a.stagnant && a.fatigue) return { tone: 'warn', pill: 'Hold', text: ${plural(a.stalled, 'session')} without progress, but it ${a.fatigue}. Hold weights and recover first. };
if (a.stagnant && a.progression) return { tone: 'warn', pill: 'Stalled', text: ${plural(a.stalled, 'session')} without progress. ${a.progression.text} };
if (a.fatigue) return { tone: 'muted', pill: 'Recovering', text: It ${a.fatigue}. No need to push this session. };
if (a.latest === 'improved') return { tone: 'good', pill: 'Progressing', text: 'Improved last session.' };
if (a.stalled) return { tone: 'muted', pill: 'Watching', text: ${plural(a.stalled, 'session')} without progress (alert at ${settings.stallThreshold}). };
return { tone: 'muted', pill: 'Baseline', text: 'Log another session to compare.' };
}
/* =====================================================================
Weekly volume math
===================================================================== */
function addVolume(counts, profile, workingSets) {
profile.primary.forEach(m => { counts[m] += workingSets; });
profile.secondary.forEach(m => { counts[m] += workingSets * SECONDARY_WEIGHT; });
}
function weeklyVolume() {
const start = new Date();
start.setDate(start.getDate() - 6);
const from = localDateStr(start), to = localDateStr(new Date());
const counts = Object.fromEntries(MUSCLE_IDS.map(m => [m, 0]));
let unassigned = 0;
workouts.forEach(w => {
if (!w.date || w.date < from || w.date > to) return;
const n = (w.sets || []).filter(s => s.working).length;
if (!n) return;
const p = profileFor(w.exercise);
if (hasMuscles(p)) addVolume(counts, p, n); else unassigned += n;
});
return { counts, unassigned, from, to };
}
