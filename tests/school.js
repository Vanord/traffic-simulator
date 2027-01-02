// Crossings without lights, school guards and school crossings. Usage: node tests/school.js data/london.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, map = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), base = new T.Network(map, null); base.pairs = base.gatePairs();
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), S = {time: 'morning', volume: 1, accidents: 'off'}, size = i => T.lengths(map.roads[i].pts).pop(), one = v => Math.round(v * 10) / 10;
const all = map.roads.map((q, i) => i).filter(i => !map.roads[i].level && map.roads[i].lanes[0] + map.roads[i].lanes[1] && size(i) > 60).sort((a, b) => size(b) - size(a)), walk = (i, more) => ({at: Math.round(size(i) / 2), ...T.WALK, ...more});
const planOf = more => ({nodes: {}, roads: Object.fromEntries(all.slice(0, 32).map((i, k) => [i, {walks: k < 25 ? [walk(i, more)] : [walk(i, {...more, at: 14}), walk(i, {...more, at: Math.round(size(i) - 16)})]}]))});
const trips = (() => { const s = new T.Sim(new T.Network(map, null), new T.Demand(base, 1, S)); for (let k = 0; k < 24000; k++) s.step(); console.log('without crossings', {done: s.done, stuck: s.stuck}); return {made: s.made, done: s.done}; })();
// live traffic: nobody is driven over, everybody gets across, and the trips stay the same
for (const [name, more] of [['without lights', {kind: 'zebra', every: 20}], ['school guard', {kind: 'guard', ...T.GUARD}]]) {
  const plan = planOf(more); ok(name + ': the plan is allowed', !T.check(map, plan, base));
  const net = new T.Network(map, plan), s = new T.Sim(net, new T.Demand(base, 1, S)); let hit = 0, steps = 0, bad = 0, nan = 0, gap = Infinity; const from = new Map();
  for (let k = 0; k < 24000; k++) {
    s.step();
    for (const w of net.walks) if (w.kind === 'guard') { const was = from.get(w) || {phase: 0}; if (w.live.phase === 1 && was.phase === 0) { if (was.at) gap = Math.min(gap, s.now - was.at); was.at = s.now; } was.phase = w.live.phase; from.set(w, was); }
    // a person in the lane of a vehicle that is on the crossing
    for (const l of net.links) for (const o of l.walks || []) for (const f of o.walk.live.folk) if (f.go !== null) { const p = (o.walk.w / 2 + .8 - f.go) * (f.side ? 1 : -1); l.lanes.forEach((q, i) => { if (Math.abs(p - o.y[i]) > 1.2) return; steps++; if (q.cars.some(c => c.pos > o.at[i] - 1 && c.pos - c.length < o.at[i] + 1)) hit++; }); }
    for (const l of net.links) for (const q of l.lanes) q.cars.forEach((c, j) => { if (!isFinite(c.pos) || !isFinite(c.v)) nan++; if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05) bad++; });
  }
  const sum = k => net.walks.reduce((n, w) => n + w.live[k], 0), came = sum('came'), over = sum('over');
  ok(name + ': nobody is driven over', steps > 1000 && !hit, `${hit} of ${steps}`); ok(name + ': people get across', over > came * .9, `${over} of ${came}, after ${one(sum('waited') / over)} s on average`);
  if (more.kind === 'guard') ok(name + ': stops the traffic no more often than set', gap >= T.GUARD.rest - .15 && gap < T.GUARD.rest + 15, `${one(gap)} s`);
  ok(name + ': no overlaps', !bad, bad); ok(name + ': all positions are numbers', !nan); ok(name + ': the trips are the same', Math.abs(s.made - trips.made) <= trips.made * .01, `${s.made} and ${trips.made}`); ok(name + ': the traffic does not lock up', s.done > trips.done * .93, `${s.done} and ${trips.done} arrived`); console.log({walks: net.walks.length, done: s.done, stuck: s.stuck});
}
// who comes when
const count = (more, set, from, minutes) => { const i = all[0], net = new T.Network(map, {nodes: {}, roads: {[i]: {walks: [walk(i, more)]}}}), s = new T.Sim(net, new T.Demand(base, 1, {...S, volume: 0, pace: 1, from, ...set})); for (let k = 0; k < minutes * 600; k++) s.step(); return net.walks[0].live; };
{ const day = {day: T.DAYS.weekday}, off = {day: T.DAYS.holiday}, guard = {kind: 'guard', ...T.GUARD}, n = (...a) => count(...a).came;
  ok('guard: there from 8:00 to 9:00', n(guard, day, 8, 55) > 200 && !n(guard, day, 7, 59) && !n(guard, day, 9, 60)); ok('guard: there from 15:00 to 15:30', n(guard, day, 15, 29) > 100 && !n(guard, day, 14, 59) && !n(guard, day, 15.5, 60));
  ok('guard: not when the schools are closed', !n(guard, off, 8, 55)); ok('guard: there in the morning and the school run, not at midday', n(guard, {time: 'morning'}, 0, 10) && n(guard, {time: 'school'}, 0, 10) && !n(guard, {time: 'midday'}, 0, 10) && !n(guard, {time: 'evening'}, 0, 10));
  const end = count(guard, day, 8.9, 15); ok('guard: nobody is left behind at the end', !end.folk.length && end.over === end.came && end.phase === 0, `${end.over} of ${end.came}`);
  for (const kind of [undefined, 'zebra']) { const q = {kind, every: 60, school: 10}, a = n(q, day, 8, 55), b = n(q, day, 10, 55), c = n(q, off, 8, 55); ok(`school crossing ${kind || 'lights'}: more people at school times`, a > 3 * b && b > 25 && Math.abs(c - b) < 40, `${a} from 8:00, ${b} from 10:00, ${c} on a day off`); } }
// a fresh copy of the map keeps the kind
{ const p = planOf({kind: 'zebra', school: 10}), q = T.carryPlan(map, map, p).plan; ok('an updated map keeps them', Object.values(q.roads).every(e => e.walks.every(w => w.kind === 'zebra' && w.school === 10))); }
