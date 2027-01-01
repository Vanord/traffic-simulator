// Traffic at the edge of the map. Usage: node tests/edges.js data/london.json
require('../sim.js'); require('../import.js');
const T = globalThis.Traffic, map = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), base = new T.Network(map, null);
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), S = (edges, more) => ({time: 'midday', volume: 1, accidents: 'off', areas: [], edges, ...more});
const E = T.edgesOf(map), gates = map.nodes.map((n, i) => i).filter(i => map.nodes[i].gate && map.roads.some(r => r.a === i || r.b === i));
ok('every street at the edge is in the list once', E.flatMap(e => e.nodes).sort((a, b) => a - b).join() === gates.join(), E.length + ' places for ' + gates.length + ' junctions');
const go = (k, inn, out) => ({at: E[k].at.map(Math.round), in: inn, out}), near = (a, b, t) => Math.abs(a - b) < t * Math.max(b, 1), N = 60000, r = v => v.toFixed(2);
const a = E.findIndex(e => e.comes && e.goes), one = T.countEdge(base, S(), E[a], N), b = E.findIndex((e, k) => k !== a && e.comes), other = T.countEdge(base, S(), E[b], N);
console.log('    at ' + E[a].name + ': ' + Math.round(one.in) + ' in, ' + Math.round(one.out) + ' out');
for (const f of [0, .5, 3, 10]) {
  const x = T.countEdge(base, S([go(a, f, 1)]), E[a], N), y = T.countEdge(base, S([go(a, 1, f)]), E[a], N), z = T.countEdge(base, S([go(a, f, f)]), E[b], N);
  ok('coming in x' + f, near(x.in / one.in, f, .12), r(x.in / one.in)); ok('leaving x' + f, near(y.out / one.out, f, .12), r(y.out / one.out));
  ok('the others keep their own amount', f > 1 ? z.in >= other.in * .9 : z.in <= other.in * 1.1, r(z.in / other.in));
}
// both ends of a through road: twice the traffic, not four times
const count = set => { const D = new T.Demand(base, 5, S(set)); let n = 0; for (let i = 0; i < N * 2; i++) { const t = D.one(); if (t && E[a].nodes.includes(t.gate) && c.nodes.includes(+t.dest.slice(1)) && t.dest[0] === 'n') n++; } return n * D.most; };
const c = E.find((e, k) => k !== a && e.goes && E[a].nodes.some(g => e.nodes.some(h => base.gatePairs().has(g + '>' + h)))); if (c) { const q = count([go(a, 2, 1), go(E.indexOf(c), 1, 2)]) / count(); ok('doubled at both ends, through traffic doubles', near(q, 2, .15), r(q)); }
const same = (x, y) => { for (let i = 0; i < 5000; i++) if (JSON.stringify(x.one()) !== JSON.stringify(y.one())) return false; return true; }, set = [go(a, 4, 2), go(b, .5, 1)];
ok('same trips again', same(new T.Demand(base, 9, S(set)), new T.Demand(base, 9, S(JSON.parse(JSON.stringify(set))))));
ok('no settings, same trips as before', same(new T.Demand(base, 9, S()), new T.Demand(base, 9, {...S(), edges: undefined})));
// a marked area still gets its traffic when streets are shut, and none of it uses them
const s = map.size, sq = [[.1, .1], [.3, .1], [.3, .3], [.1, .3]].map(p => [s[2] * p[0], s[3] * p[1]]), D = new T.Demand(base, 3, S([go(a, 0, 0)], {areas: [{name: 'x', kind: 'shop', pts: sq, in: 1, out: 1}]}));
let bad = 0, n = 0; for (let i = 0; i < 4000; i++) { const t = D.own(D.marked[0], i % 2); if (t) { n++; if (E[a].nodes.includes(t.gate) || E[a].nodes.some(g => t.dest === 'n' + g)) bad++; } } ok('marked areas keep off a street set to nothing', n > 1000 && !bad, n);
const shut = new T.Demand(base, 3, S(E.map((e, k) => go(k, 0, 0)), {areas: D.areas})); let inside = true; for (let i = 0; i < 3000; i++) for (const t of [shut.one(), shut.own(shut.marked[0], i % 2)]) if (t && (t.entry || t.dest[0] === 'n')) inside = false; ok('everything shut: only trips inside the map', inside);
const plan = {nodes: {}, roads: {}, edges: set}, moved = T.carryPlan(map, {...map, nodes: map.nodes.map(n => ({...n, x: n.x + 9}))}, plan); ok('settings follow to a fresh copy of the map', moved.kept === 2 && moved.all === 2 && moved.plan.edges[0].in === 4);
const sim = new T.Sim(new T.Network(map, null), new T.Demand(base, 9, S([go(a, 10, 10), go(b, 10, 10)]))); let hits = 0; if (map.big) sim.prefill(20);
for (let i = 0; i < 9000; i++) { if (i === 4000) sim.demand.settings.edges = [go(a, 3, 0)]; sim.step(); if (i % 50 === 0) for (const k of sim.net.links) for (const q of k.lanes) for (let j = 1; j < q.cars.length; j++) if (q.cars[j - 1].pos - q.cars[j - 1].length < q.cars[j].pos - .05) hits++; }
ok('no overlaps, and a setting changes under way', !hits && sim.demand.edge.get(E[a].nodes[0]).in === 3, sim.count + ' vehicles, arrived ' + sim.done);
// the two carriageways of a highway end at two junctions, and count as one place
{ const g = (x, y) => ({x, y, gate: true}), n = (x, y) => ({x, y, gate: false}), r = (a, b, N) => ({a, b, name: 'A1', cls: 'motorway', lanes: [2, 0], kmh: 100, level: 0, pts: [N[a], N[b]].map(q => [q.x, q.y])}), N = [g(-500, 0), n(0, 0), g(500, 0), g(500, 25), n(0, 25), g(-500, 25)];
  const P = T.edgesOf({nodes: N, roads: [r(0, 1, N), r(1, 2, N), r(3, 4, N), r(4, 5, N)]}); ok('two carriageways are one place', P.length === 2 && P.every(e => e.comes && e.goes && e.nodes.length === 2 && !e.out[1]), P.map(e => e.nodes.join('+')).join(' ')); }
