// Which roads an import keeps. Makes a small town as a map file: big roads every 1 km, main and local streets between them.
// node tests/detail.js
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic;
const AT = [52.2, 21], KX = 111320 * Math.cos(AT[0] * Math.PI / 180), KY = 110574, N = 20, STEP = 250, OFF = 60;      // OFF: no junction exactly on a border
const bad = []; const ok = (what, v) => { console.log(v ? 'ok  ' : 'FAIL', what); if (!v) bad.push(what); };
// The class of street number i: a primary road every 1 km, and secondary, tertiary and residential streets in turn.
const cls = i => i % 4 === 0 ? 'primary' : i % 4 === 2 ? 'secondary' : i % 8 === 1 ? 'tertiary' : 'residential';
// A map file of a square around [x, y] in metres, with streets of the kinds in `kinds`. Streets that cross the border are whole, as on the real servers.
function file(x, y, size, kinds) {
  const ll = (a, b) => [(AT[1] + a / KX).toFixed(7), (AT[0] - b / KY).toFixed(7)], h = size / 2, [w, n] = ll(x - h, y - h), [e, s] = ll(x + h, y + h), nodes = new Map(), ways = [];
  const way = (id, c, pts) => { if (!kinds.includes(c) || !pts.some(([i, j]) => Math.abs(i * STEP + OFF - x) < h && Math.abs(j * STEP + OFF - y) < h)) return; for (const [i, j] of pts) nodes.set(`${(i + 50) * 1000 + j + 50}`, ll(i * STEP + OFF, j * STEP + OFF)); ways.push(`<way id="${id}">${pts.map(([i, j]) => `<nd ref="${(i + 50) * 1000 + j + 50}"/>`).join('')}<tag k="highway" v="${c}"/></way>`); };
  for (let i = -N; i <= N; i++) for (let j = -N; j < N; j += 2) { way(1000 * (i + 50) + j + 50, cls(i + 40), [[i, j], [i, j + 1], [i, j + 2]]); way(200000 + 1000 * (i + 50) + j + 50, cls(i + 40), [[j, i], [j + 1, i], [j + 2, i]]); }
  return `<?xml version="1.0"?><osm version="0.6"><bounds minlon="${w}" minlat="${s}" maxlon="${e}" maxlat="${n}"/>${[...nodes].map(([id, p]) => `<node id="${id}" lon="${p[0]}" lat="${p[1]}"/>`).join('')}${ways.join('')}</osm>`;
}
const kinds = d => T.DRIVE.slice(0, T.DETAIL[d].keep), seen = l => [...new Set(l.roads.map(r => r.cls))], count = (l, x0, x1, c) => l.roads.filter(r => r.cls === c && r.pts.every(p => p[0] > x0 && p[0] < x1)).length;
const all = file(0, 0, 3000, T.DRIVE);
for (const [d, want] of [['all', 4], ['main', 3], ['large', 2], ['top', 1]]) { const l = T.importOsm(all, {detail: d}); ok(`${d}: ${seen(l).join(', ')}, ${l.roads.length} roads`, seen(l).length === want && l.detail === d && T.detailOf(l) === d); }
ok('a wide map keeps fewer roads', T.detailFor(3000, 'all') === 'all' && T.detailFor(10000, 'all') === 'main' && T.detailFor(20000, 'all') === 'large' && T.detailFor(40000, 'main') === 'top' && T.detailFor(1000, 'top') === 'top');
// A detailed zone with a zone of large roads to the east. The eastern file is tried both with only those roads and with everything.
const at = AT, size = 3000, zones = {at, size, have: [[0, 0], [1, 0]], roads: ['all', 'large']};
for (const [name, east] of [['only large roads in its file', kinds('large')], ['all streets in its file', T.DRIVE]]) {
  const l = T.importOsm([all, file(3000, 0, 3000, east)], {zones}), inner = l.nodes.filter(n => n.gate && n.x > 1400 && n.x < 1600 && Math.abs(n.y) < 1400).length;
  ok(`mixed, ${name}: local streets ${count(l, -1500, 1500, 'residential')} west, ${count(l, 2000, 4500, 'residential')} east; large roads ${count(l, 2000, 4500, 'secondary')} east`, count(l, -1500, 1500, 'residential') > 20 && !count(l, 2000, 4500, 'residential') && count(l, 2000, 4500, 'secondary') > 5);
  ok('no street ends in the middle of the map', inner === 0 && l.nodes.every((n, i) => n.gate || l.roads.filter(r => r.a === i || r.b === i).length > 1));
  ok('zones remember their roads', T.zoneDetails(l).join() === 'all,large');
}
ok('zones from before the choice have all streets', T.zoneDetails(T.importOsm([all, file(3000, 0, 3000, T.DRIVE)], {zones: {at, size, have: zones.have}})).join() === 'all,all');
if (bad.length) process.exitCode = 1;
