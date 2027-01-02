// The controls: choosing things on the map, changing them, and testing the plan.
{
const T = Traffic, $ = id => document.getElementById(id), panel = $('panel'), stage = $('stage');
// Everything that comes from a map, a plan or a person goes through esc before it becomes HTML.
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// A name as part of a file name: plain letters, digits and dashes. Can be empty.
const slug = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 50);
const clone = o => JSON.parse(JSON.stringify(o)), blank = () => ({form: 2, nodes: {}, roads: {}});      // form 2: numbers count on the map with whole streets, see T.whole
// Small things are kept in localStorage: options, plans and the list of maps. A browser may refuse, and then they last until the page closes.
const store = {get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }};
const HOME = window.LAB_HOME ?? /\.github\.io$/.test(location.hostname);      // on the person's own computer or a website of our own, where the page may download maps; elsewhere set LAB_HOME before this script
// A file of this site as text. The one-file copy made by tools/pack_home.py carries its files inside the page.
const own = async f => { const e = document.getElementById('own:' + f); if (e) return e.textContent; const r = await fetch(f); if (!r.ok) throw new Error('map file ' + r.status); return r.text(); };
const {tr, later, dec, said, named} = T;           // texts in the chosen language, see lang.js
const cap = s => s.charAt(0).toUpperCase() + s.slice(1), choices = L => L.map(([v, l]) => [v, tr(l)]);      // choices: a list for pickOne, kept in English
// What check() in sim.js and faulty() in import.js find wrong, in the chosen language.
const check = (...a) => said(T.check(...a)), faulty = text => said(T.faulty(text));
const view = new View(stage, $('ground'), $('live'));
const opt = {city: 'london', time: 'morning', volume: 1, accidents: 'off', speed: 4, pace: 5, theme: 'auto', ...store.get('ctl-options')};
if (![5, 10, 15].includes(opt.pace)) opt.pace = 5;
if (!T.TIMES[opt.time] && !/^day:\w+$/.test(opt.time)) opt.time = 'morning';
// map: the map as it is saved. level: the same with the roads of the plan drawn into it, see extend() in sim.js. base: its network as it is today. plan: the person's changes (see Network in sim.js). net: the network with the plan.
// sel: what is chosen, one of {node}, {road}, {car} or {area}. screen: which panel shows when nothing is chosen.
let map, level, base, plan = blank(), net, sim, undo = [], redo = [], sel = null, hover = null, screen = 'home', running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
// draft: lines that don't work yet, kept apart from the plan. joins: what lay() shows. grip: the dot being dragged. armed: a dot that was
// tapped and waits for its target. pull: a lane being added or removed. fly: the camera on its way.
let draft = null, joins = null, grip = null, armed = null, fly = null, pull = null;   // lane connections being drawn
// result: the last test. tried: the last "Try every type". busy: a long job, which blocks edits. load: number of the latest open().
let result = null, tried = null, busy = null, load = 0;
const cities = {}, SIZES = [[12, later('Small, 24 m')], [16, later('Medium, 32 m')], [22, later('Large, 44 m')], [30, later('Very large, 60 m')], [40, later('Huge, 80 m')], [50, later('Huge, 100 m')]];
const settings = () => ({time: T.TIMES[opt.time] ? opt.time : 'midday', volume: opt.volume, accidents: opt.accidents, areas: plan.areas || NONE, edges: plan.edges, lots: plan.lots, day: dayNow(), kinds: plan.kinds || null, from: sim ? sim.demand.clock / 3600 : 6, pace: 60 / opt.pace}), NONE = [];
let broken = null;                                  // who can't get through since a street was taken away, in words. null: everybody can
let pave = null, brush = null, sub = null;                         // a road being drawn, a sign to put up, the open part of the menu on the map
// tab: which half of the home panel is open, 'city' or 'plan'. places: what changes() gave when the panel was written. spot: the key of the place the pointer is on in that list.
let tab = 'city', places = [], spot = null, spotWait;
const folded = new Set();                          // places in the plan whose changes are folded away
let overZone = null, pen = null, knob = null;                     // an area being drawn, a corner being moved
// Steps of the sliders for an area.
const STEPS = [0, .25, .5, .75, 1, 1.5, 2, 3, 4, 6, 10];

// ---- names people can recognise ----
const roadsAt = n => level.roads.map((r, i) => ({r, i})).filter(x => !x.r.gone && (x.r.a === n || x.r.b === n));
// speeds are kept in km/h; people see the unit on the signs of that country
const MILE = 1.609344, miles = () => level.units === 'mph', unit = () => miles() ? 'mph' : 'km/h', shown = kmh => Math.round(miles() ? kmh / MILE : kmh);
const perWhat = () => miles() ? tr('mile') : 'km';
// Speed limits to choose from, in the country's own unit, with the present one among them.
const limits = now => { const near = v => Math.abs(shown(v) - shown(now)) < 1, L = miles() ? [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70].map(v => Math.round(v * MILE)) : [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120]; return [...L.filter(v => !near(v)), now].sort((a, b) => a - b).map(v => [v, `${shown(v)} ${unit()}`]); };
const roadName = i => named(level.roads[i].name) || tr('Unnamed street');
function nodeName(n) {
  const names = [...new Set(roadsAt(n).sort((a, b) => b.r.lanes[0] + b.r.lanes[1] - a.r.lanes[0] - a.r.lanes[1]).map(x => named(x.r.name)).filter(Boolean))];
  return names.length > 1 ? tr('{0} and {1}', names[0], names[1]) : names[0] ? tr('{0} junction', names[0]) : tr('Unnamed junction');
}
// The directions in words: on: by itself, low: inside a sentence, end: that end of a street, join and short: the part of a split street there.
const WAYS = {
  east: {on: later('Eastbound'), low: later('eastbound'), end: later('the east end'), join: later('Join the east part'), short: later('Join east part'), edge: later('To the east')},
  west: {on: later('Westbound'), low: later('westbound'), end: later('the west end'), join: later('Join the west part'), short: later('Join west part'), edge: later('To the west')},
  south: {on: later('Southbound'), low: later('southbound'), end: later('the south end'), join: later('Join the south part'), short: later('Join south part'), edge: later('To the south')},
  north: {on: later('Northbound'), low: later('northbound'), end: later('the north end'), join: later('Join the north part'), short: later('Join north part'), edge: later('To the north')}};
const bound = (i, dir) => tr(WAYS[wayTo(i, dir)].on), boundLow = (i, dir) => tr(WAYS[wayTo(i, dir)].low), endOf = i => tr(WAYS[wayTo(i, 1)].end);
// Where direction dir of street i leads: a key of WAYS.
function wayTo(i, dir) {
  const p = level.roads[i].pts, a = dir ? p[p.length - 1] : p[0], b = dir ? p[0] : p[p.length - 1];
  const x = b[0] - a[0], y = b[1] - a[1];
  return Math.abs(x) > Math.abs(y) ? x > 0 ? 'east' : 'west' : y > 0 ? 'south' : 'north';
}
// The streets at a junction, going round it, each with its letter and the link that leads in.
const approaches = n => {
  const c = level.nodes[n], ang = x => { const p = x.r.a === n ? x.r.pts : x.r.pts.slice().reverse(), q = T.sample(p, T.lengths(p), 15); return Math.atan2(q[1] - c.y, q[0] - c.x); };
  return roadsAt(n).map(x => ({...x, dir: x.r.b === n ? 0 : 1, t: ang(x)})).sort((a, b) => a.t - b.t).map((x, k) => ({...x, tag: 'ABCDEFGH'[k], link: net.along(x.i, x.dir).at(-1)}));
};
// The roundabout of a junction, what is there today, and what is there in the plan.
const ringOf = (p, n) => p.nodes[n]?.ring || level.nodes[n].ring;
const todayKind = n => level.nodes[n].ring ? 'ring' : level.nodes[n].mini ? 'mini' : n < map.nodes.length && base.nodes[n].phases.length ? 'lights' : 'priority';
const kindOf = n => { const e = plan.nodes[n]; return e && e.control || (level.nodes[n].ring ? 'ring' : level.nodes[n].mini ? 'mini' : level.nodes[n].signal && base.nodes[n].phases.length ? 'lights' : 'priority'); };

// The type of a junction without its lights: 'priority', 'mini', 'ring' or 'free' (no junction). All but the last can have lights. In a plan, lights on a plain junction
// are control: 'lights', and lights on a roundabout of either size are its steps (stages).
const shapeOf = n => { const k = kindOf(n); return k === 'lights' ? 'priority' : k; }, hasLights = n => kindOf(n) === 'lights' || net.nodes[n].steps.length > 0;

// ---- changing the plan ----
let toastEnd;
// A short message over the map. Longer texts stay longer.
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastEnd); toastEnd = setTimeout(() => { $('toast').hidden = true; }, Math.max(5000, text.length * 90)); }
const MAC = /Mac|iP(hone|ad)/.test(navigator.platform), ctrl = e => e.ctrlKey || MAC && e.metaKey;
// Does entry b of plan.built change anything? One on a street that is gone or runs elsewhere now does not. lv: the result of T.extend().
const works = (lv, b) => b.type === 'split' ? lv.nodes.some(n => n.split === b.id) : b.type === 'level' ? lv.roads.some(r => r.lifted === b.id) : b.type === 'move' ? lv.roads.some(r => r.moved?.includes(b.id)) : b.type !== 'gone' || lv.roads.some(r => r.gone === b.id);
// Removes everything from a plan that changes nothing, so that an undone edit leaves no trace.
function tidy(p, on = map) {
  if (p.built && !p.built.length) delete p.built;
  const lv = T.extend(on, p);
  if (p.built && !lv.wrong) { p.built = p.built.filter(b => works(lv, b)); if (!p.built.length) delete p.built; }      // on a road that is gone
  if (p.areas && !p.areas.length) delete p.areas;
  if (p.edges) { p.edges = p.edges.filter(e => e.in !== 1 || e.out !== 1); if (!p.edges.length) delete p.edges; }
  for (const a of [...(p.areas || []), ...(p.lots || [])]) if (a.doors) { a.doors = a.doors.filter(d => d.id === undefined || p.built?.some(b => b.id === d.id)); if (!a.doors.length) delete a.doors; }      // linked roads that are gone
  if (p.lots) { p.lots = p.lots.filter(e => e.use || e.places || e.doors); if (!p.lots.length) delete p.lots; }
  for (const k of ['days', 'kinds']) if (p[k] && !Object.keys(p[k]).length) delete p[k];
  for (const k of ['nodes', 'roads']) for (const i in p[k]) {
    const e = p[k][i]; if (!lv[k][i] || lv[k][i].gone) { if (!lv.wrong) delete p[k][i]; continue; }
    if (k === 'nodes' && lv.loose?.has(+i) && !lv.wrong) {        // a street was taken away here
      const arms = lv.roads.filter(r => !r.gone && (r.a === +i || r.b === +i)).length; if (arms < 3) { delete p[k][i]; continue; }
      for (const f of ['signs', 'joins']) for (const a in e[f]) if (lv.roads[a]?.gone) delete e[f][a];
    }
    if (k === 'roads' && !lv.wrong) {                            // no lane can lead into a street that was taken away
      for (const d in e.exits) for (const l in e.exits[d]) e.exits[d][l] = e.exits[d][l].filter(r => !lv.roads[r]?.gone);
      for (const d in e.joins) for (const l in e.joins[d]) e.joins[d][l] = e.joins[d][l].filter(t => !lv.roads[t.match(/^r(\d+)/)?.[1]]?.gone);
    }
    if (e.ring?.more) { const q = Object.fromEntries(Object.entries(e.ring.more).filter(([a, v]) => v && (lv.wrong || lv.roads[a] && !lv.roads[a].gone))); if (Object.keys(q).length) e.ring.more = q; else delete e.ring.more; }
    if (e.joins) for (const d in e.joins) { for (const l in e.joins[d]) if (!e.joins[d][l]?.length) delete e.joins[d][l]; if (!Object.keys(e.joins[d]).length) delete e.joins[d]; }
    if (e.first) for (const d in e.first) if (!e.first[d]?.length) delete e.first[d];
    if (e.exits) for (const d in e.exits) { for (const l in e.exits[d]) if (!e.exits[d][l]?.length) delete e.exits[d][l]; if (!Object.keys(e.exits[d]).length) delete e.exits[d]; }
    if (e.limits) for (const d in e.limits) if (!e.limits[d]?.length || !(e.lanes || lv.roads[i].lanes)[d]) delete e.limits[d];
    if (k === 'roads' && !lv.wrong) tidyPosts(e, lv.roads[i]);
    for (const f of ['bumps', 'walks']) if (e[f] && !e[f].length) delete e[f];
    for (const f of ['extra', 'leave']) for (const d in e[f]) { for (const s in e[f][d]) if (!e[f][d][s]) delete e[f][d][s]; if (!Object.keys(e[f][d]).length) delete e[f][d]; }
    if (e.stages) {                                              // streets that are gone have no lights
      const here = r => lv.roads[r] && !lv.roads[r].gone && (lv.roads[r].a === +i || lv.roads[r].b === +i);
      e.stages = e.stages.map(s => Object.fromEntries(Object.entries(s).filter(([r, m]) => m && here(r)).map(([r, m]) => [r, Array.isArray(m) ? m.filter(here) : m])));
      if (e.stages.length < 2 || !e.stages.some(s => Object.keys(s).length)) { delete e.stages; delete e.greens; } else delete e.split;
    }
    for (const f in e) if (e[f] === undefined || e[f] === null || typeof e[f] === 'object' && !Array.isArray(e[f]) && !Object.keys(e[f]).length) delete e[f];
    if (k === 'roads') { const r = lv.roads[i]; if (e.lanes && e.lanes[0] === r.lanes[0] && e.lanes[1] === r.lanes[1]) delete e.lanes; if (e.kmh === r.kmh && !r.limits) delete e.kmh; if (e.bus && !e.bus[0] && !e.bus[1]) delete e.bus; if (e.only && e.only.every((v, d) => !v === !r.only?.[d])) delete e.only; if (!e.noLorry === !r.noLorry) delete e.noLorry; if (!e.round === !r.round) delete e.round; }
    if (!Object.keys(e).length) delete p[k][i];
  }
  return p;
}
// The same for what stands along a street: a thing that was taken away and put back the same is no change, and nobody can take away what the map doesn't have.
function tidyPosts(e, r) {
  const flat = q => typeof q === 'number' ? {at: q} : Array.isArray(q) ? {at: q[0], v: q[1]} : q, same = (a, b) => { a = flat(a); b = flat(b); return Math.abs(a.at - b.at) < .6 && a.kind === b.kind && a.school === b.school && Object.keys(b).every(k => k === 'at' || a[k] === b[k]); };
  const clear = (own, off, map) => { for (const q of map) { const k = (own || []).findIndex(o => same(o, q)); if (k < 0) continue; own.splice(k, 1); for (let j = (off || []).length - 1; j >= 0; j--) if (Math.abs(off[j] - flat(q).at) < T.SAME) off.splice(j, 1); } return off && off.filter((m, j) => off.indexOf(m) === j && map.some(q => Math.abs(m - flat(q).at) < T.SAME)); };
  const o = e.off || {}, left = {bumps: clear(e.bumps, o.bumps, r.bumps || []), walks: clear(e.walks, o.walks, (r.walks || []).map(at => ({at, ...T.WALK})))}, L = {};
  for (const d of [0, 1]) { const q = e.kmh ? o.limits?.[d] : clear(e.limits?.[d], o.limits?.[d], r.limits?.[d] || []); if (q?.length) L[d] = q; }
  delete e.off; const off = {...(left.bumps?.length ? {bumps: left.bumps} : {}), ...(left.walks?.length ? {walks: left.walks} : {}), ...(Object.keys(L).length ? {limits: L} : {})}; if (Object.keys(off).length) e.off = off;
  if (e.limits) for (const d in e.limits) if (!e.limits[d]?.length) delete e.limits[d];
}
const hasGaps = p => !!p.built?.some(b => b.type === 'gone' || b.type === 'move');
// Why a plan can't be used: {why, no}. A plan that takes streets away, or moves the end of one, may lock somebody out for a while, until a new road is drawn. Then there
// is a why, but no no. gaps: this may happen now; once it has happened, other changes go on as well.
function judge(p, gaps) { const why = check(level, p, base); return {why, no: !!why && !((gaps || broken) && hasGaps(p) && !check(level, p, base, true))}; }
// Every change to the plan goes through here. change gets a copy to work on; the copy is used only if judge() allows it.
function edit(change, gaps) {
  const p = clone(plan); change(p); tidy(p);
  const {why, no} = judge(p, gaps);
  if (no) { toast(why); render(); return false; }
  undo.push(plan); redo = []; const a = armed && [armed.l.key, armed.i]; use(p, why); if (a) { lay(); armed = joins?.from.find(f => f.l.key === a[0] && f.i === a[1]) || null; } return true;
}
// Makes p the plan: new network, vehicles moved over, map drawn again, plan saved.
function use(p, why) {
  broken = hasGaps(p) ? why === undefined ? check(level, p, base) : why : null;      // why: what judge() said, if it was asked
  draft = null; joins = null; grip = null; armed = null; pull = null;
  const streets = sim && net && JSON.stringify([p.nodes, p.roads, p.built]) !== JSON.stringify([plan.nodes, plan.roads, plan.built]);      // an area alone changes no street
  const was = level; level = T.extend(map, p); view.level = level; if (was && was !== level && (was.roads.length !== level.roads.length || was.nodes.length !== level.nodes.length) && sel?.area === undefined && !sel?.car) sel = hover = null;      // numbers have shifted
  plan = p; if (!sim || streets) net = new T.Network(level, plan); if (sim) { if (streets) sim.adopt(net); Object.assign(sim.demand.settings, settings()); }
  knob = null; if (sel?.area !== undefined && !plan.areas?.[sel.area] || sel?.lot !== undefined && !lotNow(sel.lot)) sel = null;
  view.closed = new Set(Object.keys(p.roads).filter(i => p.roads[i].lanes && !p.roads[i].lanes[0] && !p.roads[i].lanes[1]).map(Number));
  view.setNet(net); store.set('ctl-plan-' + opt.city, plan); result = null; tried = null; peaks = null;
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; render();
}
const node = (p, n) => p.nodes[n] || (p.nodes[n] = {}), road = (p, i) => p.roads[i] || (p.roads[i] = {});
// Who goes first where streets of the same size meet without signs, see goesFirst in sim.js.
const WHOFIRST = {right: later('Where streets of the same size meet, whoever comes from the right goes first, as the law says here.'), left: later('Where streets of the same size meet, whoever comes from the left goes first, as the law says here.'), none: later('Where streets of the same size meet, nobody has priority here, so whoever has waited longest goes first.'),
  first: later('Where streets of the same size meet, whoever arrives first goes first here. If two arrive together, the one from the right goes first.')};
// Gives junction n another type and drops settings that only fit the old one.
function control(p, n, kind, extra) { const e = node(p, n);
  if ((kind === 'ring') !== (kindOf(n) === 'ring')) { delete e.joins; for (const a of approaches(n)) for (const k of ['joins', 'first', 'exits']) if (p.roads[a.i]?.[k]) delete p.roads[a.i][k][a.dir]; }   // those lines lead nowhere now
  if (extra?.ring?.lanes === 1) delete e.joins;
  if (kind === 'free') { delete e.joins; delete e.signs; for (const a of approaches(n)) for (const k of ['joins', 'arrows']) if (p.roads[a.i]?.[k]) delete p.roads[a.i][k][a.dir]; }      // every lane gets its way by itself, see openLanes in sim.js
  if (kind !== 'ring' || kindOf(n) !== 'ring') { delete e.greens; delete e.stages; }      // a roundabout of another size keeps its lights
  delete e.ring; delete e.split; e.control = kind; Object.assign(e, extra); if (kind === todayKind(n) && !Object.keys(extra || {}).length) delete e.control; }

// ---- one lane more or fewer for the last stretch before a junction, or for the first stretch after it (out) ----
// Which side of the street is the kerb depends on the side people drive on. roomFor: shortest and longest such lane that fits.
const SIDES = () => net.side < 0 ? [['kerb', tr('on the left')], ['mid', tr('on the right')]] : [['mid', tr('on the left')], ['kerb', tr('on the right')]];
const extraOf = (i, d, side, out) => plan.roads[i]?.[out ? 'leave' : 'extra']?.[d]?.[side] || 0;
const endAt = (i, d, out) => level.roads[i][!d === !out ? 'b' : 'a'];      // the junction that such a lane belongs to
const mouthOf = (i, d, out) => { const l = net.along(i, d).at(out ? 0 : -1); return l ? l.road.trim[out ? d : 1 - d] + (net.rings[endAt(i, d, out)]?.r || 0) : 8; };
const setExtra = (i, d, side, len, out) => edit(p => (out ? putLeave : putExtra)(p, i, d, side, len));
// The same as putExtra for the lanes after a junction. Lines that people drew into this street count its lanes from the kerb, so they move along.
function putLeave(p, i, d, side, len) {
  const kerb = side === 'kerb', by = Math.sign(len) - Math.sign(extraOf(i, d, side, true)), e = road(p, i), key = `r${i}${d ? '<' : '>'}:`;
  e.leave = {...e.leave, [d]: {...e.leave?.[d], [side]: Math.round(len)}};
  let n = net.along(i, d)[0]?.n || 1;
  for (let k = 0; k < Math.abs(by); k++) {
    const more = by > 0, at = kerb ? 0 : n - 1, step = kerb ? more ? 1 : -1 : 0;
    const move = t => { if (!t.startsWith(key)) return [t]; const j = +t.slice(key.length), own = key + (j + step); return j !== at ? [own] : more ? [own, key + (kerb ? 0 : n)] : []; };      // who led into the lane beside it may use the new one too
    for (const o of [...Object.values(p.nodes), ...Object.values(p.roads)]) if (o.joins) o.joins = Object.fromEntries(Object.entries(o.joins).map(([x, J]) => [x, Object.fromEntries(Object.entries(J || {}).map(([l, L]) => [l, L.flatMap(move)]))]));
    n += more ? 1 : -1;
  }
}
function putExtra(p, i, d, side, len) {           // len: metres from the middle of the junction, below 0 to take a lane away, 0 for as it was
  const kerb = side === 'kerb', by = Math.sign(len) - Math.sign(extraOf(i, d, side));
  const e = road(p, i); e.extra = {...e.extra, [d]: {...e.extra?.[d], [side]: Math.round(len)}};
  let n = net.along(i, d).at(-1)?.n || 1;
  for (let k = 0; k < Math.abs(by); k++) {     // the lanes beside it keep their directions
    const at = kerb ? 0 : n - 1, more = by > 0;
    if (e.arrows?.[d]) { const m = e.arrows[d].slice(); if (more) m.splice(kerb ? 0 : n, 0, m[at]); else m.splice(at, 1); e.arrows = {...e.arrows, [d]: m}; }
    for (const f of ['joins', 'exits']) if (e[f]?.[d]) { const J = {}; for (const l in e[f][d]) if (more || +l !== at) J[+l + (kerb ? more ? 1 : -1 : 0)] = e[f][d][l]; e[f] = {...e[f], [d]: J}; }
    if (e.first?.[d]) e.first = {...e.first, [d]: e.first[d].filter(l => more || l !== at).map(l => l + (kerb ? more ? 1 : -1 : 0))};
    n += more ? 1 : -1;
  }
}
const roomFor = (i, d, out) => { const r = level.roads[i], n = endAt(i, d, out), far = endAt(i, d, !out), ring = n => ringOf(plan, n) && kindOf(n) === 'ring' ? ringOf(plan, n).r + 6 : 8, L = T.lengths(r.pts).pop(); return level.nodes[n].gate ? [1, 0] : [ring(n) + 14, Math.min(L - (level.nodes[far].gate ? 8 : ring(far)) - 16, 200)]; };
function extraHtml(i, d, out) {
  const [lo, hi] = roomFor(i, d, out); if (hi < lo) return '<p class="soft">' + (out ? tr('This street is too short to change lanes just after the junction.') : tr('This street is too short to change lanes just before the junction.')) + '</p>';
  return `<p class="soft">${out ? tr('Going out, just after the junction:') : tr('Coming in, just before the junction:')}</p>` + SIDES().map(([side, name]) => { const v = extraOf(i, d, side, out); return `<div class="row"><span>${cap(name)}: ${v > 0 ? tr('lane added') : v ? tr('lane removed') : tr('no change')}</span>${step('extra', v ? (v > 0 ? '+' : '−') + Math.round(Math.abs(v) - mouthOf(i, d, out)) : '0', ' m', `data-r="${i}" data-d="${d}" data-side="${side}"${out ? ' data-out="1"' : ''}`, out ? tr('lane {0} after the junction', name) : tr('lane {0} before the junction', name))}</div>`; }).join('');
}

const NEWROAD = {one: later('New one-way street'), two: later('New two-way street'), dual1: later('New dual carriageway, one way'), dual2: later('New dual carriageway, both ways'), highway: later('New highway')};
const SIGNON = {main: later('Main road sign on {0}'), yield: later('Give way sign on {0}'), stop: later('Stop sign on {0}')};
// The plan in words, place by place: a junction, a street or a drawn road. Lanes just before a junction belong to that junction.
// box: the part of the map it covers, in metres. roads: the pieces of a street or drawn road, all of them. items: the changes there, one by one. drop takes a change out of a copy of the plan.
// Taking a drawn road away shifts numbers, so that one is marked with gone and goes through rebuilt().
function changes() {
  const all = new Map();
  const place = (key, make) => { if (!all.has(key)) all.set(key, {key, items: [], ...make()}); return all.get(key); };
  const atNode = n => place('node' + n, () => { const c = level.nodes[n], g = net.rings[n], r = g ? g.r + g.half + 6 : 22; return {kind: 'node', id: n, name: nodeName(n), box: [c.x - r, c.y - r, c.x + r, c.y + r]}; });
  const around = L => { const P = L.flatMap(i => level.roads[i].pts), X = P.map(q => q[0]), Y = P.map(q => q[1]); return [Math.min(...X) - 8, Math.min(...Y) - 8, Math.max(...X) + 8, Math.max(...Y) + 8]; };
  // A drawn road can cut a street in pieces. They stay one place here, and the same change on two pieces counts once.
  const atRoad = i => {
    const r = level.roads[i], own = r.built !== undefined, k = r.root ?? i;
    return place('road' + k, () => { const L = level.roads.map((_, j) => j).filter(j => (level.roads[j].root ?? j) === k); return {kind: own ? 'built' : 'road', id: own ? r.built : i, name: roadName(i), roads: L, box: around(L)}; });
  };
  const add = (to, text, drop) => { const same = to.kind !== 'node' && to.items.find(x => x.text === text && x.drop); if (same) { const first = same.drop; same.drop = p => { first(p); drop(p); }; } else to.items.push({text, drop}); };
  for (const b of plan.built || []) { const i = pieceOf(b.id); if (i >= 0) atRoad(i).items.push({text: [tr(NEWROAD[b.type]), (b.level ?? (b.over ? 1 : 0)) && tr('level {0}', signed(b.level ?? 1)), b.park && tr('with a car park'), far(T.lengths(T.shape(b.pts)).pop())].filter(Boolean).join(', '), gone: b.id}); }
  for (const b of plan.built || []) if (b.type === 'split') { const i = splitSides(b.id)[0]; if (i !== undefined) atRoad(i).items.push({text: tr('Split in two parts'), join: b.id}); }
  for (const b of plan.built || []) if (b.type === 'gone') { const L = level.roads.map((_, j) => j).filter(j => level.roads[j].gone === b.id); if (L.length) atRoad(L[0]).items.push({text: tr('Deleted, {0}', far(L.reduce((m, j) => m + T.lengths(level.roads[j].pts).pop(), 0))), join: b.id}); }
  for (const b of plan.built || []) if (b.type === 'level') { const i = level.roads.findIndex(r => r.lifted === b.id && !r.gone); if (i >= 0) atRoad(i).items.push({text: tr('Level {0}', signed(b.level)), join: b.id}); }
  // A street can get another line more than once. That is one change here, and goes as one, because each of them starts from the line before.
  for (const b of plan.built || []) if (b.type === 'move') { const i = level.roads.findIndex(r => !r.gone && r.moved?.at(-1) === b.id); if (i >= 0) atRoad(i).items.push({text: tr('Bent or moved'), join: level.roads[i].moved}); }
  for (const key in plan.nodes) {
    const n = +key, e = plan.nodes[n], to = atNode(n), today = todayKind(n);
    // Green times need control to be 'lights', also where lights are there today. Then the lights are no change of their own, and go with the last thing that needs them.
    const spare = p => { const q = node(p, n); if (q.control === today && !q.ring && !q.greens && !q.split && !q.stages) delete q.control; };
    const type = {ring: () => e.ring.lanes > 2 ? tr('Roundabout, {0} m wide, {1} lanes', e.ring.r * 2, e.ring.lanes) : tr(e.ring.lanes > 1 ? later('Roundabout, {0} m wide, two lanes') : later('Roundabout, {0} m wide'), e.ring.r * 2), lights: () => tr('Traffic lights'), mini: () => tr('Mini roundabout'), free: () => tr('No junction'), priority: () => tr(today === 'lights' ? later('No lights') : later('Crossroads'))}[e.control];
    if (type && (e.control !== today || e.ring || !e.split && !e.greens && !e.stages && !e.signs && !e.joins)) add(to, type(), p => { control(p, n, today); delete node(p, n).joins; });
    for (const i in e.ring?.more) add(to, tr('Extra lane on a part of the roundabout, after {0}', roadName(i)), p => { const q = node(p, n).ring; if (q?.more) delete q.more[i]; });
    if (e.split) add(to, tr('Lights for one approach at a time'), p => { const q = node(p, n); delete q.split; delete q.greens; spare(p); });
    if (e.stages) { const on = [...new Set(e.stages.flatMap(s => Object.keys(s)))]; add(to, shapeOf(n) !== 'priority' ? tr('Lights on the roundabout at {0}', [...new Set(on.map(i => roadName(i)))].join(', ')) : tr('Own steps for the lights ({0})', e.stages.length), p => { const q = node(p, n); delete q.stages; delete q.greens; spare(p); }); }
    else if (e.greens) add(to, tr('Green times {0} s', e.greens.join(', ')), p => { delete node(p, n).greens; spare(p); });
    for (const i in e.signs) add(to, tr(SIGNON[e.signs[i]], roadName(i)), p => { const q = node(p, n); if (q.signs) { delete q.signs[i]; if (!Object.keys(q.signs).length) { delete q.signs; spare(p); } } });
    if (e.joins) add(to, tr('Lanes inside the roundabout'), p => { delete node(p, n).joins; });
  }
  for (const key in plan.roads) {
    const i = +key, e = plan.roads[i], r = level.roads[i], to = (text, drop) => add(atRoad(i), text, drop);
    if (e.lanes) to(!e.lanes[0] && !e.lanes[1] ? tr('Closed') : !e.lanes[1] ? tr('One-way {0}, {1}', boundLow(i, 0), lanes(e.lanes[0])) : !e.lanes[0] ? tr('One-way {0}, {1}', boundLow(i, 1), lanes(e.lanes[1])) : tr('{0} + {1} lanes', e.lanes[0], e.lanes[1]), p => {
      const q = road(p, i); delete q.lanes;
      for (const d of [0, 1]) if (r.lanes[d] !== e.lanes[d]) { for (const k of ['arrows', 'joins', 'first', 'exits']) if (q[k]) delete q[k][d]; if (q.bus && r.lanes[d] < 2) q.bus[d] = false; }      // they were made for another number of lanes
    });
    if (e.kmh) to(tr('Speed limit {0}', `${shown(e.kmh)} ${unit()}`), p => { delete road(p, i).kmh; });
    const own = (text, drop) => atRoad(i).items.push({text, drop}), out = (list, same) => { const k = (list || []).findIndex(same); if (k >= 0) list.splice(k, 1); };      // each sign and bump is a change of its own
    const offOf = (e, kind, d) => (kind === 'limit' ? e?.off?.limits?.[d] : e?.off?.[kind + 's']) || [], back = (p, kind, d, m) => { const L = offOf(road(p, i), kind, d); for (let k = L.length - 1; k >= 0; k--) if (Math.abs(L[k] - m) < T.BESIDE[kind]) L.splice(k, 1); };      // back: the one of the map returns as well
    for (const d in e.limits) for (const [m, v] of e.limits[d]) own(tr('{0} sign, {1}, after {2}', `${shown(v)} ${unit()}`, boundLow(i, +d), far(m)), p => { out(road(p, i).limits?.[d], q => q[0] === m && q[1] === v); back(p, 'limit', d, m); });
    for (const m of e.bumps || []) own(tr('Speed bump, {0} from {1}', far(m), endOf(i)), p => { out(road(p, i).bumps, q => q === m); back(p, 'bump', 0, m); });
    for (const w of e.walks || []) own(crossingAt(w, w.at, i), p => { out(road(p, i).walks, q => q.at === w.at); back(p, 'walk', 0, w.at); });
    // what the map has and the plan takes away. One that only got another value is in the lists above
    const gone = (kind, d) => offOf(e, kind, d).filter(m => !T.postsAlong({}, e, kind, d).some(x => Math.abs(x.m - m) < T.BESIDE[kind])), undo1 = (kind, d, m) => p => out(offOf(road(p, i), kind, d), q => q === m);
    for (const m of gone('bump')) own(tr('Speed bump removed, {0} from {1}', far(m), endOf(i)), undo1('bump', 0, m));
    for (const m of gone('walk')) own(tr('Crossing with lights removed, {0} from {1}', far(m), endOf(i)), undo1('walk', 0, m));
    for (const d of [0, 1]) for (const m of gone('limit', d)) own(tr('Speed sign removed, {0}, after {1}', boundLow(i, d), far(m)), undo1('limit', d, m));
    if (e.round !== undefined) {                                 // the whole circle is one change, and stands with its first street
      const N = e.round ? net : base, key = j => N.roads.find(x => x.id >= 0 && (e.round ? x.id === j : x.id === (level.roads[j].root ?? j)))?.ring, k = key(i), all = Object.keys(plan.roads).map(Number).filter(j => plan.roads[j].round === e.round && key(j) === k);
      if (all[0] === i) to(e.round ? tr('Made into a large roundabout') : tr('No longer a large roundabout'), p => { for (const j of all) if (p.roads[j]) delete p.roads[j].round; });
    }
    if (e.bus) to(tr('Bus lane'), p => { delete road(p, i).bus; });
    for (const d of [0, 1]) if (e.only && !e.only[d] !== !r.only?.[d] && (e.lanes || r.lanes)[d]) to(e.only[d] ? tr('Only buses {0}', boundLow(i, d)) : tr('Open to all traffic {0}', boundLow(i, d)), p => { const q = road(p, i); if (q.only) { q.only = q.only.slice(); q.only[d] = !!r.only?.[d]; } });
    if (e.noLorry !== undefined) to(e.noLorry ? tr('No lorries') : tr('Open to lorries'), p => { delete road(p, i).noLorry; });
    for (const d of [0, 1]) {
      const n = d ? r.a : r.b, end = (text, drop) => add(atNode(n), tr('{0} on {1}, {2}', text, roadName(i), boundLow(i, d)), drop);
      for (const [side, name] of SIDES()) { const v = e.extra?.[d]?.[side]; if (v) end(v > 0 ? tr('Extra lane {0}', name) : tr('One lane fewer {0}', name), p => putExtra(p, i, d, side, 0)); }
      for (const [side, name] of SIDES()) { const v = e.leave?.[d]?.[side]; if (v) add(atNode(endAt(i, d, true)), tr('{0} on {1}, {2}', v > 0 ? tr('Extra lane after the junction, {0}', name) : tr('One lane fewer after the junction, {0}', name), roadName(i), boundLow(i, d)), p => putLeave(p, i, d, side, 0)); }
      if (e.arrows?.[d] || e.joins?.[d]) end(tr('Lane directions'), p => { const q = road(p, i); for (const k of ['arrows', 'joins']) if (q[k]) delete q[k][d]; });
      if (e.first?.[d] || e.exits?.[d]) end(tr('Exits for each lane'), p => { const q = road(p, i); for (const k of ['first', 'exits']) if (q[k]) delete q[k][d]; });
    }
  }
  return [...all.values()].filter(x => x.items.length);
}
// Takes these changes out of the plan.
function dropItems(items) {
  const own = items.find(x => x.gone !== undefined);
  if (own) return rebuilt(L => L.filter(x => x.id !== own.gone));
  const drop = p => items.forEach(x => x.drop?.(p)), cuts = items.filter(x => x.join).flatMap(x => x.join);      // joining the parts of a street shifts numbers too
  return cuts.length ? rebuilt(L => L.filter(x => !cuts.includes(x.id)), drop) : edit(drop);
}
const lanes = n => tr('{0} {0|lane|lanes}', n);

// ---- a whole day, hour by hour ----
// opt.time is one of T.TIMES, or 'day:' and the key of a day. Ready-made days are in T.DAYS, the person's own in plan.days[key] = {name, hours}.
// plan.kinds[key] = {name, peak, stay, hours} are kinds of place the person made; areas use them through their kind.
// dayRow: the kind whose hours are open in the day panel. paint: hours being drawn. peaks: the last "Show when it jams". shownHour: the hour and the time the panel was written for.
let dayRow = null, paint = null, peaks = null, shownHour = -1, clockHeld = false;
const allDays = () => ({...T.DAYS, ...plan.days}), dayKey = () => { const k = opt.time.startsWith('day:') ? opt.time.slice(4) : null; return k && (Object.hasOwn(allDays(), k) ? k : 'weekday'); };
const dayNow = () => { const k = dayKey(); return k && allDays()[k]; }, hourNow = () => sim ? sim.demand.hour : 6;
const two = n => String(n).padStart(2, '0'), span = h => tr('{0}:00 to {1}:00', two(h), two(h + 1)), clock = s => `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}`;
// The chosen time in words, for the texts about estimates and results.
const WHENS = {night: later('night'), morning: later('the morning rush'), school: later('the school run'), midday: later('midday'), evening: later('the evening rush')};
const whenText = () => dayNow() ? tr('{0} on the day “{1}”', rangeNow() < 0 ? span(hourNow()) : timeSpan(dayNow().amount, rangeNow()), esc(named(dayNow().name))) : tr(WHENS[opt.time]);
// TESTED: minutes of traffic for each hour of the day when a whole day is tested. Small maps are quick enough for more.
const TESTED = () => level.big ? 5 : 15;
// What a worker needs to run a test: the whole day from 3:00, when the streets are empty, or the present hour standing still.
const testSettings = whole => dayNow() && whole ? {settings: {...settings(), from: 3, pace: 60 / TESTED()}, minutes: 0} : {settings: settings(), minutes: level.big ? 10 : 20};
const ROWS = {work: later('Offices and factories'), school: later('Schools'), shop: later('Shops'), fast: later('Fast food'), eat: later('Restaurants and cafés'), pub: later('Pubs and bars'), hospital: later('Hospitals and doctors'), pass: later('Traffic passing through')};
// PEAKS and STAYS: what can be chosen for a kind of one's own.
const PEAKS = [10, 20, 50, 100, 150, 200, 300, 400, 600, 800, 1000], STAYS = [[0, later('Right away, like a school run')], [1, later('After 1 hour')], [2, later('After 2 hours')], [3, later('After 3 hours')], [4, later('After 4 hours')], [8, later('After 8 hours')]];
const newKey = (o, base) => { let n = 1; while (o && Object.hasOwn(o, base + n)) n++; return base + n; };
// The hours of one row on a day. A kind of one's own has usual hours, which a day may replace.
const hoursOf = (day, k) => day.hours[k] || plan.kinds?.[k]?.hours || T.WEEKDAY[k];

// 24 small bars. series: lists of 24 numbers, the first one grey when there are two. now: the hour to mark.
function hourChart(series, {now = -1, max = 0, height = 44, label = '', unit = v => Math.round(v), jump = false} = {}) {
  const m = max || Math.max(1e-6, ...series.flat());
  return `<div class="hours${series.length > 1 ? ' two' : ''}" style="height:${height}px" ${jump ? '' : `role="img" aria-label="${esc(label)}"`}>${series[0].map((_, h) => `<${jump ? `button data-do="jump" data-v="${h}" aria-label="${tr('Go to {0}:00, {1}', two(h), esc(unit(series.at(-1)[h])))}"` : 'span'} ${h === now ? 'class="now"' : ''} title="${span(h)}: ${esc(series.length > 1 ? tr('{0} today, {1} with your plan', unit(series[0][h]), unit(series[1][h])) : unit(series[0][h]))}">${series.map(s => `<i style="height:${Math.min(100, s[h] / m * 100)}%"></i>`).join('')}</${jump ? 'button' : 'span'}>`).join('')}</div><div class="scale" aria-hidden="true">${[0, 6, 12, 18, 24].map(h => `<span>${two(h)}:00</span>`).join('')}</div>`;
}
const DAYPICK = () => { const o = (L, g) => `<optgroup label="${g}">${L.map(([k, l]) => `<option value="${k}" ${k === (dayKey() ? 'day:' + dayKey() : opt.time) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</optgroup>`, of = D => Object.entries(D || {}).map(([k, d]) => ['day:' + k, named(d.name)]);
  return `<select id="time">${o(Object.entries(T.TIMES).map(([k, v]) => [k, tr(v.label)]), tr('One time, which stays'))}${o(of(T.DAYS), tr('A whole day'))}${plan.days ? o(of(plan.days), tr('My days')) : ''}<option value="new">${tr('My own times and amounts…')}</option></select>`; };
function timeHtml() {
  const day = dayNow(); let h = `<h3>${tr('Time of day')}</h3><div class="row"><label for="time">${tr('Simulate')}</label>${DAYPICK()}</div>`;
  if (!day) return h + '<p class="soft">' + tr('Choose a whole day to watch the traffic change from hour to hour: a weekday with a school run, a Saturday, Christmas shopping, or a day you make yourself.') + ' ' + tr('With “My own times and amounts” you say how much traffic there is from one time to another.') + '</p>';
  const busy = T.busyBy(day), at = sim.demand.clock;
  h += `<div class="row"><label for="clock">${tr('Clock')}</label><b id="clockNow">${clock(at)}</b></div>${day.amount ? timesChart(day.amount, 54) : hourChart([busy], {now: hourNow(), label: tr('Amount of traffic by hour')})}
  <input type="range" id="clock" min="0" max="23.75" step="0.25" value="${Math.floor(at / 900) / 4}" aria-valuetext="${clock(at)}"><p class="soft">${tr('The bars show how much traffic there is. Drag the slider to go to another hour. After midnight the same day starts again.')}</p>
  <div class="row"><label for="pace">${tr('One hour takes')}</label>${pickOne('pace', [[5, tr('5 minutes')], [10, tr('10 minutes')], [15, tr('15 minutes')]], opt.pace)}</div><p class="soft"><span id="watch">${watchText()}</span> ${tr('When an hour is shorter, queues have less time to grow.')}</p>
  <button class="full" data-do="day" style="margin-bottom:8px">${tr('See or change this day')}</button><button class="full" data-do="peaks">${tr('Show when it jams')}</button>`;
  if (peaks) h += `<p style="margin:12px 0 6px"><b>${tr('Most vehicles are held up from {0}.', span(peaks.top))}</b> ${tr('Click an hour to go there.')}</p>${hourChart([peaks.held], {now: hourNow(), jump: true, unit: v => tr('{0} held up', Math.round(v))})}`;
  return h;
}
const watchText = () => { const m = Math.round(24 * opt.pace / opt.speed); return m < 90 ? tr('At {0}× speed the whole day lasts about {1} {1|minute|minutes}.', opt.speed, m) : tr('At {0}× speed the whole day lasts about {1} {1|hour|hours}.', opt.speed, Math.round(m / 60)); };
// ---- a day with times of one's own, and days as files ----
// day.amount = [[minute it starts, percent], ...] says how much traffic there is, whatever the places of the day say, see amountAt in sim.js.
// STARTER: what such a day begins with. Streets that get much more than this for long lock up.
const STARTER = [[0, 30], [300, 50], [420, 90], [465, 170], [510, 140], [540, 80], [960, 115], [1110, 80], [1200, 40]];
const hhmm = m => `${Math.floor(m / 60)}:${two(m % 60)}`, until = (A, i) => i + 1 < A.length ? A[i + 1][0] : 1440, timeSpan = (A, i) => tr('{0} to {1}', hhmm(A[i][0]), hhmm(until(A, i)));
// The time on the clock that counts now, as a place in the list. -1: this day has no times of its own.
const rangeNow = () => { const A = dayNow()?.amount, m = sim ? sim.demand.clock / 60 : 360; return A ? A.findLastIndex(x => x[0] <= m) : -1; };
// 7:45, 7.45, 745 or 7 as minutes since midnight; null when it is no time.
function readTime(text) { const q = String(text).trim().match(/^(\d{1,2})(?:\s*[:.h]?\s*(\d{2}))?$/); if (!q) return null; const m = +q[1] * 60 + +(q[2] || 0); return +(q[2] || 0) < 60 && m <= 1440 ? m : null; }
// Bars as wide as their time and as high as their percentage. A click goes to that time.
function timesChart(A, height) {
  const top = Math.max(100, ...A.map(x => x[1])), now = rangeNow();
  return `<div class="times" style="height:${height}px"><u style="bottom:${100 / top * 100}%"></u>${A.map(([m, v], i) => `<button data-do="jump" data-v="${m / 60}" style="flex-grow:${until(A, i) - m}" ${i === now ? 'class="now"' : ''} title="${timeSpan(A, i)}: ${v}%" aria-label="${tr('Go to {0}, {1}%', hhmm(m), v)}"><i style="height:${v / top * 100}%"></i></button>`).join('')}</div><div class="scale" aria-hidden="true">${[0, 6, 12, 18, 24].map(h => `<span>${two(h)}:00</span>`).join('')}</div>`;
}
// The list of times in the day panel. Each one starts where the one before it ends, so that no minute is missing or counted twice.
function timesHtml(day, own) {
  const A = day.amount; if (!A) return own ? `<h3>${tr('How much traffic')}</h3><p class="soft">${tr('It follows from the places below. Or say yourself how much there is from one time to another.')}</p><button class="full" data-do="owntimes">${tr('Set the amount by time')}</button>` : '';
  return `<h3>${tr('How much traffic')}</h3>${timesChart(A, 90)}<p class="soft">${tr('100% is the usual traffic of this map at midday. Each time starts where the one before it ends. Write a time such as 7:45.')}</p>
  <ul class="ranges">${A.map(([m, v], i) => `<li><span>${tr('{0} to', hhmm(m))}</span><input data-times="end" data-i="${i}" value="${hhmm(until(A, i))}" maxlength="5" aria-label="${tr('End of the time that starts at {0}', hhmm(m))}"><input type="number" data-times="percent" data-i="${i}" min="0" max="${T.MOST}" step="5" value="${v}" aria-label="${tr('Percent of traffic, {0}', timeSpan(A, i))}"><span>%</span><button data-do="cuttime" data-v="${i}" ${until(A, i) - m < 2 ? 'disabled' : ''} title="${tr('Cut this time in two')}" aria-label="${tr('Cut this time in two')}, ${timeSpan(A, i)}">+</button><button data-do="droptime" data-v="${i}" ${A.length < 2 ? 'disabled' : ''} title="${tr('Remove this time')}" aria-label="${tr('Remove this time')}, ${timeSpan(A, i)}">−</button></li>`).join('')}</ul>
  <p class="soft">${tr('+ cuts a time in two, and − removes it. Above about 150%, streets can lock up and stay jammed for hours.')}</p><button class="full" data-do="placetimes">${tr('Use the hours of the places instead')}</button>`;
}
const setTimes = A => edit(p => { p.days[dayKey()].amount = T.tidyAmount(A); });
// Moves the end of time i. Times that it runs over disappear. When the last one ends before midnight, a new one fills the rest at 100%.
function endTime(i, text) {
  const A = dayNow().amount, m = readTime(text), from = A[i][0], next = A[i + 1];
  if (m === null || m <= from) { render(); return toast(m === null ? tr('Write a time such as 7:45, up to 24:00.') : tr('This time has to end after {0}.', hhmm(from))); }
  if (A.length >= T.LONGEST && !next && m < 1440) { render(); return toast(tr('A day can have {0} times. Remove one first.', T.LONGEST)); }
  if (m === (next ? next[0] : 1440)) return render();
  setTimes([...A.slice(0, i + 1), ...(m < 1440 ? [[m, next ? T.amountAt(A, Math.max(m, next[0])) : 100]] : []), ...A.slice(i + 1).filter(x => x[0] > Math.max(m, next[0]))]);
}
// Makes a day with times of its own and chooses it. d: a day from a file, otherwise an ordinary weekday with the times of STARTER.
function addDay(d, kinds) {
  if (Object.keys(plan.days || {}).length >= 12) { render(); return toast(tr('A map can have 12 days of your own. Delete one first.')); }
  const key = newKey(plan.days, 'day'), names = new Set(Object.values(allDays()).map(x => x.name)), base = (d?.name || 'My traffic times').slice(0, 36); let n = 1, name = base; while (names.has(name)) name = base + ' ' + ++n;
  dayRow = null; screen = 'day'; sel = null; panel.scrollTop = 0;
  pickTime('day:' + key, () => edit(p => { if (kinds) p.kinds = kinds; (p.days || (p.days = {}))[key] = {...(d || {hours: clone(T.WEEKDAY), amount: clone(STARTER)}), name}; })); return true;
}
// A day as a file people can read and change: times as text, and the hours of each kind of place. DAYMARK tells it from other files.
const DAYMARK = 'city-traffic-day';
function dayFile(day) {
  const own = Object.fromEntries(Object.entries(plan.kinds || {}).filter(([k]) => day.hours[k])), list = a => '[' + a.join(', ') + ']';
  const row = ([k, a]) => `    ${JSON.stringify(k)}: ${list(a)}`, A = day.amount;
  return `{\n  "${DAYMARK}": 1,\n  "name": ${JSON.stringify(day.name)}${A ? `,\n  "times": [\n${A.map(([m, v], i) => `    {"from": "${hhmm(m)}", "to": "${hhmm(until(A, i))}", "percent": ${v}}`).join(',\n')}\n  ]` : ''},\n  "hours": {\n${Object.entries(day.hours).map(row).join(',\n')}\n  }${Object.keys(own).length ? `,\n  "kinds": ${JSON.stringify(own)}` : ''}\n}\n`;
}
async function saveDay() {
  const day = dayNow() || T.DAYS.weekday, name = 'traffic-day-' + (slug(day.name) || 'mine') + '.json';
  try { await saver.save({filename: name, data: new Blob([dayFile(day)], {type: 'application/json'})}); toast(tr('Saved this day in {0}.', name)); } catch (e) { if (e?.code !== 'declined') toast(tr('The file could not be saved here.')); }
}
// Reads such a file. Only from counts: a time lasts until the next one starts. Kinds of place that are here already are used again.
function loadDay(text) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  let f; try { f = JSON.parse(text); } catch { return toast(tr('That file can’t be read. Check its commas and brackets.')); }
  if (!f || typeof f !== 'object' || !f[DAYMARK]) return toast(tr('That file holds no day. Choose a file that was saved with “Save this day to a file”.'));
  let amount = null;
  if (f.times !== undefined) {
    const L = Array.isArray(f.times) ? f.times.map(x => [readTime(x?.from), x?.percent === null || x?.percent === '' ? NaN : +x?.percent]) : [], bad = L.findIndex(x => x[0] === null || x[0] === 1440 || !isFinite(x[1]));
    if (!L.length || bad >= 0) return toast(L.length ? tr('Time number {0} in that file is not right. It needs “from”, such as 7:45, and “percent”, such as 125.', bad + 1) : tr('That file has no times in it.'));
    if (L.length > T.LONGEST) return toast(tr('A day can have {0} times. That file has more.', T.LONGEST));
    amount = T.tidyAmount(L);
  }
  const q = cleanDays({days: {day1: {name: f.name, hours: f.hours, amount}}, kinds: f.kinds}), day = q.days.day1, kinds = clone(plan.kinds || {});
  for (const [k, v] of Object.entries(q.kinds || {})) {
    const H = day.hours[k]; delete day.hours[k]; if (!H) continue;
    let key = Object.keys(kinds).find(x => JSON.stringify(kinds[x]) === JSON.stringify(v)); if (!key) { if (Object.keys(kinds).length >= 12) continue; key = newKey({...kinds, ...q.kinds}, 'own'); kinds[key] = v; }
    day.hours[key] = H;
  }
  if (addDay(day, Object.keys(kinds).length ? kinds : null)) toast(tr('“{0}” is loaded and chosen.', named(day.name)));
}
const filesHtml = save => `<h3>${tr('Days as files')}</h3>${save && saver ? `<button class="full" data-do="saveday" style="margin-bottom:8px">${tr('Save this day to a file')}</button>` : ''}<button class="full" data-do="pickday">${tr('Load a day from a file')}</button><input type="file" id="dayFile" accept=".json,application/json" hidden>`;

// The panel for one day. Ready-made days can only be looked at; a copy of them can be changed.
function dayHtml() {
  const key = dayKey() || 'weekday', day = allDays()[key], mine = !!plan.days?.[key], own = Object.entries(plan.kinds || {});
  const row = ([k, name]) => {
    const H = paint?.key === k ? paint.hours : hoursOf(day, k), open = dayRow === k;
    return `<li><button class="jam" data-do="dayrow" data-v="${k}" aria-expanded="${open}"><b>${esc(name)}</b>${open ? '' : hourChart([H], {max: 200, height: 34, label: tr('By hour')})}</button>${open ? rowHtml(k, H, mine || !T.WEEKDAY[k], mine) : ''}</li>`;
  };
  const others = mine ? daysElsewhere() : [];
  return `<button class="back" data-do="dayback">${tr('Back')}</button><h2>${esc(named(day.name))}</h2>
  ${mine ? `<label for="dayName" class="soft">${tr('Name')}</label><input class="text" id="dayName" maxlength="40" value="${esc(named(day.name))}" style="margin-bottom:12px">` : '<p>' + tr('This is a ready-made day. Make a copy to change its hours.') + '</p><p><button class="main" data-do="copyday">' + tr('Make a copy I can change') + '</button></p>'}
  ${timesHtml(day, mine)}<h3>${day.amount ? tr('Where people go') : tr('How busy each place is')}</h3><p class="soft">${day.amount ? tr('These hours only decide where the traffic goes, not how much there is. Areas you marked as a school, shops and so on still follow them. 100% is the busiest hour of a place on an ordinary weekday. These numbers are estimates.') : tr('How busy each kind of place is in every hour. 100% is its busiest hour on an ordinary weekday. These numbers are estimates.')}${mine ? ' ' + tr('Click a kind of place, then draw its hours with the mouse or a finger.') : ''}</p>
  <ul class="list">${Object.entries(ROWS).map(([k, l]) => row([k, tr(l)])).join('')}</ul><p class="soft" style="margin-top:10px">${tr('Homes have no hours of their own. People leave home for these places and go back afterwards.')}</p>
  <h3>${tr('My own kinds of place')}</h3><p class="soft">${tr('Make a stadium, a market or anything else with its own hours. Then draw an area on the map and choose it under “What is here”.')}</p>${own.length ? `<ul class="list" style="margin-bottom:10px">${own.map(([k, v]) => row([k, named(v.name)])).join('')}</ul>` : ''}<button class="full" data-do="addkind">${tr('Add a kind of place')}</button>
  ${mine ? `<h3>${tr('This day')}</h3>${others.length ? `<div class="row"><label for="bring">${tr('Take all hours from')}</label><select id="bring"><option value="">${tr('Choose a day')}</option>${others.map((o, i) => `<option value="${i}">${esc(o.label)}</option>`).join('')}</select></div>` : ''}<div class="pair"><button data-do="copyday">${tr('Make a copy')}</button><button data-do="delday">${tr('Delete this day')}</button></div>` : ''}${filesHtml(true)}`;
}
function rowHtml(k, H, can, mine) {
  const own = plan.kinds?.[k], hour = h => Array.from({length: 24}, (_, i) => [i + h, two(i + h) + ':00']);
  const used = own ? (plan.areas || []).filter(a => a.kind === k).length : 0;
  let h = `<div class="sheet"><div class="paint${can ? ' can' : ''}" ${can ? `data-key="${k}"` : ''}><em>200%</em><em style="top:50%">100%</em>${hourChart([H], {max: 200, height: 150, label: tr('By hour')})}</div><p class="soft" id="paintNow">${can ? tr('Draw across the bars to change them.') : tr('The busiest hour is {0}.', span(H.indexOf(Math.max(...H))))}</p>`;
  if (!can) return h + '</div>';
  h += `<div class="set"><label>${tr('From')} ${pickOne('setA', hour(0), 8)}</label><label>${tr('to')} ${pickOne('setB', hour(1), 9)}</label><label>${tr('at')} ${pickOne('setV', Array.from({length: 21}, (_, i) => [i * 10, i * 10 + '%']), 100)}</label><button data-do="sethours">${tr('Set')}</button></div>
  <div class="row"><label for="rowFrom">${tr('Or use the hours of')}</label><select id="rowFrom"><option value="">${tr('Choose')}</option><option value="closed">${tr('Closed all day')}</option>${own ? mine && plan.days[dayKey()].hours[k] ? '<option value="usual">' + tr('Its usual hours') + '</option>' : '' : Object.entries(T.DAYS).map(([d, v]) => `<option value="${d}">${named(v.name)}</option>`).join('')}</select></div>`;
  if (own) h += `<label for="kindName" class="soft">${tr('Name')}</label><input class="text" id="kindName" maxlength="40" value="${esc(named(own.name))}" style="margin-bottom:8px"><div class="row"><label for="kindPeak">${tr('Vehicles arriving in an hour at 100%')}</label>${pickOne('kindPeak', [...new Set([...PEAKS, own.peak])].sort((a, b) => a - b).map(v => [v, v]), own.peak)}</div>
  <div class="row"><label for="kindStay">${tr('They leave')}</label>${pickOne('kindStay', choices(STAYS), own.stay)}</div><p class="soft">${mine ? tr('The hours you draw here count on this day only.') : tr('The hours you draw here count on every day that has no other hours for it.')} ${used ? tr('{0} {0|area on this map uses|areas on this map use} it.', used) : tr('No area on this map uses it yet.')}</p><button class="full" data-do="delkind">${tr('Delete this kind of place')}</button>`;
  return h + '</div>';
}
// Days the person made on other maps of this browser, and the ready-made ones, to copy the hours from.
function daysElsewhere() {
  const out = Object.entries(T.DAYS).map(([, d]) => ({label: named(d.name), hours: d.hours}));
  for (const c of [...FILES, ...Object.keys(mine)]) if (c !== opt.city) for (const d of Object.values(cleanDays(store.get('ctl-plan-' + c) || {}).days || {})) out.push({label: `${named(d.name)} (${mine[c]?.name || $('city').querySelector(`[value="${c}"]`)?.text || c})`, hours: d.hours});
  return out;
}
// Changes the hours of a row: on the person's own day, or the usual hours of a kind of their own.
const setHours = (k, H) => edit(p => { const d = p.days?.[dayKey()]; if (d) { if (H) d.hours[k] = H; else delete d.hours[k]; } else if (p.kinds?.[k] && H) p.kinds[k].hours = H; });
function copyDay() {
  if (Object.keys(plan.days || {}).length >= 12) return toast(tr('A map can have 12 days of your own. Delete one first.'));
  const key = newKey(plan.days, 'day'), d = clone(allDays()[dayKey() || 'weekday']), names = new Set(Object.values(allDays()).map(x => x.name)); let n = 1, name;
  do { name = ('Copy of ' + d.name.replace(/^Copy of | \d+$/g, '')).slice(0, 36) + (n++ > 1 ? ' ' + n : ''); } while (names.has(name));
  pickTime('day:' + key, () => edit(p => { (p.days || (p.days = {}))[key] = {...d, name}; }));
}
// A new kind of place, busy from 9:00 to 17:00 until other hours are drawn. area: the area that becomes one.
function addKind(area) {
  if (Object.keys(plan.kinds || {}).length >= 12) { render(); return toast(tr('A map can have 12 kinds of your own. Delete one first.')); }
  const key = newKey(plan.kinds, 'own'); const names = Object.values(plan.kinds || {}).map(k => k.name); let n = 1; while (names.includes('My place' + (n > 1 ? ' ' + n : ''))) n++;
  const H = Array.from({length: 24}, (_, h) => h > 8 && h < 17 ? 100 : 0);
  dayRow = key; return edit(p => { (p.kinds || (p.kinds = {}))[key] = {name: 'My place' + (n > 1 ? ' ' + n : ''), peak: 100, stay: 0, hours: H}; if (area !== undefined) setKind(p, area, key); });
}
// Marks an area as a kind, and renames it unless the person gave it a name.
function setKind(p, i, kind) {
  const a = p.areas[i], auto = ['Area', ...Object.values(T.KINDS).map(k => k.name), ...Object.values(p.kinds || {}).map(k => k.name)].includes(a.name.replace(/ \d+$/, '')) || p.kinds?.[a.kind]?.name === a.name;
  const was = T.KINDS[a.kind]?.lot; if (kind) a.kind = kind; else delete a.kind; a.out = a.in = 1;
  if (!T.KINDS[kind]?.lot) { delete a.use; delete a.places; } else if (!was) { a.use = 'general'; a.places = T.fitting(a.pts); }      // a car park starts with as many places as fit
  if (auto) callArea(p, i);
}
// What the person chose for an area, in the panel or on the map. 'new' makes a kind of their own and opens its hours.
function markArea(i, v) { if (v !== 'new') edit(p => setKind(p, i, v)); else if (addKind(i)) dayActs.areaday(dayRow); }
const MOST_AREAS = 100;
// The car parks that the map knows, with the person's changes, see lotsOn in sim.js. A drawn area that is marked as something hides the ones under it.
const lotsLeft = () => T.lotsOn(level, plan.areas, plan.lots), lotNow = i => lotsLeft().find(x => x.i === i)?.a;
// What the person changed on car park i of the map, or undefined. These settings are kept by position in plan.lots.
const lotSet = i => T.matchEdges(level.parking.map((o, i) => ({i, at: [o.x, o.y]})), plan.lots).find(x => x[0].i === i)?.[1];
// Changes car park i of the map. e: {use}, {places} or {doors}, or null to have it as on the map again.
function setLot(i, e) {
  const o = level.parking[i], was = lotSet(i), now = {...was, ...e, at: [o.x, o.y].map(Math.round)}; if (now.use === o.use) delete now.use; if (now.places === o.places) delete now.places;
  edit(p => { p.lots = (p.lots || []).filter((_, k) => plan.lots[k] !== was); if (e && (now.use || now.places || now.doors?.length)) p.lots.push(now); });
}
// ---- the roads that lead into an area ----
// An area here is {area: its number in the plan} or {lot: the number of a car park of the map}. atPlace: the one at a point of the screen, or null.
const placeOf = s => s.area !== undefined ? plan.areas[s.area] : lotNow(s.lot), placeName = s => s.area !== undefined ? named(plan.areas[s.area].name) : level.parking[s.lot].name || tr('Car park');
function atPlace(x, y) {
  const sign = view.lotAt(x, y), w = view.world(x, y); if (sign !== undefined) return {lot: sign};
  const i = (plan.areas || []).findLastIndex(a => T.inPoly(w, a.pts)); if (i >= 0) return {area: i};
  const o = lotsLeft().find(({a}) => T.inPoly(w, a.pts)); return o ? {lot: o.i} : null;
}
// A road as it is kept in the doors of an area: a drawn one by its id, a street of the map by its middle, which tells it from all others.
function doorOf(i) {
  const r = level.roads[i], q = map.roads[r.root ?? i], m = r.built === undefined && T.sample(q.pts, T.lengths(q.pts), T.lengths(q.pts).at(-1) / 2).map(v => Math.round(v * 10) / 10);
  return m ? {at: m} : {id: r.built, at: r.pts[r.pts.length >> 1].map(Math.round)};
}
const sameDoor = (a, b) => a.id !== undefined || b.id !== undefined ? a.id === b.id : T.dist(a.at, b.at) < 5;
// Every way into an area: [{i: street, x, y, link: linked by the person, guess: only the nearest street, because no road leads in}]. For an area that is as on
// the map, only the linked ones, because its trips end all over it.
function waysInto(s) {
  const a = placeOf(s), D = sim.demand; D.fresh();
  const own = (s.area !== undefined ? D.marked.find(m => m.a === a) : D.mapped.find(m => m.i === s.lot))?.doors || [], more = net.entrances(a), L = [];
  for (const t of own) if (t.own || !more.length) {
    const root = D.streets[t.i].id; if (L.some(o => o.root === root)) continue;
    let i = -1, d = Infinity; level.roads.forEach((r, k) => { if (r.gone || (r.root ?? k) !== root || r.built !== undefined) return; const v = T.project([t.x, t.y], r.pts).d; if (v < d) { d = v; i = k; } }); if (i < 0) continue;
    const P = level.roads[i].pts, c = T.lengths(P), p = T.sample(P, c, T.project([t.x, t.y], P).s); L.push({i, root, x: p[0], y: p[1], guess: !t.own});
  }
  return L.concat(more);
}
// Links a road to an area, or takes the link away again.
function linkRoad(s, i) {
  const a = placeOf(s), d = doorOf(i), had = (a.doors || []).some(o => sameDoor(o, d)), what = [roadName(i), placeName(s)], k = level.roads[i].root ?? i;
  if (!had && waysInto(s).some(e => !e.guess && !e.link && (level.roads[e.i].root ?? e.i) === k)) return toast(tr('{0} goes into {1} already, so it is an entrance without a link.', ...what));
  if (!had && (a.doors || []).length >= MOST_DOORS) return toast(tr('{0} roads can be linked to one area. Take one link away first.', MOST_DOORS));
  const doors = had ? a.doors.filter(o => !sameDoor(o, d)) : [...(a.doors || []), d];
  if (s.area !== undefined) edit(p => { if (doors.length) p.areas[s.area].doors = doors; else delete p.areas[s.area].doors; }); else setLot(s.lot, {doors: doors.length ? doors : undefined});
  toast(had ? tr('{0} is no longer linked to {1}.', ...what) : tr('{0} is an entrance to {1} now.', ...what));
}
const MOST_DOORS = 20;
// A click that links: with the brush from the menu, or with Ctrl or Shift held while a road or an area is chosen. Returns false when there is nothing to link.
function linkAt(x, y) {
  if (sel?.road !== undefined) { const s = atPlace(x, y); if (!s) return false; brush = null; linkRoad(s, sel.road); return true; }
  if (sel?.area === undefined && sel?.lot === undefined) return false;
  const i = streetAt(x, y); if (i < 0) return false; brush = null; linkRoad(sel, i); return true;
}
// The ways in for the panel of an area, each linked one with a button that takes it away.
function waysHtml(s) {
  const L = waysInto(s), by = new Map(); for (const e of L) { const k = (e.link ? 'l' : '') + (level.roads[e.i].root ?? e.i); if (!by.has(k)) by.set(k, e); }
  return `<h3>${tr('Roads that lead in')}</h3>${by.size ? `<ul class="list">${[...by.values()].map(e => `<li class="row"><span>${esc(roadName(e.i))}<br><span class="soft">${e.guess ? tr('The nearest street. No road leads in.') : e.link ? tr('You linked it') : tr('It goes in')}</span></span>${e.link ? `<button data-do="unlink" data-v="${e.i}">${tr('Unlink')}</button>` : ''}</li>`).join('')}</ul>` : ''}
  <button class="full" data-do="link">${tr('Link a road')}</button><p class="soft">${tr('The vehicles are shared equally between these roads. You can also hold Ctrl or Shift and click a road on the map.')}</p>`;
}
// The two fields for the type and the places of a car park, and how full it is.
const lotFields = a => `<div class="row"><label for="lotUse">${tr('Type of car park')}</label>${pickOne('lotUse', Object.entries(T.LOTS).map(([k, v]) => [k, tr(v.label)]), a.use || 'general')}</div>
  <div class="row"><label for="lotPlaces">${tr('Parking places')}</label><input class="text" type="number" id="lotPlaces" min="1" max="${T.MOST_PLACES}" step="1" value="${T.placesOf(a)}" style="width:110px;margin:0"></div><p id="lotNow"><b>${lotText(a)}</b></p>
  <p class="soft">${tr('When all places are taken, drivers go on to the nearest car park of the same type, or a general one, within 800 m. If there is none, they leave the map.')}</p>`;
// The panel for a car park of the map.
function lotHtml(i) {
  const o = level.parking[i], a = lotNow(i), set = lotSet(i);
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${o.name ? esc(o.name) : tr('Car park')}</h2>${lotFields(a)}
  ${sim.lot(T.lotKey(a)) ? '' : `<p>${tr('No street of this map is close to it, so nobody parks here.')}</p>`}<p class="soft">${set?.places ? tr('You chose the number of places.') : o.guess ? tr('The number of places is an estimate from the size of the car park.') : tr('The number of places comes from the map.')} ${set?.use ? '' : tr('The type is worked out from the map.')}</p>${waysHtml({lot: i})}
  <p class="soft">${tr('Its cars are part of the usual traffic of this map. For extra traffic, draw an area over it and mark that as a car park.')}</p>${set ? `<button class="full" data-do="lotback">${tr('As on the map')}</button>` : ''}`;
}
// Names an area after what it is, with a number. The first area of a kind of one's own needs no number.
function callArea(p, i) {
  const a = p.areas[i], own = p.kinds?.[a.kind], b = own?.name || T.KINDS[a.kind]?.name || 'Area', taken = x => p.areas.some((y, k) => k !== i && y.name === x);
  let n = 1; if (own && !taken(b)) { a.name = b; return; } while (taken(b + ' ' + n)) n++; a.name = b + ' ' + n;
}
// Another time or day. A whole day starts at 6:00, unless one is running already. change: an edit that goes with it.
function pickTime(time, change) {
  const was = dayKey(); opt.time = time; peaks = null; if (!was && dayKey()) sim.demand.clock = 6 * 3600;
  if (change) change(); saveOpt(); render(); stats();
}
// Puts the clock on hour h. On a small map five minutes of traffic run at once, so that the streets look like that hour.
function jump(h) {
  const D = sim.demand; D.clock = T.clamp(h, 0, 23.99) * 3600; sim.demand.settings.from = h; clockHeld = false;
  if (!level.big) { D.hold = true; for (let i = 0; i < 3000; i++) sim.step(); D.hold = false; }
  render(); stats();
}
// Runs the plan through the whole day and keeps how many vehicles are held up in each hour.
async function findPeaks() {
  const key = opt.time, R = await simulate([plan], 3, tr('Looking for the busiest hours'), tr('for 3 simulated days'), true);
  if (R && key === opt.time) { const held = R[0][0].hours.map((_, h) => mean(R[0].map(x => x.hours[h].held))); peaks = {held, top: held.indexOf(Math.max(...held))}; }
  render();
}
// The days and kinds of a plan from outside, checked: 24 numbers from 0 to 200 for each row, and the times if the day has its own.
function cleanDays(p) {
  const o = {}, H = a => Array.isArray(a) && a.length === 24 ? a.map(v => Math.round(T.clamp(+v || 0, 0, 200))) : null, name = (v, d) => String(v || d).slice(0, 40);
  const some = (x, re) => x && typeof x === 'object' ? Object.entries(x).filter(([k, v]) => re.test(k) && v && typeof v === 'object').slice(0, 12) : [];
  for (const [k, v] of some(p.kinds, /^own\d{1,4}$/)) (o.kinds || (o.kinds = {}))[k] = {name: name(v.name, 'My place'), peak: Math.round(T.clamp(+v.peak || 0, 0, 2000)), stay: Math.round(T.clamp(+v.stay || 0, 0, 23)), hours: H(v.hours) || T.WEEKDAY.shop.slice()};
  for (const [k, v] of some(p.days, /^day\d{1,4}$/)) { const hours = {}; for (const r in ROWS) hours[r] = H(v.hours?.[r]) || T.WEEKDAY[r].slice(); for (const r in o.kinds) { const q = H(v.hours?.[r]); if (q) hours[r] = q; } const amount = T.tidyAmount(v.amount); (o.days || (o.days = {}))[k] = {name: name(v.name, 'My day'), hours, ...(amount ? {amount} : {})}; }
  return o;
}
// Drawing the bars: every bar the pointer passes gets its height, in steps of 5%.
function paintAt(e) {
  const box = panel.querySelector('.paint .hours'), r = box.getBoundingClientRect(), h = T.clamp(Math.floor((e.clientX - r.left) / r.width * 24), 0, 23), v = Math.round(T.clamp(1 - (e.clientY - r.top) / r.height, 0, 1) * 40) * 5;
  const a = paint.last ?? h; for (let i = Math.min(a, h); i <= Math.max(a, h); i++) { paint.hours[i] = a === h ? v : Math.round((paint.v + (v - paint.v) * Math.abs(i - a) / Math.abs(h - a)) / 5) * 5; box.children[i].firstElementChild.style.height = paint.hours[i] / 2 + '%'; }
  paint.last = h; paint.v = v; $('paintNow').textContent = `${span(h)}: ${v}%`;
}
panel.addEventListener('pointerdown', e => { const box = e.target.closest('.paint[data-key]'); if (!box || e.button) return; e.preventDefault(); const k = box.dataset.key; paint = {key: k, hours: hoursOf(allDays()[dayKey() || 'weekday'], k).slice()}; box.setPointerCapture(e.pointerId); paintAt(e); });
panel.addEventListener('pointermove', e => { if (paint) paintAt(e); });
for (const how of ['pointerup', 'pointercancel']) panel.addEventListener(how, () => { if (!paint) return; const q = paint; paint = null; if (how === 'pointerup') setHours(q.key, q.hours); else render(); });
// What the buttons and fields of this section do. The listeners for the whole panel pass on what they don't know themselves.
const dayActs = {
  day: () => { dayRow = null; screen = 'day'; panel.scrollTop = 0; render(); }, dayback: () => { screen = 'home'; panel.scrollTop = 0; render(); }, dayrow: v => { dayRow = dayRow === v ? null : v; render(); },
  areaday: v => { dayRow = v; screen = 'day'; panel.scrollTop = 0; render(); panel.querySelector('.sheet')?.scrollIntoView({block: 'center'}); },
  copyday: copyDay, delday: () => { const k = dayKey(); pickTime('day:weekday', () => edit(p => { delete p.days[k]; })); },
  addkind: () => { addKind(); panel.querySelector('.sheet')?.scrollIntoView({block: 'center'}); },
  delkind: () => { const k = dayRow; dayRow = null; edit(p => { (p.areas || []).forEach((a, i) => { if (a.kind === k) setKind(p, i, ''); }); delete p.kinds[k]; for (const d of Object.values(p.days || {})) delete d.hours[k]; }); },
  sethours: () => { const a = +$('setA').value, b = +$('setB').value, v = +$('setV').value, H = hoursOf(allDays()[dayKey() || 'weekday'], dayRow).slice(); if (b <= a) return toast(tr('The second time has to be later than the first.')); for (let h = a; h < b; h++) H[h] = v; setHours(dayRow, H); },
  // The times start out as what the places gave until now, in steps of 10%.
  owntimes: () => { const A = T.busyBy(dayNow()).map((v, h) => [h * 60, Math.round(v * 10) * 10]); setTimes(A.filter((x, i) => !i || x[1] !== A[i - 1][1])); },
  placetimes: () => edit(p => { delete p.days[dayKey()].amount; }),
  cuttime: i => { const A = dayNow().amount, a = A[i][0], b = until(A, +i), half = (a + b) / 2, m = b - a > 10 ? Math.round(half / 5) * 5 : Math.round(half); if (A.length >= T.LONGEST) return toast(tr('A day can have {0} times. Remove one first.', T.LONGEST)); setTimes([...A, [m, A[i][1]]]); },
  droptime: i => { const A = dayNow().amount; setTimes(+i ? A.filter((_, k) => k !== +i) : [[0, A[1][1]], ...A.slice(2)]); },
  saveday: () => { saveDay(); }, pickday: () => $('dayFile').click(),
  peaks: () => { findPeaks(); }, jump: v => jump(+v)};
function dayChange(t) {
  if (t.id === 'time') { if (t.value === 'new') addDay(); else pickTime(t.value); }
  if (t.dataset.times === 'end') endTime(+t.dataset.i, t.value);
  if (t.dataset.times === 'percent') { const A = clone(dayNow().amount), v = parseFloat(t.value); if (!isFinite(v)) { render(); return toast(tr('Write a percentage from 0 to {0}.', T.MOST)); } A[t.dataset.i][1] = v; setTimes(A); }
  if (t.id === 'dayFile' && t.files[0]) { t.files[0].text().then(loadDay, () => toast(tr('That file can’t be read. Check its commas and brackets.'))); t.value = ''; }
  if (t.id === 'clock') jump(+t.value);
  if (t.id === 'pace') { opt.pace = +t.value; saveOpt(); render(); }
  if (t.id === 'dayName') { const k = dayKey(); edit(p => { p.days[k].name = t.value.trim().slice(0, 40) || 'My day'; }); }
  if (t.id === 'bring' && t.value) { const H = clone(daysElsewhere()[t.value].hours), k = dayKey(); edit(p => { for (const r in ROWS) p.days[k].hours[r] = H[r]; }); }
  if (t.id === 'rowFrom' && t.value) setHours(dayRow, t.value === 'usual' ? null : t.value === 'closed' ? Array(24).fill(0) : T.DAYS[t.value].hours[dayRow].slice());
  if (t.id === 'kindName') edit(p => { const K = p.kinds[dayRow], was = K.name; K.name = t.value.trim().slice(0, 40) || 'My place'; (p.areas || []).forEach((a, i) => { if (a.kind === dayRow && a.name.replace(/ \d+$/, '') === was) callArea(p, i); }); });
  if (t.id === 'kindPeak' || t.id === 'kindStay') edit(p => { p.kinds[dayRow][t.id === 'kindPeak' ? 'peak' : 'stay'] = +t.value; });
}
// Twice a second: the clock in the panel, and the numbers that belong to an hour when the hour changes.
function dayStats() {
  if (!dayNow()) return; const at = sim.demand.clock, el = $('clockNow');
  if (el && !clockHeld) { el.textContent = clock(at); $('clock').value = at / 3600; }
  const slot = hourNow() + '|' + rangeNow(); if (shownHour === slot) return; shownHour = slot; const r = rangeNow();
  panel.querySelectorAll('.times').forEach(box => box.querySelectorAll('button').forEach((b, i) => b.classList.toggle('now', i === r)));
  panel.querySelectorAll('.hours').forEach(box => { if (!box.closest('.sheet,.jam,.still')) [...box.children].forEach((b, h) => b.classList.toggle('now', h === hourNow())); });
  if (sel?.area !== undefined && screen === 'home' && !pen && !/INPUT|SELECT/.test(panel.contains(document.activeElement) ? document.activeElement.tagName : '')) render();
}

// ---- the panel ----
// Building blocks of the panel: a row of buttons, a minus/plus stepper and a list. data-do names the action in the click handler below.
const seg = (act, items, now, cls = '') => `<div class="seg ${cls}" role="group">${items.map(([v, l, off]) => `<button data-do="${act}" data-v="${v}" aria-pressed="${String(v) === String(now)}" ${off ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
const step = (act, v, unit, more = '', label = '') => `<span class="step"><button data-do="${act}" data-v="-1" ${more} aria-label="${tr('Less, {0}', esc(label))}">−</button><output>${v}${unit}</output><button data-do="${act}" data-v="1" ${more} aria-label="${tr('More, {0}', esc(label))}">+</button></span>`;
const pickOne = (id, items, now, more = '') => `<select id="${id}" ${more}>${items.map(([v, l]) => `<option value="${v}" ${String(v) === String(now) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
// The panel is written anew on every change. Scroll position and keyboard focus are put back afterwards.
function render() {
  if (!sim) return;
  const keep = panel.scrollTop, focus = document.activeElement && panel.contains(document.activeElement) ? [...panel.querySelectorAll('button,select,input')].indexOf(document.activeElement) : -1;
  places = changes();
  panel.innerHTML = busy ? busyHtml() : screen === 'result' ? resultHtml() : screen === 'import' ? importHtml() : screen === 'zone' ? zoneHtml() : screen === 'share' ? shareHtml() : screen === 'gift' ? giftHtml() : screen === 'day' ? dayHtml() : pave ? paveHtml() : brush ? brushHtml() : pen ? penHtml() : sel ? sel.area !== undefined ? areaHtml(sel.area) : sel.lot !== undefined ? lotHtml(sel.lot) : sel.car ? carHtml(sel.car) : sel.node !== undefined ? nodeHtml(sel.node) : roadHtml(sel.road) : tab === 'plan' ? planHtml() : homeHtml();
  panel.scrollTop = keep; spot = null; if (planOpen()) point(placeAt(panel.querySelector('[data-at]:hover')));
  if (focus >= 0) panel.querySelectorAll('button,select,input')[focus]?.focus({preventScroll: true});
  if (!sel && !pen && !pave && !brush && !busy && screen === 'home') { jams(); aims(); }
  menu();
}
function busyHtml() { if (busy.plain) return `<h2>${busy.title}</h2><p class="soft">${busy.plain}</p><progress max="1" ${busy.value === undefined ? '' : `value="${busy.value}"`}></progress>${busy.quits ? '<p style="margin-top:14px"><button data-do="stop">' + tr('Cancel') + '</button></p>' : ''}`; return `<h2>${busy.title}</h2><p class="soft">${tr('Running the same trips through each layout, {0}.', busy.note)}</p><progress id="bar" max="1" value="0"></progress><p style="margin-top:14px"><button data-do="stop">${tr('Cancel')}</button></p>`; }
// What a map of one's own could show after an update, or nothing when it has everything that the importer can read today.
function newsHtml() {
  const m = mine[opt.city], news = m && !m.city && level.at ? T.lacks(map) : []; if (!news.length) return '';
  return `<div class="note" id="news" style="margin-bottom:14px"><b>${tr('This map can show more now')}</b><p>${tr('It was imported before the page could read these from OpenStreetMap:')}</p><ul>${news.flatMap(n => T.NEWS[n]).map(t => `<li>${tr(t)}</li>`).join('')}</ul><p><button class="full main" data-do="freshen" data-v="${esc(opt.city)}">${tr('Update this map')}</button></p><p class="soft">${m.raw ? tr('Your changes stay. The page uses the map file that it kept, so nothing is downloaded.') : tr('Your changes stay. The page gets the map from OpenStreetMap again.')}</p></div>`;
}
function homeHtml() {
  return `${tabsHtml()}${brokenHtml()}${newsHtml()}<button class="full" data-do="import" style="margin-bottom:${mine[opt.city] ? 8 : 14}px">${Object.keys(mine).length ? tr('Import a map, or manage my maps') : tr('Import my own map')}</button>${mine[opt.city] ? `<div class="${mine[opt.city].city ? '' : 'pair'}" style="margin-bottom:14px">${mine[opt.city].city ? '' : `<button data-do="again" data-v="${esc(opt.city)}">${tr('Import this map again')}</button>`}<button data-do="dropmap" data-v="${esc(opt.city)}">${tr('Remove this map')}</button></div>${view.free?.length ? `<p class="soft">${tr('Click a grey zone round the map to add it, with all its streets or only its larger roads. With fewer roads the map can grow further.')}</p>` : ''}${level.zoned?.have.length > 1 ? `<button class="full" data-do="dropzone" style="margin-bottom:14px">${tr('Remove the zone added last')}</button>` : ''}` : ''}<h2>${tr('Where it jams now')}</h2><ul class="list" id="jams"></ul>
  <p class="soft" style="margin-top:10px">${tr('Click any junction or street on the map to change it.')}</p>
  <h3>${tr('New roads')}</h3><p class="soft">${tr('Draw a local road, a link to a car park or a highway, straight or curved.')}</p><button class="full" data-do="newroad">${tr('Draw a new road')}</button>
  ${timeHtml()}
  <h3>${tr('Traffic from one area')}</h3><p class="soft">${tr('Draw round a housing estate, a shopping street or any other part of the map, then raise or lower its traffic. You can also mark it as a school, shops, homes and so on.')}</p>
  ${plan.areas ? `<ul class="list" style="margin-bottom:10px">${plan.areas.map((a, i) => `<li><button class="jam" data-do="go" data-k="area" data-v="${i}"><b>${esc(named(a.name))}</b><br><span class="soft">${tr('{0} setting out, {1} arriving', percent(a.out), percent(a.in))}</span></button></li>`).join('')}</ul>` : ''}<button class="full" data-do="draw">${tr('Draw an area')}</button>
  ${edgesHtml()}
  <h3>${tr('Where they are going')}</h3><div id="aims"></div><label class="check"><input type="checkbox" id="dye" ${opt.dye ? 'checked' : ''}>${tr('Colour vehicles by where they are going')}</label><p class="soft">${tr('Click a vehicle to see its destination and the way there.')}</p>
  <h3>${tr('Traffic')}</h3>
  <label for="volume" class="row"><span>${tr('Amount of traffic')}</span><b id="vol">${Math.round(opt.volume * 100)}%</b></label><input type="range" id="volume" min="0.4" max="2" step="0.1" value="${opt.volume}">
  <div class="row"><label for="accidents">${tr('Breakdowns and crashes')}</label>${pickOne('accidents', [['off', tr('Off')], ['rare', tr('Rare')], ['often', tr('Often')]], opt.accidents)}</div>
  <p class="soft">${level.notes?.length ? esc(level.notes.map(said).join(' ')) + ' ' : ''}${tr('Streets, lights and bus lines come from OpenStreetMap. The amount of traffic, light timings and some lane counts are estimates, and there are no pedestrians, cyclists or parked cars. So read results as better or worse, not as a forecast.')}</p>
  <details><summary>${tr('Map colours')}</summary><div class="key">${Object.entries(USES).map(([k, l]) => `<span><i style="background:light-dark(${LOOK.light[k]},${LOOK.dark[k]})"></i>${tr(l)}</span>`).join('')}</div></details>`;
}
// The two halves of the home panel. The number of changes shows on the tab, so that nobody has to look for them.
function tabsHtml() { const n = places.reduce((s, x) => s + x.items.length, 0); return seg('tab', [['city', tr('City')], ['plan', tr('My plan') + (n ? ` (${n})` : '')]], tab, 'tabs'); }
// Says what does not work while a street is missing.
const brokenHtml = () => broken ? `<p class="worse"><b>${tr('There is a gap in the streets.')}</b> ${esc(broken)}</p><p class="soft">${tr('Draw a new road to close it. Until then these trips are left out, and the plan can’t be tested.')}</p><p><button class="main" data-do="newroad">${tr('Draw a new road')}</button></p>` : '';
const planOpen = () => tab === 'plan' && screen === 'home' && !sel && !pen && !pave && !brush && !busy;
// Every change on its own line. A place with more than one gets a title that folds its changes away. data-at ties a place to its outline on the map.
function planHtml() {
  const go = (x, inner) => `<button class="plain" data-do="go" data-k="${x.kind}" data-v="${x.id}">${inner}</button>`;
  const group = x => { const open = !folded.has(x.key); return `<li data-at="${x.key}"><div class="row"><button class="plain fold" data-do="fold" data-v="${x.key}" aria-expanded="${open}"><b>${esc(x.name)}</b>&nbsp;(${x.items.length})</button><button data-do="drop" data-v="${x.key}" aria-label="${tr('Remove all changes at {0}', esc(x.name))}">${tr('Remove all')}</button></div>${open ? `<ul class="list">${x.items.map((c, i) => `<li class="row">${go(x, esc(c.text))}<button data-do="drop" data-v="${x.key}" data-i="${i}" aria-label="${tr('Remove: {0}, at {1}', esc(c.text), esc(x.name))}">${tr('Remove')}</button></li>`).join('')}</ul>` : ''}</li>`; };
  const single = x => `<li class="row" data-at="${x.key}">${go(x, `<b>${esc(x.name)}</b><br>${esc(x.items[0].text)}`)}<button data-do="drop" data-v="${x.key}" aria-label="${tr('Remove the change at {0}', esc(x.name))}">${tr('Remove')}</button></li>`;
  return `${tabsHtml()}${brokenHtml()}<h2>${tr('My plan')}</h2>${places.length ? `<p class="soft">${tr('Point at a place to see it outlined in green on the map. Click a change to go there.')}</p><ul class="list plan">${places.map(x => x.items.length > 1 ? group(x) : single(x)).join('')}</ul>` : '<p class="soft">' + tr('No changes yet. This is the street layout on the map today. Click any junction or street on the map to change it.') + '</p>'}
  <p style="margin-top:14px"><button class="main" data-do="test" ${places.length ? '' : 'disabled'}>${tr('Test my plan against today')}</button></p>${places.length ? '<button data-do="clear" class="full">' + tr('Remove all changes') + '</button>' : ''}
  <h3>${tr('This city as a file')}</h3>${saver ? `<p class="soft">${tr('The file holds the whole city: its map with all zones, its name, your changes and the traffic settings. Open it in another browser or in the desktop app.')}</p><button class="full" data-do="savemap" style="margin-bottom:8px">${tr('Save this city to a file')}</button>` : ''}${pickCity()}
  <details><summary>${tr('Only the changes, as text')}</summary><p class="soft">${tr('This text holds your changes without the map, so it only fits the map that is open now. Copy it to keep several versions of a plan.')}</p><textarea id="code" aria-label="${tr('Plan as text')}">${esc(JSON.stringify({city: opt.city, ...plan}))}</textarea><div class="row"><button data-do="copy">${tr('Copy')}</button><button data-do="paste">${tr('Load this text')}</button></div></details>`;
}
// The button for opening a saved city. The file goes to takeFiles(), like one that is dropped on the page.
const pickCity = () => `<button class="full" data-do="pickcity">${tr('Open a city from a file')}</button><input type="file" id="cityFile" hidden>`;
// Marks the place under the pointer, or the one that has the keyboard focus. When it is out of sight, the map moves there after a moment.
function point(key) {
  if (key === spot) return; spot = key; clearTimeout(spotWait);
  const b = places.find(x => x.key === key)?.box; if (!b) return;
  spotWait = setTimeout(() => {
    if (spot !== key || !planOpen()) return;
    const p = view.screen(b.slice(0, 2)), q = view.screen(b.slice(2)), edge = 30;
    if (p[0] < edge || p[1] < edge || q[0] > view.w - edge || q[1] > view.h - edge) glide((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.min(view.cam.z, (view.w - 2 * edge) / (b[2] - b[0]), (view.h - 2 * edge) / (b[3] - b[1])));
  }, 250);
}
const placeAt = e => e?.closest?.('[data-at]')?.dataset.at ?? null;
panel.addEventListener('pointerover', e => point(placeAt(e.target))); panel.addEventListener('pointerleave', () => point(null));
panel.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) point(placeAt(e.target)); }); panel.addEventListener('focusout', () => { if (!panel.matches(':hover')) point(null); });
// The same for the ways in the list of steps. After a tap the way stays on the map, because a finger can't point.
const look = e => { seen = e.closest?.('[data-see]')?.dataset.see ?? null; };
panel.addEventListener('pointerover', e => look(e.target)); panel.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') seen = null; });
stage.addEventListener('pointerdown', () => { seen = null; });
panel.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) look(e.target); }); panel.addEventListener('focusout', () => { if (!panel.matches(':hover')) seen = null; });
const percent = v => Math.round(v * 100) + '%';
const bars = (o, unit) => { const all = Object.entries(o).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]), m = all[0]?.[1] || 1; return all.length ? `<div class="aims">${all.map(([k, v]) => `<div><i style="background:${T.WHY[k].color}"></i><span>${tr(T.WHY[k].label)}</span><u><s style="width:${v / m * 100}%;background:${T.WHY[k].color}"></s></u><b>${unit(v)}</b></div>`).join('')}</div>` : '<p class="soft">' + tr('Nobody right now.') + '</p>'; };
function aims() {
  const box = $('aims'), o = {}; if (!box) return; let n = 0;
  for (const l of net.links) for (const k of l.lanes) for (const c of k.cars) if (c.why) { o[c.why] = (o[c.why] || 0) + 1; n++; }
  box.innerHTML = bars(o, v => Math.round(v / n * 100) + '%');
}
function penHtml() {
  const n = pen.pts.length;
  return `<h2>${tr('Draw an area')}</h2><p>${!n ? tr('Choose what is here in the menu on the map, or leave it as it is.') + ' ' + tr('Click the map where the outline should start.') : n < 3 ? tr('Click the next corner. Straight lines join the corners.') : tr('Click more corners, or click the green dot to close the outline.')}</p><p class="soft">${tr('Drag to move the map and scroll to zoom while you draw.')}</p>
  <p><button class="main" data-do="shut" ${n < 3 ? 'disabled' : ''}>${tr('Close the outline')}</button></p><div class="row"><button data-do="unpen" ${n ? '' : 'disabled'}>${tr('Remove the last corner')}</button><button data-do="nopen">${tr('Cancel')}</button></div>`;
}
let left = [], leftFor = null, leftPlan = null;      // the signs for lotsLeft() and what they were made for
const counts = new Map();
function countOf(i) {                            // vehicles an hour in this area, with and without its settings
  const all = plan.areas, key = JSON.stringify([opt.city, opt.time, dayNow() && hourNow(), rangeNow(), plan.days, plan.kinds, opt.volume, plan.edges, plan.lots, all, i]); if (counts.has(key)) return counts.get(key);
  const flat = all.map((a, k) => k === i ? {...a, out: 1, in: 1} : a), r = {now: T.countArea(base, settings(), all[i], 24000), usual: T.countArea(base, {...settings(), areas: flat}, flat[i], 24000)};
  if (counts.size > 40) counts.clear(); counts.set(key, r); return r;
}
// ---- traffic where streets leave the map ----
// edges: the places where streets leave the open map, see edgesOf in sim.js. plan.edges holds the person's settings for them, by position.
let edges = [];
const edgeSet = E => T.matchEdges(edges, plan.edges).find(x => x[0] === E)?.[1] || {in: 1, out: 1};
// The places where street i of the level leaves the map: none, one, or two for a street that crosses it.
const edgesAt = i => edges.filter(E => E.nodes.some(n => level.roads[i].a === n || level.roads[i].b === n));
// Which way out of the map, in words.
const outward = E => Math.abs(E.out[0]) > Math.abs(E.out[1]) ? E.out[0] > 0 ? 'east' : 'west' : E.out[1] > 0 ? 'south' : 'north';
const edgeText = (E, e) => !E.goes ? tr('{0} coming in', percent(e.in)) : !E.comes ? tr('{0} leaving', percent(e.out)) : e.in === e.out ? tr('{0} both ways', percent(e.in)) : tr('{0} coming in, {1} leaving', percent(e.in), percent(e.out));
function setEdge(E, way, v) {                    // way: 'in' or 'out'. v: 1 is the usual amount
  const now = edgeSet(E);
  return edit(p => { p.edges = [...(p.edges || []).filter((e, k) => plan.edges[k] !== now), {at: E.at.map(Math.round), in: now.in, out: now.out, [way]: v}]; });
}
const nearStep = v => STEPS.reduce((b, x, k) => Math.abs(x - v) < Math.abs(STEPS[b] - v) ? k : b, 0);
const anHour = v => v < 1 ? tr('none') : v < 10 ? tr('under 10') : tr('about {0}', Math.round(v / 10) * 10);
function edgeCount(E) {                          // vehicles an hour there, with and without its settings
  const e = edgeSet(E), key = JSON.stringify(['edge', opt.city, opt.time, dayNow() && hourNow(), rangeNow(), plan.days, plan.kinds, opt.volume, plan.areas, plan.edges, E.at]); if (counts.has(key)) return counts.get(key);
  const now = T.countEdge(base, settings(), E, 16000), r = {now, usual: e.in === 1 && e.out === 1 ? now : T.countEdge(base, {...settings(), edges: (plan.edges || []).filter(x => x !== e)}, E, 16000)};
  if (counts.size > 40) counts.clear(); counts.set(key, r); return r;
}
// The part of a street's panel about the edge of the map.
function edgeHtml(i) {
  const all = edgesAt(i); if (!all.length) return '';
  const row = (E, way, label) => { const k = edges.indexOf(E), v = edgeSet(E)[way], c = edgeCount(E), n = anHour(c.now[way]), id = `edge-${way}-${k}`; return `<label for="${id}" class="row" style="margin:14px 0 0"><span>${label}</span><b id="${id}Now">${percent(v)}</b></label><input type="range" id="${id}" data-edge="${k}" data-way="${way}" min="0" max="${STEPS.length - 1}" step="1" value="${nearStep(v)}" aria-valuetext="${percent(v)}"><p class="soft">${cap(v === 1 ? tr('{0} an hour.', n) : tr('{0} an hour, usually {1}.', n, anHour(c.usual[way])))}</p>`; };
  return `<h3>${tr('Traffic at the edge of the map')}</h3><p class="soft">${tr('This street goes on outside the map. Choose how much traffic it brings in and takes away.')}</p>${all.map(E => `${all.length > 1 ? `<p><b>${tr(WAYS[outward(E)].edge)}</b></p>` : ''}${E.comes ? row(E, 'in', tr('Vehicles coming in')) : ''}${E.goes ? row(E, 'out', tr('Vehicles leaving')) : ''}`).join('')}
  <p class="soft">${tr('These numbers are estimates for {0}.', whenText())} ${tr('If more vehicles want to come in than the street can take, they wait outside the map, and a red label shows how many.')} ${tr('Tests of your plan use the same setting for today and for the plan.')}</p>`;
}
// The list on the home panel: changed places first, then the biggest streets. Smaller streets are folded away.
function edgesHtml() {
  if (!edges.length) return '';
  const on = E => { const e = edgeSet(E); return e.in !== 1 || e.out !== 1; }, item = E => `<li><button class="jam" data-do="edge" data-v="${edges.indexOf(E)}"><b>${esc(named(E.name) || tr('Unnamed street'))}</b><br><span class="soft">${tr(WAYS[outward(E)].edge)}, ${edgeText(E, edgeSet(E))}</span></button></li>`;
  const mine = edges.filter(on), rest = edges.filter(E => !on(E)), big = rest.filter(E => E.rank > 3).slice(0, 6), small = rest.filter(E => !big.includes(E));
  return `<h3>${tr('Traffic at the edge of the map')}</h3><p class="soft">${tr('Raise or lower the traffic on a main road or highway where it leaves the map.')}</p>${mine.length + big.length ? `<ul class="list">${[...mine, ...big].map(item).join('')}</ul>` : ''}${small.length ? `<details><summary>${mine.length + big.length ? tr('Other streets at the edge') : tr('Streets at the edge')} (${small.length})</summary><ul class="list">${small.map(item).join('')}</ul></details>` : ''}`;
}
// Shows the street at such a place, with its end at the edge in view.
function goEdge(E) {
  const at = level.roads.map((r, i) => i).filter(i => E.nodes.includes(level.roads[i].a) || E.nodes.includes(level.roads[i].b)), i = at.find(i => (level.roads[i].root ?? i) === E.road) ?? at[0];
  if (i === undefined) return; choose({road: i}); glide(E.at[0] - E.out[0] * 40, E.at[1] - E.out[1] * 40, Math.max(view.cam.z, 3));
}
// How full a drawn car park is right now.
function lotText(a) {
  const L = sim.lot(T.lotKey(a)); if (!L) return '';
  return tr('{0} of {1} places taken.', L.taken, L.places) + (L.full ? ' ' + tr('{0} {0|vehicle|vehicles} found it full.', L.full) : '');
}
// The panel for a drawn area. The sections after it do the same for a vehicle, a junction and a street.
function areaHtml(i) {
  const a = plan.areas[i], c = countOf(i), n = anHour, lot = T.KINDS[a.kind]?.lot;
  const row = (id, label, v, now, usual) => `<label for="${id}" class="row" style="margin:14px 0 0"><span>${label}</span><b id="${id}Now">${percent(v)}</b></label><input type="range" id="${id}" min="0" max="${STEPS.length - 1}" step="1" value="${nearStep(v)}" aria-valuetext="${percent(v)}"><p class="soft">${cap(tr(v === 1 ? later('{0} an hour.') : a.kind ? later('{0} an hour, typical is {1}.') : later('{0} an hour, usually {1}.'), n(now), n(usual)))}</p>`;
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${esc(named(a.name))}</h2>
  <div class="row"><label for="areaKind">${tr('What is here')}</label>${pickOne('areaKind', [['', tr('As on the map')], ...Object.entries(T.KINDS).map(([k, v]) => [k, tr(v.label)]), ...Object.entries(plan.kinds || {}).map(([k, v]) => [k, esc(named(v.name))]), ['new', tr('A new kind of place…')]], a.kind || '')}</div>
  ${lot ? `${lotFields(a)}<p class="soft">${tr('The type and the number of places decide how many vehicles come and go, and what for. 100% is typical.')}</p>` : plan.kinds?.[a.kind] ? `<p class="soft">${tr('It gets the traffic you chose for this kind of place, whatever its size. 100% is the number you chose.')}</p>` : a.kind ? `<p class="soft">${tr('It gets the typical traffic of this kind of place, at this size and time of day, instead of what the map shows here. 100% is typical.')}</p>` : ''}${row('areaOut', tr('Vehicles setting out from here'), a.out, c.now.out, c.usual.out)}${row('areaIn', tr('Vehicles coming here'), a.in, c.now.in, c.usual.in)}
  ${a.kind && a.kind !== 'home' && !lot ? `<h3>${tr('Its hours')}</h3><div class="still">${hourChart([hoursOf(dayNow() || T.DAYS.weekday, a.kind)], {max: 200, now: dayNow() ? hourNow() : -1, label: tr('By hour')})}</div><button class="full" data-do="areaday" data-v="${a.kind}">${tr('See or change its hours')}</button>` : ''}
  <h3>${tr('What these trips are for')}</h3>${bars(c.now.why, v => Math.round(v) + '/h')}
  <p class="soft" style="margin-top:12px">${a.kind ? tr('These numbers are estimates for {0}.', whenText()) : tr('These numbers are estimates for {0} from the homes, workplaces, shops and other places inside the outline. If the outline covers a street at the edge of the map, the traffic entering and leaving there counts too.', whenText())} ${tr('Tests of your plan use the same setting for today and for the plan.')}</p>
  ${waysHtml({area: i})}<label for="areaName" class="soft">${tr('Name')}</label><input class="text" id="areaName" maxlength="40" value="${esc(named(a.name))}">
  <p class="soft" style="margin-top:12px">${tr('Drag the blue corners on the map to change the shape.')}</p><button class="full" data-do="noarea">${tr('Delete this area')}</button>`;
}
function goal(c) {                               // where a vehicle is going, as HTML
  if (!c.to && !c.spot?.park) return tr('outside this map');
  const street = esc(named(level.roads[+c.dest.slice(1)]?.name) || ''), place = c.to?.name && esc(named(c.to.name));
  if (c.spot?.park) return (street ? tr('the car park on {0}', street) : tr('the car park on the new road')) + (place ? tr(', for {0}', place) : '');
  if (c.to?.lot && !place) return tr('Car park') + (street ? ', ' + street : '');
  return place || (street ? tr('on {0}', street) : tr('on an unnamed street'));
}
function carHtml(c) {
  if (c.line) return `<button class="back" data-do="back">${tr('Back')}</button><h2>${tr('City bus {0}', esc(c.line.ref))}</h2><p>${tr('It follows its real line and stops along the way.')}</p><p id="carNow" class="soft"></p>`;
  const W = T.WHY[c.why], o = c.from && Object.entries(sim.demand.all).filter(([, L]) => L.includes(c.from)).map(x => x[0]), k = o && (o.find(x => x !== 'work') || o[0]);
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${tr(T.TYPES[c.type].name)}</h2>
  ${c.why === 'pass' ? `<div class="row"><b style="text-align:left"><i class="blob" style="background:${W.color}"></i>${tr('Passing through')}</b></div><p>${tr('It comes from outside this map and leaves it again, without stopping here. It keeps to main roads, and takes local streets, slow streets and bumps only when there is no other way or the main roads are jammed.')}</p>` : `<div class="row"><span>${tr('Going to')}</span><b><i class="blob" style="background:${W.color}"></i>${tr(W.label)}</b></div><div class="row"><span>${tr('Place')}</span><b>${goal(c)}</b></div>
  <div class="row"><span>${tr('Set out from')}</span><b>${c.from ? c.from.name ? esc(named(c.from.name)) : k ? tr(T.WHY[k].label) : tr('This map') : tr('outside this map')}</b></div>`}<p id="carNow" class="soft"></p>`;
}
const alive = c => !!c.link && c.link.lanes[c.lane]?.cars.includes(c);
function wayOf(c) {                              // the line ahead of a vehicle, up to its door
  const pts = [], cut = (l, i, a, b) => { const k = l.lanes[Math.min(i, l.n - 1)]; pts.push(T.sample(k.pts, k.cum, a)); k.pts.forEach((p, j) => { if (k.cum[j] > a && k.cum[j] < b) pts.push(p); }); pts.push(T.sample(k.pts, k.cum, b)); };
  let l = c.link, i = c.lane, from = Math.max(c.pos, 0), quit = c.quit;
  for (let n = 0; l && n < 400; n++) {
    const ring = l.road.ring !== undefined; if (!c.line && !ring) quit = net.exitOf(sim._way(c), l, n ? undefined : c.lane);
    const next = c.line ? c.line.links[c.leg + n + 1] || null : n ? sim._hop(c, l, undefined, quit) : c.next, end = l.lanes[Math.min(i, l.n - 1)].len;
    cut(l, i, Math.min(from, end), !next && c.spot?.at ? Math.max(from, sim._along(l, c.spot, .25, .85)) : !next && c.dest?.[0] === 'r' ? Math.max(from, l.length * .6) : end);
    if (!next) break;
    const to = l.joins.get(next)?.[i], j = !n && l === c.link && !c.line ? c.nextLane : to && to.length ? to[0] : 0;
    try { pts.push(...net.turn(l, Math.min(i, l.n - 1), next, Math.min(j, next.n - 1)).pts); } catch {}
    i = j; l = next; from = 0;
  }
  return {pts, at: c.spot?.at ? [c.spot.x, c.spot.y] : null, color: c.line ? '#d0142e' : T.WHY[c.why].color};
}
// The five junctions with the most vehicles held up.
function jamList() {
  const by = new Map();
  for (const l of net.links) { const n = net.nodes[l.to]; if (n.gate) continue; const o = n.origin; by.set(o, (by.get(o) || 0) + l.loss); }
  return [...by].filter(x => x[1] > .8).sort((a, b) => b[1] - a[1]).slice(0, 5);
}
// Updates the list in place, twice a second, so that a button doesn't vanish under the pointer.
function jams() {
  const ul = $('jams'); if (!ul) return;
  const J = jamList(), max = Math.max(8, J[0]?.[1] || 0);
  if (!J.length) { ul.innerHTML = '<li class="soft">' + tr('Traffic is flowing. Nothing is queueing.') + '</li>'; return; }
  while (ul.children.length > J.length || ul.firstElementChild && !ul.firstElementChild.firstElementChild) ul.lastElementChild.remove();
  J.forEach(([n, v], i) => {
    let li = ul.children[i];
    if (!li) { li = document.createElement('li'); li.innerHTML = '<button class="jam" data-do="go" data-k="node"><b></b> <span class="soft"></span><i></i></button>'; ul.append(li); }
    const b = li.firstElementChild; b.dataset.v = n; b.children[0].textContent = nodeName(n); b.children[1].textContent = tr('{0} held up', Math.round(v)); b.children[2].style.width = v / max * 100 + '%';
  });
}
const ARROW = {1: '<path d="M20 22V13H7M11 8l-5 5 5 5"/>', 2: '<path d="M13 23V4M7 9l6-6 6 6"/>', 4: '<path d="M6 22V13h13M15 8l5 5-5 5"/>'}, TURN = {1: later('left'), 2: later('straight on'), 4: later('right')};
function laneHtml(a) {
  const l = a.link && (draft ? draft.net.byKey.get(a.link.key) : a.link); if (!l) return '<p class="soft">' + tr('No traffic comes in this way.') + '</p>';
  const tags = approaches(net.nodes[l.to].origin), to = b => tags.filter(a => l.ways.some(x => x.road.id === a.i && net.heading(l, x) === b)).map(a => a.i), names = b => to(b).map(i => `${tags.find(a => a.i === i)?.tag || '?'} ${roadName(i)}`).join(', ');
  const show = net.side < 0 ? l.shown.map((m, i) => [m, i]) : l.shown.map((m, i) => [m, i]).reverse();   // as the driver sees them, left to right
  return `<div class="lanes">${show.map(([m, i]) => `<div class="lane" style="border-top:5px solid ${joins?.from.find(f => f.l.key === l.key && f.i === i)?.color || 'transparent'}">${[1, 2, 4].filter(b => l.possible & b).map(b => `<button data-do="arrow" data-r="${a.i}" data-d="${a.dir}" data-l="${i}" data-v="${b}" aria-pressed="${!!(m & b)}" aria-label="${tr('Lane {0} from the kerb: {1}', i + 1, `${tr(TURN[b])}, ${esc(names(b))}`)}" title="${esc(names(b))}"><svg viewBox="0 0 26 26">${ARROW[b]}</svg><small>${to(b).map(i => tags.find(a => a.i === i)?.tag || '?').join(' ')}</small></button>`).join('')}</div>`).join('')}</div>`;
}
// Lanes into a roundabout: every exit, or only the ones whose letters are switched on. They stand in the order in which one passes them.
function exitsHtml(a, A) {
  const l = a.link && (draft ? draft.net.byKey.get(a.link.key) : a.link); if (!l) return '<p class="soft">' + tr('No traffic comes in this way.') + '</p>';
  const left = net.side < 0, order = l.lanes.map((_, i) => i); if (!left) order.reverse();
  const every = `<path d="M13 23V17"/><circle cx="13" cy="11" r="5.5"/><path d="M${left ? '3 11H1M25 11H23' : '23 11h2M1 11h2'}M13 1v2"/>`, outs = ringOuts(l);
  return `<div class="lanes">${order.map(i => { const go = goesOf(l, i), at = `data-do="exit" data-r="${a.i}" data-l="${i}"`; return `<div class="lane exits" style="border-top:5px solid ${joins?.from.find(f => f.l.key === l.key && f.i === i)?.color || 'transparent'}"><button ${at} data-v="-1" aria-pressed="${!go}" title="${tr('Every exit')}" aria-label="${tr('Lane {0} from the kerb: every exit', i + 1)}"><svg viewBox="0 0 26 26">${every}</svg></button>${outs.map(r => { const t = A.find(x => x.i === r)?.tag || '?', name = esc(roadName(r)); return `<button ${at} data-v="${r}" aria-pressed="${!!go?.includes(r)}" title="${t}: ${name}" aria-label="${tr('Lane {0} from the kerb: exit {1}', i + 1, t + ', ' + name)}">${t}</button>`; }).join('')}</div>`; }).join('')}</div>`;
}
// The streets by which one can leave the roundabout at the end of link l, and those that its lane i is kept for (null: all of them).
const ringOuts = (l, N = draft ? draft.net : net) => [...new Set(N.exitsFrom(l).map(x => x.road.id))];
const goesOf = (l, i) => l.goes?.[i] ? [...new Set(l.goes[i].map(x => x.road.id))] : null;
// Writes the exits of the lanes of link l into plan p. by(i): the streets for lane i, or null for all. Lanes marked for the first exit in an older plan come along.
function putExits(p, l, by) { const e = road(p, l.road.id), d = l.dir, E = {}; for (const i of l.every) { const q = by(i); if (q) E[i] = q; } e.exits = {...e.exits, [d]: E}; if (e.first) delete e.first[d]; }
// Lets lane i of link l use exit r, or no longer. The first choice closes all other exits, and taking the last one away opens them all.
function flipExit(l, i, r) {
  const was = goesOf(l, i) || [], all = ringOuts(l, net), now = r < 0 ? [] : was.includes(r) ? was.filter(x => x !== r) : all.filter(x => x === r || was.includes(x)), open = !now.length || now.length === all.length;
  if (edit(p => putExits(p, l, k => k !== i ? goesOf(l, k) : open ? null : now)) && open && was.length) toast(tr('This lane may use every exit again.'));
}
function across(n, R) {                          // a street that runs over the circle without belonging to this junction
  const q = level.nodes[n], own = level.roads.find(r => r.a === n || r.b === n);
  return level.roads.findIndex(r => !r.gone && r.a !== n && r.b !== n && (r.level || 0) === (own?.level || 0) && r.pts.some((p, i) => i && T.pointSeg([q.x, q.y], r.pts[i - 1], p) < R));
}
// How many buildings a roundabout of this radius would touch.
function hits(n, R) {
  const c = level.nodes[n];
  return level.buildings.filter(b => b.pts.some((p, i) => T.pointSeg([c.x, c.y], p, b.pts[(i + 1) % b.pts.length]) < R)).length;
}
// ---- large roundabouts ----
// A large roundabout is a circle of ordinary streets, see _loops in sim.js. Its panel opens from any of these streets, as sel = {road} and sub = 'round'.
// loopOf: the roundabout that street i is a part of. loopArms: the streets that join it, in driving order, each with a letter, the link that leads in and the one that leads out.
const loopOf = i => { const key = net?.roads.find(r => r.id === i)?.ring, g = net?.rings[key]; return g?.loop ? {...g, key} : null; };
const inLoop = () => sub === 'round' && sel?.road !== undefined ? loopOf(sel.road) : null;
function loopArms(g) {
  const A = new Map(), N = net;
  for (const r of g.roads) {
    const n = N.nodes[r.lanes[0] ? r.a : r.b], put = (l, k) => { const i = l.road.id; if (!A.has(i)) A.set(i, {i}); A.get(i)[k] = l; };
    for (const l of n.in) if (N.entersRing(l)) put(l, 'link'); for (const l of n.out) if (l.road.ring !== g.key) put(l, 'out');
  }
  return [...A.values()].map((a, k) => ({...a, tag: String.fromCharCode(65 + k % 26) + (k > 25 ? 2 : '')}));
}
const loopName = g => { const by = {}; for (const r of g.roads) if (r.name) by[r.name] = (by[r.name] || 0) + 1; return named(Object.keys(by).sort((a, b) => by[b] - by[a])[0]) || tr('Large roundabout'); };
// The lanes into the roundabout that is open, large or not.
const entriesNow = () => inLoop() ? loopArms(inLoop()) : sel?.node !== undefined ? approaches(sel.node) : [];
function loopHtml(g) {
  lay(); const A = loopArms(g), tag = a => `<span class="tag">${a.tag}</span>`;
  let h = `<button class="back" data-do="back">${tr('Back')}</button><h2>${esc(loopName(g))}</h2><p class="soft">${tr('A large roundabout. Traffic going round has priority, and every part of it can have its own lanes, lights and speed limit.')}</p>
  <h3>${tr('Exits for each lane')}</h3><p>${tr('Each grey box is one lane going in, as the driver sees them. Press the letters of the exits that this lane may use, or the circle for every exit. You can also tap the dot of a lane on the map and then the exits.')}</p>
  ${A.some(a => a.link?.n > 1) ? `<button class="full" data-do="shareexits">${tr('Share the exits like a turbo roundabout')}</button><p class="soft" style="margin-top:6px">${tr('The lane at the kerb gets the first exits, the lane at the middle the later ones. Everybody stays in their lane until just before their exit.')}</p>` : ''}${A.some(a => a.link?.goes) ? `<button class="full" data-do="allexits">${tr('Every exit for every lane')}</button>` : ''}`;
  for (const a of A) {
    h += `<div class="way"><div class="row"><span>${tag(a)}<b>${esc(roadName(a.i))}</b></span><button data-do="go" data-k="road" data-v="${a.i}">${tr('Street')}</button></div>`;
    if (!a.link) { h += `<p class="soft">${tr('Only an exit.')}</p></div>`; continue; }
    const on = net.onward(a.link);
    h += exitsHtml(a, A) + `<div class="row"><span>${tr('Lanes from here to the next street')}</span>${step('looplanes', on.n, '', `data-r="${on.road.id}"`, tr('lanes on this part of the roundabout'))}</div>${bypassHtml(a)}</div>`;
  }
  return h + `<p class="soft">${tr('Click a junction on the roundabout to give it lights or to choose where its lanes go.')}</p><p><button class="full" data-do="noround">${tr('Treat it as ordinary streets')}</button></p>`;
}
const bypassHtml = a => a.link && firstExit(a.link) ? `<button class="full" data-do="bypass" data-r="${a.i}">${tr('Add a bypass to the first exit')}</button>` : '';
// The first street by which somebody from link l can leave the roundabout, other than their own.
const firstExit = l => net.exitsFrom(l).find(x => x.road.root !== l.road.root && !x.only);
// Draws a one-way road from link l to the first exit, outside the roundabout, so that nobody who goes there has to enter it. It is a drawn road like any other.
// It leaves its street some metres before the roundabout (back) and runs beside it (out metres from its kerb lane). Several are tried until one fits.
function bypass(l) {
  const x = firstExit(l), R = net.rings[sel.node]?.r || 0, path = [], own = (i, last) => { const p = level.roads[i].pts, n = last; return level.roads[i].a === n ? p : p.slice().reverse(); };      // own: the line of a street, from the roundabout outwards
  if (!x) return; for (let o = net.onward(l), k = 0; o && k < 60; o = net.onward(o), k++) { path.push(...o.lanes[0].pts); if (o.out.includes(x)) break; }
  const end = n => sel.node !== undefined ? sel.node : net.nodes[n].origin, A = own(l.road.id, end(l.to)), Z = own(x.road.id, end(x.from)), a = T.lengths(A), z = T.lengths(Z), c = T.lengths(path), long = c.at(-1) > 70, on = plan.built || [];
  const b0 = {id: newId(), type: 'one', name: tr('Bypass'), cls: l.road.cls, kmh: Math.min(l.road.kmh, 65), level: l.road.level || 0}, P = v => v.map(q => Math.round(q * 10) / 10);
  for (const out of [2.4, 3.4, 5]) for (const back of [50, 70, 35, 100, 25]) {
    const s = R + back; if (s > a.at(-1) - 14 || s > z.at(-1) - 14) continue;
    const side = T.offsetLine(path, out * T.LANE * net.side), e = T.lengths(side), mid = (long ? [.2, .5, .8] : [.5]).map(k => [...P(T.sample(side, e, e.at(-1) * k)), 1]);
    const b = {...b0, pts: [P(T.sample(A, a, s)), ...mid, [...P(T.sample(Z, z, s)), 1]]}, lv = T.extend(map, {...plan, built: [...on, b]}), mine = lv.roads.filter(r => r.built === b.id);
    if (lv.wrong || mine.length !== 1) continue;                 // it would run into another street
    const ends = [mine[0].a, mine[0].b].map(n => lv.roads.filter(r => !r.gone && r.built !== b.id && (r.a === n || r.b === n)).map(r => r.root)); if (!ends[0].includes(l.road.root) || !ends[1].includes(x.road.root)) continue;
    if (check(lv, {...T.reseat(level, lv, {...plan, built: [...on, b]})}, base)) continue;
    const was = sel, inside = sub; if (!rebuilt(L => [...L, b])) return; const k = inside === 'round' ? level.roads.findIndex((r, i) => loopOf(i)) : -1;
    choose(inside === 'round' ? k >= 0 ? {road: level.roads[was.road] && loopOf(was.road) ? was.road : k, sub: 'round'} : null : was); return toast(tr('The bypass is there. You can move its bends like those of any road you drew.'));
  }
  toast(tr('There is no room for a bypass here. Draw one yourself with “New road”.'));
}
// ---- lights ----
// The steps of the lights as they are now, to work on: S in the form of plan.nodes[n].stages, G the seconds. Both are empty without lights.
const stepsOf = n => { const N = net.nodes[n]; return {S: clone(N.steps), G: N.steps.length ? N.greens.slice() : []}; };
// Writes these steps into plan p. Without S the lights of a plain junction are as usual again, and those of a roundabout are gone. split: one approach at a time.
function writeSteps(p, n, shape, S, G, split) {
  const e = node(p, n), plain = shape === 'priority'; for (const k of ['stages', 'greens', 'split']) delete e[k];
  if (plain) e.control = 'lights'; if (S) e.stages = S; if (G) e.greens = G; if (split) e.split = true;
  if (plain && !S && !G && !split && todayKind(n) === 'lights') delete e.control;
}
const putSteps = (n, S, G, split) => edit(p => writeSteps(p, n, shapeOf(n), S, G, split));
const litAt = n => net.entries(net.nodes[n]).filter(l => net.nodes[n].steps.some(s => s[l.road.id]));
const HOW = {pairs: later('Opposite approaches together'), split: later('One approach at a time'), turns: later('Turns across traffic on their own')};
// Is the way from link l to link b green in step s of S? Without b: has anybody on l green?
const greenIn = (s, l, b) => { const m = s[l.road.id]; return !!m && (!b || m === 7 || m.includes(b.road.id)); };
// Which of the ready-made ways the lights work in, or 'own'.
const howNow = n => { const L = litAt(n), now = JSON.stringify(net.nodes[n].steps); return Object.keys(HOW).find(k => JSON.stringify(net.stepsFor(L, k)) === now) || 'own'; };
// What writeSteps needs for one of these ways, with lights for the links L of network N.
function readySteps(N, n, shape, how, L) {
  const usual = N.usuallyLit(N.nodes[n]), same = shape === 'priority' && how !== 'turns' && usual.length === L.length && usual.every(l => L.includes(l));
  return same ? [null, null, how === 'split'] : [N.stepsFor(L, how)];
}
const setHow = (n, how, L = litAt(n)) => putSteps(n, ...readySteps(net, n, shapeOf(n), how, L));
// Makes junction n of this shape in plan p. lit: null for no lights, or {how, on, S, G, ring}: the way they work, the streets that have one (without on, the usual
// ones), and own steps and green times, which are kept where they still fit.
function retype(p, n, shape, extra, lit) {
  control(p, n, shape === 'priority' && lit ? 'lights' : shape, extra); if (!lit) return;
  const N = new T.Network(level, p), ring = shape === 'ring', own = lit.how === 'own' && !ring && !lit.ring && lit.S, all = N.entries(N.nodes[n]), L = lit.on ? all.filter(l => lit.on.includes(l.road.id)) : N.usuallyLit(N.nodes[n]); if (!L.length) return;
  const [S, , split] = own ? [lit.S] : readySteps(N, n, shape, lit.how === 'own' || ring && lit.how === 'turns' ? 'pairs' : lit.how, L), who = s => Object.keys(s).join();
  const G = lit.G && (S || N.stepsFor(L, split ? 'split' : 'pairs')).map(s => lit.G[lit.S.findIndex(o => who(o) === who(s))]);      // each step keeps its time, if the same streets have green in it
  writeSteps(p, n, shape, S, G?.every(Boolean) ? G : null, split);
}
// The lights of junction n as they are now, for retype(). Steps of a large roundabout only name streets, so they don't fit another type.
const lightsNow = n => hasLights(n) ? {how: howNow(n), on: litAt(n).map(l => l.road.id), ring: shapeOf(n) === 'ring', S: stepsOf(n).S, G: plan.nodes[n]?.greens} : null;
// Switches all lights of junction n on or off. Its type stays.
const setLights = (n, on) => edit(p => { const shape = shapeOf(n); if (on) return writeSteps(p, n, shape, ...readySteps(net, n, shape, 'pairs', net.usuallyLit(net.nodes[n]))); if (shape === 'priority') return control(p, n, 'priority', {}); const e = node(p, n); delete e.stages; delete e.greens; });
// Gives street i a light at junction n, or takes it away. A new light shares a step with the approach it faces, or gets a step of its own.
function setLit(n, i, on) {
  const N = net.nodes[n], all = net.entries(N), l = all.find(l => l.road.id === i), ring = kindOf(n) === 'ring', {S, G} = stepsOf(n), lit = litAt(n); if (!l) return;
  if (on) {
    if (!S.length) return setHow(n, 'pairs', [l]);
    const k = S.findIndex(s => { const o = lit.filter(o => s[o.road.id]); return o.length === 1 && net.facing(o[0], l); }), free = ring ? S.findIndex(s => !Object.keys(s).length) : -1;
    if (k >= 0) S[k][i] = 7; else if (free >= 0) { S[free][i] = 7; G[free] = Math.max(G[free], 18); } else { S.push({[i]: 7}); G.push(18); }
  } else {
    if (lit.length < 2) return setLights(n, false);
    for (let k = S.length - 1; k >= 0; k--) if (S[k][i]) { delete S[k][i]; if (!Object.keys(S[k]).length) { S.splice(k, 1); G.splice(k, 1); } }
    if (S.length < 2) { S.push({}); G.push(10); }
  }
  putSteps(n, S, G);
}
// Streets and ways on that would never get green in these steps, in words, or null.
function forgotten(n, S) {
  const ring = kindOf(n) === 'ring', A = approaches(n), name = i => `${A.find(a => a.i === i)?.tag || '?'} ${roadName(i)}`;
  for (const l of litAt(n)) for (const b of ring ? [null] : l.out) if (!S.some(s => greenIn(s, l, b))) return tr('{0} needs green in at least one step. Switch it on in another step first.', ring ? roadName(l.road.id) : `${name(l.road.id)} → ${name(b.road.id)}`);
  return null;
}
// Turns with a green of their own that share a lane with other traffic. to: the streets they lead to. lanes: arrows that would keep a lane for
// them, or null when there is no lane to spare, or when the arrows can't tell them from others.
function sharing(l) {
  const when = b => l.green.get(b).join(), out = []; if (!l.turnLights) return out;
  for (const h of [1, 4]) {
    const all = l.out.filter(b => net.heading(l, b) === h), mine = all.filter(b => l.lanes.some((_, i) => l.lanesTo.get(b)?.includes(i) && l.out.some(o => when(o) !== when(b) && l.lanesTo.get(o)?.includes(i)))); if (!mine.length) continue;
    const at = h === (net.side < 0 ? 4 : 1) ? l.n - 1 : 0, was = l.shown.reduce((x, y) => x | y, 0), m = l.shown.map((m, i) => i === at ? h : m & ~h), same = all.every(b => when(b) === when(all[0]));
    out.push({b: h, to: mine.map(b => b.road.id), lanes: same && m.every(Boolean) && m.reduce((x, y) => x | y, 0) === was ? m : null});
  }
  return out;
}
// A small picture of the way from link l to link b, seen from above like the map: the dot is where one comes from.
function wayIcon(l, b) {
  let u = Math.atan2(-l.end[1], -l.end[0]), v = Math.atan2(b.start[1], b.start[0]); const gap = Math.atan2(Math.sin(v - u), Math.cos(v - u)), more = Math.max(0, 1.3 - Math.abs(gap)) / 2 * (gap < 0 ? -1 : 1);
  u -= more; v += more;                                          // streets close together are drawn further apart, or one could not see the arrow
  const at = (t, k) => [15 + Math.cos(t) * k, 15 + Math.sin(t) * k], f = q => q.map(v => v.toFixed(1)).join(' '), a = at(u, 11), e = at(v, 12), w = s => { const p = at(v, 6.5); return [p[0] - Math.sin(v) * 4.2 * s, p[1] + Math.cos(v) * 4.2 * s]; };
  return `<svg class="above" viewBox="0 0 30 30"><path d="M${f(a)}Q15 15 ${f(e)}M${f(w(1))}L${f(e)}L${f(w(-1))}"/><circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="1.8"/></svg>`;
}
// What the pointer is on in the list of steps, so that the map can show it: the step, the street one comes from and the one to drive to.
let seen = null;
// The ways that belong to it, for view.js: {ways: [{l, b, on}], from: [{l, on}]}. from: whole streets, before a roundabout. on: green in that
// step, or null where no step is meant.
function seenWays() {
  if (seen === null || sel?.node === undefined || busy || screen !== 'home') return null;
  const [i, r, to] = seen.split(':'), n = sel.node, s = net.nodes[n].steps[i], L = net.entries(net.nodes[n]).filter(l => !r || l.road.id === +r); if (!L.length || i && !s) return null;
  if (net.rings[n]) return {ways: [], from: L.map(l => ({l, on: i ? greenIn(s, l) : null})).filter(f => r || f.on)};
  return {from: [], ways: L.flatMap(l => l.out.filter(b => !to || b.road.id === +to).map(b => ({l, b, on: i ? greenIn(s, l, b) : null}))).filter(w => r || w.on)};
}
function lightsHtml(n, A, tag) {
  const N = net.nodes[n], ring = kindOf(n) === 'ring', lit = litAt(n), how = howNow(n), on = a => lit.some(l => l.road.id === a.i), L = A.filter(a => a.link && on(a)), letter = i => A.find(a => a.i === i)?.tag || '?';
  if (!hasLights(n)) return '';
  let h = `<h3>${tr('Which approaches have lights')}</h3><p class="soft">${ring ? tr('While a street has green, traffic going round waits in front of it. Streets without a light give way as usual.') : tr('Traffic without a light gives way to the others.')}</p>
  ${A.filter(a => a.link).map(a => `<label class="check" data-see=":${a.i}"><input type="checkbox" data-lit="${a.i}" ${on(a) ? 'checked' : ''}>${tag(a.i)}<span>${esc(roadName(a.i))}</span></label>`).join('')}`;
  if (!N.steps.length) return h;
  h += `<h3>${tr('Steps of the lights')}</h3><p>${tr('The lights go through these steps and start again.')} ${ring ? tr('Switch on the streets that have green in each step.') : tr('Switch on the ways that have green in each step. That way a turn can have its own light.')}</p>
  <div class="row"><label for="how">${tr('Order')}</label>${pickOne('how', [...choices(Object.entries(HOW)).filter(([k]) => !ring || k !== 'turns'), ...(how === 'own' ? [['own', tr('My own steps')]] : [])], how)}</div>`;
  if (!ring) h += `<p>${tr('Each row is a street that traffic comes from. Each button is a way on, with the letter of the street it leads to. The arrows point the same way as on the map. Point at a button to see it there.')}</p>`;
  const name = i => `${letter(i)} ${roadName(i)}`, button = (i, a, b, s) => {
    const on = greenIn(s, a.link, b), shut = b && !a.link.out.includes(b), what = esc(b ? `${name(a.i)} → ${name(b.road.id)}` : roadName(a.i));
    return `<button data-do="aspect" data-see="${i}:${a.i}${b ? ':' + b.road.id : ''}" data-i="${i}" data-r="${a.i}" data-v="${b ? b.road.id : ''}" aria-pressed="${on && !shut}" ${shut ? 'disabled' : ''} aria-label="${tr('Step {0}, {1}: green', i + 1, what)}" title="${what}: ${shut ? tr('no lane leads there') : on ? tr('Green') : tr('Red')}">${b ? wayIcon(a.link, b) + `<small>${letter(b.road.id)}</small>` : `<svg viewBox="0 0 26 26"><g transform="rotate(${Math.round(Math.atan2(a.link.end[0], -a.link.end[1]) * 180 / Math.PI)} 13 13)">${ARROW[2]}</g></svg>`}</button>`;
  }, order = l => A.flatMap(a => l.ways.filter(b => b.road.id === a.i));
  h += N.steps.map((s, i) => `<div class="way" data-step="${i}"><div class="row" data-see="${i}"><b>${tr('Step {0}', i + 1)}</b>${step('green', N.greens[i], ' s', `data-i="${i}"`, tr('length of step {0}', i + 1))}</div>
    ${L.map(a => `<div class="from${ring ? ' one' : ''}${greenIn(s, a.link) ? '' : ' off'}" data-see="${i}:${a.i}"><span>${tag(a.i)}<span>${esc(roadName(a.i))}</span></span><div class="lane go">${(ring ? [null] : order(a.link)).map(b => button(i, a, b, s)).join('')}</div></div>`).join('')}
    ${Object.keys(s).length ? '' : `<p class="soft">${ring ? tr('Only traffic on the roundabout moves.') : tr('Everybody with a light waits, as when people cross the street.')}</p>`}${N.steps.length > 2 ? `<button data-do="dropstep" data-v="${i}">${tr('Remove step {0}', i + 1)}</button>` : ''}</div>`).join('');
  if (N.steps.length < 8) h += '<button class="full" data-do="addstep">' + tr('Add a step') + '</button>';
  if (!ring && N.steps.length < 8 && N.steps.every(s => Object.keys(s).length)) h += '<button class="full" style="margin-top:8px" data-do="addfoot">' + tr('Add a step for people on foot') + '</button><p class="soft">' + tr('Every street with a light waits while people cross.') + '</p>';
  for (const [i, a, b] of net.clashes(N)) h += `<p class="worse" style="margin-top:10px">${tr('In step {0}, traffic from {1} and {2} crosses. Here they let each other pass, but real lights never do this.', i + 1, letter(a), letter(b))}</p>`;
  for (const a of L) for (const {b, to, lanes} of sharing(a.link)) h += `<p style="margin-top:10px">${tag(a.i)}${tr('Traffic to {0} has its own light but shares a lane, so one waiting vehicle can hold up the others.', esc(to.map(name).join(', ')))}${lanes ? '' : ' ' + tr('To give it a lane, drag a blue + back along the street.')}</p>${lanes ? `<button class="full" data-do="ownlane" data-r="${a.i}" data-v="${b}">${tr('Keep a lane for it')}</button>` : ''}`;
  return h + '<p class="soft" style="margin-top:10px">' + tr('A green nobody is using ends early, and a step nobody waits for is left out.') + '</p>';
}
// The switch for the lights, right under the types, and what happens without them.
function lightsSwitch(n, kind, A) {
  const soft = text => `<p class="soft">${text}</p>`;
  return `<label class="check" style="margin-top:12px"><input type="checkbox" id="lights" ${hasLights(n) ? 'checked' : ''}><b>${tr('Traffic lights')}</b></label>` + (kind === 'priority' ? A.length > 2 ? soft(`${tr('Without lights or signs, the larger street goes first.')} ${tr(WHOFIRST[net.first])}`) : ''
    : kind === 'lights' ? '' : soft(tr('Small roundabouts have little room for waiting vehicles, so lights often make them worse.')));
}
function nodeHtml(n) {
  lay(); const big = net.nodes[n].onLoop !== undefined && net.nodes[n].in.find(l => l.road.ring === net.nodes[n].onLoop)?.road.id;
  const kind = kindOf(n), e = plan.nodes[n] || {}, A = approaches(n), N = net.nodes[n], P = (draft || {plan}).plan;
  const tag = i => `<span class="tag">${A.find(a => a.i === i)?.tag || '?'}</span>`;
  let h = `<button class="back" data-do="back">${tr('Back')}</button><h2>${esc(nodeName(n))}</h2><p class="soft" id="nodeNow"></p>
  ${seg('kind', [['priority', tr('Crossroads')], ['mini', tr('Mini round­about'), A.length < 3], ['ring', tr('Round­about'), A.length < 3], ['free', tr('No junction')]], shapeOf(n), 'four')}${kind === 'free' ? `<p class="soft" style="margin-top:12px">${tr('Every lane leads straight on, and nobody gives way or waits for space behind here. This works only where no way through crosses another. Turns that would cross are closed.')}</p>` : lightsSwitch(n, kind, A)}${big !== false && big !== undefined ? `<p class="soft" style="margin-top:12px">${tr('This junction is a part of a large roundabout.')}</p><button class="full" data-do="openround" data-v="${big}">${tr('Open the roundabout')}</button>` : ''}`;
  const wider = '<p>' + tr('To add a lane just before or just after the junction, drag a blue <b>+</b> away from it along the street. Every street has one + for traffic coming in and one for traffic going out. How far you drag sets the length. Hold <b>Ctrl</b> while you drag to take a lane away instead. Drag the handle into the junction to undo it.') + '</p>';
  if (kind === 'ring') h += `${ringOf(plan, n).lanes > 1 ? `<h3>${tr('Where each lane goes')}</h3><p>${tr('On the map, drag from a coloured dot to a white ring. Dots on the streets are for <b>entering</b>: choose the lane they lead into. Dots on the roundabout are for <b>leaving</b>: send that lane out, on round, or both. Drag the same line again to remove it.')}</p>
    ${draft ? `<p class="worse"><b>${tr('Not in use yet.')}</b> ${esc(draft.why)} ${tr('Draw another line to fix that.')}</p><p><button data-do="undraft">${tr('Drop these lines')}</button></p>` : ''}
    <p class="soft">${tr('Solid arrows are yours. Dashed arrows are lanes that still choose for themselves.')}</p>${P.nodes[n]?.joins || A.some(a => P.roads[a.i]?.joins?.[a.dir]) ? '<button class="full" data-do="autolanes">' + tr('Let all lanes choose again') + '</button>' : ''}` : '<p class="soft" style="margin-top:12px">' + tr('With two lanes inside, you can choose the lanes for entering and leaving.') + '</p>'}<h3>${tr('Lanes beside the junction')}</h3>${wider}`;
  else if (kind === 'free') h += `<h3>${tr('Lanes beside the junction')}</h3>${wider}`;
  else h += `<h3>${tr('Where each lane goes')}</h3><p>${tr('On the map, drag from a coloured dot to a white ring to send that lane there. Drag the same line again to remove it.')}</p>${wider}
    ${draft ? `<p class="worse"><b>${tr('Not in use yet.')}</b> ${esc(draft.why)} ${tr('Draw another line to fix that.')}</p><p><button data-do="undraft">${tr('Drop these lines')}</button></p>` : ''}
    <p class="soft">${tr('Solid arrows are yours. Dashed arrows are lanes that still choose for themselves.')}</p>${A.some(a => P.roads[a.i]?.joins?.[a.dir]) ? '<button class="full" data-do="autolanes">' + tr('Let all lanes choose again') + '</button>' : ''}`;
  if (kind === 'ring') {
    const ring = ringOf(plan, n), cut = hits(n, ring.r + ring.lanes * 1.6 + 2), over = across(n, ring.r), sizes = [...SIZES.some(x => x[0] === ring.r) ? [] : [[ring.r, tr('Today, {0} m', ring.r * 2)]], ...choices(SIZES)];
    h += `<h3>${tr('Roundabout')}</h3><div class="row"><label for="size">${tr('Size across')}</label>${pickOne('size', sizes, ring.r)}</div><div class="row"><span>${tr('Lanes inside')}</span>${seg('ringlanes', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], ring.lanes, 'four')}</div>${ring.lanes > 2 ? `<p class="soft">${tr('An exit with two lanes takes two lanes of the roundabout. More lanes help only where the streets have enough lanes too.')}</p>` : ''}
    <p class="${cut ? 'worse' : 'soft'}">${cut ? `${tr('This would cut into {0} {0|building|buildings}.', cut)} ${tr('The simulator allows it, a real city might not.')}` : tr('It fits without touching a building.')}</p>${over >= 0 ? `<p class="worse">${tr('{0} runs across this circle without joining it. Choose a smaller size, or close that street.', esc(roadName(over)))}</p>` : ''}<p class="soft">${tr('Traffic already going round has priority.')}</p>`;
  }
  if (kind === 'mini') {
    const big = A.filter(a => net.roads.some(r => r.id === a.i && Math.max(...r.lanes) > 1)).length, fast = A.some(a => (plan.roads[a.i]?.kmh || level.roads[a.i].kmh) > 50), cut = hits(n, N.room);
    h += `<h3>${tr('Mini roundabout')}</h3><p>${tr(net.side < 0 ? later('A painted circle, {0} m wide. Everybody drives round it and gives way to traffic coming round from the right. Long vehicles roll over its edge.') : later('A painted circle, {0} m wide. Everybody drives round it and gives way to traffic coming round from the left. Long vehicles roll over its edge.'), dec(N.dome * 2))}</p>
    <p class="${cut || big || fast ? 'worse' : 'soft'}">${[cut && tr('This would cut into {0} {0|building|buildings}.', cut), big && tr('Real ones suit streets with one lane each way. Here some have more.'), fast && tr('Real ones suit streets up to {0}. Here some are faster.', miles() ? '30 mph' : '50 km/h')].filter(Boolean).join(' ') || tr('It fits here without touching a building.')}</p>`;
  }
  h += lightsHtml(n, A, tag);
  h += `<p style="margin-top:14px"><button class="main" data-do="try" ${A.length < 3 ? 'disabled' : ''}>${tr('Try every type here')}</button></p>`;
  if (tried && tried.node === n) h += `<h3>${tr('What works best here')}</h3><p class="soft">${tr('{0}, with the rest of your plan unchanged.', level.big ? tr('Time lost per {0} driven within 700 m of here', perWhat()) : tr('Time lost per trip in the whole area'))}</p><ul class="list">${tried.rows.map((r, i) => `<li class="row" style="margin:0"><span><b>${r.label}</b><br><span class="${r.sure ? r.d < 0 ? 'better' : 'worse' : 'soft'}">${tr(r.now ? later('{0} s, as it is now') : r.sure ? r.d < 0 ? later('{0} s, {1}% better') : later('{0} s, {1}% worse') : Math.abs(r.d) > .15 ? later('{0} s, but it varies a lot from day to day') : later('{0} s, no clear difference'), Math.round(r.lost), Math.abs(Math.round(r.d * 100)))}</span></span>${r.now ? '' : `<button data-do="usetry" data-v="${i}">${tr('Use')}</button>`}</li>`).join('')}</ul>`;
  h += `<h3>${tr('Approaches')}</h3>${kind === 'ring' ? `<p>${tr('Each grey box is one lane going in, as the driver sees them. Press the letters of the exits that this lane may use, or the circle for every exit. You can also tap the dot of a lane on the map and then the exits.')}</p>
    ${A.some(a => a.link?.n > 1) ? `<button class="full" data-do="shareexits">${tr('Share the exits like a turbo roundabout')}</button><p class="soft" style="margin-top:6px">${tr('The lane at the kerb gets the first exits, the lane at the middle the later ones. Everybody stays in their lane until just before their exit.')}</p>` : ''}${A.some(a => a.link?.goes) ? `<button class="full" data-do="allexits">${tr('Every exit for every lane')}</button>` : ''}` : ''}`;
  for (const a of A) {
    h += `<div class="way"><div class="row"><span><span class="tag">${a.tag}</span><b>${esc(roadName(a.i))}</b></span><button data-do="go" data-k="road" data-v="${a.i}">${tr('Street')}</button></div>`;
    if (kind === 'priority' && a.link) h += `<div class="row"><label for="sign${a.i}">${tr('Sign')}</label>${pickOne('sign' + a.i, [['auto', tr('By size of street')], ['main', tr('Main road')], ['yield', tr('Give way')], ['stop', tr('Stop')]], e.signs?.[a.i] || 'auto', `data-sign="${a.i}"`)}</div>`;
    if (a.link) h += extraHtml(a.i, a.dir);
    if (net.along(a.i, 1 - a.dir).length) h += extraHtml(a.i, 1 - a.dir, true);
    h += kind === 'ring' ? exitsHtml(a, A) : kind === 'free' ? '' : laneHtml(a);
    if (kind === 'ring') h += `<label class="check"><input type="checkbox" data-more="${a.i}" ${ringOf(plan, n).more?.[a.i] ? 'checked' : ''}>${tr('One more lane on the roundabout from here to the next street')}</label>${bypassHtml(a)}`;
    h += '</div>';
  }
  if (kind !== 'ring' && kind !== 'free') h += '<p class="soft">' + tr('These buttons do the same for whole turns, as the driver sees them. Switch a turn off in every lane to ban it. They replace lines you drew on that street.') + '</p>';
  if (plan.nodes[n] || A.some(a => plan.roads[a.i]?.arrows?.[a.dir] || plan.roads[a.i]?.joins?.[a.dir] || plan.roads[a.i]?.extra?.[a.dir] || plan.roads[a.i]?.leave?.[1 - a.dir] || plan.roads[a.i]?.first?.[a.dir] || plan.roads[a.i]?.exits?.[a.dir])) h += `<button class="full" data-do="reset">${n < map.nodes.length ? tr('Back to today’s junction') : tr('Undo my changes to this junction')}</button>`;
  return h;
}
// Which directions of street i are for buses only, with the plan.
const noLorry = i => plan.roads[i]?.noLorry ?? !!level.roads[i].noLorry;
const onlyOf = i => plan.roads[i]?.only || level.roads[i].only || [false, false];
function roadHtml(i) {
  if (sub === 'post' && mark?.kind === 'walk' && postOf(mark)) return walkHtml(i);
  if (inLoop()) return loopHtml(inLoop());
  const r = level.roads[i], e = plan.roads[i] || {}, L = e.lanes || r.lanes, edge = level.nodes[r.a].gate || level.nodes[r.b].gate, now = !L[0] && !L[1] ? 'closed' : !L[1] ? 0 : !L[0] ? 1 : 'both', kmh = e.kmh || r.kmh, bus = e.bus || [false, false], only = onlyOf(i);
  const extra = L[0] + L[1] - r.lanes[0] - r.lanes[1];
  let h = `<button class="back" data-do="back">${tr('Back')}</button><h2>${esc(roadName(i))}</h2><p class="soft" id="roadNow"></p>${r.built ? `<p>${tr('You drew this road.')}</p><div class="pair"><button data-do="bends">${tr('Move its bends')}</button><button data-do="noroad">${tr('Remove this road')}</button></div><label for="roadName" class="soft" style="display:block;margin-top:10px">${tr('Name')}</label><input class="text" id="roadName" maxlength="40" value="${esc(named(r.name))}">` : ''}${loopOf(i) ? `<p class="soft">${tr('This street is a part of a large roundabout.')}</p><button class="full" data-do="openround" data-v="${i}">${tr('Open the roundabout')}</button>` : net.circleOf(i) ? `<p class="soft">${tr('This street and others make a circle of one-way streets.')}</p><button class="full" data-do="mkround">${tr('Make this circle a roundabout')}</button>` : ''}${edgeHtml(i)}<h3>${tr('Direction')}</h3>`;
  h += edge ? '<p class="soft">' + tr('This street leaves the map, so its direction stays as it is.') + '</p>' : `<div class="row"><label for="dirs">${tr('Traffic runs')}</label>${pickOne('dirs', [['both', tr('Both ways')], [0, tr('{0} only', bound(i, 0))], [1, tr('{0} only', bound(i, 1))], ['closed', tr('Closed to traffic')]], now)}</div>`;
  h += '<h3>' + tr('Lanes') + '</h3>';
  for (const d of [0, 1]) if (L[d]) h += `<div class="row"><span>${bound(i, d)}</span>${step('lanes', L[d], '', `data-d="${d}"`, tr('lanes {0}', boundLow(i, d)))}</div>${edge ? only[d] ? `<p class="soft">${tr('Only buses may go this way')}</p>` : '' : `<label class="check"><input type="checkbox" data-only="${d}" id="only${d}" ${only[d] ? 'checked' : ''}>${tr('Only buses may go this way')}</label>`}${only[d] ? '' : `<label class="check"><input type="checkbox" data-bus="${d}" id="bus${d}" ${bus[d] && L[d] > 1 ? 'checked' : ''} ${L[d] < 2 ? 'disabled' : ''}>${L[d] < 2 ? tr('Kerb lane for buses only (needs two lanes)') : tr('Kerb lane for buses only')}</label>`}`;
  h += `<h3>${tr('Bridge or tunnel')}</h3><div class="row"><label for="roadLevel">${tr('Level')}</label>${pickOne('roadLevel', allLevels().map(v => [v, levelText(v)]), r.level || 0)}</div>${r.built !== undefined || r.lifted ? slopeHtml(level, [i]) : ''}<p class="soft">${tr('Streets on different levels pass over or under each other without a junction. This street comes up or down to the junctions at its two ends. Split it first to change only a part.')}</p>`;
  h += groundHtml(i);
  h += `<div class="pair"><button data-do="split">${tr('Split this street')}</button><button data-do="link">${tr('Link to a car park or area')}</button>${splitsOf(i).map(([id, way]) => `<button data-do="unsplit" data-v="${id}">${tr(WAYS[way].join)}</button>`).join('')}</div>`;
  if (r.built === undefined) h += `<h3>${tr('Line of the street')}</h3><p><button class="full" data-do="bends" ${loopOf(i) ? 'disabled' : ''}>${tr('Bend or move this street')}</button></p>${r.moved ? `<p><button class="full" data-do="unmove">${tr('Back to its old line')}</button></p>` : ''}<p class="soft">${tr('Drag its dots to bend it, or drag an end to join another street or junction. It keeps its lanes, name and signs.')}</p>`;
  if (!r.built || partOf(i)) h += `<p><button class="full" data-do="wipe">${partOf(i) ? tr('Delete this part of the street') : tr('Delete this street')}</button></p>`;
  h += '<p class="soft">' + tr('To draw a part of a street again, split it, delete that part, and draw a new road from one end to the other.') + '</p>';
  h += '<p class="soft">' + tr('These lanes run the whole street. Split it to change only a part of it. To add or remove a lane only before or after a junction, open the junction below and drag a blue + along the street.') + '</p>';
  if (extra > 0) h += `<p class="worse">${tr('Needs about {0} m more width than today.', dec(extra * T.LANE, 1))}</p>`;
  h += `<h3>${tr('Rules')}</h3><div class="row"><label for="kmh">${tr('Speed limit')}</label>${pickOne('kmh', limits(kmh), kmh)}</div><label class="check"><input type="checkbox" id="lorry" ${noLorry(i) ? 'checked' : ''}>${tr('No lorries, unless there is no other way')}</label>${postsHtml(i)}
  <h3>${tr('Junctions at each end')}</h3><ul class="list">${[r.a, r.b].filter(n => !level.nodes[n].gate && roadsAt(n).length > 2).map(n => `<li><button class="full" style="text-align:left" data-do="go" data-k="node" data-v="${n}">${esc(nodeName(n))}</button></li>`).join('')}</ul>`;
  if (plan.roads[i]) h += `<p style="margin-top:14px"><button class="full" data-do="reset">${r.built ? tr('Undo my changes to this street') : tr('Back to today’s street')}</button></p>`;
  return h;
}
function resultHtml() {
  const R = result, p = Math.abs(Math.round(R.d * 100));
  const bar = (name, k, unit, up) => { const a = R.a[k], b = R.b[k], m = Math.max(a, b, .001); return `<div class="cmp"><b style="text-align:left">${name}</b>${[[tr('Today'), a], [tr('Plan'), b]].map(([l, v]) => `<div><span>${l}</span><i style="width:${v / m * 100}%"></i><b>${v < 20 ? dec(v, 1) : Math.round(v)}${unit}</b></div>`).join('')}</div>`; };
  const list = (rows, cls) => rows.length ? `<ul class="list">${rows.map(x => `<li><button class="jam" data-do="go" data-k="road" data-v="${x.id}"><b>${esc(x.name)}</b><br><span class="${cls}">${tr(x.v < 0 ? later('{0} fewer vehicles held up on average') : later('{0} more vehicles held up on average'), dec(Math.abs(x.v), 1))}</span></button></li>`).join('')}</ul>` : '<p class="soft">' + tr('None worth mentioning.') + '</p>';
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${!R.sure ? tr('No clear difference') : R.d < 0 ? tr('Your plan cuts lost time by {0}%', p) : tr('Your plan adds {0}% to lost time', p)}</h2>
  <p class="soft">${!R.sure ? tr('The gap is smaller than the normal ups and downs from one day to the next.') + ' ' : ''}${tr('Average of {0} simulated days, {1}, with the same trips on both layouts.', R.days, R.hours ? tr('all 24 hours with {0} minutes of traffic for each', TESTED()) : tr('{0} minutes each', R.big ? 10 : 20))} ${tr('{0}, {1}% traffic.', R.hours ? esc(named(dayNow().name)) : tr(T.TIMES[opt.time].label), Math.round(opt.volume * 100))}</p>
  ${R.hours ? `<h3>${tr('Vehicles held up, by hour')}</h3><div class="still">${hourChart(R.hours, {height: 110, label: tr('Vehicles held up by hour, today and with your plan'), unit: v => String(Math.round(v))})}</div><p class="key"><span><i style="background:var(--soft)"></i>${tr('Today')}</span><span><i style="background:var(--pick)"></i>${tr('Plan')}</span><span>${tr('Tallest bar: {0} {0|vehicle|vehicles}', Math.round(Math.max(...R.hours.flat())))}</span></p>` : ''}
  ${R.big ? bar(tr('Time lost per {0} driven, within 700 m of your changes', perWhat()), 'lost', ' s') + bar(tr('Time lost per trip, whole map'), 'whole', ' s') : bar(tr('Time lost per trip'), 'lost', ' s')}${bar(tr('Average speed'), 'kmh', ' ' + unit())}${bar(tr('Trips finished'), 'done', '')}${bar(R.hours ? tr('Most stuck for over a minute at once') : tr('Stuck for over a minute at the end'), 'stuck', '')}
  <h3>${tr('Streets that got better')}</h3>${list(R.good, 'better')}<h3>${tr('Streets that got worse')}</h3>${list(R.poor, 'worse')}<p class="soft" style="margin-top:12px">${tr('On the map, blue streets improved and red ones got worse.')}${R.big ? ' ' + tr('Only streets within 700 m of your changes are compared.') : ''}</p>`;
}

// ---- running whole days in the background ----
let runner;
// Tests run in workers, so that the page stays usable. A worker gets sim.js as text, so nothing else has to be hosted.
async function startWorkers(n) {
  if (!runner) {
    const code = await own('sim.js');
    runner = URL.createObjectURL(new Blob([code + `;onmessage=e=>{const m=e.data;if(m.level){self.level=m.level;return}postMessage({job:m.job,out:Traffic.measure(self.level,m.plan,m.seed,m.settings,m.minutes,p=>postMessage({job:m.job,p}))})}`], {type: 'text/javascript'}));
  }
  return Array.from({length: n}, () => { const w = new Worker(runner); w.postMessage({level: map}); return w; });
}
// Runs every plan for a number of days and returns the measurements as [plan][day]. The same day has the same trips for every plan.
// null: it was cancelled or went wrong.
// whole: run the whole of the chosen day, if one is chosen.
async function simulate(plans, days, title, note, whole) {
  const how = testSettings(whole);
  const jobs = []; plans.forEach((p, k) => { for (let s = 1; s <= days; s++) jobs.push({k, plan: p, seed: s * 7}); });
  const out = plans.map(() => []), part = jobs.map(() => 0);
  let stop, ws = []; const cancelled = new Promise(r => { stop = () => r(null); });
  busy = {title, note, stop}; render();
  try {
    ws = await startWorkers(Math.min(jobs.length, Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))));
    const work = new Promise((done, fail) => {
      let next = 0, left = jobs.length;
      const give = w => { if (next < jobs.length) { const j = jobs[next]; w.postMessage({job: next++, plan: j.plan, seed: j.seed, ...how}); } };
      for (const w of ws) {
        w.onerror = e => fail(new Error(e.message || tr('the test could not start')));
        w.onmessage = e => {
          const {job, p, out: o} = e.data; part[job] = o ? 1 : p;
          const bar = $('bar'); if (bar) bar.value = part.reduce((a, b) => a + b, 0) / jobs.length;
          if (o) { out[jobs[job].k][(jobs[job].seed / 7) - 1] = o; if (--left) give(w); else done(out); }
        };
        give(w);
      }
    });
    return await Promise.race([work, cancelled]);
  } catch (e) { toast(tr('The test stopped: {0}', e.message)); return null; } finally { ws.forEach(w => w.terminate()); busy = null; }
}
// On a big map one junction is lost in the total, so the comparison looks at the streets within 700 m of the changes.
function focus(runs, places) {
  if (!level.big) return runs;
  const near = p => places.some(q => T.dist(p, q) < 700), R = new Set(level.roads.map((r, i) => near(r.pts[r.pts.length >> 1]) ? r.root ?? i : -1)), N = new Set(level.nodes.map((n, i) => near([n.x, n.y]) ? i : -1));
  return runs.map(x => { let lost = 0, m = 0; for (const i of R) { lost += x.roads[i] || 0; m += x.run[i] || 0; } for (const i of N) { lost += x.nodes[i] || 0; m += x.run['o' + i] || 0; } return {...x, whole: x.lost, lost: lost / Math.max(m / (miles() ? 1000 * MILE : 1000), .1), near: m ? 1 : 0}; });
}
const spots = p => [...Object.keys(p.nodes).map(n => [level.nodes[n].x, level.nodes[n].y]), ...Object.keys(p.roads).map(i => { const q = level.roads[i].pts; return q[q.length >> 1]; }), ...(p.built || []).flatMap(b => [...b.pts, ...(b.to || [])].map(q => q.slice(0, 2)))];
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
function compare(A, B) {                      // the same days side by side: is the gap bigger than chance?
  const d = A.map((a, i) => B[i].lost / a.lost - 1), m = mean(d), se = Math.sqrt(d.reduce((s, x) => s + (x - m) * (x - m), 0) / (d.length - 1) / d.length);
  // 95% values of Student's t distribution, by number of days.
  const t = {2: 12.7, 3: 4.3, 4: 3.18, 5: 2.78, 6: 2.57, 8: 2.36}[d.length] || 2.3, change = mean(B.map(b => b.lost)) / mean(A.map(a => a.lost)) - 1;
  return {d: change, sure: Math.abs(m) > t * se && Math.abs(change) > .02 && m * change > 0};
}
const untested = () => tr('A test needs a way for everybody.') + ' ' + broken + ' ' + tr('Draw a new road to close the gap first.');
// Compares the plan with today and shows the result.
async function test() {
  if (broken) return toast(untested());
  const days = level.big ? 4 : 6, whole = !!dayNow(), secs = whole ? 1440 * TESTED() : level.big ? 600 : 1200, at = spots(plan), R = await simulate([null, plan], days, tr('Testing your plan'), tr('for {0} simulated days', days), true);
  if (R) {
    const hours = whole && R.map(X => X[0].hours.map((_, h) => mean(X.map(x => x.hours[h].held))));
    if (whole) for (const X of R) for (const x of X) x.stuck = Math.max(...x.hours.map(o => o.stuck));
    R.forEach((x, k) => { R[k] = focus(x, at); });
    const avg = k => X => mean(X.map(x => x[k])) / (k === 'kmh' && miles() ? MILE : 1), pack = X => Object.fromEntries(['lost', 'kmh', 'done', 'stuck', 'whole'].map(k => [k, avg(k)(X)]));
    const delta = {}, by = new Map();
    level.roads.forEach((r, i) => {
      const k = r.root ?? i; if (k in delta) return;             // one number for all pieces of a street
      if (level.big && !at.some(q => T.dist(q, r.pts[r.pts.length >> 1]) < 700)) return;   // far away it is only chance
      const v = mean(R[1].map(x => x.roads[k] || 0)) / secs - mean(R[0].map(x => x.roads[k] || 0)) / secs; delta[k] = v;
      const key = named(r.name) || tr('Unnamed street'), o = by.get(key) || {name: key, v: 0, id: i, top: 0}; o.v += v; if (Math.abs(v) > o.top) { o.top = Math.abs(v); o.id = i; } by.set(key, o);
    });
    const all = [...by.values()].filter(x => Math.abs(x.v) > (whole ? .2 : .5) && x.name !== tr('Unnamed street')).sort((a, b) => a.v - b.v);
    result = {hours, big: !!level.big, ...compare(R[0], R[1]), a: pack(R[0]), b: pack(R[1]), days, delta, good: all.filter(x => x.v < 0).slice(0, 3), poor: all.filter(x => x.v > 0).reverse().slice(0, 3)};
    screen = 'result'; sel = null; panel.scrollTop = 0; view.cam.z = 0; if (level.big) { const X = at.map(p => p[0]), Y = at.map(p => p[1]); view.cam = {x: (Math.min(...X) + Math.max(...X)) / 2, y: (Math.min(...Y) + Math.max(...Y)) / 2, z: Math.min(view.w / (Math.max(...X) - Math.min(...X) + 1400), view.h / (Math.max(...Y) - Math.min(...Y) + 1400))}; } view.clampCam();
  }
  render();
}
// Tests every type of junction at n, with the rest of the plan as it is.
async function tryAll(n) {
  if (broken) return toast(untested());
  const kind = kindOf(n), e = plan.nodes[n] || {}, rows = [{label: tr('As it is now'), now: true, plan}];
  // lights with a step for turns, where that makes a difference
  const q = clone(plan); delete q.nodes[n]; control(q, n, 'lights', {}); node(q, n).control = 'lights'; const Q = new T.Network(level, q), at = Q.nodes[n], own = Q.stepsFor(Q.usuallyLit(at), 'turns'), turnsToo = JSON.stringify(own) === JSON.stringify(at.steps) ? [] : [[tr('Lights, turns across traffic on their own'), 'lights', {stages: own}]];
  const want = [[tr('Crossroads without lights'), 'priority', {}], [tr('No junction'), 'free', {}], [tr('Traffic lights'), 'lights', {}], [tr('Lights, one approach at a time'), 'lights', {split: true}], ...turnsToo, [tr('Mini roundabout'), 'mini', {}], [tr('Mini roundabout with lights'), 'mini', {}, true], ...SIZES.slice(0, 3).map(([r, l]) => [tr('Roundabout, {0} m', r * 2), 'ring', {ring: {r, lanes: 1}}]), [tr('Roundabout, 44 m, two lanes'), 'ring', {ring: {r: 22, lanes: 2}}], [tr('Roundabout, 44 m, two lanes, with lights'), 'ring', {ring: {r: 22, lanes: 2}}, true]];
  for (const [label, k, extra, lit] of want) {
    if (k === kind && (k === 'priority' || k === 'lights' || hasLights(n) === !!lit) && (k === 'mini' || k === 'free' || k === 'priority' && !e.signs || k === 'lights' && !e.greens && (e.stages ? JSON.stringify(e.stages) === JSON.stringify(extra.stages) : !extra.stages && !!e.split === !!extra.split) || k === 'ring' && ringOf(plan, n).r === extra.ring.r && ringOf(plan, n).lanes === extra.ring.lanes)) continue;
    const p = clone(plan); delete p.nodes[n]; if (lit) retype(p, n, k, extra, {how: 'pairs'}); else control(p, n, k, extra); tidy(p);
    if (!check(level, p, base)) rows.push({label, plan: p});
  }
  const R = await simulate(rows.map(r => r.plan), level.big ? 4 : 6, tr('Trying every type'), tr('{0} {0|layout|layouts} for {1} simulated days each', rows.length, level.big ? 4 : 6));
  if (R) {
    R.forEach((x, k) => { R[k] = focus(x, spots({nodes: {[n]: 1}, roads: {}})); });
    rows.forEach((r, i) => { r.lost = mean(R[i].map(x => x.lost)); if (i) Object.assign(r, compare(R[0], R[i])); });
    tried = {node: n, rows: rows.sort((a, b) => a.lost - b.lost)};
  }
  render(); if (R) [...panel.querySelectorAll('h3')].find(h => h.textContent.startsWith(tr('What works best here')))?.scrollIntoView({block: 'start'});
}

// ---- what the panel's controls do ----
// One listener serves all buttons: data-do is the action, data-v its value.
const press = ev => {                             // also used by the menu on the map
  const b = ev.target.closest('[data-do]'); if (!b) return;
  const v = b.dataset.v, n = sel?.node, i = sel?.road;
  const act = {
    go: () => { if (b.dataset.k !== 'built') return choose({[b.dataset.k]: +v}, true); const k = splitSides(+v)[0] ?? pieceOf(+v); if (k >= 0) choose({road: k}, true); },
    back: () => { want.join = null; joins = null; armed = null; draft = null; sub = null; screen = 'home'; result = null; sel = null; panel.scrollTop = 0; render(); },
    draw: () => { if ((plan.areas || []).length >= MOST_AREAS) return toast(tr('A map can have {0} areas. Delete one first.', MOST_AREAS)); pave = null; brush = null; pen = {pts: [], at: null, kind: ''}; sel = null; joins = null; hover = null; panel.scrollTop = 0; stage.style.cursor = 'crosshair'; render(); },
    shut: shutPen, unpen: () => { pen.pts.pop(); render(); }, nopen: () => { pen = null; render(); },
    lotuse: () => sel.lot !== undefined ? setLot(sel.lot, {use: v}) : edit(p => { p.areas[sel.area].use = v; }), lotback: () => setLot(sel.lot, null),
    areakind: () => { if (pen) { pen.kind = v; render(); } else markArea(sel.area, v); },
    noarea: () => edit(p => { p.areas.splice(sel.area, 1); }),
    edge: () => goEdge(edges[v]), edgestep: () => { const E = edges[b.dataset.edge], way = b.dataset.way; setEdge(E, way, STEPS[T.clamp(nearStep(edgeSet(E)[way]) + +v, 0, STEPS.length - 1)]); },
    fold: () => { if (!folded.delete(v)) folded.add(v); render(); },
    tab: () => { tab = v; panel.scrollTop = 0; render(); },
    drop: () => { const x = places.find(x => x.key === v); if (x) dropItems(b.dataset.i ? [x.items[b.dataset.i]] : x.items); },
    clear: () => edit(p => { p.nodes = {}; p.roads = {}; delete p.built; }),
    import: showImport, fetchmap: getMap, openmap: () => open(v), dropmap: () => dropMap(v, b), again: () => again(v), freshen: () => freshen(v), dropzone: () => dropZone(), getzones: () => getZones(), savemaps: () => saveMaps(), savemap: () => saveMaps(opt.city), pickcity: () => $('cityFile').click(),
    test, stop: () => busy.stop(), try: () => tryAll(n),
    usetry: () => { const keep = tried, r = tried.rows[v]; undo.push(plan); redo = []; use(r.plan); keep.rows.forEach(x => { x.now = x === r; }); const at = r.lost; keep.rows.forEach(x => { x.d = x.lost / at - 1; x.sure = Math.abs(x.d) > .05; }); tried = null; render(); toast(tr('{0} is now in your plan.', r.label)); },
    kind: () => {
      if (v === shapeOf(n)) return; const lit = v === 'free' ? null : lightsNow(n);      // the lights stay when the type changes
      if (v !== 'ring' || level.nodes[n].ring) return edit(p => retype(p, n, v, {}, lit));
      for (const r of [16, 12, 22, 30]) { const go = p => retype(p, n, 'ring', {ring: {r, lanes: 1}}, lit), p = clone(plan); go(p); if (!check(level, p, base) || r === 30) return edit(go); }
    },
    ringlanes: () => edit(p => control(p, n, 'ring', {ring: {...ringOf(p, n), lanes: +v}})),
    green: () => edit(p => { const e = node(p, n), g = net.nodes[n].greens.slice(); g[b.dataset.i] = T.clamp(g[b.dataset.i] + 3 * v, 6, 90); if (!e.control && shapeOf(n) === 'priority') e.control = 'lights'; e.greens = g; }),
    aspect: () => {
      const {S, G} = stepsOf(n), {i: k, r} = b.dataset, l = litAt(n).find(l => l.road.id === +r), s = S[k];
      if (kindOf(n) === 'ring') { if (s[r]) delete s[r]; else s[r] = 7; }
      else {
        const on = b => greenIn(s, l, b) !== (b.road.id === +v), m = l.out.every(on) ? 7 : net.greens(l, on);      // 7 also covers ways that may come later
        if (m === 7 || l.out.some(b => m.includes(b.road.id))) s[r] = m; else delete s[r];
      }
      const why = forgotten(n, S); if (why) return toast(why); putSteps(n, S, G);
    },
    addfoot: () => { const {S, G} = stepsOf(n); S.push({}); G.push(12); putSteps(n, S, G); },
    addstep: () => { const {S, G} = stepsOf(n); S.push({}); G.push(10); putSteps(n, S, G); },
    dropstep: () => { const {S, G} = stepsOf(n); S.splice(v, 1); G.splice(v, 1); const why = forgotten(n, S); if (why) return toast(why); putSteps(n, S, G); },
    lights: () => setLights(n, !hasLights(n)),
    ownlane: () => { const a = approaches(n).find(a => a.i === +b.dataset.r), m = sharing(a.link).find(x => x.b === +v)?.lanes; if (m) edit(p => { const e = road(p, a.i); e.arrows = {...e.arrows, [a.dir]: m}; if (e.joins) delete e.joins[a.dir]; }); },
    arrow: () => {
      const l = net.along(b.dataset.r, +b.dataset.d).at(-1), m = l.shown.slice(); m[b.dataset.l] ^= v;
      if (!m[b.dataset.l]) return toast(tr('A lane has to lead somewhere. Switch another arrow on first.'));
      edit(p => { const e = road(p, b.dataset.r); e.arrows = {...e.arrows, [b.dataset.d]: m}; if (e.joins) delete e.joins[b.dataset.d]; });
    },
    exit: () => { const a = entriesNow().find(a => a.i === +b.dataset.r); if (a?.link) flipExit(a.link, +b.dataset.l, +v); },
    shareexits: () => edit(p => { for (const {link: l} of entriesNow()) if (l?.n > 1) { const S = net.shareExits(l); putExits(p, l, i => S[i]); } }),
    allexits: () => edit(p => { for (const {link: l} of entriesNow()) if (l) putExits(p, l, () => null); }),
    openround: () => choose({road: +v, sub: 'round'}), bypass: () => { const l = entriesNow().find(a => a.i === +b.dataset.r)?.link; if (l) bypass(l); },
    mkround: () => { const L = net.circleOf(i); if (L && edit(p => { for (const j of L) road(p, j).round = true; })) loopOf(i) ? choose({road: i, sub: 'round'}) : toast(tr('This circle can’t be a roundabout as it is. A mini roundabout on it may be the reason.')); },
    noround: () => { const L = inLoop().roads.map(r => r.id); sub = null; joins = null; edit(p => { for (const j of L) road(p, j).round = false; for (const a of loopArms(loopOf(i))) if (a.link && p.roads[a.i]) for (const k of ['exits', 'first']) if (p.roads[a.i][k]) delete p.roads[a.i][k][a.link.dir]; }); },
    looplanes: () => edit(p => { const r = +b.dataset.r, e = road(p, r), L = (e.lanes || level.roads[r].lanes).slice(), d = L[0] ? 0 : 1; L[d] = T.clamp(L[d] + +v, 1, 5); e.lanes = L; for (const k of ['arrows', 'joins']) if (e[k]) delete e[k][d]; }),
    extra: () => {
      const r = +b.dataset.r, d = +b.dataset.d, side = b.dataset.side, out = !!b.dataset.out, [lo, hi] = roomFor(r, d, out), had = extraOf(r, d, side, out), m = mouthOf(r, d, out), size = had ? Math.round((Math.abs(had) - m) / 10) * 10 : 0, next = size * Math.sign(had) + (size ? 10 : 40) * v;
      setExtra(+r, +d, side, had && Math.abs(next) + m < lo ? 0 : Math.sign(next) * T.clamp(Math.abs(next) + m, lo, hi), out);
    },
    lanes: () => edit(p => { const e = road(p, i), d = b.dataset.d, L = (e.lanes || level.roads[i].lanes).slice(); L[d] = T.clamp(L[d] + +v, 1, 5); e.lanes = L; for (const k of ['arrows', 'joins', 'first', 'exits']) if (e[k]) delete e[k][d]; if (e.bus && L[d] < 2) e.bus[d] = false; }),
    reset: () => edit(p => { if (n !== undefined) { delete p.nodes[n]; for (const a of approaches(n)) for (const side of ['kerb', 'mid']) if (extraOf(a.i, 1 - a.dir, side, true)) putLeave(p, a.i, 1 - a.dir, side, 0); for (const a of approaches(n)) for (const k of ['arrows', 'joins', 'extra', 'first', 'exits']) if (p.roads[a.i]?.[k]) delete p.roads[a.i][k][a.dir]; } else delete p.roads[i]; }),
    undraft: () => { draft = null; armed = null; render(); },
    autolanes: () => { draft = null; edit(p => { if (p.nodes[n]) delete p.nodes[n].joins; for (const a of approaches(n)) if (p.roads[a.i]?.joins) delete p.roads[a.i].joins[a.dir]; }); },
    copy: () => navigator.clipboard.writeText($('code').value).then(() => toast(tr('Plan copied.')), () => { $('code').select(); toast(tr('Press Ctrl+C to copy the selected text.')); }),
    copylink: () => copyLink(), sendlink: () => navigator.share({title: tr('{0} in City traffic lab', named(shared.name)), url: shared.url}).catch(() => {}), gift: () => openShared(gift), nogift: () => { gift = null; shutGift(); screen = 'home'; render(); },
    paste: () => loadPlan($('code').value), ...paving(b, v, i)};
  (act[b.dataset.do] || dayActs[b.dataset.do])(v);
};
panel.addEventListener('click', press); $('menu').addEventListener('click', press);
// The way traffic runs in street i: 'both', 0, 1 or 'closed'.
const setDirs = (i, way) => edit(p => {
  const e = road(p, i), r = level.roads[i], L = e.lanes || r.lanes, all = Math.max(L[0] + L[1] || r.lanes[0] + r.lanes[1], 1);
  e.lanes = {both: all > 1 ? [Math.ceil(all / 2), Math.floor(all / 2)] : [1, 1], 0: [Math.min(all, 5), 0], 1: [0, Math.min(all, 5)], closed: [0, 0]}[way];
  if (way === 'both' && r.lanes[0] && r.lanes[1]) e.lanes = r.lanes.slice();
  delete e.arrows; delete e.joins; delete e.bus; delete e.extra; delete e.leave; delete e.first; delete e.exits; if (way === 'closed') { delete e.bumps; delete e.walks; delete e.off; }
  delete e.only; if (r.only?.[way]) { e.only = r.only.slice(); e.only[way] = false; }      // who makes a bus direction the only one wants cars in it
});
// Keeps one direction of street i for buses, or opens it to everybody.
const setOnly = (i, d, on) => edit(p => { const e = road(p, i); e.only = onlyOf(i).slice(); e.only[d] = on; if (on && e.bus) { e.bus = e.bus.slice(); e.bus[d] = false; } });
panel.addEventListener('change', ev => {
  const t = ev.target, n = sel?.node, i = sel?.road;
  if (t.id === 'areaOut' || t.id === 'areaIn') { const k = sel.area; edit(p => { p.areas[k][t.id === 'areaOut' ? 'out' : 'in'] = STEPS[t.value]; }); }
  if (t.dataset.edge) setEdge(edges[t.dataset.edge], t.dataset.way, STEPS[t.value]);
  if (t.id === 'areaKind') markArea(sel.area, t.value);
  if (t.id === 'lotUse') sel.lot !== undefined ? setLot(sel.lot, {use: t.value}) : edit(p => { p.areas[sel.area].use = t.value; });
  if (t.id === 'lotPlaces') sel.lot !== undefined ? setLot(sel.lot, {places: t.value >= 1 ? Math.round(Math.min(t.value, T.MOST_PLACES)) : lotNow(sel.lot).places}) : edit(p => { const a = p.areas[sel.area], v = Math.round(+t.value); a.places = v >= 1 ? Math.min(v, T.MOST_PLACES) : T.placesOf(a); });
  if (t.id === 'areaName') { const k = sel.area; edit(p => { p.areas[k].name = t.value.trim().slice(0, 40) || 'Area ' + (k + 1); }); }
  if (t.id === 'dye') { opt.dye = t.checked; saveOpt(); }
  if ((t.id === 'file' || t.id === 'cityFile') && t.files[0]) { const F = [...t.files]; t.value = ''; takeFiles(F); }      // emptied, so that the same file can be chosen again
  if (['side', 'span', 'detail'].includes(t.id)) { want[t.id] = t.value; want.link = null; render(); }
  if (t.id === 'zoneroads') { const J = want.join; J.roads = t.value; for (const k of [...J.got.keys()]) if (!J.z.have.some(x => x.join() === k)) J.got.delete(k); render(); }      // a file with other roads does not fit any more
  if (t.id === 'accidents') { opt.accidents = t.value; saveOpt(); }
  dayChange(t);
  if (t.dataset.more) edit(p => { const q = {...ringOf(p, n)}; control(p, n, 'ring', {ring: {...q, more: {...q.more, [t.dataset.more]: t.checked ? 1 : 0}}}); });
  if (t.id === 'size') edit(p => control(p, n, 'ring', {ring: {...ringOf(p, n), r: +t.value}}));
  if (t.id === 'how' && t.value !== 'own') setHow(n, t.value);
  if (t.id === 'lights') setLights(n, t.checked);
  if (t.dataset.lit) setLit(n, +t.dataset.lit, t.checked);
  if (t.dataset.sign) edit(p => { const e = node(p, n); e.signs = {...e.signs}; if (t.value === 'auto') delete e.signs[t.dataset.sign]; else e.signs[t.dataset.sign] = t.value; });
  if (t.id === 'dirs') setDirs(i, t.value);
  if (t.id === 'roadName') { const k = level.roads[i].built; rebuilt(L => L.map(x => x.id === k ? {...x, name: t.value.trim().slice(0, 40) || tr('New road')} : x)); }
  if (t.id === 'roadType' && pave) setType(t.value);
  if (t.id === 'carpark' && pave) { pave.park = t.checked; paved(); }
  if (t.id === 'paveLevel' && pave) { pave.level = +t.value; paved(); }
  if (t.id === 'roadLevel' && sel?.road !== undefined) setLevel(sel.road, +t.value);
  if (t.id === 'kmh') edit(p => { road(p, i).kmh = +t.value; });
  if (t.id === 'schoolwalk' && postOf(mark)) setPost(mark, {school: t.checked ? T.GUARD.every : undefined});
  if (t.dataset.walk && postOf(mark)) setPost(mark, {[t.dataset.walk]: +t.value});
  if (t.id === 'lorry') edit(p => { road(p, i).noLorry = t.checked; });
  if (t.dataset.only) setOnly(i, +t.dataset.only, t.checked);
  if (t.dataset.bus) edit(p => { const e = road(p, i); e.bus = (e.bus || [false, false]).slice(); e.bus[t.dataset.bus] = t.checked; });
});
panel.addEventListener('input', ev => {
  if (ev.target.id === 'areaOut' || ev.target.id === 'areaIn' || ev.target.dataset.edge) $(ev.target.id + 'Now').textContent = percent(STEPS[ev.target.value]);
  if (ev.target.id === 'where' || ev.target.id === 'mapname') { want[ev.target.id] = ev.target.value; if (want.link) { want.link = null; $('ways')?.remove(); } }
  if (ev.target.id === 'clock') { clockHeld = true; $('clockNow').textContent = clock(ev.target.value * 3600); }
  if (ev.target.id === 'volume') { opt.volume = +ev.target.value; $('vol').textContent = Math.round(opt.volume * 100) + '%'; saveOpt(); } });
function saveOpt() { store.set('ctl-options', opt); if (sim) Object.assign(sim.demand.settings, settings()); }
// The roads linked to an area in a plan from outside: {doors} or nothing.
function doorsIn(L, built) {
  const doors = (Array.isArray(L) ? L : []).slice(0, MOST_DOORS).filter(d => Array.isArray(d?.at) && d.at.length === 2 && d.at.every(Number.isFinite) && (d.id === undefined || built?.some(b => b.id === d.id))).map(d => ({...(d.id === undefined ? {} : {id: d.id}), at: d.at.map(v => Math.round(v * 10) / 10)}));
  return doors.length ? {doors} : {};
}
function cleanPlan(p, map = theMap()) {         // text from outside: keep only what the simulator knows
  const raw = cities[opt.city]; if (p.form !== 2 && map !== raw) return tidy({...T.planOnWhole(raw, cleanPlan(p, raw)), form: 2});      // a plan from before streets were joined
  const okRef = t => /^(r\d+[<>]|o\d+:\d+>):\d$/.test(t), o = blank(), num = (v, a, b) => T.clamp(Math.round(+v) || a, a, b), onLevel = v => T.clamp(Math.round(+v) || 0, -T.LEVELS, T.LEVELS);
  if (Array.isArray(p.built)) for (const b of p.built.slice(0, 200)) {
    if (!Object.hasOwn(T.BUILD, b?.type) && !['split', 'gone', 'level', 'move'].includes(b?.type) || !Array.isArray(b.pts)) continue;
    const dots = L => L.slice(0, 60).filter(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).map(q => [+(+q[0]).toFixed(1), +(+q[1]).toFixed(1), ...(q[2] ? [1] : [])]), pts = dots(b.pts), to = Array.isArray(b.to) ? dots(b.to) : [], id = (o.built || (o.built = [])).some(x => x.id === b.id) || !(Number.isInteger(b.id) && b.id > 0) ? 1 + Math.max(0, ...o.built.map(x => x.id)) : b.id;
    if (b.type === 'split') { if (pts.length) o.built.push({id, type: 'split', ...(b.near ? {near: true} : {}), pts: [pts[0].slice(0, 2)]}); }
    else if (b.type === 'gone' || b.type === 'level' || b.type === 'move') { if (pts.length === 3 && (b.type !== 'move' || to.length > 1)) o.built.push({id, type: b.type, ...(b.type === 'level' ? {level: onLevel(b.level)} : b.type === 'move' ? {to} : {}), pts: pts.map(q => q.slice(0, 2)), ...(Number.isInteger(b.of) || /^b\d+$/.test(b.of) ? {of: b.of} : {})}); }
    else if (pts.length > 1) o.built.push({id, type: b.type, name: String(b.name || tr('New road')).slice(0, 40), ...(b.kmh ? {kmh: num(b.kmh, 10, 120)} : {}), ...(Object.hasOwn(T.RANKS, b.cls) ? {cls: b.cls} : {}), ...(b.level !== undefined ? {level: onLevel(b.level)} : b.over ? {over: true} : {}), ...(b.park ? {park: true} : {}), pts});
  }
  const level = T.extend(map, o);                // the numbers below count in the map with the drawn roads
  for (const n in p.nodes || {}) if (level.nodes[n] && !level.nodes[n].gate) {
    const e = p.nodes[n], q = o.nodes[+n] = {};
    if (['ring', 'mini', 'lights', 'priority', 'free'].includes(e.control)) q.control = e.control;
    if (q.control === 'ring') { q.ring = {r: num(e.ring?.r, 12, 50), lanes: num(e.ring?.lanes, 1, 4)}; const M = Object.entries(e.ring?.more || {}).filter(([a, v]) => level.roads[a] && +v > 0).map(([a]) => [+a, 1]); if (M.length) q.ring.more = Object.fromEntries(M); }
    if (e.joins && typeof e.joins === 'object') { q.joins = {}; for (const a in e.joins) if (level.roads[a]) { q.joins[+a] = {}; for (let l = 0; l < 5; l++) if (Array.isArray(e.joins[a]?.[l])) q.joins[+a][l] = e.joins[a][l].filter(okRef).slice(0, 20); } }
    if (Array.isArray(e.stages)) q.stages = e.stages.slice(0, 8).map(s => Object.fromEntries(Object.entries(s && typeof s === 'object' ? s : {}).filter(([r, m]) => level.roads[r] && (Array.isArray(m) || m >= 1 && m <= 7)).map(([r, m]) => [+r, Array.isArray(m) ? [...new Set(m.filter(b => Number.isInteger(b) && level.roads[b]))].slice(0, 12) : Math.round(m)])));
    if (e.split) q.split = true; if (Array.isArray(e.greens)) q.greens = e.greens.map(g => num(g, 6, 90));
    if (e.signs) { q.signs = {}; for (const r in e.signs) if (level.roads[r] && ['main', 'yield', 'stop'].includes(e.signs[r])) q.signs[+r] = e.signs[r]; }
  }
  for (const i in p.roads || {}) if (level.roads[i]) {
    const e = p.roads[i], q = o.roads[+i] = {}, two = a => Array.isArray(a) && a.length === 2;
    if (two(e.lanes)) q.lanes = e.lanes.map(v => num(v, 0, 5)); if (e.kmh) q.kmh = num(e.kmh, 10, 120);
    if (two(e.bus)) q.bus = e.bus.map(Boolean); if (two(e.only)) q.only = e.only.map(Boolean); if (e.noLorry !== undefined) q.noLorry = !!e.noLorry; if (e.round !== undefined) q.round = !!e.round;
    const size = Math.floor(T.lengths(level.roads[i].pts).pop());
    if (e.limits) { q.limits = {}; for (const d of [0, 1]) if (Array.isArray(e.limits[d])) q.limits[d] = e.limits[d].slice(0, 30).filter(two).map(x => [num(x[0], 0, size), num(x[1], 10, 120)]).sort((a, b) => a[0] - b[0]); }
    if (Array.isArray(e.bumps)) q.bumps = e.bumps.slice(0, 60).map(m => num(m, 0, size)).sort((a, b) => a - b);
    if (Array.isArray(e.walks)) q.walks = e.walks.slice(0, 30).filter(w => w && typeof w === 'object').map(w => ({at: num(w.at, 0, size), ...Object.fromEntries(Object.entries(T.WALK).map(([k, v]) => [k, num(w[k] ?? v, ...T.WALK_MOST[k])])), ...(['zebra', 'guard'].includes(w.kind) ? {kind: w.kind} : {}), ...(w.school ? {school: num(w.school, ...T.WALK_MOST.every)} : {})})).sort((a, b) => a.at - b.at);
    if (e.off && typeof e.off === 'object') {
      const some = L => Array.isArray(L) ? L.slice(0, 200).filter(Number.isFinite).map(m => num(m, 0, size + 1)) : []; q.off = {bumps: some(e.off.bumps), walks: some(e.off.walks), limits: {0: some(e.off.limits?.[0]), 1: some(e.off.limits?.[1])}};
    }
    for (const [f, ends] of [['extra', 'ba'], ['leave', 'ab']]) if (e[f]) { q[f] = {}; for (const d of [0, 1]) if (e[f][d] && !level.nodes[level.roads[i][ends[d]]].gate) { q[f][d] = {}; for (const s of ['kerb', 'mid']) if (+e[f][d][s]) q[f][d][s] = Math.sign(e[f][d][s]) * num(Math.abs(e[f][d][s]), 14, 200); } }
    if (e.arrows) { q.arrows = {}; for (const d of [0, 1]) if (Array.isArray(e.arrows[d])) q.arrows[d] = e.arrows[d].map(m => num(m, 1, 7)); }
    if (e.first) { q.first = {}; for (const d of [0, 1]) if (Array.isArray(e.first[d])) q.first[d] = [...new Set(e.first[d])].filter(l => Number.isInteger(l) && l >= 0 && l < 7).sort(); }
    if (e.exits) { q.exits = {}; for (const d of [0, 1]) if (e.exits[d]) { q.exits[d] = {}; for (let l = 0; l < 7; l++) if (Array.isArray(e.exits[d][l])) q.exits[d][l] = [...new Set(e.exits[d][l])].filter(a => Number.isInteger(a) && level.roads[a]).slice(0, 20); } }
    if (e.joins) { q.joins = {}; for (const d of [0, 1]) if (e.joins[d]) { q.joins[d] = {}; for (let l = 0; l < 5; l++) if (Array.isArray(e.joins[d][l])) q.joins[d][l] = e.joins[d][l].filter(okRef).slice(0, 20); } }
  }
  Object.assign(o, cleanDays(p));
  if (Array.isArray(p.areas)) o.areas = p.areas.slice(0, MOST_AREAS).map((a, i) => ({...(Object.hasOwn(T.KINDS, a?.kind) || Object.hasOwn(o.kinds || {}, a?.kind) ? {kind: a.kind} : {}), ...(T.KINDS[a?.kind]?.lot ? {use: Object.hasOwn(T.LOTS, a.use || '') ? a.use : 'general', places: Math.round(T.clamp(+a.places || T.PLACES, 1, T.MOST_PLACES))} : {}), name: String(a?.name || 'Area ' + (i + 1)).slice(0, 40), out: T.clamp(+a?.out || 0, 0, 10), in: T.clamp(+a?.in || 0, 0, 10), ...doorsIn(a?.doors, o.built), pts: (Array.isArray(a?.pts) ? a.pts : []).slice(0, 60).filter(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).map(q => [Math.round(q[0]), Math.round(q[1])])})).filter(a => a.pts.length > 2);
  if (Array.isArray(p.lots)) o.lots = p.lots.slice(0, 1000).filter(e => Array.isArray(e?.at) && e.at.length === 2 && e.at.every(Number.isFinite)).map(e => ({at: e.at.map(Math.round), ...(Object.hasOwn(T.LOTS, e.use || '') ? {use: e.use} : {}), ...(e.places >= 1 ? {places: Math.round(Math.min(+e.places, T.MOST_PLACES))} : {}), ...doorsIn(e.doors, o.built)}));
  if (Array.isArray(p.edges)) o.edges = T.matchEdges(T.edgesOf(map), p.edges.slice(0, 300).filter(e => Array.isArray(e?.at) && e.at.length === 2 && e.at.every(Number.isFinite)).map(e => ({at: e.at.map(Math.round), in: T.clamp(+(e.in ?? 1) || 0, 0, 10), out: T.clamp(+(e.out ?? 1) || 0, 0, 10)}))).map(x => x[1]);
  return tidy(o, map);
}
const theMap = () => map;
// Takes the changes on a map over to a fresh copy of it.
function carry(old, fresh, p) { const r = T.carryPlan(T.whole(old), T.whole(fresh), p.form === 2 ? p : T.planOnWhole(old, p)); r.plan.form = 2; return r; }
async function loadPlan(text) {
  let p; try { p = JSON.parse(text); } catch { return toast(tr('That text is not a plan.')); }
  if (!p || typeof p !== 'object') return toast(tr('That text is not a plan.'));
  if ((FILES.includes(p.city) || mine[p.city]) && p.city !== opt.city) await open(p.city);
  const q = cleanPlan(p), why = check(level, q, base, hasGaps(q));
  if (why) return toast(why);
  undo.push(plan); redo = []; use(q); toast(tr('Plan loaded.'));
}

// ---- the map ----
function shutPen() {
  if (!pen || pen.pts.length < 3) return;
  const pts = pen.pts.map(p => p.map(Math.round)), kind = pen.kind; pen = null;
  const n = 1 + Math.max(0, ...(plan.areas || []).map(a => +(a.name.match(/^Area (\d+)$/) || [0, 0])[1]));
  sel = {area: (plan.areas || []).length}; screen = 'home'; panel.scrollTop = 0;
  if (!edit(p => { (p.areas || (p.areas = [])).push({name: 'Area ' + n, pts, out: 1, in: 1}); if (kind) setKind(p, p.areas.length - 1, kind); })) sel = null;
}
const px = (p, q) => T.dist(view.screen(p), q);  // how far apart on the screen
function carAt(x, y) {                           // the vehicle right under the pointer
  if (view.cam.z < 1.5) return null;
  const w = view.world(x, y), near = 4 / view.cam.z;
  for (const l of net.links) { if (!view.sees(l.road.box)) continue; for (const k of l.lanes) for (const c of k.cars) { const [a, b, t] = sim.pose(c, 0), u = w[0] - a, v = w[1] - b; if (Math.abs(u * Math.cos(t) + v * Math.sin(t)) < c.length / 2 + near && Math.abs(v * Math.cos(t) - u * Math.sin(t)) < c.width / 2 + near) return c; } }
  return null;
}
// What a click at this point chooses.
function pickAt(x, y) {
  const z = view.zoneAt(view.world(x, y)); if (z) return {zone: [z.i, z.j]};
  const post = view.postAt(x, y); if (post) return {road: post.i, sub: 'post', post};
  const q = view.signAt(x, y); if (q) return q.node !== undefined ? {node: q.node} : {road: q.road, sub: q.kind === 'buses' ? 'way' : 'kmh'};
  const s = hit(x, y); if (s?.node !== undefined) return s;       // junctions first: they are what people come to change
  const c = carAt(x, y); if (c) return {car: c}; if (s) return s;
  const w = view.world(x, y), i = (plan.areas || []).findLastIndex(a => T.inPoly(w, a.pts)); return i < 0 ? null : {area: i};
}
// Chooses something and shows its panel. move: also bring it into view.
function choose(s, move) {
  if (s?.zone) return addZones([s.zone]);
  sub = s?.sub || null; mark = s?.post || null; brush = null; if (s?.sub) s = {road: s.road};
  sel = s; draft = null; joins = null; armed = null; grip = null; result = null; screen = 'home'; tried = null; panel.scrollTop = 0; render();
  if (s?.car) { s.way = wayOf(s.car); stats(); }
  if (!s) return;
  if (s.node !== undefined) {                    // fill the map with the junction, so that every lane can be grabbed
    const n = level.nodes[s.node], ring = net.rings[s.node], low = $('menu').offsetHeight / 2 + 12, M = [...net.nodes[s.node].mouths.map(m => m.p), ...(lay(), joins ? joins.pads.map(q => q.p).filter(p => T.dist(p, [n.x, n.y]) < 90) : [])], X = M.map(p => p[0]), Y = M.map(p => p[1]);
    const [x0, x1, y0, y1] = ring || !M.length ? [Math.min(...X, n.x - 40), Math.max(...X, n.x + 40), Math.min(...Y, n.y - 40), Math.max(...Y, n.y + 40)] : [Math.min(...X) - 12, Math.max(...X) + 12, Math.min(...Y) - 12, Math.max(...Y) + 12];
    const z = T.clamp(Math.min(view.w / (x1 - x0), (view.h - 50 - 2 * low) / (y1 - y0)) * .92, 3.5, 13); glide((x0 + x1) / 2, (y0 + y1) / 2 + low / z, z);      // above the menu
  }
  else if (s.area !== undefined) { if (move) { const P = plan.areas[s.area].pts, X = P.map(p => p[0]), Y = P.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); glide((a + b) / 2, (c + d) / 2, Math.min(view.w / (b - a + 40), view.h / (d - c + 40)) * .85); } }
  else if (s.car || s.lot !== undefined) return;
  else if (move) { const q = level.roads[s.road].pts, m = q[q.length >> 1]; glide(m[0], m[1], Math.max(view.cam.z, 4)); }
}
// Moves the camera there smoothly, or at once for people who prefer less motion.
function glide(x, y, z) {
  const c = view.cam;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(c, {x, y, z}); view.clampCam(); return; }
  fly = {t: performance.now(), a: {...c}, b: {x, y, z}};
}

// ---- drawing new roads ----
// pave: the road being drawn or changed. {id: of a road that exists already, type: see BUILD in sim.js, name, kmh, over, pts: as in the plan,
//   bend: 1 when the next bit is a curve, open: clicks still add points, at: where the pointer is, hold: what is being dragged, pick: the
//   chosen bend, why: what is wrong with it, line: how it runs, meets: the junctions it makes, cuts: buildings in its way}
// A street of the map that gets another line goes the same way, as {type: 'move', move: {pts: the stretch as in the plan, of, own: its pieces now, id: the entry that is
//   changed, if it is the latest one, fixed: [is the start, is the end at the edge of the map?], line: how it ran, i: its number, ends: its two end dots at the start}, lanes, split, steps: the dots before each change}.
// ownRoad: is r the road that is being changed? Then it is not in its own way.
const ownRoad = r => pave?.move ? pave.move.own.has(r) : r.built === (pave?.id || -1), ownId = () => pave?.move ? pave.move.own : pave?.id;
// The level of a street in words, and the number with its sign. view.js writes the number on bridges and tunnels.
const signed = T.signed = v => v > 0 ? '+' + v : v < 0 ? '−' + -v : '0';
const levelText = v => v > 0 ? tr('{0}: on a bridge, about {1} m up', signed(v), v * T.LEVEL) : v < 0 ? tr('{0}: in a tunnel, about {1} m down', signed(v), -v * T.LEVEL) : tr('0: on the ground');
const allLevels = () => Array.from({length: T.LEVELS * 2 + 1}, (_, k) => T.LEVELS - k);
// What to say about a slope that real roads would not have. L: streets of lv, a result of T.extend().
function slopeHtml(lv, L) {
  const most = ground => Math.max(0, ...L.map(i => T.slopeOf(lv, i, ground))), flat = most(), s = hills ? most(p => T.heightAt(hills, p)) : flat; if (s <= T.STEEP + .001) return '';
  if (flat <= T.STEEP + .001) return `<p class="worse">${tr('With the hill here it has to climb or drop about {0} m for every 100 m. Real roads stay below {1} m. A longer way, or one that runs more along the hill, makes it flatter.', Math.round(s * 100), T.STEEP * 100)} ${tr('The simulator allows it, a real city might not.')}</p>`;
  return `<p class="worse">${tr('To reach its level it has to climb or drop about {0} m for every 100 m. Real roads stay below {1} m. Make it longer, or use a level closer to its ends.', Math.round(s * 100), T.STEEP * 100)} ${tr('The simulator allows it, a real city might not.')}</p>`;
}
// The heights of the ground on this map, see hills.js. null until they are there. noHills: they could not be loaded, for example without a connection.
let hills = null, noHills = false;
async function findHills(city, turn) {
  const at = level.at || T.MIDDLE[city], size = level.size, key = 'hills:' + city, mineStill = () => turn === load; hills = null; noHills = false; view.setHills(null); if (!at) return;
  let H = await vault('get', key).catch(() => null); const fits = H && H.size?.join() === size.join() && H.at?.join() === at.join();      // not when zones have been added since
  if (!fits) { try { H = await T.loadHills(at, size); } catch { H = null; } if (H && (FILES.includes(city) || mine[city])) await vault('put', key, H).catch(() => {}); }
  if (!mineStill()) return; hills = H; noHills = !H; view.setHills(H); if (pave) paved(); else render();
}
// What the ground does along street i, for the panel.
function groundHtml(i) {
  if (!hills) return noHills ? `<h3>${tr('Hills')}</h3><p class="soft">${tr('The heights of the ground could not be loaded. Open this map again to try once more.')}</p>` : '';
  const G = T.groundAlong(hills, level.roads[i].pts), lo = Math.round(G.lo), hi = Math.round(G.hi), up = Math.round(Math.abs(G.climb)), steep = Math.round(G.steep * 100);
  return `<h3>${tr('Hills')}</h3><p>${lo === hi ? tr('The ground lies about {0} m above the sea.', lo) : tr('The ground lies between {0} m and {1} m above the sea.', lo, hi)} ${up ? tr('It climbs {0} m {1}.', up, boundLow(i, G.climb > 0 ? 0 : 1)) : ''} ${steep ? tr('Steepest part: about {0} m in 100 m.', steep) : tr('It is almost flat.')}</p><p class="soft">${tr('The heights are approximate. Slopes do not slow vehicles down here.')}</p>`;
}
// Puts street i on level v, from one junction to the next. A drawn road in one piece keeps its level itself, so that it makes the junctions that belong to that level.
// Any other street gets an entry of the type 'level' in the plan, which goes when the street is back on its old level.
function setLevel(i, v) {
  const r = level.roads[i], own = r.built !== undefined && !partOf(i), c = T.lengths(r.pts), L = c.at(-1), at = s => T.sample(r.pts, c, s).map(x => Math.round(x * 10) / 10), same = r.lifted && level.roads.filter(x => x.lifted === r.lifted).length === 1;
  const item = {id: same ? r.lifted : newId(), type: 'level', level: v, pts: [at(0), at(L / 2), at(L)], of: r.root ?? i};
  if (!rebuilt(B => own ? B.filter(b => b.id !== r.lifted).map(b => { if (b.id !== r.built) return b; const {over, ...rest} = b; return {...rest, level: v}; }) : same ? B.map(b => b.id === r.lifted ? {...b, level: v} : b) : [...B, item]))      // a changed entry keeps its points: later ones may have given the street another line return;
  if (own) { sel = {road: pieceOf(r.built)}; render(); }
}
const far = m => `${Math.round(m)} m`;
// Limits that suit the type of road, in round numbers of the country's unit.
const startKmh = type => { const v = T.BUILD[type].kmh; return miles() ? Math.round({30: 20, 50: 30, 100: 70}[v] * MILE) : v; };
// The two parts of a street next to a split, as [id of the split, key in WAYS].
const splitsOf = i => { const r = level.roads[i]; return [[r.a, 1], [r.b, 0]].filter(([n]) => level.nodes[n].split && roadsAt(n).filter(x => (x.r.root ?? x.i) === (r.root ?? i)).length > 1).map(([n, d]) => [level.nodes[n].split, wayTo(i, d)]); };
const splitSides = id => { const n = level.nodes.findIndex(x => x.split === id); return n < 0 ? [] : roadsAt(n).map(x => x.i); };
// Is street i only a part of a longer one, because of a split, a new road or a deleted part?
const partOf = i => { const k = level.roads[i].root; return k !== undefined && level.roads.some((r, j) => j !== i && r.root === k); };
// Takes street i away, from one junction or split to the next. A street that leaves the map keeps its last STUB metres, so that traffic can still come in and a new road can join there.
const STUB = 30;
function wipe(i) {
  const r = level.roads[i], c = T.lengths(r.pts), L = c.at(-1), from = level.nodes[r.a].gate ? STUB : 0, to = L - (level.nodes[r.b].gate ? STUB : 0), edge = from || to < L, at = s => T.sample(r.pts, c, s).map(v => Math.round(v * 10) / 10), name = roadName(i);
  if (edge && to - from < 20) return toast(tr('This street leaves the map here and is too short to delete.'));
  if (!rebuilt(B => [...B, {id: newId(), type: 'gone', pts: [at(from), at((from + to) / 2), at(to)], of: r.root ?? i}], p => { delete p.roads[i]; }, true)) return;
  hover = null; choose(null); toast([tr('{0} is deleted here.', name), edge && tr('Its last {0} at the edge of the map stays, so that traffic can come in.', far(STUB)), broken && broken + ' ' + tr('Draw a new road to close the gap.'), tr('Undo brings it back.')].filter(Boolean).join(' '));
}
const pieceOf = id => { let b = -1, d = 0; level.roads.forEach((r, i) => { const L = r.built === id && !r.gone ? T.lengths(r.pts).pop() : 0; if (L > d) { d = L; b = i; } }); return b; };
// Changes the list of drawn roads. All other changes move along, because streets are cut in other places.
// gaps: see judge().
const rebuilt = (change, first, gaps) => edit(p => { first?.(p); const built = change(p.built || []), q = {...p, built}, lv = T.extend(map, q); if (!lv.wrong) Object.assign(p, T.reseat(level, lv, q)); else p.built = built; }, gaps);
const rounded = P => P.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10, ...(q[2] ? [1] : [])]);
const asBuilt = () => pave.move ? {id: pave.move.id || newId(), type: 'move', pts: pave.move.pts, to: rounded(toHubs(pave.pts)), of: pave.move.of} : ({id: pave.id || newId(), type: pave.type, name: pave.name, kmh: pave.kmh, ...(pave.cls && pave.type !== 'highway' ? {cls: pave.cls} : {}), level: pave.level || 0, ...(pave.park ? {park: true} : {}), pts: rounded(toHubs(pave.pts))});
// The list plan.built with b in it, which is new or replaces the entry with the same number. A road that was drawn before some street moved can't join that street where it
// is now, unless it comes after it. So then both orders are tried, and the one that leaves fewer loose ends and useless entries is taken.
function listWith(L, b) {
  const k = L.findIndex(x => x.id === b.id); if (k < 0) return [...L, b];
  const here = L.map(x => x.id === b.id ? b : x); if (!L.slice(k + 1).some(x => x.type === 'move')) return here;
  const last = [...L.filter(x => x.id !== b.id), b], cost = B => { const lv = T.extend(map, {built: B}); return lv.wrong ? Infinity : lv.ends.length + B.filter(x => !works(lv, x)).length; };
  return cost(last) < cost(here) ? last : here;
}
// A road that ends on a roundabout keeps its dot at the edge of the circle, on the side where the person wants it. In the plan one more point, the middle
// of the roundabout, comes after it, because that is where the junction is. hubAt: the roundabout that a dot at p belongs to, or -1.
// passes: does a bridge or tunnel that is no part of junction n run within d metres of p? Then p is a place on that street and not on the roundabout.
const passes = (n, p, d) => level.roads.some(r => r.level && !r.gone && r.a !== n && r.b !== n && !ownRoad(r) && T.project(p, r.pts).d < (d ?? (r.lanes[0] + r.lanes[1]) * T.LANE / 2));
const isRing = n => kindOf(n) === 'ring', hubAt = p => level.nodes.findIndex((n, i) => !n.gate && !n.park && Math.abs(n.x - p[0]) < 70 && isRing(i) && T.dist(p, [n.x, n.y]) < ringOf(plan, i).r + T.RIM + 2 && !passes(i, p, .5));
const hubs = P => P.length < 2 ? [null, null] : [P[0], P.at(-1)].map(p => { const n = level.nodes[hubAt(p)]; return n && T.dist(p, [n.x, n.y]) > 1 ? [n.x, n.y] : null; });
const toHubs = P => { const [a, z] = hubs(P); return [...(a ? [a] : []), ...P, ...(z ? [z] : [])]; };
// The line of a road with these dots, up to the edge of the roundabouts at its ends.
const lineOf = P => { if (P.length < 2) return P; const [a, z] = hubs(P), L = T.shape(toHubs(P)); return L.slice(a ? 1 : 0, z ? -1 : undefined); };
// The dot for a road that comes from `from` and ends at p, when p is on a roundabout. Anything else stays as it is.
const onHub = (p, from) => { const n = hubAt(p); return n < 0 ? p : [...T.ringSpot(level, n, ringOf(plan, n).r, p, from, ownId()), ...p.slice(2)]; };
let lastId = 0; const newId = () => Math.max(lastId, 0, ...(plan.built || []).map(b => b.id)) + 1;
function newRoad() {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  choose(null); pen = null; pave = {type: null, pts: [], bend: 0, open: true, pick: null, hold: null, at: null}; panel.scrollTop = 0; render();
}
function setType(type) {
  const old = pave.type; Object.assign(pave, {type, kmh: startKmh(type)}); if (!old || type === 'highway' || old === 'highway') pave.level = type === 'highway' ? 1 : 0; if (!pave.name) { let n = 1; while (level.roads.some(r => r.name === 'New road ' + n)) n++; pave.name = 'New road ' + n; } paved();
}
// Only the dot at the edge of a roundabout, without the one in its middle, see hubs().
function offHubs(P) {
  for (const back of [0, 1]) { if (back) P = T.turnDots(P); const n = P.length > 2 ? hubAt(P[0]) : -1; if (n >= 0 && T.dist(P[0], [level.nodes[n].x, level.nodes[n].y]) < 1 && hubAt(P[1]) === n) P = T.turnDots(T.turnDots(P.slice(1))); if (back) P = T.turnDots(P); }
  return P;
}
// The chosen road or street, ready for its dots to be moved.
function reshape(i) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const r = level.roads[i]; if (r.built === undefined) return moveStreet(i);
  const b = clone(plan.built.find(b => b.id === r.built) || null); if (!b) return; b.pts = offHubs(b.pts);
  choose(null); pave = {...b, level: b.level ?? (b.over ? 1 : 0), bend: b.pts.at(-1)[2] || 0, open: false, pick: null, hold: null, at: null}; paved(); showPave();
}
function moveStreet(i) {
  const r = level.roads[i], L = plan.built || [], last = L.at(-1), again = last?.type === 'move' && r.moved?.at(-1) === last.id ? clone(last) : null, c = T.lengths(r.pts), at = s => T.sample(r.pts, c, s).map(v => Math.round(v * 10) / 10), W = plan.roads[i]?.lanes || r.lanes, ends = [r.a, r.b];
  const pts = again ? again.pts : [at(0), at(c.at(-1) / 2), at(c.at(-1))], own = new Set(again ? level.roads.filter(x => x.moved?.at(-1) === last.id) : [r]), name = roadName(i), A = again ? [again.to[0], again.to.at(-1)] : [];
  const fixed = again ? [0, 1].map(k => level.nodes.some(n => n.gate && T.dist([n.x, n.y], A[k]) < 1)) : ends.map(n => !!level.nodes[n].gate);
  choose(null); pave = {type: 'move', name, level: r.level || 0, pts: [], bend: 0, open: false, pick: null, hold: null, at: null, steps: [], lanes: W[0] + W[1] ? W : r.lanes, split: r.split, move: {pts, of: again ? again.of : r.root ?? i, id: again?.id, own, fixed, line: r.pts, i}};
  // at a roundabout the line starts at the edge of the circle
  const cutAt = ends.map(n => isRing(n) ? ringOf(plan, n).r + T.RIM : 0), all = c.at(-1);
  pave.pts = again ? offHubs(again.to) : T.dotsOf(cutAt[0] + cutAt[1] < all - 15 && (cutAt[0] || cutAt[1]) ? [at(cutAt[0]), ...r.pts.filter((_, k) => c[k] > cutAt[0] + 1 && c[k] < all - cutAt[1] - 1), at(all - cutAt[1])] : r.pts);
  pave.move.ends = [pave.pts[0].slice(), pave.pts.at(-1).slice()];
  paved(); showPave();
}
function showPave() {
  const P = pave.pts, X = P.map(p => p[0]), Y = P.map(p => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), z = Math.min(view.w / (x1 - x0 + 60), (view.h - 160) / (y1 - y0 + 60), 8); glide((x0 + x1) / 2, (y0 + y1) / 2 + 50 / z, z);
}
const makeOf = P => P.move ? P : T.BUILD[P.type];                // what has the lanes of the road being drawn
// After every change: how the road runs now, and whether it can be built.
function paved() {
  const P = pave; P.why = null; P.slope = ''; P.meets = []; P.cuts = 0; P.length = 0;
  if (P.pts.length > 1) {
    const e = P.pts.length - 1; const stays = (k, q) => P.move?.ends && T.dist(P.pts[k], P.move.ends[q]) < .5;      // an end that nobody has dragged keeps its place at the roundabout, even when it is close to another street
    if (!stays(0, 0)) P.pts[0] = onHub(P.pts[0], P.pts[1]); if (!stays(e, 1)) P.pts[e] = onHub(P.pts[e], P.pts[e - 1]);
    P.line = lineOf(P.pts); P.length = T.lengths(P.line).pop();
    const now = JSON.stringify(P.pts); if (P.steps && P.steps.at(-1) !== now) P.steps.push(now);
    const b = asBuilt(), lv = T.extend(map, {built: listWith(plan.built || [], b)}), root = 'b' + b.id, is = r => P.move ? !r.gone && r.moved?.includes(b.id) : r.root === root;
    P.why = said(lv.wrong); P.slope = lv.wrong ? '' : P.move && !P.level ? '' : slopeHtml(lv, lv.roads.map((_, k) => k).filter(k => is(lv.roads[k]))); if (!lv.wrong) P.meets = [...new Set(lv.roads.filter(is).flatMap(r => [r.a, r.b]))].map(n => ({p: [lv.nodes[n].x, lv.nodes[n].y], park: lv.nodes[n].park, end: lv.nodes[n].end}));
    if (!P.level) { const M = makeOf(P), w = (M.lanes[0] + M.lanes[1]) * T.LANE / 2, hits = (q, L) => q.pts.some(p => T.project(p, L).d < w) || L.some(p => T.inPoly(p, q.pts)), X = P.line.map(p => p[0]), Y = P.line.map(p => p[1]), box = [Math.min(...X) - w, Math.min(...Y) - w, Math.max(...X) + w, Math.max(...Y) + w]; P.cuts = level.buildings.filter(q => q.pts.some(p => p[0] > box[0] && p[0] < box[2] && p[1] > box[1] && p[1] < box[3]) && hits(q, P.line) && !(P.move && hits(q, P.move.line))).length; }      // a building that the street touches today is no news
  }
  render();
}
// The nearest junction or street to end on, or the spot itself. from: the dot before it, if there is one.
function snap(q, from) {
  const w = view.world(...q), s = map.size, z = view.cam.z, p = [T.clamp(w[0], s[0] + 5, s[2] - 5), T.clamp(w[1], s[1] + 5, s[3] - 5)]; let best = null, d = Math.max(9, 15 / z);
  level.nodes.forEach((n, i) => { if (n.gate || n.park) return; const k = T.dist(p, [n.x, n.y]), r = isRing(i) ? ringOf(plan, i).r : 0; if (k < d + r && !(r && passes(i, p)) && level.roads.some(r => (r.a === i || r.b === i) && !r.gone && !ownRoad(r))) { d = k - r; best = r ? T.ringSpot(level, i, r, p, from, ownId()) : [n.x, n.y]; } });
  if (pave.move) for (const e of [pave.move.pts[0], pave.move.pts.at(-1)]) { const k = T.dist(p, e); if (k < d && hubAt(e) < 0) { d = k; best = e.slice(); } }      // back where it was, also where nothing else joins
  if (best) return {p: best, on: true};
  d = 13 / z; level.roads.forEach(r => { if (r.gone || ownRoad(r)) return; const k = T.project(p, r.pts), e = k.d - (r.lanes[0] + r.lanes[1]) * T.LANE / 2 + ((r.level || 0) === (pave.level || 0) ? 0 : 1); if (e < d) { d = e; best = T.sample(r.pts, T.lengths(r.pts), k.s); } });
  return best ? {p: best, on: true} : {p, on: false};
}
// The handle in the middle of each bit: drag it for a new bend, tap it to switch between straight and curved.
const middle = i => { const a = pave.pts[i - 1], b = pave.pts[i], L = pave.line, c = T.lengths(L), s = (T.project(a, L).s + T.project(b, L).s) / 2; return T.sample(L, c, s); };
const fixedDot = i => !!pave.move && (i === 0 && pave.move.fixed[0] || i === pave.pts.length - 1 && pave.move.fixed[1]);      // where the street leaves the map
function grabRoad(q) {
  pave.hold = null; let d = 18; pave.pts.forEach((p, i) => { const k = px(p, q); if (k < d && !fixedDot(i)) { d = k; pave.hold = {i}; } });
  if (!pave.hold && pave.pts.length > 1) for (let i = 1; i < pave.pts.length; i++) { const k = px(middle(i), q); if (k < 14 && px(pave.pts[i], pave.pts[i - 1] && view.screen(pave.pts[i - 1])) > 50) pave.hold = {i, mid: true}; }
}
function dragRoad(q) {
  const h = pave.hold; if (h.mid) { pave.pts.splice(h.i, 0, [0, 0, ...(pave.pts[h.i][2] ? [1] : [])]); h.mid = false; }
  const end = h.i === 0 || h.i === pave.pts.length - 1, p = end ? snap(q, pave.pts[h.i ? h.i - 1 : 1]).p : view.world(...q); pave.pts[h.i] = [p[0], p[1], ...(pave.pts[h.i][2] ? [1] : [])]; pave.at = null; h.moved = true;
  if (pave.pts.length > 1) pave.line = lineOf(pave.pts);
}
function hoverRoad(q, away) {
  const over = pave.pts.some((p, i) => px(p, q) < 18 && !fixedDot(i)) || pave.pts.length > 1 && pave.pts.some((p, i) => i && px(middle(i), q) < 14);
  hover = null; pave.at = pave.open && !away && !over ? [...snap(q, pave.pts.at(-1)).p, ...(pave.bend ? [1] : [])] : null; stage.style.cursor = over ? 'move' : pave.open ? 'crosshair' : 'grab';
}
function liftRoad(q, up) {
  const h = pave.hold; pave.hold = null;
  if (h?.moved) return paved();
  if (!up || moved > 5 || fingers.size) return;
  if (h?.mid) { const p = pave.pts[h.i]; pave.pts[h.i] = p[2] ? p.slice(0, 2) : [...p, 1]; if (pave.pts.length < 3) toast(tr('Drag the small dot sideways to bend this road.')); return paved(); }
  if (h) { if (pave.open && h.i === pave.pts.length - 1 && h.i) { pave.open = false; pave.pick = null; } else pave.pick = pave.pick === h.i ? null : h.i; return paved(); }
  if (!pave.open) { pave.pick = null; return render(); }
  const s = snap(q, pave.pts.at(-1)); pave.pts.push([...s.p, ...(pave.bend && pave.pts.length ? [1] : [])]); pave.at = null;
  if (s.on && pave.pts.length > 1) pave.open = false;             // it has arrived at a street
  paved();
}
function unpave() {
  if (pave.move) { if (pave.steps.length > 1) { pave.steps.pop(); pave.pts = JSON.parse(pave.steps.at(-1)); pave.pick = null; paved(); } else { pave = null; render(); } return; }
  if (pave.pts.length) { pave.pts.pop(); pave.open = true; pave.pick = null; paved(); } else if (pave.type && !pave.id) { pave.type = null; render(); } else { pave = null; render(); } }
function unbend() { if (pave.move && !(pave.pick > 0 && pave.pick < pave.pts.length - 1)) return; if (pave.pts.length > 2) pave.pts.splice(pave.pick, 1); pave.pts[0].length = 2; pave.pick = null; paved(); }
// A new road between two ends of one street belongs to that street: it takes over the name, the kind and the limit, so that nobody gives way there. Returns these, or null.
function links() {
  if (pave.type === 'highway' || !/^New road( \d+)?$/.test(pave.name)) return null;
  const lv = T.extend(map, {built: [...(plan.built || []), asBuilt()]}), id = asBuilt().id, mine = lv.roads.filter(r => r.built === id), ends = mine.flatMap(r => [r.a, r.b]).filter((n, _, L) => L.filter(x => x === n).length === 1); if (lv.wrong || ends.length !== 2) return null;
  const on = n => { const r = mine.find(r => r.a === n || r.b === n), way = r => { const q = r.a === n ? r.pts : r.pts.slice().reverse(); return T.unit(q[0], T.sample(q, T.lengths(q), 12)); }, d = way(r); return lv.roads.filter(x => x.built !== id && !x.gone && (x.a === n || x.b === n)).map(x => ({x, k: T.dist(way(x), d)})).filter(o => o.k > 1.6).map(o => o.x); };      // the streets that run on from this end
  const [A, B] = ends.map(on), alone = ends.every(n => lv.roads.filter(r => !r.gone && (r.a === n || r.b === n)).length === 2);      // alone: nothing else joins at either end, so the name may change on the way
  for (const x of A) for (const y of B) if (x !== y && (x.name && x.name === y.name || x.root !== undefined && x.root === y.root || alone && x.cls === y.cls)) return {name: x.name, cls: x.cls, kmh: x.kmh};
  return null;
}
function finish() {
  if (pave.pts.length < 2) return toast(tr('Click at least two places on the map first.')); if (pave.why) return toast(pave.why);
  if (pave.move) return finishMove();
  const id = pave.id, old = id ? null : links(); if (old) Object.assign(pave, old);
  const b = asBuilt(), keep = pave; pave = null;
  if (!rebuilt(L => listWith(L, b), null, true)) { pave = keep; return render(); }
  lastId = Math.max(lastId, b.id); choose({road: pieceOf(b.id)}); toast(broken ? tr('The road is open, but there is still a gap in the streets.') + ' ' + broken : old ? tr('The road is open. It is part of {0} now.', named(b.name) || tr('Unnamed street')) : id ? tr('The road is changed.') : keep.meets.some(m => m.park) ? tr('The road is open. It ends at a car park, so some cars will now park there.') : keep.meets.some(m => m.end) ? tr('The road is open. It is a dead end.') : tr('The road is open. Drivers find it by themselves.'));
}
function finishMove() {
  const keep = pave, i = keep.move.i, b = asBuilt(); if (keep.steps.length < 2) { pave = null; return choose({road: i}); }      // nothing has changed
  pave = null; if (!rebuilt(L => listWith(L, b), null, true)) { pave = keep; return render(); }
  let at = -1, d = 0; level.roads.forEach((r, k) => { const L = !r.gone && r.moved?.includes(b.id) ? T.lengths(r.pts).pop() : 0; if (L > d) { d = L; at = k; } });
  lastId = Math.max(lastId, b.id); choose(at < 0 ? null : {road: at}); toast(broken ? tr('The street is changed, but now there is a gap in the streets.') + ' ' + broken : tr('The street is changed.'));
}
function moveHtml() {
  const P = pave, some = P.move.fixed.some(Boolean);
  return `<h2>${esc(named(P.name))}</h2><p>${tr('Drag the dots to give this street another line. Drag a dot at its end to another street or junction to join it there.')}</p>${some ? `<p class="soft">${tr('The grey end stays, because the street leaves the map there.')}</p>` : ''}
  <p class="${P.why || P.cuts ? 'worse' : 'soft'}">${P.why ? esc(P.why) : `${tr('{0} long.', far(P.length))} ${P.cuts ? `${tr('This would cut into {0} {0|building|buildings}.', P.cuts)} ${tr('The simulator allows it, a real city might not.')}` : ''}`}</p>${P.slope}
  <p><button class="main" data-do="finish" ${P.why ? 'disabled' : ''}>${tr('Keep these changes')}</button></p>
  <p class="soft">${tr('Where it crosses another street on its level, a junction is made. Settings of a junction that the street leaves are lost for this street.')}</p>
  <h3>${tr('Moving bends')}</h3><p class="soft">${tr('Drag a dot to move it. Drag the small dot between two others to make a new bend, or tap it to switch that bit between straight and curved. Tap a dot to choose it, then remove it with the menu on the map.')}</p>
  <div class="pair"><button data-do="unpave" ${P.steps.length < 2 ? 'disabled' : ''}>${tr('One step back')}</button><button data-do="nopave">${tr('Cancel')}</button></div>`;
}
function paveHtml() {
  if (pave.move) return moveHtml();
  const P = pave, B = T.BUILD[P.type], n = P.pts.length;
  if (!B) return `<h2>${tr('Draw a new road')}</h2><p>${tr('What kind of road is it?')}</p><div class="kinds">${Object.entries(T.BUILD).map(([k, b]) => `<button data-do="type" data-v="${k}"><b>${tr(b.label)}</b><br><span class="soft">${b.lanes[1] ? tr('{0} each way', lanes(b.lanes[0])) : lanes(b.lanes[0])}, ${shown(startKmh(k))} ${unit()}</span></button>`).join('')}</div><p style="margin-top:12px"><button class="full" data-do="nopave">${tr('Cancel')}</button></p>`;
  return `<h2>${P.id ? esc(named(P.name)) : tr('Draw the road')}</h2><div class="row"><label for="roadType">${tr('Kind')}</label>${pickOne('roadType', Object.entries(T.BUILD).map(([k, b]) => [k, tr(b.label)]), P.type)}</div>
  <p>${!n ? tr('Click where the road should start, on a street or a junction.') : P.open ? n < 2 ? tr('Click where it should go next.') : tr('Keep clicking to go on. Click a street to end there, or click the last dot to end it here.') : tr('Press the green tick when you are happy with it.')}</p>
  ${B.lanes[1] ? '' : '<p class="soft">' + tr('Traffic runs the way you draw it.') + '</p><p><button class="full" data-do="turnround" ' + (n < 2 ? 'disabled' : '') + '>' + tr('Turn the direction round') + '</button></p>'}
  <div class="row"><label for="paveLevel">${tr('Level')}</label>${pickOne('paveLevel', allLevels().map(v => [v, levelText(v)]), P.level)}</div><p class="soft">${tr('It makes a junction with every street on its own level that it crosses, and passes over or under all others. Its two ends can join a street on any level, also a bridge or a tunnel.')}</p>
  ${n > 1 ? `<p class="${P.why ? P.open ? 'soft' : 'worse' : P.cuts ? 'worse' : 'soft'}">${P.why ? esc(P.why) : `${tr('{0} long.', far(P.length))} ${P.cuts ? `${tr('This would cut into {0} {0|building|buildings}.', P.cuts)} ${tr('The simulator allows it, a real city might not.')}` : P.level ? '' : tr('It fits without touching a building.')}`}</p>${P.slope}` : ''}
  ${n > 1 && P.meets.some(m => m.end) ? `<label class="check"><input type="checkbox" id="carpark" ${P.park ? 'checked' : ''}>${tr('Car park at the end')}</label><p class="soft">${P.park ? tr('About half of the cars going to places within 150 m will use it. That share is an estimate.') : tr('The road just ends there. Only traffic to and from places along it uses it.')}</p>` : ''}
  <p><button class="main" data-do="finish" ${n < 2 || P.why ? 'disabled' : ''}>${P.id ? tr('Keep these changes') : tr('Build this road')}</button></p>
  <h3>${tr('Moving bends')}</h3><p class="soft">${tr('Drag a dot to move it. Drag the small dot between two others to make a new bend, or tap it to switch that bit between straight and curved. Tap a dot to choose it, then remove it with the menu on the map.')}</p>
  <button class="full" data-do="nopave">${tr('Cancel')}</button>`;
}

// ---- signs ----
// The sign pictures, for a box of 40 by 40. view.js draws the same signs on the map from them.
const SIGN = T.signs = {
  kmh: v => miles() && map.drive_side !== 'left' ? `<rect x="6" y="2" width="28" height="36" rx="3" fill="#fff" stroke="#14181c" stroke-width="2"/><text x="20" y="13" font-size="8" font-weight="800" text-anchor="middle" fill="#14181c">LIMIT</text><text x="20" y="32" font-size="18" font-weight="800" text-anchor="middle" fill="#14181c">${shown(v)}</text>` : `<circle cx="20" cy="20" r="16" fill="#fff" stroke="#d0142e" stroke-width="5"/><text x="20" y="26.5" font-size="${shown(v) > 99 ? 13 : 17}" font-weight="800" text-anchor="middle" fill="#14181c">${shown(v)}</text>`,
  bump: () => '<path d="M20 4L37 34H3z" fill="#fff" stroke="#d0142e" stroke-width="4.5" stroke-linejoin="round"/><path d="M10 29h4c2-7 10-7 12 0h4v2H10z" fill="#14181c"/>',
  walk: () => '<rect x="3" y="3" width="34" height="34" rx="4" fill="#1464b4" stroke="#fff" stroke-width="2"/><path d="M20 6L34 32H6z" fill="#fff"/><circle cx="20.5" cy="14.5" r="2.2" fill="#14181c"/><path d="M20 17.5l-.5 6-4 5M19.5 23l4 5.5M15.5 21.5l4.5-3.5 4 3.5" fill="none" stroke="#14181c" stroke-width="2" stroke-linecap="round"/>',
  lorry: () => '<circle cx="20" cy="20" r="16" fill="#fff" stroke="#d0142e" stroke-width="5"/><path d="M10 15h12v9H10zM23 18h4l3 3v3h-7z" fill="#14181c"/><circle cx="14" cy="25" r="2.2" fill="#14181c"/><circle cx="26" cy="25" r="2.2" fill="#14181c"/>',
  buses: () => '<circle cx="20" cy="20" r="18" fill="#1464b4" stroke="#fff" stroke-width="2"/><path d="M8 13h24v13H8z" fill="#fff"/><path d="M10 15h4v5h-4zM15.5 15h4v5h-4zM21 15h4v5h-4zM26.5 15H30v5h-3.5z" fill="#1464b4"/><circle cx="14" cy="27" r="2.6" fill="#fff"/><circle cx="26" cy="27" r="2.6" fill="#fff"/>',
  entry: () => '<circle cx="20" cy="20" r="18" fill="#d0142e" stroke="#fff" stroke-width="2"/><rect x="8" y="16" width="24" height="8" fill="#fff"/>',
  yield: () => '<path d="M4 7h32L20 35z" fill="#fff" stroke="#d0142e" stroke-width="5" stroke-linejoin="round"/>',
  stop: () => '<path d="M13 2h14l11 11v14L27 38H13L2 27V13z" fill="#c8201a" stroke="#fff" stroke-width="2"/><text x="20" y="25" font-size="12" font-weight="800" text-anchor="middle" fill="#fff">STOP</text>',
  main: () => '<path d="M20 2l18 18-18 18L2 20z" fill="#fff" stroke="#14181c" stroke-width="1.5"/><path d="M20 9l11 11-11 11L9 20z" fill="#f2b705"/>'};
// Where streets lie over each other, a click means the upper one.
const raised = (r, p, i) => r.level > 0 && T.project(p, net.lineOf(i)).d < (r.lanes[0] + r.lanes[1]) * T.LANE / 2 ? r.level * 50 : 0;
const linkText = () => sel?.road !== undefined ? tr('Click the car park or area that {0} leads into.', roadName(sel.road)) : tr('Click the road that leads into {0}.', placeName(sel));
const streetAt = (x, y) => { const p = view.world(x, y); let b = -1, d = Math.max(5, 10 / view.cam.z); level.roads.forEach((r, i) => { if (r.gone) return; const k = T.project(p, net.lineOf(i)).d - (r.lanes[0] + r.lanes[1]) * T.LANE / 2 - raised(r, p, i); if (k < d) { d = k; b = i; } }); return b; };
const roundLimits = () => (miles() ? [10, 20, 30, 40, 50, 60, 70].map(v => Math.round(v * MILE)) : [20, 30, 50, 70, 90, 100, 120]);
// Puts the chosen sign on the street under the pointer. The same sign again takes it away.
function putSign(x, y) {
  const {k, v} = brush, had = view.postAt(x, y); if (!k) return toast(tr('Choose a sign in the menu first.'));
  if (k === 'split') { const i = streetAt(x, y), q = i >= 0 && spotAt(i, view.world(x, y), 'bump'); if (!q) return; const P = level.roads[i].pts, p = T.sample(P, T.lengths(P), q.at); if (rebuilt(L => [...L, {id: newId(), type: 'split', pts: [p.map(v => Math.round(v * 10) / 10)]}])) { brush = null; ghost = null; choose({road: streetAt(x, y)}); toast(tr('Now these are two parts. Each has its own lanes and speed limit.')); } return; }
  if (had && (onRoad(k) ? had.kind === k : k === 'kmh' && !brush.whole && had.kind === 'limit')) return k === 'walk' ? choose({road: had.i, sub: 'post', post: had}) : k === 'bump' || Math.abs(shown(postOf(had)[1]) - shown(v)) < 1 ? unpost(had) : setPost(had, v);
  const i = streetAt(x, y); if (i < 0) return; const e = plan.roads[i] || {}, r = level.roads[i];
  if (onRoad(k) || k === 'kmh' && !brush.whole) { const q = spotAt(i, view.world(x, y)); return q ? putPost({...q, v}) : toast(tr('There is no room for it on this street.')); }
  if (k === 'kmh') { const like = w => Math.abs(shown(w) - shown(v)) < 1; if (!e.kmh && like(r.kmh) && !r.limits) return toast(tr('{0} has that limit already.', roadName(i))); return edit(p => { if (e.kmh && like(e.kmh)) delete road(p, i).kmh; else road(p, i).kmh = like(r.kmh) ? r.kmh : v; }); }
  if (k === 'lorry') return edit(p => { road(p, i).noLorry = !noLorry(i); });
  const w = view.world(x, y), ends = [r.a, r.b].map((n, j) => ({n, dir: j ? 0 : 1, d: T.dist(w, [level.nodes[n].x, level.nodes[n].y])})).filter(q => !level.nodes[q.n].gate && roadsAt(q.n).length > 2).sort((a, b) => a.d - b.d), q = ends[0];
  if (!q) return toast(tr('This street has no junction for that sign.')); if (kindOf(q.n) === 'free') return toast(tr('There is no junction any more, so this sign would change nothing there.')); if (kindOf(q.n) !== 'priority') return toast(tr('That junction has lights or a roundabout, so this sign would change nothing there.'));
  if (!net.along(i, q.dir).length) return toast(tr('No traffic comes to that junction from this street.'));
  edit(p => { const s = node(p, q.n); s.signs = {...s.signs}; if (s.signs[i] === k) delete s.signs[i]; else s.signs[i] = k; });
}
// Speed signs along a street, speed bumps and crossings stand at a place of their own. A post is {kind: 'limit', 'bump' or 'walk', i: street,
// d: direction of the sign, k: which one in postsAt}. mark: the chosen one. haul: the one being dragged, with at, where it is now, in
// metres from the start of the street (for a sign, the start in its direction). ghost: what the map shows before the click.
// lastCrossing: the kind of the crossing that was put up or changed last. The next one starts like that.
let mark = null, haul = null, ghost = null, lastCrossing = 'lights';
// onRoad: things that lie across the whole street. postsAt: all things of one kind on a street, those of the map and those of the plan, see postsAlong in sim.js.
// metresOf: where one stands.
const onRoad = k => k === 'bump' || k === 'walk', postsAt = ({kind, i, d}) => level.roads[i] ? T.postsAlong(level.roads[i], plan.roads[i], kind, d) : [], metresOf = (kind, q) => kind === 'bump' ? q : kind === 'walk' ? q.at : q[0];
const postOf = q => q && postsAt(q)[q.k]?.q;
// Changes the things of one kind on a street, in the copy p of the plan: takes some of postsAt away and adds others.
function setPosts(p, {kind, i, d}, away, add = []) {
  const e = road(p, i), f = kind + 's', own = away.filter(x => x.own >= 0).map(x => x.own), off = away.filter(x => x.own < 0).map(x => x.m);
  const list = [...((kind === 'limit' ? e.limits?.[d] : e[f]) || []).filter((_, k) => !own.includes(k)), ...add].sort((a, b) => metresOf(kind, a) - metresOf(kind, b));
  if (kind === 'limit') e.limits = {...e.limits, [d]: list}; else e[f] = list;
  if (off.length) { e.off = e.off || {}; if (kind === 'limit') e.off.limits = {...e.off.limits, [d]: [...(e.off.limits?.[d] || []), ...off]}; else e.off[f] = [...(e.off[f] || []), ...off]; }
}
const wayAlong = (i, d) => { const P = net.lineOf(i); return d === 1 ? P.slice().reverse() : P; };
// The part of a street, in metres, that lies between its junctions. null when it is closed or too short.
function openPart(i, d = 0) {
  const r = level.roads[i], L = T.lengths(r.pts).pop(), edge = e => { const p = net.roads.filter(x => x.id === i).sort((a, b) => (a.span?.[e] || 0) - (b.span?.[e] || 0))[0]; return p ? Math.max(3, p.trim[e] + (net.rings[e ? r.b : r.a]?.r || 0) + 1) : L; };
  const lo = edge(d), hi = L - edge(1 - d); return hi > lo ? [lo, hi] : null;
}
// The place on street i nearest to w. A sign goes to the side of the street where w is.
function spotAt(i, w, kind = onRoad(brush.k) ? brush.k : 'limit', d) {
  const r = level.roads[i], L = plan.roads[i]?.lanes || r.lanes, P = net.lineOf(i), c = T.lengths(P), s = T.project(w, P).s, p = T.sample(P, c, Math.min(s, c.at(-1) - 1)), e = T.unit(p, T.sample(P, c, Math.min(s, c.at(-1) - 1) + 1));
  if (onRoad(kind)) d = undefined; else d ??= !L[0] ? 1 : !L[1] ? 0 : ((w[1] - p[1]) * e[0] - (w[0] - p[0]) * e[1]) * net.side > (L[1] - L[0]) / 2 * T.LANE ? 0 : 1;
  let o = openPart(i, d); if (o && kind === 'walk') o = o[1] - o[0] < 10 ? null : [o[0] + 5, o[1] - 5]; return o && {kind, i, d, at: Math.round(T.clamp(d ? c.at(-1) - s : s, ...o))};
}
// Puts a sign, bump or crossing at its place. was: the one that it replaces, when it is moved. Two can't stand closer together than 8 m, crossings 15 m.
function putPost({kind, i, d, at, v}, was) {
  const e = plan.roads[i] || {}, flat = onRoad(kind), P = postsAt({kind, i, d}), list = P.filter((_, k) => !was || k !== was.k), apart = kind === 'walk' ? 15 : 8, here = () => postsAt({kind, i, d}).findIndex(x => Math.abs(x.m - at) < 1);
  if (!flat && !was && !list.some(x => Math.abs(x.m - at) < 8)) { const now = list.filter(x => x.m < at).at(-1)?.q[1] || e.kmh || level.roads[i].kmh; if (Math.abs(shown(now) - shown(v)) < 1) return toast(tr('The limit is {0} there already.', `${shown(v)} ${unit()}`)); }
  const away = P.filter((x, k) => was && k === was.k || Math.abs(x.m - at) < apart);
  if (!edit(p => setPosts(p, {kind, i, d}, away, [kind === 'walk' ? {...T.WALK, ...v, at} : flat ? at : [at, v]]))) return;
  if (kind === 'walk' && !was) return choose({road: i, sub: 'post', post: {kind, i, k: here()}});      // its times are the next thing to set
  if (!brush && was && (!sel || sel.road !== undefined)) { sel = {road: i}; sub = 'post'; mark = {kind, i, d, k: here()}; render(); }      // keep it chosen after a move
}
// Gives a speed sign another limit, or a crossing other times. One of the map makes way for one of the plan.
const setPost = (q, v) => { const x = postsAt(q)[q.k]; if (x) edit(p => setPosts(p, q, [x], [q.kind === 'walk' ? {...x.q, ...v} : [x.m, v]])); };
const unpost = q => { const x = postsAt(q)[q.k]; if (!x) return; if (mark) { mark = null; sub = null; } edit(p => setPosts(p, q, [x])); };
// What view.ghost draws for a sign or bump at a place: the thing itself and the stretch that the sign counts for.
function ghostOf({kind, i, d, at, v}, skip) {
  const r = level.roads[i]; if (!r) return null; const L = plan.roads[i]?.lanes || r.lanes, P = wayAlong(i, d), c = T.lengths(P), part = openPart(i, d); if (!part) return null;
  const p = T.sample(P, c, Math.min(at, c.at(-1) - 1)), e = T.unit(p, T.sample(P, c, Math.min(at, c.at(-1) - 1) + 1));
  if (kind === 'walk') { const w = net.walks.find(w => w.road.id === i && w.k === skip); if (w && Math.abs(w.at - at) < .5) return {walk: w}; }      // as wide as the street is there
  if (onRoad(kind)) return {[kind]: {p, d: e, w: (L[0] + L[1]) * T.LANE, kind: v?.kind}};
  const end = Math.min(part[1], ...postsAt({kind: 'limit', i, d}).filter((x, k) => k !== skip && x.m > at).map(x => x.m)), list = [], out = ((L[0] + L[1]) * T.LANE / 2 + 2) * net.side;
  for (let s = at; s < end; s += 4) list.push(T.sample(P, c, s)); list.push(T.sample(P, c, Math.max(end, at + .5)));
  return {v, p: [p[0] - e[1] * out, p[1] + e[0] * out], line: T.offsetLine(list, L[1 - d] / 2 * T.LANE * net.side), wide: L[d] * T.LANE};
}
// The ghost for this frame: what is being dragged, what the next click would put up, or what is chosen.
function ghostNow() {
  if (busy || !level) return null; if (haul) return moved > 5 ? ghostOf(haul, haul.k) : null; if (brush) return ghost && ghostOf(ghost);
  const q = sub === 'post' && sel?.road === mark?.i && postOf(mark); if (q === undefined || q === false || q === null) return null;
  const G = ghostOf({...mark, at: metresOf(mark.kind, q), v: q[1]}, mark.k), sign = G && !G.bump && !G.walk && view.signs.find(x => x.post && x.post.i === mark.i && x.post.d === mark.d && x.post.k === mark.k); if (sign) G.p = sign.p; return G;
}
// The kinds of crossing. short: on a button. hint: what the panel says before the click.
const CROSSINGS = {
  lights: {short: later('With lights'), title: later('Crossing with lights'), at: later('Crossing with lights, {0} from {1}'), icon: 'lights', hint: later('Vehicles stop only when somebody has pressed the button. You can set the times as soon as it is there.')},
  zebra: {short: later('Without lights'), title: later('Crossing without lights'), at: later('Crossing without lights, {0} from {1}'), icon: 'zebra', hint: later('Vehicles stop for everybody who wants to cross. You can set how many people come as soon as it is there.')},
  guard: {short: later('School guard'), title: later('School guard'), at: later('School guard, {0} from {1}'), icon: 'guard', hint: later('A person stops the vehicles so that children can cross, from 8:00 to 9:00 and from 15:00 to 15:30. You can set how often as soon as it is there.')}};
const crossing = w => CROSSINGS[w.kind || 'lights'], crossingAt = (w, m, i) => tr(crossing(w).at, far(m), endOf(i));      // the second: in a list, m metres along street i
const crossingSeg = (act, now) => seg(act, Object.entries(CROSSINGS).map(([k, x]) => [k, tr(x.short)]), now || 'lights');
// The signs and bumps of a street in the panel, each with a button to remove it.
function postsHtml(i) {
  const row = (text, more) => `<div class="row"><span>${text}</span><button data-do="unpost" ${more}>${tr('Remove')}</button></div>`, of = (kind, d) => postsAt({kind, i, d});
  return [0, 1].flatMap(d => of('limit', d).map(({m, q}, k) => row(tr('{0}: {1} after {2}', bound(i, d), `${shown(q[1])} ${unit()}`, far(m)), `data-kind="limit" data-d="${d}" data-k="${k}"`))).join('') + of('bump').map(({m}, k) => row(tr('Speed bump, {0} from {1}', far(m), endOf(i)), `data-kind="bump" data-k="${k}"`)).join('')
    + of('walk').map(({m, q}, k) => row(crossingAt(q, m, i), `data-kind="walk" data-k="${k}"`) + `<button class="full" data-do="walktimes" data-k="${k}">${tr('Change this crossing')}</button>`).join('')
    + '<button class="full" data-do="signs">' + tr('Put up a speed sign or a bump') + '</button><p><button class="full" data-do="newwalk">' + tr('Add a crossing') + '</button></p>';
}
// The choices for the times of a crossing, in seconds, see WALK in sim.js. A value from elsewhere is added to them.
const WALKS = {delay: [0, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60], green: [4, 6, 8, 10, 12, 15, 20, 30], rest: [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300], every: [5, 10, 20, 30, 60, 120, 300, 600]}; WALKS.school = WALKS.every;
// The panel of the chosen crossing.
function walkHtml(i) {
  const w = postOf(mark), pickWalk = (k, label, text) => `<div class="row"><label for="walk-${k}">${label}</label>${pickOne('walk-' + k, [...new Set([...WALKS[k], w[k]])].sort((a, b) => a - b).map(v => [v, text(v)]), w[k], `data-walk="${k}"`)}</div>`, sec = v => tr('{0} s', v), times = tr('School times are 8:00 to 9:00 and 15:00 to 15:30, on days when the schools are open. Among the times of day without a clock they are “{0}” and “{1}”.', tr(T.TIMES.morning.label), tr(T.TIMES.school.label)), often = v => v < 120 ? tr('every {0} s', v) : tr('every {0} min', v / 60);
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${tr(crossing(w).title)}</h2><p class="soft">${esc(roadName(i))}</p>${crossingSeg('walkkind', w.kind)}<p id="walkNow"></p>
  ${w.kind === 'guard' ? `<p class="soft">${tr('A person stops the vehicles so that children can cross. They are there only at school times.')} ${times}</p>
  <h3>${tr('How often they stop the traffic')}</h3>${pickWalk('rest', tr('At most once'), often)}<p class="soft">${tr('Children who come in between wait for the next stop. When no child waits, the traffic is not stopped.')}</p>${pickWalk('green', tr('Children start to cross for'), sec)}<p class="soft">${tr('Whoever is still on the street gets across before vehicles go again.')}</p>` : w.kind ? `<p class="soft">${tr('Vehicles stop for everybody who wants to cross, and drive on when their lane is free again. Where many people cross, long queues can form. Lights let people cross in groups.')}</p>` : `<h3>${tr('When somebody presses the button')}</h3>${pickWalk('delay', tr('Lights start to change after'), sec)}<p class="soft">${tr('Vehicles then get amber, and people get green {0} s later.', T.AMBER + 1)}</p>${pickWalk('green', tr('Green for people'), sec)}<p class="soft">${tr('Whoever is still on the street gets across before vehicles go again.')}</p>
  <h3>${tr('After that green')}</h3>${pickWalk('rest', tr('Shortest time to the next green'), sec)}<p class="soft">${tr('Who presses the button earlier has to wait for this time to pass.')}</p>`}
  <h3>${w.kind === 'guard' ? tr('Children') : tr('People')}</h3>${pickWalk('every', w.kind === 'guard' ? tr('A child comes') : tr('Somebody comes'), often)}<p class="soft">${tr('This is an average. It is a guess, so set it to what you know of the place.')}</p>
  ${w.kind === 'guard' ? '' : `<label><input type="checkbox" id="schoolwalk" ${w.school ? 'checked' : ''}> ${tr('School crossing')}</label>${w.school ? pickWalk('school', tr('At school times somebody comes'), often) : ''}<p class="soft">${tr('More people cross at school times, so vehicles have to stop more often.')} ${times}</p>`}
  <p class="soft">${tr('Drag the crossing on the map to move it.')}</p><div class="pair"><button data-do="unpost">${tr('Remove')}</button><button data-do="go" data-k="road" data-v="${i}">${tr('Show the street')}</button></div>`;
}
const NAMES = {bump: later('Speed bump'), walk: later('Crossing'), lorry: later('No lorries'), yield: later('Give way'), stop: later('Stop'), main: later('Main road')};
const brushHtml = () => brush.k === 'link' ? '<h2>' + tr('Link a road') + '</h2><p>' + linkText() + '</p><button class="full" data-do="nobrush">' + tr('Cancel') + '</button>' : brush.k === 'walk' ? '<h2>' + tr('Add a crossing') + '</h2><p>' + tr('Click the place on a street where people should cross.') + '</p>' + crossingSeg('newwalk', brush.v?.kind) + '<p class="soft">' + tr(crossing(brush.v || {}).hint) + '</p><button class="full" data-do="nobrush">' + tr('Cancel') + '</button>' : brush.k === 'split' ? '<h2>' + tr('Split a street') + '</h2><p>' + tr('Click the place where the street should become two parts.') + '</p><p class="soft">' + tr('Each part then has its own lanes, direction and speed limit, for example one more lane on one of them. Vehicles drive on from one part to the other without stopping.') + '</p><button class="full" data-do="nobrush">' + tr('Cancel') + '</button>' : `<h2>${tr('Put up signs')}</h2><p>${brush.k ? tr('Now click a street to put up this sign: <b>{0}</b>.', brush.k === 'kmh' ? `${shown(brush.v)} ${unit()}` : tr(NAMES[brush.k])) : tr('Choose a sign in the menu on the map, then click a street.')}</p><p class="soft">${tr('A speed sign stands on the side of the street you click, and counts from there to the next sign or junction. Choose “Whole street” to set both directions from one junction to the next. Vehicles slow down for a speed bump. “No lorries” counts for the whole street. Give way, stop and main road signs go to the nearest junction of that street. Drag a speed sign or a bump to move it. Click it with the same sign again to take it away.')}</p><button class="full" data-do="nobrush">${tr('Done')}</button>`;

// ---- the menu on the map ----
// A row of round buttons at the bottom of the map. It offers only what is possible with what is chosen now.
const ICON = {
  keys: 'M2 6h20v12H2zM6 10v.1M10 10v.1M14 10v.1M18 10v.1M7 14h10',
  edge: 'M12 3v18M22 8H4M8 4L4 8l4 4M2 16h18M16 12l4 4-4 4',
  hills: 'M2 19l6-10 4 6 3-5 7 9zM17 5h.1', road: 'M7 21L10 3M17 21L14 3M12 5v2M12 11v2M12 17v2', area: 'M5 8l8-4 7 7-5 9-9-3z', sign: 'M12 14v8M12 2a6 6 0 100 12 6 6 0 000-12zM9 8h6', eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z', done: 'M6 6l12 12M18 6L6 18', check: 'M5 13l5 5L20 7',
  free: 'M5 21V3M12 21V3M19 21c0-8-3-9-3-18', priority: 'M9 3v6H3M15 3v6h6M3 15h6v6M21 15h-6v6', zebra: 'M4 5v14M9.3 5v14M14.6 5v14M20 5v14', guard: 'M8 5a2 2 0 100 4 2 2 0 000-4zM4 21v-7a4 4 0 018 0v7M17 4a3 3 0 100 6 3 3 0 000-6zM17 10v11M12 14h5', lights: 'M8 2h8v20H8zM12 6v.1M12 12v.1M12 18v.1', mini: 'M12 10a2 2 0 100 4 2 2 0 000-4zM5 9a8 8 0 0113-2M19 15a8 8 0 01-13 2', ring: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9a3 3 0 100 6 3 3 0 000-6z', reset: 'M5 5v5h5M5 10a8 8 0 112 8', straight: 'M5 19L19 5', curve: 'M4 19C4 9 11 5 20 5',
  park: 'M8 21V4h5a4.5 4.5 0 010 9H8', bridge: 'M2 9h20M5 9v9M19 9v9M5 16c2-5 12-5 14 0', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', bends: 'M4 19l6-11 5 6 5-9M4 19h.1M10 8h.1M15 14h.1M20 5h.1', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', lanes: 'M5 3v18M19 3v18M12 4v3M12 10v4M12 17v3', both: 'M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4', arrow: 'M12 21V4M6 10l6-6 6 6', closed: 'M12 3a9 9 0 100 18 9 9 0 000-18zM6 6l12 12', flip: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', back: 'M15 5l-7 7 7 7',
  link: 'M10 14a4 4 0 010-6l3-3a4 4 0 016 6l-2 2M14 10a4 4 0 010 6l-3 3a4 4 0 01-6-6l2-2', split: 'M8 3v18M16 3v18M3 12h4M17 12h4M10 12h4', joined: 'M8 3v18M16 3v18M12 20V6M9.5 8.5L12 6l2.5 2.5', one: 'M12 21V4M6 10l6-6 6 6', two: 'M8 20V5M5 8l3-3 3 3M16 4v15M13 16l3 3 3-3', dual1: 'M8 20V5M5 8l3-3 3 3M16 20V5M13 8l3-3 3 3', dual2: 'M12 3v18M5 20V5M8 20V5M16 4v15M19 4v15', highway: 'M3 21L8 3M21 21L16 3M11 21V3M13 21V3'};
// Pictures for what a drawn area can be. asis: no kind, own: a kind the person made.
const PLACE = {
  asis: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', home: 'M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6', work: 'M5 21V4h9v17M14 10h5v11M3 21h18M8 8h3M8 12h3M8 16h3', school: 'M2 9l10-5 10 5-10 5zM6 11v5c2 3 10 3 12 0v-5M22 9v6',
  shop: 'M2 4h3l3 11h10l3-8H6M9 19.5v.1M17 19.5v.1', fast: 'M4 10c0-7 16-7 16 0zM3 14h18M5 18h14c0 2-1 3-3 3H8c-2 0-3-1-3-3z', eat: 'M7 3v18M4 3v5c0 4 6 4 6 0V3M17 21V3c-4 2-4 9 0 11', pub: 'M5 6h11v15H5zM16 9h4v8h-4M9 10v7M12 10v7',
  hospital: 'M12 4v16M4 12h16', parking: 'M8 21V4h5a4.5 4.5 0 010 9H8', general: 'M8 21V4h5a4.5 4.5 0 010 9H8', airport: 'M12 2v20M12 9L3 15M12 9l9 6M12 19l-4 3M12 19l4 3', rail: 'M6 4h12v12H6zM6 10h12M9 13.5v.1M15 13.5v.1M8 16l-3 5M16 16l3 5', own: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z'};
T.pictures = PLACE; let menuWas = '';
// Keys for the buttons of the menu. Without a choice of their own they have the numbers 1 to 9 and 0, in the order in which they stand.
// ownKeys: the keys that the person chose, {button: key}, the same wherever that button shows. menuKeys: the keys of the buttons that show now, in order. menuIds: their names, without those that only close the menu.
// keying: set while keys are being changed. {list: the buttons it began with, id: the button that waits for its key}.
const ownKeys = Object.fromEntries(Object.entries(store.get('ctl-keys') || {}).filter(([, k]) => typeof k === 'string' && k.length === 1)), DIGITS = '1234567890';
let menuKeys = [], menuIds = [], keying = null;
// The key of each button in L. Who loses its number to another button gets the number that this one had, so the two swap.
function keysFor(L) {
  const K = L.map(b => b.quit ? 'Escape' : undefined), taken = new Set(), free = [], lost = [];
  L.forEach((b, k) => { const own = ownKeys[b.id]; if (!b.quit && own && !taken.has(own)) { K[k] = own; taken.add(own); } });
  L.map((_, k) => k).filter(k => !L[k].quit).slice(0, DIGITS.length).forEach((k, at) => { const d = DIGITS[at]; if (K[k]) { if (!taken.has(d)) free.push(d); } else if (taken.has(d)) lost.push(k); else K[k] = d; });
  for (const k of lost) K[k] = free.shift();
  return K;
}
// The key that was pressed, as it is kept. French keyboards have the numbers on Shift, so there the place of the key counts.
const keyOf = e => e.key.length !== 1 ? e.key : /\d/.test(e.key) ? e.key : !e.shiftKey && /^Digit\d$/.test(e.code) ? e.code.at(-1) : e.key.toLowerCase();
const keyName = k => k === 'Escape' ? tr('Esc') : k.toUpperCase().length === 1 ? k.toUpperCase() : k;
// A key pressed while keys are being changed. True if it was for that.
function keyPressed(e) {
  if (e.key === 'Escape') { keying = null; menu(); return true; }
  const k = keyOf(e), id = keying.id; if (!id || k.length !== 1 || k === ' ') return false;
  if ('+-='.includes(k)) { toast(tr('This key zooms the map. Choose another one.')); return true; }
  for (const x of keying.list) if (ownKeys[x] === k) delete ownKeys[x];
  ownKeys[id] = k; store.set('ctl-keys', ownKeys); keying.id = null; menu(); return true;
}
function menu() {
  const box = $('menu'), svg = (k, turn) => `<svg viewBox="0 0 24 24"${turn === undefined ? '' : ` style="rotate:${Math.round(turn)}deg"`}><path d="${ICON[k] || PLACE[k]}"/></svg>`;
  // One button. id: its name for ownKeys, which has to stay the same when its value changes. quit: Esc does the same, except at a sign, where Esc only goes one step back.
  const dot = (act, icon, label, o = {}) => ({id: o.id || act + (o.v === undefined ? '' : ':' + o.v), quit: ['back', 'nobrush', 'nopen', 'nopave', 'keysdone'].includes(act) && sub !== 'post' || act === 'sub' && o.v === '',
    html(key, change) {
      const [todo, v, on] = change ? ['keyfor', esc(this.id), this.id === keying.id] : [act, o.v, o.on];
      return `<button data-do="${todo}" ${v === undefined ? '' : `data-v="${v}"`} ${o.more || ''} ${on === undefined ? '' : `aria-pressed="${!!on}"`} ${key && !change ? `aria-keyshortcuts="${esc(key)}"` : ''} ${o.off && !change ? 'disabled' : ''} class="${o.cls || ''}"><i>${o.sign ? `<svg viewBox="0 0 40 40">${icon}</svg>` : svg(icon, o.turn)}</i>${label}${key ? `<kbd aria-hidden="true">${esc(keyName(key))}</kbd>` : ''}</button>`;
    }});
  const speed = (act, now) => roundLimits().map(v => dot(act, SIGN.kmh(v), unit(), {v, sign: true, cls: 'sign', on: now !== undefined && Math.abs(shown(now) - shown(v)) < 1, more: `aria-label="${tr('Speed limit {0}', `${shown(v)} ${unit()}`)}"`}));
  // One dot for everything an area can be, in the colour it gets on the map.
  const kindDots = now => [['', tr('As on the map'), 'asis'], ...Object.entries(T.KINDS).map(([k, x]) => [k, tr(x.name), k]), ...Object.entries(plan.kinds || {}).map(([k, x]) => [k, esc(named(x.name)), 'own'])].map(([v, label, k]) => dot('areakind', k, `<span>${label}</span>`, {v, on: v === (now || ''), cls: 'place', more: T.WHY[k] ? `style="--place:${T.WHY[k].color}"` : ''}));
  const lotDots = now => Object.entries(T.LOTS).map(([k, x]) => dot('lotuse', k, `<span>${tr(x.label)}</span>`, {v: k, on: k === now, cls: 'place', more: `style="--place:${T.WHY[x.why].color}"`}));
  let title = '', L = [], long = false;              // long: many buttons. A phone scrolls them sideways and keeps the last one in sight
  if (!sim || busy || screen !== 'home') L = [];
  else if (pave && !pave.type) { title = tr('What kind of road?'); L = [...Object.keys(T.BUILD).map(k => dot('type', k, {one: tr('One-way'), two: tr('Two-way'), dual1: tr('Dual, one way'), dual2: tr('Dual, both ways'), highway: tr('Highway')}[k], {v: k})), dot('nopave', 'done', tr('Cancel'))]; }
  else if (pave) {
    const n = pave.pts.length, whole = !pave.open && n > 1, all = k => whole ? pave.pts.slice(1).every(p => !!p[2] === !!k) : !!pave.bend === !!k; title = !pave.open && pave.why || (pave.move ? `${named(pave.name)}, ${far(pave.length)}` : `${tr(T.BUILD[pave.type].label)}${n > 1 ? ', ' + far(pave.length) : ''}. ${tr('Level')} ${levelText(pave.level || 0)}`);
    if (pave.move) L = [dot('bend', 'straight', tr('Straight'), {v: 0, on: all(0)}), dot('bend', 'curve', tr('Curved'), {v: 1, on: all(1)}), ...(pave.pick > 0 && pave.pick < n - 1 ? [dot('unbend', 'bin', tr('Remove this bend'))] : []), ...(pave.steps.length > 1 ? [dot('unpave', 'undo', tr('One step back'))] : []), dot('nopave', 'done', tr('Cancel')), dot('finish', 'check', tr('Keep'), {off: !!pave.why, cls: 'ok'})];
    else L = [dot('bend', 'straight', tr('Straight'), {v: 0, on: all(0)}), dot('bend', 'curve', tr('Curved'), {v: 1, on: all(1)}), dot('pavelevel', 'plus', tr('Higher'), {v: 1, off: pave.level >= T.LEVELS}), dot('pavelevel', 'minus', tr('Lower'), {v: -1, off: pave.level <= -T.LEVELS}), ...(whole ? [dot('further', 'plus', tr('Go on drawing'))] : []), ...(pave.pick !== null && n > 2 ? [dot('unbend', 'bin', tr('Remove this bend'))] : []), ...(n && pave.open ? [dot('unpave', 'undo', tr('Last dot back'))] : []), ...(T.BUILD[pave.type].lanes[1] || n < 2 ? [] : [dot('turnround', 'flip', tr('Turn round'))]), ...(pave.meets?.some(m => m.end) ? [dot('carpark', 'park', tr('Car park at the end'), {on: !!pave.park})] : []), dot('nopave', 'done', tr('Cancel')), ...(n > 1 ? [dot('finish', 'check', pave.id ? tr('Keep') : tr('Build'), {off: !!pave.why, cls: 'ok'})] : [])];
  } else if (brush?.k === 'link') { title = linkText(); L = [dot('nobrush', 'done', tr('Cancel'))]; }
  else if (brush?.k === 'split') { title = tr('Click where the street should be split'); L = [dot('nobrush', 'done', tr('Cancel'))]; }
  else if (brush?.k === 'walk') { title = tr('Click where people should cross'); L = [...Object.entries(CROSSINGS).map(([k, x]) => dot('newwalk', x.icon, tr(x.short), {v: k, on: k === (brush.v?.kind || 'lights')})), dot('nobrush', 'done', tr('Cancel'))]; }
  else if (brush) { title = brush.k ? tr('Click a street to put up this sign') : tr('Choose a sign'); L = [...speed('sign', brush.k === 'kmh' ? brush.v : undefined), ...(brush.k === 'kmh' ? [dot('whole', 'lanes', tr('Whole street'), {on: !!brush.whole})] : []), ...Object.keys(NAMES).map(k => dot('sign', SIGN[k](), tr(NAMES[k]), {v: k, sign: true, cls: 'sign', on: brush.k === k})), dot('nobrush', 'done', tr('Done'))]; }
  else if (pen && !pen.pts.length) { long = true; title = tr('Draw an area'); L = [...kindDots(pen.kind), dot('nopen', 'done', tr('Cancel'))]; }
  else if (pen) { title = T.KINDS[pen.kind] ? tr(T.KINDS[pen.kind].name) : named(plan.kinds?.[pen.kind]?.name) || tr('Draw an area'); L = [...(pen.pts.length ? [dot('unpen', 'undo', tr('Last corner back'))] : []), dot('nopen', 'done', tr('Cancel')), ...(pen.pts.length > 2 ? [dot('shut', 'check', tr('Close outline'), {cls: 'ok'})] : [])]; }
  else if (sel?.lot !== undefined) { const o = level.parking[sel.lot]; title = o.name || tr('Car park'); long = true; L = [...lotDots(lotNow(sel.lot).use), dot('link', 'link', tr('Link a road')), ...(lotSet(sel.lot) ? [dot('lotback', 'reset', tr('As on the map'))] : []), dot('back', 'done', tr('Done'))]; }
  else if (sel?.area !== undefined && T.KINDS[plan.areas[sel.area].kind]?.lot && sub !== 'kinds') {      // the types of car park, and a way back to everything else it can be
    const a = plan.areas[sel.area]; long = true; title = named(a.name);
    L = [...lotDots(a.use || 'general'), dot('link', 'link', tr('Link a road')), dot('sub', 'area', tr('Not a car park'), {v: 'kinds'}), dot('noarea', 'bin', tr('Delete')), dot('back', 'done', tr('Done'))];
  }
  else if (sel?.area !== undefined) { const a = plan.areas[sel.area]; long = true; title = named(a.name); L = [...kindDots(a.kind), dot('areakind', 'plus', tr('New kind'), {v: 'new'}), dot('link', 'link', tr('Link a road')), dot('noarea', 'bin', tr('Delete')), dot('back', 'done', tr('Done'))]; }
  else if (sel?.car) { title = tr(T.TYPES[sel.car.type].name); L = [dot('back', 'done', tr('Done'))]; }
  else if (sel?.node !== undefined) {
    const n = sel.node, few = roadsAt(n).length < 3, now = shapeOf(n); title = nodeName(n);
    L = [['priority', tr('Crossroads')], ['mini', tr('Mini round­about'), few], ['ring', tr('Round­about'), few], ['free', tr('No junction')]].map(([k, l, off]) => dot('kind', k, l, {v: k, on: now === k, off}));
    if (now !== 'free') L.push(dot('lights', 'lights', tr('Lights'), {on: hasLights(n)}));      // goes with each of the types
    if (plan.nodes[n]) L.push(dot('reset', 'reset', n < map.nodes.length ? tr('As today') : tr('As drawn'))); L.push(dot('back', 'done', tr('Done')));
  } else if (sel?.road !== undefined) {
    const i = sel.road, r = level.roads[i], e = plan.roads[i] || {}, W = e.lanes || r.lanes, edge = level.nodes[r.a].gate || level.nodes[r.b].gate, p = r.pts, turn = d => { const a = d ? p.at(-1) : p[0], b = d ? p[0] : p.at(-1); return Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI; }; title = roadName(i);
    const back = dot('sub', 'back', tr('Back'), {v: ''}), now = !W[0] && !W[1] ? 'closed' : !W[1] ? 0 : !W[0] ? 1 : 'both';
    if (sub === 'post' && postOf(mark)) { const one = mark.kind === 'limit'; title = one ? tr('Speed sign, {0}', boundLow(i, mark.d)) : tr(NAMES[mark.kind]); L = [...(one ? speed('repost', postOf(mark)[1]) : []), dot('unpost', 'bin', tr('Remove')), dot('back', 'done', tr('Done'))]; }
    else if (sub === 'edge' && edgesAt(i).length) {
      const all = edgesAt(i), some = E => all.length > 1 ? ` (${tr(outward(E))})` : ''; title = all.map(E => `${all.length > 1 ? tr(WAYS[outward(E)].edge) + ': ' : ''}${edgeText(E, edgeSet(E))}`).join('. ');
      const say = {in: [tr('Coming in, less'), tr('Coming in, more')], out: [tr('Leaving, less'), tr('Leaving, more')]};
      L = [...all.flatMap(E => ['in', 'out'].filter(w => w === 'in' ? E.comes : E.goes).flatMap(w => [-1, 1].map(d => dot('edgestep', d < 0 ? 'minus' : 'plus', say[w][d < 0 ? 0 : 1] + some(E), {v: d, id: `edgestep:${all.indexOf(E)}${w}${d}`, more: `data-edge="${edges.indexOf(E)}" data-way="${w}"`, off: edgeSet(E)[w] === (d < 0 ? 0 : STEPS.at(-1))})))), back];
    } else if (sub === 'kmh') L = [...speed('limit', e.kmh || r.kmh), back];
    else if (sub === 'way') L = [dot('way', 'both', tr('Both ways'), {v: 'both', on: now === 'both', turn: turn(0)}), ...[0, 1].map(d => dot('way', 'arrow', bound(i, d), {v: d, on: now === d, turn: turn(d)})), dot('way', 'closed', tr('Closed'), {v: 'closed', on: now === 'closed'}), ...[0, 1].filter(d => W[d]).map(d => dot('onlybus', SIGN.buses(), tr('Only buses {0}', boundLow(i, d)), {v: d, sign: true, cls: 'sign', on: !!onlyOf(i)[d]})), back];
    else if (sub === 'level') { const v = r.level || 0; title = levelText(v); L = [dot('level', 'plus', tr('Higher'), {v: v + 1, id: 'level:up', off: v >= T.LEVELS}), dot('level', 'minus', tr('Lower'), {v: v - 1, id: 'level:down', off: v <= -T.LEVELS}), back]; }
    else if (inLoop()) { title = loopName(inLoop()); L = [dot('shareexits', 'ring', tr('Share the exits')), back]; }
    else if (sub === 'lanes') L = [...[0, 1].filter(d => W[d]).flatMap(d => [dot('lanes', 'minus', tr('{0}, one fewer', bound(i, d)), {v: -1, id: `lanes:${d}-`, more: `data-d="${d}"`, off: W[d] < 2}), dot('lanes', 'plus', tr('{0}, one more', bound(i, d)), {v: 1, id: `lanes:${d}+`, more: `data-d="${d}"`, off: W[d] > 4})]), back];
    else L = [dot('sub', SIGN.kmh(e.kmh || r.kmh), tr('Speed limit'), {v: 'kmh', sign: true, cls: 'sign'}), ...(edge ? [] : [dot('sub', 'both', tr('Direction'), {v: 'way', turn: turn(0)})]), ...(W[0] + W[1] ? [dot('sub', 'lanes', tr('Lanes'), {v: 'lanes'})] : []), dot('nolorry', SIGN.lorry(), tr('No lorries'), {sign: true, cls: 'sign', on: noLorry(i)}), dot('link', 'link', tr('Link a road')), ...(edgesAt(i).length ? [dot('sub', 'edge', tr('Traffic from outside'), {v: 'edge'})] : []), ...(W[0] + W[1] ? [dot('newwalk', SIGN.walk(), tr('Crossing'), {sign: true, cls: 'sign'})] : []), dot('sub', 'bridge', tr('Level'), {v: 'level'}), ...(loopOf(i) ? [dot('openround', 'ring', tr('Round­about'), {v: i, id: 'openround'})] : []), dot('split', 'split', tr('Split street')), ...splitsOf(i).map(([id, way]) => dot('unsplit', 'joined', tr(WAYS[way].short), {v: id, id: 'unsplit:' + way})), ...(r.built ? [dot('bends', 'bends', tr('Move bends')), dot('noroad', 'bin', tr('Remove road'))] : loopOf(i) ? [] : [dot('bends', 'bends', tr('Bend or move')), ...(r.moved ? [dot('unmove', 'reset', tr('Old line'))] : [])]), ...(r.built && !partOf(i) ? [] : [dot('wipe', 'bin', partOf(i) ? tr('Delete part') : tr('Delete street'))]), ...(plan.roads[i] ? [dot('reset', 'reset', r.built ? tr('As drawn') : tr('As today'))] : []), dot('back', 'done', tr('Done'))];
  } else { if (broken) title = tr('There is a gap in the streets.'); L = [dot('newroad', 'road', tr('New road')), dot('signs', 'sign', tr('Put up signs')), dot('newwalk', SIGN.walk(), tr('Crossing'), {sign: true, cls: 'sign'}), dot('draw', 'area', tr('Draw an area')), dot('eye', 'eye', opt.signs === false ? tr('Show signs') : tr('Hide signs')), ...(hills ? [dot('hills', 'hills', opt.hills === false ? tr('Show hills') : tr('Hide hills'))] : [])]; }
  const list = L.filter(b => !b.quit).map(b => b.id), K = keysFor(L); if (keying && keying.list.join() !== list.join()) keying = null;      // something else was chosen meanwhile
  let H = L.map((b, k) => b.html(K[k]));
  if (keying) {
    title = keying.id ? tr('Now press the new key for this button') : tr('Choose a button to give it another key'); H = L.flatMap((b, k) => b.quit ? [] : [b.html(K[k], true)]);
    H.push(dot('keysback', 'reset', tr('Numbers again'), {off: !list.some(id => ownKeys[id])}).html(), dot('keysdone', 'check', tr('Done'), {cls: 'ok'}).html('Escape'));
  }
  menuKeys = keying ? [] : K; menuIds = list; const change = tr('Change the keys of these buttons');
  const html = L.length ? `${title ? `<p>${esc(title)}</p>` : ''}<div${long ? ' class="long"' : ''}>${H.join('')}</div>${keying || !list.length ? '' : `<button class="keys" data-do="keys" title="${change}" aria-label="${change}">${svg('keys')}</button>`}` : '';
  if (html === menuWas) return; menuWas = html; box.classList.toggle('bare', !title);
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement), along = long && box.querySelector('.long')?.scrollLeft; box.innerHTML = html; if (along) box.querySelector('.long').scrollLeft = along; box.hidden = !html; if (at >= 0) box.querySelectorAll('button')[at]?.focus({preventScroll: true});
}
let linesFor = [];
// What the buttons for roads, signs and the menu do. They join the list in press().
const paving = (b, v, i) => ({
  newroad: newRoad, type: () => setType(v), nopave: () => { pave = null; render(); }, finish, unpave, unbend, bends: () => reshape(i), unmove: () => { const ids = level.roads[i].moved || [], k = level.roads[i].root ?? i; if (rebuilt(L => L.filter(x => !ids.includes(x.id)), null, true)) { choose({road: k}); toast(tr('The street has its old line again.') + (broken ? ' ' + broken : '')); } }, noroad: () => { const id = level.roads[i].built; if (rebuilt(L => L.filter(x => x.id !== id))) { sel = null; render(); toast(tr('The road is gone. Undo brings it back.')); } },
  bend: () => { pave.bend = +v; if (!pave.open) pave.pts = pave.pts.map((p, k) => +v && k ? [p[0], p[1], 1] : p.slice(0, 2)); if (!pave.open && +v && pave.pts.length < 3) toast(tr('Drag the small dot sideways to bend this road.')); paved(); },
  wipe: () => wipe(i),
  link: () => { sub = null; brush = {k: 'link'}; hover = ghost = null; render(); }, unlink: () => linkRoad(sel, +v),
  split: () => { choose(null); brush = {k: 'split'}; render(); },
  unsplit: () => { const at = splitSides(+v)[0], m = at !== undefined && T.sample(level.roads[at].pts, T.lengths(level.roads[at].pts), 1); if (rebuilt(L => L.filter(x => x.id !== +v))) { choose(m ? {road: streetAt(...view.screen(m))} : null); toast(tr('The parts are one street again, with the lanes of the longer part.')); } },
  level: () => setLevel(i, +v), pavelevel: () => { pave.level = T.clamp((pave.level || 0) + +v, -T.LEVELS, T.LEVELS); paved(); },
  carpark: () => { pave.park = !pave.park; paved(); },
  further: () => { pave.open = true; pave.pick = null; render(); },
  turnround: () => { const P = pave.pts, flags = P.slice(1).map(p => p[2]).reverse(); pave.pts = P.slice().reverse().map((p, k) => [p[0], p[1], ...(k && flags[k - 1] ? [1] : [])]); paved(); },
  newwalk: () => { const kind = lastCrossing = Object.hasOwn(CROSSINGS, v) ? v : lastCrossing; choose(null); brush = {k: 'walk', v: kind === 'lights' ? undefined : {kind, ...(kind === 'guard' ? T.GUARD : {})}}; ghost = null; render(); },
  walkkind: () => { const was = postOf(mark)?.kind, kind = v === 'lights' ? undefined : v; if (was === kind) return; lastCrossing = v; setPost(mark, {...(v === 'guard' ? {...T.GUARD, school: undefined} : was === 'guard' ? T.WALK : {}), kind}); }, walktimes: () => { mark = {kind: 'walk', i, k: +b.dataset.k}; sub = 'post'; panel.scrollTop = 0; render(); },
  keys: () => { keying = {id: null, list: menuIds}; menu(); }, keyfor: () => { keying.id = keying.id === v ? null : v; menu(); }, keysdone: () => { keying = null; menu(); },
  keysback: () => { for (const id of keying.list) delete ownKeys[id]; store.set('ctl-keys', ownKeys); keying.id = null; menu(); },
  signs: () => { choose(null); brush = {}; if (opt.signs === false) { opt.signs = true; saveOpt(); } render(); }, sign: () => { if (v === 'walk') return paving(b, v, i).newwalk(); brush = isNaN(v) ? {k: v} : {k: 'kmh', v: +v, whole: brush?.whole}; render(); }, whole: () => { brush.whole = !brush.whole; ghost = null; render(); },
  repost: () => setPost(mark, +v), unpost: () => unpost(b.dataset.kind ? {kind: b.dataset.kind, i, d: +b.dataset.d, k: +b.dataset.k} : mark), nobrush: () => { brush = null; render(); }, hills: () => { opt.hills = view.hilly = opt.hills === false; view.dirty = true; saveOpt(); render(); }, eye: () => { opt.signs = opt.signs === false; saveOpt(); render(); },
  sub: () => { sub = v || null; render(); }, limit: () => edit(p => { road(p, i).kmh = +v; }), way: () => setDirs(i, v), onlybus: () => setOnly(i, +v, !onlyOf(i)[v]), nolorry: () => edit(p => { road(p, i).noLorry = !noLorry(i); })});

// ---- drawing lane connections on the map ----
const DYES = ['#ff5a5f', '#ffb400', '#3ddc84', '#35b8ff', '#c77dff', '#ff8fd0', '#b8e04a', '#ff8a3d', '#4fe0d0', '#93a2ff', '#ffe066', '#e58a72'];
function lay() {                                // the dots and lines at the chosen junction
  const n = sel?.node, N = draft ? draft.net : net;
  if (inLoop() && !busy) {
    const g = inLoop(); if (joins && joins.net === N && joins.node === g.key) return;
    const from = [], to = []; for (const {link: l} of loopArms(g)) if (l) l.lanes.forEach((k, i) => from.push({l, i, enters: true, goes: goesOf(l, i), p: T.sample(k.pts, k.cum, k.len - 1.6), color: DYES[from.length % DYES.length], fixed: !!l.fixed[i]}));
    for (const {out: b} of loopArms(g)) if (b) { const k = b.lanes[b.n >> 1]; to.push({b, j: b.n >> 1, p: T.sample(k.pts, k.cum, Math.min(8, k.len / 2))}); }
    joins = {node: g.key, net: N, fits: leads, way: (f, x) => roundWay(N, f, x), from, to, pads: [], pull: null, hold: null, active: null, over: null, hover: null, at: null}; return;
  }
  if (n === undefined || busy) { joins = null; return; }
  if (joins && joins.net === N && joins.node === n) return;
  const from = [], to = [], pads = [], ring = kindOf(n) === 'ring';
  for (const a of approaches(n)) {
    const key = 'r' + a.i, l = N.along(a.i, a.dir).at(-1), b = N.byKey.get(key + (a.dir ? '>' : '<'));
    // One + at the kerb for each direction. A lane beside the middle of the street looks the same on the map, so it only has a handle once it is there. The panel can add it.
    for (const out of [false, true]) {
      const dir = out ? 1 - a.dir : a.dir, all = N.along(a.i, dir), end = all.at(out ? 0 : -1), [lo, hi] = roomFor(a.i, dir, out); if (!end || hi < lo) continue;
      for (const side of ['kerb', 'mid']) {
        const has = extraOf(a.i, dir, side, out); if (!has && side === 'mid') continue;
        const at = has && all[out ? 'findLast' : 'find'](x => x.ext[out ? 'after' : 'before']?.[side]) || end, k = side === 'kerb' ? at.lanes[0] : at.lanes[at.n - 1], back = has ? Math.min(1.5, k.len / 2) : Math.min(7, k.len / 2), s = !has === out ? back : Math.max(k.len - back - 1, 0);      // back: metres from the end of the lane where the handle is
        const p = T.sample(k.pts, k.cum, s), q = T.sample(k.pts, k.cum, s + 1), d = T.unit(p, q), aside = has ? 0 : T.LANE * N.side;
        pads.push({i: a.i, dir, side, out, has, lo, hi, d, w: (at.road.lanes[0] + at.road.lanes[1]) / 2, half: (at.n - at.road.lanes[1 - dir]) / 2, p: [p[0] - d[1] * aside, p[1] + d[0] * aside]});
      }
    }
    if (ring && !N.rings[n] || kindOf(n) === 'free') continue;
    if (l) l.lanes.forEach((k, i) => from.push({l, i, enters: ring, goes: goesOf(l, i), p: T.sample(k.pts, k.cum, k.len - 1.6), color: DYES[from.length % DYES.length], fixed: !!l.fixed[i]}));
    if (b) b.lanes.forEach((k, j) => to.push({b, j, p: T.sample(k.pts, k.cum, 1.6)}));
  }
  if (ring && N.rings[n]?.links[0].n > 1) for (const l of N.rings[n].links) l.lanes.forEach((k, i) => {   // the stretches of the roundabout itself
    from.push({l, i, p: T.sample(k.pts, k.cum, k.len - Math.min(1, k.len / 4)), color: DYES[from.length % DYES.length], fixed: !!l.fixed[i]});
    to.push({b: l, j: i, p: T.sample(k.pts, k.cum, Math.min(1, k.len / 4))});
  });
  joins = {node: n, net: N, fits: leads, way: (f, x) => roundWay(N, f, x), from, to, pads, pull: null, hold: null, active: null, over: null, hover: null, at: null};
}
// May lane f be sent to ring t? Lanes that enter a roundabout can go to a lane inside it, and to every exit.
const leads = (f, t) => f.enters && t.b.road.ring === undefined || t.b.road !== f.l.road && t.b.from === f.l.to;
// The line from lane f round the roundabout to exit x, in the lanes that vehicles use, or null when it does not get there.
function roundWay(N, f, x) {
  let l = f.l, i = f.i, o = N.onward(l); const pts = [], R = N.lanesFor(x);
  for (let k = 0; o && k < 60; k++) {
    const can = (l.joins.get(o)?.[i] || []).filter(j => R.get(o)?.[j]); if (!can.length) return null;
    const own = N.keepLane(l, i, o), j = can.includes(own) ? own : can[0];
    pts.push(...N.turn(l, i, o, j).pts, ...o.lanes[j].pts); l = o; i = j;
    if (l.out.includes(x)) { const to = l.joins.get(x)[i]; if (to.length) return {pts: [...pts, ...N.turn(l, i, x, to[0]).pts]}; }
    o = N.onward(l);
  }
  return null;
}
function stretch(w, less = pull.less) {                             // the pointer is at w: how long would the lane be?
  const q = pull.pad, P = wayAlong(q.i, q.dir), c = T.lengths(P), L = c[c.length - 1]; let best = 1e9, s = L;
  for (let i = 1; i < P.length; i++) { const x = P[i][0] - P[i - 1][0], y = P[i][1] - P[i - 1][1], k = T.clamp(((w[0] - P[i - 1][0]) * x + (w[1] - P[i - 1][1]) * y) / (x * x + y * y || 1), 0, 1), d = Math.hypot(w[0] - P[i - 1][0] - x * k, w[1] - P[i - 1][1] - y * k); if (d < best) { best = d; s = c[i - 1] + k * (c[i] - c[i - 1]); } }
  const mouth = mouthOf(q.i, q.dir, q.out), raw = q.out ? s : L - s; pull.at = w;
  pull.len = raw < mouth + 6 ? 0 : T.clamp(raw, q.lo, q.hi);
  pull.less = !!less; const there = q.has > 0 || !q.has && less;    // is the lane part of the street now?
  const far = pull.len || q.lo, line = [0, .25, .5, .75, 1].map(k => T.sample(P, c, q.out ? mouth + (far - mouth) * k : L - far + (far - mouth) * k));
  pull.ghost = T.offsetLine(line, (q.side === 'kerb' ? q.w + (there ? -.5 : .5) : -q.half + (there ? .5 : 0)) * T.LANE * net.side); pull.tip = pull.ghost[q.out ? 4 : 0];
  pull.text = pull.len ? tr(q.out ? less ? later('One lane fewer going out, {0} m') : later('One lane more going out, {0} m') : less ? later('One lane fewer coming in, {0} m') : later('One lane more coming in, {0} m'), Math.round(pull.len - mouth)) : q.has ? tr('As it was') : tr('Drag along the street');
}
// The closest item of a list, if it is close enough to grab.
const near = (list, p) => { let best = null, d = Math.max(1.7, 17 / view.cam.z); for (const x of list) { const k = T.dist(x.p, p); if (k < d) { d = k; best = x; } } return best; };
// The dot at p, unless a lane is chosen already and a ring it can go to is closer.
const dotAt = p => { const s = near(joins.from, p), t = armed && near(joins.to.filter(t => leads(armed, t)), p); return s && t && T.dist(t.p, p) < T.dist(s.p, p) ? null : s; };
// Connects lane f with lane t, or removes that line if it is there. A result that breaks the traffic becomes a draft.
function link(f, t) {
  if (f.enters && t.b.road.ring === undefined) { const {l, i} = f; flipExit(l, i, t.b.road.id); lay(); if (armed && joins) joins.active = armed; return; }
  if (t.b.road === f.l.road) return toast(tr('A lane can’t turn straight back into its own street.'));
  const p = clone(draft ? draft.plan : plan), round = f.l.road.ring !== undefined && f.l.road.id < 0, e = round ? node(p, f.l.road.ring) : road(p, f.l.road.id), at = round ? f.l.road.arm : f.l.dir, ref = t.b.key + ':' + t.j;
  e.joins = e.joins || {}; const J = e.joins[at] = e.joins[at] || {}, had = f.fixed ? J[f.i] || [] : [];
  J[f.i] = had.includes(ref) ? had.filter(x => x !== ref) : [...had, ref];
  tidy(p);
  const {why, no} = judge(p), key = f.l.key, i = f.i, hold = !!armed;
  if (no) { draft = {plan: p, net: new T.Network(level, p), why}; joins = null; render(); toast(tr('Not in use yet.') + ' ' + why); }
  else { undo.push(plan); redo = []; use(p, why); }
  lay(); if (hold && joins) armed = joins.active = joins.from.find(x => x.l.key === key && x.i === i) || null;
}

// The junction or street under the pointer.
function hit(px, py) {
  const p = view.world(px, py), z = view.cam.z; if (view.zoneAt(p)) return null; let best = null, d = 1e9; const sign = view.lotAt(px, py); if (sign !== undefined) return {lot: sign};
  level.nodes.forEach((n, i) => { if (n.gate) return; const r = net.rings[i], reach = r ? r.r + r.half + 2 : Math.max(10, 14 / z), k = T.dist(p, [n.x, n.y]); if (k < reach && k < d && roadsAt(i).length > 2) { d = k; best = {node: i}; } });
  if (best) return best;
  d = Math.max(7, 10 / z);
  level.roads.forEach((r, i) => { if (r.gone) return; const w = (r.lanes[0] + r.lanes[1]) * 1.6, P = net.lineOf(i), up = raised(r, p, i); for (let k = 1; k < P.length; k++) { const q = T.pointSeg(p, P[k - 1], P[k]) - w + 3 - up; if (q < d) { d = q; best = {road: i}; } } });
  if (!best && z > 1) { const o = lotsLeft().find(({a}) => T.inPoly(p, a.pts)); if (o) return {lot: o.i}; }
  return best;
}
// Pointers that are down, by id. Two of them zoom. moved: pixels since the press; a few still count as a click.
const fingers = new Map(); let moved = 0;
const local = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
// In order of importance: corner of an area, handle or dot at the chosen junction, then the map itself.
stage.addEventListener('pointerdown', e => { if (e.target.tagName !== 'CANVAS') return; fly = null; stage.setPointerCapture(e.pointerId); fingers.set(e.pointerId, local(e)); if (fingers.size > 1) { knob = haul = null; if (pave) pave.hold = null; moved = 99; grip = null; pull = null; if (joins) joins.pull = null; return; } moved = 0;
  if (pave?.type && !busy) { grabRoad(local(e)); return; }
  if (sel?.area !== undefined && !pen && !brush && !busy) { const P = plan.areas[sel.area].pts, q = local(e); let b = 20; P.forEach((p, i) => { const d = px(p, q); if (d < b) { b = d; knob = {i, pts: P.map(p => p.slice())}; } }); if (knob) return; }
  if (joins && !busy) { const p = view.world(...local(e)); const a = near(joins.pads, p); grip = dotAt(p); if (a && (!grip || T.dist(a.p, p) < T.dist(grip.p, p))) { grip = null; pull = joins.pull = {pad: a, less: a.has < 0 || ctrl(e)}; armed = null; joins.active = null; return; } if (grip) { joins.active = grip; joins.at = null; return; } }
  const q = !busy && !pen && screen === 'home' && view.postAt(...local(e)), v = q && postOf(q); if (v) haul = {...q, at: metresOf(q.kind, v), v: q.kind === 'walk' ? v : v[1]};
});
stage.addEventListener('pointermove', e => {
  const p = local(e), q = fingers.get(e.pointerId);
  if (knob && q) { moved += T.dist(p, q); fingers.set(e.pointerId, p); knob.pts[knob.i] = view.world(...p); return; }
  if (haul && q) { moved += T.dist(p, q); fingers.set(e.pointerId, p); if (moved > 5) haul.at = spotAt(haul.i, view.world(...p), haul.kind, haul.d)?.at ?? haul.at; return; }
  if (pave?.type && !busy) { if (pave.hold && q) { moved += T.dist(p, q); fingers.set(e.pointerId, p); if (moved > 5) dragRoad(p); return; } if (!q) { hoverRoad(p, e.pointerType === 'touch' || e.target.tagName !== 'CANVAS'); return; } pave.at = null; }
  if (brush?.k === 'link' && !q && !busy && e.target.tagName === 'CANVAS') { const s = sel?.road !== undefined ? atPlace(...p) : streetAt(...p); hover = s?.lot !== undefined ? s : s >= 0 ? {road: s} : null; stage.style.cursor = s !== null && s !== -1 ? 'copy' : 'grab'; return; }
  if (brush && !q && !busy && e.target.tagName === 'CANVAS') { const i = streetAt(...p), had = view.postAt(...p), one = onRoad(brush.k) || brush.k === 'split' || brush.k === 'kmh' && !brush.whole; ghost = one && i >= 0 && !had ? spotAt(i, view.world(...p), brush.k === 'split' ? 'bump' : undefined) : null; if (ghost) ghost.v = brush.v; hover = i < 0 || one ? null : {road: i}; stage.style.cursor = had ? 'pointer' : i >= 0 ? 'copy' : 'grab'; return; }
  if (pen) { pen.close = pen.pts.length > 2 && px(pen.pts[0], p) < 16; pen.at = e.pointerType === 'touch' ? null : view.world(...p); if (!q) { stage.style.cursor = pen.close ? 'pointer' : 'crosshair'; return; } }
  if (pull) { if (q) { moved += T.dist(p, q); fingers.set(e.pointerId, p); pull.px = p; if (moved > 5) stretch(view.world(...p), pull.pad.has < 0 || ctrl(e)); } return; }
  if (joins) {
    const w = view.world(...p), a = grip || armed;
    joins.hover = near(joins.from, w); joins.active = grip || armed || joins.hover;
    if (a) { joins.over = near(joins.to.filter(t => leads(a, t)), w); joins.at = q || armed ? w : null; }
    if (grip) { moved += T.dist(p, q); fingers.set(e.pointerId, p); return; }
    joins.hold = !q && !joins.hover && !armed ? near(joins.pads, w) : null;
    if (!q && (joins.hover || armed || joins.hold)) { hover = null; stage.style.cursor = 'pointer'; return; }
  }
  overZone = !q && level && !busy && e.target.tagName === 'CANVAS' ? view.zoneAt(view.world(...p)) : null;
  if (overZone) { hover = null; stage.style.cursor = 'pointer'; return; }
  if (!q) { if (level && e.target.tagName === 'CANVAS') { if (sel?.area !== undefined && plan.areas[sel.area].pts.some(k => px(k, p) < 16)) { hover = null; stage.style.cursor = 'move'; return; } if (view.signAt(...p) || view.postAt(...p)) { hover = null; stage.style.cursor = 'pointer'; return; } hover = hit(...p); if (hover?.road !== undefined && carAt(...p)) { hover = null; stage.style.cursor = 'pointer'; return; } stage.style.cursor = hover ? 'pointer' : 'grab'; } return; }
  if (fingers.size === 1) { view.cam.x -= (p[0] - q[0]) / view.cam.z; view.cam.y -= (p[1] - q[1]) / view.cam.z; view.clampCam(); moved += T.dist(p, q); }
  else { const o = [...fingers].find(f => f[0] !== e.pointerId)[1]; view.zoom(T.dist(p, o) / Math.max(T.dist(q, o), 1), (p[0] + o[0]) / 2, (p[1] + o[1]) / 2); moved = 99; }
  fingers.set(e.pointerId, p);
});
// The pointer goes up: finish whatever it was doing, or treat it as a click.
const lift = e => {
  const was = fingers.delete(e.pointerId), up = e.type === 'pointerup';
  if (was && knob) { const k = knob, i = sel?.area; knob = null; if (up && moved > 4 && i !== undefined && !busy) edit(p => { p.areas[i].pts = k.pts.map(q => q.map(Math.round)); }); return; }
  if (was && haul) { const h = haul; haul = null; if (moved >= 6) { if (up && !busy) putPost(h, h); return; } }      // a click goes on below
  if (was && pave) { if (pave.type && !busy) liftRoad(local(e), up); return; }
  if (was && brush) { if (up && moved < 6 && !fingers.size && !busy) { if (brush.k !== 'link') putSign(...local(e)); else if (!linkAt(...local(e))) toast(linkText()); } return; }
  if (was && pen) {
    if (!up || moved > 6 || fingers.size || busy) return;
    const q = local(e); if (pen.pts.length > 2 && px(pen.pts[0], q) < 20) return shutPen();
    if (!pen.pts.length || px(pen.pts.at(-1), q) > 6) pen.pts.push(view.world(...q)); return render();
  }
  if (was && pull) {
    const {pad, less} = pull, len = (pull.len || 0) * (less ? -1 : 1), up2 = up && !busy; pull = null; if (joins) joins.pull = null;
    if (!up2) return;
    if (moved < 6) { if (pad.has) toast(tr('Drag this handle along the street to change the length, or into the junction to undo it.')); else setExtra(pad.i, pad.dir, pad.side, (less ? -1 : 1) * T.clamp(40 + mouthOf(pad.i, pad.dir, pad.out), pad.lo, pad.hi), pad.out); }
    else if (len || pad.has) setExtra(pad.i, pad.dir, pad.side, len, pad.out);
    return;
  }
  if (was && joins && !busy) {
    const w = view.world(...local(e)), f = grip || (moved < 6 ? armed : null); grip = null;
    if (f) {
      const t = up && near(joins.to.filter(t => leads(f, t)), w), tap = moved < 6;
      joins.over = joins.at = null;
      if (tap && dotAt(w)) { const s = dotAt(w); armed = armed === s ? null : s; joins.active = armed; if (armed) toast(armed.enters ? tr('Now tap the exits that this lane may use.') : tr('Now tap a white ring to send this lane there.')); return; }
      if (t) { if (!tap) armed = null; link(f, t); }
      else { armed = null; joins.active = null; }
      return;
    }
  }
  if (was && e.type === 'pointerup' && moved < 6 && !fingers.size && !busy && sim) { if ((ctrl(e) || e.shiftKey) && linkAt(...local(e))) return; choose(pickAt(...local(e))); }
};
stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift); stage.addEventListener('pointerleave', () => { hover = null; ghost = null; overZone = null; });
stage.addEventListener('wheel', e => { e.preventDefault(); fly = null; if (level) view.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), ...local(e)); }, {passive: false});
$('in').onclick = () => view.zoom(1.5); $('out').onclick = () => view.zoom(1 / 1.5);
$('play').onclick = () => { running = !running; bar(); };
$('undo').onclick = () => { if (pave) return unpave(); if (pen) { if (pen.pts.length) pen.pts.pop(); else pen = null; render(); return; } if (draft) { draft = null; joins = null; render(); return; } if (undo.length && !busy) { redo.push(plan); use(undo.pop()); } };
$('redo').onclick = () => { if (redo.length && !busy && !pen && !pave) { undo.push(plan); use(redo.pop()); } };
$('lang').onchange = e => { opt.lang = e.target.value; saveOpt(); speak(); };
$('theme').onclick = () => { const to = view.dark ? 'light' : 'dark'; opt.theme = to === (NIGHT.matches ? 'dark' : 'light') ? 'auto' : to; saveOpt(); theme(); };
$('speed').onclick = e => { if (e.target.dataset.s) { opt.speed = +e.target.dataset.s; saveOpt(); bar(); if ($('watch')) $('watch').textContent = watchText(); } };
$('city').onchange = e => { if (busy) { e.target.value = opt.city; return toast(tr('Wait for the test to finish, or cancel it.')); } if (e.target.value === 'import') { e.target.value = opt.city; showImport(); } else open(e.target.value); };
const NIGHT = matchMedia('(prefers-color-scheme: dark)');      // whether the device itself is set to dark
// Shows the chosen theme. 'auto' follows the device, and the button goes back to it when it picks what the device has anyway.
function theme() {
  const root = document.documentElement; if (['light', 'dark'].includes(opt.theme)) root.dataset.theme = opt.theme; else delete root.dataset.theme;
  themed();
}
// The button shows the theme it leads to: a moon for dark, a sun for light.
function themed() { const b = $('theme'), text = view.dark ? tr('Switch to the light theme') : tr('Switch to the dark theme'); b.title = text; b.setAttribute('aria-label', text); view.dirty = true; }
function bar() { $('play').textContent = running ? tr('Pause') : tr('Play'); for (const b of $('speed').children) b.setAttribute('aria-pressed', +b.dataset.s === opt.speed); }
addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || !level) return;
  const k = e.key, pan = 80 / view.cam.z, mod = e.ctrlKey || e.metaKey;
  if (keying && !mod && !e.altKey && keyPressed(e)) return e.preventDefault();
  if (pave && (k === 'Enter' && e.target.tagName !== 'BUTTON' || k === 'Escape' || k === 'Backspace' || k === tr('Delete'))) { e.preventDefault(); if (k === 'Enter') finish(); else if (k === 'Escape') { pave = null; render(); } else if (pave.pick != null) unbend(); else unpave(); return; }
  if (pen && (k === 'Enter' && e.target.tagName !== 'BUTTON' || k === 'Escape' || k === 'Backspace')) { e.preventDefault(); if (k === 'Enter') shutPen(); else { if (k === 'Escape') pen = null; else pen.pts.pop(); render(); } return; }
  if (mod && k.toLowerCase() === 'z') { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); } else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); $('redo').click(); }
  else if (mod || e.altKey) return;
  else if (k.length === 1 && menuKeys.includes(keyOf(e))) { e.preventDefault(); if (!e.repeat) $('menu').querySelectorAll('button')[menuKeys.indexOf(keyOf(e))].click(); }      // a click on a button that is off does nothing
  else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('play').click(); }
  else if (k === '+' || k === '=') view.zoom(1.3); else if (k === '-') view.zoom(1 / 1.3);
  else if (k === 'Escape' && pull) { pull = null; if (joins) joins.pull = null; }
  else if (k === 'Escape' && !busy) { if (brush || sub) { brush = null; sub = null; render(); } else if (armed || draft) { armed = null; draft = null; joins = null; render(); } else choose(null); }
  else if (k.startsWith('Arrow') && e.target === stage) { e.preventDefault(); view.cam.x += k === 'ArrowLeft' ? -pan : k === 'ArrowRight' ? pan : 0; view.cam.y += k === 'ArrowUp' ? -pan : k === 'ArrowDown' ? pan : 0; view.clampCam(); }
});
for (const how of ['keydown', 'keyup']) addEventListener(how, e => {  // Ctrl turns every + into a −, also in the middle of a drag
  if (e.key !== 'Control' && !(MAC && e.key === 'Meta')) return;
  if (joins) joins.less = how === 'keydown';
  if (pull && pull.px && moved > 5) stretch(pull.at, pull.pad.has < 0 || how === 'keydown');
});
addEventListener('blur', () => { if (joins) joins.less = false; });
stage.addEventListener('contextmenu', e => { if (e.ctrlKey || pull) e.preventDefault(); });   // Ctrl and click opens a menu on a Mac
new MutationObserver(themed).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
NIGHT.addEventListener('change', themed);

const FILES = ['london', 'paris', 'newyork'];
// Opens a built-in city or one of the person's maps. turn: if another one is opened meanwhile, this one gives up.
async function open(city) {
  const turn = ++load; $('load').hidden = false; $('load').textContent = tr('Loading the streets');
  try {
    if (!cities[city]) { if (mine[city]) { cities[city] = await vault('get', city); if (!cities[city]) throw new Error('missing'); } else { cities[city] = JSON.parse(await own(`data/${city}.json`)); } }
  } catch (e) { if (turn === load) { $('load').textContent = tr('The map did not load. Choose another city above.'); if (level) $('load').hidden = true; toast(tr('That map did not load.')); $('city').value = opt.city; } return; }
  if (turn !== load) return;
  if (cities[city].big) await new Promise(r => setTimeout(r, 40));   // let the message appear first
  if (turn !== load) return;
  opt.city = city; $('city').value = city; map = level = T.whole(cities[city]); level.units = level.units || (level.at ? T.unitsAt(...level.at) : 'kmh'); base = new T.Network(level, null); base.pairs = base.gatePairs(); edges = T.edgesOf(level);
  sim = null; undo = []; redo = []; sel = null; pen = null; pave = null; brush = null; sub = null; knob = null; result = null; screen = 'home'; tab = 'city'; folded.clear();
  let p = cleanPlan(store.get('ctl-plan-' + city) || {}); if (check(level, p, base, hasGaps(p))) p = blank();
  view.setLevel(level); view.setZones(growth()); use(p); saveOpt();
  sim = new T.Sim(net, new T.Demand(base, 1, settings()));
  if (level.big) sim.prefill(40);
  sim.demand.hold = true; for (let i = 0; i < (level.big ? 900 : 4200); i++) sim.step(); sim.demand.hold = false;         // start with streets that are already busy
  const s = level.size; view.cam = {x: 0, y: 0, z: Math.max(view.w / (s[2] - s[0]), view.h / (s[3] - s[1])) * 1.25};
  const worst = jamList()[0]; if (level.big) view.cam.z = 0; else if (worst) { const n = level.nodes[worst[0]]; view.cam.x = n.x * .8; view.cam.y = n.y * .8; }
  view.hilly = opt.hills !== false; findHills(city, turn);
  view.clampCam(); $('load').hidden = true; render(); stats();
}
// The numbers over the map and the live texts in the panel, twice a second.
function stats() {
  if (!sim) return;
  let v = 0, n = 0; for (const l of net.links) for (const k of l.lanes) for (const c of k.cars) { v += c.v; n++; }
  const day = dayNow();
  $('stats').innerHTML = `${day ? `<span><b>${clock(sim.demand.clock)}</b>${esc(named(day.name))}</span>` : ''}<span><b>${n}</b>${tr('{0|vehicle|vehicles}', n)}</span><span><b>${n ? shown(v / n * 3.6) : 0}</b>${tr('{0} average', unit())}</span><span><b>${sim.stuck}</b>${tr('stuck over a minute')}</span>${view.city ? '<span>' + tr('Orange is slow, red is jammed. Zoom in to see vehicles.') + '</span>' : ''}`;
  if (busy) return;
  dayStats();
  if (!sel && !pen && !pave && !brush && screen === 'home') { jams(); aims(); }
  if ((sel?.area ?? sel?.lot) !== undefined && $('lotNow')) $('lotNow').firstChild.textContent = lotText(sel.lot !== undefined ? lotNow(sel.lot) : plan.areas[sel.area]);
  if (sel?.car) { const c = sel.car, on = alive(c), el = $('carNow'); if (el) el.textContent = on ? `${c.frozen ? tr('Broken down.') : c.v < .3 ? tr('Standing still.') : tr('Driving at {0}.', `${shown(c.v * 3.6)} ${unit()}`)} ${tr('On the road for {0} min {1} s.', Math.floor((sim.now - c.born) / 60), Math.floor((sim.now - c.born) % 60))}` : tr('It has arrived.'); if (on) sel.way = wayOf(c); else sel.way = null; }
  for (const x of panel.querySelectorAll('[data-step]')) x.classList.toggle('on', sel?.node !== undefined && net.nodes[sel.node].now === +x.dataset.step);      // the step the lights are in
  const el = $('nodeNow'), rl = $('roadNow'), wl = $('walkNow'), W = wl && net.walks.find(w => w.road.id === mark?.i && w.k === mark.k);
  if (wl) wl.textContent = W?.kind === 'guard' && !sim.demand.schoolTime && !W.live.folk.length ? tr('The guard is not there at this time of day.') : !W ? tr('There is no room for it now, because the junction beside it has grown.') : tr('{0} waiting to cross.', W.live.folk.filter(f => f.go === null).length) + (W.live.over ? ' ' + (W.kind ? tr('People waited {0} s on average.', Math.round(W.live.waited / W.live.over)) : tr('People waited {0} s for green on average.', Math.round(W.live.waited / W.live.over))) : '');
  if (el) { let q = 0, w = 0; for (const l of net.links) { if (net.nodes[l.to].origin !== sel.node) continue; q += l.loss; for (const k of l.lanes) if (k.cars[0]) w = Math.max(w, sim.now - k.cars[0].entered); } el.textContent = tr('{0} {0|vehicle|vehicles} held up here now. Longest wait at the front: {1} s.', Math.round(q), Math.round(w)); }
  if (rl) { const L = net.links.filter(l => l.road.id === sel.road), c = L.reduce((s, l) => s + l.count, 0), f = L.length ? mean(L.map(l => l.flow)) : 0; rl.textContent = L.length ? tr('{0} {0|vehicle|vehicles} now, moving at {1}% of the limit.', c, Math.round(f * 100)) : tr('Closed to traffic.'); }
}
let last = performance.now(), acc = 0, tick = 0;
// Once per screen refresh: run the simulation for the time that passed, then draw. If the computer can't keep up, time is dropped, not stored.
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min((t - last) / 1000, .1); last = t;
  if (!sim) return;
  if (running && !busy) { acc += dt * opt.speed; const until = performance.now() + 24; while (acc >= T.DT) { sim.step(); acc -= T.DT; if (performance.now() > until) { acc = 0; break; } } }
  if ((tick += dt) > .5) { tick = 0; stats(); }
  if (fly) { const k = Math.min((t - fly.t) / 350, 1), q = 1 - (1 - k) ** 3, z = fly.a.z * (fly.b.z / fly.a.z) ** q, u = fly.a.z === fly.b.z ? q : (1 / fly.a.z - 1 / z) / (1 / fly.a.z - 1 / fly.b.z); view.cam = {x: fly.a.x + (fly.b.x - fly.a.x) * u, y: fly.a.y + (fly.b.y - fly.a.y) * u, z}; view.clampCam(); if (k === 1) fly = null; }
  if (pull?.px && moved > 5) {                    // at the edge of the map, move the map along
    const [x, y] = pull.px, v = q => q * dt * 260 / view.cam.z, dx = x < 50 ? -1 : x > view.w - 50 ? 1 : 0, dy = y < 50 ? -1 : y > view.h - 50 ? 1 : 0;
    if (dx || dy) { view.cam.x += v(dx); view.cam.y += v(dy); view.clampCam(); stretch(view.world(x, y)); }
  }
  if (busy) joins = null; else if (sel?.node !== undefined || inLoop()) lay();
  let tags = sel?.node !== undefined && !busy ? approaches(sel.node).map(a => { const p = a.r.a === sel.node ? a.r.pts : a.r.pts.slice().reverse(), ring = net.rings[sel.node]; return {text: a.tag, at: [0, 30, 60, 90].map(k => T.sample(p, T.lengths(p), (ring ? ring.r + (joins ? 32 : 12) : joins ? 32 : 26) + (10 + k) / view.cam.z))}; }) : null;
  if (inLoop() && !busy) tags = loopArms(inLoop()).map(a => { const k = (a.link || a.out).lanes[0], at = s => { const on = a.link ? k.len - s : s, v = T.clamp(on, 0, k.len), p = T.sample(k.pts, k.cum, v), d = a.link ? a.link.start : a.out.end; return [p[0] + d[0] * (on - v), p[1] + d[1] * (on - v)]; }; return {text: a.tag, at: [0, 30, 60, 90].map(q => at(14 + (18 + q) / view.cam.z))}; });
  if (tags && pull?.text) tags.push({text: pull.text, at: [[pull.tip[0], pull.tip[1] - 26 / view.cam.z]]});
  const areas = (plan.areas || []).map((a, i) => ({pts: knob && sel?.area === i ? knob.pts : a.pts, use: T.KINDS[a.kind]?.lot ? a.use || 'general' : null, sel: sel?.area === i, kind: plan.kinds?.[a.kind] ? 'own' : a.kind}));
  const plates = (tags || []).concat((plan.areas || []).map((a, i) => { const X = areas[i].pts.map(p => p[0]), Y = areas[i].pts; return {text: areas[i].use ? (L => `${named(a.name)}: ${L ? L.taken + ' / ' : ''}${T.placesOf(a)}`)(sim.lot(T.lotKey(a))) : `${named(a.name)}: ${a.out === a.in ? percent(a.out) : tr('{0} out, {1} in', percent(a.out), percent(a.in))}`, at: [[(Math.min(...X) + Math.max(...X)) / 2, Math.min(...Y.map(p => p[1])) - 16 / view.cam.z]]}; }));
  if (screen === 'home' && !pen && !pave) for (const [E, e] of T.matchEdges(edges, plan.edges)) plates.push({text: !E.goes ? tr('In {0}', percent(e.in)) : !E.comes ? tr('Out {0}', percent(e.out)) : e.in === e.out ? percent(e.in) : tr('{0} out, {1} in', percent(e.out), percent(e.in)), inside: true, at: [26, 60, 94].map(k => [E.at[0] - E.out[0] * k / view.cam.z, E.at[1] - E.out[1] * k / view.cam.z])});
  if (sel?.car && sel.way && alive(sel.car)) { const c = sel.car; sel.way.pts[0] = sim.pose(c, running && !busy ? c.v * acc : 0).slice(0, 2); if (sel.last !== c.link || (tick === 0)) { sel.last = c.link; sel.way = wayOf(c); } }
  if (sel?.lot !== undefined) { const o = level.parking[sel.lot], a = lotNow(sel.lot), L = a && sim.lot(T.lotKey(a)); if (L) plates.push({text: `${o.name || tr('Car park')}: ${L.taken} / ${L.places}`, at: [[o.x, Math.min(...o.pts.map(p => p[1])) - 16 / view.cam.z]]}); }
  // The ways into the chosen area, or the areas that the chosen road was linked to. Kept, because this runs in every frame.
  const key = sel && !busy && (sel.area !== undefined ? 'a' + sel.area : sel.lot !== undefined ? 'l' + sel.lot : sel.road !== undefined && sel.sub === undefined ? 'r' + sel.road : '');
  if (key !== linesFor[0] || plan !== linesFor[1] || net !== linesFor[2]) {
    const line = (s, e) => { const P = placeOf(s).pts, in1 = T.inPoly([e.x, e.y], P); return {p: [e.x, e.y], to: in1 ? null : [P.reduce((n, q) => n + q[0], 0) / P.length, P.reduce((n, q) => n + q[1], 0) / P.length], guess: !!e.guess}; };
    linesFor = [key, plan, net, !key ? [] : sel.road === undefined ? waysInto(sel).map(e => line(sel, e)) : [...(plan.areas || []).map((a, area) => [{area}, a]), ...lotsLeft().map(({i, a}) => [{lot: i}, a])].filter(([, a]) => a.doors || plan.built).flatMap(([s, a]) => net.entrances(a).filter(e => e.i === sel.road).map(e => line(s, e)))];
  }
  const ways = seenWays();
  if (pen) pen.color = T.WHY[plan.kinds?.[pen.kind] ? 'own' : pen.kind]?.color;
  const sized = (pts, o) => { const X = pts.map(p => p[0]), Y = pts.map(p => p[1]), x = Math.min(...X), y = Math.min(...Y), w = Math.max(...X) - x, h = Math.max(...Y) - y; return {p: [x + w / 2, y + h / 2], size: Math.max(w, h), ...o}; };
  if (leftFor !== map || leftPlan !== plan) { leftFor = map; leftPlan = plan; left = lotsLeft().map(({i, a}) => sized(a.pts, {use: a.use, lot: i})).sort((a, b) => b.size - a.size); }      // kept, because this runs in every frame
  const lots = [...areas.filter(a => a.use).map(a => sized(a.pts, {use: a.use, sel: a.sel})), ...left];
  view.frame(sim, acc, {doors: linesFor[3], zone: overZone, areas, lots, pen, pave: busy || !pave ? null : {...pave, line: lineOf(pave.at && pave.pts.length ? [...pave.pts, pave.at] : pave.pts)}, ghost: ghostNow(), signs: opt.signs !== false && screen !== 'result', dye: opt.dye, car: sel?.car, route: sel?.car ? sel.way : null, sel: sel?.area !== undefined || sel?.car ? null : sel, hover: pen ? null : hover, tags: plates, joins: ways ? null : joins, ways, place: spot && planOpen() ? places.find(x => x.key === spot) : null, delta: screen === 'result' && result ? result.delta : null});
}

// ---- maps of one's own ----
// mine: the person's maps by key, {name, detail, raw}. raw: the map files are kept too, so zones can be added. want: the import form.
let mine = store.get('ctl-maps') || {}, want = {where: '', mapname: '', side: 'auto', span: '1000', detail: 'all', link: null};
function vault(how, key, value) {               // maps are too big for localStorage, so they live in the browser's database
  return new Promise((done, fail) => {
    const o = indexedDB.open('city-traffic-lab', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('maps'); o.onerror = () => fail(o.error);
    o.onsuccess = () => { const t = o.result.transaction('maps', how === 'get' ? 'readonly' : 'readwrite'), r = how === 'get' ? t.objectStore('maps').get(key) : how === 'put' ? t.objectStore('maps').put(value, key) : t.objectStore('maps').delete(key); t.oncomplete = () => { o.result.close(); done(r.result); }; t.onerror = t.onabort = () => fail(t.error); };
  });
}
// Fills the list of cities with the person's own maps.
function listMaps() {
  const box = $('city'); box.querySelector('optgroup')?.remove(); box.querySelector('[value=import]')?.remove();
  if (Object.keys(mine).length) { const g = document.createElement('optgroup'); g.label = tr('My maps'); for (const k in mine) g.append(new Option(named(mine[k].name), k)); box.append(g); }
  box.append(new Option(tr('Import my own map…'), 'import')); box.value = opt.city;
}
function showImport() { if (busy) return toast(tr('Wait for the test to finish, or cancel it.')); if (want.again) want = {...want, where: '', mapname: '', side: 'auto', span: '1000', detail: 'all', link: null, again: null}; want.join = null; pen = null; pave = null; brush = null; sel = null; joins = null; result = null; screen = 'import'; panel.scrollTop = 0; render(); }
// The same place, size and name as before, so that only the download is left to do.
async function again(key) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  let m; try { m = cities[key] || await vault('get', key); } catch {} if (!m) return toast(tr('That map can’t be read any more. Remove it and import it as a new map.'));
  cities[key] = m; if (m.zoned?.have.length > 1) { if (key !== opt.city) await open(key); return addZones(m.zoned.have); }
  showImport();
  const s = m.size, span = m.span || Math.max(s[2] - s[0], s[3] - s[1]), near = SPANS.find(x => Math.abs(x[0] - span) < x[0] * .03);
  want = {...want, again: key, where: m.at ? m.at.join(', ') : '', mapname: mine[key].name, side: m.drive_side, span: String(near ? near[0] : Math.round(span / 100) * 100), detail: T.detailOf(m)};
  if (want.where) await getMap(); else render();
}
// Brings a saved map up to what the importer can read today. The files of most maps are kept, so they only have to be read again.
async function freshen(key) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  if (key !== opt.city) await open(key);
  const z = map.zoned, files = []; if (mine[key].raw && z) for (const q of z.have) { let f = null; try { f = await vault('get', rawKey(key, q)); } catch {} files.push(f); }
  if (!files.length || files.some(f => !f)) return again(key);
  const cam = {...view.cam}, show = (t, v) => { busy = {title: tr('Updating your map'), plain: t, value: v}; render(); return new Promise(r => setTimeout(r, 30)); };
  try {
    await rebuild(key, {at: z.at, size: z.size, have: z.have, roads: T.zoneDetails(map)}, files, new Map(), show); view.cam = cam; view.clampCam();
    toast(tr('Your map is up to date.') + (rebuild.lost ? ' ' + tr('{0} of your changes no longer {0|fits and was|fit and were} left out.', rebuild.lost) : ''));
  } catch (e) { busy = null; render(); toast(said(e.message) || tr('That map could not be read.')); }
}
const SPANS = [[600], [1000], [1400], [3000], [5000], [10000], [20000], [40000]];      // sizes of a map to import, in metres
// The choice of roads, for a new map this wide or for a zone. ROADS: what each choice means.
const roadsPick = (id, list, now) => `<div class="row" style="display:block"><label for="${id}" style="display:block;margin-bottom:4px">${tr('Roads')}</label>${pickOne(id, list.map(k => [k, tr(T.DETAIL[k].label)]), now, 'style="width:100%;max-width:none"')}</div><p class="soft">${tr(ROADS[now])}</p>`;
const ROADS = {all: later('Every street that cars may use.'), main: later('Leaves out residential and other local streets.'), large: later('Leaves out local streets and small through roads. What stays are highways and the roads that link districts and towns.'), top: later('Keeps only motorways, expressways and the most important main roads, for traffic between towns and round a city.')};
const fits = span => Object.keys(T.DETAIL).filter(k => span <= T.DETAIL[k].max);
const stale = k => !mine[k].city && (mine[k].reads || 1) < T.READS;      // could this map show more after an update?
function importHtml() {
  const L = want.link, sizes = (SPANS.some(x => x[0] === +want.span) ? SPANS : [[+want.span], ...SPANS]).map(([m]) => [m, m < 1000 ? tr('{0} m across', m) : tr('{0} km across', dec(m / 1000, m % 1000 ? 1 : 0))]);
  return `<button class="back" data-do="back">${tr('Back')}</button>${Object.keys(mine).length && !want.again ? `<h2>${tr('My maps')}</h2><ul class="list">${Object.entries(mine).map(([k, m]) => `<li><button class="full" style="text-align:left" data-do="openmap" data-v="${esc(k)}"><b>${esc(named(m.name))}</b></button><div class="${m.city ? '' : 'pair'}" style="margin:6px 0 14px">${m.city ? '' : stale(k) ? `<button data-do="freshen" data-v="${esc(k)}" aria-label="${tr('Update {0}', esc(named(m.name)))}">${tr('Update')}</button>` : `<button data-do="again" data-v="${esc(k)}" aria-label="${tr('Import {0} again', esc(named(m.name)))}">${tr('Import again')}</button>`}<button data-do="dropmap" data-v="${esc(k)}" aria-label="${tr('Remove {0}', esc(named(m.name)))}">${tr('Remove')}</button></div></li>`).join('')}</ul>${Object.keys(mine).some(stale) ? `<p class="soft">${tr('Maps with an Update button were imported before the page could read everything that it reads now. Your changes stay.')}</p>` : ''}` : ''}<h2>${want.again ? tr('Import {0} again', esc(named(mine[want.again].name))) : tr('Import my own map')}</h2>${want.again ? '<p>' + tr('The place, size and name are filled in. The fresh map takes the place of the saved one, and your changes and areas move over to it. Until then the saved map stays as it is.') + '</p>' : ''}
  <h3>${tr('1. Choose the place')}</h3><p>${tr('Find it on <a href="https://www.openstreetmap.org" target="_blank" rel="noopener">openstreetmap.org</a> or Google Maps, with the spot you want in the middle. Copy the address from the browser and paste it here. Coordinates work too.')}</p>
  <label for="where" class="soft">${tr('Map address or coordinates')}</label><input class="text" id="where" value="${esc(want.where)}" placeholder="52.2297, 21.0122" autocomplete="off">
  <div class="row" style="margin-top:10px"><label for="span">${tr('Size')}</label>${pickOne('span', sizes, want.span)}</div>
  ${roadsPick('detail', fits(+want.span), T.detailFor(+want.span, want.detail))}${+want.span > 6500 ? `<p class="soft">${tr('The larger the map, the fewer kinds of road it can hold. You can draw a missing road yourself afterwards.')}</p>` : ''}
  ${!want.again && +want.span < 40000 ? `<p class="soft">${tr('You can add the zones around the map one by one afterwards, and choose the roads for each. They show in grey round the finished map.')}</p>` : ''}${+want.span > 1400 ? `<p class="soft">${tr('Maps from 3 km show what the land is used for instead of single buildings.')}</p>` : ''}
  <div class="row"><label for="side">${tr('Drive on the')}</label>${pickOne('side', [['auto', tr('Side used there')], ['left', tr('Left')], ['right', tr('Right')]], want.side)}</div>
  <label for="mapname" class="soft">${tr('Name, if you like')}</label><input class="text" id="mapname" value="${esc(want.mapname)}" maxlength="40" autocomplete="off">
  <p style="margin-top:12px"><button class="main" data-do="fetchmap">${tr('Get this map')}</button></p>
  ${L ? `<div id="ways"><p>${HOME ? tr('<b>The map servers did not answer.</b> Wait a minute and press Get this map again, or download the file by hand.') : tr('<b>One more step.</b> This page may not download maps by itself, so your browser has to do it.')}</p><p><a class="main link" href="${esc(L[0])}" target="_blank" rel="noopener">${tr('Download the map file')}</a></p>${L[1] ? `<p class="soft">${tr('The map server collects the streets first, so a new tab can stay empty for a minute or two. The file is large, and its name can start with “interpreter” or “application”. That is fine.')}</p><p class="soft">${tr('If the server says it is too busy, wait a minute and try again, or <a href="{0}" target="_blank" rel="noopener">use the second server</a>.', esc(L[1]))}</p>` : '<p class="soft">' + tr('It is called map.osm and can take a few seconds to start. If you get an error about too many nodes, choose a smaller size.') + '</p>'}</div>` : ''}
  <h3>${L ? tr('2. Add the file you downloaded') : tr('2. Or use a map file you have')}</h3><label id="drop" for="file"><b>${tr('Choose the map file')}</b><span class="soft">${tr('or drop it anywhere on this page')}</span><input type="file" id="file"></label>
  <p class="soft" style="margin-top:8px">${tr('The Export button on openstreetmap.org makes such a file too. The map stays in this browser.')}</p>
  ${want.again ? '' : `<h3>${tr('Save my maps to a file')}</h3>${saver ? `<p><button class="full" data-do="savemap">${tr('Save only {0}', esc(cityName()))}</button></p>${Object.keys(mine).length ? '<p><button class="full" data-do="savemaps">' + tr('Save all my maps and changes') + '</button></p>' : ''}<p class="soft">${tr('The file holds the maps with all zones, their names and your changes. Open it in another browser or in the desktop app.')}</p>` : ''}${pickCity()}`}`;
}
// [latitude, longitude] from pasted text: an OpenStreetMap or Google Maps address, or plain coordinates.
function findPlace(text) {
  const n = '(-?\\d{1,3}(?:\\.\\d+)?)', t = decodeURIComponent(text.trim().replace(/%(?![\da-f]{2})/gi, '%25'));
  const m = t.match(new RegExp(`#map=[\\d.]+/${n}/${n}`)) || t.match(new RegExp(`!3d${n}!4d${n}`)) || t.match(new RegExp(`@${n},${n}`)) || t.match(new RegExp(`mlat=${n}&mlon=${n}`)) || t.match(new RegExp(`[?&](?:q|ll|query)=${n},\\s*${n}`)) || t.match(new RegExp(`^${n}\\s*[,;\\s]\\s*${n}$`));
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) < 84 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}
// A big map asks only for streets, land use, water, parks, larger car parks and bus lines. The full map would be hundreds of megabytes. Very wide ones leave
// out small pieces of land, car parks, bus lines and small places too.
function bigMap(p, dx, dy, span, detail) {
  const kinds = T.DETAIL[detail].keep, local = kinds > 5, wide = span > 12000, box = [p[0] - dy, p[1] - dx, p[0] + dy, p[1] + dx].map(v => v.toFixed(5)).join(','), long = wide ? `(if:length()>${span > 25000 ? 2500 : 1200})` : '';
  const streets = T.DRIVE.slice(0, kinds).join('|'), ground = wide ? '' : 'rel[type=multipolygon][natural=water];rel[type=multipolygon][leisure=park];';
  return `[out:xml][timeout:90][bbox:${box}];way[highway~"^(${streets})(_link)?$"]->.r;.r out body;node(w.r);out body;(way[landuse~"^(residential|commercial|retail|industrial|cemetery|forest)$"]${long};way[leisure=park]${long};way[natural~"^(water|wood)$"]${long};${ground}way[waterway=river];way[amenity~"^(hospital|${wide ? '' : 'clinic|school|'}college|university)$"];way[shop~"^(supermarket|mall|department_store|doityourself)$"];${wide ? '' : 'way[aeroway~"^(aerodrome|terminal)$"];way[amenity=parking][parking!~"^(street_side|lane)$"](if:length()>200);'})->.a;.a out body;way(r.a)->.b;.b out body;(node(w.a);node(w.b););out skel;${wide ? '' : 'node[railway=station][station!=subway];out body;'}node[place~"^(suburb|quarter|neighbourhood|town|village|city)$"];out body;`
    + (wide ? 'node[amenity~"^(hospital|college|university)$"];out body;'
      : `node[amenity~"^(${'fast_food|restaurant|pub|bar|hospital|clinic|doctors|school|college|university' + (local ? '|cafe|food_court|nightclub|kindergarten|marketplace|pharmacy' : '')})$"];out body;node[shop~"^(supermarket|mall|department_store|doityourself${local ? '|convenience|clothes|bakery|furniture|electronics|hardware|hairdresser|butcher|garden_centre' : ''})$"];out body;rel[type=route][route=bus]->.l;.l out body;node(r.l);out skel;`);
}
// Where to get the map of a square around p, or of a part that is not as high as it is wide, with the roads that were asked for.
function linksFor(p, span, high = span, detail = want.detail) {
  const dy = high / 2 / 110574, dx = span / 2 / (111320 * Math.cos(p[0] * Math.PI / 180)), most = Math.max(span, high);
  return most > 1450 ? ['overpass-api.de', 'overpass.kumi.systems'].map(s => `https://${s}/api/interpreter?data=${encodeURIComponent(bigMap(p, dx, dy, most, T.detailOr(detail)))}`)
    : [`https://api.openstreetmap.org/api/0.6/map?bbox=${[p[1] - dx, p[0] - dy, p[1] + dx, p[0] + dy].map(v => v.toFixed(5)).join(',')}`];
}
// Gets a map file straight from OpenStreetMap. Gives null where the page may not do that or no server answers.
const nap = ms => new Promise(r => setTimeout(r, ms));
async function download(links, title, plain) {
  const turns = HOME ? [...links, ...(links.length > 1 ? links : [links[0], links[0]])] : links.slice(0, 1); let quit = false, why = ''; const stop = new AbortController();
  const say = t => { if (busy?.plain) { busy.plain = t; const q = panel.querySelector('p.soft'); if (q) q.textContent = t; } };
  busy = {title, note: '', plain, stop() { quit = true; stop.abort(); }, quits: HOME}; render();
  try {
    for (let k = 0; k < turns.length && !quit; k++) {
      if (k) { say(tr(links.length > 1 ? later('The map server is busy. Trying the other one, attempt {0} of {1}.') : later('The map server is busy. Trying again, attempt {0} of {1}.'), k + 1, turns.length)); await nap(k < 2 ? 1500 : 8000); if (quit) break; }
      try {
        const r = await fetch(turns[k], {signal: AbortSignal.any ? AbortSignal.any([stop.signal, AbortSignal.timeout(200000)]) : stop.signal, referrerPolicy: 'no-referrer-when-downgrade'});
        if (r.status === 400) throw Object.assign(new Error(tr('There is too much on the map here. Choose a smaller size.')), {final: true});
        if (!r.ok) continue;
        const from = r.body.getReader(), parts = []; let n = 0, shown = 0;
        for (;;) { const {done, value} = await from.read(); if (done) break; parts.push(value); n += value.length; if (n - shown > 3e5) { shown = n; say(tr('{0} MB of the map are in.', dec(n / 1e6, 1))); } }
        const text = await new Blob(parts).text(); why = T.faulty(text) || '';
        if (!why) return text;
        if (/no streets/.test(why)) throw Object.assign(new Error(tr('There are no streets on the map here.')), {final: true});
      } catch (e) { if (e.final) throw e; }
    }
    if (quit) throw new Error(tr('Cancelled.'));
    return null;
  } finally { busy = null; }
}
// "Get this map": download the area and build it, or show links for doing it by hand.
async function getMap() {
  const p = findPlace(want.where);
  if (!p) return toast(want.where.trim() ? tr('No place found in that text. Zoom in on the map first, then copy the whole address.') : tr('Paste a map address or coordinates first.'));
  want.detail = T.detailFor(+want.span, want.detail); const links = linksFor(p, +want.span);
  try {
    const text = await download(links, tr('Getting the map'), links[1] ? tr('Asking OpenStreetMap for the streets. This can take a minute or two.') : tr('Asking OpenStreetMap for the streets. This can take ten seconds.'));
    if (text !== null) return await takeMap(text);
  } catch (e) { render(); return toast(e.message); }
  want.link = links; render(); $('ways').scrollIntoView({block: 'center'});     // blocked here: the person's browser downloads it
}
// ---- growing a map: zones of the same size, side by side ----
const ROOM = 150e6;                              // square metres with all streets: about 16 zones of 3 km. Zones with fewer roads take less, see DETAIL in import.js
const filled = (size, roads) => roads.reduce((s, d) => s + size ** 2 * T.DETAIL[d].cost, 0);
// Which roads one more zone could have without the map getting too heavy.
const zoneChoices = z => Object.keys(T.DETAIL).filter(d => z.size <= T.DETAIL[d].max && filled(z.size, [...z.roads, d]) <= ROOM);
// The zones of the open map, or null when it can't grow. roads: the detail of every zone. more: is there room for another?
function growth() {
  if (!mine[opt.city] || mine[opt.city].city || !level.at) return null;
  const roads = T.zoneDetails(level), s = level.size, w = s[2] - s[0], h = s[3] - s[1]; if (!level.zoned && Math.abs(w - h) > w * .03) return null;
  const z = level.zoned ? {...level.zoned, roads, ready: !!mine[opt.city].raw} : {at: level.at, size: Math.round(w / 10) * 10, have: [[0, 0]], roads, ready: false};
  return {...z, more: zoneChoices(z).length > 0};
}
// Middle of a zone as [latitude, longitude]. Zones are [column, row], counted from the first one; rows go south.
const zoneMid = (z, [i, j]) => [z.at[0] - j * z.size / 110574, z.at[1] + i * z.size / (111320 * Math.cos(z.at[0] * Math.PI / 180))];
function zoneOf(z, b) {                          // which zone a file with this frame holds, or null
  if (!b) return null;
  const kx = 111320 * Math.cos(z.at[0] * Math.PI / 180), x = ((b[0] + b[2]) / 2 - z.at[1]) * kx / z.size, y = (z.at[0] - (b[1] + b[3]) / 2) * 110574 / z.size, q = [Math.round(x), Math.round(y)].map(v => v || 0), w = (b[2] - b[0]) * kx / z.size, h = (b[3] - b[1]) * 110574 / z.size;
  return Math.abs(x - q[0]) > .04 || Math.abs(y - q[1]) > .04 || Math.min(w, h) < .97 ? null : q;
}
// Are two zones the same? rawKey: where the file of a zone is kept. sideOf: where a zone lies, in words.
const same2 = (a, b) => a[0] === b[0] && a[1] === b[1];
const rawKey = (key, q) => `raw:${key}:${q[0]},${q[1]}`;
const SIDE = [[later('north-west'), later('north'), later('north-east')], [later('west'), later('the middle'), later('east')], [later('south-west'), later('south'), later('south-east')]];
const sideOf = ([i, j]) => tr(SIDE[Math.sign(j) + 1][Math.sign(i) + 1]), stepsTo = q => Math.max(Math.abs(q[0]), Math.abs(q[1]));      // stepsTo: how many zones away
// The roads a new zone starts with: the same as the zone added last, or the nearest to that with room left.
function zoneRoads(z) { const can = zoneChoices(z), all = Object.keys(T.DETAIL), k = all.indexOf(z.roads.at(-1)); return can.find(d => all.indexOf(d) >= k) || can.at(-1) || 'top'; }
// Where to get the file of zone q: a zone of the map keeps its roads, a new one gets those that were chosen.
const zoneLinks = (J, q) => linksFor(zoneMid(J.z, q), J.z.size, J.z.size, J.z.roads[J.z.have.findIndex(x => same2(x, q))] || J.roads);
async function addZones(list) {                  // list: which zones to fetch; without packed files of the old ones, those too
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const z = growth(), all = [...(z.ready ? [] : z.have), ...list].filter((q, k, a) => a.findIndex(x => same2(x, q)) === k);
  want = {...want, again: null, link: null, join: {key: opt.city, z, list: all, got: new Map(), roads: zoneRoads(z)}}; sel = null; joins = null; hover = null; screen = 'zone'; panel.scrollTop = 0; render();
  if (all.every(q => z.have.some(x => same2(x, q)))) await getZones();      // for a new zone the person chooses the roads first
}
async function getZones() {                      // where the page may fetch by itself, nothing is left to do
  const J = want.join, todo = J.list.filter(q => !J.got.has(q.join())), many = todo.length > 1, in_ = []; J.note = '';
  for (const q of todo) {
    let text = null;
    try { text = await download(zoneLinks(J, q), tr('Getting the zone'), many ? tr('Asking OpenStreetMap for the streets, file {0} of {1}. This can take a minute or two.', in_.length + 1, todo.length) : tr('Asking OpenStreetMap for the streets. This can take a minute or two.')); }
    catch (e) { J.note = e.message; J.bad = true; render(); return; }
    if (text === null) { if (HOME) { J.note = tr('The map servers are too busy right now. Wait a minute and press Try again.'); J.bad = true; } break; }
    in_.push(text); J.got.set(q.join(), text);
  }
  if (in_.length && in_.length === todo.length) await takeZones(in_); else render();
}
// The page for adding zones, with downloads by hand when the page can't do it.
function zoneHtml() {
  const J = want.join, name = esc(mine[J.key].name), many = J.list.length > 1, km = J.z.size < 1000 ? J.z.size + ' m' : dec(J.z.size / 1000, J.z.size % 1000 ? 1 : 0) + ' km', old = q => J.z.have.some(x => same2(x, q));
  const fresh = J.list.every(old), to = J.list.find(q => !old(q)), whose = J.z.have.length > 1 ? tr('the first zone of {0}', name) : name;
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${fresh ? tr('Import {0} again', name) : tr('Import surrounding zone')}</h2>
  <p>${fresh ? tr('This map has {0} {0|zone|zones}. Download the ones you want to refresh. Your changes stay.', J.list.length) : stepsTo(to) > 1 ? tr('This adds {0}, {1} {1|zone|zones} to the {2} of {3}. Your changes stay.', km, stepsTo(to), sideOf(to), whose) : tr('This adds {0} to the {1} of {2}. Your changes stay.', km, sideOf(to), whose)}</p>
  ${J.note ? `<p class="note${J.bad ? ' bad' : ''}" id="zoneNote" role="status">${esc(J.note)}</p>` : ''}
  ${!J.z.ready && !fresh ? '<p>' + tr('Your saved map is from before zones could be added, so this first time its own file is needed as well.') + '</p>' : ''}
  ${fresh ? '' : roadsPick('zoneroads', zoneChoices(J.z), J.roads)}
  ${HOME ? '<p><button class="main" data-do="getzones">' + (J.bad ? tr('Try again') : many ? tr('Get these zones') : tr('Get this zone')) + '</button></p><p class="soft">' + tr('Or do it by hand:') + '</p>' : ''}<h3>${many ? tr('1. Download the map files') : tr('1. Download the map file')}</h3>${J.list.map(q => { const L = zoneLinks(J, q), got = J.got.has(q.join()), label = old(q) ? (same2(q, [0, 0]) ? (fresh ? tr('The first zone') : tr('The map you have')) : stepsTo(q) > 1 ? tr('Zone: {0}, {1} {1|zone|zones} away', sideOf(q), stepsTo(q)) : tr('Zone: {0}', sideOf(q))) : tr('The new zone'); return `<div style="margin-bottom:12px">${many ? `<b>${label}</b>` : ''}${got ? '<p class="better">' + tr('This file is in.') + '</p>' : `<a class="main link" href="${esc(L[0])}" target="_blank" rel="noopener">${many ? tr('Download: {0}', label) : tr('Download the map file')}</a>${L[1] ? `<p class="soft" style="margin-top:4px">${tr('Server too busy? <a href="{0}" target="_blank" rel="noopener">Use the second server</a>.', esc(L[1]))}</p>` : ''}`}</div>`; }).join('')}
  ${J.z.size > 1450 ? '<p class="soft">' + tr('A new tab can stay empty for a minute or two while the server collects the streets. The file name can start with “interpreter” or “application”. That is fine.') + '</p>' : ''}
  <h3>${many ? tr('2. Add the files here') : tr('2. Add the file here')}</h3><label id="drop" for="file"><b>${many ? tr('Choose the map files') : tr('Choose the map file')}</b><span class="soft">${many ? tr('or drop them anywhere on this page') : tr('or drop it anywhere on this page')}</span><input type="file" id="file" multiple></label>
  <p class="soft" style="margin-top:8px">${tr('The page works out which zone a file belongs to, so you can add several at once.')}</p>`;
}
// Sorts the files into their zones and joins those that touch the map. If one is still missing, say explains which.
async function takeZones(texts) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const J = want.join, {key, z} = J, say = (text, bad) => { busy = null; J.note = text; J.bad = bad; want.join = J; screen = 'zone'; render(); panel.scrollTop = 0; toast(text); }, show = (t, v) => { busy = {title: tr('Joining the zones'), plain: t, value: v}; screen = 'zone'; render(); return new Promise(r => setTimeout(r, 30)); };
  try {
    await show(tr('Working out which zones these files are.'), .02);
    const wrong = [];
    for (const t of texts) {
      const sick = faulty(t); if (sick) { wrong.push(sick + ' ' + tr('Download it again, or use the second server if there is one.')); continue; }
      const b = T.boxOf(t); if (!b) { wrong.push(tr('That file does not say which part of the map it shows. Use the download button here.')); continue; }
      const q = zoneOf(z, b); if (!q) wrong.push(tr('That file shows a different place or size, so it can’t be joined to this map.'));
      else J.got.set(q.join(), t);
    }
    const own = J.got.get('0,0');                 // a map from before zones: keep its own file right away, so that it is never asked for twice
    if (own && !mine[key].raw && z.have.length === 1) {
      const m = cities[key] || await vault('get', key); m.zoned = {at: z.at, size: z.size, have: [[0, 0]], roads: z.roads}; if (key === opt.city) map.zoned = level.zoned = m.zoned;
      try { await vault('put', rawKey(key, [0, 0]), await T.pack(own)); await vault('put', key, m); mine[key].raw = true; z.ready = true; store.set('ctl-maps', mine); } catch { m.zoned = undefined; if (key === opt.city) map.zoned = level.zoned = undefined; }
    }
    // keep what touches the map
    const have = z.have.map(q => q.slice()), roads = () => have.map((q, k) => z.roads[k] || J.roads), left = [...J.got.keys()].map(k => k.split(',').map(Number)).filter(q => !have.some(x => same2(x, q)));
    for (let k = 0; k < left.length;) { const q = left[k]; if (have.some(x => Math.abs(x[0] - q[0]) < 2 && Math.abs(x[1] - q[1]) < 2)) { have.push(q); left.splice(k, 1); k = 0; } else k++; }
    for (const q of left) { J.got.delete(q.join()); wrong.push(tr('That zone does not touch your map. Add the zone in between first.')); }
    if (have.length > z.have.length && filled(z.size, roads()) > ROOM) { for (const q of have.slice(z.have.length)) J.got.delete(q.join()); throw new Error(tr('That is too much for one map.')); }
    if (!J.got.size) throw new Error(wrong[0]);
    const files = []; let missing = false;
    for (const q of have) { const t = J.got.get(q.join()) || (mine[key].raw ? await vault('get', rawKey(key, q)) : null); if (!t) missing = true; files.push(t); }
    if (missing) return say((wrong[0] ? wrong[0] + ' ' : '') + tr('The new zone’s file is in, but it can’t show yet. Your map’s own file is still needed: use the download button below and add that file too.'), true);
    if (have.length === z.have.length && J.list.some(q => !J.got.has(q.join()) && !have.some(x => same2(x, q)))) return say((wrong[0] ? wrong[0] + ' ' : '') + tr('That was the file of the map you have. The file of the new zone is still needed.'), true);
    await rebuild(key, {at: z.at, size: z.size, have, roads: roads()}, files, J.got, show);
    const n = have.length - z.have.length; toast((n > 1 ? tr('{0} {0|zone is|zones are} joined to your map.', n) : n ? tr('The zone is joined to your map.') : tr('Your map is up to date.')) + (rebuild.lost ? ' ' + tr('{0} of your changes no longer {0|fits and was|fit and were} left out.', rebuild.lost) : '') + (wrong.length ? ' ' + wrong[0] : ''));
  } catch (e) { say(said(e.message) || tr('That map could not be read.'), true); }
}
// Makes the map anew from the files of its zones, with the person's changes on it.
async function rebuild(key, zones, files, got, show) {
  await show(tr('Reading streets and junctions.'), .05);
  const old = cities[key] || await vault('get', key), was = key === opt.city ? plan : store.get('ctl-plan-' + key), cam = {...view.cam};
  const map = await build(files, {side: old.drive_side, name: mine[key].name, zones, per: old.big && old.flow / T.lanesKm(old)}, k => show(tr('Working out how much traffic these streets can take. A large map takes a minute or two.'), .2 + .8 * k));
  const moved = was ? carry(old, map, was) : null;
  try { for (const [k, t] of got) await vault('put', `raw:${key}:${k}`, await T.pack(t)); await vault('put', key, map); } catch { throw new Error(tr('This browser has no room for the bigger map, so the saved one was left as it is.')); }
  if (moved) store.set('ctl-plan-' + key, moved.plan); rebuild.lost = moved ? moved.all - moved.kept : 0;
  cities[key] = map; mine[key] = {...mine[key], name: map.title, detail: map.detail, raw: true, reads: map.reads}; store.set('ctl-maps', mine);
  busy = null; want = {...want, join: null}; await open(key); if (got.size) { view.cam = cam; view.cam.z = 0; view.clampCam(); }
}
async function dropZone() {                      // take the zone added last off again
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const key = opt.city, z = level.zoned, have = z.have.slice(0, -1), last = z.have.at(-1); want.join = {key, z: growth(), list: [last], got: new Map()};
  const show = (t, v) => { busy = {title: tr('Removing the zone'), plain: t, value: v}; render(); return new Promise(r => setTimeout(r, 30)); };
  try {
    const files = []; for (const q of have) files.push(await vault('get', rawKey(key, q))); if (files.some(f => !f)) throw new Error(tr('The files of this map are missing. Import it again first.'));
    await rebuild(key, {at: z.at, size: z.size, have, roads: T.zoneDetails(level).slice(0, -1)}, files, new Map(), show); await vault('delete', rawKey(key, last)); toast(tr('The zone is removed.') + (rebuild.lost ? ' ' + tr('{0} of your changes {0|was|were} on it.', rebuild.lost) : ''));
  } catch (e) { busy = null; want.join = null; render(); toast(e.message); }
}
// ---- taking maps and changes to another browser ----
// How this page saves a file: as an ordinary download, or through the host where that is not allowed.
let saver = HOME ? {save: async ({filename, data}) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }} : null;
if (!HOME && window.claude?.use) window.claude.use('downloads').then(d => { saver = d; if (d && !busy && (screen === 'import' || screen === 'share' || planOpen())) render(); }, () => {});
// A file with saved maps is JSON that starts with MARK, so it can be told from a map file. It is packed with gzip and ends in .trafficlab, which
// the desktop app opens. Older ones are plain .json, and where the page can't save by itself they still are, because the host may not know the ending.
// to64: a file as base64, to put it into JSON.
const MARK = '{"city-traffic-lab":1', PACKED = HOME, ENDING = PACKED ? '.trafficlab' : '.json';
const to64 = b => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => fail(r.error); r.readAsDataURL(b); });
const changed = p => !!p && !!(Object.keys(p.nodes || {}).length || Object.keys(p.roads || {}).length || p.areas?.length || p.edges?.length || p.lots?.length || p.built?.length || p.days || p.kinds);
const cityName = (key = opt.city) => named(mine[key]?.name) || $('city').querySelector(`[value="${key}"]`).text;
// The traffic settings that travel with a city, in a link or a file, and putting them back. Anything else in them is ignored.
const giveSet = () => ({time: opt.time, volume: opt.volume, accidents: opt.accidents, pace: opt.pace});
function takeSet(q) {
  q = q || {}; if (Object.hasOwn(T.TIMES, q.time) || /^day:\w+$/.test(q.time)) opt.time = q.time; if (q.volume >= .4 && q.volume <= 2) opt.volume = q.volume;
  if (['off', 'rare', 'often'].includes(q.accidents)) opt.accidents = q.accidents; if ([5, 10, 15].includes(q.pace)) opt.pace = q.pace;
}
// Whether two plans say the same. The order of their fields changes when a plan is opened, so it doesn't count.
const inOrder = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, inOrder(o[k])])) : Array.isArray(o) ? o.map(inOrder) : o;
const alike = (a, b) => JSON.stringify(inOrder(a || blank())) === JSON.stringify(inOrder(b || blank()));
const planNow = key => key === opt.city ? plan : store.get('ctl-plan-' + key);
const shipped = async c => cities[c] || (cities[c] = JSON.parse(await own(`data/${c}.json`)));      // a built-in city as it comes with the page
// Heights in tenths of a metre, which is finer than the data, and back. null when they are damaged.
const hillsOut = H => H && {...H, v: Array.from(H.v, v => Math.round(v * 10))};
const hillsIn = H => H && Array.isArray(H.v) && H.w > 1 && H.h > 1 && H.step > 0 && H.v.length === H.w * H.h && H.v.every(Number.isFinite) && Array.isArray(H.size) && Array.isArray(H.at) ? {at: H.at, size: H.size, step: H.step, w: H.w, h: H.h, v: Float32Array.from(H.v, v => v / 10)} : null;
async function saveMaps(only) {                  // only: the key of one map or city; without it everything is saved
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const parts = [MARK + `,"saved":"${new Date().toISOString()}","maps":[`], plans = {}, levels = {}; let n = 0;
  busy = {title: tr('Saving your maps'), plain: tr('Putting your maps and changes in one file.')}; render();
  try {
    for (const key in mine) {
      if (only && key !== only) continue;
      const level = cities[key] || await vault('get', key); if (!level) { if (only) throw new Error('missing'); continue; }
      const files = {}; if (mine[key].raw) for (const q of level.zoned?.have || []) { const b = await vault('get', rawKey(key, q)); if (b) files[q.join()] = [b.type || '', await to64(typeof b === 'string' ? new Blob([b]) : b)]; }
      const hills = hillsOut(await vault('get', 'hills:' + key).catch(() => null));
      parts.push((n++ ? ',' : '') + JSON.stringify({key, ...mine[key], level, files, plan: planNow(key), ...(hills ? {hills} : {})}));
    }
    // A built-in city goes in with its map too. A later version of the page may bring another map, which these changes would not fit.
    for (const c of FILES) { const p = planNow(c); if (only ? c === only : changed(p)) { plans[c] = p || blank(); levels[c] = await shipped(c); } }
    parts.push('],"plans":' + JSON.stringify(plans) + ',"levels":' + JSON.stringify(levels) + (only ? ',"set":' + JSON.stringify(giveSet()) : '') + '}');
    const all = new Blob(parts, {type: 'application/json'}), data = PACKED ? new Blob([await T.pack(all)], {type: 'application/octet-stream'}) : all;      // octet-stream: a browser would add .gz to the name of a gzip file
    busy = null; render();
    const name = only ? cityName(only) : '', filename = (only ? slug(name) || 'my-city' : 'my-traffic-maps') + ENDING;
    await saver.save({filename, data});
    toast(only ? tr('{0} is saved in {1}, with its map and your changes.', name, filename) : tr('Saved {0} {0|map|maps} with your changes in {1}.', n, filename));
  } catch (e) { busy = null; render(); if (e?.code !== 'declined') toast(tr('The file could not be saved here.')); }
}
// The JSON in a file with saved maps, packed or not. null for any other file, '' for one that is damaged.
async function savedText(f) {
  const [a, b] = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  if (a !== 0x1f || b !== 0x8b) return (await f.slice(0, MARK.length).text()) === MARK ? f.text() : null;
  const open = () => f.stream().pipeThrough(new DecompressionStream('gzip')); let head = '';
  try {
    const r = open().getReader(), d = new TextDecoder(); while (head.length < MARK.length) { const {done, value} = await r.read(); if (done) break; head += d.decode(value, {stream: true}); } r.cancel().catch(() => {});      // only the start, because other packed files can be huge
    return head.startsWith(MARK) ? await new Response(open()).text() : null;
  } catch { return head.startsWith(MARK) || /\.trafficlab$/i.test(f.name) ? '' : null; }
}
// Maps from such a file. What is already in this browser is never overwritten.
async function loadMaps(text) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  let d; try { d = JSON.parse(text); } catch { return toast(tr('That file stops half way. Save it again.')); }
  let n = 0, same = 0, plans = 0, bad = 0, last = null; const blob = async ([type, b]) => (await fetch(`data:${type === 'application/gzip' ? type : 'text/plain'};base64,${b}`)).blob(), J = JSON.stringify, stamp = Date.now().toString(36);
  const sound = l => { try { new T.Network(T.whole(l), null); return true; } catch { return false; } };      // a map that can't be opened would only be in the way
  const keep = async (key, l, info, p) => { await vault('put', key, l); cities[key] = l; mine[key] = info; store.set('ctl-maps', mine); if (p) store.set('ctl-plan-' + key, p); last = key; };
  busy = {title: tr('Bringing in your maps'), plain: tr('Putting the maps and changes from the file in this browser.')}; render();
  await nap(30);                                  // lets the message appear
  try {
    for (const m of Array.isArray(d.maps) ? d.maps : []) {
      const l = m?.level; if (!l || !Array.isArray(l.nodes) || !Array.isArray(l.roads) || !Array.isArray(l.size) || !sound(l)) { bad++; continue; }
      let key = /^my-[\w-]{1,40}$/.test(m.key) ? m.key : 'my-' + stamp + n, name = String(m.name || l.title || 'My map').slice(0, 80);
      if (mine[key]) {                           // never over a map that is here: the same one is skipped, a changed one comes beside it
        if (alike(planNow(key), m.plan) && J(cities[key] || await vault('get', key)) === J(l)) { same++; last = last || key; continue; }
        key = key.slice(0, 30) + '-' + stamp; name += ' ' + tr('(from file)');
      }
      const files = m.files && typeof m.files === 'object' ? m.files : {}, have = l.zoned?.have || []; let raw = have.length > 0;
      for (const q of have) { const f = files[q.join()]; if (Array.isArray(f)) await vault('put', rawKey(key, q), await blob(f)); else raw = false; }
      const H = hillsIn(m.hills); if (H) await vault('put', 'hills:' + key, H).catch(() => {});
      await keep(key, l, {name, detail: T.detailOr(m.detail), raw, reads: l.reads, ...(FILES.includes(m.city) ? {city: m.city} : {}), ...(/^\w{1,20}$/.test(m.from) ? {from: m.from} : {})}, m.plan); n++;
    }
    // Changes on a built-in city. They go on the city itself when it has none here and its map is still the same. Otherwise they come as a map beside it.
    for (const c of FILES) {
      const p = d.plans?.[c]; if (!p || typeof p !== 'object') continue;
      const now = planNow(c), here = await shipped(c), l = d.levels?.[c], fits = !l || J(l) === J(here);
      if (fits && (alike(now, p) || !changed(p))) { same++; last = last || c; continue; }
      if (fits && !changed(now)) { store.set('ctl-plan-' + c, p); plans++; last = last || c; continue; }
      if (!fits && !sound(l)) { bad++; continue; }
      const twin = Object.keys(mine).find(k => mine[k].city === c && alike(planNow(k), p)); if (twin) { same++; last = last || twin; continue; }      // the file was opened before
      await keep('my-' + stamp + c, fits ? here : l, {name: $('city').querySelector(`[value="${c}"]`).dataset.en + ' ' + tr('(from file)'), detail: 'all', raw: false, reads: here.reads, ...(fits ? {city: c} : {})}, p); n++;
    }
    if (last) takeSet(d.set);
    busy = null; listMaps(); if (last) await open(last); else render();
    toast(n || plans ? n ? tr('{0} {0|map is|maps are} here, with your changes.', n) : tr('Your changes are here.') : same ? tr('Those maps are here already.') : bad ? tr('The maps in that file are damaged.') : tr('There are no maps in that file.'));
  } catch (e) { busy = null; listMaps(); render(); toast(tr('This browser has no room for all of those maps.')); }
}
// Any file that was chosen or dropped: saved maps, zones for the open map, or a new map.
async function takeFiles(list) {
  const F = [...list];
  for (const f of F) { const t = await savedText(f); if (t === '') return toast(tr('That file stops half way. Save it again.')); if (t) return loadMaps(t); }
  for (const f of F) if (/^\s*\{\s*"city-traffic-day"/.test(await f.slice(0, 200).text())) return loadDay(await f.text());
  if (!want.join || screen !== 'zone') {          // a zone next to the open map joins it, wherever the file is added
    want.join = null; const z = !busy && !want.again && growth(), L = z && F.every(f => f.size < 2.5e8) ? await Promise.all(F.map(async f => zoneOf(z, T.boxOf(await f.slice(0, 5000).text())))) : [];
    if (!L.length || !L.every(q => q && !z.have.some(x => same2(x, q)))) return takeFile(F[0]);
    want = {...want, join: {key: opt.city, z, list: [...(z.ready ? [] : z.have), ...L], got: new Map(), roads: zoneRoads(z)}}; screen = 'zone';
  }
  if (F.some(f => f.size > 2.5e8 || /\.(pbf|zip|gz|bz2)$/i.test(f.name))) return toast(tr('Use the plain .osm files from the download buttons.'));
  await takeZones(await Promise.all(F.map(f => f.text())));
}
async function takeFile(f) {
  if (f.size > 2.5e8) return toast(tr('That file is too big. Get a smaller area, or main streets only.'));
  if (/\.(pbf|zip|gz|bz2)$/i.test(f.name)) return toast(tr('Packed map files don’t work here. Use a plain .osm file.'));
  await takeMap(await f.text());
}
// Reading a map takes a while, so it happens beside the page, not in it.
async function build(text, how, step) {
  let w;
  try {
    const code = (await Promise.all(['sim.js', 'import.js'].map(own))).join('\n;');
    w = new Worker(URL.createObjectURL(new Blob([code + `;onmessage=async e=>{try{const x=e.data.text,m=Traffic.importOsm(Array.isArray(x)?await Promise.all(x.map(Traffic.unpack)):x,e.data.how);await Traffic.findFlow(m,k=>postMessage({k}),e.data.how.per);postMessage({map:m})}catch(x){postMessage({why:x.message||'That map could not be read.'})}}`], {type: 'text/javascript'})));
  } catch { const map = T.importOsm(Array.isArray(text) ? await Promise.all(text.map(T.unpack)) : text, how); await T.findFlow(map, step, how.per); return map; }
  try {
    return await new Promise((done, fail) => { w.onmessage = e => { const m = e.data; if (m.map) done(m.map); else if (m.why) fail(new Error(said(m.why))); else step(m.k); }; w.onerror = e => fail(new Error(e.message || tr('That map could not be read.'))); w.postMessage({text, how}); });
  } finally { w.terminate(); }
}
// Builds a map from a file, keeps it and opens it. When importing again, the person's changes move over to the fresh map.
async function takeMap(text) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const sick = faulty(text); if (sick) return toast(sick + ' ' + tr('Download it again, or use the second server if there is one.'));
  const show = (t, v) => { busy = {title: tr('Building your map'), plain: t, value: v}; screen = want.join ? 'zone' : 'import'; render(); return new Promise(r => setTimeout(r, 30)); };
  try {
    await show(tr('Reading streets, junctions and buildings.'), .05);
    const old = want.again, before = old && cities[old], key = old || 'my-' + Date.now().toString(36), map = await build(text, {side: want.side, name: want.mapname.trim(), detail: want.detail}, k => show(tr('Working out how much traffic these streets can take.'), .2 + .8 * k));
    if (before?.at && Math.hypot((map.at[0] - before.at[0]) * 110.574, (map.at[1] - before.at[1]) * 111.32 * Math.cos(map.at[0] * Math.PI / 180)) > (before.span || 1000) / 2000) throw new Error(tr('That file shows a different place, so the saved map was left as it is.'));
    let kept = true, moved = null;
    try { await vault('put', key, map); } catch { kept = false; }
    if (old && !kept) throw new Error(tr('This browser would not save the fresh map, so the saved one was left as it is.'));
    if (old) { const was = key === opt.city ? plan : store.get('ctl-plan-' + key); if (was) { moved = carry(before, map, was); store.set('ctl-plan-' + key, moved.plan); } }
    cities[key] = map; let raw = false;
    const wide = map.size[2] - map.size[0], b = T.boxOf(text);
    if (kept && b && Math.abs(wide - map.size[3] + map.size[1]) < wide * .03) {        // it can grow later
      map.zoned = {at: [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2], size: Math.round(wide / 10) * 10, have: [[0, 0]], roads: [map.detail]};
      try { await vault('put', rawKey(key, [0, 0]), await T.pack(text)); await vault('put', key, map); raw = true; } catch { delete map.zoned; }
    }
    mine[key] = {name: map.title, detail: map.detail, raw, reads: map.reads}; if (!kept) mine[key].lost = true; saveList();
    busy = null; want = {...want, where: '', mapname: '', side: 'auto', link: null, again: null}; listMaps(); await open(key);
    const lost = moved ? moved.all - moved.kept : 0;
    toast(old ? tr('{0} is up to date.', map.title) + (lost ? ' ' + tr('{0} of your {1} street changes no longer {0|fits and was|fit and were} left out.', lost, moved.all) : moved && (moved.all || moved.plan.areas) ? ' ' + tr('Your changes are still there.') : '') : kept ? tr('{0} is ready. It is saved under My maps.', map.title) : tr('{0} is ready, but this browser would not save it. It is gone when you close the page.', map.title));
  } catch (e) { busy = null; render(); toast(said(e.message) || tr('That map could not be read.')); }
}
// Keeps the list of maps, without those that this browser would not save.
const saveList = () => store.set('ctl-maps', Object.fromEntries(Object.entries(mine).filter(([k]) => !mine[k].lost)));
// Removes a map after a second click on the same button.
async function dropMap(key, b) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = tr('Click again to remove'); b.classList.add('worse'); toast(tr('This removes the map and your changes on it from this browser.')); return; }
  const name = mine[key].name, manage = screen === 'import';
  try { const m = cities[key] || await vault('get', key); for (const q of m?.zoned?.have || []) await vault('delete', rawKey(key, q)); await vault('delete', key); await vault('delete', 'hills:' + key); } catch {}
  delete mine[key]; delete cities[key]; store.set('ctl-maps', mine); try { localStorage.removeItem('ctl-plan-' + key); } catch {}
  if (opt.city === key) await open('london');
  listMaps(); if (manage) showImport(); toast(tr('{0} is removed.', name));
}
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', e => { if (e.dataTransfer?.files.length) { e.preventDefault(); takeFiles(e.dataTransfer.files); } });

// ---- sharing a city ----
// A link holds where the map is, which streets and junctions the plan touches, and the plan itself. Nothing is kept on a server, and because
// it all stands behind the #, not even the web host sees it. The one who opens it gets the map fresh from OpenStreetMap.
const SITE = 'https://vanord.github.io/traffic-simulator/', HASH = '#city=';
// shared: {url, name} of the link on the screen. gift: the text of a link that was opened but is not in yet.
let shared = null, gift = null, giftNote = '';
async function share() {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  const m = mine[opt.city], home = m ? m.city : opt.city, name = (m ? m.name : $('city').selectedOptions[0].dataset.en).replace(/ \(shared\)$/, ''), s = level.size, r = Math.round;
  if (!home && !level.at) return toast(tr('This map is too old for a link. Import it again first, then share it.'));
  const where = home ? {city: home} : {map: {at: level.at, size: [r(s[2] - s[0]), r(s[3] - s[1])], side: level.drive_side, flow: level.flow, detail: T.detailOf(level), ...(level.zoned?.have.length > 1 ? {zones: level.zoned} : {})}};
  const turn = opt.city, text = await T.toLink({v: 1, name, ...where, plan, marks: T.marksOf(level, plan), set: giveSet()});
  if (busy || turn !== opt.city) return;
  shared = {name, own: !home, url: (HOME && location.protocol === 'https:' ? location.origin + location.pathname : SITE) + HASH + text};
  pen = null; pave = null; brush = null; sel = null; joins = null; result = null; want.join = null; screen = 'share'; panel.scrollTop = 0; render(); copyLink();
}
function copyLink() { (navigator.clipboard ? navigator.clipboard.writeText(shared.url) : Promise.reject()).then(() => toast(tr('The link is copied. Paste it in a message.')), () => { $('sharelink')?.select(); toast(tr('Copy the marked link.')); }); }
function shareHtml() {
  const n = shared.url.length, what = changed(plan);
  return `<button class="back" data-do="back">${tr('Back')}</button><h2>${tr('Share {0}', esc(named(shared.name)))}</h2><p>${what ? tr('Whoever opens this link sees your city with all your changes and can go on from there.') : tr('Whoever opens this link sees your city and can go on from there.')} ${tr('Your own copy stays as it is.')}${what ? '' : ' ' + tr('You have not changed anything on it yet.')}</p>
  <label for="sharelink" class="soft">${tr('Link to your city')}</label><input class="text" id="sharelink" readonly value="${esc(shared.url)}" onfocus="this.select()">
  <p style="margin-top:12px"><button class="main" data-do="copylink">${tr('Copy the link')}</button></p>${navigator.share ? `<p><button class="full" data-do="sendlink">${tr('Send it with an app')}</button></p>` : ''}
  ${n > 2000 ? `<p class="note">${tr('This link is {0} characters long, and some chat apps cut off long messages. If it does not open for the other person, send it by email.', n.toLocaleString(T.langNow()))}</p>` : ''}
  <p class="soft">${shared.own ? tr('The link holds the place on the map, your changes and areas, the time of day and the amount of traffic.') : tr('The link holds the city, your changes and areas, the time of day and the amount of traffic.')} ${tr('Nothing is stored online.')}${shared.own ? ' ' + tr('The streets come fresh from OpenStreetMap when the link is opened, which takes from ten seconds to a few minutes for a large map.') : ''}</p>
  <p class="soft">${tr('If you change something later, share it again: this link keeps showing the city as it is now.')}</p>
  ${saver ? `<h3>${tr('Or as a file')}</h3><p class="soft">${tr('The file holds the whole city: its map with all zones, its name, your changes and the traffic settings. Open it in another browser or in the desktop app.')}</p><button class="full" data-do="savemap">${tr('Save this city to a file')}</button>` : ''}`;
}
const shutGift = () => { if (location.hash.startsWith(HASH)) history.replaceState(null, '', location.pathname + location.search); };
function giftHtml() { return `<h2>${tr('A city was shared with you')}</h2><p class="note bad">${esc(said(giftNote))}</p><p><button class="main" data-do="gift">${tr('Try again')}</button></p><p><button class="full" data-do="nogift">${tr('Not now')}</button></p>`; }
// Checks what a link says about its map: numbers only, and no larger than the page can build itself.
function giftMap(m) {
  const num = (v, a, b) => { if (!Number.isFinite(v) || v < a || v > b) throw new Error('bad map'); return v; }, at = q => [num(q?.[0], -84, 84), num(q?.[1], -180, 180)];
  const z = m.zones, o = {at: at(m.at), size: [num(m.size?.[0], 100, 200000), num(m.size?.[1], 100, 200000)], side: m.side === 'left' ? 'left' : 'right', flow: num(m.flow, 50, 200000)}; o.detail = T.detailFor(Math.max(...o.size), m.detail);
  if (z) { o.zones = {at: at(z.at), size: num(z.size, 100, T.DETAIL.top.max), have: z.have.slice(0, 400).map(q => [num(q[0], -99, 99), num(q[1], -99, 99)].map(Math.round))}; o.zones.roads = o.zones.have.map((q, k) => T.detailFor(o.zones.size, z.roads?.[k])); if (!o.zones.have.length || filled(o.zones.size, o.zones.roads.slice(1)) > ROOM) throw new Error('bad map'); }
  else if (Math.max(...o.size) > T.DETAIL.top.max) throw new Error('bad map');
  return o;
}
// Opens a shared city as a map of its own, so that nothing the person has here is overwritten.
async function openShared(text) {
  if (busy) return toast(tr('Wait for the test to finish, or cancel it.'));
  gift = text; let s, M, h = 5381; for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) >>> 0;
  const from = h.toString(36) + text.length, had = Object.keys(mine).find(k => mine[k].from === from);
  if (had) { gift = null; shutGift(); await open(had); return toast(tr('You have opened this link before. Here is that city, with anything you changed since.')); }
  try { s = await T.fromLink(text); if (s?.v !== 1 || !s.plan || typeof s.plan !== 'object') throw new Error(); if (!FILES.includes(s.city)) M = giftMap(s.map); }
  catch { gift = null; shutGift(); return toast(tr('That link is not complete, so the shared city can’t be opened. Ask for it again.')); }
  const name = String(s.name || 'My map').slice(0, 70), show = (t, v) => { busy = {title: tr('Opening the shared city'), plain: t, value: v}; render(); return new Promise(r => setTimeout(r, 30)); };
  try {
    let map, files = [];
    if (M) {
      const Z = M.zones; want = {...want, again: null, join: null, link: null, detail: M.detail, span: String(Math.max(...M.size))};      // bigMap() reads the detail from there
      for (const q of Z ? Z.have : [[0, 0]]) {
        const t = await download(Z ? linksFor(zoneMid(Z, q), Z.size, Z.size, Z.roads[files.length]) : linksFor(M.at, ...M.size), tr('Opening the shared city'), Z ? tr('Asking OpenStreetMap for the streets, file {0} of {1}. This can take a minute or two.', files.length + 1, Z.have.length) : Math.max(...M.size) > 1450 ? tr('Asking OpenStreetMap for the streets. This can take a minute or two.') : tr('Asking OpenStreetMap for the streets. This can take ten seconds.'));
        if (t === null) throw new Error(tr('The map servers do not answer right now. Wait a minute and try again.')); files.push(t);
      }
      await show(tr('Reading streets, junctions and buildings.'), .3);
      map = await build(Z ? files : files[0], {side: M.side, name, flow: M.flow, detail: M.detail, ...(Z ? {zones: Z} : {})}, () => {});
    } else map = JSON.parse(await own(`data/${s.city}.json`));
    await show(tr('Putting the changes on the map.'), .8);
    const Z = map.zoned || M && Math.abs(M.size[0] - M.size[1]) < M.size[0] * .03 && {at: M.at, size: Math.round(M.size[0] / 10) * 10, have: [[0, 0]], roads: [map.detail]};      // it can grow later
    if (Z) map.zoned = Z;                         // before whole(), which takes a copy
    const moved = T.carryPlan(T.mapOfMarks(s.marks || {}, M ? M.at : undefined), T.whole(map), s.plan); moved.plan.form = 2;
    const key = 'my-' + Date.now().toString(36), info = {name: name + ' (shared)', detail: M ? map.detail : 'all', raw: false, reads: map.reads, from, ...(M ? {} : {city: s.city})};
    try { if (Z) { for (let k = 0; k < files.length; k++) await vault('put', rawKey(key, Z.have[k]), await T.pack(files[k])); } await vault('put', key, map); info.raw = !!Z; } catch { info.lost = true; }
    cities[key] = map; mine[key] = info; saveList(); store.set('ctl-plan-' + key, moved.plan);
    takeSet(s.set);
    busy = null; gift = null; shutGift(); listMaps(); await open(key); tab = changed(plan) ? 'plan' : 'city'; render();
    const lost = moved.all - moved.kept;
    toast(`${lost ? tr('{0} is open. {1} of its {2} changes no longer fit, because the streets on OpenStreetMap are different now.', named(name), lost, moved.all) : changed(plan) ? tr('{0} is open, with all its changes.', named(name)) : tr('{0} is open.', named(name))} ${info.lost ? tr('This browser would not save it, so it is gone when you close the page.') : tr('It is saved under My maps.')}`);
  } catch (e) { busy = null; giftNote = e.message || tr('The shared city could not be opened.'); screen = 'gift'; sel = null; render(); }
}
const giftIn = () => location.hash.startsWith(HASH) && openShared(location.hash.slice(HASH.length));
$('share').addEventListener('click', share); addEventListener('hashchange', giftIn);

// ---- languages ----
// Writes everything in the language that was chosen, or in the browser's when that is left to it. opt.lang: a key of T.LANGS or 'auto'.
const tables = {en: {}}; let asked = 0;             // translations that are here already; number of the latest speak()
async function speak() {
  const turn = ++asked; let k = Object.hasOwn(T.LANGS, opt.lang) ? opt.lang : T.guess();
  try { tables[k] = tables[k] || JSON.parse(await own(`lang/${k}.json`)); } catch { k = 'en'; }
  if (turn !== asked) return;
  T.setLang(k, tables[k]); document.documentElement.lang = k;
  if (k === 'en' && opt.lang in T.LANGS && opt.lang !== 'en') toast('That language did not load, so the page is in English.');
  for (const e of document.querySelectorAll('[data-tr]')) { e.dataset.en ??= e.textContent; e.textContent = tr(e.dataset.en); }
  for (const e of document.querySelectorAll('[data-tr-label]')) { e.dataset.enLabel ??= e.getAttribute('aria-label'); e.setAttribute('aria-label', tr(e.dataset.enLabel)); }
  const box = $('lang'); box.replaceChildren(new Option(T.LANGS[T.guess()] + ' (auto)', 'auto'), ...Object.entries(T.LANGS).map(([k, l]) => new Option(l, k))); box.value = Object.hasOwn(T.LANGS, opt.lang) ? opt.lang : 'auto';
  // what was made in the other language
  tried = null; if (draft) draft.why = check(level, draft.plan, base); if (pave && pave.pts.length) paved();
  bar(); themed(); listMaps(); for (const n of view.names || []) n.w = undefined; if (sim) { render(); stats(); }
}
const begun = speak().then(async () => { requestAnimationFrame(frame); await open(FILES.includes(opt.city) || mine[opt.city] ? opt.city : 'london'); giftIn(); });
window.lab = {get s() { return {plan, net, sim, joins, draft, view, sel, result, tried, busy}; }, choose, edit, takeMap,
  // For the desktop app: opens a saved city from an address, once the page has started.
  async openFile(url, name) { await begun; try { const r = await fetch(url); if (!r.ok) throw new Error(); await takeFiles([new File([await r.blob()], name)]); } catch { toast(tr('That file could not be opened.')); } }};
}
