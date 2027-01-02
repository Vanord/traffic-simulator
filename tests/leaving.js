// Lanes for the first metres after a junction (roads[id].leave): where they are, that they end again, that nobody crashes, and that traffic uses them.
// The other lanes, before a junction, are in extra.js.      Usage: node tests/leaving.js data/london.json
require('../sim.js'); const T = globalThis.Traffic, level = JSON.parse(require('fs').readFileSync(process.argv[2])), base = new T.Network(level, null); base.pairs = base.gatePairs();
const deg = level.nodes.map((_, n) => level.roads.filter(r => r.a === n || r.b === n).length), fail = (ok, text) => { if (!ok) { bad++; console.log('FAIL', text); } }; let bad = 0;
// 1. The first piece has one lane more, the rest of the street is as before, and it all belongs to the junction where the direction starts.
let tried = 0;
level.roads.forEach((r, i) => { for (const d of [0, 1]) for (const side of ['kerb', 'mid']) {
  const n = d ? r.b : r.a; if (!r.lanes[d] || level.nodes[n].gate || T.lengths(r.pts).pop() < 90) continue;
  const net = new T.Network(level, {nodes: {}, roads: {[i]: {leave: {[d]: {[side]: 50}}}}}), all = net.along(i, d), back = net.along(i, 1 - d); tried++;
  fail(!net.error && all.length === 2, `street ${i} is not cut: ${net.error}`); if (all.length !== 2) continue;
  fail(all[0].n === r.lanes[d] + 1 && all[1].n === r.lanes[d] && all[0].from === n && net.nodes[all[0].to].origin === n, `wrong lanes on street ${i}`);
  fail(back.every(l => l.n === r.lanes[1 - d]), `the other direction of street ${i} changed`);
  fail(all[0].joins.get(all[1]).every(to => to.length), `a lane of street ${i} leads nowhere`);
  fail(all[0].lanes.every((_, j) => net.nodes[n].in.every(l => !l.out.includes(all[0]) || l.joins.get(all[0]).some(to => to.includes(j)))), `nobody can enter the new lane of street ${i}`);
} });
// 2. Before and after on the same side of a short street: one lane that runs on, never two.
const k = level.roads.findIndex(r => r.lanes[0] && !level.nodes[r.a].gate && !level.nodes[r.b].gate && T.lengths(r.pts).pop() > 90), L = T.lengths(level.roads[k].pts).pop();
fail(new T.Network(level, {nodes: {}, roads: {[k]: {leave: {0: {kerb: L}}, extra: {0: {kerb: L}}}}}).along(k, 0).every(l => l.n === level.roads[k].lanes[0] + 1), 'two lanes on one side do not join');
// 3. When the street is split, the lane stays at its junction, in both directions.
{
  const P = level.roads[k].pts, built = [{id: 1, type: 'split', pts: [T.sample(P, T.lengths(P), L / 2)]}], plan = {nodes: {}, roads: {[k]: {leave: {0: {kerb: 30}, 1: {mid: 30}}}}}, lv = T.extend(level, {built}), moved = T.reseat(T.extend(level, plan), lv, plan);
  const has = (n, d, side) => Object.entries(moved.roads).some(([i, e]) => e.leave?.[d]?.[side] === 30 && lv.roads[i][d ? 'b' : 'a'] === n);
  fail(!lv.wrong && lv.roads.length > level.roads.length && has(level.roads[k].a, 0, 'kerb') && (!level.roads[k].lanes[1] || has(level.roads[k].b, 1, 'mid')), 'a split street loses its lanes after the junction');
}
// 4. Lanes come and go after every type of junction while traffic runs.
let seed = 7; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
let plan = {nodes: {}, roads: {}}, edits = 0, hits = 0, nan = 0, lost = 0, used = 0; const no = {}, sim = new T.Sim(new T.Network(level, plan), new T.Demand(base, 1, {time: 'morning', volume: 1, accidents: 'off'}));
for (let i = 0; i < 24000; i++) {
  sim.step();
  if (i % 20 === 0) for (const l of sim.net.links) for (const o of l.lanes) o.cars.forEach((c, q) => { if (!isFinite(c.pos)) nan++; if (q && o.cars[q - 1].pos - o.cars[q - 1].length < c.pos - .05) hits++; });
  if (i % 20 === 0) for (const l of sim.net.links) if (l.ext.after?.kerb > 0) used += l.lanes[0].cars.length;
  if (i % 150 !== 149) continue;
  const p = JSON.parse(JSON.stringify(plan)), j = Math.floor(r() * level.roads.length), d = r() < .5 ? 0 : 1, R = level.roads[j], n = d ? R.b : R.a; if (!R.lanes[d] || level.nodes[n].gate) continue;
  if (deg[n] > 2 && r() < .25) p.nodes[n] = [{control: 'priority'}, {control: 'lights'}, {control: 'mini'}, {control: 'ring', ring: {r: 16, lanes: 1 + Math.round(r())}}][Math.floor(r() * 4)];
  const e = p.roads[j] = p.roads[j] || {}; if (r() < .25) delete e.leave; else for (const f of r() < .3 ? ['leave', 'extra'] : ['leave']) e[f] = {...e[f], [d]: {[r() < .7 ? 'kerb' : 'mid']: (r() < .2 ? -1 : 1) * (20 + r() * 90)}};
  const why = T.check(level, p, base); if (why) { no[why] = (no[why] || 0) + 1; continue; }
  const before = sim.count; plan = p; sim.adopt(new T.Network(level, p)); edits++; lost += before - sim.count;
}
fail(!hits && !nan, 'vehicles overlap'); fail(used, 'nobody uses the new lanes');
console.log(process.argv[2], 'streets tried', tried, 'edits', edits, no, 'removed', lost, 'overlaps', hits, 'nan', nan, 'seen on new lanes', used, 'cars', sim.count, 'stuck', sim.stuck, 'faults', bad); process.exit(bad ? 1 : 0);
