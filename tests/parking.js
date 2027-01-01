// Car parks: drawn ones with a type and a number of places, and the ones an import finds.  usage: node tests/parking.js data/london.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, l = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2])));
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), base = new T.Network(l, null), sq = (x, y, r) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
const lot = (more, pts = sq(40, 30, 40)) => ({name: 'P', kind: 'parking', use: 'general', places: 40, out: 1, in: 1, pts, ...more}), S = (areas, more) => ({time: 'midday', volume: 1, accidents: 'off', areas, ...more});
const typical = (a, more) => new T.Demand(base, 5, S([a], more)).typical(a);
ok('twice the places, twice the traffic', Math.abs(typical(lot({places: 80}))[0] / typical(lot())[0] - 2) < .01);
for (const use in T.LOTS) { const a = lot({use, places: 200}), c = T.countArea(base, S([a]), a); ok(`${use}: trips are for ${T.LOTS[use].why}`, c.why[T.LOTS[use].why] > 0, `${c.in.toFixed(0)} in, ${c.out.toFixed(0)} out an hour`); const v = typical(a, {day: T.DAYS.weekday, from: 8}); ok(`${use} on a whole day`, v.every(x => x >= 0 && isFinite(x)) && v[0] + v[1] > 0); }
// The traffic that has nothing to do with a car park stays the same. Trips of the car park come on top.
{ const list = A => { const D = new T.Demand(base, 5, S(A)), o = []; for (let i = 0; i < 4000; i++) { const t = D.one(); o.push(t && t.dest + t.why + (t.entry || t.street)); } return o.join(); }; ok('all other trips stay the same', list([]) === list([lot({places: 500})])); }
// Runs the traffic for some minutes. Counts overlaps, and whether there are ever more cars than places.
function run(areas, minutes, more) {
  const net = new T.Network(l, null), s = new T.Sim(net, new T.Demand(base, 5, S(areas, more))), o = {s, over: 0, bad: 0, nan: 0, most: 0}; if (l.big) s.prefill(20);
  for (let i = 0; i < minutes * 600; i++) {
    s.step(); for (const L of s.lots.values()) { if (L.taken > L.places || L.taken < 0) o.bad++; o.most = Math.max(o.most, L.taken); }
    if (i % 50 === 0) for (const k of net.links) for (const q of k.lanes) q.cars.forEach((c, j) => { if (!isFinite(c.pos)) o.nan++; if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05) o.over++; });
  }
  return o;
}
const state = o => [...o.s.lots.values()].map(L => `${L.taken} of ${L.places}, ${L.full} found it full`).join('; '), A = lot({use: 'shop', places: 30, in: 10, out: 0}), B = lot({places: 200, in: 0, out: 0, name: 'Q'}, sq(-120, -60, 30)), key = a => T.lotKey(a);
{ const o = run([A], 14), L = o.s.lot(key(A)); ok('a full car park takes no more', L.taken === 30 && L.full > 0 && !o.bad, state(o)); ok('no overlaps', !o.over && !o.nan, `${o.over} overlaps, ${o.nan} nan`); }
{ const o = run([A, B], 15), q = o.s.lot(key(B)); ok('drivers go on to the next one', q.taken > Math.round(200 * .7) && !o.bad, state(o)); ok('no overlaps', !o.over && !o.nan); }
{ const o = run([lot({places: 5, in: 0, out: 10})], 20), L = [...o.s.lots.values()][0]; ok('an empty one lets nobody out', L.taken === 0 && !o.bad, state(o)); }
{ const o = run([A], 3), s = o.s, a = {...A, name: 'Other', in: 1}, was = s.lot(key(A)).taken; s.demand.settings.areas = [a]; ok('it keeps its cars when it gets a new name', s.lot(key(a)).taken === was); s.demand.settings.areas = []; for (let i = 0; i < 600; i++) s.step(); s.lot(''); ok('it can be deleted with cars on the way', s.lots.size === 0); }
// The importer: a small town with one street and car parks next to things.
const ll = (x, y) => `lon="${(20 + x / 68500).toFixed(7)}" lat="${(52 - y / 110574).toFixed(7)}"`; let id = 0; const nodes = [], ways = [], tag = t => Object.entries(t).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('');
const way = (pts, t, shut) => { const r = pts.map(p => { nodes.push(`<node id="${++id}" ${ll(...p)}/>`); return id; }); if (shut) r.push(r[0]); ways.push(`<way id="${++id}">${r.map(i => `<nd ref="${i}"/>`).join('')}${tag(t)}</way>`); };
const box = (x, y, r, t) => way(sq(x, y, r), t, true), P = t => ({amenity: 'parking', ...t});
way([[-600, 0], [600, 0]], {highway: 'residential', name: 'Long Street'}); way([[0, -600], [0, 600]], {highway: 'tertiary', name: 'High Street'});
box(-300, -300, 90, {amenity: 'hospital', name: 'City'}); box(-300, -260, 20, P({name: 'H', capacity: '120'})); box(300, -300, 30, {shop: 'supermarket', building: 'yes'}); box(300, -230, 25, P({name: 'S'})); box(-300, 300, 20, P({name: 'Station Car Park'})); box(300, 300, 20, P({name: 'Station Road'}));
box(60, 60, 20, P({name: 'T', park_ride: 'train', parking: 'multi-storey', 'building:levels': '5'})); box(-60, 60, 20, P({name: 'Side', parking: 'street_side'})); nodes.push(`<node id="${++id}" ${ll(450, 60)}>${tag({aeroway: 'terminal'})}</node>`); box(450, 110, 25, P({name: 'A'}));
way([[290, -230], [310, -230]], {highway: 'service', service: 'parking_aisle'}); way([[290, 100], [310, 100]], {highway: 'service'});
const [w, n] = [20 - 500 / 68500, 52 + 500 / 110574], m = T.importOsm(`<?xml version="1.0"?><osm version="0.6"><bounds minlon="${w}" minlat="${52 - 500 / 110574}" maxlon="${20 + 500 / 68500}" maxlat="${n}"/>${nodes.join('')}${ways.join('')}</osm>`, {}), by = Object.fromEntries((m.parking || []).map(o => [o.name, o]));
for (const [k, use] of [['H', 'hospital'], ['S', 'shop'], ['Station Car Park', 'rail'], ['Station Road', 'general'], ['T', 'rail'], ['A', 'airport']]) ok(`import: ${k} is ${use}`, by[k]?.use === use, by[k] ? `${by[k].use}, ${by[k].places} places` : 'missing');
ok('import: the number of the map counts', by.H?.places === 120 && !by.H.guess && by.S?.guess); ok('import: places along a street are left out', !by.Side); ok('import: lanes in a car park are not drawn as streets', m.paths.length === 1, m.paths.length);
