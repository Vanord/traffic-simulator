// Drawn roads: draws random ones, bends and removes them under live traffic. Usage: node tests/built.js data/london.json
require('../sim.js'); const T = globalThis.Traffic, fs = require('fs'), f = process.argv[2], map = JSON.parse(fs.readFileSync(f)), base = new T.Network(map, null); base.pairs = base.gatePairs();
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), r = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(11), copy = o => JSON.parse(JSON.stringify(o)), S = {time: 'morning', volume: 1, accidents: 'off'};
const s = new T.Sim(new T.Network(map, null), new T.Demand(base, 1, S)), no = {}, t0 = Date.now(); let plan = {nodes: {}, roads: {}}, bad = 0, nan = 0, wrong = 0, edits = 0, gone = 0, jumps = 0, used = 0, id = 1, most = 0, reserved = 0, parked = 0;
const some = a => a[Math.floor(r() * a.length)], spot = lv => { const q = some(lv.roads), c = T.lengths(q.pts); return T.sample(q.pts, c, c.at(-1) * (.2 + .6 * r())); };
for (let i = 0; Date.now() - t0 < 45000 && i < 60000; i++) {
  s.step(); if (s.arrived.length) { parked += s.arrived.filter(a => !a.seen && (a.seen = 1) && T.extend(map, plan).parks?.some(n => Math.hypot(s.net.nodes[n].x - a.x, s.net.nodes[n].y - a.y) < 30)).length; }
  if (i % 20 === 0) for (const l of s.net.links) for (const k of l.lanes) { let u = 0; k.cars.forEach((c, q) => { u++; if (c.link !== l) wrong++; if (!isFinite(c.pos)) nan++; if (q && k.cars[q - 1].pos - k.cars[q - 1].length < c.pos - .05) bad++; }); if (l.road.built) used += u; }
  if (i % 150 !== 149) continue;
  const lv = T.extend(map, plan), p = copy(plan), B = p.built ? p.built : [], x = r();
  if (x < .55) { const a = spot(lv), b = r() < .25 ? [a[0] + 120 * (r() - .5), a[1] + 120 * (r() - .5)] : spot(lv), m = [(a[0] + b[0]) / 2 + 60 * (r() - .5), (a[1] + b[1]) / 2 + 60 * (r() - .5)], c = r() < .5 ? [1] : []; B.push({id: id++, type: some(Object.keys(T.BUILD)), pts: [a, [...m, ...c], [...b, ...c]], ...(r() < .3 ? {over: true} : {}), ...(r() < .5 ? {park: true} : {})}); }
  else if (x < .7 && B.length) B.splice(Math.floor(r() * B.length), 1);
  else if (x < .8 && B.length) { const b = some(B); b.pts[1] = [b.pts[1][0] + 30 * (r() - .5), b.pts[1][1] + 30 * (r() - .5)]; }
  else { const n = Math.floor(r() * lv.nodes.length), k = Math.floor(r() * lv.roads.length); if (!lv.nodes[n].gate && lv.roads.filter(q => q.a === n || q.b === n).length > 2 && r() < .5) p.nodes[n] = some([{control: 'mini'}, {control: 'lights'}, {control: 'ring', ring: {r: 16, lanes: 1}}]); else p.roads[k] = {...p.roads[k], kmh: 20}; }
  let q = {...p}; if (B.length) q.built = B; else delete q.built; const nl = T.extend(map, q); if (!nl.wrong) q = T.reseat(lv, nl, q);
  const why = T.check(map, q, base); if (why) { const k = why.replace(/ from .*| of .*| meets .*/, '').slice(0, 60); no[k] = (no[k] || 0) + 1; continue; }
  const pos = new Map(); for (const l of s.net.links) for (const k of l.lanes) for (const c of k.cars) pos.set(c, s.pose(c, 0));
  plan = q; const was = s.count; s.adopt(new T.Network(map, plan)); edits++; gone += was - s.count; most = Math.max(most, (plan.built || []).length);
  for (const l of s.net.links) for (const k of l.lanes) for (const c of k.cars) { const a = pos.get(c), b = s.pose(c, 0); if (a && Math.hypot(a[0] - b[0], a[1] - b[1]) > 15) jumps++; }
}
console.log(f, {edits, refused: no, most, removed: gone, jumps, used, parked, cars: s.count, stuck: s.stuck, arrived: s.done});
ok('no overlaps', !bad, bad); ok('all positions are numbers', !nan); ok('every vehicle is on its own street', !wrong); ok('drawn roads are used', used > 0);
// adding a road and taking it away again leaves the other changes as they were
{ const i = map.roads.findIndex(q => !map.nodes[q.a].gate && !map.nodes[q.b].gate && T.lengths(q.pts).at(-1) > 90 && q.lanes[0] && map.roads.filter(x => x.a === q.b || x.b === q.b).length > 2), q = map.roads[i], n = q.b, c = T.lengths(q.pts), m = T.sample(q.pts, c, c.at(-1) / 2), d = T.unit(m, T.sample(q.pts, c, c.at(-1) / 2 + 1)), outs = base.along(i, 0).at(-1).out.map(o => o.key + ':0');
  const p = {nodes: {[n]: {signs: {[i]: 'stop'}}}, roads: {[i]: {kmh: 20, joins: {0: {0: outs}}}}}, side = k => ({...p, built: [{id: 1, type: 'two', park: true, pts: [m, [m[0] - d[1] * k, m[1] + d[0] * k]]}]}), one = [45, -45, 30, -30].map(side).find(x => !T.extend(map, x).wrong), lv = T.extend(map, one), a = T.reseat(map, lv, one), tail = map.roads.length, b = {...a}; delete b.built;
  ok('a dead end can be built', !lv.wrong && !T.check(map, a, base), lv.wrong || T.check(map, a, base) || ''); ok('changes move to the piece at the junction', a.nodes[n].signs[tail] === 'stop' && a.roads[tail].joins[0] && !a.roads[i].joins && a.roads[i].kmh === 20 && a.roads[tail].kmh === 20, JSON.stringify(a.roads)); ok('and back again', JSON.stringify(T.reseat(lv, map, b)) === JSON.stringify(p));
  const net = new T.Network(map, a), sim = new T.Sim(net, new T.Demand(base, 3, S)); let got = 0; for (let k = 0; k < 9000; k++) { sim.step(); for (const x of sim.arrived) if (!x.n) { x.n = 1; if (Math.hypot(x.x - net.nodes[lv.parks[0]].x, x.y - net.nodes[lv.parks[0]].y) < 30) got++; } } console.log('cars that used the car park in 15 minutes:', got); }
// without a car park the road just ends, and another road can go on from there
{ const q = map.roads.find(q => !map.nodes[q.a].gate && !map.nodes[q.b].gate && !q.level && T.lengths(q.pts).at(-1) > 90), c = T.lengths(q.pts), m = T.sample(q.pts, c, c.at(-1) / 2), d = T.unit(m, T.sample(q.pts, c, c.at(-1) / 2 + 1)), at = k => [m[0] - d[1] * k, m[1] + d[0] * k], road = (id, a, b) => ({id, type: 'two', over: id > 1, pts: [a, b]});
  const k = [45, -45, 30, -30].find(k => !T.extend(map, {built: [road(1, m, at(k))]}).wrong), one = {nodes: {}, roads: {}, built: [road(1, m, at(k))]}, two = {...one, built: [...one.built, road(2, at(k), at(k * 2))]}, a = T.extend(map, one), b = T.extend(map, two);
  ok('a plain dead end', !T.check(map, one, base) && a.ends.length === 1 && !a.parks.length, T.check(map, one, base) || ''); ok('goes on with another road', !T.check(map, two, base) && b.ends.length === 1, T.check(map, two, base) || ''); }
// the same seed gives the same trips with and without drawn roads
{ const list = pl => { const d = new T.Demand(base, 5, S), m = new T.Sim(new T.Network(map, pl), d); let t = ''; const f = d.trips.bind(d); d.trips = function* (x) { for (const q of f(x)) { t += q.dest + q.type; yield q; } }; for (let k = 0; k < 2000; k++) m.step(); return t; }; ok('same trips', list(null) === list(plan)); }
