// Who goes first at a crossroads without signs or lights: the law of each country, and that nobody gets stuck. Usage: node tests/first.js data/london.json data/paris.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), fs = require('fs');
// 1. the rule by place: [name, latitude, longitude, side, who, a street that ends waits]
for (const [name, lat, lon, side, who, end] of [['Paris', 48.86, 2.35, 'right', 'right'], ['Warsaw', 52.23, 21.01, 'right', 'right'], ['Leeds', 53.8, -1.55, 'left', 'none'], ['Belfast', 54.6, -5.93, 'left', 'none'], ['Dublin', 53.35, -6.26, 'left', 'right', true], ['Chicago', 41.88, -87.63, 'right', 'first'], ['Toronto', 43.65, -79.38, 'right', 'first'],
  ['Vancouver', 49.28, -123.12, 'right', 'first'], ['Mexico City', 19.43, -99.13, 'right', 'right'], ['Sydney', -33.87, 151.21, 'left', 'right', true], ['Auckland', -36.85, 174.76, 'left', 'right', true], ['Tokyo', 35.68, 139.76, 'left', 'left'], ['Bangkok', 13.76, 100.5, 'left', 'left'], ['Singapore', 1.3, 103.85, 'left', 'right'],
  ['Delhi', 28.61, 77.21, 'left', 'right'], ['Mumbai', 19.08, 72.88, 'left', 'right'], ['Kolkata', 22.57, 88.36, 'left', 'right'], ['Lahore', 31.55, 74.34, 'left', 'left'], ['Colombo', 6.93, 79.85, 'left', 'left'], ['Valletta', 35.9, 14.51, 'left', 'none']]) {
  const g = T.goesFirst({at: [lat, lon], drive_side: side}); ok(name, g.who === who && g.end === !!end, `${g.who}${g.end ? ', a street that ends waits' : ''}`);
}
// 2. four equal streets, or three: whoever has to let the other go first waits longer
const file = arms => { const P = {m: [0, 0], n: [0, 500], e: [500, 0], s: [0, -500], w: [-500, 0]}, num = k => 'mnesw'.indexOf(k) + 1;
  return `<osm version="0.6"><bounds minlat="51.997" minlon="0.995" maxlat="52.003" maxlon="1.005"/>${['m', ...arms].map(k => `<node id="${num(k)}" lat="${52 + P[k][1] / 110574}" lon="${1 + P[k][0] / (111320 * Math.cos(52 * Math.PI / 180))}"/>`).join('')}${[...arms].map((k, i) => `<way id="${i + 1}"><nd ref="${num(k)}"/><nd ref="1"/><tag k="highway" v="residential"/><tag k="name" v="Street ${k}"/></way>`).join('')}</osm>`; };
const from = {n: [0, 1], e: [-1, 0], s: [0, -1], w: [1, 0]};      // which way one drives who comes from there, y down
const net = (arms, at, side, units) => { const map = T.whole(T.importOsm(file(arms))); Object.assign(map, {at, drive_side: side, units, flow: 300}); const N = new T.Network(map, null), n = N.nodes.find(n => n.in.length === arms.length); return {map, N, l: k => n.in.find(l => Math.abs(l.end[0] - from[k][0]) + Math.abs(l.end[1] - from[k][1]) < .2)}; };
for (const [name, at, side, units, right, left] of [['France', [48.86, 2.35], 'right', 'kmh', true, false], ['Japan', [35.68, 139.76], 'left', 'kmh', false, true], ['Australia', [-33.87, 151.21], 'left', 'kmh', true, false], ['United Kingdom', [53.8, -1.55], 'left', 'mph', undefined, undefined]]) {
  const {N, l} = net('nesw', at, side, units); ok(`${name}: from the south, lets the east and the west go first`, N.lets(l('s'), l('e')) === right && N.lets(l('s'), l('w')) === left && N.lets(l('s'), l('n')) === undefined, `${N.lets(l('s'), l('e'))} ${N.lets(l('s'), l('w'))}`);
}
{ const at = [-33.87, 151.21], {N, l} = net('esw', at, 'left', 'kmh'), F = net('esw', [48.86, 2.35], 'right', 'kmh'); ok('a street that ends waits for both sides in Australia, not in France', N.lets(l('s'), l('w')) === true && N.lets(l('s'), l('e')) === true && N.lets(l('w'), l('s')) === false && F.N.lets(F.l('s'), F.l('w')) === false); }
// 3. put one vehicle on each of two streets at the same distance, and see who drives first
for (const [name, at, side, first] of [['France', [48.86, 2.35], 'right', 'e'], ['Japan', [35.68, 139.76], 'left', 's'], ['Chicago', [41.88, -87.63], 'right', 'e']]) {
  const {N, l} = net('nesw', at, side, name === 'Chicago' ? 'mph' : 'kmh'); let e = 0, w = 0;
  // two vehicles are put at the same distance from the junction, one from the south and one from the east, with nobody else around: who may cross first, where their ways meet?
  for (let seed = 1; seed < 40 && e + w < 40; seed++) {
    const s = new T.Sim(N, new T.Demand(N, seed, {time: 'midday', volume: 1, accidents: 'off'})), lead = k => { const c = l(k).lanes[0].cars[0]; return c && c.pos > 5 && !c.granted && c.next ? c : null; }; let pair = null;
    for (let i = 0; i < 36000 && e + w < 40; i++) {
      s.step(); if (pair) { const [a, b] = pair.map(c => !!c.granted); if (a || b) { if (a !== b) b ? e++ : w++; pair = null; } continue; }
      const a = lead('s'), b = lead('e'); if (!a || !b || l('n').lanes[0].cars.length || l('w').lanes[0].cars.length || s.reserved[l('s').to].length) continue;
      const t = N.turn(l('s'), 0, a.next, 0), u = N.turn(l('e'), 0, b.next, 0); if (N.clearAfter(t, false, u, false) < 0 || N.clearAfter(u, false, t, false) < 0) continue;
      for (const c of [a, b]) { c.pos = c.link.lanes[0].len - 60; c.v = 10; c.wait = 0; } pair = [a, b];
    }
  }
  ok(`${name}: at the same time from the south and the east`, e + w > 10 && (first === 'e' ? e > w * 2 : w > e * 2), `east first ${e}, south first ${w}`);
}
// 4. heavy traffic on a real map without any lights: nobody stays stuck, whatever the law
for (const f of process.argv.slice(2)) for (const who of ['own', 'right', 'left', 'none', 'first']) {
  const map = T.whole(JSON.parse(fs.readFileSync(f))), p = {nodes: {}, roads: {}}, base = new T.Network(map, null); map.nodes.forEach((n, i) => { if (n.signal) p.nodes[i] = {control: 'priority'}; });
  const N = new T.Network(map, p); if (who !== 'own') { N.first = who; N.endYields = false; } const s = new T.Sim(N, new T.Demand(base, 1, {time: 'midday', volume: 1, accidents: 'off'})); let bad = 0;
  for (let i = 0; i < 18000; i++) { s.step(); if (i % 20 === 0) for (const l of N.links) for (const k of l.lanes) for (let q = 1; q < k.cars.length; q++) if (!isFinite(k.cars[q].pos) || k.cars[q - 1].pos - k.cars[q - 1].length < k.cars[q].pos - .05) bad++; }
  ok(`${f} ${who === 'own' ? N.first + ' (its own law)' : who}`, !bad && s.stuck < s.made * .1, `lost per trip ${(s.lost / s.made).toFixed(0)} s, stuck ${s.stuck}, arrived ${s.done} of ${s.made}, overlaps ${bad}`);
}
