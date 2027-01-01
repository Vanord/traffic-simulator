// Directions that only buses may use. Usage: node tests/bus-only.js data/london.json
require('../sim.js'); require('../import.js');
const T = globalThis.Traffic, map = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), base = new T.Network(map, null), S = {time: 'morning', volume: 1, accidents: 'off'};
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), r = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(11), copy = o => JSON.parse(JSON.stringify(o));
// ---- what the importer makes of the tags ----
// A square of streets, 400 m wide, with one street across it that gets the tags.
{ const N = {a: [-300, 0], b: [-150, 0], c: [150, 0], d: [300, 0], e: [-150, 300], f: [150, 300], g: [-150, -300], h: [150, -300]}, id = k => 1 + Object.keys(N).indexOf(k);
  const file = (tags, flip) => `<osm version="0.6"><bounds minlat="51.4975" minlon="-0.1036" maxlat="51.5025" maxlon="-0.0964"/>${Object.entries(N).map(([k, [x, y]]) => `<node id="${id(k)}" lat="${51.5 + y / 110574}" lon="${-.1 + x / 69300}"/>`).join('')}${
    [['ab', {}], [flip ? 'cb' : 'bc', tags], ['cd', {}], ['eb', {}], ['bg', {}], ['fc', {}], ['ch', {}]].map(([w, t], i) => `<way id="${i + 1}">${[...w].map(k => `<nd ref="${id(k)}"/>`).join('')}${Object.entries({highway: 'secondary', name: w === 'bc' || w === 'cb' ? 'Test' : 'Side', ...t}).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('')}</way>`).join('')}</osm>`;
  // lanes for cars and for buses, [with the line on the map, against it]
  const seen = (tags, flip) => { const m = T.importOsm(file(tags, flip), {}), q = m.roads.find(q => q.name === 'Test'), east = m.nodes[q.b].x > m.nodes[q.a].x !== !!flip, of = f => { const o = [0, 1].map(d => q.lanes[d] && f(!!q.only?.[d]) ? q.lanes[d] : 0); return east ? o : o.reverse(); }; return of(x => !x).join('+') + ' ' + of(x => x).join('+'); };
  for (const [want, tags] of [
    ['1+1 0+0', {}], ['1+0 0+0', {oneway: 'yes'}], ['1+0 0+1', {oneway: 'yes', 'oneway:bus': 'no'}], ['1+0 0+1', {oneway: 'yes', 'oneway:psv': 'no', lanes: 2, 'lanes:backward': 1}], ['2+0 0+1', {oneway: 'yes', 'busway:left': 'opposite_lane', lanes: 3}], ['0+1 1+0', {oneway: '-1', 'oneway:bus': 'no'}],
    ['1+0 0+1', {'access:backward': 'no', 'bus:backward': 'designated'}], ['0+1 1+0', {'motor_vehicle:forward': 'no', 'psv:forward': 'yes'}], ['1+0 0+1', {'vehicle:backward': 'no', bus: 'yes'}], ['1+0 0+0', {'motor_vehicle:backward': 'no'}], ['0+1 0+0', {'vehicle:forward': 'no', 'bicycle:forward': 'yes'}],
    ['1+0 0+1', {'access:backward:conditional': 'no @ (05:00-22:00)', 'bus:backward:conditional': 'designated @ (05:00-22:00)'}], ['1+1 0+0', {'access:backward:conditional': 'no @ (07:00-10:00,16:00-19:00)', 'bus:backward:conditional': 'designated @ (07:00-10:00,16:00-19:00)'}],
    ['1+1 0+0', {'motor_vehicle:backward': 'destination'}], ['2+0 0+2', {'access:backward': 'no', 'bus:backward': 'yes', lanes: 4}], ['1+0 0+0', {oneway: 'yes', busway: 'lane'}], ['1+0 0+0', {oneway: 'yes', 'oneway:bicycle': 'no'}]])
    for (const flip of [false, true]) { const got = seen(tags, flip); ok('import', got === want, `${JSON.stringify(tags)} ${flip ? '(drawn the other way) ' : ''}gives ${got}${got === want ? '' : ', not ' + want}`); }
  const m = T.importOsm(file({oneway: 'yes', 'oneway:bus': 'no'}), {}), w = T.whole(m), q = w.roads.find(q => q.only); ok('joining the pieces of streets keeps it apart', q && q.only.filter(Boolean).length === 1); }
// ---- random directions for buses only, under live traffic ----
const gate = i => map.nodes[map.roads[i].a].gate || map.nodes[map.roads[i].b].gate, plan0 = {nodes: {}, roads: {}};
{ let plan = copy(plan0), edits = 0, bad = 0, nan = 0, wrong = 0, rode = 0, lost = 0; const s = new T.Sim(new T.Network(map, null), new T.Demand(base, 1, S)), t0 = Date.now(), no = {}; base.pairs = base.gatePairs();
  let inside = new Set();                                      // who was in such a direction when it was made one may still leave it
  for (let i = 0; Date.now() - t0 < 25000 && i < 24000; i++) {
    s.step(); if (i % 10 === 0) for (const l of s.net.links) for (const k of l.lanes) k.cars.forEach((c, q) => { if (!isFinite(c.pos)) nan++; if (q && k.cars[q - 1].pos - k.cars[q - 1].length < c.pos - .05) bad++; if (l.only) { if (T.isBus(c.type)) rode++; else if (!inside.has(c)) wrong++; } });
    if (i % 200 !== 199) continue;
    const p = copy(plan), k = Math.floor(r() * map.roads.length); if (gate(k)) continue;
    if (r() < .2) delete p.roads[k]; else if (r() < .1) { const n = map.roads[k].a; p.nodes[n] = {control: 'ring', ring: {r: 16, lanes: 1}}; } else { const o = [r() < .5, r() < .5]; p.roads[k] = {...p.roads[k], only: o, ...(r() < .3 && map.roads[k].lanes.every(Boolean) ? {lanes: map.roads[k].lanes.map(n => n + 1)} : {})}; }
    const why = T.check(map, p, base); if (why) { no[why.slice(0, 30)] = (no[why.slice(0, 30)] || 0) + 1; continue; }
    plan = p; s.adopt(new T.Network(map, plan)); edits++; lost += s.net.buses.length < base.buses.length ? 1 : 0; for (const l of s.net.links) if (l.only) for (const q of l.lanes) for (const c of q.cars) inside.add(c);
  }
  const on = s.net.links.filter(l => l.only).length; console.log({edits, refused: no, directions: on, cars: s.count, done: s.done, stuck: s.stuck});
  ok('nobody but buses goes in', !wrong && on > 0, wrong); ok('buses do', rode > 0, rode); ok('no overlaps', !bad, bad); ok('all positions are numbers', !nan); ok('every bus line still runs', !lost); }
// ---- a street that is for buses only both ways: cars that live there stop round the corner ----
{ const k = map.roads.findIndex((q, i) => q.lanes.every(Boolean) && !gate(i) && !T.check(map, {nodes: {}, roads: {[i]: {only: [true, true]}}}, base) && T.lengths(q.pts).pop() > 40), net = new T.Network(map, {nodes: {}, roads: {[k]: {only: [true, true]}}});
  if (k < 0) console.log('no street to try this on'); else { const A = net.ends('r' + k), B = net.ends('r' + k, true); ok('closed to cars, open to buses', A.length && A.every(l => l.road.id !== k) && B.every(l => l.road.id === k)); const way = net.route('r' + k, 0), from = net.links.filter(l => net.nodes[l.from].gate && !l.only); ok('and cars find a way there', from.some(l => net.bestLane(way, l) >= 0)); } }
// ---- it follows a cut street and a fresh copy of the map ----
{ const k = map.roads.findIndex((q, i) => q.lanes.every(Boolean) && !gate(i) && T.lengths(q.pts).pop() > 90 && !T.check(map, {nodes: {}, roads: {[i]: {only: [false, true]}}}, base)), q = map.roads[k], m = T.sample(q.pts, T.lengths(q.pts), T.lengths(q.pts).pop() / 2), p = {nodes: {}, roads: {[k]: {only: [false, true]}}}, cut = {...p, built: [{id: 1, type: 'split', pts: [m]}]};
  const at = T.extend(map, cut), two = T.reseat(map, at, cut); ok('both parts of a split street keep it', at.roads.length === map.roads.length + 1 && two.roads[k].only[1] && two.roads[map.roads.length].only[1], JSON.stringify(two.roads));
  const turned = {...map, roads: map.roads.map((q, i) => i === k ? {...q, a: q.b, b: q.a, pts: q.pts.slice().reverse(), lanes: q.lanes.slice().reverse()} : q)}, c = T.carryPlan(map, turned, p).plan; ok('it turns round with its street', c.roads[k]?.only[0] && !c.roads[k].only[1], JSON.stringify(c.roads)); }
// ---- maps without such directions: same traffic as ever ----
{ const a = T.measure(map, null, 2, S, 3), flat = {...map, roads: map.roads.map(q => ({...q, only: [false, false]}))}, b = T.measure(flat, null, 2, S, 3); ok('an empty setting changes nothing', a.lost === b.lost && a.done === b.done, a.lost.toFixed(2)); }
