// Streets that lie on top of each other in the map go side by side. Lays a second street over some streets, then drives on them. Usage: node tests/twins.js data/london.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, raw = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m);
const len = r => T.lengths(r.pts).at(-1), half = r => (r.lanes[0] + r.lanes[1]) * T.LANE / 2, S = {time: 'morning', volume: 1, accidents: 'off'};
// every second copy runs the other way; both kinds come from real imports
const at = raw.roads.map((r, i) => i).filter(i => { const r = raw.roads[i]; return !r.level && len(r) > 45 && !raw.nodes[r.a].gate && !raw.nodes[r.b].gate && !(r.lanes[0] && r.lanes[1]); }).slice(0, 12);
const map = {...raw, roads: [...raw.roads, ...at.map((i, k) => { const r = raw.roads[i], back = k % 2; return {...r, a: back ? r.b : r.a, b: back ? r.a : r.b, pts: back ? r.pts.slice().reverse() : r.pts, lanes: r.lanes[0] ? [1, 0] : [0, 1]}; })]}, n0 = raw.roads.length;
// the smallest distance between the kerbs of two streets; below 0 they overlap
const room = (net, i, j) => Math.min(...net.roads.filter(r => r.id === i).flatMap(a => net.roads.filter(r => r.id === j).map(b => Math.min(...a.mid.map(p => T.project(p, b.mid).d)) - half(a) - half(b))));
const good = net => at.filter((i, k) => room(net, i, n0 + k) > -.05).length, net = new T.Network(map, null), base = net;
ok('copies lie beside their street', good(net) === at.length, `${good(net)} of ${at.length}`);
ok('other streets stay where they are', new T.Network(raw, null).roads.every(r => !r.beside || raw.roads.some((q, j) => j !== r.id && [q.a, q.b].sort().join() === [r.a, r.b].sort().join())));
// with live traffic: change the lanes of a street that has a copy, then close the copy
let plan = {form: 2, nodes: {}, roads: {}}, bad = 0, nan = 0, done = 0, used = new Set(); const s = new T.Sim(net, new T.Demand(base, 1, S));
for (let t = 0; t < 9000; t++) {
  s.step(); if (t % 20 === 0) for (const l of s.net.links) for (const q of l.lanes) q.cars.forEach((c, j) => { if (l.road.id >= n0) used.add(l.road.id); if (!isFinite(c.pos)) nan++; if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05) bad++; });
  if (t % 700 !== 699) continue; const i = at[done % at.length], r = map.roads[i], p = {...plan, roads: {...plan.roads, [i]: {lanes: r.lanes.map(x => x && x + 1)}}}; done++;
  const why = T.check(map, p, base); if (why) { console.log(why); continue; } plan = p; s.adopt(new T.Network(map, plan));
}
ok('still side by side with more lanes', good(s.net) === at.length, `${Object.keys(plan.roads).length} streets changed`); ok('vehicles use the copies', used.size > 0, used.size); ok('no overlaps', !bad && !nan, `bad ${bad} nan ${nan}`);
const shut = new T.Network(map, {...plan, roads: {...plan.roads, [n0]: {lanes: [0, 0]}}}); ok('alone again when the copy is closed', shut.roads.filter(r => r.id === at[0]).every(r => !r.beside));
