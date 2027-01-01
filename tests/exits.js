// usage: node exits.js <level.json> [volume] [every nth junction] [seconds]
// Lanes into a roundabout that are only for some exits. Every junction becomes a turbo roundabout with two lanes inside. Everybody has to
// leave by an exit of the lane they came in by and not move in when their own lane goes there too, nothing may overlap or lock up, and the choices have to survive
// a fresh import (carryPlan).
require('../sim.js'); require('../import.js');
const [,, f, vol = '1', step = '1', LIM = '50'] = process.argv, T = globalThis.Traffic, l = T.whole(JSON.parse(require('fs').readFileSync(f))), base = new T.Network(l, null), t0 = Date.now();
const deg = l.nodes.map((n, i) => l.roads.filter(r => r.a === i || r.b === i).length), errs = {}, locks = []; let rings = 0, refused = 0, used = 0, wrong = 0, bus = 0, busWrong = 0, free = 0, swaps = 0, outward = 0, steady = 0, bad = 0, nan = 0, moved = 0, lost = 0, done = 0, made = 0, doneFree = 0;
for (let n = 0; n < l.nodes.length && Date.now() - t0 < LIM * 1000; n++) {
  if (l.nodes[n].gate || deg[n] < 3 || n % step) continue;
  let plan = null, plain = null;
  for (const r of [16, 22, 28]) {
    const p = {nodes: {[n]: {control: 'ring', ring: {r, lanes: 2}}}, roads: {}};
    l.roads.forEach((q, i) => {                                    // a second lane before the junction, where there is room for one
      const d = q.b === n ? 0 : q.a === n ? 1 : -1; if (d < 0 || q.lanes[d] !== 1) return;
      const t = {nodes: p.nodes, roads: {...p.roads, [i]: {extra: {[d]: {kerb: 50}}}}}; if (!T.check(l, t, base)) p.roads = t.roads;
    });
    const open = new T.Network(l, p); if (open.error) { errs[open.error] = (errs[open.error] || 0) + 1; continue; }
    plain = JSON.parse(JSON.stringify(p));
    for (const e of open.entries(open.nodes[n])) if (e.n > 1) p.roads[e.road.id] = {...p.roads[e.road.id], exits: {[e.dir]: open.shareExits(e)}};
    const why = T.check(l, p, base); if (!why && Object.values(p.roads).some(e => e.exits)) { plan = p; break; } errs[why] = (errs[why] || 0) + 1;
  }
  if (!plan) { refused++; continue; } rings++;
  if (rings % 5 === 1) { const c = T.carryPlan(l, JSON.parse(JSON.stringify(l)), plan); moved++; if (JSON.stringify(c.plan.roads) !== JSON.stringify(plan.roads)) lost++; }
  const sim = p => { const s = new T.Sim(new T.Network(l, p), new T.Demand(base, 3, {time: 'morning', volume: +vol, accidents: 'off'})); s.prefill(20); return s; };
  const s = sim(plan), R = s.net.rings[n], seen = new Map(); let still = 0, prev = '';
  for (let k = 0; k < 4000; k++) {
    s.step(); const sig = [];
    for (const L of R.links) for (const q of L.lanes) for (const c of q.cars) {
      sig.push(c.id + ':' + c.pos.toFixed(0)); if (!Number.isFinite(c.pos)) nan++;
      const a = c.prev; if (!seen.has(c) && a && a.road.ring === undefined) { const g = a.goes?.[c.prevLane]; seen.set(c, {g, lane: c.lane, on: L}); if (g) used++; else free++; }
      const o = seen.get(c); if (o && o.g && !c.line && o.on !== L) { if (c.lane > o.lane && c.quit && s.net.lanesFor(c.quit).get(L)?.[o.lane]) swaps++; else if (c.lane < o.lane) outward++; else steady++; o.on = L; o.lane = c.lane; }
    }
    for (const [c, o] of seen) if (c.link && c.link.road.ring === undefined) { if (o.g) { const ok = o.g.includes(c.link); if (c.line) { bus++; if (!ok) busWrong++; } else if (!ok) wrong++; } seen.delete(c); }
    if (k % 50 === 0) {
      const j = sig.join(); if (sig.length && j === prev) { still += 5; if (still === 90) locks.push(n); } else still = 0; prev = j;
      for (const L of s.net.links) for (const q of L.lanes) for (let i = 1; i < q.cars.length; i++) if (q.cars[i - 1].pos - q.cars[i - 1].length < q.cars[i].pos - .05) bad++;
    }
  }
  done += s.done; made += s.made;
  if (process.env.COMPARE) { const o = sim(plain); for (let k = 0; k < 4000; k++) o.step(); doneFree += o.done; }
}
console.log(f, 'vol', vol, 'rings', rings, 'refused', refused, '| in lanes with exits', used, 'wrong exit', wrong, 'buses', bus, 'wrong', busWrong, '| other lanes', free, '| kept lane', steady, 'moved out to leave', outward, 'moved in', swaps, '| overlaps', bad, 'nan', nan, 'locked', locks.join(), '| moved plans', moved, 'different', lost, '| done/made', done, made, process.env.COMPARE ? 'done with free lanes ' + doneFree : '', JSON.stringify(errs));
if (wrong || bad || nan || lost || swaps || !used) console.log('FAIL');
