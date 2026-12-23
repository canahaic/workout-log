// Time spent: how long sets and rests took, and a day's total. Pure functions,
// no app state. Runs quietly while you log; nothing to start or stop.
//
// Saved with each set: at (when it was logged, in seconds since 1970), rest
// (seconds since the set before) and secs (how long it took, only when it was
// started with "Start set"; otherwise it's estimated from the reps).
const LONG_GAP = 20 * 60;              // a longer gap means you'd stopped, or forgot to finish
const REP_SECONDS = 3;                 // rough time per rep, for sets that weren't timed

const estimate = (reps, kind, side) => reps * (kind === 'time' ? 1 : REP_SECONDS) * (side ? 2 : 1);
const liftSeconds = (s, kind, side) => s.secs || estimate(Number(s.reps) || 0, kind, side);

// Sets logged for a day that's long over are being filled in afterwards, so
// the clock says nothing. (Until 6 am the night still belongs to that day.)
export function isLive(date, now = Date.now()) {
  const hours = (now - new Date(`${date}T00:00:00`).getTime()) / 36e5;
  return hours >= 0 && hours < 30;
}

// Timing for each set being logged ({ reps, done, from, at }; from and at in
// ms), in the same order; {} where it's unknown.
export function timeSets(sets, kind, side) {
  const out = sets.map(() => ({}));
  let last = 0;
  sets.map((s, i) => ({ s, i })).filter(x => x.s.done && x.s.at).sort((a, b) => a.s.at - b.s.at).forEach(({ s, i }) => {
    const guess = estimate(Number(s.reps) || 0, kind, side), took = s.from ? Math.round((s.at - s.from) / 1000) : 0;
    // Far longer than the reps need: "Start set" was tapped long before lifting.
    const timed = kind !== 'time' && took >= 3 && took <= guess * 4 + 45;
    out[i].at = Math.round(s.at / 1000);
    if (timed) out[i].secs = took;
    const rest = Math.round((s.at - last) / 1000) - (timed ? took : guess);
    if (last && rest > 0 && rest <= LONG_GAP) out[i].rest = rest;
    last = s.at;
  });
  return out;
}

export function averageRest(sets) {
  const rests = sets.map(s => s.rest).filter(r => r > 0);
  return rests.length ? rests.reduce((a, b) => a + b, 0) / rests.length : null;
}

// Total, lifting and resting seconds for a group of exercises ({ startedAt,
// sets, kind, side }), or null when there's too little to go on.
export function timeSpent(list) {
  const points = [];
  let lifting = 0;
  list.forEach(w => {
    const timed = w.sets.filter(s => s.at > 0);
    if (!timed.length) return;
    const start = Date.parse(w.startedAt) / 1000;
    if (Number.isFinite(start)) points.push(start);
    timed.forEach(s => { points.push(s.at); lifting += liftSeconds(s, w.kind, w.side); });
  });
  points.sort((a, b) => a - b);
  const total = points.reduce((sum, p, i) => sum + (i && p - points[i - 1] <= LONG_GAP ? p - points[i - 1] : 0), 0);
  return total >= 60 && total > lifting ? { total, lifting, resting: total - lifting } : null;
}

const minutes = s => Math.max(1, Math.round(s / 60));
export const clock = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
// "62 min · about 11 lifting, 51 resting"
export function timeText(t) {
  if (!t) return '';
  const total = minutes(t.total), lifting = Math.min(total, minutes(t.lifting));
  return total < 5 ? `${total} min` : `${total} min · about ${lifting} lifting, ${total - lifting} resting`;
}
