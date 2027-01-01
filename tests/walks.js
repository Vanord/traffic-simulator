// Crossings with lights for people on foot. Usage: node tests/walks.js data/london.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, map = JSON.parse(require('fs').readFileSync(process.argv[2])), base = new T.Network(map, null); base.pairs = base.gatePairs();
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), r = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(7), copy = o => JSON.parse(JSON.stringify(o)), S = {time: 'morning', volume: 1, accidents: 'off'}, size = i => T.lengths(map.roads[i].pts).pop(), two = s => Math.round(s * 10) / 10;
const all = map.roads.map((q, i) => i).filter(i => !map.roads[i].level && map.roads[i].lanes[0] + map.roads[i].lanes[1] && size(i) > 60).sort((a, b) => size(b) - size(a)), walk = (i, more) => ({at: Math.round(size(i) / 2), ...T.WALK, ...more});
// the button: one person on an empty street, with several settings
for (const [delay, rest, green] of [[0, 10, 5], [1, 30, 8], [10, 60, 12], [30, 5, 4]]) {
  const i = all[0], net = new T.Network(map, {nodes: {}, roads: {[i]: {walks: [walk(i, {delay, rest, green, every: 4})]}}}), s = new T.Sim(net, new T.Demand(base, 1, {...S, volume: 0})), w = net.walks.find(w => w.every === 4); let was = 0, press = null, end = null, began = 0; const first = [], gaps = [], long = [];
  for (let k = 0; k < 18000; k++) { s.step(); const q = w.live; if (press === null && q.pressed !== null) press = s.now; if (q.phase === was) continue; if (q.phase === 1) first.push(s.now - press); if (q.phase === 3) { if (end !== null) gaps.push(s.now - end); began = s.now; press = null; } if (q.phase === 4) { long.push(s.now - began); end = s.now; press = q.pressed === null ? null : press; } was = q.phase; }
  ok(`delay ${delay}, rest ${rest}, green ${green}`, first.every(t => t >= delay - .15) && two(first[0]) <= delay + .2 && gaps.length > 5 && gaps.every(t => t >= rest - .15) && long.every(t => Math.abs(t - green) < .15), `the lights change ${two(first[0])} s after the first button, shortest pause ${two(Math.min(...gaps))} s`);
}
// live traffic: nobody drives over a red crossing, nobody stands on it, and everybody gets across
{ const plan = {nodes: {}, roads: {}}; for (const i of all.slice(0, 25)) plan.roads[i] = {walks: [walk(i, {every: 20})]};
  for (const i of all.slice(25, 32)) plan.roads[i] = {walks: [walk(i, {every: 20, at: 14}), walk(i, {every: 20, at: Math.round(size(i) - 16)})]};
  ok('the plan is allowed', !T.check(map, plan, base));
  const net = new T.Network(map, plan), s = new T.Sim(net, new T.Demand(base, 1, S)), pos = new Map(); let ran = 0, on = 0, under = 0, bad = 0, nan = 0, passed = 0, red = 0;
  for (let k = 0; k < 24000; k++) {
    s.step();
    for (const l of net.links) for (const o of l.walks || []) l.lanes.forEach((q, i) => { const at = o.at[i], lamp = net.walkLight(o.walk), p = o.walk.live.phase; for (const c of q.cars) { const b = pos.get(c); if (b && b[0] === l && b[1] < at - 3 && c.pos >= at - 3) { passed++; if (!lamp) ran++; } if (c.pos > at - 1.5 && c.pos - c.length < at + 1.5) { on++; if (p === 3) { under++; } } } if (p === 3) red++; });
    for (const l of net.links) for (const q of l.lanes) q.cars.forEach((c, j) => { pos.set(c, [l, c.pos]); if (!isFinite(c.pos) || !isFinite(c.v)) nan++; if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05) bad++; });
  }
  const came = net.walks.reduce((n, w) => n + w.live.came, 0), over = net.walks.reduce((n, w) => n + w.live.over, 0), wait = net.walks.reduce((n, w) => n + w.live.waited, 0) / over;
  ok('nobody drives over at red', ran <= passed * .002, `${ran} of ${passed}`); ok('hardly anybody stands on it while people walk', under < red * .02, `${two(under / red * 100)}% of the time`); ok('people get across', over > came * .9, `${over} of ${came}, after ${two(wait)} s on average`);
  ok('no overlaps', !bad, bad); ok('all positions are numbers', !nan); console.log({walks: net.walks.length, done: s.done, cars: s.count, stuck: s.stuck});
  const t = new T.Sim(new T.Network(map, null), new T.Demand(base, 1, S)); for (let k = 0; k < 24000; k++) t.step(); ok('the trips are the same as without crossings', t.made + t.demand.due * 0 > 0 && Math.abs(t.made - s.made) <= t.made * .01, `${t.made} and ${s.made}`); console.log({done: t.done, stuck: t.stuck}); }
// random crossings, extra lanes, roundabouts and drawn roads under live traffic
{ let plan = {nodes: {}, roads: {}}, bad = 0, nan = 0, edits = 0, id = 1; const s = new T.Sim(new T.Network(map, null), new T.Demand(base, 1, S)), t0 = Date.now(), no = {};
  for (let i = 0; Date.now() - t0 < 30000 && i < 40000; i++) {
    s.step(); if (i % 20 === 0) for (const l of s.net.links) for (const k of l.lanes) { let used = 0; k.cars.forEach((c, q) => { used += c.length + 2; if (!isFinite(c.pos) || !isFinite(c.v)) nan++; if (q && k.cars[q - 1].pos - k.cars[q - 1].length < c.pos - .05) bad++; }); if (k.used < used - .01) bad++; }
    if (i % 150 !== 149) continue;
    const lv = T.extend(map, plan), p = copy(plan), x = r(), k = Math.floor(r() * lv.roads.length), L = T.lengths(lv.roads[k].pts).pop(), e = p.roads[k] = p.roads[k] || {}, d = r() < .5 ? 0 : 1, deg = n => lv.roads.filter(q => q.a === n || q.b === n).length;
    if (x < .6) e.walks = [...(e.walks || []), {at: Math.round(r() * L), delay: Math.round(r() * 20), rest: 5 + Math.round(r() * 60), green: 4 + Math.round(r() * 20), every: 3 + Math.round(r() * 100)}]; else if (x < .75) delete p.roads[k]; else if (x < .85 && lv.roads[k].lanes[d] && !lv.nodes[lv.roads[k][d ? 'a' : 'b']].gate) e.extra = {[d]: {kerb: 40}};
    else if (x < .93) { const n = lv.roads[k].b; if (!lv.nodes[n].gate && deg(n) > 2) p.nodes[n] = {control: 'ring', ring: {r: 16, lanes: 1}}; }
    else { const q = lv.roads[k], c = T.lengths(q.pts), m = T.sample(q.pts, c, L / 2), u = T.unit(m, T.sample(q.pts, c, L / 2 + 1)); p.built = [...(p.built || []), {id: id++, type: 'two', pts: [m, [m[0] - u[1] * 40, m[1] + u[0] * 40]]}]; }
    let q = p; const nl = T.extend(map, q); if (!nl.wrong && nl !== lv) q = T.reseat(lv, nl, q); const why = T.check(map, q, base); if (why) { no[why.slice(0, 30)] = (no[why.slice(0, 30)] || 0) + 1; continue; }
    plan = q; s.adopt(new T.Network(map, plan)); edits++;
  }
  console.log({edits, refused: no, walks: s.net.walks.length, cars: s.count, stuck: s.stuck}); ok('no overlaps', !bad, bad); ok('all positions are numbers', !nan); }
// a road drawn into a street leaves the crossings where they are, and so does a fresh copy of the map on which the street runs the other way
{ const i = all.find(j => map.roads[j].lanes[0] && map.roads[j].lanes[1] && size(j) > 90 && !map.nodes[map.roads[j].a].gate && !map.nodes[map.roads[j].b].gate), L = size(i), c = T.lengths(map.roads[i].pts), m = T.sample(map.roads[i].pts, c, L / 2), u = T.unit(m, T.sample(map.roads[i].pts, c, L / 2 + 1)), p = {nodes: {}, roads: {[i]: {walks: [walk(i, {at: 25, delay: 3}), walk(i, {at: Math.round(L - 25), delay: 9})]}}};
  const at = (lv, q) => new T.Network(lv, q).walks.map(w => [...w.p.map(Math.round), w.delay].join()).sort().join(' '), one = [45, -45, 30, -30].map(k => ({...p, built: [{id: 1, type: 'two', pts: [m, [m[0] - u[1] * k, m[1] + u[0] * k]]}]})).find(x => !T.extend(map, x).wrong);
  const far = (x, y) => Math.max(...x.match(/-?\d+/g).map((v, k) => Math.abs(v - y.match(/-?\d+/g)[k])));
  if (one) { const a = T.reseat(map, T.extend(map, one), one); ok('a cut street shares them out', far(at(map, p), at(map, a)) < 3 && Object.values(a.roads).every(e => e.walks.length === 1), at(map, a)); }
  const turned = copy(map), q = turned.roads[i]; [q.a, q.b] = [q.b, q.a]; q.pts.reverse(); q.lanes.reverse(); const t = T.carryPlan(map, turned, p).plan; ok('a turned street keeps them', far(at(map, p), at(turned, t)) < 3, at(turned, t)); }
