// lights with steps of their own, on crossroads, mini roundabouts and roundabouts, changed again and again under live traffic
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, fs = require('fs');
const f = process.argv[2], vol = +process.argv[3] || 1, l = T.whole(JSON.parse(fs.readFileSync(f))), base = new T.Network(l, null); base.pairs = base.gatePairs();
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', what, more), clone = o => JSON.parse(JSON.stringify(o));
const S = {time: 'morning', volume: vol, accidents: 'off'}, at = l.nodes.map((n, i) => l.roads.filter(r => r.a === i || r.b === i).length), spots = at.map((d, i) => d > 2 && !l.nodes[i].gate ? i : -1).filter(i => i >= 0);
let seed = 5; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(r() * a.length)];
let bad = 0, nan = 0, red = 0, no = {}, edits = 0;
// Runs s for some steps. Nobody may set out over the junction while their light is red, and nobody may drive into somebody else.
const run = (s, steps) => { for (let i = 0; i < steps; i++) {
  const had = new Set(); for (const L of s.net.links) if (L.phase >= 0) for (const k of L.lanes) if (k.cars[0]?.granted) had.add(k.cars[0]);
  s.step();
  for (const L of s.net.links) for (const k of L.lanes) {
    const c = k.cars[0]; if (L.phase >= 0 && c?.granted && !had.has(c) && c.link === L && s.net.light(L, c.next) === 0) red++;
    if (i % 20 === 0) for (let q = 0; q < k.cars.length; q++) { if (!isFinite(k.cars[q].pos)) nan++; if (q && k.cars[q - 1].pos - k.cars[q - 1].length < k.cars[q].pos - .05) bad++; }
  }
} };

// 1. every ready-made set of steps, and random ones, on random junctions
let plan = {nodes: {}, roads: {}}; const s = new T.Sim(new T.Network(l, plan), new T.Demand(base, 1, S)), t0 = Date.now();
while (Date.now() - t0 < 20000) {
  const n = pick(spots), p = clone(plan), ring = r() < .4, e = p.nodes[n] = ring ? {control: 'ring', ring: {r: pick([16, 22]), lanes: pick([1, 2])}} : {control: r() < .4 ? 'mini' : 'lights'};
  let net = new T.Network(l, p); if (net.error) { no[net.error.slice(0, 40)] = 1; continue; }
  const ins = net.entries(net.nodes[n]), how = pick(['pairs', 'split', 'turns', 'own']);
  if (how !== 'own') e.stages = net.stepsFor(ring && r() < .5 ? [pick(ins)] : ins, how); else e.stages = [0, 1, 2].map(() => Object.fromEntries(ins.filter(() => r() < .5).map(x => [x.road.id, ring ? 7 : 1 + Math.floor(r() * 7)])));
  const why = T.check(l, p, base); if (why) { no[why.slice(0, 40)] = 1 + (no[why.slice(0, 40)] || 0); continue; }
  plan = p; s.adopt(new T.Network(l, p)); edits++; run(s, 150);
}
say('vehicles keep apart and stop at red', !bad && !nan && !red, `overlaps ${bad} nan ${nan} red ${red} edits ${edits} ${JSON.stringify(no)}`);

// 2. one junction at a time: everybody gets their turn, and nobody gets stuck on a roundabout with lights. (Before a small roundabout on a
// wide avenue people wait long without lights too, so those queues don't count.)
const today = (() => { const q = new T.Sim(new T.Network(l, null), new T.Demand(base, 3, S)); run(q, 9000); return q; })(), late = []; let tried = 0, lost = 0;
for (let k = 0; k < spots.length && Date.now() - t0 < 50000; k += 5) for (const kind of ['lights', 'mini', 'ring']) {
  const n = spots[k], p = {nodes: {[n]: kind === 'ring' ? {control: 'ring', ring: {r: 16, lanes: 1}} : {control: kind}}, roads: {}}; let net = new T.Network(l, p); if (net.error) continue;
  p.nodes[n].stages = net.stepsFor(net.entries(net.nodes[n]), kind === 'ring' ? 'pairs' : 'turns'); if (T.check(l, p, base)) continue;
  const q = new T.Sim(new T.Network(l, p), new T.Demand(base, 3, S)); let worst = 0; for (let i = 0; i < 9; i++) { run(q, 1000); for (const L of q.net.links) if (q.net.nodes[L.to].origin === n && (kind !== 'ring' || L.road.ring !== undefined)) for (const c of L.lanes) if (c.cars[0]) worst = Math.max(worst, q.now - c.cars[0].entered - L.free); }
  tried++; lost += q.lost / q.made; if (worst > 240) late.push(`${kind} ${n}: ${Math.round(worst)} s`);
}
say('nobody waits at the front for more than four minutes', !late.length, `${tried} junctions, lost per trip ${(lost / tried).toFixed(0)}, today ${(today.lost / today.made).toFixed(0)} ${late.join(', ')}`);

// a mini roundabout has lights only when the plan gives it steps
{ const n = spots.find(n => !T.check(l, {nodes: {[n]: {control: 'mini'}}, roads: {}}, base)), lamps = e => new T.Network(l, {nodes: {[n]: {control: 'mini', ...e}}, roads: {}}).nodes[n], N = lamps({}), lit = lamps({stages: base.stepsFor(N.in, 'pairs')});
  say('lights are an option on a mini roundabout', !N.steps.length && lit.steps.length > 1 && lit.in.every(k => k.phase >= 0) && lit.dome > 0); }

// 3. a street drawn through the junction's arm shifts numbers, and the steps have to follow
let kept = 0, all = 0;
for (const n of spots.slice(0, 60)) {
  const arm = l.roads.findIndex(x => (x.a === n || x.b === n) && !l.nodes[x.a].gate && !l.nodes[x.b].gate && T.lengths(x.pts).pop() > 90); if (arm < 0) continue;
  const R = l.roads[arm], m = T.sample(R.pts, T.lengths(R.pts), T.lengths(R.pts).pop() / 2), old = {nodes: {[n]: {control: 'lights'}}, roads: {}}, net = new T.Network(l, old); old.nodes[n].stages = net.stepsFor(net.entries(net.nodes[n]), 'split');
  const cut = [{id: 1, type: 'split', pts: [[m[0], m[1]]]}], fresh = T.extend(l, {built: cut}); if (fresh.wrong) continue;
  const p = {...T.reseat(l, fresh, old), built: cut}, b = new T.Network(l, p).nodes[n], size = L => L.map(x => Object.keys(x).length).join(); all++; if (size(b.steps) === size(old.nodes[n].stages)) kept++;
}
say('steps follow when a street is split', kept === all && all > 0, `${kept} of ${all}`);

// 4. two ways on that bend to the same side have greens of their own, old arrow masks still work, and the lists move to another copy of the map
let apart = 0, pairsOf = 0, masks = 0, carried = 0, linked = 0; const free = new T.Network(l, null);
for (const n of spots) for (const a of free.nodes[n].in) {
  const same = a.ways.filter(b => a.ways.some(o => o !== b && free.heading(a, o) === free.heading(a, b))); if (same.length < 2 || a.road.ring !== undefined) continue;
  const [x, y] = same, rest = free.nodes[n].in.filter(o => o !== a), green = (stages, b) => { const q = new T.Network(l, {nodes: {[n]: {control: 'lights', stages}}, roads: {}}), k = q.links.find(k => k.key === a.key); return k.green.get(q.links.find(o => o.key === b.key)).join(); };
  const other = Object.fromEntries(rest.map(o => [o.road.id, 7])), lists = [{[a.road.id]: [x.road.id]}, {[a.road.id]: [y.road.id], ...other}], bit = free.heading(a, x), old = [{[a.road.id]: bit}, {[a.road.id]: 7 & ~bit, ...other}];
  pairsOf++; if (green(lists, x) === 'true,false' && green(lists, y) === 'false,true') apart++; if (green(old, x) === 'true,false' && green(old, y) === 'true,false') masks++;
  const p = {nodes: {[n]: {control: 'lights', stages: lists}}, roads: {}}; if (JSON.stringify(T.carryPlan(l, clone(l), p).plan.nodes[n]?.stages) === JSON.stringify(lists)) carried++;
  const m = T.marksOf(l, p); if (same.slice(0, 2).every(b => m.r[b.road.id]) && JSON.stringify(T.carryPlan(T.mapOfMarks(m, l.at), clone(l), p).plan.nodes[n]?.stages) === JSON.stringify(lists)) linked++;
}
say('ways on to the same side can be told apart', [apart, masks, carried, linked].every(x => x === pairsOf), `${pairsOf} approaches, apart ${apart}, old masks ${masks}, carried ${carried}, in a link ${linked}`);
