// Drawn roads that start or end on a roundabout, as the page builds them: a dot at the edge of the circle, then its middle. Somebody points at 24 places
// round each roundabout, coming from 3 directions. Roundabouts of the map count, and junctions that are made one. Usage: node tests/ring-roads.js data/london.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, f = process.argv[2], map = T.whole(JSON.parse(require('fs').readFileSync(f))), base = new T.Network(map, null), ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m);
const S = {time: 'morning', volume: 1, accidents: 'off'}, touch = i => map.roads.filter(r => r.a === i || r.b === i).length, t0 = Date.now(); let rings = 0, n = 0, good = 0, old = 0, joined = 0, last = null; const why = {}, runs = [];
const put = (p, pts, type) => { const built = [{id: 1, type, name: 'x', pts}], lv = T.extend(map, {built}), q = lv.wrong ? null : T.reseat(map, lv, {...p, built}); return {q, lv, no: lv.wrong || T.check(map, q, base)}; };
const places = map.nodes.map((_, i) => i).filter(i => !map.nodes[i].gate && touch(i) > 2), own = places.filter(i => map.nodes[i].ring), list = own.length ? own : places.filter((_, k) => k % 3 === 0);
for (const i of list) {
  const c = map.nodes[i], at = (a, d) => [c.x + d * Math.cos(a), c.y + d * Math.sin(a)]; let p = {nodes: {}, roads: {}}, R = c.ring?.r;
  for (const r of [22, 16, 12]) if (!R) { const q = {nodes: {[i]: {control: 'ring', ring: {r, lanes: 1}}}, roads: {}}; if (!T.check(map, q, base)) { p = q; R = r; } }
  if (!R || Date.now() - t0 > 30000) continue; rings++; let got = 0;
  for (let k = 0; k < 24; k++) for (const side of [-.6, 0, .6]) {
    const a = k * Math.PI / 12, from = at(a + side, R + 45), dot = T.ringSpot(map, i, R, at(a, R), from), ends = k % 2 ? [from, dot, [c.x, c.y]] : [[c.x, c.y], dot, from], x = put(p, ends, 'two'); n++;
    if (!put(p, [from, [c.x, c.y]], 'two').no) old++;
    if (x.no) { const w = x.no.replace(/(meets|top of) .*?( at|\. )/, '$1 …$2'); why[w] = (why[w] || 0) + 1; continue; } good++; got++;
    const net = new T.Network(map, x.q), g = net.rings[i]; if (g && g.roads.length === touch(i) + 1 && !net.badRings.length) joined++; last = x.q; }
  if (got) { runs.push(last); } else console.log('no road fits at junction', i, 'with', touch(i), 'streets, radius', R);
}
console.log(f, {rings, tried: n, built: good, 'straight to the middle': old, refused: why});
ok('every road that is built is an arm of the roundabout', joined === good && good > 0, `${joined} of ${good}`); ok('most places work', good > n * .8, Math.round(good / n * 100) + ' %'); ok('more than without the dot', good >= old);
// traffic uses the new road, and nothing collides
let bad = 0, nan = 0, used = 0; const t1 = Date.now();
for (const q of runs.filter((_, k) => k % Math.ceil(runs.length / 4) === 0)) { const s = new T.Sim(new T.Network(map, q), new T.Demand(base, 1, S)); for (let k = 0; k < 4000 && Date.now() - t1 < 40000; k++) { s.step(); if (k % 20 === 0) for (const l of s.net.links) for (const v of l.lanes) v.cars.forEach((c, j) => { if (l.road.built) used++; if (!isFinite(c.pos)) nan++; if (j && v.cars[j - 1].pos - v.cars[j - 1].length < c.pos - .05) bad++; }); } }
ok('no overlaps', !bad, bad); ok('all positions are numbers', !nan); console.log('vehicles seen on the new roads:', used);
