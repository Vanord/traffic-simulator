// Nobody waits in front of a roundabout while the few vehicles on it are in nobody's way. Usage: node tests/enter.js data/london.json [sim.js to compare with]
require(process.argv[3] ? require('path').resolve(process.argv[3]) : '../sim.js'); const T = globalThis.Traffic, map = JSON.parse(require('fs').readFileSync(process.argv[2])), base = new T.Network(map, null), ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m);
const arms = map.nodes.map((n, i) => map.roads.filter(r => r.a === i || r.b === i).length); let rings = 0, idle = 0, came = 0, overlaps = 0, nan = 0, locks = 0;
for (let n = 0; n < map.nodes.length && rings < 14; n++) {
  if (map.nodes[n].gate || arms[n] < 3) continue;
  const p = [16, 12, 22].map(r => ({nodes: {[n]: {control: 'ring', ring: {r, lanes: n % 3 ? 1 : 2}}}, roads: {}})).find(q => !T.check(map, q, base)); if (!p) continue; rings++;
  const net = new T.Network(map, p), s = new T.Sim(net, new T.Demand(base, 3, {time: 'morning', volume: 1, accidents: 'off'})), R = net.rings[n].links, seen = new Set(); let before = '', still = 0;
  for (let k = 0; k < 9000; k++) {
    s.step(); const on = R.flatMap(o => o.lanes.flatMap(q => q.cars)); for (const c of on) seen.add(c.id);
    for (const o of R) for (const q of o.lanes) q.cars.forEach((c, i) => { if (Number.isNaN(c.pos)) nan++; if (i && q.cars[i - 1].pos - q.cars[i - 1].length < c.pos - .05) overlaps++; });
    if (k % 50 === 0) { const now = on.map(c => c.id + ':' + c.pos.toFixed(0)).join(); still = now && now === before ? still + 1 : 0; before = now; if (still === 18) locks++; }
    if (!on.length || on.length > 2) continue;
    for (const o of R) {                                         // free: nobody crosses this entry, comes up to it, or stands in the streets that lead away
      const round = o.lanes.some(q => q.cars.some(c => c.next?.road.ring !== undefined && q.len - c.pos < 25)), on = o.out.find(b => b.road.ring !== undefined);
      if (round || s.reserved[o.to].length || on.lanes.some(q => q.cars.some(c => c.v < 2))) continue;
      for (const l of net.nodes[o.to].in) if (l.road.ring === undefined) for (const q of l.lanes) { const c = q.cars[0], out = c && !c.granted && c.v < .5 && q.len - c.pos < 2 && s._exit(c, on); if (out && out.lanes.every(q => q.cars.every(v => v.v > 2))) idle++; }
    }
  }
  came += seen.size;
}
ok('drivers enter when nobody is in their way', came > 500 && idle / 10 < came / 25, `${rings} roundabouts, ${came} vehicles, waited ${(idle / 10).toFixed(0)} s for nobody`);
ok('no roundabout stands still', !locks, locks); ok('no overlaps', !overlaps && !nan, `${overlaps}, nan ${nan}`);
