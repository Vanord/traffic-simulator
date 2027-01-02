// Where a street gets more lanes, nobody waits for a vehicle whose way only passes theirs. Usage: node tests/widening.js [sim.js to compare with]
require(process.argv[2] ? require('path').resolve(process.argv[2]) : '../sim.js'); const T = globalThis.Traffic, ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m);
// A street from west to east with one lane each way, and from its middle on three lanes to the east and one back. Places are in metres.
const X = [-700, 0, 700], road = (a, b, lanes) => ({a, b, pts: [[X[a], 0], [X[b], 0]], cls: 'secondary', name: 'Street ' + a, lanes, kmh: 48, level: 0});
const file = () => ({format: 1, size: [-700, -100, 700, 100], at: [52, 1], units: 'mph', nodes: X.map(x => ({x, y: 0, r: 0, gate: x !== 0, signal: false})), roads: [road(0, 1, [1, 1]), road(1, 2, [3, 1])], bus_lines: [], side_streets: [], targets: [], buildings: [], zones: [], green: [], water: [], paths: [], places: [], span: 1400, bus_every: 480});
for (const side of ['left', 'right']) {
  const map = file(); map.drive_side = side; map.flow = 1500;
  const build = () => { const net = new T.Network(map, null), wide = net.links.find(l => l.n === 3), into = net.nodes[wide.from].in; return {net, wide, on: into.find(l => l.road !== wide.road), back: into.find(l => l.road === wide.road)}; };
  { const {net, on, back} = build(), P = l => net.paths(l);
  
  ok(`${side}: long vehicles pass each other at the joint`, P(on).length === 3 && P(back).length === 1 && P(on).every(t => net.clearAfter(t, true, P(back)[0], true) < 0 && net.clearAfter(P(back)[0], true, t, true) < 0)); }
  for (const shut of [0, 1, 2]) {                                // the last vehicle of a queue stands just behind the joint, with its rear still on the way into its lane
    const {net, wide, on, back} = build(), full = (i, k) => { wide.lanes[i].used += k * 1000; };      // drivers choose the lane with the most room, so this says which ones are full
    for (const i of [0, 1, 2]) if (i !== shut) full(i, 1);
    const s = new T.Sim(net, new T.Demand(net, 3, {time: 'midday', volume: 1, accidents: 'off'})); let held = 0, bad = 0, stop = null; const past = new Set(), seen = new Set();
    for (let k = 0; k < 9000; k++) {
      if (k > 1500 && !stop && (stop = wide.lanes[shut].cars.find((c, j, q) => c.turn && c.pos > c.length - 1 && j === q.length - 1 && !on.lanes[0].cars[0]?.granted) || null)) for (const i of [0, 1, 2]) full(i, i === shut ? 1 : -1);
      if (stop) stop.frozen = s.now + 5;
      s.step(); if (!stop) continue;
      wide.lanes.forEach((q, i) => q.cars.forEach((c, j) => { if (i !== shut && c.pos > 30) past.add(c); if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05) bad++; }));
      const c = back.lanes[0].cars[0]; for (const o of back.lanes[0].cars) seen.add(o); if (c && !c.granted && c.v < .5 && back.lanes[0].len - c.pos < 4) held++;
    }
    ok(`${side}: lane ${shut} is blocked, the others and the other direction go on`, stop && seen.size > 30 && past.size > 30 && !held && !bad, `${past.size} went past, ${seen.size} came the other way and waited ${(held / 10).toFixed(0)} s, overlaps ${bad}`);
  }
}
