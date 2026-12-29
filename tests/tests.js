// Tests for the parts that must not go wrong: what gets logged, saved,
// imported and compared. They drive the real screens, but on a pretend
// in-memory localStorage and a pretend clock, so your own data is never touched.

/* ---------- Pretend storage and clock (before the app's modules load) ---------- */
const store = new Map();
let full = false;                      // true = every save of workouts fails
const fake = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { if (full && k === 'simpleWorkoutLog_v1') throw new DOMException('full', 'QuotaExceededError'); store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
};
Object.defineProperty(window, 'localStorage', { value: fake, configurable: true });
if (window.localStorage !== fake) throw new Error('Could not set up pretend storage; stopping so real data stays safe.');

const RealDate = Date;
let shift = 0;
window.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); }
  static now() { return RealDate.now() + shift; }
};
const HOUR = 36e5;

let answer = true;
const said = [];
window.confirm = m => { said.push(m); return answer; };
window.alert = m => { said.push(m); };

/* ---------- The app's page and modules ---------- */
const page = new DOMParser().parseFromString(await (await fetch('../index.html', { cache: 'no-store' })).text(), 'text/html');
page.querySelectorAll('script').forEach(s => s.remove());
document.getElementById('app').append(...page.body.childNodes);

const S = await import('../js/store.js');
const U = await import('../js/util.js');
const R = await import('../js/records.js');
const A = await import('../js/analysis.js');
const Rest = await import('../js/rest.js');
const Rec = await import('../js/recovery.js');
const Plan = await import('../js/plan.js');
const Time = await import('../js/timing.js');
const Suggest = await import('../js/suggest.js');
const Split = await import('../js/split.js');
const X = await import('../js/exercises.js');
const Log = await import('../js/log.js');
const Hist = await import('../js/history.js');
const Set_ = await import('../js/settings.js');
const Sets = await import('../js/setschart.js');
const Backup = await import('../js/backup.js');
const { LIBRARY, MUSCLE_IDS } = await import('../js/config.js');
const $ = U.$;

let saveErrors = 0;
S.onSaveError(() => { saveErrors++; });
Set_.initSettings();
Hist.initHistory();
Log.initLog();
Sets.initSetsChart();
S.onChange(info => { Log.refreshLog(info); Hist.renderHistory(); Set_.renderSettings(); Set_.renderProgress(); });

/* ---------- Helpers ---------- */
const same = (got, want, what = 'value') => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const ok = (v, what) => { if (!v) throw new Error(what); };
const today = () => U.localDateStr(new Date());
const day = n => U.addDays(today(), n);
let serial = 0;
const entry = (date, exercise, sets, extra = {}) => ({
  id: `e${++serial}`, date, exercise, unit: 'lbs', sets: sets.map(([weight, reps]) => ({ weight, reps, working: true })),
  sore: false, isDeload: false, createdAt: `${date}T10:00:00.000Z`, ...extra,
});
const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); };
const change = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change', { bubbles: true })); };
const comeBack = () => window.dispatchEvent(new Event('focus'));
const pick = name => {
  $('addExerciseBtn').click();
  type('exerciseSearch', name);
  $('pickerList').querySelector('[data-pick]').click();
};
const finish = () => { $('finishExercise').click(); if ($('finishDialog').open) $('finishSkip').click(); };
const bare = sets => sets.map(({ weight, reps, working }) => ({ weight, reps, working }));   // without timing
const stored = () => JSON.parse(store.get('simpleWorkoutLog_v1') || '[]');
// Start each test from a clean app holding these entries.
function reset(list = [], settings = {}) {
  full = false; answer = true;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (Log.isLogging()) $('discardExercise').click();
  shift = 0;
  Object.assign(S.settings, S.normalizeSettings({ unit: 'lbs', restSeconds: 0, holdCountdown: 0, ...settings }));
  S.setWorkouts(list);
  S.saveSettings({ quiet: true });
  S.saveWorkouts();
  change('workoutDate', today());
  said.length = 0; saveErrors = 0;
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/* ---------- Numbers ---------- */
test('1RM estimate: Epley, and reps past 12 add only a little', () => {
  same(A.estimateOneRm(100, 1), 100);
  same(Math.round(A.estimateOneRm(100, 10) * 10) / 10, 133.3);
  same(A.estimateOneRm(0, 5), null);
  ok(A.estimateOneRm(100, 20) > A.estimateOneRm(100, 19), 'more reps still count');
  ok(A.estimateOneRm(135, 20) < A.estimateOneRm(185, 5), 'a light set of 20 is no heavy record');
});
test('Steps land on whole steps, from any weight', () => {
  same([U.stepBy(187.5, 1, 5), U.stepBy(187.5, -1, 5), U.stepBy(12, 1, 5), U.stepBy(12, 0, 5), U.stepBy(100, 2, 2.5), U.stepBy(-10, -1, 5)], [190, 185, 15, 12, 105, -15]);
});
test('Dates must be real', () => {
  same([U.isDateStr('2026-02-28'), U.isDateStr('2026-02-31'), U.isDateStr('2026-1-1'), U.isDateStr('"><img>'), U.isDateStr(undefined)], [true, false, false, false, false]);
});

/* ---------- Prefill and hints ---------- */
test('Suggests one more rep, at exactly the weight lifted last time', () => {
  reset([entry(day(-3), 'Lateral Raise', [[12, 10]])]);
  pick('Lateral Raise'); same([$('weightInput').value, $('repsInput').value], ['12', '11']);
  ok($('overloadChip').textContent.startsWith('Last time: 12 × 10. Go for one more rep'), $('overloadChip').textContent);
});
test('The hint names the weight the + button really adds', () => {
  reset([entry(day(-3), 'Bench Press', [[187.5, 7]])]);
  pick('Bench Press'); same([$('weightInput').value, $('repsInput').value], ['187.5', '8']); $('weightPlus').click(); same($('weightInput').value, '190');
});
test('A kg session is converted and rounded when logging in lbs', () => {
  reset([entry(day(-3), 'Squat', [[100, 5]], { unit: 'kg' })]);
  pick('Squat'); same($('weightInput').value, '220');
});

/* ---------- Logging ---------- */
test('Logs a set and saves it on Finish', () => {
  reset(); pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored().map(w => [w.exercise, w.date, w.unit, bare(w.sets)]), [['Squat', today(), 'lbs', [{ weight: 200, reps: 5, working: true }]]]);
  ok(!store.has('simpleWorkoutLog_draft_v1'), 'draft left behind');
});
test('Changing the unit mid-exercise converts the sets', () => {
  reset([entry(day(-3), 'Bench Press', [[185, 5], [185, 5]])]);
  pick('Bench Press'); type('weightInput', '185'); type('repsInput', '5'); $('logSet').click();
  change('unitSetting', 'kg');
  same($('weightInput').value, '85', 'planned set');
  finish();
  same(stored().at(-1).unit, 'kg'); same(bare(stored().at(-1).sets), [{ weight: 83.9, reps: 5, working: true }]);
});
test('Switching the unit there and back keeps the weight', () => {
  reset(); pick('Bench Press'); type('weightInput', '185'); type('repsInput', '5'); $('logSet').click();
  change('unitSetting', 'kg'); change('unitSetting', 'lbs'); finish();
  same(stored()[0].sets[0].weight, 185); same(stored()[0].unit, 'lbs');
});
test('Supersets save both exercises, and a unit change converts both', () => {
  reset(); pick('Bench Press'); type('weightInput', '100'); type('repsInput', '8');
  $('supersetRow').click(); type('exerciseSearch', 'Barbell Row'); $('pickerList').querySelector('[data-pick]').click();
  $('logSet').click(); type('weightInput', '110'); type('repsInput', '9'); $('logSet').click();
  change('unitSetting', 'kg'); finish();
  same(stored().map(w => [w.exercise, w.unit, w.sets[0].weight]).sort(), [['Barbell Row', 'kg', 49.9], ['Bench Press', 'kg', 45.4]]);
});
test('An emptied set is not lost silently on Finish', () => {
  reset(); pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click();
  $('setList').querySelector('[data-sel="0"]').click(); type('repsInput', '');
  same($('finishExercise').classList.contains('hidden'), true, 'Finish hidden');
  ok(Log.isLogging(), 'still open');
});
test('Log set during the get-ready countdown does not log the plan', () => {
  reset([], { holdCountdown: 5 }); pick('Plank'); type('repsInput', '60'); $('holdBtn').click(); $('logSet').click();
  same($('repsInput').value, '60'); ok(!$('setList').querySelector('.done'), 'set was logged');
});

/* ---------- Which day ---------- */
test('Left open overnight, the next exercise is logged on the new day', () => {
  reset(); shift = 24 * HOUR; comeBack();
  pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored()[0].date, today());
});
test('A workout that runs past midnight stays on one day', () => {
  // Pretend it's 23:50, log, then come back 20 minutes later.
  reset(); const late = new RealDate(); late.setHours(23, 50, 0, 0); shift = late.getTime() - RealDate.now();
  change('workoutDate', today()); const started = today();
  pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click(); finish();
  shift += HOUR / 3; comeBack(); ok(today() !== started, 'clock moved to the next day');
  pick('Leg Press'); type('weightInput', '300'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored().map(w => w.date), [started, started]);
});
test('An exercise left open overnight keeps its day; the next one gets today', () => {
  reset(); const started = today();
  pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click();
  shift = 24 * HOUR; comeBack(); finish();
  pick('Leg Press'); type('weightInput', '300'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored().map(w => w.date), [started, today()]);
});
test('Picking a past day by hand is respected', () => {
  reset(); change('workoutDate', day(-2)); comeBack();
  pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored()[0].date, day(-2));
});

/* ---------- Saving ---------- */
test('Storage full: the exercise stays open and can be saved later', () => {
  reset([entry(day(-1), 'Squat', [[100, 5]])]);
  pick('Deadlift'); type('weightInput', '300'); type('repsInput', '5'); $('logSet').click();
  full = true; finish(); window.dispatchEvent(new Event('pagehide'));
  same(saveErrors, 1, 'told you'); ok(Log.isLogging(), 'exercise closed'); ok(store.has('simpleWorkoutLog_draft_v1'), 'draft lost');
  same(S.workouts.length, 1, 'in memory');
  full = false; finish(); same(stored().map(w => w.exercise), ['Squat', 'Deadlift']);
});
test('Storage full: renaming changes neither workouts nor settings', () => {
  reset([entry(day(-1), 'Zed Press', [[100, 5]])], { exercises: { 'zed press': { name: 'Zed Press', primary: ['chest'], secondary: [] } } });
  full = true; Set_.openEditor('Zed Press'); $('dialogName').value = 'Zod Press'; $('dialogSave').click(); full = false;
  same(S.workouts[0].exercise, 'Zed Press'); same(Object.keys(S.settings.exercises), ['zed press']);
  $('dialogSave').click(); same(stored()[0].exercise, 'Zod Press'); same(Object.keys(S.settings.exercises), ['zod press']);
});
test('Two tabs: both tabs\' workouts are kept', () => {
  const base = entry(day(-5), 'Squat', [[100, 5]]), other = entry(day(-1), 'Bench Press', [[100, 5]]);
  reset([base]); store.set('simpleWorkoutLog_v1', JSON.stringify([base, other]));
  pick('Deadlift'); type('weightInput', '300'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored().map(w => w.exercise).sort(), ['Bench Press', 'Deadlift', 'Squat']);
});
test('Two tabs: edits and deletions merge', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ ...entry(day(-1), id, [[1, 1]]), id }));
  same(R.mergeEntries([a, b, c], [{ ...a, note: 'x' }, c], [a, b, { ...c, note: 'y' }]).map(w => [w.id, w.note]), [['a', 'x'], ['c', 'y']]);
  same(R.mergeEntries([a, b], [a, b], [a]).map(w => w.id), ['a'], 'deleted elsewhere');
});
test('Two tabs: an exercise finished in the other tab closes here', () => {
  reset(); pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click();
  const id = JSON.parse(store.get('simpleWorkoutLog_draft_v1')).id;
  store.set('simpleWorkoutLog_v1', JSON.stringify([{ ...entry(today(), 'Squat', [[200, 5]]), id }]));
  S.syncFromStorage(); ok(!Log.isLogging(), 'still open'); same(S.workouts.length, 1);
});

/* ---------- Import ---------- */
test('Import skips damaged records and keeps the good ones', () => {
  reset();
  const good = entry(day(-1), 'Squat', [[100, 5]]);
  const r = Backup.mergeBackup([good, { ...good, id: 'n1', date: undefined }, { ...good, id: 'n2', date: '2026-01-01"><img src=x>' }, { ...good, id: 'n3', sets: 'x' }, null]);
  same(r, { added: 1, bad: 4 }); ok(S.saveAll(), 'saves'); same(stored().length, 1);
  same(Backup.mergeBackup({ workouts: [good] }).added, 0, 'duplicates');
});
test('Odd values inside an entry are made safe', () => {
  const w = R.cleanEntry({ id: 7, date: '2026-01-02', exercise: ' Squat ', unit: 'stone', kind: 'x', bodyweight: 'x', note: 5, sets: [null, { weight: '50', reps: '5', working: 1 }, { weight: '<b>', reps: -1 }] });
  same(w, { id: '7', date: '2026-01-02', exercise: 'Squat', unit: 'lbs', sets: [{ weight: 50, reps: 5, working: true }, { weight: 0, reps: 0, working: false }], sore: false, isDeload: false });
  same(R.cleanEntry(w), w, 'cleaning twice');
});
test('On a new device a backup brings your preferences; later it does not', () => {
  const data = { workouts: [entry(day(-1), 'Squat', [[100, 5]], { unit: 'kg' })], settings: { unit: 'kg', theme: 'lcd', bodyweight: 80, bodyweightUnit: 'kg', goals: { chest: 12 } } };
  reset(); Backup.mergeBackup(data); S.saveAll();
  same([S.settings.unit, S.settings.theme, S.settings.bodyweight, S.settings.goals.chest], ['kg', 'lcd', 80, 12]);
  reset([entry(day(-2), 'Squat', [[100, 5]])]); Backup.mergeBackup(data);
  same([S.settings.unit, S.settings.theme, S.settings.goals.chest], ['lbs', 'default', 12]);
});

/* ---------- Comparing and editing ---------- */
test('Editing an entry\'s unit converts the bodyweight saved with it', () => {
  const w = entry(day(-1), 'Pull-Up', [[0, 8]], { kind: 'bodyweight', bodyweight: 180 });
  reset([w]); const before = A.entryBest(S.workouts[0], 'lbs');
  Hist.openEntryEditor(w.id); $('entryUnit').value = 'kg'; $('entrySave').click();
  ok(Math.abs(A.entryBest(S.workouts[0], 'lbs') - before) < 1, 'estimate changed');
});
test('Moving an entry to another exercise measures it that way', () => {
  const w = entry(day(-1), 'Bench Press', [[0, 45]]);
  reset([w]); Hist.openEntryEditor(w.id); change('entryName', 'Plank'); $('entrySave').click();
  same([S.workouts[0].exercise, S.workouts[0].kind], ['Plank', 'time']);
});
test('Seconds are never compared with weights', () => {
  reset([entry(day(-3), 'Plank', [[25, 60]])]);
  pick('Plank'); type('repsInput', '70'); same($('overloadChip').textContent, ''); $('discardExercise').click();
  reset([entry(day(-3), 'Plank', [[0, 60]], { kind: 'time' })]);
  pick('Plank'); type('repsInput', '70'); ok($('overloadChip').textContent.includes('This set beats it'), 'same kind still compared');
  $('logSet').click(); ok($('overloadChip').textContent.startsWith('Ahead'), 'ahead once logged');
});
test('Changing how an exercise is measured can bring old entries along', () => {
  reset([entry(day(-3), 'Zed Hold', [[0, 60]])]);
  Set_.openEditor('Zed Hold'); document.querySelector('#dialogType [data-type="time"]').click(); $('dialogSave').click();
  same(stored()[0].kind, 'time');
});
const FRESH = { prior: 0, again: false };
test('Recent best: comparable sessions in the window, else the last one', () => {
  reset([entry(day(-60), 'Squat', [[300, 5]]), entry(day(-10), 'Squat', [[200, 5]]), entry(day(-5), 'Squat', [[210, 5]])]);
  const best = A.recentBest('Squat', today(), FRESH); same([best.kind, best.entry.date], ['match', day(-5)]);
  reset([entry(day(-90), 'Squat', [[300, 5]]), entry(day(-60), 'Squat', [[200, 5]])]);
  const last = A.recentBest('Squat', today(), FRESH); same([last.kind, last.entry.date], ['last', day(-60)]);
});
test('Stalls and soreness are noticed', () => {
  reset([-20, -16, -12, -8, -4].map(n => entry(day(n), 'Leg Extension', [[100, 8]], { sore: n > -9 })));
  const [q] = Rec.analyzeMuscles(['quads']); same(q.stalled, 4); same(q.deloadReason, 'sore 2 sessions in a row');
});

/* ---------- Made-up training: heavy bench first, a tired set at the end ---------- */
const at = (d, h) => ({ createdAt: `${d}T${String(h).padStart(2, '0')}:00:00.000Z` });
const chestDay = (n, heavy, light) => [
  entry(day(n), 'Bench Press', heavy, at(day(n), 1)),
  entry(day(n), 'Incline Dumbbell Press', [[60, 10], [60, 10], [60, 9]], at(day(n), 2)),
  entry(day(n), 'Cable Fly', [[30, 12], [30, 12], [30, 12]], at(day(n), 3)),
  entry(day(n), 'Bench Press', light, at(day(n), 4)),
];
const planned = (name, opts) => Plan.planNext(name, today(), opts).sets.map(s => [Number(s.weight), Number(s.reps)]);
const doBefore = () => chestDay(0, [[225, 5]], [[1, 1]]).slice(0, 3);
test('Heavy opener and tired finisher each build on their own history', () => {
  const past = [...chestDay(-7, [[225, 4], [225, 4], [225, 3]], [[155, 10]]), ...chestDay(-3, [[225, 5], [225, 4], [225, 4]], [[155, 11]])];
  reset(past);
  same(planned('Bench Press'), [[225, 5], [225, 5], [225, 4]], 'opener');
  reset([...past, ...doBefore()]);
  same(planned('Bench Press'), [[155, 12]], 'finisher');
  same(A.recentBest('Bench Press', today(), A.positionNow('Bench Press', today())).entry.sets[0].weight, 155, 'finisher is judged against finishers');
});
test('The same on the real screens: pick bench twice in one workout', () => {
  reset([...chestDay(-7, [[225, 4]], [[155, 10]]), ...chestDay(-3, [[225, 4]], [[155, 11]])]);
  const log = (w, r) => { if (w) { type('weightInput', String(w)); type('repsInput', String(r)); } $('logSet').click(); finish(); shift += 6e4; };
  pick('Bench Press'); same($('weightInput').value, '225'); log();
  pick('Incline Dumbbell Press'); log(60, 10); pick('Incline Dumbbell Press'); log(60, 10); pick('Cable Fly'); log(30, 12); pick('Cable Fly'); log(30, 12);
  pick('Bench Press'); same([$('weightInput').value, $('repsInput').value], ['155', '12'], 'finisher');
  ok(!$('overloadChip').textContent.includes('225'), $('overloadChip').textContent);
});
test('Heavy and back-off sets in one entry move on separately', () => {
  reset([entry(day(-7), 'Bench Press', [[225, 4], [225, 4], [155, 10]]), entry(day(-3), 'Bench Press', [[225, 5], [225, 5], [155, 11]])]);
  same(planned('Bench Press'), [[230, 5], [230, 5], [155, 12]]);
});
test('Only a finisher so far: heavy bench shows it for reference, judges nothing', () => {
  reset(chestDay(-3, [[225, 5]], [[155, 11]]).slice(1));
  const plan = Plan.planNext('Bench Press', today()); same(plan.match, false); ok(plan.sets[0].plan.startsWith('No similar session yet'), plan.sets[0].plan);
  pick('Bench Press'); type('repsInput', '5'); same($('overloadChip').textContent, '');
});
test('A weak finisher never makes heavy bench look stalled or weaker', () => {
  reset([-20, -16, -12, -8, -4].flatMap((n, i) => chestDay(n, [[200 + 5 * i, 5]], [[155 - 10 * i, 10]])));
  const [c] = Rec.analyzeMuscles(['chest']); same([c.latest, c.stalled, c.deloadReason], ['improved', 0, '']);
});
// Lifters who follow the plan but only manage what they can: each set is a bit
// more tiring, strength grows slowly, and one session is an off day.
function train(start, reps, sets, { growth = 1.004, off = 8, sessions = 24, name = 'Bench Press' } = {}) {
  const list = [], seen = []; reset();
  let max = start * (1 + (reps + 1) / 30);
  for (let k = 0; k < sessions; k++) {
    const d = day(4 * (k - sessions)), plan = list.length ? Plan.planNext(name, d).sets.map(s => [Number(s.weight), Number(s.reps)]) : Array.from({ length: sets }, () => [start, reps]);
    const could = (w, j) => Math.max(1, Math.floor(30 * (max * (k === off ? 0.92 : 1) * (1 - 0.015 * j) / w - 1)));
    const did = plan.map(([w, r], j) => [w, Math.min(r, could(w, j))]);
    seen.push({ plan: plan[0], did: did.map(x => x.join('x')).join(' '), over: k === off ? 0 : plan[0][1] - could(plan[0][0], 0), max });
    list.push(entry(d, name, did)); S.setWorkouts([...list]);
    max *= growth;
  }
  return seen;
}
test('Following the suggestions for 14 weeks tracks real strength', () => {
  window.climb = {};
  [[185, 5, 3], [135, 10, 3], [40, 12, 3], [225, 3, 5]].forEach(([w, r, n]) => {
    const seen = train(w, r, n); window.climb[`${w}x${r}`] = seen.map(s => s.did);
    ok(seen.every(s => s.over <= 2), `${w}×${r}: asked for ${Math.max(...seen.map(s => s.over))} reps too many`);
    const end = seen.at(-1), best = Math.max(...seen.slice(-5).map(s => A.estimateOneRm(s.plan[0], s.plan[1])));
    ok(end.plan[0] > w, `${w}×${r}: the weight never went up`);
    ok(best > end.max * 0.93 && best < end.max * 1.07, `${w}×${r}: planned ${Math.round(best)}, able ${Math.round(end.max)}`);
  });
});

/* ---------- The plan saved with the workout, and one yardstick ---------- */
const goalSet = (weight, reps, goal) => ({ weight, reps, working: true, goal: { weight: goal[0], reps: goal[1] } });
test('The day and each set\'s target are saved, and survive a backup and an edit', () => {
  reset(rotation()); pick('Bench Press'); $('logSet').click(); finish();
  const w = stored().at(-1); same(w.day, { plan: 'ppl', split: 'push', focus: 'chest' }); same([w.sets[0].goal.weight, w.sets[0].goal.reps], [w.sets[0].weight, w.sets[0].reps]);
  const c = R.cleanEntry(JSON.parse(JSON.stringify(w))); same([c.day, c.sets[0].goal], [w.day, w.sets[0].goal]);
  same([R.cleanEntry({ ...w, day: { plan: 5 } }).day, R.cleanEntry({ ...w, sets: [{ ...w.sets[0], goal: { weight: 'x', reps: 5 } }] }).sets[0].goal], [undefined, undefined], 'damaged ones are dropped');
  Hist.openEntryEditor(w.id); $('entrySave').click(); same([stored().at(-1).day, stored().at(-1).sets[0].goal], [w.day, w.sets[0].goal], 'edited');
  Hist.openEntryEditor(w.id); $('entryDate').value = day(-1); $('entryUnit').value = 'kg'; $('entrySave').click(); const m = S.workouts.find(x => x.id === w.id); same([m.day, m.sets[0].goal], [undefined, undefined], 'moved');
});
test('A saved day counts over a guess, unless the split changed or the work is another day\'s', () => {
  const pull = { plan: 'ppl', split: 'pull', focus: 'uback' }, tag = (list, d) => list.map(w => ({ ...w, day: d }));
  reset(tag(workout(-1, ['Lat Pulldown', 3], ['Face Pull', 3]), pull)); same(Split.typeOn(day(-1)), { split: 'pull', focus: 'uback' });
  reset(tag(workout(-1, ['Lat Pulldown', 3], ['Face Pull', 3]), { ...pull, plan: 'ul' })); same(Split.typeOn(day(-1)).focus, 'lats');
  reset(tag(workout(-1, ['Squat', 4], ['Leg Curl', 3]), pull)); same(Split.typeOn(day(-1)).split, 'legs');
});
test('One set of another focus does not flip the day; opening with it does', () => {
  reset([...rotation(), ...workout(-3, ['Bench Press', 3]), ...workout(-2, ['Leg Extension', 3])]);   // lats are due
  const now = (...list) => Split.plannedType(today(), list.map(([name, sets]) => ({ name, sets }))).focus;
  same([now(['Lat Pulldown', 3]), now(['Chest-Supported Row', 4], ['Face Pull', 3]), now(['Lat Pulldown', 4], ['Chest-Supported Row', 3])], ['lats', 'uback', 'lats']);
});
test('A lift that opens both leg days does not decide which one it is', () => {
  const list = [...workout(-12, ['Leg Press', 2], ['Leg Extension', 4]), ...workout(-9, ['Leg Press', 2], ['Leg Curl', 3], ['Hip Thrust', 2]), ...workout(-6, ['Leg Press', 2], ['Leg Extension', 4]), ...workout(-3, ['Bench Press', 3]), ...workout(-2, ['Lat Pulldown', 3])];
  reset(list); same(Split.plannedType(today()).focus, 'hams');
  reset([...list, ...workout(0, ['Leg Press', 2])]); same(Split.plannedType(today(), [{ name: 'Leg Press', sets: 2 }]).focus, 'hams', 'after leg press');
  ok(!upNext().includes('Leg Extension'), `stays on hamstrings: ${upNext()}`);
});
test('Reaching the target never counts as weaker; clearly missing it does', () => {
  const heavy = sets => [entry(day(-8), 'Overhead Press', [[155, 5]]), { ...entry(day(-3), 'Overhead Press', []), sets }];
  reset(heavy([goalSet(160, 3, [160, 3])])); let [a] = Rec.analyzeMuscles(['fdelt']); same([a.latest, a.dips], ['improved', 0]); same(planned('Overhead Press'), [[160, 4]], 'goes on from there');
  reset(heavy([goalSet(155, 2, [160, 3])])); [a] = Rec.analyzeMuscles(['fdelt']); same(a.dips, 1);
});
test('Going up in weight does not ask for less than you just did', () => {
  reset([entry(day(-3), 'Overhead Press', [[155, 5]])]); const [[w, r]] = planned('Overhead Press');
  ok(w === 160 && A.estimateOneRm(w, r) >= A.estimateOneRm(155, 5) * .995, `${w} × ${r}`);
  reset([entry(day(-3), 'Leg Press', [[540, 2]])]); same(planned('Leg Press'), [[540, 3]], 'no singles');
});

/* ---------- Order in the workout ---------- */
const order = (n, ...list) => list.map(([name, ...sets], i) => entry(day(n), name, sets, { createdAt: `${day(n)}T10:${10 + i}:00.000Z` }));
test('New to a point in the workout: the target is lowered for the work already done', () => {
  const past = order(-4, ['Chest-Supported Row', [230, 8], [230, 8]]), before = order(0, ['Lat Pulldown', [190, 8], [190, 8], [190, 8], [190, 8]], ['Barbell Row', [185, 8], [185, 8], [185, 8], [185, 8]]);
  reset(past); same(planned('Chest-Supported Row')[0][0], 235, 'fresh');
  reset([...past, ...before]); const plan = Plan.planNext('Chest-Supported Row', today()), [w, r] = planned('Chest-Supported Row')[0];
  same(plan.match, false); ok(w < 230 && r >= 7, `${w} × ${r}`); ok(plan.sets[0].plan.includes('Lowered'), plan.sets[0].plan);
  pick('Chest-Supported Row'); $('logSet').click(); finish(); same(stored().at(-1).sets[0].goal, undefined, 'a guess is not held against you');
});
test('Weak when tired never lowers the fresh target; stronger when tired raises it', () => {
  const tired = (n, reps) => order(n, ['Bench Press', [225, 5], [225, 5], [225, 5]], ['Incline Bench Press', [155, 8], [155, 8], [155, 8]], ['Cable Fly', [100, reps]]);
  const fresh = order(-9, ['Cable Fly', [130, 9]]);
  reset([...tired(-14, 9), ...fresh]); same(planned('Cable Fly'), [[130, 10]]);
  reset([...tired(-14, 9), ...fresh, ...tired(-4, 6)]); same(planned('Cable Fly'), [[130, 10]], 'weak');
  reset([...tired(-14, 9), ...fresh, ...tired(-4, 12)]); same(planned('Cable Fly'), [[130, 11]], 'strong'); ok(Plan.planNext('Cable Fly', today()).sets[0].plan.includes('got stronger'), 'says why');
});
test('Fresher than last time: builds on the last time it was that fresh', () => {
  reset([...order(-8, ['Cable Fly', [160, 9]]), ...order(-3, ['Bench Press', [225, 5]], ['Cable Fly', [160, 8]])]);
  same(planned('Cable Fly'), [[160, 10]]); ok(Plan.planNext('Cable Fly', today()).sets[0].plan.includes('as fresh as today'), 'says so');
});
test('How much weaker you get when tired is learned from your log', () => {
  const at8 = { prior: 8, again: false }, days = drop => [-20, -16, -12, -8].flatMap((n, i) => (i % 2 ? order(n, ['Bench Press', ...Array(8).fill([225, 5])], ['Cable Fly', [200 * (1 - drop), 10]]) : order(n, ['Cable Fly', [200, 10]])));
  reset([]); ok(Math.abs(A.tiredFactor('Cable Fly', at8) - .9) < .001, 'to begin with');
  reset(days(.2)); const f = A.tiredFactor('Cable Fly', at8); ok(f < .85 && f > .78, `20% weaker: ${f}`);
  reset(days(0)); ok(A.tiredFactor('Cable Fly', at8) > .97, 'no difference'); same(A.tiredFactor('Cable Fly', { prior: 0, again: false }), 1);
});
test('Curls after back work are not compared with fresh ones', () => {
  const back = n => order(n, ['Lat Pulldown', [190, 8], [190, 8], [190, 8], [190, 8]], ['Chest-Supported Row', [230, 8], [230, 8], [230, 8], [230, 8]], ['Preacher Curl', [70, 10], [70, 8], [70, 8]], ['Reverse Curl', [30, 9], [30, 9]]);
  reset([...order(-6, ['Reverse Curl', [40, 7], [40, 7]]), ...back(-3)]); same(Rec.analyzeMuscles(['forearms'])[0].dips, 0);
});

/* ---------- Suggestions ---------- */
test('Weight goes up once every set tops the range, by a step that fits', () => {
  reset([entry(day(-3), 'Squat', [[200, 8], [200, 8], [200, 7]])]); same(planned('Squat'), [[200, 8], [200, 8], [200, 8]]);
  reset([entry(day(-3), 'Squat', [[200, 8], [200, 8], [200, 8]])]); same(planned('Squat'), [[205, 8], [205, 8], [205, 8]]);
  reset([entry(day(-3), 'Squat', [[200, 5], [200, 5], [200, 5], [200, 4], [200, 3]])]); same(planned('Squat'), [[205, 4], [205, 4], [205, 4], [205, 4], [205, 3]], 'most of five sets');
  same([[5, 5, 5], [8, 8, 9, 12, 12], [8, 9, 10, 11, 12], [6, 7, 8], [3, 4]].map(Plan.usualRange), [[3, 5], [8, 12], [8, 12], [5, 8], [3, 5]], 'ranges');
  // 15 → 20 lb is a third heavier: more reps first.
  reset([entry(day(-3), 'Lateral Raise', [[15, 12], [15, 12]])]); same(planned('Lateral Raise'), [[15, 13], [15, 12]]);
});
test('Weight stacks in 15 lb jumps are noticed: plan, buttons, ease and deload stay on them', () => {
  reset([entry(day(-7), 'Cable Fly', [[145, 10], [145, 10]]), entry(day(-3), 'Cable Fly', [[160, 12], [160, 12]])]);
  same(planned('Cable Fly'), [[175, 9], [175, 9]]);
  same([Plan.easierWeight(160, 7, 12, Plan.gridOf('Cable Fly')), Plan.deloadSets(S.workouts[1]).map(s => s.weight)], [130, ['130']]);
  pick('Cable Fly'); $('weightPlus').click(); same($('weightInput').value, '190'); document.querySelector('[data-nudge="weight"][data-dir="-1"]').click(); same($('weightInput').value, '175');
  reset([entry(day(-3), 'Bench Press', [[95, 8], [135, 5], [185, 5], [225, 4]])]); same(Plan.gridOf('Bench Press'), { step: 5, origin: 0 }, 'barbell');
  reset([entry(day(-3), 'Leg Curl', [[160, 8]])], { exercises: { 'leg curl': { name: 'Leg Curl', primary: ['hams'], secondary: [], step: 15, stepUnit: 'lbs' } } });
  pick('Leg Curl'); type('weightInput', '160'); $('weightPlus').click(); same($('weightInput').value, '175', 'own step counts from your weights');
});
test('A stronger second set sets the rep range too', () => {
  reset([entry(day(-3), 'Bench Press', [[95, 8], [95, 10]])]); same(planned('Bench Press'), [[95, 9], [95, 10]]);
});
test('Your own rep range and weight step are used', () => {
  const ex = { 'lateral raise': { name: 'Lateral Raise', primary: ['sdelt'], secondary: [], reps: [10, 12], step: 2.5, stepUnit: 'lbs' } };
  reset([entry(day(-3), 'Lateral Raise', [[25, 12], [25, 12]])], { exercises: ex }); same(planned('Lateral Raise'), [[27.5, 10], [27.5, 10]]);
  pick('Lateral Raise'); $('weightPlus').click(); same($('weightInput').value, '30');
});
test('Rep ranges and step are saved from the exercise editor', () => {
  reset(); Set_.openEditor('Bench Press'); $('dialogRepsLo').value = '5'; $('dialogSave').click(); ok(said.at(-1)?.includes('both ends'), 'half a range is refused');
  $('dialogRepsHi').value = '5'; $('dialogLaterLo').value = '10'; $('dialogLaterHi').value = '15'; $('dialogStep').value = '2.5'; $('dialogSave').click();
  const p = S.normalizeSettings(JSON.parse(store.get('simpleWorkoutLog_settings_v1'))).exercises['bench press'];
  same([p.reps, p.repsLater, p.step, p.stepUnit], [[5, 5], [10, 15], 2.5, 'lbs']);
  Set_.openEditor('Bench Press'); same($('dialogRepsHi').value, '5'); $('dialogCancel').click();
});
test('One off day is skipped; two in a row are taken seriously', () => {
  const good = entry(day(-10), 'Squat', [[200, 7]]), bad = entry(day(-6), 'Squat', [[200, 4]]), worse = entry(day(-2), 'Squat', [[200, 3]]);
  reset([good, bad]); same(planned('Squat'), [[200, 7]]); ok(Plan.planNext('Squat', today()).sets[0].plan.includes('off day'), 'says so');
  reset([good, bad, worse]); same(Number(planned('Squat')[0][1]) <= 4, true, 'builds on the latest');
  const [q] = Rec.analyzeMuscles(['quads']); same(q.deloadReason, 'weaker 2 sessions in a row');
});
test('Sore last time, or a long break: match it, don\'t push', () => {
  reset([entry(day(-3), 'Squat', [[200, 6]], { sore: true })]); pick('Squat'); same($('repsInput').value, '6'); ok($('overloadChip').textContent.includes('sore last session'), $('overloadChip').textContent);
  reset([entry(day(-60), 'Squat', [[200, 6]])]); same(planned('Squat'), [[200, 6]]);
});
test('Bodyweight and holds move on too', () => {
  reset([entry(day(-3), 'Pull-Up', [[0, 12], [0, 12]], { kind: 'bodyweight', bodyweight: 180 })]); same(planned('Pull-Up'), [[0, 13], [0, 12]]);
  reset([entry(day(-3), 'Pull-Up', [[25, 8], [25, 8]], { kind: 'bodyweight', bodyweight: 180 })]); same(planned('Pull-Up'), [[30, 8], [30, 8]]);
  reset([entry(day(-3), 'Plank', [[0, 60], [0, 45]], { kind: 'time' })]); same(planned('Plank'), [[0, 65], [0, 45]]);
});
test('Missing the first set offers a lighter weight; nothing changes by itself', () => {
  reset([entry(day(-3), 'Squat', [[200, 8], [200, 8], [200, 7]])]); pick('Squat');
  type('repsInput', '5'); $('logSet').click(); same($('weightInput').value, '200', 'unchanged');
  const b = $('logScreen').querySelector('[data-ease]'); ok(!b.classList.contains('hidden'), 'offered'); b.click();
  same($('weightInput').value, '180'); ok(b.classList.contains('hidden'), 'gone'); finish(); same(bare(stored().at(-1).sets), [{ weight: 200, reps: 5, working: true }]);
});
test('More reps at the same weight on later sets counts as progress', () => {
  reset([entry(day(-7), 'Squat', [[200, 8], [200, 6]]), entry(day(-3), 'Squat', [[200, 8], [200, 7]])]);
  same(Rec.analyzeMuscles(['quads'])[0].latest, 'improved');
});

/* ---------- Deloads and weekly sets ---------- */
test('Deload: half the sets, about 10% lighter, same reps, then back to normal', () => {
  const list = [[-14, 8], [-10, 6], [-6, 5]].map(([n, r]) => entry(day(n), 'Squat', [[200, r], [200, r], [200, r], [200, r]]));
  reset(list, { goals: { quads: 12 } }); pick('Squat'); $('startDeload').click();
  same($('setList').children.length, 2, 'sets'); same([$('weightInput').value, $('repsInput').value], ['180', '5']);
  ok(Suggest.behindMuscles(A.weeklyVolume().counts).every(m => m.id !== 'quads'), 'no push for a muscle due a deload');
  $('logSet').click(); finish(); same([stored().at(-1).isDeload, stored().at(-1).sets[0].working], [true, false]);
  const [q] = Rec.analyzeMuscles(['quads']); same([q.deloadReason, q.deloading], ['', today()]);
  ok(Suggest.behindMuscles(A.weeklyVolume().counts).every(m => m.id !== 'quads'), 'nor for one on a deload');
  pick('Leg Extension'); ok($('deloadPrompt').textContent.includes('Keep this one light too'), 'offers it for the other exercises');
});
test('Sore but still improving is no reason to deload; ten days off is rest', () => {
  reset([-12, -8, -4].map((n, i) => entry(day(n), 'Squat', [[200 + 10 * i, 5]], { sore: true }))); same(Rec.analyzeMuscles(['quads'])[0].deloadReason, '');
  reset([-28, -24, -20].map((n, i) => entry(day(n), 'Squat', [[200 - 20 * i, 5]], { sore: true }))); same([Rec.analyzeMuscles(['quads'])[0].deloadReason, Rec.analyzeMuscles(['quads'])[0].fatigue], ['', '']);
});
test('The 4-week average smooths the 7-day count', () => {
  reset([-27, -20, -13, -7].map(n => entry(day(n), 'Squat', [[200, 5], [200, 5], [200, 5], [200, 5]])));
  same(A.weeklyVolume().counts.quads, 0); same(A.averageVolume().quads, 4);
  reset([entry(day(-3), 'Squat', [[200, 5]])]); same(A.averageVolume(), null, 'too early to say');
});

/* ---------- Timing ---------- */
test('Set, rest and total time are recorded while logging', () => {
  reset([], { restSeconds: 120 }); shift = new RealDate().setHours(12, 0, 0, 0) - RealDate.now();
  pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); shift += 6e4; $('logSet').click();
  shift += 12e4; $('restSkip').click(); shift += 3e4; $('logSet').click();
  shift += 9e4; $('logSet').click(); finish();
  const sets = stored()[0].sets.map(s => [s.secs, s.rest]).map(p => p.map(v => (v === undefined ? null : Math.round(v / 5) * 5)));
  same(sets, [[null, null], [30, 120], [null, 75]]);
  const t = Time.timeSpent(stored()); same([t.total, t.lifting, t.resting].map(v => Math.round(v / 5) * 5), [300, 60, 240]);
  ok($('dayTime').textContent.startsWith('5 min · about 1 lifting'), $('dayTime').textContent);
  Hist.openEntryEditor(stored()[0].id); $('entrySave').click(); same(stored()[0].sets[1].rest > 0, true, 'kept when edited');
});
test('Long gaps and filled-in past days are left out of the time', () => {
  const t0 = 1.8e9, w = (start, ...ats) => ({ startedAt: new RealDate((t0 + start) * 1000).toISOString(), kind: 'weight', sets: ats.map(a => ({ reps: 5, at: t0 + a })) });
  same(Time.timeSpent([w(0, 60, 240), w(8000, 8060)]).total, 300);
  reset(); change('workoutDate', day(-3)); pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click(); finish();
  same(stored()[0].sets, [{ weight: 200, reps: 5, working: true }]);
});
test('Weaker after a much shorter rest is not held against you', () => {
  const timed = (n, reps, rest) => entry(day(n), 'Squat', reps.map(r => [200, r]), {}), rested = (w, rest) => { w.sets.forEach((s, i) => { if (i) s.rest = rest; }); return w; };
  reset([rested(timed(-7, [8, 8]), 200), rested(timed(-3, [6, 5]), 60)]); same(Rec.analyzeMuscles(['quads'])[0].dips, 0);
  reset([rested(timed(-7, [8, 8]), 200), rested(timed(-3, [6, 5]), 190)]); same(Rec.analyzeMuscles(['quads'])[0].dips, 1);
});
test('An open exercise keeps its plan and timing when the app is reopened', () => {
  reset([entry(day(-3), 'Squat', [[200, 6]])]); pick('Squat'); const d = JSON.parse(store.get('simpleWorkoutLog_draft_v1'));
  ok(d.startedAt && d.base.match && d.sets[0].plan && d.sets[0].goal.reps === 7, 'saved with the draft');
});

/* ---------- Rest timer ---------- */
test('Exercise library: every name is used once and has valid muscles', () => {
  const seen = new Map();
  LIBRARY.forEach(([names, primary, secondary, path]) => {
    names.forEach(n => { const k = U.exKey(n); ok(!seen.has(k) || seen.get(k) === names[0], `"${n}" is in ${seen.get(k)} and ${names[0]}`); seen.set(k, names[0]); });
    ok(primary.length >= 1 && primary.length <= 2, `${names[0]}: primary muscles`);
    ok([...primary, ...secondary].every(m => MUSCLE_IDS.includes(m)), `${names[0]}: unknown muscle`);
    ok(new Set([...primary, ...secondary]).size === primary.length + secondary.length, `${names[0]}: muscle listed twice`);
    ok(!path || /^[A-Z][A-Za-z]+\/[A-Za-z0-9]+$/.test(path), `${names[0]}: ExRx page`);
  });
});
test('Day strip: goes back to the first workout, marks trained days, and a tap opens the day', () => {
  reset([entry(day(-70), 'Squat', [[200, 5]]), entry(day(-1), 'Bench Press', [[200, 5]])]);
  const strip = $('weekStrip'), at = d => strip.querySelector(`[data-date="${d}"]`);
  ok(at(day(-70))?.classList.contains('trained'), 'first workout'); ok(!at(day(-2)).classList.contains('trained'), 'rest day');
  ok(at(today()).classList.contains('selected'), 'today is chosen');
  at(day(-1)).click();
  same([$('workoutDate').value, $('dayTitle').textContent, strip.querySelectorAll('.selected').length], [day(-1), 'Push day', 1]);
  ok($('addExerciseBtn').textContent.includes(U.shortDate(day(-1))), 'the button says which day');
  $('todayBtn').click(); same($('workoutDate').value, today());
  change('workoutDate', '2009-05-06'); ok(at('2009-05-06').classList.contains('selected'), 'a day years ago'); ok(strip.children.length < 60, 'not every week since');
  $('todayBtn').click(); ok(at(today()).classList.contains('selected'), 'back to today');
});
test('Today shows what the day added and the 7-day total', () => {
  reset([entry(day(-2), 'Leg Extension', [[100, 10], [100, 10]]), entry(today(), 'Leg Extension', [[100, 10]])], { goals: { quads: 10 } });
  same($('dayMuscles').textContent.replace(/\s+/g, ' ').trim(), 'Quads +1 3 / 10 wk');
});
test('Sets can be removed, and the 1RM waits for a working set', () => {
  reset([{ ...entry(day(-3), 'Bench Press', [[95, 8], [200, 5]]), sets: [{ weight: 95, reps: 8, working: false }, { weight: 200, reps: 5, working: true }] }]);
  pick('Bench Press'); same($('setList').children.length, 2); ok($('liveEstimate').classList.contains('hidden'), 'hidden on a warm-up');
  $('setList').querySelector('[data-sel="1"]').click(); ok(!$('liveEstimate').classList.contains('hidden'), 'shown on a working set');
  $('removeSet').click(); same($('setList').children.length, 1); ok($('removeSet').classList.contains('hidden'), 'the last set stays');
});
/* ---------- The day's plan ---------- */
// Entries for one day, in order: [name, working sets].
const workout = (n, ...list) => list.map(([name, sets], i) => entry(day(n), name, Array(sets).fill([100, 8]), { createdAt: `${day(n)}T10:${10 + i}:00.000Z` }));
const rotation = () => [
  ...workout(-10, ['Bench Press', 3], ['Cable Fly', 3], ['Tricep Pushdown', 3]),
  ...workout(-9, ['Leg Press', 3], ['Leg Extension', 4], ['Calf Raise', 3]),
  ...workout(-8, ['Lat Pulldown', 4], ['Barbell Pullover', 2], ['Preacher Curl', 3]),
  ...workout(-6, ['Overhead Press', 3], ['Lateral Raise', 4], ['Tricep Pushdown', 3]),
  ...workout(-5, ['Leg Press', 3], ['Leg Curl', 4], ['Hip Thrust', 3]),
  ...workout(-4, ['Chest-Supported Row', 4], ['Face Pull', 3], ['Preacher Curl', 3]),
];
const upNext = (n = 0, opts) => Suggest.dayPlan(day(n), opts).items.map(x => x.name);
test('Push, pull and legs days and their focus are recognized', () => {
  reset(rotation());
  same(Split.trainingDays(today()).map(d => `${d.type.split} ${d.type.focus}`), ['pull uback', 'legs hams', 'push delts', 'pull lats', 'legs quads', 'push chest']);
  same(Split.dayType([{ name: 'Bench Press', sets: 3 }, { name: 'Lat Pulldown', sets: 3 }, { name: 'Leg Press', sets: 3 }]), null, 'full body');
});
test('The rotation picks the split trained longest ago, with the other focus', () => {
  const next = () => { const t = Split.plannedType(today()); return `${t.split} ${t.focus}`; };
  reset(rotation()); same(next(), 'push chest'); same($('dayTitle').textContent, 'Push day');
  reset([...rotation(), ...workout(-3, ['Bench Press', 3])]); same(next(), 'legs quads');
  reset([...rotation(), ...workout(-3, ['Bench Press', 3]), ...workout(-2, ['Leg Extension', 3])]); same(next(), 'pull lats');
});
test('What you start with decides the day; a lift done on both focus days does not', () => {
  const start = name => { const t = Split.plannedType(today(), [{ name, sets: 3 }]); return `${t.split} ${t.focus}`; };
  reset([...workout(-14, ['Chest-Supported Row', 4], ['Face Pull', 3]), ...rotation()]);
  same([start('Overhead Press'), start('Leg Press'), start('Leg Curl'), start('Chest-Supported Row'), start('Calf Raise')],
    ['push delts', 'legs quads', 'legs hams', 'pull uback', 'push chest']);
});
test('The plan follows your habits, in your order, without goals', () => {
  reset(rotation());
  same(upNext().slice(0, 3), ['Bench Press', 'Cable Fly', 'Tricep Pushdown']);
});
test('A muscle short on sets moves its exercises up; one that is done moves down', () => {
  const goals = { lats: 10, uback: 10, rdelt: 10, biceps: 10 };
  const list = [...rotation(), ...workout(-3, ['Bench Press', 3]), ...workout(-2, ['Leg Extension', 3])];
  reset(list, { goals });
  const plan = Suggest.dayPlan(today());
  ok(plan.items.some(x => x.name === 'Lat Pulldown' && /Your usual.*Lats .* short/.test(x.why)), `both reasons: ${JSON.stringify(plan.items)}`);
  ok(upNext().every(n => !['Bench Press', 'Leg Press', 'Overhead Press'].includes(n)), 'no big lifts from other days');
  const rank = goal => upNext(0, { more: 12 }).indexOf(goal);
  const before = rank('Preacher Curl');
  reset([...list, ...workout(-1, ['Dumbbell Curl', 10])], { goals });
  S.uiState.dayType = { date: today(), split: 'pull', focus: 'lats' };
  ok(rank('Preacher Curl') > before, `curls drop once biceps are done (${before} to ${rank('Preacher Curl')})`);
  S.uiState.dayType = null;
});
test('Short of today\'s share of a goal: a set more, on the page and in the exercise', () => {
  const list = [-13, -10, -7, -4].flatMap((n, i) => workout(n, ['Leg Press', 2], [i % 2 ? 'Leg Curl' : 'Leg Extension', 3], ['Calf Raise', 3]));
  const go = (goals, extra = []) => { reset([...list, ...extra], { goals: { ...Object.fromEntries(MUSCLE_IDS.map(m => [m, 0])), ...goals } }); change('planTypeSelect', 'legs:quads'); };
  go({ calves: 12 }); const item = Suggest.dayPlan(today()).items.find(x => x.name === 'Calf Raise'); ok(item.more.startsWith('Calves') && item.why.includes('1 more set'), JSON.stringify(item));
  $('planList').querySelector('[data-suggest="Calf Raise"]').click(); same($('setList').children.length, 4); $('discardExercise').click();
  go({ calves: 5 }); same(Suggest.dayPlan(today()).items.find(x => x.name === 'Calf Raise').more, '', 'enough as it is');
  go({ calves: 12 }, [entry(day(-2), 'Calf Raise', [[100, 5]], { sore: true }), entry(day(-1), 'Calf Raise', [[100, 5]], { sore: true })]);
  ok(Suggest.dayPlan(today()).items.every(x => !x.more), 'not for a sore muscle');
  change('planTypeSelect', '');
});
// Quads twice a week, 5 sets each, then 10 in one day `ago` days back.
const crammed = ago => [...[-24, -21, -17, -14].map(n => n - ago + 3), ...[]].flatMap(n => workout(n, ['Leg Press', 2], ['Leg Extension', 3], ['Leg Curl', 3])).concat(workout(-ago, ['Leg Press', 2], ['Leg Extension', 8], ['Leg Curl', 3]));
const quadsOnly = { goals: { ...Object.fromEntries(MUSCLE_IDS.map(m => [m, 0])), quads: 10 } };
test('Weekly sets over time: every day matches the 7-day count', () => {
  reset([...rotation(), ...workout(0, ['Bench Press', 4])]);
  const list = A.rollingSets(day(-9), today()); same([list.length, list[0].date, list.at(-1).date], [10, day(-9), today()]);
  list.forEach(d => same(d.counts, A.volumeBetween(U.addDays(d.date, -6), d.date).counts, d.date));
  same(list.at(-1).counts, A.weeklyVolume().counts, 'today');
});
test('Muscles turn on and off on the sets graph, keep their color, and are remembered', () => {
  reset(rotation()); S.saveUiState({ setsChart: null }); Sets.renderSetsChart();
  const b = m => $('setsToggles').querySelector(`[data-muscle="${m}"]`), isOn = m => b(m).getAttribute('aria-pressed') === 'true';
  const color = m => b(m).querySelector('line').getAttribute('style'), count = () => $('setsToggles').querySelectorAll('[aria-pressed="true"]').length;
  same(count(), 4); const was = color('quads'); b('chest').click(); same([isOn('chest'), color('quads') === was, count()], [false, true, 3]);
  ['chest', 'biceps', 'triceps'].forEach(m => b(m).click()); same(count(), 6); b('calves').click(); same([count(), isOn('calves')], [6, false], 'six at most');
  same(new Set([...$('setsToggles').querySelectorAll('line')].map(l => l.getAttribute('style'))).size, 6, 'all different');
  same(Object.keys(JSON.parse(store.get('simpleWorkoutLog_ui_v1')).setsChart.on).sort(), ['biceps', 'chest', 'hams', 'lats', 'quads', 'triceps']);
  ['biceps', 'chest', 'hams', 'lats', 'quads', 'triceps'].forEach(m => b(m).click()); same(count(), 0, 'all off');
  S.uiState.setsChart = { on: { nope: 0, chest: 99, lats: 1, quads: 1 }, weeks: 7 }; Sets.renderSetsChart(); same([count(), $('setsRange').value], [1, '12'], 'damaged settings');
  S.saveUiState({ setsChart: null });
});
test('The sets graph reads out any day, and hides with nothing logged', () => {
  reset([...workout(-8, ['Leg Extension', 4]), ...workout(-1, ['Leg Extension', 3])], { goals: { quads: 10 } }); Sets.renderSetsChart();
  const quads = () => $('setsToggles').querySelector('[data-muscle="quads"] b').textContent, key = k => $('setsCanvas').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  same([$('setsWhen').textContent, quads()], ['Last 7 days', '3/10']);
  key('Home'); same([$('setsWhen').textContent, quads()], [`7 days to ${U.longDate(day(-8))}`, '4/10']); key('End'); same(quads(), '3/10');
  reset(); Sets.renderSetsChart(); ok($('setsCard').classList.contains('hidden'), 'hidden');
});
test('Longer ranges plot one point a week, so every set counts once', () => {
  reset(Array.from({ length: 40 }, (_, i) => i * 2).flatMap(n => workout(-n, ['Leg Extension', 2]))); S.saveUiState({ setsChart: { on: { quads: 0 }, weeks: 12 } }); Sets.renderSetsChart();
  const c = $('setsCanvas'), key = k => c.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })), value = () => Number($('setsToggles').querySelector('[data-muscle="quads"] b').textContent.split('/')[0]);
  let sum = value(), n = 1; const points = Number(c.getAttribute('aria-valuemax')) + 1; same(points, 11);
  while (n < points) { key('ArrowLeft'); sum += value(); n++; }
  same(sum, A.volumeBetween(day(-76), today()).counts.quads, 'adds up to every set in those weeks');
  S.saveUiState({ setsChart: { on: { quads: 0 }, weeks: 4 } }); Sets.renderSetsChart(); same(c.getAttribute('aria-valuemax'), '27', 'daily up to 4 weeks');
  S.saveUiState({ setsChart: null });
});
test('A tick shows where the bar lands when the oldest sets drop off', () => {
  const goals = { goals: { ...quadsOnly.goals } }, row = () => $('goalProgress').querySelector('.goal-row'), at = () => row().querySelector('.bar-tick i')?.style.getPropertyValue('--at');
  reset([...workout(-6, ['Leg Extension', 3]), ...workout(-2, ['Leg Extension', 4])], goals); same(at(), '40%'); ok(row().textContent.includes('3 drop off tomorrow'), row().textContent);
  reset([...workout(-7, ['Leg Extension', 9]), ...workout(-4, ['Leg Extension', 1]), ...workout(-2, ['Leg Extension', 4])], goals); same(at(), '40%', 'already gone ones are ignored'); ok(row().textContent.includes(`1 drops off ${U.weekday(day(3))}`), row().textContent);
  reset([...workout(-5, ['Leg Extension', 3]), ...workout(-3, ['Leg Extension', 6]), ...workout(-1, ['Leg Extension', 5])], goals); same(at(), undefined, 'still full after'); ok(row().textContent.includes('3 drop off'), 'but it says so');
  reset(workout(-9, ['Leg Extension', 3]), goals); same(at(), undefined, 'nothing to drop'); ok(!row().textContent.includes('drop'), row().textContent);
  reset(workout(-2, ['Leg Extension', 4]), goals); same(at(), undefined, 'all of them'); ok(row().textContent.includes('4 drop off'), row().textContent);
  reset(crammed(3), quadsOnly); same(at(), undefined, 'the faded warning replaces it');
});
test('After ten sets in one day the muscle is not done for the week', () => {
  reset(crammed(3), quadsOnly); same(A.weeklyVolume().counts.quads, 10, 'the bar is full');
  const b = Suggest.bunched().get('quads'); same([b.sets, b.day], [10, U.weekday(day(4))]); ok(b.todo >= 4 && b.todo <= 7, `about half: ${b.todo}`);
  const text = $('goalProgress').textContent; ok(text.includes(`10 drop off ${b.day}`) && text.includes(`do about ${b.todo}`), text); ok($('goalProgress').querySelector('.bar-drop i'), 'faded');
  change('planTypeSelect', 'legs:quads'); const items = Suggest.dayPlan(today()).items; ok(items.some(x => x.why.includes(`Quads 10 sets drop off ${b.day}`)), JSON.stringify(items)); change('planTypeSelect', '');
  S.setWorkouts([...S.workouts, ...workout(-1, ['Leg Extension', 6])]); same(Suggest.bunched().size, 0, 'settled once you did your share');
});
test('An even week, a once-a-week muscle and too little history give no warning', () => {
  reset([-24, -21, -17, -14, -10, -7, -3].flatMap(n => workout(n, ['Leg Press', 2], ['Leg Extension', 3])), quadsOnly); same([Suggest.bunched().size, $('goalProgress').querySelector('.bar-drop')], [0, null]);
  reset([-24, -17, -10, -3].flatMap(n => workout(n, ['Leg Extension', 10])), quadsOnly); same(Suggest.bunched().size, 0, 'once a week on purpose');
  reset(workout(-3, ['Leg Extension', 10]), quadsOnly); same(Suggest.bunched().size, 0, 'new');
});
test('A one-off day with far more sets is not copied; a set or two more is', () => {
  const sets = () => Plan.planNext('Leg Extension', today()).sets.length;
  reset(crammed(3)); same(sets(), 3);
  reset([-17, -14, -10].flatMap(n => workout(n, ['Leg Extension', 3])).concat(workout(-3, ['Leg Extension', 5]))); same(sets(), 5);
  reset([-17, -14, -10].flatMap(n => workout(n, ['Leg Extension', 3])).concat([-7, -5, -3].flatMap(n => workout(n, ['Leg Extension', 6])))); same(sets(), 6, 'a new habit');
});
test('Far behind: the plan spreads the work instead of cramming', () => {
  reset([-24, -21, -17, -14, -10].flatMap(n => workout(n, ['Leg Press', 2], ['Leg Extension', 3])), quadsOnly); change('planTypeSelect', 'legs:quads');
  const n = Suggest.dayPlan(today()).items.reduce((sum, x) => sum + (X.primaryOf(x.name).includes('quads') ? Plan.planNext(x.name, today(), { more: x.more }).sets.length : 0), 0);
  ok(n >= 5 && n <= 8, `${n} sets, 10 short`); change('planTypeSelect', '');
});
test('Goals that do not fit the days you train are pointed out', () => {
  const list = [-20, -13, -6].flatMap(n => workout(n, ['Leg Extension', 3]));
  reset(list, { goals: { quads: 18 } }); same(Suggest.crowdedGoals(), ['Quads']); ok($('goalsNote').textContent.includes('quads'), $('goalsNote').textContent);
  reset(list, { goals: { quads: 8 } }); same([Suggest.crowdedGoals(), $('goalsNote').textContent], [[], '']);
});
test('Done and open exercises leave the plan, and the usual number ends it', () => {
  reset([...rotation(), ...workout(0, ['Bench Press', 3])]);
  ok(!upNext().includes('Bench Press'), 'done'); ok(!upNext(0, { open: [{ name: 'Cable Fly', sets: 1 }] }).includes('Cable Fly'), 'open');
  reset([...rotation(), ...workout(0, ['Bench Press', 3], ['Cable Fly', 3], ['Tricep Pushdown', 3])]);
  same(Suggest.dayPlan(today()).extra, true); ok(upNext().length <= 3, 'a few optional ones');
});
test('An exercise you skipped makes way for what usually comes after it', () => {
  reset([...workout(-7, ['Bench Press', 3], ['Cable Fly', 3], ['Tricep Pushdown', 3], ['Overhead Tricep Extension', 3]), ...workout(0, ['Bench Press', 3], ['Tricep Pushdown', 3])]);
  change('planTypeSelect', 'push:chest');
  same(upNext()[0], 'Overhead Tricep Extension');
  change('planTypeSelect', '');
});
test('Every split recognizes its days and plans the next one', () => {
  const kinds = (...ds) => ds.flatMap((list, i) => workout(i - ds.length, ...list));
  const push = [['Bench Press', 3], ['Overhead Press', 3], ['Tricep Pushdown', 3]], pull = [['Lat Pulldown', 3], ['Chest-Supported Row', 3], ['Preacher Curl', 3]];
  const legs = [['Squat', 3], ['Leg Curl', 3], ['Calf Raise', 3]], upper = [['Bench Press', 3], ['Lat Pulldown', 3], ['Lateral Raise', 2]];
  const cases = {
    full: [kinds([...upper, ...legs], [...upper, ...legs]), ['full', 'full'], 'full'],
    ul: [kinds(upper, legs, push), ['upper', 'lower', 'upper'], 'lower'],
    pplul: [kinds(push, pull, legs, upper, legs), ['push', 'pull', 'legs', 'upper', 'lower'], 'push'],
    arnold: [kinds([['Bench Press', 3], ['Chest-Supported Row', 3]], [['Overhead Press', 3], ['Preacher Curl', 3], ['Tricep Pushdown', 3]]), ['chestback', 'shoulderarms'], 'legs'],
    bro: [kinds([['Bench Press', 3], ['Cable Fly', 3], ['Tricep Pushdown', 3]], pull, [['Overhead Press', 3], ['Lateral Raise', 4]], [['Preacher Curl', 3], ['Tricep Pushdown', 3]]),
      ['chest', 'back', 'shoulders', 'arms'], 'legs'],
  };
  Object.entries(cases).forEach(([split, [list, want, next]]) => {
    reset(list, { split, goals: Object.fromEntries(MUSCLE_IDS.map(m => [m, 10])) });
    same(Split.trainingDays(today()).map(d => d.type?.split).reverse(), want, split);
    const plan = Suggest.dayPlan(today());
    same(plan.type.split, next, `${split} next`); ok(plan.items.length >= 3, `${split} has a plan`);
    const own = [...Split.musclesOf(next), ...Split.ACCESSORY];
    ok(plan.items.every(x => (X.profileFor(x.name)?.primary || []).every(m => own.includes(m))), `${split}: ${plan.items.map(x => x.name)}`);
    ok($('planList').querySelectorAll('.plan-row').length >= 3 && $('splitNote').textContent.includes('Today: '), `${split} on the page`);
  });
});
test('Upper and arm days draw on what you did on other days, spread over their muscles', () => {
  const list = [...workout(-6, ['Bench Press', 3], ['Cable Fly', 3], ['Tricep Pushdown', 3]), ...workout(-5, ['Lat Pulldown', 3], ['Chest-Supported Row', 3], ['Preacher Curl', 3]), ...workout(-4, ['Squat', 3])];
  const muscles = () => new Set(upNext().flatMap(n => X.primaryOf(n)));
  reset(list, { split: 'pplul' });
  ok(muscles().has('chest') && muscles().has('lats'), upNext().join(', '));
  reset(list, { split: 'bro' }); change('planTypeSelect', 'arms:');
  ok(upNext().includes('Preacher Curl') && upNext().includes('Tricep Pushdown'), upNext().join(', '));
  change('planTypeSelect', '');
});
test('Pushing first on an upper day keeps it an upper day', () => {
  const list = [...workout(-3, ['Lat Pulldown', 3]), ...workout(-4, ['Bench Press', 3]), ...workout(-2, ['Squat', 3])];
  reset(list, { split: 'pplul' });
  same([Split.plannedType(today()).split, Split.plannedType(today(), [{ name: 'Bench Press', sets: 3 }]).split, Split.plannedType(today(), [{ name: 'Squat', sets: 3 }]).split], ['upper', 'upper', 'lower']);
});
test('Switching split keeps your exercises, and focus days can be turned off', () => {
  reset([...rotation(), ...workout(-1, ['Bench Press', 3])]);
  change('split', 'ul');
  same([$('dayTitle').textContent, S.settings.split], ['Lower day', 'ul']);
  ok(upNext().includes('Leg Press'), upNext().join(', '));
  ok($('daySub').textContent.includes('focus'), 'focus on');
  $('splitFocus').click(); same([$('daySub').textContent, S.settings.splitFocus], ['Next in your rotation', false]);
  change('split', 'bro'); ok($('splitFocusRow').classList.contains('hidden'), 'no focus days here');
  change('split', 'full'); ok($('planType').classList.contains('hidden'), 'only one kind of day');
  same([S.normalizeSettings({}).split, S.normalizeSettings({ split: 'nope' }).split, S.normalizeSettings({ split: 'ul' }).split], ['ppl', 'ppl', 'ul']);
});
test('Another day can be picked, and the plan can be turned off', () => {
  reset(rotation());
  change('planTypeSelect', 'pull:lats');
  same([$('dayTitle').textContent, $('planList').querySelector('[data-suggest]').dataset.suggest], ['Pull day', 'Lat Pulldown']);
  change('planTypeSelect', ''); same($('dayTitle').textContent, 'Push day');
  change('split', 'none'); same([$('dayTitle').textContent, $('planType').classList.contains('hidden')], ['Today', true]);
  ok(upNext().length > 0, 'still suggests');
  $('planList').querySelector('[data-suggest]').click(); ok(Log.isLogging(), 'a tap starts it');
  reset(); same([$('dayTitle').textContent, $('planList').textContent.includes('first workout')], ['Today', true], 'nothing logged, no goals');
  reset([], { goals: { chest: 10 } }); ok(upNext().length > 0, 'a new user with goals');
});
test('The rest timer is picked up again after the app was closed', () => {
  reset([], { restSeconds: 120 }); pick('Squat'); type('weightInput', '200'); type('repsInput', '5'); $('logSet').click();
  ok(Rest.rest.on, 'started'); const saved = store.get('simpleWorkoutLog_rest_v1'); ok(saved, 'saved');
  Rest.endRest(); ok(!store.has('simpleWorkoutLog_rest_v1'), 'cleared when done');
  store.set('simpleWorkoutLog_rest_v1', saved); Rest.restoreTimer(); ok(Rest.rest.on, 'restored');
  shift = HOUR; Rest.endRest(); store.set('simpleWorkoutLog_rest_v1', saved); Rest.restoreTimer(); ok(!Rest.rest.on, 'an old timer is dropped');
});

/* ---------- Speed ---------- */
test('Three years of stalled training still saves quickly', () => {
  const names = ['Bench Press', 'Overhead Press', 'Tricep Pushdown', 'Lateral Raise', 'Cable Fly', 'Squat', 'Leg Curl', 'Leg Extension', 'Hip Thrust', 'Calf Raise', 'Pull-Up', 'Barbell Row', 'Hammer Curl', 'Face Pull', 'Barbell Curl'];
  const list = []; let k = 0;
  for (let i = 1095; i > 0; i--) if ([0, 2, 4, 5].includes(i % 7)) for (let j = 0; j < 5; j++) list.push(entry(day(-i), names[(Math.floor(k++ / 5) % 3) * 5 + j], [[100, 8], [100, 8], [100, 7]]));
  reset(list); const t = performance.now(); S.saveWorkouts(); const ms = Math.round(performance.now() - t);
  window.saveMs = ms; ok(ms < 1000, `took ${ms} ms`);
});

/* ---------- Run ---------- */
let failed = 0;
for (const [name, fn] of tests) {
  const li = document.createElement('li');
  li.textContent = name;
  try { await fn(); li.className = 'pass'; } catch (err) {
    failed++;
    li.className = 'fail';
    li.append(Object.assign(document.createElement('pre'), { textContent: err.stack?.includes(err.message) ? err.stack : `${err.message}\n${err.stack}` }));
  }
  document.getElementById('list').append(li);
}
reset();
delete document.documentElement.dataset.theme;
document.getElementById('summary').textContent = failed ? `${failed} of ${tests.length} tests failed` : `All ${tests.length} tests passed`;
document.title = document.getElementById('summary').textContent;
