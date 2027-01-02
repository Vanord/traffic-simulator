// Draws the map and the traffic. Reads the simulation, never changes it.
(function () {
'use strict';
const T = Traffic, W = T.LANE;
// Colours for the light and the dark theme. The second line of each holds the building uses, the third what lies on top:
// the middle of a roundabout (island), zones that are not imported yet, place names with the glow behind them, the edge of street names, and how strongly hills are shaded (0 to 1).
// A new drawing that needs a colour for each theme gets it here and reads it from view.tints.
const LOOK = {
  light: {ground: '#efebe2', water: '#9fcbe6', park: '#a9d18e', path: '#e0dace', side: '#d3cdc0', kerb: '#4a505c', road: '#666d7a', tunnel: '#a3a8b0', pavement: '#dcd7cb', mark: '#dfe2e6', edge: .22,
    office: '#b5c6e0', shop: '#f6b98a', home: '#f5df8e', health: '#f08a8f', school: '#c9a7e8', civic: '#8fcfc4', transport: '#a8a4b8', parking: '#9fb0ea', lot: '#c9ccd6', other: '#dcd6ca',
    island: '#8fbd72', zone: '#c2c5c9', zoneEdge: '#f3f4f5', zoneText: '#14181c', place: '#22262e', glow: '#ffffffe0', streetEdge: '#3b414b', relief: 1},
  dark: {ground: '#20252b', water: '#1f4259', park: '#35522f', path: '#2b3138', side: '#343b43', kerb: '#0c0f12', road: '#59606b', tunnel: '#3a4048', pavement: '#2f363e', mark: '#c3c8ce', edge: .3,
    office: '#3b4d6b', shop: '#7a5134', home: '#6d6130', health: '#7a3b40', school: '#594173', civic: '#2f6059', transport: '#4b485a', parking: '#46548c', lot: '#3d424d', other: '#3a3f45',
    island: '#456b3d', zone: '#363b41', zoneEdge: '#555c64', zoneText: '#f1f3f4', place: '#fff', glow: '#14181ce0', streetEdge: '#14181c', relief: .45}};
const USES = {office: 'Offices', shop: 'Shops, food, hotels', home: 'Homes', health: 'Hospitals', school: 'Schools', civic: 'Civic, culture', transport: 'Stations', parking: 'Car parks', other: 'Other', park: 'Parks'};
// line: a path through the points. add: the same, added to a path that exists.
const line = (p, close) => { const q = new Path2D(); add(q, p, close); return q; };
const add = (q, p, close) => { p.forEach((a, i) => i ? q.lineTo(a[0], a[1]) : q.moveTo(a[0], a[1])); if (close) q.closePath(); };

// Two canvases lie on top of each other. ground holds the map and is drawn again only when something changes (dirty); live holds traffic,
// lights, labels and controls and is drawn in every frame. cam: the point in the middle of the screen in metres, and z, pixels per metre.
class View {
  constructor(stage, ground, live) {
    this.stage = stage; this.g = ground.getContext('2d'); this.l = live.getContext('2d'); this.cv = [ground, live];
    this.cam = {x: 0, y: 0, z: 2}; this.dirty = true;
    new ResizeObserver(() => this.resize()).observe(stage); this.resize();
  }
  resize() {
    const r = this.stage.getBoundingClientRect(); this.w = r.width; this.h = r.height; this.dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of this.cv) { c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr); }
    this.dirty = true; if (this.level) this.clampCam();
  }
  get dark() { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; }
  get tints() { return LOOK[this.dark ? 'dark' : 'light']; }
  // From the screen to metres on the map, and back.
  world(px, py) { const c = this.cam; return [(px - this.w / 2) / c.z + c.x, (py - this.h / 2) / c.z + c.y]; }
  screen(p) { const c = this.cam; return [(p[0] - c.x) * c.z + this.w / 2, (p[1] - c.y) * c.z + this.h / 2]; }
  // the zones round the map that could still be added, and how far one can look out over them
  setZones(z) {
    this.free = []; this.gaps = []; this.reach = null; if (!z) { if (this.level) this.clampCam(); return; }
    const S = z.size, has = (i, j) => z.have.some(q => q[0] === i && q[1] === j), s = this.level.size, m = z.more ? S * .34 : 0, R = this.reach = [s[0] - m, s[1] - m, s[2] + m, s[3] + m], I = z.have.map(q => q[0]), J = z.have.map(q => q[1]);
    for (let i = Math.min(...I) - 1; i <= Math.max(...I) + 1; i++) for (let j = Math.min(...J) - 1; j <= Math.max(...J) + 1; j++) {
      if (has(i, j)) continue;
      const b = [(i - .5) * S, (j - .5) * S, (i + .5) * S, (j + .5) * S], v = [Math.max(b[0], R[0]), Math.max(b[1], R[1]), Math.min(b[2], R[2]), Math.min(b[3], R[3])]; if (v[2] <= v[0] || v[3] <= v[1]) continue;
      const next = z.more && [-1, 0, 1].some(x => [-1, 0, 1].some(y => has(i + x, j + y)));
      (next ? this.free : this.gaps).push({i, j, b, v, p: [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2]});
    }
    this.clampCam();
  }
  // hills: see hills.js, or null. They become a picture with one dot for each point of the grid: lighter where the ground faces the light in the top left corner, darker where it faces away.
  setHills(H) {
    this.relief = null; this.dirty = true; if (!H) return;
    const {w, h, v, step, size} = H, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), d = g.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x0 = Math.max(0, i - 1), x1 = Math.min(w - 1, i + 1), y0 = Math.max(0, j - 1), y1 = Math.min(h - 1, j + 1), up = ((v[j * w + x1] - v[j * w + x0]) / (x1 - x0) + (v[y1 * w + i] - v[y0 * w + i]) / (y1 - y0)) / step * .71, k = (j * w + i) * 4;
      d.data[k] = d.data[k + 1] = d.data[k + 2] = up > 0 ? 255 : 0; d.data[k + 3] = Math.tanh(Math.abs(up) * 8) * (up > 0 ? .42 : .2) * 255;
    }
    g.putImageData(d, 0, 0); this.relief = {cv, x: size[0] - step / 2, y: size[1] - step / 2, w: w * step, h: h * step};
  }
  zoneAt(p) { return (this.free || []).find(z => p[0] > z.b[0] && p[0] < z.b[2] && p[1] > z.b[1] && p[1] < z.b[3]) || null; }
  // Keeps the map in view and limits how far one can zoom.
  clampCam() { const s = this.reach || this.level.size, c = this.cam; c.z = T.clamp(c.z, Math.min(this.w / (s[2] - s[0]), this.h / (s[3] - s[1])) * .9, 22); const X = this.w / 2 / c.z, Y = this.h / 2 / c.z, fit = (v, a, b, r) => b - a < 2 * r ? (a + b) / 2 : T.clamp(v, a + r, b - r); c.x = fit(c.x, s[0], s[2], X); c.y = fit(c.y, s[1], s[3], Y); this.dirty = true; this.touched = performance.now(); }
  // Zooms by factor k and keeps the point under (px, py) where it is.
  zoom(k, px = this.w / 2, py = this.h / 2) { const a = this.world(px, py); this.cam.z *= k; this.clampCam(); const b = this.world(px, py); this.cam.x += a[0] - b[0]; this.cam.y += a[1] - b[1]; this.clampCam(); }
  // Prepares the shapes that only depend on the map. setNet does the same for those that change with the plan.
  setLevel(level) {
    this.free = []; this.gaps = []; this.reach = null;
    this.level = level; this.shapes = {}; this.zones = {};
    for (const b of level.zones || []) add(this.zones[b.use] || (this.zones[b.use] = new Path2D()), b.pts, true);
    for (const b of level.buildings) add(this.shapes[b.use] || (this.shapes[b.use] = new Path2D()), b.pts, true);
    this.water = new Path2D(); level.water.forEach(p => add(this.water, p, true));
    this.park = new Path2D(); level.green.forEach(p => add(this.park, p, true));
    this.paths = new Path2D(); level.paths.forEach(p => add(this.paths, p));
    this.lots = new Path2D(); (level.parking || []).forEach(o => add(this.lots, o.pts, true));
    this.sides = new Path2D(); level.side_streets.forEach(p => add(this.sides, p));
  }
  // far: streets in the view of a whole city. names: street names with place and angle. box: the frame of a street or junction, to skip what is out of sight.
  setNet(net) {
    this.net = net; this.dirty = true; this.shot = null; this.slow = null;
    this.areas = net.nodes.filter(n => n.mouths.length > 1).map(n => ({n, level: T.meetAt(n.mouths.map(m => m.road.level)), path: this.junction(n), disc: n.dome ? (q => { q.arc(n.x, n.y, n.room, 0, 7); return q; })(new Path2D()) : null}));
    this.roads = net.roads.map(r => ({r, path: line(r.mid), w: (r.lanes[0] + r.lanes[1]) * W}));
    // the shadow of a bridge stops short of its ends, so that it does not fall on the same street where that comes down
    for (const x of this.roads) if (x.r.level > 0) { const c = T.lengths(x.r.mid), L = c[c.length - 1], e = Math.min(8, L / 2); x.shade = line([T.sample(x.r.mid, c, e), ...x.r.mid.filter((_, i) => c[i] > e && c[i] < L - e), T.sample(x.r.mid, c, L - e)]); }
    this.names = []; this.signs = this.posts(net); this.bumps = this.humps(net); this.walks = net.walks.map(w => ({p: w.p, d: w.d, w: w.w, level: w.road.level, kind: w.kind, walk: w, post: {kind: 'walk', i: w.road.id, k: w.k}}));
    // for the view of a whole city: all main streets in one shape, all others in another
    this.far = [new Path2D(), new Path2D(), new Path2D()];
    const box = (o, P, m) => { const X = P.map(p => p[0]), Y = P.map(p => p[1]); o.box = [Math.min(...X) - m, Math.min(...Y) - m, Math.max(...X) + m, Math.max(...Y) + m]; };
    for (const x of this.roads) { box(x.r, x.r.mid, 14); add(this.far[x.r.level < 0 ? 2 : this.main(x.r) ? 0 : 1], x.r.mid); }
    for (const a of this.areas) box(a.n, a.n.mouths.map(m => m.p), 20);
    this.levels = [...new Set([...this.roads.map(x => x.r.level || 0), ...this.areas.map(a => a.level)])].sort((a, b) => a - b); this.covers(net);
    const put = [];
    for (const r of net.roads.filter(r => r.name && r.id >= 0).map(r => ({r, c: T.lengths(r.mid)})).sort((a, b) => b.c[b.c.length - 1] - a.c[a.c.length - 1])) {
      const L = r.c[r.c.length - 1], p = T.sample(r.r.mid, r.c, L / 2);
      if (put.some(q => q.name === r.r.name && T.dist(q.p, p) < 130)) continue;
      const a = T.sample(r.r.mid, r.c, L * .35), b = T.sample(r.r.mid, r.c, L * .65); let t = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (t > Math.PI / 2) t -= Math.PI; if (t < -Math.PI / 2) t += Math.PI;
      const q = {name: r.r.name, p, t, L}; put.push(q); this.names.push(q);
    }
  }
  // Which streets on or above the ground run under a bridge: under = Map(street, [{line, half: half the width of the bridge, ends: the junctions that both share}]). Vehicles look faint there.
  covers(net) {
    this.under = new Map(); const up = this.roads.filter(x => x.r.level > 0); if (!up.length) return;
    for (const {r} of this.roads) if (!(r.level < 0)) for (const q of up) {
      const a = r.box, b = q.r.box; if (q.r.level <= (r.level || 0) || a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) continue;
      const o = {line: q.r.mid, half: q.w / 2, ends: [r.a, r.b].filter(n => n === q.r.a || n === q.r.b).map(n => [net.nodes[n].x, net.nodes[n].y])}, c = T.lengths(r.mid); let hit = false;
      for (let s = 0; s < c[c.length - 1] && !hit; s += 3) hit = this.covered(T.sample(r.mid, c, s), [o]);
      if (hit) { if (!this.under.has(r)) this.under.set(r, []); this.under.get(r).push(o); }
    }
  }
  covered(p, list) { return list.some(o => o.ends.every(e => T.dist(e, p) > 20) && T.project(p, o.line).d < o.half); }
  // The number of the level on every bridge and tunnel, such as +1 or −2.
  levelBadges(g) {
    const z = this.cam.z, put = []; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${11 / z}px Overpass, Arial`;
    for (const {r} of this.roads) if (r.level && r.id >= 0 && this.sees(r.box)) {
      const c = T.lengths(r.mid), L = c[c.length - 1]; if (L * z < 40) continue;
      const p = T.sample(r.mid, c, L * (L * z < 150 ? .5 : .2)), w = 22 / z, h = 15 / z; if (put.some(q => T.dist(q, p) < w * 1.1)) continue; put.push(p); g.fillStyle = r.level > 0 ? '#00539f' : '#4b3a78'; g.beginPath(); g.roundRect(p[0] - w / 2, p[1] - h / 2, w, h, 4 / z); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1 / z; g.stroke();
      g.fillStyle = '#fff'; g.fillText(T.signed(r.level), p[0], p[1] + .5 / z);
    }
  }
  // Where signs stand: {kind, v, p: the place beside the road, road or node: what a click on it opens, rank: lower ones win when space is short}.
  posts(net) {
    const out = [], on = (a, b) => b.name === a.name && b.name && a.root !== undefined;
    for (const l of net.links) {
      const r = l.road; if (r.id < 0 || r.level < 0) continue;
      const k = l.lanes[0], n = net.nodes[l.to], from = net.nodes[l.from], beside = (s, d) => { const q = T.sample(k.pts, k.cum, s), e = T.unit(q, T.sample(k.pts, k.cum, s + 1)), o = (W / 2 + d) * net.side; return [q[0] - e[1] * o, q[1] + e[0] * o]; };
      const before = l.into.filter(o => on(o.road, r)), one = !r.lanes[1 - l.dir];
      if ((!from.widen || from.pass) && !before.some(o => net.lastKmh(o) === r.kmh) && !(l.zones?.[0].pos < 12)) out.push({kind: 'kmh', v: r.kmh, p: beside(Math.min(6, k.len / 3), 2), road: r.id, rank: before.length ? 0 : 2});
      for (const z of l.zones || []) if (z.k >= 0) out.push({kind: 'kmh', v: z.kmh, p: beside(Math.min(z.pos, k.len - 1.1), 2), road: r.id, rank: -1, post: {kind: 'limit', i: r.id, d: l.dir, k: z.k}});      // along the street
      if (r.noLorry && (!from.widen || from.pass) && !before.some(o => o.road.noLorry)) out.push({kind: 'lorry', p: beside(Math.min(12, k.len / 2), 2), road: r.id, rank: 0});
      if (l.only && !l.into.some(o => on(o.road, r) && o.only)) out.push({kind: 'buses', p: beside(Math.min(2, k.len / 3), 2), road: r.id, rank: -1});
      if (n.gate || n.widen || n.end) continue;
      if (one && !l.out.some(o => on(o.road, r) && !o.road.lanes[1 - o.dir])) out.push({kind: 'entry', p: beside(k.len - 1, 2), road: r.id, rank: 3});
      if (l.phase < 0 && !n.ringNode && !n.dome) { const set = l.sign !== 'auto', kind = set ? l.sign : net.givesWay(l) ? 'yield' : null; if (kind) out.push({kind, p: beside(k.len - 3, 2), node: n.origin, rank: set ? 0 : 4}); }
      if (l.phase < 0 && (n.ringNode || n.dome)) out.push({kind: 'yield', p: beside(k.len - 3, 2), node: n.origin, rank: 4});
    }
    return out.sort((a, b) => a.rank - b.rank);
  }
  // Where the speed bumps are: {p: the middle, d: the way the street runs there, w: its width, post: which one of the street}.
  humps(net) {
    return net.roads.flatMap(r => r.bumps.map((m, k) => {
      const P = net.lineOf(r.id), c = T.lengths(P), L = c[c.length - 1]; if (r.span && (m < r.span[0] || m >= L - r.span[1])) return null;
      const s = Math.min(m, L - 1), p = T.sample(P, c, s); return {p, d: T.unit(p, T.sample(P, c, s + 1)), w: (r.lanes[0] + r.lanes[1]) * W, level: r.level, post: {kind: 'bump', i: r.id, k}};
    }).filter(Boolean));
  }
  bump(g, {p, d, w}, fill, mark) {
    g.save(); g.transform(d[0], d[1], -d[1], d[0], p[0], p[1]); g.fillStyle = fill; g.fillRect(-1.3, -w / 2, 2.6, w); g.fillStyle = mark; g.beginPath();
    for (let y = -w / 2 + .4; y < w / 2 - .5; y += 1.6) { g.moveTo(-1.1, y); g.lineTo(-1.1, y + 1); g.lineTo(-.1, y + .5); g.moveTo(1.1, y); g.lineTo(1.1, y + 1); g.lineTo(.1, y + .5); } g.fill(); g.restore();
  }
  // A crossing for people on foot: bars across the whole street, or two rows of dots where a school guard works. walkers() adds the lights, if it has any. mark: the colour of the bars. ground: what lies under them.
  walk(g, {p, d, w, kind}, mark, ground) {
    g.save(); g.transform(d[0], d[1], -d[1], d[0], p[0], p[1]); if (ground) { g.fillStyle = ground; g.fillRect(-1.9, -w / 2, 3.8, w); } g.fillStyle = mark; const n = Math.max(2, Math.round(w / 1.1)), b = w / n;
    for (let i = 0; i < n; i++) if (kind === 'guard') { g.fillRect(-1.6, -w / 2 + (i + .25) * b, .55, b / 2); g.fillRect(1.05, -w / 2 + (i + .25) * b, .55, b / 2); } else g.fillRect(-1.5, -w / 2 + (i + .25) * b, 3, b / 2); g.restore();
  }
  // People on foot: list = [{side, y, go}], see Sim._walk. They walk across a street w wide at p, where d is the way the street runs.
  people(g, p, d, w, list) {
    const r = Math.max(.42, 1.6 / this.cam.z);
    list.forEach(f => {
      const s = (w / 2 + .8 - (f.go || 0)) * (f.side ? 1 : -1), y = f.y * (f.go === null ? 1.7 : 1.1), x = p[0] + d[0] * y - d[1] * s, v = p[1] + d[1] * y + d[0] * s;
      g.beginPath(); g.arc(x, v, r, 0, 7); g.fillStyle = ['#ffd166', '#7bdff2', '#f7aef8', '#b8f2a0'][Math.floor((f.y + 1) * 20) % 4]; g.fill(); g.lineWidth = r * .4; g.strokeStyle = '#14181c'; g.stroke();
    });
  }
  // A school guard in yellow with a round stop sign: in the middle of the street while children cross, otherwise at the kerb.
  guard(g, w) {
    const out = w.live.phase > 1, s = out ? 0 : w.w / 2 + 1, y = out ? 0 : 2.4, x = w.p[0] + w.d[0] * y - w.d[1] * s, v = w.p[1] + w.d[1] * y + w.d[0] * s, r = Math.max(.6, 2.2 / this.cam.z), dot = (a, b, k, fill, edge) => { g.beginPath(); g.arc(a, b, k, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = r * .35; g.strokeStyle = edge; g.stroke(); };
    dot(x, v, r, '#e6ff00', '#14181c'); dot(x + r * 1.3, v - r * 1.3, r * .9, '#e02020', '#fff');
  }
  // The lights and the people at crossings, and the people at junctions while the lights have a step in which every street waits.
  walkers(g, net, schoolTime) {
    const z = this.cam.z, a = this.rect, in_ = p => p[0] > a[0] && p[0] < a[2] && p[1] > a[1] && p[1] < a[3];
    for (const q of this.walks) if (q.level >= 0 && in_(q.p)) {
      const w = q.walk; if (!w.kind) { g.strokeStyle = ['#ff3b30', '#ffb300', '#35d45c'][net.walkLight(w)]; g.lineWidth = Math.max(.9, 3 / z);
      for (const l of w.road.lanes.map((n, d) => n && net.along(w.road.id, d).find(l => l.road === w.road))) if (l) { const at = l.walks.find(x => x.walk === w).at, A = l.lanes.map((k, i) => T.sample(k.pts, k.cum, Math.max(0, at[i] - 2.6))), e = l.dir ? [-w.d[0], -w.d[1]] : w.d, h = 1.3 * net.side, B = A[A.length - 1]; g.beginPath(); g.moveTo(A[0][0] - e[1] * h, A[0][1] + e[0] * h); g.lineTo(B[0] + e[1] * h, B[1] - e[0] * h); g.stroke(); } }
      if (z > 2) this.people(g, w.p, w.d, w.w, w.live.folk);
      if (w.kind === 'guard' && (schoolTime || w.live.folk.length)) this.guard(g, w);
    }
    if (z > 2) for (const {n} of this.areas) if (n.steps?.length && !net.rings[n.id] && !Object.keys(n.steps[n.now]).length && this.sees(n.box) && n.in.every(l => l.phase >= 0))
      for (const m of n.mouths) this.people(g, [m.p[0] - m.d[0] * 1.5, m.p[1] - m.d[1] * 1.5], m.d, m.h * 2, [0, 1, 2, 3].map(i => ({side: i % 2, y: Math.sin(n.id * 7 + i * 2.3), go: Math.max(0, n.clock * T.PACE - i * .5)})).filter(f => f.go < m.h * 2 + 1.6));
  }
  // The speed sign, bump or crossing under the pointer that somebody put there, or null.
  postAt(x, y) { const q = this.signAt(x, y); if (q) return q.post || null; if (this.cam.z < 1.5) return null; const p = this.world(x, y), b = [...this.bumps || [], ...this.walks || []].find(b => { const u = p[0] - b.p[0], v = p[1] - b.p[1]; return Math.abs(u * b.d[0] + v * b.d[1]) < Math.max(b.walk ? 2.2 : 1.8, 9 / this.cam.z) && Math.abs(v * b.d[0] - u * b.d[1]) < b.w / 2; }); return b ? b.post : null; }
  // A sign or bump being placed, moved or chosen, with the stretch of street that the sign counts for. G is made by ghostOf in app.js.
  ghost(g, G) {
    if (G.line) { g.lineCap = 'butt'; g.strokeStyle = '#1677e0'; g.globalAlpha = .45; g.lineWidth = G.wide; g.stroke(line(G.line)); g.globalAlpha = 1; }
    if (G.walk) { this.walk(g, G.walk, '#fff', '#1677e0'); return; }
    if (G.bump) { this.bump(g, G.bump, '#1677e0', '#fff'); return; }
    const R = T.clamp(this.cam.z * 2.6, 11, 17), p = this.screen(G.p), im = this.picture('kmh', G.v); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.beginPath(); g.arc(p[0], p[1], R * 1.35, 0, 7); g.fillStyle = '#1677e0'; g.fill(); if (im.complete && im.naturalWidth) g.drawImage(im, p[0] - R, p[1] - R, R * 2, R * 2); this.apply(g);
  }
  // Draws the signs that fit, in pixels, and remembers where they are for signAt.
  drawSigns(g) {
    this.seen = []; const z = this.cam.z, a = this.rect; if (z < 1 || !T.signs) return;
    const R = T.clamp(z * 2.6, 9, 15), far = R * 2 + 6; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const q of this.signs) {
      if (q.p[0] < a[0] || q.p[0] > a[2] || q.p[1] < a[1] || q.p[1] > a[3] || z < 2.2 && q.rank > 2) continue;
      const p = this.screen(q.p); if (this.seen.some(o => Math.abs(o.x - p[0]) < far && Math.abs(o.y - p[1]) < far || q.rank && o.q.kind === q.kind && o.q.v === q.v && q.kind === 'kmh' && Math.hypot(o.x - p[0], o.y - p[1]) < 130)) continue;
      const im = this.picture(q.kind, q.v); if (im.complete && im.naturalWidth) g.drawImage(im, p[0] - R, p[1] - R, R * 2, R * 2);
      this.seen.push({x: p[0], y: p[1], q});
    }
    this.apply(g);
  }
  // A sign as a picture, made once. The drawings are in app.js, where the menu uses them too.
  picture(kind, v) {
    const code = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 40 40" font-family="Arial, sans-serif">${T.signs[kind](v)}</svg>`, all = this.pictures || (this.pictures = new Map());
    if (!all.has(code)) { const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(code); all.set(code, im); } return all.get(code);
  }
  signAt(x, y) { return (this.seen || []).find(o => Math.hypot(o.x - x, o.y - y) < 14)?.q || null; }
  main(r) { return /^(motorway|trunk|primary|secondary)/.test(r.cls || ''); }
  // Is any part of this frame on the screen? look() works out what part of the map the screen shows.
  sees(b) { const v = this.rect; return b[2] > v[0] && b[0] < v[2] && b[3] > v[1] && b[1] < v[3]; }
  look() { const a = this.world(-20, -20), b = this.world(this.w + 20, this.h + 20); this.rect = [a[0], a[1], b[0], b[1]]; }
  get city() { return !!this.level.big && this.cam.z < .45; }     // so far out that single vehicles are too small to see
  // The outline of a junction: along the mouths of its streets, with curved corners in between.
  junction(n) {
    const q = new Path2D(), M = n.mouths.map(m => ({...m, l: [m.p[0] + m.d[1] * m.h, m.p[1] - m.d[0] * m.h], r: [m.p[0] - m.d[1] * m.h, m.p[1] + m.d[0] * m.h]}));
    M.forEach((m, i) => {
      if (i) q.lineTo(...m.l); else q.moveTo(...m.l);
      q.lineTo(...m.r);
      const o = M[(i + 1) % M.length], x = m.d[0] * o.d[1] - m.d[1] * o.d[0], mid = [(m.r[0] + o.l[0]) / 2, (m.r[1] + o.l[1]) / 2];
      let c = mid;
      if (Math.abs(x) > .15) {
        const s = ((o.l[0] - m.r[0]) * o.d[1] - (o.l[1] - m.r[1]) * o.d[0]) / x, u = [m.r[0] + m.d[0] * s, m.r[1] + m.d[1] * s];
        if (s <= .5 && s > -30 && T.dist(u, mid) < 22) c = u;
      }
      q.quadraticCurveTo(c[0], c[1], o.l[0], o.l[1]);
    });
    q.closePath(); return q;
  }
  // From here on, draw in metres instead of pixels.
  apply(g) { const c = this.cam, k = c.z * this.dpr; g.setTransform(k, 0, 0, k, (this.w / 2 - c.x * c.z) * this.dpr, (this.h / 2 - c.y * c.z) * this.dpr); }
  // Draws the map, from the bottom up: land, water, parks, buildings, hills, then streets by level (the deepest tunnel first, the highest bridge last), then places and roundabouts.
  ground() {
    const g = this.g, K = this.tints, z = this.cam.z, s = this.level.size, net = this.net;
    const t0 = performance.now(), cv = this.cv[0]; this.look();
    this.K = K; this.dirty = false; this.shot = {...this.cam}; cv.style.transform = '';
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = K.ground; g.fillRect(0, 0, this.cv[0].width, this.cv[0].height);
    this.apply(g); g.lineJoin = 'round'; g.lineCap = 'butt';
    g.save(); g.beginPath(); g.rect(s[0], s[1], s[2] - s[0], s[3] - s[1]); g.clip();
    g.globalAlpha = .62; for (const u in this.zones) { g.fillStyle = K[u] || K.other; g.fill(this.zones[u]); } g.globalAlpha = 1;
    g.fillStyle = K.water; g.fill(this.water); g.fillStyle = K.park; g.fill(this.park);
    g.fillStyle = K.lot; g.fill(this.lots); g.strokeStyle = T.WHY.parking.color; g.lineWidth = Math.max(.6, 1 / z); g.stroke(this.lots);
    g.strokeStyle = K.path; g.lineWidth = 3.5; g.stroke(this.paths); g.strokeStyle = K.side; g.lineWidth = 5; g.stroke(this.sides);
    for (const u in this.shapes) { g.fillStyle = K[u] || K.other; g.fill(this.shapes[u]); g.strokeStyle = `rgba(0,0,0,${K.edge})`; g.lineWidth = .5; g.stroke(this.shapes[u]); }
    if (this.relief && this.hilly !== false) { const r = this.relief; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.globalAlpha = K.relief; g.drawImage(r.cv, r.x, r.y, r.w, r.h); g.globalAlpha = 1; }
    if (this.city) for (const [i, w, col] of [[2, 1.4, K.tunnel], [1, z > .2 ? 1.8 : 1.1, K.road], [0, z > .2 ? 4.4 : 3, K.pavement], [0, z > .2 ? 3 : 2, K.kerb]]) { g.lineWidth = w / z; g.strokeStyle = col; g.stroke(this.far[i]); }
    else for (const lv of this.levels) {
      const R = this.roads.filter(x => x.r.level === lv && this.sees(x.r.box)), A = this.areas.filter(a => a.level === lv && this.sees(a.n.box));
      if (lv > 0) { g.save(); g.translate(1 + lv * .6, 1 + lv * .6); g.strokeStyle = '#00000038'; for (const x of R) { g.lineWidth = x.w + 2.6; g.stroke(x.shade); } g.restore(); }      // a bridge throws a shadow, the higher the longer
      for (const [grow, col] of [[lv < 0 ? 0 : lv ? 1.3 : 2.4, K.pavement], [.5, K.kerb], [0, lv < 0 ? K.tunnel : K.road]]) {
        g.strokeStyle = g.fillStyle = col;
        if (grow) { g.lineWidth = grow * 2; for (const a of A) { g.stroke(a.path); g.fill(a.path); if (a.disc) { g.stroke(a.disc); g.fill(a.disc); } } }
        for (const x of R) { g.lineWidth = x.w + grow * 2; g.stroke(x.path); }
        if (!grow) for (const a of A) { if (a.disc) g.fill(a.disc); g.fill(a.path); g.lineWidth = .4; g.stroke(a.path); }
      }
      if (z > .9) this.markings(g, K, lv);
    }
    if (z > 2 && this.level.targets) for (const [k, x, y] of this.level.targets) if (x > this.rect[0] && x < this.rect[2] && y > this.rect[1] && y < this.rect[3]) { g.beginPath(); g.arc(x, y, Math.max(1.1, 3.2 / z), 0, 7); g.fillStyle = T.WHY[k].color; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = Math.max(.25, 1 / z); g.stroke(); }
    if (z > 1.1) this.levelBadges(g);
    if (!this.city) for (const n of this.level.ends || []) this.deadEnd(g, n, K);
    if (!this.city) for (const n of this.level.parks || []) this.carPark(g, n, K);
    if (z > .9) for (const b of this.bumps) if (b.level >= 0) this.bump(g, b, '#2b2f38', '#f2b705');
    if (z > .9) for (const q of this.walks) if (q.level >= 0) this.walk(g, q, '#f4f4f0', K.road);
    if (!this.city) for (const {n} of this.areas) if (n.dome && this.sees(n.box)) this.dome(g, n, K);
    if (!this.city) for (const id in net.rings) if (!net.rings[id].loop) {
      const r = net.rings[id], q = r.r - r.half;
      g.beginPath(); g.arc(r.x, r.y, q - .4, 0, 7); g.fillStyle = K.park; g.fill(); g.lineWidth = .8; g.strokeStyle = K.mark; g.stroke();
      g.beginPath(); g.arc(r.x, r.y, q * .4, 0, 7); g.fillStyle = K.island; g.fill();
    }
    g.restore();
    for (const q of [...this.free, ...this.gaps]) { g.fillStyle = K.zone; g.fillRect(q.b[0], q.b[1], q.b[2] - q.b[0], q.b[3] - q.b[1]); g.strokeStyle = K.zoneEdge; g.lineWidth = 2 / z; g.strokeRect(q.b[0], q.b[1], q.b[2] - q.b[0], q.b[3] - q.b[1]); }
    this.cost = performance.now() - t0;
  }
  // where a drawn road just ends: the kerb and the pavement run round the end
  deadEnd(g, id, K) {
    const r = this.net.roads.find(r => r.a === id || r.b === id); if (!r || !this.sees(r.box)) return;
    const q = r.a === id ? r.mid.slice().reverse() : r.mid, p = q[q.length - 1], c = T.lengths(q), d = T.unit(T.sample(q, c, c[c.length - 1] - 2), p), h = (r.lanes[0] + r.lanes[1]) * W / 2;
    g.save(); g.transform(d[0], d[1], -d[1], d[0], p[0], p[1]); g.fillStyle = K.pavement; g.fillRect(0, -h - 2.4, 2.9, 2 * h + 4.8); g.fillStyle = K.kerb; g.fillRect(-.1, -h - .5, .6, 2 * h + 1); g.restore();
  }
  // the car park at the end of a drawn road: a paved square with bays and a P
  carPark(g, id, K) {
    const r = this.level.roads.find(r => !r.gone && (r.a === id || r.b === id)), n = this.level.nodes[id]; if (!r) return;
    const q = r.a === id ? r.pts : r.pts.slice().reverse(), d = T.unit(T.sample(q, T.lengths(q), 8), [n.x, n.y]), at = (f, s) => [n.x + d[0] * f - d[1] * s, n.y + d[1] * f + d[0] * s], box = e => line([at(-4 - e, -11 - e), at(14 + e, -11 - e), at(14 + e, 11 + e), at(-4 - e, 11 + e)], true);
    g.fillStyle = K.pavement; g.fill(box(2)); g.fillStyle = K.road; g.fill(box(0));
    g.strokeStyle = K.mark; g.lineWidth = .25; const bays = new Path2D(); for (let s = -11; s <= 11; s += 2.75) add(bays, [at(9, s), at(14, s)]); g.stroke(bays);
    const c = at(3, 0); g.fillStyle = '#00539f'; g.fillRect(c[0] - 3.4, c[1] - 3.4, 6.8, 6.8); g.fillStyle = '#fff'; g.font = '800 6px Overpass, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', c[0], c[1] + .4);
  }
  // the painted circle of a mini roundabout, with three arrows round it
  dome(g, n, K) {
    g.beginPath(); g.arc(n.x, n.y, n.dome, 0, 7); g.fillStyle = '#f4f4f0'; g.fill();
    if (this.cam.z < 2) return;
    const dir = this.net.side < 0 ? 1 : -1, r = n.dome + .75; g.strokeStyle = K.mark; g.lineWidth = .3; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3, b = a + dir * 1.25, p = t => [n.x + r * Math.cos(t), n.y + r * Math.sin(t)], tip = p(b), d = [-Math.sin(b) * dir, Math.cos(b) * dir];
      g.beginPath(); g.arc(n.x, n.y, r, a, b, dir < 0); g.stroke();
      g.stroke(line([[tip[0] - d[0] * .7 - d[1] * .5, tip[1] - d[1] * .7 + d[0] * .5], tip, [tip[0] - d[0] * .7 + d[1] * .5, tip[1] - d[1] * .7 - d[0] * .5]]));
    }
    g.lineCap = 'butt';
  }
  // Signs on the car parks of the map and on drawn ones: a P, and for a type other than general its picture in its colour. In pixels, so they stay readable.
  // L: [{use, p: [x, y], size: metres across, sel, lot: its number on the map}]. The ones drawn are kept for lotAt.
  badges(g, L) {
    const z = this.cam.z, R = 11; this.shown = []; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
    for (const o of L) {
      if (!o.sel && o.size * z < 34) continue;
      const p = this.screen(o.p), pic = o.use !== 'general', w = pic ? 2 * R : R; if (p[0] < -30 || p[1] < -30 || p[0] > this.w + 30 || p[1] > this.h + 30 || this.shown.some(q => Math.abs(q.x - p[0]) < 48 && Math.abs(q.y - p[1]) < 26)) continue;
      const box = (x, k, col) => { g.fillStyle = col; g.fillRect(x, p[1] - R, k, 2 * R); };
      g.fillStyle = o.sel ? '#f2b705' : '#fff'; g.beginPath(); g.roundRect(p[0] - w - 2.5, p[1] - R - 2.5, 2 * w + 5, 2 * R + 5, 4); g.fill(); box(p[0] - w, 2 * R, '#00539f');
      g.fillStyle = '#fff'; g.font = '800 17px Overpass, Arial, sans-serif'; g.fillText('P', p[0] - w + R, p[1] + 1);
      if (pic) { box(p[0], 2 * R, T.WHY[T.LOTS[o.use].why].color); g.save(); g.translate(p[0] + 2, p[1] - 9); g.scale(.75, .75); g.strokeStyle = '#14181c'; g.lineWidth = 2.6; g.stroke(new Path2D(T.pictures[o.use])); g.restore(); }
      this.shown.push({x: p[0], y: p[1], w, lot: o.lot});
    }
    this.apply(g);
  }
  // The car park of the map whose sign is under the pointer, or undefined.
  lotAt(x, y) { return (this.shown || []).find(o => o.lot !== undefined && Math.abs(o.x - x) < o.w + 4 && Math.abs(o.y - y) < 15)?.lot; }
  // Names of districts and streets. They are drawn in pixels, so that they stay readable at every zoom.
  labels(g) {
    const z = this.cam.z;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.level.places && z < 1.6) {
      const put = []; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const p of this.level.places) {
        if (p.k < 2 && z < .2) continue;
        const s = this.screen([p.x, p.y]), size = p.k > 2 ? 19 : p.k > 1 ? 15 : 13; if (s[0] < 0 || s[1] < 0 || s[0] > this.w || s[1] > this.h) continue;
        g.font = `${p.k > 1 ? 700 : 600} ${size}px Overpass, Arial, sans-serif`; const w = g.measureText(p.name).width / 2 + 8;
        if (put.some(q => Math.abs(q[0] - s[0]) < q[2] + w && Math.abs(q[1] - s[1]) < 24)) continue;
        put.push([s[0], s[1], w]); g.lineWidth = 4; g.strokeStyle = this.tints.glow; g.strokeText(p.name, s[0], s[1]); g.fillStyle = this.tints.place; g.fillText(p.name, s[0], s[1]);
      }
    }
    if (z > 1.1) {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const size = T.clamp(z * 4.2, 13, 17); g.font = `600 ${size}px Overpass, Arial, sans-serif`; g.lineWidth = 4;
      for (const n of this.names) {
        if (n.w === undefined || n.size !== size) { n.w = g.measureText(T.named(n.name)).width; n.size = size; }
        const p = this.screen(n.p);
        if (n.w > n.L * z - 6 || p[0] < -90 || p[1] < -90 || p[0] > this.w + 90 || p[1] > this.h + 90) continue;
        g.save(); g.translate(p[0], p[1]); g.rotate(n.t); g.strokeStyle = this.tints.streetEdge; const text = T.named(n.name); g.strokeText(text, 0, 1); g.fillStyle = '#fff'; g.fillText(text, 0, 1); g.restore();
      }
    }
  }
  // Lane lines, bus lanes, stop and give-way lines and lane arrows. All of one kind go into one path, which is much faster to draw.
  markings(g, K, lv) {
    const net = this.net, dash = new Path2D(), solid = new Path2D(), stop = new Path2D(), give = new Path2D(), arrows = new Path2D(), bus = new Path2D();
    for (const l of net.links) if (l.level === lv && this.sees(l.road.box)) {
      const r = l.road, one = !r.lanes[0] || !r.lanes[1], n = net.nodes[l.to];
      l.lanes.forEach((k, i) => {
        if (i === l.n - 1 && (one || l.dir)) return;
        add(i === l.n - 1 ? solid : dash, T.offsetLine(k.pts, -net.side * W / 2));
      });
      if (l.only) for (const k of l.lanes) add(bus, k.pts); else if (l.bus) add(bus, l.lanes[0].pts);
      if (!n.gate && r.id >= 0) {
        const a = l.lanes[0], b = l.lanes[l.n - 1], e = l.end, h = W / 2 - .2, s = net.side;
        const p = a.pts[a.pts.length - 1], q = b.pts[b.pts.length - 1];
        const across = (p, q) => [[p[0] - e[1] * h * s, p[1] + e[0] * h * s], [q[0] + e[1] * h * s, q[1] - e[0] * h * s]];
        if (l.phase >= 0 || l.sign === 'stop') add(stop, across(p, q)); else if (n.ringNode || n.dome) add(give, across(p, q));
        else l.lanes.forEach((k, i) => { if (net.givesWay(l, i)) { const u = k.pts[k.pts.length - 1]; add(give, across(u, u)); } });      // only the lanes that meet somebody
        if ((l.goes || (l.n > 1 || l.masks) && !n.ringNode) && l.length > 18 && this.cam.z > 1.6 && !n.widen) l.lanes.forEach((k, i) => this.arrow(arrows, T.sample(k.pts, k.cum, k.len - 5), l.end, l.shown[i]));
      }
      if (one && r.id >= 0 && l.length > 30) l.lanes.forEach(k => { const p = T.sample(k.pts, k.cum, k.len / 2), q = T.sample(k.pts, k.cum, k.len / 2 + 1); this.arrow(arrows, p, T.unit(p, q), 2); });
    }
    g.strokeStyle = K.pavement; g.lineWidth = .9; for (const x of this.roads) if (x.r.split && x.r.level === lv && x.r.lanes[0] && x.r.lanes[1] && this.sees(x.r.box)) g.stroke(line(T.offsetLine(x.r.mid, (x.r.lanes[1] - x.r.lanes[0]) * W / 2 * -net.side)));
    g.strokeStyle = '#d0142e66'; g.lineWidth = W - .5; g.stroke(bus);
    g.strokeStyle = K.mark; g.lineWidth = .28; g.stroke(solid); g.setLineDash([3, 4]); g.stroke(dash); g.setLineDash([]);
    g.lineWidth = .7; g.stroke(stop); g.lineWidth = .5; g.setLineDash([.7, .5]); g.stroke(give); g.setLineDash([]);
    g.lineWidth = .3; g.stroke(arrows);
  }
  // Lights of an approach where turns have a green of their own: every lane shows one for each way it leads, in the order the driver sees them.
  turnLights(g, l, w, dye) {
    const net = this.net, e = l.end;
    l.lanes.forEach((k, i) => {
      const P = k.pts[k.pts.length - 1], ways = new Map();
      for (const b of l.out) if (l.lanesTo.get(b)?.includes(i)) { const t = net.screenAngle(l, b), key = l.green.get(b).join() + net.heading(l, b), q = ways.get(key) || {t, n: 0, s: net.light(l, b)}; q.t += (t - q.t) / ++q.n; ways.set(key, q); }
      const list = [...ways.values()].sort((a, b) => a.t - b.t), wide = (W - .5) / list.length, at = (f, s) => [P[0] + e[0] * f - e[1] * s, P[1] + e[1] * f + e[0] * s];
      list.forEach(({t, s}, j) => {
        const c = (j - (list.length - 1) / 2) * wide; g.strokeStyle = dye[s]; g.lineWidth = w; g.beginPath(); g.moveTo(...at(0, c - wide / 2 + .1)); g.lineTo(...at(0, c + wide / 2 - .1)); g.stroke();
        if (this.cam.z > 5) { const a = T.clamp(t, -1.2, 1.2); g.lineWidth = .4; g.beginPath(); g.moveTo(...at(.9, c)); g.lineTo(...at(.9 + 1.9 * Math.cos(a), c + 1.9 * Math.sin(a))); g.stroke(); }      // a stroke that leans the way it is for
      });
    });
  }
  // One lane arrow at p in direction d. mask as in sim.js: 1 left, 2 straight, 4 right.
  arrow(q, p, d, mask) {
    const at = (f, s) => [p[0] + d[0] * f - d[1] * s, p[1] + d[1] * f + d[0] * s];
    add(q, [at(-2.4, 0), at(mask & 2 ? 2.2 : .2, 0)]);
    if (mask & 2) add(q, [at(1.2, -.6), at(2.2, 0), at(1.2, .6)]);
    for (const [bit, s] of [[1, -1], [4, 1]]) if (mask & bit) { add(q, [at(.2, 0), at(.2, s * 1.2)]); add(q, [at(.8, s * .7), at(.2, s * 1.25), at(-.4, s * .7)]); }
  }
  // Draws everything that moves. ahead: seconds since the last step of the simulation. extra: what app.js wants shown, such as the
  // selected vehicle (car), its way (route), drawn areas, lane connections (joins) or the result of a test by street (delta).
  frame(sim, ahead, extra) {
    if (this.dirty) {
      const a = this.shot, c = this.cam;                         // a drawing that takes long is only shifted while the map moves
      if (a && this.cost > 12 && performance.now() - this.touched < 120) this.cv[0].style.transform = `translate(${(a.x - c.x) * c.z}px,${(a.y - c.y) * c.z}px) scale(${c.z / a.z})`;
      else this.ground();
    }
    this.look();
    const g = this.l, z = this.cam.z, net = this.net;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv[1].width, this.cv[1].height); this.apply(g);
    g.lineCap = 'butt'; g.lineJoin = 'round';
    if (extra.place) this.place(g, extra.place);
    if (extra.delta) {
      for (const x of this.roads) { const d = extra.delta[x.r.root] || 0; if (Math.abs(d) < .3) continue; g.strokeStyle = d > 0 ? '#e0261d' : '#1677e0'; g.globalAlpha = T.clamp(.35 + Math.abs(d) / 6, 0, .9); g.lineWidth = Math.max(x.w, 3 / z); g.stroke(x.path); }
      g.globalAlpha = 1;
    } else if (this.city) {
      const t = performance.now();
      if (!this.slow || t - this.slow.t > 500) {                 // slow and jammed streets, looked up twice a second
        this.slow = {t, p: [new Path2D(), new Path2D()]};
        const at = new Map(); for (const l of net.links) if (!net.nodes[l.to].gate) { const o = net.nodes[l.to].origin; at.set(o, (at.get(o) || 0) + l.loss); }
        this.slow.at = [...at].filter(x => x[1] > 4).map(([n, v]) => [this.level.nodes[n], v]);
        for (const l of net.links) if (l.count && l.road.id >= 0) { const k = l.loss / Math.max(l.length * l.n, 25) * 9; if (k > .3 && l.loss > .9) add(this.slow.p[k > .75 ? 1 : 0], l.road.mid); }
      }
      this.slow.p.forEach((p, i) => { g.strokeStyle = ['#f08a00', '#d3201a'][i]; g.lineWidth = (z > .2 ? 4 : 3) / z; g.stroke(p); });
      for (const [n, v] of this.slow.at) { g.beginPath(); g.arc(n.x, n.y, (2.5 + Math.min(v, 25) * .3) / z, 0, 7); g.fillStyle = v > 9 ? '#d3201a' : '#f08a00'; g.fill(); g.lineWidth = 1.2 / z; g.strokeStyle = '#fff'; g.stroke(); }
    } else for (const l of net.links) if (l.loss > 1.2 && this.sees(l.road.box)) {
      const k = T.clamp((l.loss / Math.max(l.length * l.n, 12) * 9 - .35) / .9, 0, 1);
      if (k <= 0) continue;
      g.strokeStyle = `rgba(${215 + 15 * k},${Math.round(120 - 90 * k)},20,${.3 + .4 * k})`; g.lineWidth = W - .3;
      for (const p of l.lanes) { g.beginPath(); p.pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke(); }
    }
    if (extra.areas) this.outlines(g, extra.areas, extra.pen);
    if (extra.lots) this.badges(g, extra.lots);
    if (extra.route) this.route(g, extra.route);
    this.marks(g, extra); this.labels(g); this.apply(g); if (extra.joins) this.curves(g, extra.joins); if (extra.ways) this.ways(g, extra.ways);
    const a = this.rect.slice(0, 2), b = this.rect.slice(2), big = Math.max(1, 1.5 / z);
    if (!this.city) for (const l of net.links) {
      if (!this.sees(l.road.box)) continue;
      const dim = l.level < 0 ? .45 : 1, over = this.under.get(l.road);
      for (const k of l.lanes) for (const c of k.cars) {
        const [x, y, t] = sim.pose(c, c.frozen ? 0 : c.v * ahead);
        if (x < a[0] || y < a[1] || x > b[0] || y > b[1]) continue;
        g.globalAlpha = over && this.covered([x, y], over) ? .2 : dim;
        const cos = Math.cos(t), sin = Math.sin(t), L = c.length, H = c.width * big; g.save(); g.transform(cos, sin, -sin, cos, x, y);
        g.fillStyle = extra.dye && c.why ? T.WHY[c.why].color : c.color; g.fillRect(-L / 2, -H / 2, L, H);
        if (z > 1.5) { g.fillStyle = '#23262e'; g.fillRect(L / 2 - (L < 6 ? 2.3 : 1.4), -H / 2 + .2, L < 6 ? 1.1 : .8, H - .4); }
        if (c.frozen && Math.floor(sim.now * 2) % 2) { g.strokeStyle = '#ff9d00'; g.lineWidth = Math.max(.8, 3 / z); g.strokeRect(-L / 2 - .6, -H / 2 - .6, L + 1.2, H + 1.2); }
        if (c === extra.car) { g.strokeStyle = '#fff'; g.lineWidth = Math.max(.5, 3 / z); g.strokeRect(-L / 2 - .6, -H / 2 - .6, L + 1.2, H + 1.2); }
        if (c.line && z > 4) { g.fillStyle = '#fff'; g.font = '800 2px Overpass, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; if (cos < 0) g.rotate(Math.PI); g.fillText(c.line.ref, 0, .15); }
        g.restore();
      }
    }
    if (z > 1.3) {                                               // somebody got where they were going
      const now = performance.now();
      for (const q of sim.arrived) { const k = (now - (q.seen || (q.seen = now))) / 1100; if (k > 1) continue; const r = Math.max(2, 7 / z); g.globalAlpha = 1 - k * k; g.beginPath(); g.arc(q.x, q.y - k * r * 1.6, r, 0, 7); g.fillStyle = T.WHY[q.why].color; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = r * .22; g.stroke(); }
    }
    g.globalAlpha = 1;
    if (z > .7) for (const l of net.links) if (l.phase >= 0 && this.sees(l.road.box)) {
      const w = Math.max(.9, 3 / z), dye = ['#ff3b30', '#ffb300', '#35d45c']; g.lineWidth = w;
      if (l.turnLights && z > 2) { this.turnLights(g, l, w, dye); continue; }
      const s = net.light(l, l.road.ring !== undefined && l.road.id < 0 ? l.out.find(b => b.road.ring !== undefined) : undefined); g.strokeStyle = dye[s];
      const p = l.lanes[0].pts, q = l.lanes[l.n - 1].pts, A = p[p.length - 1], B = q[q.length - 1], e = l.end, h = 1.3 * net.side;
      g.beginPath(); g.moveTo(A[0] - e[1] * h, A[1] + e[0] * h); g.lineTo(B[0] + e[1] * h, B[1] - e[0] * h); g.stroke();
    }
    const under = extra.ghost?.walk;                             // a crossing is marked below the people on it, a sign above everything
    if (under && !this.city) this.ghost(g, extra.ghost);
    if (z > .7 && !this.city) this.walkers(g, net, sim.demand.schoolTime);
    if (extra.signs && !this.city) this.drawSigns(g); else this.seen = [];
    if (extra.ghost && !under && !this.city) this.ghost(g, extra.ghost);
    if (extra.pave) this.paving(g, extra.pave);
    this.pluses(g, extra.zone);
    if (extra.joins) this.dots(g, extra.joins);
    if (extra.route) this.pin(g, extra.route);
    if (extra.areas) this.corners(g, extra.areas, extra.pen);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle';
    const plate = (p, text, fill) => { g.font = '800 14px Overpass, Arial'; const w = Math.max(26, g.measureText(text).width + 14); g.fillStyle = fill; g.beginPath(); g.roundRect(p[0] - w / 2, p[1] - 13, w, 26, 13); g.fill(); g.fillStyle = '#fff'; g.fillText(text, p[0], p[1] + 1); };
    const out = new Map(); for (const w of sim.waiting) if (net.nodes[w.link.from].gate) out.set(w.link, (out.get(w.link) || 0) + 1);
    for (const [l, n] of out) if (n > (this.city ? 25 : 3)) { const p = this.screen(l.lanes[0].pts[0]); plate([T.clamp(p[0], 40, this.w - 40), T.clamp(p[1], 16, this.h - 16)], T.tr('{0} waiting', n), '#c8201a'); }
    // inside: keep the whole label in view while its place is
    const put = []; for (const t of extra.tags || []) { let p; for (const q of t.at) { p = this.screen(q); if (!put.some(o => T.dist(o, p) < 28)) break; } if (t.inside && p[0] > 0 && p[0] < this.w) { const h = t.text.length * 4 + 14; p = [T.clamp(p[0], h, this.w - h), p[1]]; } put.push(p); plate(p, t.text, '#00539f'); }
  }
  // a plus on every zone that can be added; when the zone fills the view, it stays in sight
  pluses(g, over) {
    const z = this.cam.z, a = this.rect; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const q of this.free) {
      const v = [Math.max(q.v[0], a[0] + 20 / z), Math.max(q.v[1], a[1] + 20 / z), Math.min(q.v[2], a[2] - 20 / z), Math.min(q.v[3], a[3] - 20 / z)], w = (v[2] - v[0]) * z, h = (v[3] - v[1]) * z; if (w < 30 || h < 30) continue;
      const p = this.screen([(v[0] + v[2]) / 2, (v[1] + v[3]) / 2]), on = over && over.i === q.i && over.j === q.j, text = w > 110 && h > 84, y = p[1] - (text ? 20 : 0);
      g.beginPath(); g.arc(p[0], y, on ? 19 : 16, 0, 7); g.fillStyle = on ? '#003a70' : '#00539f'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      g.beginPath(); g.moveTo(p[0] - 7, y); g.lineTo(p[0] + 7, y); g.moveTo(p[0], y - 7); g.lineTo(p[0], y + 7); g.lineWidth = 3; g.stroke();
      if (text) { g.font = '700 14px Overpass, Arial, sans-serif'; g.fillStyle = this.tints.zoneText; g.fillText(T.tr('Import'), p[0], y + 32); g.fillText(T.tr('surrounding zone'), p[0], y + 49); }
    }
    this.apply(g);
  }
  // The road being drawn: its surface, where it joins other streets, and the dots to drag. P is `pave` in app.js, its line goes on to the mouse.
  paving(g, P) {
    const B = P.move ? P : T.BUILD[P.type], z = this.cam.z, w = 1 / z, all = P.at && P.pts.length ? [...P.pts, P.at] : P.pts, dot = (p, r, fill, rim = '#fff') => { g.beginPath(); g.arc(p[0], p[1], r * w, 0, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = rim; g.lineWidth = 2.5 * w; g.stroke(); };
    if (!B) return;
    if (all.length > 1) {
      const L = P.line, q = line(L), wide = Math.max((B.lanes[0] + B.lanes[1]) * W, 5 * w), c = T.lengths(L), len = c[c.length - 1];
      g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = wide + 5 * w; g.stroke(q); g.strokeStyle = P.why && !P.open ? '#c8201a' : '#00539f'; g.lineWidth = wide + 1.5 * w; g.stroke(q); g.lineCap = 'butt';
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(.3, 1.2 * w); if (B.lanes[0] && B.lanes[1]) { g.setLineDash(B.split ? [] : [3, 3]); g.stroke(q); g.setLineDash([]); }
      else { const t = new Path2D(), h = Math.max(1.3, 6 * w); for (let s = Math.min(12, len / 2); s < len; s += Math.max(24, 50 * w)) { const p = T.sample(L, c, s), e = T.unit(p, T.sample(L, c, s + 1)), d = B.lanes[0] ? e : [-e[0], -e[1]]; add(t, [[p[0] - d[0] * h - d[1] * h, p[1] - d[1] * h + d[0] * h], p, [p[0] - d[0] * h + d[1] * h, p[1] - d[1] * h - d[0] * h]]); } g.lineWidth = Math.max(.5, 2 * w); g.stroke(t); }
      if (!P.at && !P.hold) for (const m of P.meets || []) { g.beginPath(); g.arc(m.p[0], m.p[1], 13 * w, 0, 7); g.strokeStyle = m.park ? '#f2b705' : '#1e9e4a'; g.lineWidth = 4 * w; g.stroke(); }
      if (!P.at) for (let i = 1; i < P.pts.length; i++) { const a = T.project(P.pts[i - 1], L).s, b = T.project(P.pts[i], L).s; if ((b - a) * z > 50) dot(T.sample(L, c, (a + b) / 2), 5, '#fff', '#00539f'); }
    }
    P.pts.forEach((p, i) => dot(p, P.pick === i ? 11 : 8, P.pick === i ? '#f0862e' : P.move && (!i ? P.move.fixed[0] : i === P.pts.length - 1 && P.move.fixed[1]) ? '#8a949e' : P.open && i && i === P.pts.length - 1 ? '#1e9e4a' : '#00539f'));
    if (P.at) dot(P.at, 7, '#2f8fe8');
  }
  // drawn areas, and the one being drawn
  outlines(g, areas, pen) {
    const w = 1 / this.cam.z;
    for (const a of areas) { const q = line(a.pts, true); g.fillStyle = (a.kind ? T.WHY[a.use ? T.LOTS[a.use].why : a.kind].color : '#2f8fe8') + (a.kind ? a.sel ? '80' : '66' : a.sel ? '40' : '26'); g.fill(q, 'evenodd'); g.strokeStyle = '#fff'; g.lineWidth = (a.sel ? 6 : 4) * w; g.stroke(q); g.strokeStyle = '#00539f'; g.lineWidth = (a.sel ? 3.5 : 2) * w; g.stroke(q); }
    if (!pen || !pen.pts.length) return;
    const P = pen.at ? [...pen.pts, pen.close ? pen.pts[0] : pen.at] : pen.pts;
    if (P.length > 2) { g.fillStyle = pen.color ? pen.color + '66' : '#2f8fe830'; g.fill(line(P, true), 'evenodd'); }
    g.strokeStyle = '#fff'; g.lineWidth = 6 * w; g.stroke(line(P)); g.strokeStyle = '#00539f'; g.lineWidth = 3.5 * w; g.stroke(line(P));
  }
  // Handles for the corners of the chosen area and of the one being drawn. The first corner is green: clicking it closes the outline.
  corners(g, areas, pen) {
    const w = 1 / this.cam.z, dot = (p, r, fill) => { g.beginPath(); g.arc(p[0], p[1], r * w, 0, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2.5 * w; g.stroke(); };
    for (const a of areas) if (a.sel) for (const p of a.pts) dot(p, 8, '#00539f');
    if (pen) pen.pts.forEach((p, i) => dot(p, i ? 5 : pen.close ? 13 : 9, i ? '#00539f' : '#1e9e4a'));
  }
  // the way ahead of the chosen vehicle, and the place at the end of it
  route(g, R) { if (R.pts.length < 2) return; const q = line(R.pts), z = this.cam.z; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = Math.max(2.2, 7 / z); g.stroke(q); g.strokeStyle = R.color; g.lineWidth = Math.max(1.5, 4.5 / z); g.stroke(q); g.lineCap = 'butt'; }
  pin(g, R) {
    const r = Math.max(2.5, 10 / this.cam.z), e = R.pts[R.pts.length - 1], p = R.at || e; if (!p) return;
    if (R.at && e) { g.strokeStyle = R.color; g.lineWidth = r * .25; g.setLineDash([r * .5, r * .4]); g.stroke(line([e, p])); g.setLineDash([]); }
    g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] - r * .8, p[1] - r * 1.5); g.arc(p[0], p[1] - r * 2, r, Math.PI * .8, Math.PI * .2); g.closePath(); g.fillStyle = R.color; g.fill(); g.lineWidth = r * .2; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.arc(p[0], p[1] - r * 2, r * .35, 0, 7); g.fillStyle = '#fff'; g.fill();
  }
  // A line along points P with an arrow head, w wide, on a dark edge.
  bow(g, P, w, color, bold, dash) {
    const n = P.length, tip = P[n - 1], d = T.unit(P[n - 2], tip), h = w * (bold ? 3 : 2.6);
    const path = new Path2D(); P.forEach((q, i) => i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]));
    const head = line([[tip[0] + d[0] * h, tip[1] + d[1] * h], [tip[0] - d[1] * h * .7, tip[1] + d[0] * h * .7], [tip[0] + d[1] * h * .7, tip[1] - d[0] * h * .7]], true);
    g.strokeStyle = '#14181cb0'; g.lineWidth = w * (bold ? 1.9 : 1.4); g.setLineDash(dash ? [w * 3, w * 2.2] : []); g.stroke(path);
    g.strokeStyle = g.fillStyle = color; g.lineWidth = w * (bold ? 1.3 : .8); g.stroke(path); g.setLineDash([]); g.fill(head);
  }
  // Ways across a junction that the pointer is on in the list of light steps, see seenWays() in app.js. Green or red as in that step, blue where
  // the list has no colour for it. They start and end well outside the junction, so that one sees where they come from and where they lead.
  ways(g, X) {
    const w = Math.max(.7, 4.5 / this.cam.z), far = Math.max(14, 45 / this.cam.z), dye = on => on === null ? '#35b8ff' : on ? '#3ddc84' : '#ff5a5f', net = this.net;
    const part = (k, from, to) => { const P = []; for (let i = 0; i <= 8; i++) P.push(T.sample(k.pts, k.cum, from + (to - from) * i / 8)); return P; };
    for (const {l, on} of X.from) { const k = l.lanes[l.n >> 1]; this.bow(g, part(k, Math.max(0, k.len - 1.5 * far), k.len - 2 * w), w, dye(on), true); }
    for (const {l, b, on} of X.ways.slice().sort((a, b) => !!a.on - !!b.on)) {
      const i = l.lanesTo.get(b)?.[0] ?? 0, j = l.joins.get(b)?.[i]?.[0] ?? 0, p = l.lanes[i], q = b.lanes[j];
      this.bow(g, [...part(p, Math.max(0, p.len - far), p.len), ...net.turn(l, i, b, j).pts.slice(1, -1), ...part(q, 0, Math.min(q.len, far))], w, dye(on), true);
    }
  }
  // where every lane may go. J = {from: [{l, i, p, color, fixed, enters, goes}], to: [{b, j, p}], net, active, over, at}
  // enters: the lane leads into a roundabout. goes: the streets by which it may leave it, or null. J.way draws the line to one of them.
  curves(g, J) {
    const w = Math.max(.45, 2.4 / this.cam.z), arrow = (t, ...how) => this.bow(g, t.pts, w, ...how);
    const rows = J.from.slice().sort((a, b) => (a === J.active) - (b === J.active));
    for (const f of rows) {
      g.globalAlpha = J.active && J.active !== f ? .16 : f.fixed || f.goes ? 1 : .85;
      if (f.enters && J.active === f) {                          // all the way round to its exits
        if (!f.lines) f.lines = (f.l.goes?.[f.i] || J.net.exitsFrom(f.l).filter(x => x.road !== f.l.road)).map(x => J.way(f, x)).filter(Boolean);
        for (const t of f.lines) arrow(t, f.color, true, !f.goes); continue;
      }
      for (const b of f.l.out) {
        const to = f.l.joins.get(b)[f.i]; if (!to.length) continue;
        // a lane that chooses for itself gets one dashed arrow per street, not one per lane
        for (const j of f.fixed ? to : [to.reduce((x, y) => Math.abs(y - f.i) < Math.abs(x - f.i) ? y : x)]) arrow(J.net.turn(f.l, f.i, b, j), f.color, f.fixed || J.active === f, !f.fixed && !f.goes);
      }
    }
    g.globalAlpha = 1;
    if (J.active && J.at) {
      const p0 = J.active.p, e = J.active.l.end, over = J.over;
      const to = over && (over.b.from === J.active.l.to ? J.net.turn(J.active.l, J.active.i, over.b, over.j) : J.way(J.active, over.b));
      if (to) arrow(to, '#fff', true, false);
      else { const h = T.dist(p0, J.at) * .4; g.strokeStyle = '#fff'; g.lineWidth = w; g.beginPath(); g.moveTo(...p0); g.quadraticCurveTo(p0[0] + e[0] * h, p0[1] + e[1] * h, J.at[0], J.at[1]); g.stroke(); }
    }
  }
  // The dots and rings to drag between, and the + and - handles that add or remove a lane before or after the junction.
  dots(g, J) {
    const pull = J.pull;
    if (pull && pull.ghost) {                                    // the lane as it would be when you let go
      g.lineCap = 'butt'; g.strokeStyle = !pull.len ? '#8a909ab0' : pull.less ? '#e0261db8' : '#2f8fe8b0'; g.lineWidth = W; g.stroke(line(pull.ghost));
      g.strokeStyle = '#fff'; g.lineWidth = .35; g.setLineDash([2, 1.5]); for (const s of [-1, 1]) g.stroke(line(T.offsetLine(pull.ghost, s * W / 2))); g.setLineDash([]);
    }
    if (!J.active) for (const q of J.pads) {
      if (pull && pull.pad !== q) continue;
      const p = pull && pull.tip || q.p, k = Math.max(1.3, 9 / this.cam.z) * (J.hold === q || pull ? 1.2 : 1), d = q.d, n = [-d[1], d[0]], at = (f, s) => [p[0] + d[0] * f * k + n[0] * s * k, p[1] + d[1] * f * k + n[1] * s * k];
      g.beginPath(); g.arc(p[0], p[1], k, 0, 7); g.fillStyle = (pull ? pull.less : q.has < 0 || J.less) ? '#c8201a' : '#00539f'; g.fill(); g.lineWidth = k * .18; g.strokeStyle = '#fff'; g.stroke();
      g.beginPath(); g.lineCap = 'round'; g.lineWidth = k * .22;
      for (const L of q.has || pull ? [[[-.55, 0], [.55, 0]], [[-.25, -.3], [-.55, 0], [-.25, .3]], [[.25, -.3], [.55, 0], [.25, .3]]] : J.less ? [[[0, -.5], [0, .5]]] : [[[-.5, 0], [.5, 0]], [[0, -.5], [0, .5]]]) L.forEach((a, i) => i ? g.lineTo(...at(...a)) : g.moveTo(...at(...a)));
      g.stroke(); g.lineCap = 'butt';
    }
    const r = Math.max(1.15, 7 / this.cam.z), dot = (p, k, fill, rim) => { g.beginPath(); g.arc(p[0], p[1], r * k, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = r * .32; g.strokeStyle = rim; g.stroke(); };
    for (const t of J.to) { if (J.active && !J.fits(J.active, t)) continue; dot(t.p, J.over === t ? 1.35 : J.active ? 1.1 : .75, J.over === t ? '#fff' : J.active?.goes?.includes(t.b.road.id) ? J.active.color : '#14181c', '#fff'); }
    for (const f of J.from) { g.globalAlpha = J.active && J.active !== f ? .4 : 1; dot(f.p, J.active === f || J.hover === f ? 1.35 : 1, f.color, '#fff'); }
    g.globalAlpha = 1;
  }
  // A green line round a whole street or a junction (one of the places from changes() in app.js). It is drawn under the traffic. Seen from
  // far away it keeps a size one can find.
  place(g, P) {
    const px = 1 / this.cam.z, [x0, y0, x1, y1] = P.box; let q = new Path2D(), wide = 0;
    if (P.roads) for (const i of P.roads) { const r = this.level.roads[i]; add(q, r.pts); wide = Math.max(wide, (r.lanes[0] + r.lanes[1]) * W, ...this.roads.filter(x => x.r.id === i).map(x => x.w)); }
    else { const s = Math.max(x1 - x0, 36 * px); q.roundRect((x0 + x1 - s) / 2, (y0 + y1 - s) / 2, s, s, s / 5); }
    wide = P.roads ? Math.max(wide + 3, 10 * px) : 0;
    g.save(); g.lineCap = g.lineJoin = 'round';
    for (const [more, col] of [[12, '#fff'], [9, '#1e9e4a']]) { g.strokeStyle = col; g.lineWidth = wide + more * px; g.stroke(q); }
    // For a street, the inside of the thick line is taken out again, and a light green put there. That leaves the outline.
    if (wide) { g.globalCompositeOperation = 'destination-out'; g.lineWidth = wide; g.stroke(q); g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#1e9e4a59'; g.stroke(q); } else { g.fillStyle = '#1e9e4a40'; g.fill(q); }
    g.restore();
  }
  // What the pointer is over, what is chosen, and streets the plan closes.
  marks(g, extra) {
    const net = this.net, w = Math.max(1, 3 / this.cam.z);
    for (const [s, col] of [[extra.hover, '#ffffffc0'], [extra.sel, '#fff']]) {
      if (!s) continue;
      if (s.lot !== undefined) { const o = this.level.parking?.[s.lot]; if (o) { const q = line(o.pts, true); g.lineWidth = w * 1.6; g.strokeStyle = '#fff'; g.stroke(q); g.lineWidth = w; g.strokeStyle = '#00539f'; g.stroke(q); } continue; }
      g.lineWidth = w; g.strokeStyle = col;
      if (s.node !== undefined) { const n = this.level.nodes[s.node], r = net.rings[s.node]; if (extra.joins && s === extra.sel) continue; g.beginPath(); g.arc(n.x, n.y, r ? Math.max(r.r + r.half + 3, 12 / this.cam.z) : Math.max(11, 16 / this.cam.z), 0, 7); g.stroke(); g.strokeStyle = '#00539f'; g.lineWidth = w * .5; g.stroke(); }
      else { const X = this.roads.filter(x => x.r.id === s.road); g.globalAlpha = .5; g.strokeStyle = s === extra.sel ? '#2f8fe8' : '#fff'; if (X.length) for (const x of X) { g.lineWidth = Math.max(x.w, 4 / this.cam.z); g.stroke(x.path); } else { g.lineWidth = 3; g.setLineDash([3, 3]); g.stroke(line(this.level.roads[s.road].pts)); g.setLineDash([]); } g.globalAlpha = 1; }
    }
    // where vehicles turn into an area: a dot on the road, and a dashed line when the road itself doesn't go in. Grey: only the nearest street.
    for (const d of extra.doors || []) {
      const col = d.guess ? '#6b7480' : '#1e9e4a', k = Math.max(2.2, 6 / this.cam.z);
      if (d.to) { g.setLineDash([k * 1.2, k]); g.strokeStyle = '#fff'; g.lineWidth = w * 1.8; g.stroke(line([d.p, d.to])); g.strokeStyle = col; g.lineWidth = w; g.stroke(line([d.p, d.to])); g.setLineDash([]); }
      g.beginPath(); g.arc(d.p[0], d.p[1], k, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = w * .7; g.strokeStyle = '#fff'; g.stroke();
    }
    // roads closed by the plan
    this.level.roads.forEach((r, i) => { if (!this.closed || !this.closed.has(i)) return; g.strokeStyle = '#c8201a'; g.lineWidth = w; g.setLineDash([4, 4]); g.stroke(line(r.pts)); g.setLineDash([]); });
  }
}
window.View = View; window.LOOK = LOOK; window.USES = USES;
})();
