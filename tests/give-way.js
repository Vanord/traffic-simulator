// Nobody waits at a give way for somebody whose way never touches theirs. Usage: node tests/give-way.js data/london.json [sim.js to compare with]
require(process.argv[3] ? require('path').resolve(process.argv[3]) : '../sim.js'); require('../import.js'); const T = globalThis.Traffic, ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m);
// A street from west to east with two lanes each way, and a more important one-way street that joins it from the south. Places are in metres.
const file = () => {
  const N = {w: [-900, 0], m: [0, 0], e: [900, 0], s: [0, -700]}, num = k => Object.keys(N).indexOf(k) + 1, W = [['wme', 'secondary', 4], ['sm', 'primary', 1]];
  return `<osm version="0.6"><bounds minlat="51.995" minlon="0.99" maxlat="52.005" maxlon="1.01"/>${Object.entries(N).map(([k, p]) => `<node id="${num(k)}" lat="${52 + p[1] / 110574}" lon="${1 + p[0] / (111320 * Math.cos(52 * Math.PI / 180))}"/>`).join('')}${W.map(([w, kind, lanes], i) => `<way id="${i + 1}">${[...w].map(k => `<nd ref="${num(k)}"/>`).join('')}<tag k="highway" v="${kind}"/><tag k="name" v="Street ${i}"/><tag k="lanes" v="${lanes}"/>${kind === 'primary' ? '<tag k="oneway" v="yes"/>' : ''}</way>`).join('')}</osm>`; };
for (const side of ['left', 'right']) {
  const map = T.whole(T.importOsm(file())); map.drive_side = side; map.flow = 2400; const base = new T.Network(map, null), n = base.nodes.find(n => n.in.length === 3);
  const main = n.in.filter(l => l.road.cls === 'secondary'), from = n.in.find(l => l.road.cls === 'primary'), on = l => l.out.find(o => o.road.cls === 'secondary');
  const near = from.out.reduce((a, b) => base.turnAngle(from, a) < base.turnAngle(from, b) ? a : b), into = main.find(l => on(l) === near), far = main.find(l => l !== into);      // near: where the side street leads without crossing anything
  const lines = (l, o) => ({joins: {[l.dir]: o}}), plan = (kerb) => ({nodes: {[n.id]: {control: 'priority'}}, roads: {
    [into.road.id]: {...lines(into, {0: [near.key + ':1']}), lanes: [0, 1].map(d => d === into.dir ? 1 : 2)}, [far.road.id]: lines(far, {0: [on(far).key + ':0'], 1: [on(far).key + ':1']}), [from.road.id]: lines(from, {0: kerb.map(j => near.key + ':' + j)})}});
  const run = (name, p, waits) => {
    const net = new T.Network(map, p), at = l => net.byKey.get(l.key), s = new T.Sim(net, new T.Demand(net, 1, {time: 'midday', volume: 1, accidents: 'off'}));
    let stood = 0, seen = new Set(); for (let k = 0; k < 9000; k++) { s.step(); for (const l of [into, far].map(at)) for (const q of l.lanes) { const c = q.cars[0]; if (!c) continue; seen.add(c.id); if (!c.granted && c.v < 1 && q.len - c.pos < 4) stood++; } }
    ok(`${side}: ${name}`, seen.size > 50 && (waits ? stood > 0 : !stood) && net.givesWay(at(into)) === waits && !net.givesWay(at(far)), `${seen.size} vehicles, stood ${(stood / 10).toFixed(0)} s`); };
  run('a lane of its own behind the junction: nobody waits', plan([0]), false);
  run('the same lane: they still give way', plan([0, 1]), true);
}
// on a real map: long vehicles fit beside each other
{ const map = T.whole(JSON.parse(require('fs').readFileSync(process.argv[2]))), net = new T.Network(map, null); let long = 0, side = 0;
  for (const n of net.nodes) if (!n.gate && !n.widen && !n.dome) for (const l of n.in) for (const o of n.in) if (l !== o && net.paths) for (const t of net.paths(l)) for (const u of net.paths(o)) {
    if (t.b === u.b && t.j === u.j || t.swing || u.swing) continue;
    let d = Infinity; for (const p of t.pts) for (const q of u.pts) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); if (d < 3) continue; side++; if (net.clearAfter(t, true, u, true) >= 0) long++; }
  ok('two long vehicles pass each other in lanes side by side', side && !long, `${side} pairs, ${long} wait`); }
