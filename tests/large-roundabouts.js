// Large roundabouts over a motorway, and roundabouts with more than two lanes inside or with one more on a part.
// Usage: node tests/large-roundabouts.js data/london.json [map.osm]
require('../sim.js'); require('../import.js');
const T = globalThis.Traffic, fs = require('fs'), ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), copy = o => JSON.parse(JSON.stringify(o));
// A roundabout 240 m wide with four pairs of slip roads, as an .osm file. One half has three lanes, the other two. side: where people drive. tag: does the map say that it is a roundabout?
const file = (side, tag) => {
  const N = [], W = [], dir = side === 'left' ? 1 : -1, node = (x, y) => { N.push([x, y]); return N.length; }, on = a => node(120 * Math.cos(a * dir), 120 * Math.sin(a * dir)), ring = [];
  for (let k = 0; k < 24; k++) ring.push(on(k * Math.PI / 12));
  for (let k = 0; k < 24; k++) W.push([[ring[k], ring[(k + 1) % 24]], {highway: 'trunk', lanes: k < 12 ? '3' : '2', oneway: 'yes', name: 'Big Island', maxspeed: '64', ...(tag ? {junction: 'roundabout'} : {})}]);
  for (let k = 0; k < 4; k++) {                                // out at 3, 9, 15, 21 and in at 5, 11, 17, 23
    const far = (i, r, t) => node(r * Math.cos((i + t) * Math.PI / 12 * dir), r * Math.sin((i + t) * Math.PI / 12 * dir)), out = 6 * k + 3, into = 6 * k + 5;
    W.push([[ring[out], far(out, 200, .5), far(out, 800, .6)], {highway: 'trunk_link', lanes: '1', oneway: 'yes', name: 'Out ' + k}]); W.push([[far(into, 800, -.6), far(into, 200, -.5), ring[into]], {highway: 'trunk_link', lanes: '2', oneway: 'yes', name: 'In ' + k}]);
  }
  W.push([[node(-900, 40), node(900, 40)], {highway: 'motorway', lanes: '3', oneway: 'yes', layer: '-1'}]);
  return `<osm version="0.6"><bounds minlat="51.995" minlon="0.992" maxlat="52.005" maxlon="1.008"/>${N.map((p, i) => `<node id="${i + 1}" lat="${52 - p[1] / 110574}" lon="${1 + p[0] / (111320 * Math.cos(52 * Math.PI / 180))}"/>`).join('')}${W.map(([w, t], i) => `<way id="${i + 1}">${w.map(k => `<nd ref="${k}"/>`).join('')}${Object.entries(t).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('')}</way>`).join('')}</osm>`; };
const loops = n => Object.values(n.rings).filter(g => g.loop), into = n => n.links.filter(l => n.entersRing(l) && n.nodes[l.to].onLoop !== undefined);
const turbo = n => ({nodes: {}, roads: Object.fromEntries(into(n).filter(l => l.n > 1).map(l => [l.road.id, {exits: {[l.dir]: n.shareExits(l)}}]))});
// Runs traffic and counts overlaps, positions that are no number, wrong exits and the longest time in which nothing moved on the roundabouts.
function run(map, plan, steps, vol = 1, G = loops) {
  const base = new T.Network(map, null), s = new T.Sim(new T.Network(map, plan), new T.Demand(base, 3, {time: 'morning', volume: vol, accidents: 'off'})), o = {bad: 0, nan: 0, wrong: 0, right: 0, still: 0, used: new Set()}, seen = new Map(); let prev = '', run = 0;
  for (let k = 0; k < steps; k++) {
    s.step(); const sig = [];
    for (const g of G(s.net)) for (const l of g.links) l.lanes.forEach((q, i) => { for (const c of q.cars) { o.used.add(i); sig.push(c.id + ':' + c.pos.toFixed(0)); if (!seen.has(c) && c.prev && c.prev.road.ring === undefined) seen.set(c, !c.line && c.prev.goes?.[c.prevLane]); } });
    for (const [c, g] of seen) if (c.link && c.link.road.ring === undefined) { if (g) g.includes(c.link) ? o.right++ : o.wrong++; seen.delete(c); }
    if (k % 50) continue; const j = sig.join(); run = j && j === prev ? run + 5 : 0; prev = j; o.still = Math.max(o.still, run);
    for (const l of s.net.links) for (const q of l.lanes) q.cars.forEach((c, i) => { if (!Number.isFinite(c.pos)) o.nan++; if (i && q.cars[i - 1].pos - q.cars[i - 1].length < c.pos - .05) o.bad++; });
  }
  return {...o, used: o.used.size, done: s.done, made: s.made, text: `done ${s.done} of ${s.made}, lost per trip ${(s.lost / s.made).toFixed(0)} s, overlaps ${o.bad}, nan ${o.nan}, right exit ${o.right}, wrong ${o.wrong}`}; }
const fine = o => !o.bad && !o.nan && !o.wrong && o.still < 90;
for (const side of ['left', 'right']) {
  const map = T.whole(T.importOsm(file(side, true), {side})), net = new T.Network(map, null), g = loops(net)[0]; map.flow = 1800;
  ok(side + ': the map has one large roundabout', loops(net).length === 1); if (!g) continue;
  ok('it keeps its lanes on each part', new Set(g.roads.map(r => r.lanes[0] + r.lanes[1])).size === 2); ok('four streets lead in, each to four exits', into(net).length === 4 && into(net).every(l => net.exitsFrom(l).length === 4)); ok('everybody finds a way', !T.check(map, null, net));
  const plain = T.whole(T.importOsm(file(side, false), {side})), n2 = new T.Network(plain, null), i = plain.roads.findIndex(r => r.name === 'Big Island'), L = n2.circleOf(i); ok('without the tag it is a circle of streets', !loops(n2).length && !!L);
  ok('no circle starts at a street outside', !n2.circleOf(plain.roads.findIndex(r => r.name === 'In 0')));
  if (L) { const p = {nodes: {}, roads: Object.fromEntries(L.map(j => [j, {round: true}]))}; ok('a plan makes it a roundabout', loops(new T.Network(plain, p)).length === 1); const c = T.carryPlan(plain, copy(plain), p); ok('that moves to a fresh map', loops(new T.Network(plain, c.plan)).length === 1); }
  ok('a plan makes it ordinary streets', !loops(new T.Network(map, {nodes: {}, roads: Object.fromEntries(g.roads.map(r => [r.id, {round: false}]))})).length);
  ok('closing a part ends it', !loops(new T.Network(map, {nodes: {}, roads: {[g.roads[0].id]: {lanes: [0, 0]}}})).length);
  const t = turbo(net), why = T.check(map, t, net); ok('exits for each lane fit', !why, why || '');
  const c = T.carryPlan(map, copy(map), t); ok('they move to a fresh map', JSON.stringify(c.plan.roads) === JSON.stringify(t.roads));
  const a = run(map, null, 9000), b = run(map, t, 9000); ok('traffic with free lanes', fine(a), a.text); ok('traffic with exits for each lane', fine(b) && b.right > 50, b.text); ok('every lane is used', b.used === 3);
  // cutting the streets outside keeps the exits, and a bypass takes traffic off the roundabout
  { const In = map.roads.find(r => r.name === 'In 3'), Out = map.roads.find(r => r.name === 'Out 0'), P = r => r.pts, at = (r, m) => T.sample(P(r), T.lengths(P(r)), m), A = at(In, T.lengths(P(In)).pop() - 60), Z = at(Out, 60), M = [(A[0] + Z[0]) / 2, (A[1] + Z[1]) / 2], built = [{id: 1, type: 'one', cls: 'trunk', kmh: 64, level: 0, pts: [A, M, Z].map(p => p.map(v => Math.round(v * 10) / 10))}];
    const lv = T.extend(map, {built}), p = T.reseat(map, lv, {...t, built}), N = new T.Network(lv, p); ok('exits stay when a bypass cuts the streets outside', !lv.wrong && !T.check(lv, p, net) && into(N).filter(l => l.goes).length === 4 && into(N).every(l => l.goes.flat().length >= 4), lv.wrong || T.check(lv, p, net) || '');
    const q = run(map, p, 9000); ok('traffic with a bypass', fine(q) && q.right < b.right, q.text); }
  // a drawn road cuts a stretch in two
  const R = g.roads.find(r => T.lengths(r.pts).pop() > 50), m = T.sample(R.pts, T.lengths(R.pts), T.lengths(R.pts).pop() / 2), q = {nodes: {}, roads: {}, built: [{id: 1, type: 'split', pts: [m]}]}; ok('a street that is split stays a part of it', loops(new T.Network(T.extend(map, q), q)).length === 1);
}
// more lanes on the roundabouts that people make
{
  const f = process.argv[2] || 'data/london.json', map = T.whole(JSON.parse(fs.readFileSync(f))), base = new T.Network(map, null), t0 = Date.now(), refused = {}; let made = 0, bad = 0, used = 0, extra = 0;
  for (let n = 0; n < map.nodes.length && Date.now() - t0 < 25000; n++) {
    const arms = map.roads.map((r, i) => i).filter(i => map.roads[i].a === n || map.roads[i].b === n); if (map.nodes[n].gate || arms.length < 3) continue;
    const lanes = made % 3 === 2 ? 2 : 3 + made % 2, more = made % 3 ? {[arms[made % arms.length]]: 1} : undefined; let p = null;
    for (const r of [22, 30, 40]) { const q = {nodes: {[n]: {control: 'ring', ring: {r, lanes, more}}}, roads: {}}, why = T.check(map, q, base); if (!why) { p = q; break; } refused[why] = (refused[why] || 0) + 1; }
    if (!p) continue; made++; if (more) extra++; const N = new T.Network(map, p), e = N.entries(N.nodes[n]).filter(l => l.n > 1); if (made % 2) for (const l of e) p.roads[l.road.id] = {exits: {[l.dir]: N.shareExits(l)}};
    if (T.check(map, p, base)) { bad++; console.log('exits do not fit at', n, T.check(map, p, base)); continue; }
    const o = run(map, p, 3000, 1.3, x => [x.rings[n]]); if (!fine(o)) { bad++; console.log('junction', n, JSON.stringify(p), o.text, 'still', o.still); } used = Math.max(used, o.used);
  }
  ok(f + ': roundabouts with up to four lanes', made && !bad, `${made} made, ${extra} with one more lane on a part, ${used} lanes used at most, refused ${JSON.stringify(refused)}`);
  const small = (n, lanes) => new T.Network(map, {nodes: {[n]: {control: 'ring', ring: {r: 12, lanes}}}, roads: {}}).error || '', n = map.nodes.findIndex((q, i) => !q.gate && map.roads.filter(r => r.a === i || r.b === i).length > 2 && !small(i, 2));
  ok('a small one has no room for four lanes', /many lanes/.test(small(n, 4)), small(n, 4));
}
if (process.argv[3]) { const map = T.whole(T.importOsm(fs.readFileSync(process.argv[3], 'utf8'))), net = new T.Network(map, null); map.flow = 2500; console.log(process.argv[3], loops(net).map(g => `${Math.round(g.r * 2)} m, ${g.roads.length} parts, ${into(net).length} ways in`).join('; ')); const o = run(map, turbo(net), 6000); ok('traffic there', fine(o), o.text); }
