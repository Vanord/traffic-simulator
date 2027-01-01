// Streets that are taken away: whole ones, parts of them and drawn roads, then drawn again, under live traffic. Usage: node tests/gone.js data/london.json
require('../sim.js'); require('../import.js'); const T = globalThis.Traffic, map = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), base = new T.Network(map, null), S = {time: 'morning', volume: 1, accidents: 'off'};
const ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), size = r => T.lengths(r.pts).pop(), at = (r, k) => T.sample(r.pts, T.lengths(r.pts), size(r) * k).map(v => Math.round(v * 10) / 10), r = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(5);
const empty = () => ({nodes: {}, roads: {}}), away = (id, q, a = 0, b = 1, of) => ({id, type: 'gone', pts: [at(q, a), at(q, (a + b) / 2), at(q, b)], ...(of === undefined ? {} : {of})}), inner = q => !map.nodes[q.a].gate && !map.nodes[q.b].gate, live = lv => lv.roads.filter(q => !q.gone);
const km = L => L.reduce((s, q) => s + size(q), 0), put = (was, p, built) => { const q = {...p, built}, lv = T.extend(map, q); return lv.wrong ? null : T.reseat(was, lv, q); };
// every street by itself, and its middle
{ let all = 0, half = 0, n = 0, m = 0, same = 0; map.roads.forEach((q, i) => {
  if (!inner(q)) return; const a = T.extend(map, {built: [away(1, q, 0, 1, i)]}); n++; if (!a.wrong && a.roads.length === map.roads.length && a.roads[i].gone === 1 && live(a).length === map.roads.length - 1) all++;
  if (size(q) < 90) return; m++; const b = T.extend(map, {built: [away(1, q, .3, .7, i)]}), left = live(b).filter(x => (x.root ?? map.roads.indexOf(x)) === i); if (!b.wrong && left.length === 2 && Math.abs(km(left) - size(q) * .6) < 2 && b.ends.length === 2) half++; if (b.ends.every(k => b.nodes[k].end)) same++; });
  ok('every street can be deleted', all === n, `${all} of ${n}`); ok('and only its middle', half === m && same === m, `${half} of ${m}`); }
// a split decides where a part ends, and the part stays deleted without the split
{ const i = map.roads.findIndex(q => inner(q) && !q.level && size(q) > 120), q = map.roads[i], cut = {id: 1, type: 'split', pts: [at(q, .5)]}, lv = T.extend(map, {built: [cut]}), part = lv.roads[i], g = away(2, part, 0, 1, i), a = T.extend(map, {built: [cut, g]}), b = T.extend(map, {built: [g]}), len = lv => km(live(lv).filter(x => x.root === i));
  ok('a part between a split and a junction', a.roads[i].gone === 2 && Math.abs(len(a) - size(q) / 2) < 2); ok('the same part without the split', !b.wrong && Math.abs(len(b) - size(q) / 2) < 2, len(b).toFixed(1)); }
// draw the same street again: the city works as before, and nobody gives way where old and new meet
{ let n = 0, good = 0, soft = 0, lost = 0, why = {}; map.roads.forEach((q, i) => {
  if (!inner(q) || q.level || size(q) < 110 || q.lanes.join() !== '1,1' || n > 25) return; const g = away(1, q, .3, .7, i), P = T.extend(map, {built: [g]}), line = live(P).length && T.lengths(q.pts), pts = [.3, .4, .5, .6, .7].map(k => at(q, k)), p = {...empty(), built: [g, {id: 2, type: 'two', name: q.name, cls: q.cls, pts}]}, lv = T.extend(map, p), w = lv.wrong || T.check(map, p, base); n++; if (w) { why[w.slice(0, 60)] = 1; return; } good++;
  const net = new T.Network(map, p), J = lv.nodes.map((_, k) => k).filter(k => k >= map.nodes.length); if (J.length === 2 && J.every(k => net.nodes[k].pass && net.nodes[k].in.every(l => !net.givesWay(l)))) soft++; if (!T.extend(map, {built: [g]}).wrong && T.check(map, {...empty(), built: [g]}, base, true)) lost++; });
  ok('a deleted part can be drawn again', good === n, `${good} of ${n} ${Object.keys(why)}`); ok('and traffic drives straight on there', soft === good, soft); ok('a gap can always be kept for now', !lost); }
// a hole that locks somebody out is found
{ let found = 0, n = 0; map.roads.forEach((q, i) => { if (!inner(q) || size(q) < 100 || q.lanes[0] && q.lanes[1] || n > 9) return; n++; if (T.check(map, {...empty(), built: [away(1, q, .3, .7, i)]}, base)) found++; }); ok('half a one-way street is no street', found === n, `${found} of ${n}`); }
// live traffic, with gaps that stay open for a while
{ let plan = empty(), id = 1, bad = 0, nan = 0, wrong = 0, edits = 0, open = 0, most = 0; const s = new T.Sim(new T.Network(map, null), new T.Demand(base, 1, S)), no = {};
  for (let k = 0; k < 24000; k++) { s.step(); if (k % 20 === 0) for (const l of s.net.links) for (const q of l.lanes) q.cars.forEach((c, j) => { if (c.link !== l) wrong++; if (!isFinite(c.pos)) nan++; if (j && q.cars[j - 1].pos - q.cars[j - 1].length < c.pos - .05) bad++; });
    if (k % 200 !== 199) continue; const was = T.extend(map, plan), B = (plan.built || []).slice(), x = r(), L = live(was).filter(q => !was.nodes[q.a].gate && !was.nodes[q.b].gate), q = L[Math.floor(r() * L.length)];
    if (x < .4 || !B.length) B.push(r() < .5 || size(q) < 80 ? away(id++, q, 0, 1, q.root) : away(id++, q, .3, .75, q.root)); else if (x < .7) { const g = B.filter(b => b.type === 'gone').pop(); if (!g) continue; B.push({id: id++, type: r() < .5 ? 'two' : 'dual2', pts: [g.pts[0], g.pts[2]]}); } else B.splice(Math.floor(r() * B.length), 1);
    const p = put(was, plan, B); if (!p) { no.drawn = (no.drawn || 0) + 1; continue; } const lv = T.extend(map, p); for (const i in p.roads) if (lv.roads[i]?.gone) delete p.roads[i]; const why = T.check(map, p, base, true); if (why) { no[why.slice(0, 40)] = (no[why.slice(0, 40)] || 0) + 1; continue; }
    plan = p; edits++; if (T.check(map, p, base)) open++; most = Math.max(most, B.length); s.adopt(new T.Network(map, plan)); }
  console.log(process.argv[2], {edits, 'with a gap': open, most, refused: no, cars: s.count, arrived: s.done, waiting: s.waiting.length}); ok('no overlaps', !bad, bad); ok('all positions are numbers', !nan); ok('every vehicle is on its own street', !wrong); ok('traffic goes on', s.done > 500, s.done);
  // the plan moves to a fresh copy of the map, and a link brings it back
  const c = T.carryPlan(map, JSON.parse(JSON.stringify(map)), plan); ok('a new import keeps what was deleted', Math.abs(km(live(T.extend(map, c.plan))) - km(live(T.extend(map, plan)))) < 1, c.kept + ' of ' + c.all); }
// what people changed elsewhere on the street stays
{ const i = map.roads.findIndex(q => inner(q) && size(q) > 120), q = map.roads[i], p = {nodes: {}, roads: {[i]: {kmh: 20, bumps: [10]}}}, g = [away(1, q, .5, 1, i)], a = put(map, p, g), b = put(T.extend(map, a), a, []); ok('other changes stay on the part that is left', a.roads[i].kmh === 20 && a.roads[i].bumps[0] === 10 && b.roads[i].kmh === 20, JSON.stringify(a.roads)); }
// lanes into a roundabout and steps of the lights may name a street that is taken away: the others go on as before
{ let n = 0, good = 0, lit = 0, green = 0; const arms = k => map.roads.map((q, i) => i).filter(i => map.roads[i].a === k || map.roads[i].b === k);
  map.nodes.forEach((_, k) => { const A = arms(k), x = A.find(i => inner(map.roads[i])); if (map.nodes[k].gate || A.length < 4 || x === undefined) return; const g = [away(1, map.roads[x], 0, 1, x)];
    const ring = {nodes: {[k]: {control: 'ring', ring: {r: 22, lanes: 2}}}, roads: {}}, open = new T.Network(map, ring);
    if (n < 15 && !open.error) { for (const l of open.entries(open.nodes[k])) if (l.road.id !== x) ring.roads[l.road.id] = {exits: {[l.dir]: {0: [x]}}};
      const p = put(map, ring, g), N = p && !T.check(map, p, base, true) && new T.Network(map, p); if (N && !N.error) { n++; if (N.links.every(l => !l.goes || l.goes.every(q => !q || q.every(o => !T.extend(map, p).roads[o.road.id]?.gone)))) good++; } }
    if (lit < 15) { const lights = {nodes: {[k]: {control: 'lights', stages: [{[A.find(i => i !== x)]: [x]}, Object.fromEntries(A.map(i => [i, 7]))]}}, roads: {}}, p = put(map, lights, g), N = p && !T.check(map, p, base, true) && new T.Network(map, p);
      if (N && !N.error) { lit++; const s = new T.Sim(N, new T.Demand(base, 2, S)); s.prefill(20); for (let t = 0; t < 1200; t++) s.step(); if (s.done > 0) green++; } } });
  ok('lanes for a deleted exit are free again', n && good === n, `${good} of ${n}`); ok('lights that lead to a deleted street still work', lit && green === lit, `${green} of ${lit}`); }
