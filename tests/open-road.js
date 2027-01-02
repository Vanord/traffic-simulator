// Where no way through a junction crosses another, a queue uses the space on it, and people can take the junction away ("No junction").
// Usage: node tests/open-road.js data/london.json [sim.js to compare with]
require(process.argv[3] ? require('path').resolve(process.argv[3]) : '../sim.js'); require('../import.js'); const T = globalThis.Traffic, ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m);
// From the east comes a wide two-way street, three lanes in and two out. Its three lanes lead on to the west. A one-way street with two lanes joins from the north-west and leads east.
const A = 700, at = (deg, m) => [Math.cos(deg * Math.PI / 180) * A, m * Math.sin(deg * Math.PI / 180) * A];
const file = side => {
  const m = side === 'left' ? 1 : -1, N = [[0, 0], at(17, m), at(197, m), at(245, m)], road = (a, b, lanes, name) => ({a, b, pts: [N[a], N[b]], cls: 'secondary', name, lanes, kmh: 48, level: 0});
  return {format: 1, size: [-800, -800, 800, 800], at: [52, 1], units: 'mph', nodes: N.map((p, i) => ({x: p[0], y: p[1], r: 0, gate: i > 0, signal: false})), roads: [road(0, 1, [2, 3], 'East'), road(0, 2, [3, 0], 'West'), road(3, 0, [2, 0], 'Side')],
    bus_lines: [], side_streets: [], targets: [], buildings: [], zones: [], green: [], water: [], paths: [], places: [], span: 1400, bus_every: 480, drive_side: side, flow: 2600}; };
const straight = {roads: {2: {joins: {0: {0: ['r0>:0'], 1: ['r0>:1']}}}}, nodes: {}}, free = {nodes: {0: {control: 'free'}}, roads: {}};
for (const side of ['left', 'right']) for (const [name, plan] of [['ways that never cross', straight], ['no junction', free]]) {
  const map = file(side), net = new T.Network(map, plan), get = (r, k) => net.nodes[0][k].find(l => l.road.name === r), east = get('East', 'in'), west = get('West', 'out'), from = get('Side', 'in'), to = get('East', 'out');
  if (!net.error) ok(`${side}, ${name}: nobody gives way`, !net.givesWay(east) && !net.givesWay(from));
  const s = new T.Sim(net, new T.Demand(new T.Network(map, null), 2, {time: 'midday', volume: 1, accidents: 'off'})); let stuck = 0, most = 0, bad = 0, waits = 0; const seen = new Set(), stop = [];
  for (let k = 0; k < 9000; k++) {
    if (k > 1200 && k < 6000) west.lanes.forEach((q, i) => { const c = stop[i] || (stop[i] = q.cars.find(c => c.pos > 20 && c.pos < 80)); if (c) c.frozen = s.now + 5; });      // every lane to the west is blocked a little behind the junction
    s.step();
    for (const l of net.links) for (const q of l.lanes) q.cars.forEach((c, j) => { if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05 || !isFinite(c.pos)) bad++; });
    if (k > 4000 && k < 6000) { most = Math.max(most, west.lanes.filter(q => q.cars.some(c => c.turn && c.v < .1)).length); east.lanes.forEach(q => { const c = q.cars[0]; if (c && !c.granted && q.len - c.pos < 3) waits++; }); for (const q of to.lanes) for (const c of q.cars) if (c.prev === from) seen.add(c.id); for (const q of from.lanes) { const c = q.cars[0]; if (c && !c.granted && c.v < .5) stuck++; } }
  }
  ok(`${side}, ${name}: the queue stands on the space, the others drive past`, !net.error && most === 3 && seen.size > 15 && !stuck && !bad, `${most} of 3 lanes use it, first ones wait at the line ${(waits / 10).toFixed(0)} s, ${seen.size} drove past, those waited ${(stuck / 10).toFixed(0)} s, overlaps ${bad}`);
  ok(`${side}, ${name}: it all gets going again`, s.stuck === 0 && west.lanes.every(q => q.cars.every(c => !c.frozen)), `${s.done} arrived`);
}
if (new T.Network(file('left'), null).openLanes) {
  const map = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), base = new T.Network(map, null), why = {}; let can = 0, bad = 0, met = 0, all = 0;
  for (const n of base.nodes) if (!n.gate && !n.widen) {
    const plan = {nodes: {[n.id]: {control: 'free'}}, roads: {}}, e = T.check(map, plan, base); all++; if (e) { const k = e.replace(/from .* to .* any/, 'from A to B any').replace(/^.* would be cut/, 'A street would be cut'); why[k] = (why[k] || 0) + 1; continue; } can++;
    const net = new T.Network(map, plan), m = net.nodes[n.id], P = m.in.flatMap(l => net.paths(l)); for (const t of P) for (const u of P) if (t.a !== u.a && net.clearAfter(t, false, u, false) >= 0) met++;
    if (can > 8) continue; const s = new T.Sim(net, new T.Demand(base, 1, {time: 'midday', volume: 1, accidents: 'off'}));
    for (let k = 0; k < 3000; k++) { s.step(); if (k % 10 === 0) for (const l of net.links) for (const q of l.lanes) q.cars.forEach((c, j) => { if (!isFinite(c.pos) || j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .5) bad++; }); }
  }
  ok('junctions of a real map without the junction', can && !bad && !met, `${can} of ${all} possible, overlaps ${bad}, ways that meet ${met}`); console.log('    the others:', why);
}
