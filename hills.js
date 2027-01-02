// How high the ground lies. The heights come from Terrain Tiles, a free height map of the world, as pictures whose colours are heights in metres.
// They are loaded once for each map and kept in the browser. Only what people see uses them: shading, the height of a street, and the slope of
// bridges and ramps. Vehicles and tests know nothing of hills. loadHills needs a page; everything else also runs in Node.
(function () {
'use strict';
const T = globalThis.Traffic, TILE = 256, FINEST = 14;
const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
// The middle of the built-in cities, whose maps don't say where they are: [latitude, longitude]. Found by comparing their junctions with OpenStreetMap.
const MIDDLE = {london: [51.51325, -.089], paris: [48.87215, 2.33375], newyork: [40.7555, -73.9865]};
// Heights are kept on a grid of w by h points, step metres apart. It starts at the corner of the map: size[0], size[1].
function gridOf(size) { const W = size[2] - size[0], H = size[3] - size[1], step = Math.max(10, Math.max(W, H) / 200); return {step, w: Math.ceil(W / step) + 1, h: Math.ceil(H / step) + 1}; }
// The heights for a map with its middle at [latitude, longitude]. get(z, x, y): a promise of the 256 x 256 heights of one tile.
async function makeHills(at, size, get) {
  const {step, w, h} = gridOf(size), rad = Math.PI / 180, kx = 111320 * Math.cos(at[0] * rad), ky = 110574;
  const z = T.clamp(Math.ceil(Math.log2(40075017 * Math.cos(at[0] * rad) / TILE / step)), 1, FINEST), n = 2 ** z, tiles = new Map();
  // where a place of the map lies in the big picture of the whole world, in pixels
  const px = x => (at[1] + x / kx + 180) / 360 * n * TILE - .5, py = y => (1 - Math.asinh(Math.tan((at[0] - y / ky) * rad)) / Math.PI) / 2 * n * TILE - .5;
  const X = Array.from({length: w}, (_, i) => px(size[0] + i * step)), Y = Array.from({length: h}, (_, j) => py(size[1] + j * step));
  for (let x = Math.floor(X[0] / TILE); x <= Math.floor((X[w - 1] + 1) / TILE); x++) for (let y = Math.floor(Y[0] / TILE); y <= Math.floor((Y[h - 1] + 1) / TILE); y++) tiles.set(x + ',' + y, get(z, (x % n + n) % n, y));
  const keys = [...tiles.keys()], got = await Promise.all(tiles.values()); keys.forEach((k, i) => tiles.set(k, got[i]));
  const one = (x, y) => tiles.get(Math.floor(x / TILE) + ',' + Math.floor(y / TILE))[(y % TILE + TILE) % TILE * TILE + (x % TILE + TILE) % TILE];
  let v = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = Math.floor(X[i]), y = Math.floor(Y[j]), a = X[i] - x, b = Y[j] - y; v[j * w + i] = (one(x, y) * (1 - a) + one(x + 1, y) * a) * (1 - b) + (one(x, y + 1) * (1 - a) + one(x + 1, y + 1) * a) * b; }
  // In some places the heights include roofs and bridges. The middle one of 25 neighbours drops those that stand out, then the steps are smoothed.
  if (step < 30) v = around(v, w, h, 2, L => L.sort((a, b) => a - b)[L.length >> 1]);
  for (let k = 0; k < 2; k++) v = around(v, w, h, 1, L => L.reduce((s, q) => s + q, 0) / L.length);
  return {at, size: size.slice(), step, w, h, v};
}
// A new grid in which every point is made by pick from itself and the points up to r steps away.
function around(v, w, h, r, pick) {
  const out = new Float32Array(v.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const L = []; for (let y = Math.max(0, j - r); y <= Math.min(h - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(w - 1, i + r); x++) L.push(v[y * w + x]); out[j * w + i] = pick(L); }
  return out;
}
// Metres above the sea at p = [x, y] on the map.
function heightAt(H, p) {
  const x = T.clamp((p[0] - H.size[0]) / H.step, 0, H.w - 1), y = T.clamp((p[1] - H.size[1]) / H.step, 0, H.h - 1), i = Math.min(H.w - 2, Math.floor(x)), j = Math.min(H.h - 2, Math.floor(y)), a = x - i, b = y - j, v = (i, j) => H.v[j * H.w + i];
  return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b;
}
// The ground below a line: lo and hi in metres above the sea, climb: how much higher it ends than it starts, steep: the steepest stretch of RUN metres,
// as a share (.05 is 5 m in 100 m). Shorter stretches would only show how rough the data is.
const RUN = 50;
function groundAlong(H, pts) {
  const c = T.lengths(pts), L = c[c.length - 1], n = Math.max(1, Math.ceil(L / 10)), V = Array.from({length: n + 1}, (_, k) => heightAt(H, T.sample(pts, c, L * k / n))), m = Math.min(n, Math.ceil(RUN / (L / n))); let steep = 0;
  for (let k = m; k <= n; k++) steep = Math.max(steep, Math.abs(V[k] - V[k - m]) / Math.max(RUN, L * m / n));
  return {lo: Math.min(...V), hi: Math.max(...V), climb: V[n] - V[0], steep};
}
// One tile as heights, from the colours of its picture.
async function loadTile(z, x, y) {
  const r = await fetch(`${TILES}${z}/${x}/${y}.png`, {referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error('heights ' + r.status);
  const b = await createImageBitmap(await r.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}), cv = document.createElement('canvas'); cv.width = cv.height = TILE;
  const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, TILE, TILE).data, out = new Float32Array(TILE * TILE);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return out;
}
const loadHills = (at, size) => makeHills(at, size, loadTile);
Object.assign(T, {MIDDLE, gridOf, makeHills, heightAt, groundAlong, loadHills});
})();
