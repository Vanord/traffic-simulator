// Hills: heights on a grid, what a street climbs, and bridges on a slope. Usage: node tests/hills.js
require('../sim.js'); require('../import.js'); require('../hills.js'); const T = globalThis.Traffic, ok = (n, x, m = '') => console.log(x ? 'ok  ' : 'FAIL', n, m), close = (a, b, d) => Math.abs(a - b) < d;
(async () => {
  // a made-up world that rises to the east and falls to the north: f(longitude, latitude)
  for (const [at, size] of [[[51.5, -.09], [-500, -400, 500, 400]], [[-33.9, 151.2], [-5000, -5000, 5000, 5000]], [[40, -74], [-1500, -1500, 4500, 1500]]]) {
    const kx = 111320 * Math.cos(at[0] * Math.PI / 180), f = (lon, lat) => 50 + (lon - at[1]) * kx * .04 - (lat - at[0]) * 110574 * .02; let tiles = 0;
    const get = async (z, x, y) => { tiles++; const n = 2 ** z * 256, o = new Float32Array(65536); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) o[j * 256 + i] = f((x * 256 + i + .5) / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (y * 256 + j + .5) / n))) * 180 / Math.PI); return o; };
    const H = await T.makeHills(at, size, get), mid = p => close(T.heightAt(H, p), 50 + p[0] * .04 + p[1] * .02, .3);
    ok(`heights at the right places, ${size[2] - size[0]} m`, [[0, 0], [300, 200], [-350, 100], [200, -250]].every(mid), T.heightAt(H, [300, 200]).toFixed(2)); ok('few tiles and a small grid', tiles <= 12 && H.w * H.h <= 41000, `${tiles} tiles, ${H.w} x ${H.h}`);
    const G = T.groundAlong(H, [[-200, 0], [0, 0], [200, 0]]); ok('a street climbs', close(G.climb, 16, .3) && close(G.steep, .04, .003) && close(G.hi - G.lo, 16, .3), JSON.stringify(G));
    const B = T.groundAlong(H, [[200, 0], [0, 0], [-200, 0]]); ok('and drops the other way', close(B.climb, -16, .3) && close(B.steep, .04, .003));
  }
  // one roof in flat land disappears
  { const get = async () => { const o = new Float32Array(65536).fill(10); for (let j = 100; j < 104; j++) for (let i = 0; i < 256; i += 16) o[j * 256 + i] = o[j * 256 + i + 1] = 40; return o; }, H = await T.makeHills([51.5, 0], [-500, -500, 500, 500], get); ok('roofs do not become hills', Math.max(...H.v) < 12, Math.max(...H.v).toFixed(1)); }
  // slopes of a street 300 m long between two others, on different land
  { const N = (x, y, o) => ({x, y, gate: false, ...o}), R = (a, b, pts, level = 0) => ({a, b, pts, level, lanes: [1, 1]}), lv = (v, u = 0) => ({nodes: [N(0, 0), N(300, 0), N(0, 100, {gate: true}), N(0, -100, {gate: true}), N(300, 100, {gate: true}), N(300, -100, {gate: true})],
      roads: [R(0, 1, [[0, 0], [300, 0]], v), R(0, 2, [[0, 0], [0, 100]]), R(0, 3, [[0, 0], [0, -100]]), R(1, 4, [[300, 0], [300, 100]], u), R(1, 5, [[300, 0], [300, -100]], u)]}), s = (v, u, g) => T.slopeOf(lv(v, u), 0, g);
    ok('no hill: as before', close(s(1, 0), .04, 1e-6) && close(s(0, 1), .02, 1e-6) && s(0, 0) === 0); ok('up a hill', close(s(0, 0, p => p[0] * .1), .1, 1e-6)); ok('a ramp down the hill is flatter', close(s(0, 1, p => -p[0] * .02), 0, 1e-6)); ok('a ramp up the hill is steeper', close(s(0, 1, p => p[0] * .05), .07, 1e-6));
    const valley = p => -20 * Math.sin(p[0] / 300 * Math.PI); ok('a bridge over a valley stays level', s(1, 0, valley) < 1e-9); ok('a street through it does not', close(s(0, 0, valley), 40 / 300, 1e-6)); ok('a tunnel under a hill stays level', s(-1, 0, p => 20 * Math.sin(p[0] / 300 * Math.PI)) < 1e-9); }
})();
