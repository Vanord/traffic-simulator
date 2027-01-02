// Turns a raw OpenStreetMap file into a map the simulator can use. No page needed: it also runs in Node.
(function (T) {
'use strict';
// What a map knows depends on when it was imported. READS is the present number, and goes into level.reads. NEWS says for each number what came with it: raise
// READS and add a line when the importer learns to read something more, and the page offers to update saved maps.
const NEWS = {2: ['Car parks'], 3: ['Speed bumps', 'Crossings with lights for people on foot', 'Speed limits that change along a street', 'Streets where lorries may not go'], 4: ['Levels of bridges and tunnels'], 5: ['Large roundabouts, where lanes can be kept for certain exits'], 6: ['Where the lanes of a car park join the streets']}, READS = 6;
// The numbers that a saved map lacks. Maps from before this was counted don't say, but the ones with car parks are not older than those.
const lacks = level => { const has = level.reads || (level.parking ? 2 : 1); return Object.keys(NEWS).map(Number).filter(n => n > has); };
// Streets for cars, from big to small, and the usual speed (km/h) where the map gives none.
const DRIVE = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'];
const SPEED = {motorway: 90, trunk: 70, primary: 50, secondary: 50, tertiary: 50, unclassified: 40, residential: 30, living_street: 20};
// How many kinds of road a map keeps, from every street down to the big roads only. keep: how many of DRIVE. max: the widest map in metres
// that still runs well. cost: how much of a map's room a square metre takes, where 1 is the room for all streets (see ROOM in app.js).
const DETAIL = {
  all: {keep: 8, max: 6500, cost: 1, label: 'All streets', note: ''},
  main: {keep: 5, max: 10500, cost: .375, label: 'Main streets, no local streets', note: 'Only main streets are on this map, so side streets carry no traffic.'},
  large: {keep: 4, max: 21000, cost: .1875, label: 'Larger roads only', note: 'Only larger roads are on this map, so smaller streets carry no traffic.'},
  top: {keep: 3, max: 42000, cost: .09375, label: 'Highways and major roads only', note: 'Only highways and major roads are on this map, so smaller streets carry no traffic.'}
};
const detailOr = (d, or = 'all') => Object.hasOwn(DETAIL, d) ? d : or;
// The most roads a new map this wide can have, when this much was asked for.
const detailFor = (span, d) => { const k = Object.keys(DETAIL); return k.slice(k.indexOf(detailOr(d))).find(x => span <= DETAIL[x].max) || 'top'; };
// Which roads a saved map has. Maps from before there was a choice don't say so, but the ones without local streets have only main streets.
const detailOf = level => detailOr(level.detail, level.big && !level.roads.some(r => /^(residential|living_street|unclassified)$/.test(r.cls)) ? 'main' : 'all');
// Limits in words, in km/h. Others, such as "RO:rural", mean different things in different countries, so the usual speed of the street counts.
const WORDS = [[/^none$/, 120], [/^walk$/, 10], [/^GB:nsl_single$|^nsl_single$/, 96.5], [/^GB:(nsl_dual|motorway)$|^nsl_dual$/, 112.6], [/^GB:nsl_restricted$/, 48.3], [/^[A-Z]{2}:urban$/, 50]];
// The limit that a tag says, in km/h, or 0.
const limitOf = v => { const n = parseFloat(v); return n > 0 ? n * (/mph/.test(v) ? 1.609 : 1) : WORDS.find(([r]) => r.test(v || ''))?.[1] || 0; };
// How fast one may drive along a street, as [[metres, km/h]] in the direction of travel. SHORT: a stretch below this gets no signs of its own.
const SHORT = 30, pace = (r, d) => { const L = plen(r.pts), S = r.limits?.[d] || [], at = [0, ...S.map(q => q[0]), L]; return at.slice(1).map((m, k) => [m - at[k], k ? S[k - 1][1] : r.kmh]).filter(x => x[0] > 0); };
// The signs for such a list, where the street itself says kmh.
function signsFor(list, kmh) {
  const S = []; for (const [m, v] of list) if (S.length && S.at(-1)[1] === v) S.at(-1)[0] += m; else S.push([m, v]);
  while (S.length > 1) { const k = S.reduce((b, x, i) => x[0] < S[b][0] ? i : b, 0); if (S[k][0] >= SHORT) break; const to = !k ? 1 : k === S.length - 1 || S[k - 1][0] >= S[k + 1][0] ? k - 1 : k + 1; S[to][0] += S[k][0]; S.splice(k, 1); for (let i = S.length - 1; i; i--) if (S[i][1] === S[i - 1][1]) { S[i - 1][0] += S[i][0]; S.splice(i, 1); } }
  const out = []; let at = 0, now = kmh; for (const [m, v] of S) { if (v !== now) out.push([Math.round(at), v]); now = v; at += m; } return out;
}
// The same for every zone of a map that has grown.
const zoneDetails = level => level.zoned ? level.zoned.have.map((q, k) => detailOr(level.zoned.roads?.[k], detailOf(level))) : [detailOf(level)];
// All in metres. MERGE: junctions closer than this become one. SIGNAL: how far a light may stand from its junction. KINK: bends smaller than
// this are straightened. CORNER: radius of a real corner. MAX, MIN: size of a map.
const MERGE = 20, SIGNAL = 45, KINK = 3.5, CORNER = 18, MAX = DETAIL.top.max, MIN = 300, BIG = 2500;    // wider than BIG: no buildings, land use instead
const {dist, unit, lengths, sample, pointSeg, clamp} = T;
// plen: length of a line. mid: its middle. near: distance from a point to a line.
const plen = p => lengths(p).pop();
const mid = p => sample(p, lengths(p), plen(p) / 2);
const near = (p, line) => { let d = Infinity; for (let i = 1; i < line.length; i++) d = Math.min(d, pointSeg(p, line[i - 1], line[i])); return d; };
const project = (p, line) => {            // metres along the line of its nearest point
  let best = Infinity, at = 0, s = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = dist(a, b), d = pointSeg(p, a, b);
    if (d < best) { best = d; at = s + (L ? clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L, 0, L) : 0); }
    s += L;
  }
  return at;
};
// Is point p inside an outline?
const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > p[1] !== poly[j][1] > p[1] && p[0] < (poly[j][0] - poly[i][0]) * (p[1] - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
// things sorted into squares, so that a map with thousands of streets needs no long searches
function grid(items, pts, cell = 80) {
  const m = new Map(), key = (x, y) => x * 100003 + y;
  items.forEach(it => {
    const p = pts(it), seen = new Set();
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(i - 1, 0)], b = p[i], n = Math.ceil(dist(a, b) / cell * 2) || 1;
      for (let k = 0; k <= n; k++) { const q = key(Math.floor((a[0] + (b[0] - a[0]) * k / n) / cell), Math.floor((a[1] + (b[1] - a[1]) * k / n) / cell)); if (!seen.has(q)) { seen.add(q); if (!m.has(q)) m.set(q, []); m.get(q).push(it); } }
    }
  });
  return p => { const x = Math.floor(p[0] / cell), y = Math.floor(p[1] / cell), out = new Set(); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const it of m.get(key(x + i, y + j)) || []) out.add(it); return [...out]; };
}
// Area in square metres, whichever way round the outline runs.
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; };
const centreOf = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
// Leaves out points that lie within tol of the line (Douglas-Peucker). simplifyRing does it for a closed outline.
function simplify(p, tol) {
  if (p.length < 3) return p;
  let far = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = pointSeg(p[i], p[0], p[p.length - 1]); if (d > far) { far = d; k = i; } }
  return far <= tol ? [p[0], p[p.length - 1]] : [...simplify(p.slice(0, k + 1), tol).slice(0, -1), ...simplify(p.slice(k), tol)];
}
const simplifyRing = (p, tol) => { const k = p.length >> 1; return [...simplify(p.slice(0, k + 1), tol).slice(0, -1), ...simplify([...p.slice(k), p[0]], tol).slice(0, -1)]; };
// The part of an outline inside a box (Sutherland-Hodgman).
function clipPoly(p, [x0, y0, x1, y1]) {
  for (const [axis, lim, sign] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    const out = [];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], ia = (a[axis] - lim) * sign >= 0, ib = (b[axis] - lim) * sign >= 0;
      if (ia) out.push(a);
      if (ia !== ib) { const t = (lim - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    });
    p = out; if (p.length < 3) return [];
  }
  return p;
}
// Pieces of a line inside the map, which is one box or several side by side: {pts, cut: [start was cut, end was cut]}
function clipLine(p, boxes) {
  const out = [], xs = [...new Set(boxes.flatMap(b => [b[0], b[2]]))], ys = [...new Set(boxes.flatMap(b => [b[1], b[3]]))]; let run = null;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], d = [b[0] - a[0], b[1] - a[1]], at = t => t === 0 ? a : t === 1 ? b : [a[0] + d[0] * t, a[1] + d[1] * t], T = [0, 1];
    if (d[0]) for (const x of xs) { const t = (x - a[0]) / d[0]; if (t > 0 && t < 1) T.push(t); }
    if (d[1]) for (const y of ys) { const t = (y - a[1]) / d[1]; if (t > 0 && t < 1) T.push(t); }
    T.sort((x, y) => x - y);
    for (let k = 1; k < T.length; k++) {
      if (T[k] - T[k - 1] < 1e-12) continue;
      const m = at((T[k] + T[k - 1]) / 2);
      if (!boxes.some(b => m[0] >= b[0] && m[0] <= b[2] && m[1] >= b[1] && m[1] <= b[3])) { run = null; continue; }
      if (!run) out.push(run = {pts: [at(T[k - 1])], cut: [T[k - 1] > 0 || i > 1, true]});
      if (T[k] === 1 || !boxes.some(b => { const n = at(Math.min(1, T[k] + 1e-7)); return n[0] >= b[0] && n[0] <= b[2] && n[1] >= b[1] && n[1] <= b[3]; })) run.pts.push(at(T[k]));
      run.cut[1] = T[k] < 1 || i < p.length - 1;
    }
  }
  return out;
}

// ---- reading the file ----
const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1)) : {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"}[k] ?? m);
// Reads .osm XML or Overpass JSON into nodes, ways and relations by id. The XML is read with a regular expression because workers
// have no DOMParser and big files would take far too much memory as a document.
function read(text) {
  const nodes = new Map(), ways = new Map(), rels = []; let box = null;
  if (/^\s*\{/.test(text)) {
    let data; try { data = JSON.parse(text); } catch { throw new Error('The file is damaged: it stops half way.'); }
    if (!Array.isArray(data.elements)) throw new Error('This file holds no OpenStreetMap data.');
    if (data.bounds) box = [data.bounds.minlon, data.bounds.minlat, data.bounds.maxlon, data.bounds.maxlat];
    for (const e of data.elements) {
      const tags = e.tags || {};
      if (e.type === 'node') nodes.set(String(e.id), {lon: e.lon, lat: e.lat, tags});
      if (e.type === 'way') { if (e.geometry && e.nodes) e.nodes.forEach((n, i) => { if (e.geometry[i] && !nodes.has(String(n))) nodes.set(String(n), {...e.geometry[i], tags: {}}); }); ways.set(String(e.id), {id: String(e.id), refs: (e.nodes || []).map(String), tags}); }
      if (e.type === 'relation') rels.push({id: String(e.id), tags, members: (e.members || []).map(m => ({type: m.type, ref: String(m.ref), role: m.role || ''}))});
    }
  } else {
    if (!/<osm[\s>]/.test(text.slice(0, 2000))) throw new Error('This is not an OpenStreetMap file. It should end in .osm.');
    if (!/<\/osm>\s*$/.test(text.slice(-200))) throw new Error('The file is damaged: it stops half way. Download it again.');
    const re = /<(node|way|relation|tag|nd|member|bounds)\s([^>]*)>/g, at = (s, k) => { const m = new RegExp(`(?:^|\\s)${k}=(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? m[1] ?? m[2] : undefined; };
    let m, cur = null;
    while ((m = re.exec(text))) {
      const [, k, s] = m;
      if (k === 'tag') { if (cur) cur.tags[at(s, 'k')] = decode(at(s, 'v') || ''); }
      else if (k === 'nd') cur.refs.push(at(s, 'ref'));
      else if (k === 'member') cur.members.push({type: at(s, 'type'), ref: at(s, 'ref'), role: at(s, 'role') || ''});
      else if (k === 'bounds') { const b = ['minlon', 'minlat', 'maxlon', 'maxlat'].map(x => +at(s, x)); if (b.every(isFinite)) box = b; }
      else if (at(s, 'action') === 'delete' || at(s, 'visible') === 'false') cur = {tags: {}, refs: [], members: []};
      else if (k === 'node') { cur = {lon: +at(s, 'lon'), lat: +at(s, 'lat'), tags: {}}; nodes.set(at(s, 'id'), cur); }
      else if (k === 'way') { cur = {id: at(s, 'id'), refs: [], tags: {}}; ways.set(cur.id, cur); }
      else { cur = {id: at(s, 'id'), members: [], tags: {}}; rels.push(cur); }
    }
  }
  if (!box) {                             // no frame in the file: use the middle of its streets
    const x = [], y = [];
    for (const w of ways.values()) if (DRIVE.includes(w.tags.highway)) for (const r of w.refs) { const n = nodes.get(r); if (n) { x.push(n.lon); y.push(n.lat); } }
    if (!x.length) throw new Error('There are no streets in this file.');
    const q = (a, k) => a.sort((p, r) => p - r)[Math.floor((a.length - 1) * k)];
    box = [q(x, .02), q(y, .02), q(x, .98), q(y, .98)];
  }
  return {nodes, ways, rels, box};
}

// Several files side by side become one. Streets that cross from one into the other are whole in both.
function readAll(texts) {
  const all = {nodes: new Map(), ways: new Map(), rels: [], box: null, boxes: []}, seen = new Set();
  for (const t of texts) {
    const r = read(t); all.boxes.push(r.box);
    for (const [k, n] of r.nodes) { const o = all.nodes.get(k); if (!o || !Object.keys(o.tags).length) all.nodes.set(k, n); }
    for (const [k, w] of r.ways) { const o = all.ways.get(k); if (!o || !Object.keys(o.tags).length) all.ways.set(k, w); }
    for (const q of r.rels) if (!q.id || !seen.has(q.id)) { seen.add(q.id); all.rels.push(q); }
  }
  all.box = all.boxes[0]; return all;
}
// What is wrong with a map file, or null. A busy server sends a file that looks whole but holds few streets or none.
function faulty(text) {
  if (!text.trim()) return 'That file is empty.';
  const json = /^\s*\{/.test(text), end = text.slice(-3000);
  if (json ? /"remark"\s*:\s*"runtime error/.test(end) : /<remark>[^<]*(error|timed out)/i.test(end) || /(runtime error|too busy|rate_limited|Gateway Time-?out)/i.test(text.slice(0, 3000)) && !/<(way|node)\s/.test(text)) return 'The map server was too busy and sent a file without all the streets.';
  if (json) return null;
  if (!/<osm[\s>]/.test(text.slice(0, 2000))) return 'That is not an OpenStreetMap file.';
  if (!/<\/osm>\s*$/.test(text.slice(-200))) return 'That file stops half way, so the download was not finished.';
  return /k=["']highway["']/.test(text) ? null : 'That file has no streets in it.';
}
// The frame [west, south, east, north] that a file says it covers.
const boxOf = text => { const m = /<bounds\s[^>]*>/.exec(text.slice(0, 5000)), g = k => m && +(new RegExp(`${k}=["']([^"']+)`).exec(m[0]) || [])[1]; const b = m && ['minlon', 'minlat', 'maxlon', 'maxlat'].map(g); return b && b.every(isFinite) ? b : null; };

// Rough frames of the countries that drive on the left; the person can overrule it.
const LEFT = [[-11, 49.8, 1.9, 61], [32, 34.4, 34.7, 35.8], [14.1, 35.7, 14.7, 36.2], [68, 5.5, 89, 30], [61, 24, 71, 30], [80, 26, 92.7, 29], [97, 5.5, 105.7, 14.5], [99, -11, 141, 6.5], [113.8, 22.1, 114.5, 22.57], [122.9, 24, 146, 45.6],
  [112, -48, 180, -10], [141, -12, 156, 0], [11, -35, 41, -17], [21.9, -27, 41, -8], [29, -12, 42, 4.6], [-78.6, 17.6, -76, 18.6], [-62, 10, -59.4, 14.2]];
const guessSide = (lon, lat) => LEFT.some(b => lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3]) && !(lon > 1.4 && lat < 51) && !(lon < 105.7 && lon > 102.2 && lat > 10 && lat < 14.5) && !(lon > 124 && lon < 129.7 && lat > 34.8) ? 'left' : 'right';

// How much of the day a condition like "no @ (Mo-Fr 07:00-10:00,16:00-19:00)" counts, in hours. Without times it is no daily rule, so 0.
function hoursOf(v) {
  let h = 0; for (const m of v.matchAll(/(\d{1,2}):(\d\d)\s*-\s*(\d{1,2}):(\d\d)/g)) { const d = +m[3] + m[4] / 60 - m[1] - m[2] / 60; h += d > 0 ? d : d + 24; }
  return Math.min(h, 24);
}
// Who may use a street in which direction, from its tags: {cars: [the way traffic runs, against it], buses: [the same]}. turned: a one-way street
// that runs against its line on the map. Signs that count for at least
// half of the day count all day here, because the streets don't change with the time of day.
function rights(t, one, turned) {
  const LONG = 12, said = (keys, dir) => {                       // what the most exact tag says for a direction: true, false or undefined
    for (const k of keys) {
      const v = t[k + dir], c = t[k + dir + ':conditional'], m = c && c.match(/^\s*([a-z_]+)\s*@/);
      if (m && hoursOf(c.split(';')[0]) >= LONG) return !/^(no|private)$/.test(m[1]);
      if (v) return !/^(no|private)$/.test(v);
    }
  };
  const CARS = ['motorcar', 'motor_vehicle', 'vehicle', 'access'], BUS = ['bus', 'psv'], dirs = turned ? [':backward', ':forward'] : [':forward', ':backward'];
  const cars = dirs.map((d, k) => !(one && k) && said(CARS, d) !== false);
  // Against a one-way street buses go where the map says so; elsewhere where nothing closes the direction to them.
  const back = [t['oneway:bus'], t['oneway:psv']].includes('no') || ['busway', 'busway:left', 'busway:right'].some(k => /^opposite/.test(t[k] || '')) || said(BUS, dirs[1]) === true;
  const buses = dirs.map((d, k) => one && k ? back : said(BUS, d) ?? (cars[k] || (said(BUS, '') ?? said(['motor_vehicle', 'vehicle', 'access'], d) ?? true)));
  return {cars, buses};
}
// From a map file to a level. text: one file or a list of files side by side. want: {side, name, detail, zones}.
// detail: a key of DETAIL. A map too wide for that keeps fewer roads. With zones, zones.roads has the detail of each one.
// The steps: streets become edges between junctions; dead ends go; junctions that lie close together become one; lights and mini
// roundabouts are matched to junctions; streets are straightened and divided roads joined; then come buildings, places and bus lines.
// Ids of edges start with g at the edge of the map (gates) and with n at a node of the file.
function importOsm(text, want = {}) {
  const raw = Array.isArray(text) ? readAll(text) : read(text), notes = [], zones0 = want.zones;     // zones0: {at: [lat, lon] of the first zone, size, have: [[column, row]], roads: [detail]}
  const [W, S, E, N] = raw.box, cx = zones0 ? zones0.at[1] : (W + E) / 2, cy = zones0 ? zones0.at[0] : (S + N) / 2, kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110574;
  const hw = zones0 ? zones0.size / 2 : Math.min((E - W) * kx, MAX) / 2, hh = zones0 ? hw : Math.min((N - S) * ky, MAX) / 2;
  if (hw * 2 < MIN || hh * 2 < MIN) throw new Error(`This area is too small. Choose at least ${MIN} m on each side.`);
  if (!zones0 && ((E - W) * kx > MAX + 5 || (N - S) * ky > MAX + 5)) notes.push(`The file covers more than ${MAX / 1000} km, so only its middle is used.`);
  const boxes = zones0 ? zones0.have.map(([i, j]) => [(2 * i - 1) * hw, (2 * j - 1) * hh, (2 * i + 1) * hw, (2 * j + 1) * hh]) : [[-hw, -hh, hw, hh]];
  const box = [0, 1, 2, 3].map(k => (k < 2 ? Math.min : Math.max)(...boxes.map(b => b[k])));
  const span = Math.max(box[2] - box[0], box[3] - box[1]), big = span > BIG;
  const details = zones0 ? zones0.have.map((q, k) => detailOr(zones0.roads?.[k], detailOr(want.detail))) : [detailFor(span, want.detail)];
  const flat = big && !(zones0 && zones0.size < 1500);           // flat: land use instead of buildings. Small zones keep their buildings
  const keep = details.map(d => DETAIL[d].keep), most = Math.max(...keep), least = Math.min(...keep), WANTED = DRIVE.slice(0, most);
  if (most > least) notes.push('Some zones of this map have only their larger roads, so smaller streets carry no traffic there.');
  else if (DETAIL[details[0]].note) notes.push(DETAIL[details[0]].note);
  // Metres from the middle of the map, x to the east and y to the south.
  const P = n => n.p || (n.p = [(n.lon - cx) * kx, (cy - n.lat) * ky]);
  // The unit of speed: what most signs on the map use, or else what the country uses.
  const signs = [...raw.ways.values()].filter(w => w.tags.highway && /^\d/.test(w.tags.maxspeed || '')).map(w => /mph/.test(w.tags.maxspeed)), miles = signs.length ? signs.filter(Boolean).length * 2 > signs.length : T.unitsAt(cy, cx) === 'mph';
  const within = (p, m = 0) => boxes.some(b => p[0] > b[0] - m && p[0] < b[2] + m && p[1] > b[1] - m && p[1] < b[3] + m);
  const line = w => w.refs.map(r => raw.nodes.get(r)).filter(Boolean).map(P);

  // ---- streets as edges between junctions ----
  let edges = [], gates = 0; const decor = [], pos = new Map(), isGate = n => n[0] === 'g';
  // The class of a street that cars may use, or null.
  const roadway = w => { const t = w.tags, c = (t.highway || '').replace('_link', ''); return WANTED.includes(c) && t.area !== 'yes' && !['no', 'private'].includes(t.motor_vehicle || t.vehicle || t.access) ? c : null; };
  // uses: how many streets meet at a node of the file. Where it is 2 or more, a street is cut in two.
  // A small street counts when it runs through a zone that keeps its kind. It goes on into the next zone, so that it can still reach a larger road there.
  const kept = w => { const k = DRIVE.indexOf(roadway(w)); return k < least || boxes.some((b, i) => k < keep[i] && clipLine(line(w), [b]).some(c => plen(c.pts) > 1)); };
  const roads0 = [...raw.ways.values()].filter(w => roadway(w) && kept(w)), uses = new Map();
  for (const w of roads0) w.refs.forEach((r, i) => uses.set(r, (uses.get(r) || 0) + (i && i < w.refs.length - 1 ? 1 : 2)));
  const num = v => { const n = parseInt(v, 10); return n > 0 ? n : 0; };
  // Speed bumps and crossings with lights are points on a street: {k: where they go in the finished street, p}. told: those that have one already.
  const told = new Set(), hump = t => /\b(bump|hump|table|cushion|mini_bumps|double_dip)\b/.test(t.traffic_calming || ''), pressed = t => t.crossing === 'traffic_signals' || t.highway === 'crossing' && t['crossing:signals'] === 'yes';
  const postOf = r => { const n = raw.nodes.get(r); return told.has(r) ? null : hump(n.tags) ? {k: 'bumps', p: P(n)} : pressed(n.tags) ? {k: 'walks', p: P(n)} : null; };
  for (const w of roads0) {
    const t = w.tags, cls = roadway(w), ring = t.junction === 'roundabout' || t.junction === 'circular';
    const turned = t.oneway === '-1' || t.oneway === 'reverse', single = turned || ['yes', '1', 'true'].includes(t.oneway) || t.oneway !== 'no' && (ring || cls === 'motorway');
    // A street that cars may use in one direction only is a one-way street, whatever else may go back. contra: the lanes against it, for buses only.
    const may = rights(t, single, turned), half = !single && may.cars[0] !== may.cars[1], against = half && !may.cars[0], one = single || half, contra = one && !ring && cls !== 'motorway' && may.buses[against ? 0 : 1];
    const all = num(t.lanes), big = ['motorway', 'trunk', 'primary'].includes(cls);
    const f = num(t['lanes:forward']), b = num(t['lanes:backward']), [ahead, behind] = turned || against ? [b, f] : [f, b], rest = behind || (half ? Math.max(1, Math.floor(all / 2)) : 1), busLanes = contra ? clamp(rest, 1, 3) : 0;
    const lanes = contra || half ? [clamp(ahead || (all ? all - rest : big && !t.highway.endsWith('_link') ? 2 : 1), 1, 5), 0] : one ? [clamp(all || (big && !t.highway.endsWith('_link') ? 2 : 1), 1, 5), 0]
      : f && b ? [Math.min(f, 5), Math.min(b, 5)] : all ? [clamp(Math.floor(all / 2), 1, 5), clamp(Math.floor(all / 2), 1, 5)] : big ? [2, 2] : [1, 1];
    const said = limitOf(t.maxspeed) || limitOf(t['maxspeed:type']) || limitOf(t['source:maxspeed']), usual = said || (miles ? Math.max(1, Math.round(SPEED[cls] / 1.609 / 5)) * 5 * 1.609 : SPEED[cls]), inRange = v => Math.round(clamp(v, 10, 120)), ways = [':forward', ':backward'].map(k => inRange(limitOf(t['maxspeed' + k]) || usual)), known = [':forward', ':backward'].map(k => !!(limitOf(t['maxspeed' + k]) || said)); if (turned || against) { ways.reverse(); known.reverse(); }
    const kmh = ways[0], noLorry = [t.hgv, t.goods].some(v => /^(no|destination|delivery|private)$/.test(v || '')) || undefined;
    const level = clamp(parseInt(t.layer, 10) || (t.bridge && t.bridge !== 'no' ? 1 : t.tunnel && !['no', 'building_passage'].includes(t.tunnel) ? -1 : 0), -T.LEVELS, T.LEVELS);      // a way through a building is on the ground
    const refs = w.refs.filter(r => raw.nodes.get(r)); if (turned || against) refs.reverse();
    for (let i = 0; i < refs.length - 1;) {
      let j = i + 1; while (j < refs.length - 1 && uses.get(refs[j]) < 2) j++;
      const pts = refs.slice(i, j + 1).map(r => P(raw.nodes.get(r)));
      for (const c of clipLine(pts, boxes)) {
        if (plen(c.pts) < 1) continue;
        const a = c.cut[0] ? 'g' + gates++ : 'n' + refs[i], z = c.cut[1] ? 'g' + gates++ : 'n' + refs[j];
        const len = plen(c.pts), posts = []; for (let k = i; k <= j; k++) { const q = postOf(refs[k]); if (q && near(q.p, c.pts) < 1) { posts.push(q); told.add(refs[k]); } } if (hump(t)) posts.push({k: 'bumps', p: mid(c.pts)});
        edges.push({a, b: z, pts: c.pts, cls, one, contra: busLanes, lanes, kmh, pace: ways.map((v, d) => [[len, v, known[d]]]), posts, noLorry, level, name: t.name || t.ref || '', ring, len});
      }
      i = j;
    }
  }
  if (!edges.length) throw new Error('There are no streets for cars in this area.');
  const place = () => { for (const e of edges) { if (!pos.has(e.a)) pos.set(e.a, e.pts[0]); if (!pos.has(e.b)) pos.set(e.b, e.pts[e.pts.length - 1]); } };
  place();
  // The edges at every node.
  const touching = () => { const m = new Map(); for (const e of edges) for (const n of e.a === e.b ? [e.a] : [e.a, e.b]) { if (!m.has(n)) m.set(n, []); m.get(n).push(e); } return m; };
  const flip = e => ({...e, a: e.b, b: e.a, pts: e.pts.slice().reverse(), lanes: [e.lanes[1], e.lanes[0]], pace: [e.pace[1], e.pace[0]]});
  function prune() {                      // keep only streets that lie on a way in and a way out
    for (;;) {
      const at = touching(), flow = (seed, forward) => {
        const seen = new Set(seed), todo = [...seen];
        while (todo.length) { const n = todo.pop(); for (const e of at.get(n) || []) for (const [x, y] of e.one ? [[e.a, e.b]] : [[e.a, e.b], [e.b, e.a]]) { const [s, t] = forward ? [x, y] : [y, x]; if (s === n && !seen.has(t)) { seen.add(t); todo.push(t); } } }
        return seen;
      };
      const g = [...at.keys()].filter(isGate), A = flow(g, true), B = flow(g, false), before = edges.length;
      edges = edges.filter(e => {
        const dead = [e.a, e.b].some(n => !isGate(n) && at.get(n).length === 1);
        if (e.a !== e.b && !dead && A.has(e.a) && A.has(e.b) && B.has(e.a) && B.has(e.b)) return true;
        decor.push(e.pts); return false;
      });
      if (edges.length === before) return;
    }
  }
  // join the two pieces of a street at every point that is no junction
  function weld(stop, alike) {
    const at = touching(), dead = new Set(), fresh = [];
    for (const n of [...at.keys()]) {
      const es = at.get(n); if (stop(n) || es.length !== 2) continue;
      let [x, y] = es;
      if (x === y || x.one !== y.one || x.level !== y.level || x.ring !== y.ring || x.ring && x.lanes[0] !== y.lanes[0] || x.a === x.b || y.a === y.b || !x.contra !== !y.contra && Math.min(x.len, y.len) > 25) continue;
      if (x.b !== n) { if (x.one) [x, y] = [y, x]; else x = flip(x); }
      if (y.a !== n) { if (y.one) continue; y = flip(y); }
      if (x.b !== n || y.a !== n || x.a === y.b || alike && [x.lanes, x.contra].join() !== [y.lanes, y.contra].join()) continue;
      const main = x.len >= y.len ? x : y, e = {...main, a: x.a, b: y.b, pts: [...x.pts, ...y.pts.slice(1)], len: x.len + y.len, name: main.name || x.name || y.name, pace: [[...x.pace[0], ...y.pace[0]], [...y.pace[1], ...x.pace[1]]], posts: [...x.posts, ...y.posts]};
      es.forEach(o => dead.add(o)); fresh.push(e);
      for (const k of [e.a, e.b]) at.set(k, at.get(k).map(o => es.includes(o) ? e : o));
    }
    edges = edges.concat(fresh).filter(e => !dead.has(e));
  }
  // Short links between the two carriageways of a road that serve only to turn round. They make a junction out of a place where everybody else
  // drives straight on, and the carriageways can't become one street. They go where drivers can turn round a bit further along as well.
  function unturn() {
    const at = touching(), TURN = 30, FAR = 3000, way = (e, n) => e.a === n ? unit(e.pts[0], e.pts[1]) : unit(e.pts[e.pts.length - 2], e.pts[e.pts.length - 1]);
    for (const e of edges.slice()) {
      if (!e.one || e.ring || e.len > TURN || isGate(e.a) || isGate(e.b) || e.a === e.b) continue;
      const A = at.get(e.a).filter(o => o !== e), B = at.get(e.b).filter(o => o !== e); if (A.length !== 2 || B.length !== 2 || [...A, ...B].some(o => !o.one || o.ring || o.cls !== e.cls)) continue;
      const into = L => L.find((o, k) => o.b === (L === A ? e.a : e.b) && L[1 - k].a === o.b), x = into(A), y = into(B); if (!x || !y) continue;
      const on = B.find(o => o !== y), p = way(x, e.a), q = way(on, e.b); if (x.level !== y.level || p[0] * q[0] + p[1] * q[1] > -.85) continue;      // not a turn back
      const from = new Map([[e.a, 0]]), todo = [e.a]; let found = false;      // the other way round, by the shortest distance
      while (todo.length && !found) {
        let k = 0; todo.forEach((n, i) => { if (from.get(n) < from.get(todo[k])) k = i; }); const n = todo.splice(k, 1)[0], d = from.get(n); if (d > FAR) break;
        for (const o of at.get(n)) if (o !== e) for (const [s, t] of o.one ? [[o.a, o.b]] : [[o.a, o.b], [o.b, o.a]]) if (s === n && d + o.len < (from.get(t) ?? Infinity)) { if (!from.has(t) || !todo.includes(t)) todo.push(t); from.set(t, d + o.len); if (t === e.b) found = true; }
      }
      if (!found) continue;
      edges = edges.filter(o => o !== e); decor.push(e.pts); for (const n of [e.a, e.b]) at.set(n, at.get(n).filter(o => o !== e));
    }
  }
  const smooth = () => weld(isGate, false);
  unturn(); prune(); smooth();
  if (!edges.length) throw new Error('No street here leads through the area, so there would be no traffic. Choose a larger area.');

  // ---- one point for every junction ----
  const up = new Map(), find = n => { while (up.has(n)) n = up.get(n); return n; }, members = new Map([...pos].map(([n]) => [n, [n]]));
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) { up.set(a, b); members.set(b, members.get(b).concat(members.get(a))); } };
  const rings = [];                       // real roundabouts become the simulator's own
  {
    const R = edges.filter(e => e.ring), seen = new Set();
    for (const e of R) {
      if (seen.has(e)) continue;
      const group = [e], ns = new Set([e.a, e.b]); seen.add(e);
      for (let grew = true; grew;) { grew = false; for (const o of R) if (!seen.has(o) && (ns.has(o.a) || ns.has(o.b))) { seen.add(o); group.push(o); ns.add(o.a); ns.add(o.b); grew = true; } }
      const pts = group.flatMap(o => o.pts), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], r = Math.max(...pts.map(p => dist(p, c)));
      if (r > 34 || [...ns].some(isGate)) { group.forEach(o => { o.wide = true; }); continue; }
      const list = [...ns]; list.slice(1).forEach(n => join(n, list[0]));
      rings.push({n: list[0], c, r, lanes: Math.min(2, Math.max(...group.map(o => o.lanes[0]))), group: new Set(group)});
    }
    const round = new Set(rings.flatMap(r => [...r.group])); edges = edges.filter(e => !round.has(e));
  }
  const ringed = new Map(rings.map(r => [find(r.n), r])), ringAt = n => ringed.get(n);
  for (const e of edges.slice().sort((x, y) => x.len - y.len)) {
    if (e.len >= MERGE || isGate(e.a) || isGate(e.b) || e.wide) continue;
    const a = find(e.a), b = find(e.b);
    if (a === b || ringAt(a) || ringAt(b)) continue;
    const A = members.get(a), B = members.get(b);
    if (A.some(p => B.some(q => dist(pos.get(p), pos.get(q)) > 38))) continue;
    join(a, b);
  }
  const centre = new Map(), spread = new Map(), fill = [];
  for (const n of [...pos.keys()]) if (find(n) === n) {
    const m = members.get(n).map(k => pos.get(k)), r = ringAt(n), c = r ? r.c : centreOf(m);
    centre.set(n, c); spread.set(n, Math.max(...m.map(p => dist(p, c))));
  }
  edges = edges.map(e => ({...e, a: find(e.a), b: find(e.b)})).filter(e => { if (e.a === e.b) { if (e.len < 60) fill.push(e); else decor.push(e.pts); return false; } return true; });
  prune(); smooth();
  // stubs too short for a car at the edge of the map: the junction itself becomes the way out
  const gate = new Set([...touching().keys()].filter(isGate));
  for (const e of edges.slice()) if (e.len < 16) {
    const ga = gate.has(e.a), gb = gate.has(e.b);
    if (ga && gb) edges = edges.filter(o => o !== e);
    else if (ga !== gb) { const [g, n] = ga ? [e.a, e.b] : [e.b, e.a]; if (ringAt(n)) continue; edges = edges.filter(o => o !== e); centre.set(n, centre.get(g) || pos.get(g)); spread.set(n, 0); gate.add(n); }
  }
  // ---- traffic lights ----
  let at = touching(); const lit = new Set(), minis = new Set(), byPlace = grid(edges, e => e.pts), filled = grid(fill, e => e.pts), hubs = grid([...at.keys()].filter(n => at.get(n).length > 2 && !gate.has(n)), n => [centre.get(n)]);
  for (const n of raw.nodes.values()) {
    if (n.tags.highway === 'mini_roundabout' && within(P(n))) { let best = null; for (const k of hubs(n.p)) { const d = dist(centre.get(k), n.p); if (d < 20 && !ringAt(k) && (!best || d < best[0])) best = [d, k]; } if (best) minis.add(best[1]); continue; }
    if (n.tags.highway !== 'traffic_signals' && n.tags.crossing !== 'traffic_signals' || !within(P(n))) continue;
    const alone = n.tags.highway !== 'traffic_signals'; let best = null;
    for (const e of byPlace(n.p)) if (near(n.p, e.pts) < 4) {
      const s = project(n.p, e.pts);
      for (const [k, d] of [[e.a, s], [e.b, e.len - s]]) if (at.get(k).length > 2 && !gate.has(k) && d < (alone ? 14 : SIGNAL) && (!best || d < best[0])) best = [d, k];
    }
    if (!best && !alone && filled(n.p).some(e => near(n.p, e.pts) < 4)) for (const k of hubs(n.p)) { const d = dist(centre.get(k), n.p); if (d < 45 && (!best || d < best[0])) best = [d, k]; }
    if (best) lit.add(best[1]);
  }
  // ---- one standard look: straight streets that run into the middle of their junctions ----
  // both halves of a divided road leave the map at one place
  const G = [...gate].filter(g => at.get(g)?.length === 1), used = new Set();
  for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
    const g = G[i], h = G[j]; if (dist(centre.get(g), centre.get(h)) > 24) continue;
    const x = at.get(g)[0], y = at.get(h)[0];
    if (used.has(g) || used.has(h) || !x || !y || x === y || !x.one || !y.one || (x.a === g) === (y.a === h) || x.level !== y.level) continue;
    used.add(g); used.add(h);
    centre.set(g, centreOf([centre.get(g), centre.get(h)])); y[y.a === h ? 'a' : 'b'] = g;
  }
  for (const e of edges) for (const end of [0, 1]) {
    if (end) e.pts.reverse();
    const n = end ? e.b : e.a, c = centre.get(n), reach = gate.has(n) ? 3 : Math.max(spread.get(n) + 6, 8); let p = e.pts;
    while (p.length > 2 && dist(p[0], c) < reach) p = p.slice(1);
    if (dist(p[0], c) > .1) p = p.length === 2 && dist(p[0], c) < reach ? [c, p[1]] : [c, ...p];
    e.pts = p; if (end) e.pts.reverse(); e.len = plen(p);
  }
  // The largest distance between two lines, measured at eleven points along each.
  // two one-way halves of a divided road become one road with lanes both ways. A bus lane against one of them goes: buses take the other half
  const halves = (x, y) => { const f = (p, q) => { const c = lengths(p); return Math.max(...[0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1].map(k => near(sample(p, c, c[c.length - 1] * k), q))); }; return Math.max(f(x, y), f(y, x)); };
  const pairs = new Map(); edges.forEach((e, i) => { const k = [e.a, e.b].sort().join(); if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(i); });
  for (const P2 of pairs.values()) for (const i of P2) for (const j of P2) {
    if (j <= i) continue; const x = edges[i], y = edges[j];
    if (!x || !y || !x.one || !y.one || x.a !== y.b || x.b !== y.a || x.level !== y.level || x.wide || y.wide) continue;
    const back = y.pts.slice().reverse(); if (halves(x.pts, back) > 20) continue;
    const cx2 = lengths(x.pts), cy2 = lengths(back), pts = [];
    for (let k = 0; k <= 24; k++) pts.push(centreOf([sample(x.pts, cx2, x.len * k / 24), sample(back, cy2, y.len * k / 24)]));
    edges[i] = {...x, one: false, contra: 0, lanes: [x.lanes[0], y.lanes[0]], pts, len: plen(pts), name: x.name || y.name, pace: [x.pace[0], y.pace[0]], posts: [...x.posts, ...y.posts], noLorry: x.noLorry && y.noLorry}; edges[j] = null;
  }
  edges = edges.filter(Boolean);
  // with the islands gone, some junctions are only bends now
  weld(n => gate.has(n), true);
  // Removes small bends and replaces real corners by smooth curves.
  const straighten = p0 => {
    let p = simplify(p0, KINK);
    for (let i = 1; i < p.length - 2;) if (dist(p[i], p[i + 1]) < 14) p = [...p.slice(0, i), centreOf([p[i], p[i + 1]]), ...p.slice(i + 2)]; else i++;
    const out = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i], c = p[i + 1], u = dist(a, b), v = dist(b, c), d = unit(a, b), e = unit(b, c), turn = Math.abs(Math.atan2(d[0] * e[1] - d[1] * e[0], d[0] * e[0] + d[1] * e[1]));
      const cut = Math.min(CORNER * Math.tan(Math.min(turn, 2.8) / 2), u * .48, v * .48), q = [b[0] - d[0] * cut, b[1] - d[1] * cut], r = [b[0] + e[0] * cut, b[1] + e[1] * cut], n = clamp(Math.round(turn / .15), 1, 8);
      for (let k = 0; k <= n; k++) { const t = k / n; out.push([0, 1].map(x => (1 - t) * (1 - t) * q[x] + 2 * t * (1 - t) * b[x] + t * t * r[x])); }
    }
    return [...out, p[p.length - 1]];
  };
  for (const e of edges) { e.pts = straighten(e.pts); e.len = plen(e.pts); }
  edges = edges.filter(e => e.len > 3);

  // ---- numbered junctions and roads ----
  at = touching();
  const R1 = v => Math.round(v * 10) / 10, round = p => p.map(q => [R1(q[0]), R1(q[1])]);
  const ids = new Map([...at.keys()].map((n, i) => [n, i]));
  const nodes = [...at].map(([n, es]) => {
    const c = centre.get(n), r = ringAt(n), o = {x: R1(c[0]), y: R1(c[1]), r: R1(spread.get(n) || 0), gate: gate.has(n), signal: lit.has(n) && es.length > 2};
    if (r && es.length > 2 && !o.gate) o.ring = {r: Math.round(clamp(r.r, 12, 32)), lanes: r.lanes};
    else if (minis.has(n) && es.length > 2 && !o.gate) { o.mini = true; o.signal = false; }
    return o;
  });
  // The limit of a finished street, its signs, bumps and crossings. END: they stand at least this far from a junction. A crossing near a junction with lights
  // belongs to those lights.
  const END = {bumps: 12, walks: 18}, APART = {bumps: 12, walks: 20}, along = e => {
    const o = {}, by = new Map(), L = plen(e.pts), A = [e.a, e.b], on = [0, 1].filter(d => e.lanes[d] || d && e.contra);
    // where the map says nothing about a piece, the limit of the piece beside it counts there too
    const P = e.pace.map(list => { const has = list.map((x, k) => k).filter(k => list[k][2]); return list.map(([m, v], k) => [m, has.length ? list[has.reduce((a, b) => Math.abs(b - k) < Math.abs(a - k) ? b : a)][1] : v]); });
    for (const d of on) for (const [m, v] of P[d]) by.set(v, (by.get(v) || 0) + m);
    o.kmh = [...by].reduce((a, b) => b[1] > a[1] ? b : a)[0];
    for (const d of on) { const all = P[d].reduce((s, x) => s + x[0], 0), S = signsFor(P[d].map(([m, v]) => [m * L / all, v]), o.kmh); if (S.length) (o.limits = o.limits || {})[d] = S; }
    for (const k of ['bumps', 'walks']) {
      const list = []; for (const q of e.posts) if (q.k === k) {
        const s = project(q.p, e.pts), room = A.map(n => gate.has(n) ? 8 : END[k] + (spread.get(n) || 0) * .5 + (ringAt(n)?.r || 0)), far = A.map(n => dist(q.p, centre.get(n)) - (ringAt(n)?.r || 0)); if (L < room[0] + room[1] + 4) continue;
        if (A.some((n, j) => !gate.has(n) && at.get(n).length > 2 && far[j] < (k === 'bumps' ? 5 : lit.has(n) ? 35 : 10))) continue;
        list.push(clamp(s, room[0], L - room[1]));
      }
      list.sort((a, b) => a - b); const kept = []; for (const s of list) if (!kept.length || s - kept.at(-1) >= APART[k]) kept.push(Math.round(s)); if (kept.length) o[k] = kept;
    }
    if (e.noLorry) o.noLorry = true; return o;
  };
  const roads = edges.map(e => ({a: ids.get(e.a), b: ids.get(e.b), pts: round(e.pts), cls: e.cls, name: e.name, lanes: e.contra ? [e.lanes[0], e.contra] : e.lanes.slice(), ...(e.contra ? {only: [false, true]} : {}), ...along(e), level: e.level, ...(e.ring && e.wide && e.one ? {round: true} : {})}));
  const dirs = () => roads.flatMap((r, i) => [0, 1].filter(d => r.lanes[d]).map(d => ({i, d, from: d ? r.b : r.a, to: d ? r.a : r.b})));
  for (const buses of [false, true]) {     // a direction with no way out would trap cars: close it. Then the same for buses
    const D = dirs().filter(x => buses || !roads[x.i].only?.[x.d]), free = new Set(D.filter(x => nodes[x.to].gate)), todo = [...free], into = nodes.map(() => []);
    for (const x of D) into[x.to].push(x);
    while (todo.length) { const y = todo.pop(); for (const x of into[y.from]) if (x.i !== y.i && !free.has(x)) { free.add(x); todo.push(x); } }
    for (const x of D) if (!free.has(x)) { roads[x.i].lanes[x.d] = 0; if (roads[x.i].only?.[x.d]) delete roads[x.i].only; }
  }
  if (nodes.filter(n => n.gate).length < 2) throw new Error('Traffic could not get in and out of this area. Choose a larger one.');

  // ---- everything that is not a street ----
  const shape = [];                       // closed outlines with their tags
  for (const w of raw.ways.values()) if (w.refs.length > 3 && w.refs[0] === w.refs[w.refs.length - 1] && Object.keys(w.tags).length) shape.push({t: w.tags, p: line(w).slice(0, -1)});
  for (const r of raw.rels) if (r.tags.type === 'multipolygon') {
    let parts = r.members.filter(m => m.type === 'way' && m.role !== 'inner' && raw.ways.has(m.ref)).map(m => raw.ways.get(m.ref).refs.slice());
    while (parts.length) {
      let c = parts.shift();
      for (let k = 0; c[0] !== c[c.length - 1] && k >= 0;) {
        const end = c[c.length - 1]; k = parts.findIndex(q => q[0] === end || q[q.length - 1] === end);
        if (k >= 0) { const q = parts.splice(k, 1)[0]; if (q[0] !== end) q.reverse(); c = c.concat(q.slice(1)); }
      }
      if (c[0] === c[c.length - 1] && c.length > 3) shape.push({t: r.tags, p: c.slice(0, -1).map(k => raw.nodes.get(k)).filter(Boolean).map(P)});
    }
  }
  const GREEN = {leisure: ['park', 'garden', 'pitch', 'golf_course', 'playground', 'nature_reserve'], landuse: ['grass', 'cemetery', 'recreation_ground', 'village_green', 'forest', 'meadow', 'flowerbed'], natural: ['wood', 'scrub', 'grassland', 'heath'], amenity: ['grave_yard']};
  const HOME = ['residential', 'apartments', 'house', 'detached', 'terrace', 'semidetached_house', 'dormitory', 'bungalow'];
  // What a building or piece of land is used for, from its tags. null: the tags don't say.
  function use(t) {
    const b = t.building, a = t.amenity;
    if (/^(hospital|clinic|doctors|dentist|pharmacy|veterinary)$/.test(a) || t.healthcare || b === 'hospital') return 'health';
    if (/^(school|kindergarten|university|college|library|language_school|music_school)$/.test(a) || /^(school|university|kindergarten|college)$/.test(b)) return 'school';
    if (/^(train_station|transportation|station)$/.test(b) || t.railway === 'station' || t.public_transport === 'station' || a === 'bus_station') return 'transport';
    if (b && (a === 'parking' || b === 'parking')) return 'parking';
    if (/^(place_of_worship|theatre|cinema|townhall|courthouse|police|fire_station|community_centre|arts_centre|embassy|post_office)$/.test(a) || /^(church|cathedral|chapel|mosque|synagogue|temple|civic|public|government)$/.test(b) || /^(museum|gallery|attraction)$/.test(t.tourism) || t.office === 'government') return 'civic';
    if (t.shop || /^(restaurant|cafe|bar|pub|fast_food|marketplace|nightclub)$/.test(a) || /^(retail|supermarket|hotel|kiosk)$/.test(b) || /^(hotel|hostel|guest_house)$/.test(t.tourism)) return 'shop';
    if (t.office || /^(office|commercial|industrial|warehouse)$/.test(b) || a === 'bank') return 'office';
    if (HOME.includes(b)) return 'home';
    return null;
  }
  const LAND = {residential: 'home', commercial: 'office', retail: 'shop', industrial: 'office'}, land = shape.filter(s => LAND[s.t.landuse] || !s.t.building && use(s.t)).map(s => ({p: s.p, u: use(s.t) || LAND[s.t.landuse], a: area(s.p)})).sort((a, b) => a.a - b.a);
  // Car parks: [{use: a key of LOTS in sim.js, places, guess: true when the number is estimated, name, x, y, pts}]. Places along a street are left out, they are
  // part of it. The type comes from the tags and the name, then from the grounds the car park lies in, then from the nearest place that fits.
  const SAYS = [['rail', /\b(rail|railway|train)\b|\bstation\b(?! (road|street|lane|avenue|approach|rd|st)\b)|bahnhof|\bgare\b|estaci[oó]n|esta[cç][aã]o|stazione|dworzec|stacj/i], ['airport', /airport|flughafen|a[eé]roport|aeropuerto|aeroporto|lotnisko/i], ['hospital', /hospital|h[oô]pital|ospedale|szpital|krankenhaus|klinik/i],
    ['shop', /shopping|supermarket|retail|supermarch|einkauf|supermercado|supermercato|centro comercial|centre commercial|galeria handlowa|\bmarkets?\b|\bmall\b/i]];
  const lotUse = t => /^(aerodrome|terminal)$/.test(t.aeroway) ? 'airport' : t.amenity === 'hospital' || t.healthcare === 'hospital' || t.building === 'hospital' ? 'hospital' : /^(station|halt)$/.test(t.railway) && t.station !== 'subway' || t.building === 'train_station' ? 'rail'
    : t.landuse === 'retail' || /^(supermarket|mall|department_store|doityourself|furniture|garden_centre|wholesale)$/.test(t.shop) || /^(retail|supermarket)$/.test(t.building) && t.shop ? 'shop' : null;
  // Where the lanes of a car park come out on a street that carries traffic: [[x, y]], the nearest first and at most four. Lanes and dead ends are no streets of
  // the map, so this follows them from the outline p for up to LANE_FAR metres.
  const LANE_FAR = 300; let lanes = null; const onStreet = new Map();
  const comesOut = p => {
    if (!lanes) {
      lanes = new Map(); for (const w of raw.ways.values()) {
        const t = w.tags; if (t.highway !== 'service' && !DRIVE.includes(t.highway) || t.area === 'yes' || ['no', 'private'].includes(t.motor_vehicle || t.vehicle || t.access)) continue;
        const refs = w.refs.filter(r => raw.nodes.get(r)); refs.forEach((r, i) => { if (!lanes.has(r)) lanes.set(r, []); for (const q of [refs[i - 1], refs[i + 1]]) if (q !== undefined) lanes.get(r).push(q); });
      }
    }
    const ring = [...p, p[0]], X = p.map(q => q[0]), Y = p.map(q => q[1]), b = [Math.min(...X) - 3, Math.min(...Y) - 3, Math.max(...X) + 3, Math.max(...Y) + 3], at = r => P(raw.nodes.get(r));
    const street = r => { if (!onStreet.has(r)) onStreet.set(r, uses.has(r) && within(at(r)) && roads.some(o => !o.level && !['motorway', 'trunk'].includes(o.cls) && near(at(r), o.pts) < 12)); return onStreet.get(r); };
    const from = new Map(), todo = [], found = []; for (const r of lanes.keys()) { const q = at(r); if (q[0] > b[0] && q[0] < b[2] && q[1] > b[1] && q[1] < b[3] && (inside(q, p) || near(q, ring) < 2)) { from.set(r, 0); todo.push(r); } }
    while (todo.length) {
      let k = 0; todo.forEach((r, i) => { if (from.get(r) < from.get(todo[k])) k = i; }); const r = todo.splice(k, 1)[0], d = from.get(r);
      if (street(r)) { if (found.length && d > found[0].d * 2 + 50) break; if (!found.some(f => dist(f.p, at(r)) < 20)) found.push({d, p: at(r)}); if (found.length > 3) break; continue; }      // not on along the street
      for (const q of lanes.get(r)) { const v = d + dist(at(r), at(q)); if (v < LANE_FAR && v < (from.get(q) ?? Infinity)) { if (!todo.includes(q)) todo.push(q); from.set(q, v); } }
    }
    return found.map(f => f.p.map(R1));
  };
  const around = [...shape.map(s => ({u: lotUse(s.t), p: s.p})), ...[...raw.nodes.values()].map(n => ({u: lotUse(n.tags), p: [P(n)]}))].filter(x => x.u && x.p.length).map(x => ({...x, a: x.p.length > 2 ? area(x.p) : 0})).sort((a, b) => a.a - b.a), parking = [];
  for (const {t, p} of shape) {
    if (t.amenity !== 'parking' && t.building !== 'parking' || /^(street_side|lane|on_kerb|half_on_kerb|shoulder|layby)$/.test(t.parking) || t.access === 'no') continue;
    const q = clipPoly(p, box), c = q.length > 2 && centreOf(p), name = (t.name || '').slice(0, 40); if (!c || !within(c)) continue;
    const real = parseInt(t.capacity, 10), high = parseInt(t['parking:levels'] || t['building:levels'], 10) || (t.parking === 'multi-storey' || t.building ? 4 : 1), places = real > 0 ? Math.min(real, T.MOST_PLACES) : Math.min(T.fitting(p) * Math.min(high, 15), T.MOST_PLACES);
    if (places < (flat ? 60 : 10) || parking.some(o => inside(c, o.pts))) continue;
    const said = /^(train|tram|subway|metro|light_rail|rail)$/.test(t.park_ride) ? 'rail' : SAYS.find(([, r]) => r.test(name + ' ' + (t.operator || '')))?.[0], reach = o => o.p.length > 2 ? Math.min(near(c, [...o.p, o.p[0]]), ...p.map(k => near(k, [...o.p, o.p[0]]))) : Math.min(dist(c, o.p[0]), ...p.map(k => dist(k, o.p[0])));
    let use = said || around.find(o => o.p.length > 2 && (o.u !== 'shop' || o.a < 1e5) && inside(c, o.p))?.u;
    if (!use) { let d = 100; for (const o of around) { if (o.a > 1e5 && o.u === 'shop' || dist(o.p[0], c) > 1500) continue; const k = reach(o); if (k < d && (o.u !== 'shop' || t.access === 'customers' || k < 30)) { d = k; use = o.u; } } }      // shops are everywhere in a town centre, so they have to be close, and a shopping district says nothing
    parking.push({use: use || 'general', places, ...(real > 0 ? {} : {guess: true}), name, x: R1(c[0]), y: R1(c[1]), pts: round(simplifyRing(q, flat ? 3 : .8))});
    const into = comesOut(p); if (into.length) parking[parking.length - 1].into = into;
  }
  // The reason to drive to a place and how many people it draws, or null when nobody drives there.
  // the places people drive to, as [reason, x, y, name, weight]
  const kindOf = t => {
    const a = t.amenity, h = t.healthcare;
    if (/^(fast_food|food_court|ice_cream)$/.test(a)) return ['fast', 1];
    if (/^(restaurant|cafe)$/.test(a)) return ['eat', 1];
    if (/^(pub|bar|nightclub|biergarten)$/.test(a)) return ['pub', 1];
    if (a === 'hospital' || h === 'hospital' || t.building === 'hospital') return ['hospital', 12];
    if (/^(clinic|doctors)$/.test(a) || /^(clinic|doctor|centre)$/.test(h)) return ['hospital', 1];
    if (/^(school|college|university)$/.test(a)) return ['school', 4];
    if (a === 'kindergarten') return ['school', 1];
    if (t.shop && !/^(vacant|no)$/.test(t.shop)) return ['shop', {mall: 15, supermarket: 8, department_store: 8, doityourself: 6, furniture: 3, garden_centre: 3, convenience: 2}[t.shop] || 1];
    return /^(marketplace|pharmacy)$/.test(a) ? ['shop', 1] : null;
  };
  const targets = [], met = new Map();
  for (const [t, p] of [...shape.map(s => [s.t, s.p.length ? centreOf(s.p) : null]), ...[...raw.nodes.values()].filter(n => n.tags.amenity || n.tags.shop || n.tags.healthcare).map(n => [n.tags, P(n)])]) {
    const k = p && within(p) && kindOf(t); if (!k) continue;
    const name = (t.name || t.brand || '').slice(0, 40), id = k[0] + name, same = met.get(id) || []; met.set(id, same);
    if (name && same.some(q => dist(p, q) < 150)) continue;      // the building, its grounds and its entrance are one place
    same.push(p); targets.push([k[0], R1(p[0]), R1(p[1]), name, k[1]]);
  }
  const points = [...raw.nodes.values()].filter(n => Object.keys(n.tags).length && within(P(n))).map(n => ({p: n.p, u: use(n.tags)})).filter(x => x.u);
  // A building without a clear use gets it from the places inside it, or else from the land it stands on.
  const buildings = [], green = [], water = [], zones = [];
  const homes = grid(land.filter(l => area(l.p) < 4e5), l => l.p, 200), wide = land.filter(l => area(l.p) >= 4e5), dots = grid(points, q => [q.p]);
  for (const s of shape) {
    const t = s.t; if (t.building === 'no' || !s.p.some(p => within(p, 50)) && area(s.p) < 1e4) continue;
    const keep = (list, min, tol, more) => { const q = clipPoly(s.p, box); if (q.length > 2 && area(q) > min) { const r = simplifyRing(q, tol); if (r.length > 2) list.push(more ? {...more(), pts: round(r)} : round(r)); } };
    if (flat && t.building) continue;
    if (flat && LAND[t.landuse]) { keep(zones, 400, 3, () => ({use: LAND[t.landuse]})); continue; }
    if (t.building && !/^(roof|carport|garage|garages|shed)$/.test(t.building)) keep(buildings, 30, .8, () => {
      let u = use(t);
      if (!u) {
        const xs = s.p.map(p => p[0]), ys = s.p.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), votes = {};
        for (const q of x1 - x0 < 80 && y1 - y0 < 80 ? dots([(x0 + x1) / 2, (y0 + y1) / 2]) : points) if (q.p[0] > x0 && q.p[0] < x1 && q.p[1] > y0 && q.p[1] < y1 && inside(q.p, s.p)) votes[q.u] = (votes[q.u] || 0) + 1;
        const c = centreOf(s.p), on = homes(c).find(l => inside(c, l.p)) || land.find(l => l.a < 4e5 && l.p.length && dist(l.p[0], c) < 900 && inside(c, l.p)) || wide.find(l => inside(c, l.p)), flats = parseInt(t['building:levels'], 10) > 2 && on && on.u === 'home';
        const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
        u = flats ? 'home' : top ? top[0] : on ? on.u : 'other';
      }
      return {use: u};
    });
    else if (t.natural === 'water' || t.waterway === 'riverbank' || t.landuse === 'reservoir' || t.landuse === 'basin') keep(water, flat ? 900 : 60, flat ? 3 : .6);
    else if (Object.keys(GREEN).some(k => GREEN[k].includes(t[k]))) keep(green, flat ? 1500 : 40, flat ? 3 : .6);
  }
  for (const w of raw.ways.values()) if (['river', 'canal'].includes(w.tags.waterway) && !w.tags.tunnel) for (const c of clipLine(line(w), boxes)) {
    if (water.some(p => inside(mid(c.pts), p))) continue;
    const h = (parseFloat(w.tags.width) || (w.tags.waterway === 'river' ? 24 : 10)) / 2, p = simplify(c.pts, 1);
    water.push(round([...T.offsetLine(p, h), ...T.offsetLine(p, -h).reverse()]));
  }
  const paths = [];                                              // the lanes inside a car park belong to it and are no streets of their own
  if (!flat) for (const w of raw.ways.values()) if (['pedestrian', 'service'].includes(w.tags.highway) && w.tags.area !== 'yes') for (const c of clipLine(line(w), boxes)) if (plen(c.pts) > 3 && !(w.tags.service === 'parking_aisle' && parking.some(o => inside(mid(c.pts), o.pts)))) paths.push(round(simplify(c.pts, 2)));

  const level = {format: 1, reads: READS, ...(want.flow ? {flow: want.flow} : {}), title: want.name || '', drive_side: want.side === 'left' || want.side === 'right' ? want.side : guessSide(cx, cy), source: '© OpenStreetMap contributors (ODbL)', size: box.map(R1), at: [+cy.toFixed(5), +cx.toFixed(5)], units: miles ? 'mph' : 'kmh',
    nodes, roads, bus_lines: [], side_streets: decor.map(p => round(simplify(p, 2))), paths, buildings, water, green, zones, targets, ...(parking.length ? {parking} : {}), span: Math.round(span), detail: details[0],
    places: [...raw.nodes.values()].filter(n => n.tags.place && n.tags.name && /^(suburb|quarter|neighbourhood|town|village|city)$/.test(n.tags.place) && within(P(n))).map(n => ({name: n.tags.name, x: R1(n.p[0]), y: R1(n.p[1]), k: n.tags.place === 'city' ? 3 : /^(suburb|town|village)$/.test(n.tags.place) ? 2 : 1}))};
  level.places.sort((a, b) => b.k - a.k); if (big) level.big = true;
  if (zones0) { level.zoned = zones0; level.title = level.title.replace(/, [\d.]+ km$/, `, ${Math.round(span / 1000)} km`); }
  level.bus_lines = busLines(raw, level, line);
  level.bus_every = Math.max(big ? 600 : 480, Math.round(level.bus_lines.length * 20 / Math.max(1, span * span / 2e6)));
  // a real roundabout is rebuilt at its own size, or a little smaller where its neighbours are close
  let lost = 0; const net = new T.Network(level, null);
  for (const id of net.badRings || []) {
    const r = level.nodes[id].ring; let ok = false;
    for (const q of [r.r, 24, 20, 16, 14, 12]) if (q <= r.r && T.ringFits(level, id, {...r, r: q})) { level.nodes[id].ring = {...r, r: q}; ok = true; break; }
    if (!ok) { delete level.nodes[id].ring; lost++; }
  }
  while ((new T.Network(level, null).badRings || []).length) { for (const id of new T.Network(level, null).badRings) { delete level.nodes[id].ring; lost++; } }   // neighbours in each other's way
  if (lost) notes.push(`${lost} real roundabout${lost > 1 ? 's' : ''} sit${lost > 1 ? '' : 's'} too close to other junctions, so ${lost > 1 ? 'they are' : 'it is'} shown as a plain junction.`);
  if (!level.title && big) { const near = level.places.filter(p => p.k > 1).sort((a, b) => b.k - a.k || Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0]; if (near) level.title = `${near.name}, ${Math.round(span / 1000)} km`; }
  if (!level.title) { const by = {}; for (const e of edges) if (e.name) by[e.name] = (by[e.name] || 0) + e.len * (e.lanes[0] + e.lanes[1]); level.title = Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0] || 'My map'; }
  level.notes = notes;
  return level;
}

// Follow each bus line of the map along the finished streets.
function busLines(raw, level, line) {
  const out = [], known = new Set(), D = level.roads.flatMap((r, i) => [0, 1].filter(d => r.lanes[d]).map(d => ({i, d, from: d ? r.b : r.a, to: d ? r.a : r.b, len: plen(r.pts)})));
  const keys = new Map(D.map(x => [x.i * 2 + x.d, x])), key = (i, d) => keys.get(i * 2 + d), roadsNear = grid(level.roads.map((r, i) => ({r, i})), x => x.r.pts), STEP = level.big ? 14 : 6, from = new Map();
  for (const x of D) { if (!from.has(x.from)) from.set(x.from, []); from.get(x.from).push(x); }
  // The stretch of street at point p for somebody driving in direction h, or null.
  const locate = (p, h) => {
    let best = null;
    roadsNear(p).forEach(({r, i}) => {
      const d = near(p, r.pts); if (d > 12 || best && d >= best.d) return;
      const s = project(p, r.pts), c = lengths(r.pts), g = unit(sample(r.pts, c, Math.max(s - 2, 0)), sample(r.pts, c, Math.min(s + 2, c[c.length - 1]))), dot = g[0] * h[0] + g[1] * h[1];
      if (Math.abs(dot) < .7 || !r.lanes[dot > 0 ? 0 : 1]) return;
      best = {d, x: key(i, dot > 0 ? 0 : 1)};
    });
    return best && best.x;
  };
  const path = (a, b) => {                // shortest way from one stretch to the next
    const cost = new Map([[a, 0]]), prev = new Map(), open = [a];
    while (open.length) {
      open.sort((x, y) => cost.get(y) - cost.get(x)); const x = open.pop();
      if (x === b) { const r = []; for (let k = b; k !== a; k = prev.get(k)) r.unshift(k); return r; }
      if (level.nodes[x.to].gate || cost.get(x) > (level.big ? 1500 : 500)) continue;
      for (const y of from.get(x.to) || []) if (y.i !== x.i) { const c = cost.get(x) + y.len; if (c < (cost.get(y) ?? Infinity)) { if (!cost.has(y)) open.push(y); cost.set(y, c); prev.set(y, x); } }
    }
    return null;
  };
  for (const rel of raw.rels) {
    if (rel.tags.type !== 'route' || rel.tags.route !== 'bus' || /^N/.test(rel.tags.ref || 'N')) continue;
    const ways = rel.members.filter(m => m.type === 'way' && raw.ways.has(m.ref) && !/^(platform|stop)/.test(m.role)).map(m => raw.ways.get(m.ref)), chain = [];
    ways.forEach((w, k) => {
      const c = w.refs.slice(), end = chain.length ? chain[chain.length - 1].at(-1) : null;
      if (end && end === c.at(-1)) c.reverse();
      else if (!end || end !== c[0]) { const n = ways[k + 1]?.refs; if (n && (c[0] === n[0] || c[0] === n.at(-1))) c.reverse(); chain.push(c); return; }
      chain[chain.length - 1].push(...c.slice(1));
    });
    const seen = [];
    for (const c of chain) {
      const p = line({refs: c}); if (p.length < 2) continue;
      const L = lengths(p), n = L[L.length - 1];
      for (let s = 3; s < n; s += STEP) {
        const q = sample(p, L, s); if (q[0] < level.size[0] || q[0] > level.size[2] || q[1] < level.size[1] || q[1] > level.size[3]) continue;
        const x = locate(q, unit(sample(p, L, s - 2), sample(p, L, Math.min(s + 2, n))));
        if (x) { if (seen.length && seen.at(-1)[0] === x) seen.at(-1)[1]++; else seen.push([x, 1]); }
      }
    }
    let legs = [];
    for (const [x, n] of seen) {
      if (n * STEP < Math.min(14, x.len * .4) || legs.at(-1) === x) continue;
      if (!legs.length) { legs = [x]; continue; }
      const via = path(legs.at(-1), x); if (via) legs.push(...via);
    }
    if (legs.length < 2 || new Set(legs).size !== legs.length || !level.nodes[legs[0].from].gate || !level.nodes[legs.at(-1).to].gate) continue;
    const stops = [];
    for (const m of rel.members) if (m.type === 'node' && /^stop/.test(m.role) && raw.nodes.has(m.ref)) {
      const p = line({refs: [m.ref]})[0]; let best = 12, k = -1; legs.forEach((x, i) => { const d = near(p, level.roads[x.i].pts); if (d < best) { best = d; k = i; } });
      if (k >= 0) { const s = project(p, level.roads[legs[k].i].pts); stops.push([k, Math.round((legs[k].d ? legs[k].len - s : s) * 10) / 10]); }
    }
    const same = [rel.tags.ref, legs[0].i, legs.at(-1).i].join('|'); if (known.has(same)) continue; known.add(same);   // variants of one line
    out.push({ref: String(rel.tags.ref).slice(0, 6), to: rel.tags.to || '', legs: legs.map(x => [x.i, x.d]), stops: stops.sort((a, b) => a[0] - b[0] || a[1] - b[1])});
  }
  return out;
}

// How much traffic? Nobody counted it here, so pick the amount at which the rush hour is busy but still moves.
async function findFlow(level, step, per) {                      // not when the amount is known already, from a shared link. per: vehicles an hour for each km of lane that a smaller map of this place could take
  if (level.flow) return level.flow;
  if (level.big) {                                               // start from the length of the lanes, then see what still moves
    let km = 0; for (const r of level.roads) for (let i = 1; i < r.pts.length; i++) km += dist(r.pts[i - 1], r.pts[i]) * (r.lanes[0] + r.lanes[1]) / 1000;
    const base = new T.Network(level, null); const far = level.span > 10500;       // trips are longer there, so fewer of them fill the roads
    let low = km * (per ? per * (far ? .2 : .4) : far ? .6 : 2), high = km * (per ? per * 1.3 : far ? 7 : 16), best = low; const tries = per ? 3 : 4, full = n => Math.max(12, n * .045);
    for (let k = 0; k < tries; k++) {
      level.flow = Math.round(Math.sqrt(low * high)); await (step && step(k / tries));
      const sim = new T.Sim(new T.Network(level, null), new T.Demand(base, 5, {time: 'morning', volume: 1, accidents: 'off'}));
      sim.prefill(40); let ok = sim.count < 6500;
      for (let i = 1; ok && i <= 4800; i++) { sim.step(); if (far && i % 600 === 0 && sim.stuck + sim.waiting.length > full(sim.count) * 2) ok = false; }      // on a huge map it pays to stop once it is clearly too much
      if (ok && sim.stuck + sim.waiting.length < full(sim.count)) best = low = level.flow; else high = level.flow;
    }
    return level.flow = Math.round(best / 50) * 50;
  }
  let low = 300, high = 9000, best = 600;
  for (let k = 0; k < 7; k++) {
    level.flow = Math.round(Math.sqrt(low * high)); await (step && step(k / 7));
    const r = T.measure(level, null, 5, {time: 'morning', volume: 1, accidents: 'off'}, 12);
    if (r.made && r.lost < 62 && r.stuck + r.waiting < Math.max(6, r.made * .04)) { best = low = level.flow; } else high = level.flow;
  }
  return level.flow = Math.round(best / 50) * 50;
}
// A street that no other street joins is one street, also where the map has it in pieces. whole(map) gives the map with such pieces joined,
// whole(map).from says which old streets each new one is made of. The longest piece decides the lanes and the name. Where the pieces have other limits, signs along the street say so. Pieces stay
// apart where the street starts to be one-way or to have a direction for buses only, goes onto a bridge, or turns a sharp corner.
const wholes = new WeakMap();
function whole(map) {
  if (wholes.has(map)) return wholes.get(map);
  const size = r => T.lengths(r.pts).pop(), flip = q => ({...q, r: {...q.r, a: q.r.b, b: q.r.a, pts: q.r.pts.slice().reverse(), lanes: q.r.lanes.slice().reverse(), ...(q.r.only ? {only: q.r.only.slice().reverse()} : {}), ...T.postsTurned(q.r, size(q.r))}, parts: q.parts.slice().reverse().map(x => ({...x, turned: !x.turned}))});
  const at = map.nodes.map(() => []), all = map.roads.map((r, i) => ({r, main: size(r), parts: [{i, turned: false, size: size(r)}]})); for (const q of all) { at[q.r.a].push(q); at[q.r.b].push(q); }
  // What stands along two pieces that become one street. L: the length of the first one
  const both = (x, y, kmh, L) => {
    const o = {limits: undefined}; for (const k of ['bumps', 'walks']) o[k] = x[k] || y[k] ? [...(x[k] || []), ...(y[k] || []).map(m => m + L)] : undefined;
    for (const d of [0, 1]) if (x.lanes[d]) { const S = signsFor(d ? [...pace(y, 1), ...pace(x, 1)] : [...pace(x, 0), ...pace(y, 0)], kmh); if (S.length) (o.limits = o.limits || {})[d] = S; } return o;
  };
  const gone = new Set(), live = new Set(all);
  map.nodes.forEach((n, k) => {
    let [x, y] = at[k]; if (at[k].length !== 2 || x === y || n.gate || n.signal || n.ring || n.mini) return;
    if (!x.r.round !== !y.r.round || x.r.round && x.r.lanes.join() !== y.r.lanes.join()) return;      // a large roundabout can have more lanes on a part of it
    const was = [x, y]; if (x.r.b !== k) x = flip(x); if (y.r.a !== k) y = flip(y);
    if (x.r.a === y.r.b || x.r.level !== y.r.level || x.r.lanes.some((v, d) => !v !== !y.r.lanes[d] || !x.r.only?.[d] !== !y.r.only?.[d])) return;
    const P = x.r.pts, Q = y.r.pts, c = T.lengths(P), e = T.lengths(Q), a = T.unit(T.sample(P, c, Math.max(0, c.at(-1) - 8)), P.at(-1)), b = T.unit(Q[0], T.sample(Q, e, Math.min(8, e.at(-1)))); if (a[0] * b[0] + a[1] * b[1] < .5) return;
    const main = x.main >= y.main ? x : y, q = {r: {...main.r, a: x.r.a, b: y.r.b, pts: [...P, ...Q.slice(1)], name: main.r.name || x.r.name || y.r.name, ...both(x.r, y.r, main.r.kmh, c.at(-1))}, main: main.main, parts: [...x.parts, ...y.parts]};
    gone.add(k); live.add(q); for (const o of was) live.delete(o); for (const j of new Set([q.r.a, q.r.b])) at[j] = at[j].map(o => was.includes(o) ? q : o);
  });
  if (!gone.size) { wholes.set(map, map); return map; }
  const list = [...live].sort((x, y) => Math.min(...x.parts.map(p => p.i)) - Math.min(...y.parts.map(p => p.i))), num = []; let n = 0; map.nodes.forEach((_, i) => { num[i] = gone.has(i) ? -1 : n++; });
  const where = new Map(); list.forEach((q, j) => { const L = q.parts.reduce((s, p) => s + p.size, 0); let s = 0; for (const p of q.parts) { where.set(p.i, {j, turned: p.turned, from: p.turned ? L - s - p.size : s, back: p.turned ? s : L - s - p.size}); s += p.size; } });
  const out = {...map, nodes: map.nodes.filter((_, i) => !gone.has(i)), roads: list.map(q => ({...q.r, a: num[q.r.a], b: num[q.r.b]}))};
  out.bus_lines = (map.bus_lines || []).map(line => {
    const legs = [], of = []; for (const [i, d] of line.legs) { const w = where.get(i), e = w.turned ? 1 - d : d, l = legs[legs.length - 1]; if (!l || l[0] !== w.j || l[1] !== e) legs.push([w.j, e]); of.push([legs.length - 1, d ? w.back : w.from]); }
    return {...line, legs, stops: line.stops.map(([k, m]) => [of[k][0], Math.round((of[k][1] + m) * 10) / 10])};
  });
  Object.defineProperty(out, 'from', {value: list.map(q => q.parts.map(p => p.i))});      // not copied into workers or files
  Object.defineProperty(out, 'gone', {value: [...gone]}); wholes.set(map, out); return out;
}
// Takes a plan made on the map with its pieces over to the map with whole streets. Where somebody changed one piece, the street stays split.
function planOnWhole(map, plan) {
  const to = whole(map), p = JSON.parse(JSON.stringify(plan)); if (to === map || !Object.keys(p.nodes || {}).length && !Object.keys(p.roads || {}).length) return p;
  const before = T.extend(map, p), splits = [];      // near: these may stand close to a junction
  let id = Math.max(0, ...(p.built || []).map(b => b.id));
  for (const parts of to.from) if (parts.length > 1) {
    const mine = before.roads.map((r, i) => i).filter(i => parts.includes(before.roads[i].root ?? i)); if (!mine.some(i => p.roads[i])) continue;
    const main = parts.reduce((a, b) => T.lengths(map.roads[a].pts).pop() >= T.lengths(map.roads[b].pts).pop() ? a : b);
    for (const i of mine) { const e = p.roads[i] = {...p.roads[i]}, r = before.roads[i]; if (r.lanes.join() !== map.roads[main].lanes.join()) e.lanes = e.lanes || r.lanes.slice(); if (r.kmh !== map.roads[main].kmh) e.kmh = e.kmh || r.kmh; }
    for (const n of to.gone) if (parts.filter(i => map.roads[i].a === n || map.roads[i].b === n).length === 2) splits.push({id: ++id, type: 'split', near: true, pts: [[map.nodes[n].x, map.nodes[n].y]]});
  }
  const q = carryPlan(map, to, p, splits).plan; for (const i in q.roads) if (!Object.keys(q.roads[i]).length) delete q.roads[i]; return q;
}
// Takes a plan made on an older copy of a map over to a fresh one. Streets and junctions are found again by where they are.
// old can also be the marks from a shared link, see marksOf.
function carryPlan(old, fresh, plan, more = []) {                 // more: splits to add
  const at = old.at && fresh.at ? [(old.at[1] - fresh.at[1]) * 111320 * Math.cos(fresh.at[0] * Math.PI / 180), (fresh.at[0] - old.at[0]) * 110574] : [0, 0], mv = p => [p[0] + at[0], p[1] + at[1]];
  const spot = (l, n) => [l.nodes[n].x, l.nodes[n].y], mid = r => { if (r.mid) return r.mid; const c = T.lengths(r.pts); return T.sample(r.pts, c, c[c.length - 1] / 2); };
  // A plan that takes streets away may have gaps that lock somebody out. It had them before, so they are no reason to leave something out.
  const gaps = (plan.built || []).some(b => b.type === 'gone' || b.type === 'move'), fits = (l, p, base) => T.check(l, p, base, gaps);
  // Drawn roads move over first, because the numbers of everything else depend on them.
  const built = [], plain = fresh; for (const b of [...more, ...(plan.built || [])]) { const put = L => L.map(p => [...mv(p).map(v => Math.round(v * 10) / 10), ...p.slice(2)]), q = {...b, pts: put(b.pts), ...(b.to ? {to: put(b.to)} : {})}; if (!fits(fresh, {nodes: {}, roads: {}, built: [...built, q]}, new T.Network(fresh, null)) && (!['gone', 'level', 'move'].includes(q.type) || T.extend(fresh, {built: [...built, q]}).roads.some(r => r.gone === q.id || r.lifted === q.id || r.moved?.includes(q.id)))) built.push(q); }
  if (!old.marks) old = T.extend(old, plan); fresh = T.extend(fresh, {built});
  const N = new Map(), R = new Map();
  // Number of the same junction or street on the fresh map. Junctions may have moved 12 m. A street may also be drawn the other way round.
  const node = n => { if (!N.has(n)) { const p = old.nodes[n] && mv(spot(old, n)); let b = -1, d = 12; if (p) fresh.nodes.forEach((q, i) => { const k = q.gate ? 1e9 : dist(p, [q.x, q.y]); if (k < d) { d = k; b = i; } }); N.set(n, b); } return N.get(n); };
  const road = i => {                                            // [new number, turned round?]. Of two one-way streets that lie on each other, the one drawn the same way is the right one
    if (!R.has(i)) {
      const r = old.roads[i]; let b = null, d = 60;
      if (r) { const A = mv(spot(old, r.a)), B = mv(spot(old, r.b)), M = mv(mid(r)); fresh.roads.forEach((q, j) => { if (q.gone) return; const a = spot(fresh, q.a), z = spot(fresh, q.b); if (dist(a, A) > 60 && dist(a, B) > 60) return; const m = dist(mid(q), M); for (const [x, y, turned] of [[A, B, false], [B, A, true]]) { const e = Math.max(dist(a, x), dist(z, y)), k = m + e + (turned ? .1 : 0); if (e < 30 && m < 35 && k < d) { d = k; b = [j, turned]; } } }); }
      R.set(i, b);
    }
    return R.get(i);
  };
  // Lane connections name links and lanes ("r12>:0"), so they need the new numbers too.
  const ref = t => {
    let m = t.match(/^r(\d+)([<>]):(\d)$/); if (m) { const r = road(+m[1]); return r && `r${r[0]}${r[1] ? m[2] === '>' ? '<' : '>' : m[2]}:${m[3]}`; }
    m = t.match(/^o(\d+):(\d+)>:(\d)$/); const n = m ? node(+m[1]) : -1, r = m && road(+m[2]); return n >= 0 && r ? `o${n}:${r[0]}>:${m[3]}` : null;
  };
  const lanes = o => { const q = {}; for (const l in o) { const list = o[l].map(ref); if (list.some(x => !x)) return null; q[l] = list; } return q; };
  const items = [];
  for (const n in plan.nodes || {}) {
    const e = JSON.parse(JSON.stringify(plan.nodes[n])), k = node(+n); let ok = k >= 0;
    for (const f of ['signs', 'joins']) if (e[f]) { const q = {}; for (const a in e[f]) { const r = road(+a), v = f === 'joins' ? lanes(e[f][a]) : e[f][a]; if (!r || !v) ok = false; else q[r[0]] = v; } e[f] = q; }
    if (e.ring?.more) { const q = {}; for (const a in e.ring.more) { const r = road(+a); if (r) q[r[0]] = e.ring.more[a]; else ok = false; } e.ring.more = q; }
    if (e.stages) e.stages = e.stages.map(s => { const q = {}; for (const a in s) { const r = road(+a), v = Array.isArray(s[a]) ? s[a].map(b => road(+b)?.[0]) : s[a]; if (!r || Array.isArray(v) && v.includes(undefined)) ok = false; else q[r[0]] = v; } return q; });
    items.push(ok ? ['nodes', k, e] : null);
  }
  for (const i in plan.roads || {}) {
    const e = JSON.parse(JSON.stringify(plan.roads[i])), k = road(+i); let ok = !!k;
    if (e.joins) for (const d in e.joins) { e.joins[d] = lanes(e.joins[d]); if (!e.joins[d]) ok = false; }
    if (e.exits) for (const d in e.exits) for (const l in e.exits[d]) { const L = e.exits[d][l].map(a => road(a)?.[0]); if (L.includes(undefined)) ok = false; e.exits[d][l] = L; }
    if (ok && k[1]) {
      for (const f of ['lanes', 'bus', 'only']) if (e[f]) e[f].reverse();
      const L = Math.round(old.roads[i].len ?? T.lengths(old.roads[i].pts).pop());
      if (e.bumps) e.bumps = e.bumps.map(m => L - m).reverse();
      if (e.walks) e.walks = e.walks.map(w => ({...w, at: L - w.at})).reverse();
      for (const f of ['arrows', 'joins', 'extra', 'leave', 'first', 'exits', 'limits']) if (e[f]) { const q = {}; for (const d in e[f]) q[1 - d] = e[f][d]; e[f] = q; }
      if (e.off) e.off = T.postsTurned(e.off, L);
    }
    items.push(ok ? ['roads', k[0], e] : null);
  }
  const base = new T.Network(plain, null), out = {nodes: {}, roads: {}, ...(built.length ? {built} : {})}, put = (p, L) => { for (const [k, i, e] of L) p[k][i] = e; return p; }, found = items.filter(Boolean);
  const all = put({...out, nodes: {}, roads: {}}, found); let kept = found.length;
  if (!fits(fresh, all, base)) Object.assign(out, all);       // usually everything still fits together
  else { kept = 0; for (const x of found) { const p = put({...out, nodes: {...out.nodes}, roads: {...out.roads}}, [x]); if (!fits(fresh, p, base)) { Object.assign(out, p); kept++; } } }
  for (const k of ['days', 'kinds']) if (plan[k]) out[k] = JSON.parse(JSON.stringify(plan[k]));
  const doors = a => a.doors ? {doors: a.doors.map(d => ({...d, at: mv(d.at).map(v => Math.round(v * 10) / 10)}))} : {};      // the roads linked to an area
  if (plan.areas) out.areas = plan.areas.map(a => ({...a, ...doors(a), pts: a.pts.map(p => mv(p).map(Math.round))}));
  let edges = []; if (plan.edges) { edges = T.matchEdges(T.edgesOf(plain), plan.edges.map(e => ({...e, at: mv(e.at)})), 60).map(([E, e]) => ({...e, at: E.at.map(Math.round)})); if (edges.length) out.edges = edges; }
  if (plan.lots) { const lots = T.matchEdges((plain.parking || []).map(o => ({at: [o.x, o.y]})), plan.lots.map(e => ({...e, ...doors(e), at: mv(e.at)})), 30).map(([E, e]) => ({...e, at: E.at.map(Math.round)})); if (lots.length) out.lots = lots; }
  return {plan: out, kept: kept + built.length + edges.length, all: items.length + (plan.built || []).length + (plan.edges || []).length};
}
// ---- a city in a link ----
// Where the junctions and streets are that a plan names, in whole metres. level: the map with the drawn roads of the plan in it. A link carries
// these instead of the map, so that the plan finds its streets on a fresh copy. Junctions: {number: [x, y]}. Streets: {number: [both ends, middle, length]}.
function marksOf(level, plan) {
  const N = new Set(Object.keys(plan.nodes || {})), R = new Set(Object.keys(plan.roads || {})), n = {}, r = {}, R0 = v => Math.round(v) || 0;
  for (const e of Object.values(plan.nodes || {})) for (const o of [e.signs, e.joins, e.ring?.more, ...(e.stages || [])]) for (const a in o) { R.add(a); if (Array.isArray(o[a])) o[a].forEach(b => R.add(String(b))); }      // everything that names a street
  for (const e of Object.values(plan.roads || {})) for (const L of Object.values(e.exits || {})) Object.values(L).flat().forEach(a => R.add(String(a)));
  const text = JSON.stringify([plan.nodes, plan.roads]); for (const m of text.matchAll(/"r(\d+)[<>]:\d"/g)) R.add(m[1]); for (const m of text.matchAll(/"o(\d+):(\d+)>:\d"/g)) { N.add(m[1]); R.add(m[2]); }
  for (const k of N) if (level.nodes[k]) n[k] = [level.nodes[k].x, level.nodes[k].y].map(R0);
  for (const k of R) if (level.roads[k]) { const q = level.roads[k], a = level.nodes[q.a], b = level.nodes[q.b], c = T.lengths(q.pts), L = c[c.length - 1]; r[k] = [a.x, a.y, b.x, b.y, ...T.sample(q.pts, c, L / 2), L].map(R0); }
  return {n, r};
}
// The same marks as a map that carryPlan can take for the old one.
function mapOfMarks({n, r}, at) {
  const old = {marks: true, at, nodes: {}, roads: {}}, ok = (q, k) => Array.isArray(q) && q.length === k && q.every(Number.isFinite);
  for (const k in n) if (ok(n[k], 2)) old.nodes[k] = {x: n[k][0], y: n[k][1]};
  for (const k in r) if (ok(r[k], 7)) { const q = r[k]; old.nodes[k + 'a'] = {x: q[0], y: q[1]}; old.nodes[k + 'b'] = {x: q[2], y: q[3]}; old.roads[k] = {a: k + 'a', b: k + 'b', mid: [q[4], q[5]], len: q[6]}; }
  return old;
}
// Anything as text that fits in a link: JSON, packed, in base64 with the letters that addresses allow. The first letter says if it is packed.
async function toLink(o) {
  let b = new TextEncoder().encode(JSON.stringify(o)), how = 'j';
  try { b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); how = 'z'; } catch {}      // older browsers can't pack
  let s = ''; for (const v of b) s += String.fromCharCode(v);
  return how + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// And back. Fails when the text is damaged, or unpacks to more than any real plan.
async function fromLink(t) {
  let b = Uint8Array.from(atob(t.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  if (t[0] === 'z') {
    const from = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
    for (;;) { const {done, value} = await from.read(); if (done) break; parts.push(value); if ((n += value.length) > 4e6) { from.cancel(); throw new Error('too long'); } }
    b = new Uint8Array(await new Blob(parts).arrayBuffer());
  } else if (t[0] !== 'j') throw new Error('not a link of ours');
  return JSON.parse(new TextDecoder().decode(b));
}
// Map files are kept packed, so that more zones can be joined to them later.
const pack = async text => typeof CompressionStream === 'undefined' ? new Blob([text], {type: 'text/plain'}) : new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')), {headers: {'content-type': 'application/gzip'}}).blob();
const unpack = async b => typeof b === 'string' ? b : b.type === 'application/gzip' ? new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text() : b.text();
// Kilometres of lane on a map, a measure of how much traffic it can take.
const lanesKm = level => { let km = 0; for (const r of level.roads) for (let i = 1; i < r.pts.length; i++) km += dist(r.pts[i - 1], r.pts[i]) * (r.lanes[0] + r.lanes[1]) / 1000; return km; };
T.NEWS = NEWS; T.READS = READS; T.lacks = lacks; T.DRIVE = DRIVE; T.DETAIL = DETAIL; T.detailOr = detailOr; T.detailFor = detailFor; T.detailOf = detailOf; T.zoneDetails = zoneDetails; T.lanesKm = lanesKm; T.pack = pack; T.unpack = unpack; T.boxOf = boxOf; T.faulty = faulty; T.carryPlan = carryPlan; T.marksOf = marksOf; T.mapOfMarks = mapOfMarks; T.toLink = toLink; T.fromLink = fromLink; T.whole = whole; T.planOnWhole = planOnWhole; T.importOsm = importOsm; T.findFlow = findFlow;
})(Traffic);
