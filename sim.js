// The traffic model. It knows nothing about the screen, so it runs the same in the page, in a worker and in Node.
// Units: metres, seconds, metres per second. Screen y points down.
(function (root) {
'use strict';
// The constants of the driving model.
// DT: length of one step. LANE: lane width. GAP: space between standing vehicles. HEADWAY: seconds kept to the vehicle ahead.
// BRAKE: comfortable braking. PATIENCE: seconds a driver gives way before pushing in. FAIR: after this wait, others let a driver in. KNOT: after this many seconds, drivers who all wait for each other sort it out.
// MIN_GREEN: a green lasts at least this long before it may be skipped.
const DT = 0.1, LANE = 3.2, GAP = 2, HEADWAY = 1.2, BRAKE = 2.8, PATIENCE = 15, FAIR = 60, KNOT = 2, MIN_GREEN = 6;
// AMBER, ALL_RED, GREEN: signal times. CROSSING: room for a crossing in front of a junction. U_TURN: turns sharper than this (radians)
// are not offered. SHORT: links shorter than this get no light of their own. STUCK: seconds on one link, beyond the normal time, that
// count as stuck. DOME, ROUND: radius of a mini roundabout's circle and of the path round it. BUS_EVERY, DWELL: seconds between buses
// of one line, and at a stop.
const AMBER = 3, ALL_RED = 2, GREEN = 18, CROSSING = 3, U_TURN = 2.75, SHORT = 21, STUCK = 60, DOME = 2, ROUND = 3.7, BUS_EVERY = 480, DWELL = 12;
// EASE: how gently drivers brake for a lower speed limit or a bump, m/s². BUMP: speed over a bump, and for long vehicles.
const EASE = 1.5, BUMP = 5.5, BUMP_LONG = 4.2;
// Crossings with lights for people on foot, called walks here. WALK: what a new one is set to, in seconds. delay: from pressing the button until the
// lights begin to change. rest: from the end of one green for people to the start of the next, at least. green: how long that green is. every: how often
// somebody comes, on average. HALF: half the width of a crossing. WAIT_LINE: from its middle to the line where vehicles wait. PACE: walking speed, m/s.
// kind: 'zebra' is a crossing without lights: vehicles give way to people, and of the times only every counts. kind: 'guard' is a place where a school guard stops
// the traffic for children: rest is then the time from one stop to the next. GUARD: what a new one is set to. SCHOOL_HOURS: when children go to school and back, in minutes
// since midnight. A guard is there only then. A crossing with school: seconds is a school crossing: somebody comes that often in these hours, instead of every. LOOK: seconds that people look before they step off.
// ALL_STOP: seconds between red for vehicles and green for people. MIN_GO: vehicles always get at least this long. WALK_MOST: the largest values.
const WALK = {delay: 5, rest: 30, green: 8, every: 60}, WALK_MOST = {delay: [0, 120], rest: [5, 300], green: [4, 60], every: [3, 3600]}, HALF = 1.5, WAIT_LINE = 3, PACE = 1.3, ALL_STOP = 1, MIN_GO = 5, LOOK = 1, GUARD = {rest: 60, green: 8, every: 10}, SCHOOL_HOURS = [[480, 540], [900, 930]];
// Traffic that only passes through prefers main roads. To these drivers, streets up to rank LOCAL feel twice as long (SHUN more of the real
// time), streets slower than CALM (m/s) feel longer too, and every bump feels like JOLT more seconds. Queues count as they are, so a jam on
// the main road still sends them through the small streets. All of these are estimates.
const LOCAL = 2, SHUN = 1, CALM = 50 / 3.6, JOLT = 8;
// Rank of a street: who has priority at a junction without signs, and (through DEMAND) how much traffic comes in where it meets the map edge.
const RANKS = {motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 1, living_street: 0};
const DEMAND = [0.5, 0.6, 1, 2, 3, 5, 6, 8];
// accel: m/s². eager: share of the speed limit the driver aims for. bend: top speed in a tight turn. share: how common it is, as a weight.
// ride: carries passengers, so the trip gets the reason "ride".
const TYPES = [
  {name: 'Fast car', length: 4.5, width: 1.9, accel: 3.6, eager: 1.2, bend: 7, share: 8, paint: ['#e23b2e', '#f2b705']},
  {name: 'City car', length: 3.8, width: 1.7, accel: 2.3, eager: 1, bend: 5.8, share: 44, paint: ['#f4f4f2', '#8fb8de', '#9ccc9c']},
  {name: 'Big SUV', length: 5, width: 2, accel: 2.1, eager: 1, bend: 5.2, share: 22, paint: ['#4a5568', '#8d99ae']},
  {name: 'Small bus', ride: 1, length: 7, width: 2.2, accel: 1.6, eager: .95, bend: 4.4, share: 5, paint: ['#f0dfa0']},
  {name: 'Coach', ride: 1, length: 12, width: 2.5, accel: 1.2, eager: .9, bend: 3.6, share: 3, paint: ['#3f7fd0']},
  {name: 'Lorry', length: 10, width: 2.5, accel: 1, eager: .85, bend: 3.4, share: 12, paint: ['#d9d4c7', '#b98a5a']},
  {name: 'City bus', length: 11, width: 2.5, accel: 1.2, eager: .9, bend: 3.6, share: 0, paint: ['#d0142e']}];
// Indexes into TYPES.
const LORRY = 5, CITY_BUS = 6;
const isBus = t => t === 3 || t === 4 || t === CITY_BUS;
// Why people drive. enough: with about this many such places on the map, most drivers find theirs here.
const WHY = {
  home: {label: 'Home', color: '#f2c230', enough: 10}, work: {label: 'Work', color: '#3f7fd0', enough: 10}, school: {label: 'School', color: '#a86fe0', enough: 1.5},
  shop: {label: 'Shopping', color: '#f0862e', enough: 3}, fast: {label: 'Fast food', color: '#e23b2e', enough: 2}, eat: {label: 'Restaurant or café', color: '#e573b5', enough: 3},
  pub: {label: 'Pub or bar', color: '#8a5a32', enough: 2}, hospital: {label: 'Hospital or doctor', color: '#1fb5a6', enough: 1},
  own: {label: 'Your own kinds of place', color: '#17a2d6', enough: 1},
  parking: {label: 'Car park', color: '#7f95f0', enough: 1}, fly: {label: 'Airport', color: '#8fd0e8', enough: 1}, rail: {label: 'Train station', color: '#c98b8b', enough: 1},
  pass: {label: 'Passing through', color: '#c3cad0'}, goods: {label: 'Delivery', color: '#9a7b4f'}, ride: {label: 'Coach or minibus trip', color: '#9dc03b'}};
// What a drawn area can be marked as, with its typical traffic: vehicles an hour [coming, leaving] for a place of `ha` hectares.
// A bigger or smaller outline scales that, between `lo` and `hi` times.
const KINDS = {
  home: {label: 'Housing estate', name: 'Housing', ha: 1, lo: .2, hi: 100, night: [3, 2], morning: [6, 18], school: [8, 14], midday: [9, 9], evening: [21, 12]},
  work: {label: 'Offices or factory', name: 'Work', ha: 1, lo: .2, hi: 40, night: [1, 2], morning: [130, 20], school: [30, 25], midday: [30, 30], evening: [25, 120]},
  school: {label: 'School', name: 'School', ha: 2, lo: .5, hi: 3, night: [0, 0], morning: [160, 140], school: [130, 150], midday: [15, 15], evening: [25, 30]},
  shop: {label: 'Shops or supermarket', name: 'Shops', ha: 1.5, lo: .3, hi: 6, night: [15, 15], morning: [70, 50], school: [150, 150], midday: [170, 165], evening: [185, 175]},
  fast: {label: 'Fast food', name: 'Fast food', ha: .3, lo: .5, hi: 3, night: [30, 32], morning: [60, 58], school: [45, 45], midday: [80, 78], evening: [55, 53]},
  eat: {label: 'Restaurant or café', name: 'Restaurant', ha: .3, lo: .5, hi: 3, night: [5, 15], morning: [10, 8], school: [15, 15], midday: [30, 25], evening: [30, 18]},
  pub: {label: 'Pub or bar', name: 'Pub', ha: .2, lo: .5, hi: 3, night: [10, 25], morning: [1, 1], school: [8, 6], midday: [12, 10], evening: [38, 19]},
  hospital: {label: 'Hospital', name: 'Hospital', ha: 4, lo: .3, hi: 3, night: [30, 35], morning: [175, 85], school: [120, 140], midday: [120, 120], evening: [80, 175]},
  parking: {label: 'Car park', name: 'Car park', lot: true}};
// The types of car park. why: what the trips there are for. like: the kind of place whose hours it follows. turn: vehicles in and out in the busiest
// hour, for each parking place. taken: the share of places that is taken when the traffic starts. All of these are estimates.
const LOTS = {
  general: {label: 'General', why: 'parking', like: 'shop', turn: 1, taken: {night: .15, morning: .35, school: .7, midday: .7, evening: .6}},
  hospital: {label: 'Hospital', why: 'hospital', like: 'hospital', turn: .8, taken: {night: .2, morning: .5, school: .8, midday: .85, evening: .6}},
  shop: {label: 'Shops', why: 'shop', like: 'shop', turn: 1.5, taken: {night: .05, morning: .25, school: .6, midday: .65, evening: .65}},
  airport: {label: 'Airport', why: 'fly', like: 'hospital', turn: .15, taken: {night: .7, morning: .7, school: .75, midday: .75, evening: .75}},
  rail: {label: 'Train station', why: 'rail', like: 'work', turn: .5, taken: {night: .1, morning: .3, school: .85, midday: .85, evening: .75}}};
// PLACES: a car park without a number of places has this many. MOST_PLACES: the highest number. WALK_ON: how far away, in metres, drivers look for another one.
const PLACES = 40, MOST_PLACES = 20000, WALK_ON = 800;
// SWAP: the highest share of the usual trips that may use a car park of the map in place of stopping right at the door.
const SWAP = .7;
// FAR_STREET: a car park of the map needs a street this close, in metres.
const FAR_STREET = 250;
const lotOf = a => LOTS[Object.hasOwn(LOTS, a.use || '') ? a.use : 'general'], placesOf = a => a.places ?? PLACES;
// How many places fit into an outline: about 25 m² each, with the lanes between them.
const fitting = pts => clamp(Math.round(Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 250) * 5, 5, MOST_PLACES);
// Traffic by time of day. busy: how much there is, compared with midday. why: the reasons people drive, as shares.
// mix: passing through, coming in, going out, staying inside. tide: 1 from homes to jobs, -1 back. back: where people going home come from.
const TIMES = {
  night: {label: 'Night', mix: [.72, .1, .1, .08], tide: 0, busy: .35, why: {home: .44, work: .12, shop: .06, fast: .11, eat: .05, pub: .16, hospital: .06}, back: {work: .3, pub: .35, eat: .15, fast: .1, hospital: .1}},
  morning: {label: 'Morning rush', mix: [.45, .4, .08, .07], tide: 1, busy: 1.3, why: {home: .05, work: .62, school: .14, shop: .08, fast: .03, eat: .03, hospital: .05}, back: {work: .4, shop: .2, school: .3, hospital: .1}},
  school: {label: 'School run', mix: [.4, .3, .2, .1], tide: 0, busy: 1.1, why: {home: .3, work: .14, school: .34, shop: .11, fast: .03, eat: .03, hospital: .05}, back: {school: .7, shop: .2, work: .1}},
  midday: {label: 'Midday', mix: [.58, .17, .15, .1], tide: 0, busy: 1, why: {home: .25, work: .2, school: .03, shop: .25, fast: .09, eat: .1, pub: .02, hospital: .06}, back: {shop: .45, work: .2, eat: .12, fast: .08, hospital: .1, school: .05}},
  evening: {label: 'Evening rush', mix: [.45, .08, .4, .07], tide: -1, busy: 1.3, why: {home: .6, work: .04, school: .02, shop: .14, fast: .06, eat: .07, pub: .05, hospital: .02}, back: {work: .72, shop: .18, school: .03, hospital: .03, eat: .04}}};
// ---- a whole day, hour by hour ----
// A day says for every hour how busy each kind of place is, in percent of its busiest hour on an ordinary weekday. 24 numbers, from midnight.
// pass is the traffic that only crosses the map. Homes have no row: their traffic follows from where people go and come back from.
// A day is {name, hours: {work: [24 numbers], school: ...}}. All numbers here are estimates.
const WEEKDAY = {
  work: [3, 2, 2, 3, 6, 18, 45, 85, 100, 60, 35, 32, 38, 38, 36, 42, 65, 100, 60, 28, 18, 14, 12, 6],
  school: [0, 0, 0, 0, 0, 0, 4, 30, 100, 20, 5, 6, 10, 8, 25, 100, 40, 15, 10, 6, 4, 2, 0, 0],
  shop: [2, 1, 1, 1, 2, 4, 10, 22, 34, 55, 75, 88, 95, 92, 88, 88, 95, 100, 85, 60, 38, 20, 9, 4],
  fast: [30, 18, 10, 6, 6, 12, 28, 50, 60, 45, 45, 70, 100, 90, 60, 55, 60, 75, 85, 80, 70, 60, 50, 40],
  eat: [10, 5, 2, 1, 2, 6, 15, 28, 34, 35, 45, 65, 95, 90, 55, 45, 50, 70, 95, 100, 85, 60, 40, 20],
  pub: [45, 20, 6, 0, 0, 0, 0, 0, 0, 0, 4, 18, 35, 35, 28, 28, 40, 65, 85, 95, 100, 95, 90, 75],
  hospital: [14, 11, 10, 10, 11, 16, 32, 65, 95, 100, 95, 92, 85, 88, 92, 95, 85, 75, 50, 40, 32, 26, 22, 18],
  pass: [14, 10, 9, 10, 16, 34, 62, 92, 100, 84, 76, 78, 80, 80, 84, 94, 100, 100, 82, 60, 46, 36, 28, 20]};
const CLOSED = Array(24).fill(0), part = (k, f) => WEEKDAY[k].map(v => Math.round(v * f));
const SATURDAY = {
  work: part('work', .25), school: CLOSED, hospital: part('hospital', .5),
  shop: [3, 2, 1, 1, 2, 4, 9, 20, 45, 80, 112, 130, 135, 135, 132, 125, 112, 92, 70, 50, 34, 20, 10, 5],
  fast: [50, 40, 28, 15, 8, 10, 18, 32, 48, 55, 65, 90, 120, 118, 95, 82, 85, 100, 112, 110, 98, 85, 75, 65],
  eat: [25, 12, 5, 2, 2, 4, 8, 18, 35, 55, 70, 88, 118, 118, 90, 72, 75, 95, 125, 135, 125, 95, 65, 40],
  pub: [85, 50, 20, 4, 0, 0, 0, 0, 0, 2, 10, 35, 60, 68, 65, 65, 75, 95, 115, 135, 145, 145, 140, 120],
  pass: [22, 17, 13, 11, 13, 20, 32, 46, 62, 78, 88, 92, 92, 88, 85, 84, 84, 82, 74, 60, 48, 40, 36, 30]};
const DAYS = {
  weekday: {name: 'Weekday, schools open', hours: WEEKDAY},
  holiday: {name: 'Weekday, schools closed', hours: {...WEEKDAY, work: part('work', .88), school: CLOSED, shop: part('shop', 1.1), eat: part('eat', 1.1), pass: part('pass', .95)}},
  saturday: {name: 'Saturday', hours: SATURDAY},
  sunday: {name: 'Sunday', hours: {...SATURDAY, work: part('work', .15), hospital: part('hospital', .4), shop: [3, 2, 1, 1, 1, 2, 5, 10, 22, 50, 95, 112, 115, 112, 105, 90, 45, 25, 20, 16, 12, 8, 5, 3],
    pub: [90, 55, 22, 5, 0, 0, 0, 0, 0, 2, 10, 40, 75, 85, 80, 75, 75, 78, 78, 75, 68, 58, 42, 25], pass: [24, 18, 13, 10, 10, 13, 20, 30, 42, 58, 74, 82, 84, 82, 80, 80, 82, 78, 68, 54, 42, 32, 24, 18]}},
  christmas: {name: 'Christmas shopping', hours: {...SATURDAY, shop: [4, 2, 1, 1, 2, 6, 15, 40, 90, 140, 175, 190, 195, 195, 195, 195, 190, 180, 165, 145, 115, 70, 25, 8],
    fast: SATURDAY.fast.map(v => Math.round(v * 1.2)), eat: SATURDAY.eat.map(v => Math.round(v * 1.2))}}};
// Percent of a place's vehicles that are arriving, by hour; the rest are leaving. Only the amount can be edited, not this.
const ARRIVING = {
  work: [30, 30, 35, 50, 80, 88, 90, 90, 87, 75, 58, 52, 48, 54, 48, 38, 25, 17, 20, 28, 35, 35, 30, 25],
  school: [50, 50, 50, 50, 50, 60, 70, 60, 53, 50, 50, 50, 50, 50, 55, 47, 40, 45, 50, 45, 35, 30, 30, 30],
  shop: [40, 40, 50, 60, 65, 65, 62, 60, 58, 56, 54, 52, 51, 50, 50, 50, 51, 51, 49, 46, 42, 38, 35, 35],
  fast: Array(24).fill(50),
  eat: [10, 10, 20, 50, 60, 60, 60, 57, 54, 52, 55, 60, 57, 47, 38, 45, 55, 62, 62, 57, 45, 32, 22, 15],
  pub: [15, 10, 5, 50, 50, 50, 50, 50, 60, 70, 75, 70, 60, 50, 46, 50, 62, 68, 68, 64, 57, 45, 32, 22],
  hospital: [46, 46, 46, 48, 55, 65, 74, 72, 67, 58, 54, 51, 50, 50, 48, 46, 41, 32, 46, 42, 35, 32, 36, 42]};
// Vehicles of all places of a kind together in their busiest hour, as a share of the map's traffic at midday (level.flow).
// A little below the rush hours in TIMES: those last 20 minutes in a test, but on a day the rush goes on for hours, and streets that are full
// for that long would stay locked until the night.
const VOLUME = {work: .35, school: .175, shop: .16, fast: .053, eat: .062, pub: .053, hospital: .062, pass: .49};
// The hour that stands for each time of day, for places that only have hours.
const CLOCK = {night: 2, morning: 8, school: 15, midday: 12, evening: 17};
// Vehicles an hour of a marked place in its busiest hour, arriving and leaving together, from KINDS.
const PEAK = Object.fromEntries(Object.keys(KINDS).filter(k => !KINDS[k].lot).map(k => [k, Math.max(...Object.keys(CLOCK).map(t => KINDS[k][t][0] + KINDS[k][t][1]))]));
// All places of the map together at hour h of a day: [arriving, leaving] by kind.
const moves = (day, h) => Object.fromEntries(Object.keys(ARRIVING).map(k => { const v = VOLUME[k] * (day.hours[k] || WEEKDAY[k])[h] / 100, a = ARRIVING[k][h] / 100; return [k, [v * a, v * (1 - a)]]; }));
const both = m => Object.values(m).reduce((s, v) => [s[0] + v[0], s[1] + v[1]], [0, 0]);
const BUSIEST = Array.from({length: 24}, (_, h) => both(moves(DAYS.weekday, h))).reduce((a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
// The same numbers as an entry of TIMES, but for one hour of a day.
function hourOf(day, h) {
  const m = moves(day, h), [go, back] = both(m), pass = VOLUME.pass * (day.hours.pass || WEEKDAY.pass)[h] / 100, all = go + back + pass || 1e-6, tide = (go - back) / (go + back || 1), stay = (.14 + .1 * (1 - Math.abs(tide))) * (go + back);
  const why = {home: back || 1e-9}, from = {}; for (const k in m) { why[k] = m[k][0]; from[k] = m[k][1] || 1e-9; }
  return {busy: all, tide, mix: [pass, (go + back - stay) / 2, (go + back - stay) / 2, stay].map(v => v / all), why, back: from, home: [back / BUSIEST[1], go / BUSIEST[0]]};
}
// How busy the whole map is at each hour, compared with midday.
const busyBy = day => Array.from({length: 24}, (_, h) => hourOf(day, h).busy);

// A day may say itself how much traffic there is: amount: [[minute it starts, percent], ...], the first one at 0. Each lasts until the next one,
// the last one until midnight. 100 is the map's traffic at midday. hours then only decides where people go, not how many there are.
const MOST = 500, LONGEST = 96;                                 // the highest percentage and the most times of a day
const amountAt = (A, minute) => { let v = A[0][1]; for (const [m, x] of A) if (m <= minute) v = x; return v; };
// Puts a list of times in order: whole minutes, each once, from 0:00 on. Before the first time the last one still counts, as it runs on past midnight.
// null when there is nothing usable in it.
function tidyAmount(list) {
  const by = new Map(); if (!Array.isArray(list)) return null;
  for (const x of list) { if (!Array.isArray(x) || x[0] === null || x[1] === null) continue; const m = Math.round(+x[0]), v = +x[1]; if (m >= 0 && m < 1440 && isFinite(v)) by.set(m, Math.round(clamp(v, 0, MOST))); }
  const A = [...by].sort((a, b) => a[0] - b[0]).slice(0, LONGEST); if (!A.length) return null;
  if (A[0][0]) A.unshift([0, A.at(-1)[1]]); return A;
}

// Chance per second that something breaks down somewhere on the map.
const ACCIDENTS = {off: 0, rare: 1 / 600, often: 1 / 150};

// ---- small geometry helpers; a point is [x, y] ----
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (a, b) => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const angleTo = (a, b) => Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b));   // positive turns clockwise on screen
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Distance from the start to every point of a line. Most code keeps a line (pts) together with this list (cum).
function lengths(p) { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + dist(p[i - 1], p[i])); return c; }
// The point s metres along line p, whose distances are c.
function sample(p, c, s) {               // runs on in a straight line past either end
  let i = 1; const n = p.length - 1;
  while (i < n && c[i] < s) i++;
  const seg = c[i] - c[i - 1], a = p[i - 1], b = p[i];
  if (seg < 1e-4) return [a[0], a[1]];
  const k = (s - c[i - 1]) / seg;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
// The part of a line between s0 and s1 metres.
function cut(p, s0, s1) {
  const c = lengths(p), o = [sample(p, c, s0)];
  for (let i = 0; i < p.length; i++) if (c[i] > s0 + .3 && c[i] < s1 - .3) o.push(p[i]);
  o.push(sample(p, c, s1));
  return o;
}
// A line that runs beside p, off metres away. Lanes are made this way from the middle of their street.
function offsetLine(p, off) {            // positive lies on the driver's right
  if (Math.abs(off) < .01) return p.slice();
  return p.map((q, i) => {
    const d1 = i < p.length - 1 ? unit(q, p[i + 1]) : unit(p[i - 1], q), d0 = i ? unit(p[i - 1], q) : d1;
    let m = unit([0, 0], [d0[0] + d1[0], d0[1] + d1[1]]);
    if (!m[0] && !m[1]) m = d1;
    const k = clamp(1 / Math.max(dot(m, d0), .5), 1, 1.5);
    return [q[0] - m[1] * off * k, q[1] + m[0] * off * k];
  });
}
// Distance from a point to the stretch a-b.
function pointSeg(p, a, b) {
  const x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y;
  const t = l ? clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l, 0, 1) : 0;
  return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t);
}
// Distance between two stretches, 0 when they cross.
function segSeg(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}
// Repeatable random numbers (mulberry32). Tests depend on them: the same seed gives the same trips.
function random(seed) {
  let s = seed >>> 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function pick(weights, r) {              // index drawn in proportion to its weight
  let sum = 0; for (const w of weights) sum += w;
  r *= sum;
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
}

// ---- what stands along a street ----
// A street of a map can have bumps: [m], walks: [m] (crossings with lights), limits: {dir: [[m, kmh]]} and noLorry, as in a plan, see Network. A plan adds
// things of its own, and takes away those of the map with off: {bumps: [m], walks: [m], limits: {dir: [m]}}. So a plan from before the map had them
// still means the same. SAME: how far off may be from the thing it takes away. BESIDE: one of the plan this close stands in place of the one of the map.
const SAME = 5, BESIDE = {bump: 12, walk: 15, limit: 12};
// Everything of one kind ('bump', 'walk' or 'limit') along a street, in order: [{m: metres, q: as it is in a plan, own: which one in the plan, or -1 for the map's}].
// r: the street of the map. e: its changes. A limit that the plan sets for the whole street also replaces the signs of the map.
function postsAlong(r, e, kind, d) {
  const of = o => (kind === 'limit' ? o?.limits?.[d] : o?.[kind + 's']) || [], metres = q => typeof q === 'number' ? q : kind === 'limit' ? q[0] : q.at, off = (kind === 'limit' ? e?.off?.limits?.[d] : e?.off?.[kind + 's']) || [];
  const own = of(e).map((q, k) => ({m: metres(q), q, own: k})), theirs = kind === 'limit' && e?.kmh ? [] : of(r).map(q => ({m: metres(q), q: kind === 'walk' ? {at: q, ...WALK} : q, own: -1}));
  return [...own, ...theirs.filter(x => !off.some(m => Math.abs(m - x.m) < SAME) && !own.some(y => Math.abs(y.m - x.m) < BESIDE[kind]))].sort((a, b) => a.m - b.m);
}
// The things of a map along the part of a street from s to e metres. full: the length of the whole street. A limit that counts at the start of the part goes along.
function postsIn(r, s, e, full) {
  const R1 = v => Math.round(v * 10) / 10, o = {}; for (const k of ['bumps', 'walks']) if (r[k]) { const L = r[k].filter(m => m >= s && m < e).map(m => R1(m - s)); o[k] = L.length ? L : undefined; }
  if (r.limits) { o.limits = undefined; for (const d in r.limits) { const from = +d ? full - e : s, to = +d ? full - s : e, L = r.limits[d].filter(q => q[0] > from && q[0] < to).map(([m, v]) => [R1(m - from), v]), now = r.limits[d].filter(q => q[0] <= from).pop(); if (now) L.unshift([0, now[1]]); if (L.length) (o.limits = o.limits || {})[d] = L; } }
  return o;
}
// The same things seen from the other end of a street that is L metres long.
const postsTurned = (r, L) => ({...(r.bumps ? {bumps: r.bumps.map(m => L - m).reverse()} : {}), ...(r.walks ? {walks: r.walks.map(m => L - m).reverse()} : {}), ...(r.limits ? {limits: Object.fromEntries(Object.entries(r.limits).map(([d, q]) => [1 - d, q]))} : {})});

// ---- roads that people draw themselves ----
// What one can build. lanes: [the way it is drawn, back]. kmh: the speed limit to start with. split: a strip between the two directions.
const BUILD = {
  one: {label: 'One-way street', lanes: [1, 0], kmh: 30, cls: 'residential'},
  two: {label: 'Two-way street', lanes: [1, 1], kmh: 30, cls: 'residential'},
  dual1: {label: 'Dual carriageway, one way', lanes: [2, 0], kmh: 50, cls: 'secondary'},
  dual2: {label: 'Dual carriageway, both ways', lanes: [2, 2], kmh: 50, cls: 'secondary', split: true},
  highway: {label: 'Highway', lanes: [3, 3], kmh: 100, cls: 'motorway', split: true}};
// RIM: how far outside the circle of a roundabout the last dot of a drawn road lies.
// JOIN: a drawn road that passes a junction this close joins it. PARK: how far people walk from a car park to where they are going.
const JOIN = 12, PARK = 150, RIM = 5;
// The line of a drawn road. A point is [x, y] or [x, y, 1]; the 1 makes the bit that leads to it a curve. Curves run on smoothly from the
// bits next to them, two straight bits meet in a corner.
function shape(P) {
  const n = P.length, o = [P[0].slice(0, 2)], way = P.map((p, i) => {
    const a = i && unit(P[i - 1], p), b = i < n - 1 && unit(p, P[i + 1]);
    if (!a || !b) return a || b;
    if (!p[2] !== !P[i + 1][2]) return p[2] ? b : a;            // a curve that meets a straight bit takes over its direction
    const m = unit([0, 0], [a[0] + b[0], a[1] + b[1]]); return m[0] || m[1] ? m : a;
  });
  for (let i = 1; i < n; i++) {
    const a = P[i - 1], b = P[i], h = dist(a, b) * .38, k = Math.max(4, Math.min(24, Math.ceil(dist(a, b) / 6)));
    if (!b[2] || n < 3) { o.push(b.slice(0, 2)); continue; }
    const u = way[i - 1], v = way[i], p1 = [a[0] + u[0] * h, a[1] + u[1] * h], p2 = [b[0] - v[0] * h, b[1] - v[1] * h];
    for (let j = 1; j <= k; j++) { const t = j / k, q = 1 - t; o.push([0, 1].map(x => q * q * q * a[x] + 3 * q * q * t * p1[x] + 3 * q * t * t * p2[x] + t * t * t * b[x])); }
  }
  return o;
}
// Where p is closest to a line: {d: how far away, s: metres along the line}.
function project(p, line) {
  let d = Infinity, s = 0, run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], x = line[i][0] - a[0], y = line[i][1] - a[1], L = Math.hypot(x, y), t = L ? clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (L * L), 0, 1) : 0, k = Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t);
    if (k < d) { d = k; s = run + L * t; } run += L;
  }
  return {d, s};
}
// Streets of a map that lie on top of each other (and not in a tunnel or on a bridge there), in groups of {i: street, flip: it runs against the first one, lat: metres to its right}.
// ON_TOP: lines that are nowhere further apart than this leave no room for two streets. ISLAND: the gap that they get.
const twins = new WeakMap(), ON_TOP = 3.6, ISLAND = .9;
function findTwins(map) {
  const ends = new Map(), out = [];
  map.roads.forEach((r, i) => { const k = [Math.min(r.a, r.b), Math.max(r.a, r.b), r.level || 0].join(); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); });
  const apart = (p, q) => { const c = lengths(p), L = c[c.length - 1]; let d = 0; for (let k = 0; k <= 12; k++) d = Math.max(d, project(sample(p, c, L * k / 12), q).d); return d; };
  for (const list of ends.values()) for (const todo = list.slice(); todo.length > 1;) {
    const i = todo.shift(), P = map.roads[i].pts, c = lengths(P), m = sample(P, c, c[c.length - 1] / 2), d = unit(m, sample(P, c, c[c.length - 1] / 2 + 1)), group = [{i, flip: false, lat: 0}];
    for (const j of todo.slice()) {
      const Q = map.roads[j].pts; if (map.roads[i].a === map.roads[i].b || apart(P, Q) > ON_TOP || apart(Q, P) > ON_TOP) continue;
      const k = lengths(Q), q = sample(Q, k, k[k.length - 1] / 2); todo.splice(todo.indexOf(j), 1);
      group.push({i: j, flip: map.roads[j].a !== map.roads[i].a, lat: (q[1] - m[1]) * d[0] - (q[0] - m[0]) * d[1]});
    }
    if (group.length > 1) out.push(group);
  }
  return out;
}
// ---- levels: bridges and tunnels ----
// road.level says how high the middle of a street lies: 0 on the ground, 1 to 5 on a bridge, -1 to -5 in a tunnel, as 'layer' on OpenStreetMap does.
// Streets on different levels cross without a junction. At its ends a street comes up or down to the level of the junction there.
// LEVEL: metres from one level to the next. British rules ask for 5.3 m of free height under a new bridge (CD 127), and the deck comes on top of that.
// STEEP: the steepest slope those rules allow on ordinary roads (CD 109, 8%). Neither changes how vehicles drive.
const LEVELS = 5, LEVEL = 6, STEEP = .08;
// The level of a junction where streets with these levels meet: the one that most of them have, else the one closest to the ground.
const meetAt = levels => { const n = new Map(); for (const v of levels) n.set(v || 0, (n.get(v || 0) || 0) + 1); return [...n].sort((x, y) => y[1] - x[1] || Math.abs(x[0]) - Math.abs(y[0]))[0]?.[0] || 0; };
// How steep street i of lv, a result of extend(), has to be (.08 is 8 m up or down in 100 m) to reach its level from both ends, and to clear the
// streets that it crosses on the way. 0 when it stays level. ground(p): metres of the land above the sea, when that is known; a bridge over a valley need not
// follow it down, and a tunnel need not follow a hill up.
function slopeOf(lv, i, ground = () => 0) {
  const r = lv.roads[i], own = r.level || 0, c = lengths(r.pts), L = c[c.length - 1];
  const ends = [r.a, r.b].map(n => { const q = lv.nodes[n]; return q.gate ? own : q.end ? 0 : meetAt(lv.roads.filter(x => !x.gone && touches(x, n)).map(x => x.level)); }), from = [r.a, r.b].map((n, k) => ground([lv.nodes[n].x, lv.nodes[n].y]) + LEVEL * ends[k]);
  const along = own || (ends[0] || ends[1] ? 1 : 0);          // a street on the ground follows it. A ramp may lie higher, on a bank
  // need: how far the street has to climb or drop from height h to get to the height to, where more is fine for a bridge and less for a tunnel
  const need = (h, to, way) => way > 0 ? Math.max(0, to - h) : way < 0 ? Math.max(0, h - to) : Math.abs(to - h), top = ground(sample(r.pts, c, L / 2)) + own * LEVEL;
  let most = Math.max(Math.abs(from[0] - from[1]), need(from[0], top, along) + need(from[1], top, along)) / L;
  lv.roads.forEach((q, j) => {
    if (j === i || q.gone || (q.level || 0) === own) return; const other = q.level || 0, way = Math.sign(own - other);
    for (const s of crossings(r, q)) for (const [k, run] of [[0, s], [1, L - s]]) most = Math.max(most, need(from[k], ground(sample(r.pts, c, s)) + (other + way) * LEVEL, way) / Math.max(1, run - (q.lanes[0] + q.lanes[1]) * LANE / 2));
  });
  return most;
}
// Where street q crosses street r, in metres along r. Where both start at the same junction they only touch, and that does not count.
function crossings(r, q) {
  const c = lengths(r.pts), out = [], ends = [[r.a, r.pts[0]], [r.b, r.pts[r.pts.length - 1]]].filter(e => touches(q, e[0])).map(e => e[1]);
  const box = P => { const X = P.map(p => p[0]), Y = P.map(p => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; }, A = box(r.pts), B = box(q.pts); if (A[0] > B[2] || B[0] > A[2] || A[1] > B[3] || B[1] > A[3]) return out;
  for (let k = 1; k < r.pts.length; k++) for (let j = 1; j < q.pts.length; j++) { const t = crossing(r.pts[k - 1], r.pts[k], q.pts[j - 1], q.pts[j]); if (!t) continue; const s = c[k - 1] + t[0] * (c[k] - c[k - 1]), p = sample(r.pts, c, s); if (ends.every(e => dist(e, p) > JOIN)) out.push(s); }
  return out;
}
const near = (n, p) => Math.hypot(n.x - p[0], n.y - p[1]);
const touches = (r, n) => r.a === n || r.b === n;
const extended = new WeakMap();                                  // the latest results of extend(), by map
// The map with the drawn roads of a plan in it. plan.built = [{id, type, pts, level, name}]; level: see LEVEL. It makes a junction with every street on its own level that it
// crosses, and its ends join a street on any level. Older plans have over instead: on level 1, joining only at the ends, or no level: on the ground, joining only streets there.
// park: a loose end is a car park; without it the road just ends there. An entry of the type 'split' has one point and only cuts the street there in two.
// One of the type 'gone' takes away a stretch of a street or drawn road: pts = [start, somewhere between, end]. of: that street's root when it was made,
// which only decides between two that lie on the same line. The pieces keep their numbers, but have gone: id and no lanes. It knows both ends itself,
// so it still takes away the same stretch after a split or a drawn road beside it has changed.
// One of the type 'level' has the same pts and of, and puts that stretch on another level. The pieces then have lifted: id. Roads that come later in the list see it there.
// One of the type 'move' has the same pts and of, and gives that stretch another line: to = its points from start to end, as in a drawn road. It stays the same street, with its lanes, name
// and limits. An end that stays where it was keeps its junction; one that went elsewhere joins what is there. The pieces then have moved: [id, ...], the latest last.
// Numbers of the map's own junctions and streets stay as they are; new ones come after them. Where a drawn road meets a street, that
// street is cut in two: the first half keeps the number. road.root tells which pieces belong together ('b' and the id for a drawn road),
// road.at how many metres of the whole street lie before and after the piece. wrong: why it can't be built.
function extend(map, plan) {
  map = map.map || map; const built = plan?.built; if (!built?.length) return map;
  const memo = extended.get(map) || new Map(), key = JSON.stringify(built); extended.set(map, memo);
  if (memo.has(key)) return memo.get(key);
  const lv = {...map, map, nodes: map.nodes.slice(), roads: map.roads.slice(), wrong: null, parks: [], ends: [], loose: new Set(), scale: new Map()}, chains = new Map();
  for (const b of built) { const why = addRoad(lv, b, chains); if (why) { lv.wrong = why; break; } }
  // what is left where a street was taken away: a dead end, a bend, or a smaller junction. Two streets need no lights and no roundabout
  for (const n of lv.loose) {
    const q = lv.nodes[n], arms = lv.roads.filter(r => !r.gone && touches(r, n)).length; if (q.gate) continue;
    lv.ends = lv.ends.filter(x => x !== n); if (!arms) lv.parks = lv.parks.filter(x => x !== n); if (arms === 1 && !q.park) lv.ends.push(n);
    lv.nodes[n] = {...q, end: arms === 1, ...(arms < 3 ? {ring: undefined, mini: false, signal: false} : {})};
  }
  if (chains.size) lv.bus_lines = (map.bus_lines || []).map(line => {  // buses drive on over all pieces of a street that was cut
    const legs = [], first = [], size = i => lengths(lv.roads[i].pts).pop(), list = ([i, d]) => { const c = chains.get(i) || [i]; return d ? c.slice().reverse() : c; };
    for (const leg of line.legs) { first.push(legs.length); for (const i of list(leg)) legs.push([i, leg[1]]); }
    return {...line, legs, stops: line.stops.map(([k, m]) => { const c = list(line.legs[k]); let j = 0; while (j < c.length - 1 && m > size(c[j])) m -= size(c[j++]); return [first[k] + j, m]; })};
  });
  if (memo.size > 12) memo.delete(memo.keys().next().value);
  memo.set(key, lv); return lv;
}
// Cuts streets where stops lie on them (road: which street, on: metres along it) and puts a junction there, whose number goes into stop.node.
// least: metres to keep from other junctions. Returns why a street can't be cut, or undefined.
function cutStreets(lv, stops, chains, least) {
  const rootOf = i => lv.roads[i].root ?? i;
  for (const m of stops) if (m.node === undefined) { const i = m.road; m.root = rootOf(i); m.on += lv.roads[i].at?.[0] || 0; }
  for (const m of stops) if (m.node === undefined) {
    const mine = lv.roads.map((r, i) => i).filter(i => rootOf(i) === m.root), i = mine.find(i => { const a = lv.roads[i].at?.[0] || 0; return m.on >= a && m.on <= a + lengths(lv.roads[i].pts).pop(); });
    if (i === undefined) return 'This road can’t join that street here.';
    const r = lv.roads[i], full = lengths(r.pts).pop(), at = r.at || [0, 0], room = n => lv.nodes[n].gate && least > 2 ? 24 : least, lo = room(r.a), hi = full - room(r.b);
    if (hi < lo) return `${r.name || 'That street'} is too short for another junction.`;
    const s = clamp(m.on - at[0], lo, hi), p = sample(r.pts, lengths(r.pts), s), j = lv.roads.length;
    m.node = lv.nodes.length; lv.nodes.push({x: p[0], y: p[1], gate: false, signal: false});
    lv.roads[i] = {...r, root: m.root, b: m.node, pts: cut(r.pts, 0, s), ...postsIn(r, 0, s, full), at: [at[0], at[1] + full - s]};
    lv.roads.push({...r, root: m.root, a: m.node, pts: cut(r.pts, s, full), ...postsIn(r, s, full, full), at: [at[0] + s, at[1]]});
    if (typeof m.root === 'number') { const ch = chains.get(m.root) || [m.root]; ch.splice(ch.indexOf(i) + 1, 0, j); chains.set(m.root, ch); }
  }
}
// Finds the stretch of a street that an entry of a plan is about (b.pts: start, between, end) and cuts the street at both ends of it, where there is no junction already.
// Returns {root, from, to}: which street, and the metres along it, where from is larger when the street runs the other way. null: that street is not there. A text: why it can't be cut.
function stretchOf(lv, b, chains) {
  const rootOf = i => lv.roads[i].root ?? i, by = new Map(); lv.roads.forEach((r, i) => { if (r.gone) return; const k = rootOf(i); if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
  const spot = (p, L) => { let o = {d: Infinity}; for (const i of L) { const k = project(p, lv.roads[i].pts); if (k.d < o.d) o = {d: k.d, road: i, on: k.s, s: (lv.roads[i].at?.[0] || 0) + k.s}; } return o; };
  let root, d = 6; for (const [k, L] of by) { const far = Math.max(...b.pts.map(p => spot(p, L).d)); if (far < d - .5 || far < d + .5 && k === b.of) { d = far; root = k; } }
  if (root === undefined) return null;
  const A = spot(b.pts[0], by.get(root)), Z = spot(b.pts.at(-1), by.get(root)), stops = [];
  for (const m of [A, Z]) if (Math.min(m.on, lengths(lv.roads[m.road].pts).pop() - m.on) > 7) stops.push({road: m.road, on: m.on});      // closer to a junction it ends there
  if (Math.abs(A.s - Z.s) < 3) return null;
  return cutStreets(lv, stops, chains, 7) ? 'This street is too short to split it here.' : {root, from: A.s, to: Z.s};
}
// The pieces of a street that lie in such a stretch.
const piecesIn = (lv, {root, from, to}) => lv.roads.map((_, i) => i).filter(i => { const r = lv.roads[i], s = (r.at?.[0] || 0) + lengths(r.pts).pop() / 2; return !r.gone && (r.root ?? i) === root && s >= Math.min(from, to) && s <= Math.max(from, to); });
// Takes a stretch of a street out of lv, or puts it on another level. Nothing happens when that street is not there. Returns why it is not possible, or null.
function takeAway(lv, b, chains) {
  const at = stretchOf(lv, b, chains); if (!at || typeof at === 'string') return at;
  const moved = [];
  for (const i of piecesIn(lv, at)) {
    const r = lv.roads[i];
    if (b.type === 'level') { if ((r.level || 0) !== b.level) { lv.roads[i] = {...r, root: at.root, level: b.level, lifted: b.id}; moved.push([i, r.level || 0]); } continue; }
    lv.roads[i] = {...r, root: at.root, gone: b.id, lanes: [0, 0], only: undefined}; lv.loose.add(r.a); lv.loose.add(r.b);
  }
  // two streets can't be in the same place on the same level. What the map had like that before is no reason to refuse
  for (const [i, was] of moved) { const q = lv.roads.find((q, j) => j !== i && !q.gone && (q.level || 0) === b.level && was !== b.level && !moved.some(m => m[0] === j) && crossings(lv.roads[i], q).length); if (q) return `On this level it would run into ${q.name || 'another street'}. Choose another one.`; }
  return null;
}
// Gives a stretch of a street another line. Nothing happens when that street is not there, or when it is no longer one piece. Returns why it is not possible, or null.
function moveStreet(lv, b, chains) {
  const at = stretchOf(lv, b, chains); if (!at || typeof at === 'string') return at;
  const own = piecesIn(lv, at); if (own.length !== 1) return null;
  const i = own[0], r = lv.roads[i], turned = at.from > at.to, near = (p, q) => dist(p, q) < 1, ends = [b.pts[0], b.pts.at(-1)], kept = [near(b.to[0], ends[0]), near(b.to.at(-1), ends[1])]; if (turned) kept.reverse();
  if ([r.a, r.b].some((n, k) => lv.nodes[n].gate && !kept[k])) return 'This street leaves the map here, so this end has to stay.';
  const over = new Set(lv.roads.filter(q => q !== r && !q.gone && (q.level || 0) === (r.level || 0) && crossings(r, q).length));      // the map lets these cross without a junction, and that stays so
  lv.roads[i] = {...r, root: at.root, gone: b.id, lanes: [0, 0]}; [r.a, r.b].forEach((n, k) => { if (!kept[k]) lv.loose.add(n); });       // it is not in its own way
  return layRoad(lv, b, chains, {i, r, kept, over, root: at.root, dots: turned ? turnDots(b.to) : b.to});
}
// The dots of a road in the other direction. The mark for a curve belongs to the bit that leads to a dot, so it moves on by one.
const turnDots = P => { const Q = P.slice().reverse(); return Q.map((p, k) => [p[0], p[1], ...(k && Q[k - 1][2] ? [1] : [])]); };
// Dots for a line that is there already, so that people can bend it: as few as keep it within FIT metres of where it was. It tries straight bits and curves, and takes what needs fewer.
const FIT = 1.5;
function dotsOf(line) {
  const c = lengths(line), L = c[c.length - 1], all = [0, 1].map(curve => {
    const at = [0, L], dots = () => at.map((s, k) => [...sample(line, c, s), ...(curve && k ? [1] : [])]);
    while (at.length < 40) {
      const S = shape(dots()); let d = FIT, far = -1;
      for (const s of [...c, ...Array.from({length: Math.floor(L / 8)}, (_, k) => k * 8)]) { const k = project(sample(line, c, s), S).d; if (k > d && at.every(x => Math.abs(x - s) > 4)) { d = k; far = s; } }
      if (far < 0) break; at.push(far); at.sort((x, y) => x - y);
    }
    return dots();
  });
  return all[1].length < all[0].length ? all[1] : all[0];
}
// A street that got another line is longer or shorter than it was. lv.scale says for each such street how metres along it in the map (o) become metres along it now (s),
// as [[o, s], ...]; straight in between. alongTo takes a place on a street from one result of extend() to another. d: the direction that the metres are counted in.
const span = (lv, root) => { const r = lv.roads.find((r, i) => (r.root ?? i) === root); return r ? (r.at?.[0] || 0) + lengths(r.pts).pop() + (r.at?.[1] || 0) : 0; };
function onScale(K, v, back) {
  if (!K) return v; const x = back ? 1 : 0, y = 1 - x; let k = 1; while (k < K.length - 1 && v > K[k][x]) k++;
  const a = K[k - 1], b = K[k]; return v <= a[x] ? a[y] + v - a[x] : v >= b[x] ? b[y] + v - b[x] : a[y] + (v - a[x]) * (b[y] - a[y]) / (b[x] - a[x]);
}
function alongTo(from, to, root, d, s) {
  const A = from.scale?.get(root), B = to.scale?.get(root); if (A === B) return s;
  const v = onScale(B, onScale(A, +d ? span(from, root) - s : s, true)); return +d ? span(to, root) - v : v;
}
// Adds one drawn road to lv. Returns why that is not possible, or null.
function addRoad(lv, b, chains) {
  if (b.type === 'move') return moveStreet(lv, b, chains);
  if (b.type === 'gone' || b.type === 'level') return takeAway(lv, b, chains);
  if (b.type === 'split') {                                      // no road, only a place where a street becomes two. Nothing happens when that street is gone
    const p = b.pts[0]; let d = 6, road = -1; lv.roads.forEach((r, i) => { const k = r.gone ? 99 : project(p, r.pts).d; if (k < d) { d = k; road = i; } });
    const m = {road}; if (road < 0) return null; m.on = project(p, lv.roads[road].pts).s;
    const why = cutStreets(lv, [m], chains, b.near ? 2 : 20); if (why) return 'This street is too short to split it here.';
    lv.nodes[m.node].split = b.id; return null;
  }
  return layRoad(lv, b, chains);
}
// Lays a road into lv and joins it with what is there. old: a street that gets another line, see moveStreet; without it this is a road that people drew.
function layRoad(lv, b, chains, old) {
  const B = old ? old.r : BUILD[b.type], pts = shape(old ? old.dots : b.pts), c = lengths(pts), L = c[c.length - 1], name = b.name || 'New road', root = old ? old.root : 'b' + b.id, own = old ? old.r.level || 0 : b.level ?? (b.over ? 1 : 0), any = !!old || b.level !== undefined;      // any: its ends may join streets on every level
  const before = old && lengths(old.r.pts).pop(), mine = new Set();
  if (L < (old ? Math.min(20, before - 1) : 20)) return 'A road has to be at least 20 m long.';
  const meets = [], reach = n => n.ring ? n.ring.r + 14 : JOIN, open = lv.nodes.map((n, i) => i).filter(i => !lv.nodes[i].gate && (!lv.loose.has(i) || lv.roads.some(r => !r.gone && touches(r, i)))), rootOf = i => lv.roads[i].root ?? i;
  // the junction near p. on: the level of the street that is joined there. A junction right above or below that street is another place
  const join = (p, on) => { let best = -1, d = Infinity; for (const i of open) { if (any && on !== undefined && near(lv.nodes[i], p) > 1 && !lv.roads.some(r => !r.gone && touches(r, i) && (r.level || 0) === on)) continue; const k = near(lv.nodes[i], p); if (k < reach(lv.nodes[i]) && k < d) { d = k; best = i; } } return best; };
  const meet = (s, p, i, end) => { const n = join(p, lv.roads[i].level || 0); meets.push(n >= 0 ? {s, node: n, end} : {s, road: i, on: project(p, lv.roads[i].pts).s, end}); };
  // both ends: at a junction, on a street, or loose
  for (const end of [0, 1]) {
    const p = end ? pts[pts.length - 1] : pts[0], s = end ? L : 0; let best = -1, d = 5;
    if (old?.kept[end]) { meets.push({s, node: end ? old.r.b : old.r.a, end: true}); continue; }
    // where streets lie over each other, the end joins the one on its own level, else the one closest to the ground
    lv.roads.forEach((r, i) => { const v = r.level || 0, k = v && !any || r.gone ? 99 : project(p, r.pts).d; if (k >= 5) return; const e = k + (any && v !== own ? 5 + Math.abs(v) : 0); if (best < 0 || e < d) { d = e; best = i; } });
    const n = join(p, best < 0 ? undefined : lv.roads[best].level || 0); if (n >= 0) { meets.push({s, node: n, end: true}); continue; }
    if (best >= 0) meet(s, p, best, true);
  }
  // every street on its own level that it crosses on the way becomes a junction
  const X = pts.map(p => p[0]), Y = pts.map(p => p[1]), box = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  for (let i = 3; i < pts.length; i++) for (let j = 1; j < i - 1; j++) if (crossing(pts[i - 1], pts[i], pts[j - 1], pts[j])) return 'A road can’t cross itself.';
  const level = r => !r.gone && !old?.over.has(r) && (any ? (r.level || 0) === own : !b.over && !r.level);
  const home = (r, s) => old && [old.r.a, old.r.b].some((n, k) => old.kept[k] && touches(r, n) && Math.abs(s - (k ? L : 0)) < JOIN);      // they meet at the junction where this street still ends. join() doesn't find the edge of the map
  lv.roads.forEach((r, i) => {
    if (!level(r)) return;
    for (let k = 1; k < r.pts.length; k++) {
      const u = r.pts[k - 1], v = r.pts[k]; if (Math.max(u[0], v[0]) < box[0] || Math.min(u[0], v[0]) > box[2] || Math.max(u[1], v[1]) < box[1] || Math.min(u[1], v[1]) > box[3]) continue;
      for (let j = 1; j < pts.length; j++) { const t = crossing(pts[j - 1], pts[j], u, v), s = t && c[j - 1] + t[0] * (c[j] - c[j - 1]); if (t && !home(r, s)) meet(s, sample(pts, c, s), i, false); }
    }
  });
  meets.sort((x, y) => x.s - y.s || !!y.end - !!x.end);
  const stops = [];                                              // the same junction found twice counts once, and the ends win
  for (const m of meets) {
    const was = stops[stops.length - 1], same = was && (m.node !== undefined ? m.node === was.node : m.road === was.road && Math.abs(m.on - was.on) < JOIN);
    if (same && m.s - was.s < 60) { if (m.end && !was.end) stops[stops.length - 1] = m; continue; }
    if (was && m.s - was.s < 7 && !(was.end && m.end && old?.kept[0] && old.kept[1])) return 'Two streets are too close together where this road meets them. Move it a little.';
    stops.push(m);
  }
  if (!stops.length) return 'A road has to join a street. Start or end it on one.';
  const loose = [stops[0].s > 1, stops[stops.length - 1].s < L - 1];
  if (loose.some(Boolean) && !B.lanes[1]) return 'A one-way road has to join a street at both ends, or nobody could get in or out.';
  if (loose[0] && stops[0].s < 12 || loose[1] && L - stops[stops.length - 1].s < 12) return 'The end of this road is too close to a street. End it on that street, or further away.';
  if (new Set(stops.filter(m => m.node !== undefined).map(m => m.node)).size < stops.filter(m => m.node !== undefined).length) return 'A road can’t come back to a junction it has already joined.';
  for (let s = 32; s < L - 32; s += 6) if (stops.every(m => Math.abs(m.s - s) > 30)) {
    const p = sample(pts, c, s), r = (!old || project(p, old.r.pts).d > 2) && lv.roads.find(r => level(r) && project(p, r.pts).d < 4); if (r) return `This road lies on top of ${r.name || 'another street'}. Draw it beside that street, or change the street itself.`;
  }
  const short = cutStreets(lv, stops, chains, 7); if (short) return short;
  for (const m of stops) if (lv.ends.includes(m.node) && !(old && m.end && (m.s ? old.kept[1] : old.kept[0]))) { lv.ends.splice(lv.ends.indexOf(m.node), 1); lv.nodes[m.node] = {...lv.nodes[m.node], end: false}; }      // a dead end that goes on now
  for (const e of [0, 1]) if (loose[e]) { const p = e ? pts[pts.length - 1] : pts[0], m = {s: e ? L : 0, node: lv.nodes.length}; lv.nodes.push({x: p[0], y: p[1], gate: false, signal: false, end: true, park: !!b.park}); (b.park ? lv.parks : lv.ends).push(m.node); e ? stops.push(m) : stops.unshift(m); }
  for (let k = 1; k < stops.length; k++) {
    const u = stops[k - 1], v = stops[k], P = lv.nodes[u.node], Q = lv.nodes[v.node], a = [P.x, P.y], z = [Q.x, Q.y];
    let mid = cut(pts, u.s, v.s), skip = p => dist(mid[0], a) > .5 && dist(p, a) < JOIN || dist(mid[mid.length - 1], z) > .5 && dist(p, z) < JOIN;
    const line = [a, ...mid.slice(1, -1).filter(p => !skip(p)), z];
    if (old) {                                                   // the first piece keeps the number, and what stands along the street moves with it
      const r = old.r, at = r.at || [0, 0], k1 = L / before, by = q => q.map(x => Array.isArray(x) ? [x[0] * k1, x[1]] : x * k1), all = {...(r.bumps ? {bumps: by(r.bumps)} : {}), ...(r.walks ? {walks: by(r.walks)} : {}), ...(r.limits ? {limits: Object.fromEntries(Object.entries(r.limits).map(([d, q]) => [d, by(q)]))} : {})};
      const q = {...r, ...all, ...postsIn(all, u.s, v.s, L), a: u.node, b: v.node, pts: line, root, at: [at[0] + u.s, at[1] + L - v.s], moved: [...(r.moved || []), b.id]}; mine.add(q);
      if (k === 1) lv.roads[old.i] = q; else { lv.roads.push(q); if (typeof root === 'number') { const ch = chains.get(root) || [root]; ch.splice(ch.indexOf(old.i) + k - 1, 0, lv.roads.length - 1); chains.set(root, ch); } }
      continue;
    }
    lv.roads.push({a: u.node, b: v.node, pts: line, cls: b.cls || B.cls, name, lanes: B.lanes.slice(), kmh: b.kmh || B.kmh, level: own, root, at: [u.s, L - v.s], built: b.id, split: B.split}); mine.add(lv.roads[lv.roads.length - 1]);
  }
  if (old) {                                                     // the rest of the street now lies further along it, or less far
    const x = old.r.at?.[0] || 0, y = x + before, more = L - before, total = y + (old.r.at?.[1] || 0);
    lv.roads.forEach((r, i) => { if ((r.root ?? i) !== root || mine.has(r)) return; const at = r.at || [0, 0]; lv.roads[i] = {...r, root, at: at[0] >= y - .01 ? [at[0] + more, at[1]] : [at[0], at[1] + more]}; });
    const was = lv.scale.get(root), knots = (was || [[0, 0], [total, total]]).slice(); for (const s of [x, y]) if (!knots.some(k => Math.abs(k[1] - s) < .01)) knots.push([onScale(was, s, true), s]);
    lv.scale.set(root, knots.sort((p, q) => p[1] - q[1]).map(([o, s]) => [o, s <= x ? s : s >= y - .01 ? s + more : x + (s - x) * L / before]));
  }
  // a street that leaves a junction right beside another one can't be told apart from it
  for (const m of stops) {
    const arms = lv.roads.filter(r => !r.gone && touches(r, m.node)).map(r => { const q = r.a === m.node ? r.pts : r.pts.slice().reverse(), k = lengths(q); return {r, d: unit(q[0], sample(q, k, Math.min(22, k[k.length - 1])))}; });
    const way = old && m.end && (m.s ? old.kept[1] : old.kept[0]) && (() => { const q = m.s ? old.r.pts.slice().reverse() : old.r.pts; return unit(q[0], sample(q, lengths(q), Math.min(22, before))); })();      // how it left this junction before. What was as sharp then is no reason to refuse
    for (const x of arms) if (mine.has(x.r)) for (const y of arms) if (y !== x && Math.abs(angleTo(x.d, y.d)) < Math.min(.3, way ? Math.abs(angleTo(way, y.d)) - .02 : 1)) return `This road meets ${y.r.name || 'another street'} at too sharp an angle. Let it arrive more from the side.`;
  }
  return null;
}
// Where a drawn road should reach the roundabout of radius R at junction n: a spot just outside the circle. From there it has to lead straight to
// the middle, because a roundabout sorts its streets by the direction they come from. p: where somebody pointed. from: the next point of the road,
// if there is one. The spot is the one closest to p that is clear of the other streets and can be seen from there, so that the road doesn't run
// across the circle. own: the id of a drawn road that is being changed, or a Set with the pieces of a street, which are not in their own way.
function ringSpot(level, n, R, p, from, own) {
  const q = level.nodes[n], c = [q.x, q.y], out = R + RIM, turn = a => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), way = a => Math.atan2(a[1] - c[1], a[0] - c[0]);
  const arms = level.roads.filter(r => !r.gone && touches(r, n) && !(own instanceof Set ? own.has(r) : own && r.built === own)).flatMap(r => { const L = r.a === n ? r.pts : r.pts.slice().reverse(), k = lengths(L); return [out, 22].map(s => way(sample(L, k, Math.min(s, k[k.length - 1])))); });
  const far = from ? dist(from, c) : 0, seen = far > out ? Math.acos(out / far) * .9 : 0, goal = dist(p, c) > R / 2 ? way(p) : from ? way(from) : null; if (goal === null) return c;      // the middle itself: any side will do, once it is known where the road goes
  let best = goal, cost = Infinity;
  for (let k = 0; k < 126; k++) { const a = goal + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .05, gap = Math.min(9, ...arms.map(x => turn(x - a))), v = turn(a - goal) + Math.max(0, .5 - gap) * 50 + (seen ? Math.max(0, turn(a - way(from)) - seen) * 10 : 0); if (v < cost - 1e-6) { cost = v; best = a; } }
  return [c[0] + out * Math.cos(best), c[1] + out * Math.sin(best)];
}
// Where the stretches a-b and c-d cross, as shares of both, or null.
function crossing(a, b, c, d) {
  const x = b[0] - a[0], y = b[1] - a[1], u = d[0] - c[0], v = d[1] - c[1], k = x * v - y * u; if (Math.abs(k) < 1e-9) return null;
  const s = ((c[0] - a[0]) * v - (c[1] - a[1]) * u) / k, t = ((c[0] - a[0]) * y - (c[1] - a[1]) * x) / k;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? [s, t] : null;
}
// Moves the changes of a plan from one set of drawn roads (old) to another (fresh), because streets are cut in other places and numbers
// shift. Changes at the end of a street stay at the junction they were made for. Both are results of extend() on the same map.
function reseat(old, fresh, plan) {
  const own = (old.map || old).nodes.length, rootOf = (lv, i) => lv.roads[i].root ?? i, pieces = lv => { const m = new Map(); lv.roads.forEach((r, i) => { const k = r.root ?? i; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
  const P = pieces(fresh), O = pieces(old), seen = new Map(), full = (lv, i) => lengths(lv.roads[i].pts).pop(), from = (lv, i) => lv.roads[i].at?.[0] || 0;
  const node = n => { n = +n; if (n < own) return n; if (!seen.has(n)) { let b = -1, d = JOIN; const q = old.nodes[n]; if (q) for (let i = own; i < fresh.nodes.length; i++) { const k = near(q, [fresh.nodes[i].x, fresh.nodes[i].y]); if (k < d) { d = k; b = i; } } seen.set(n, b); } return seen.get(n); };
  // the piece of the same street that touches junction n with the same end
  const touch = (i, n, end) => { const m = node(n); return m < 0 || !old.roads[i] ? undefined : (P.get(rootOf(old, i)) || []).find(j => fresh.roads[j][end] === m); };
  const arm = (i, n) => old.roads[i] && touch(i, n, old.roads[i].a === +n ? 'a' : 'b');
  const ref = t => {
    let m = t.match(/^r(\d+)([<>]):(\d)$/); if (m) { const r = old.roads[m[1]], end = m[2] === '>' ? 'a' : 'b', j = r && touch(+m[1], r[end], end); return j === undefined ? null : `r${j}${m[2]}:${m[3]}`; }
    m = t.match(/^o(\d+):(\d+)>:(\d)$/); const n = m ? node(m[1]) : -1, j = m ? arm(+m[2], +m[1]) : undefined; return n < 0 || j === undefined ? null : `o${n}:${j}>:${m[3]}`;
  };
  const refs = o => Object.fromEntries(Object.entries(o).map(([l, list]) => [l, list.map(ref).filter(Boolean)]).filter(x => x[1].length)), out = {...plan, nodes: {}, roads: {}};
  for (const n in plan.nodes) {
    const e = {...plan.nodes[n]}, k = node(n); if (k < 0) continue;
    if (e.stages) e.stages = e.stages.map(s => Object.fromEntries(Object.entries(s).map(([a, m]) => [arm(+a, +n), Array.isArray(m) ? m.map(b => arm(+b, +n)).filter(b => b !== undefined) : m]).filter(x => x[0] !== undefined)));
    if (e.ring?.more) e.ring = {...e.ring, more: Object.fromEntries(Object.entries(e.ring.more).map(([a, k]) => [arm(+a, +n), k]).filter(x => x[0] !== undefined))};
    for (const f of ['signs', 'joins']) if (e[f]) { const q = {}; for (const a in e[f]) { const j = arm(+a, +n); if (j !== undefined) q[j] = f === 'joins' ? refs(e[f][a]) : e[f][a]; } e[f] = q; }
    out.nodes[k] = e;
  }
  // on a large roundabout the exits are at other junctions than the entry, so look for the end that touches one of its streets. Where both do, the end that traffic leaves from
  const far = a => {
    const q = old.roads[a]; if (!q) return undefined; const on = e => old.roads.some((r, i) => i !== +a && (plan.roads[i]?.round ?? r.round) && touches(r, q[e])), L = plan.roads[a]?.lanes || q.lanes, e = (L[0] ? ['a', 'b'] : ['b', 'a']).find(on);
    return e && touch(+a, q[e], e);
  };
  const outs = (o, n) => Object.fromEntries(Object.entries(o).map(([l, list]) => [l, list.map(a => arm(a, n) ?? far(a)).filter(j => j !== undefined)]).filter(x => x[1].length));      // the streets by which a lane may leave the roundabout at junction n
  const entry = j => out.roads[j] || (out.roads[j] = {});
  for (const root of new Set(Object.keys(plan.roads).filter(i => old.roads[i]).map(i => rootOf(old, +i)))) for (const j of P.get(root) || []) {
    const s = alongTo(fresh, old, root, 0, from(fresh, j) + full(fresh, j) / 2), list = O.get(root) || [], i = list.find(i => s >= from(old, i) && s <= from(old, i) + full(old, i)) ?? list[list.length - 1], e = plan.roads[i];
    if (e) for (const f of ['lanes', 'kmh', 'bus', 'only', 'noLorry', 'round']) if (e[f] !== undefined) entry(j)[f] = Array.isArray(e[f]) ? e[f].slice() : e[f];
  }
  // speed signs and bumps stay where they are: the piece of the street at that place, and the metres along it
  const spot = (i, d, m) => { const at = (lv, j) => lv.roads[j].at?.[d] || 0, s = alongTo(old, fresh, rootOf(old, i), d, at(old, i) + m), j = (P.get(rootOf(old, i)) || []).find(j => s >= at(fresh, j) && s < at(fresh, j) + full(fresh, j)); return j === undefined ? null : [j, Math.round(s - at(fresh, j))]; };
  for (const i in plan.roads) if (old.roads[i]) {
    for (const d in plan.roads[i].limits || {}) for (const [m, kmh] of plan.roads[i].limits[d]) { const q = spot(+i, d, m); if (q) { const e = entry(q[0]), L = e.limits || (e.limits = {}); (L[d] || (L[d] = [])).push([q[1], kmh]); } }
    for (const m of plan.roads[i].bumps || []) { const q = spot(+i, 0, m); if (q) { const e = entry(q[0]); (e.bumps || (e.bumps = [])).push(q[1]); } }
    for (const w of plan.roads[i].walks || []) { const q = spot(+i, 0, w.at); if (q) { const e = entry(q[0]); (e.walks || (e.walks = [])).push({...w, at: q[1]}); } }
    const off = plan.roads[i].off || {}, drop = (j, f) => { const e = entry(j), o = e.off || (e.off = {}); return o[f] || (o[f] = f === 'limits' ? {} : []); };
    for (const f of ['bumps', 'walks']) for (const m of off[f] || []) { const q = spot(+i, 0, m); if (q) drop(q[0], f).push(q[1]); }
    for (const d in off.limits || {}) for (const m of off.limits[d]) { const q = spot(+i, d, m); if (q) { const L = drop(q[0], 'limits'); (L[d] || (L[d] = [])).push(q[1]); } }
  }
  for (const i in plan.roads) if (old.roads[i]) for (const f of ['arrows', 'joins', 'extra', 'first', 'exits']) for (const d in plan.roads[i][f] || {}) {
    const end = +d ? 'a' : 'b', j = touch(+i, old.roads[i][end], end), v = plan.roads[i][f][d]; if (j === undefined) continue;
    entry(j)[f] = {...entry(j)[f], [d]: f === 'joins' ? refs(v) : f === 'exits' ? outs(v, old.roads[i][end]) : v};
  }
  for (const i in plan.roads) if (old.roads[i]) for (const d in plan.roads[i].leave || {}) {      // these belong to the junction where the direction starts
    const end = +d ? 'b' : 'a', j = touch(+i, old.roads[i][end], end); if (j !== undefined) entry(j).leave = {...entry(j).leave, [d]: plan.roads[i].leave[d]};
  }
  return out;
}

// BENDS: other lines that a turn can take, see _curve. WIDE: metres between the lines of two long vehicles that pass each other. CLOSE: the same for two cars.
const BENDS = [[.3, .4], [.2, .4], [.1, .4], [.4, .3], [.4, .2], [.4, .1], [.2, .2]], WIDE = 2.8, CLOSE = 2.25, last = L => L[L.length - 1];
// The shortest distance between two lines.
const between = (P, Q) => { let m = Infinity; for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) m = Math.min(m, segSeg(P[i - 1], P[i], Q[j - 1], Q[j])); return m; };

// ---- the street network, built from the map plus a plan of changes ----
// What is what:
//   road   a street between two junctions, both directions together. road.id is its number in the map, or -1 on a roundabout.
//   link   one direction of a road. Its key is "r<road>>" in the order the points are drawn and "r<road><" against it; roundabouts use "o...".
//   lane   link.lanes[i]; lane 0 is next to the kerb. lane.cars is ordered from front to back.
//   node   a junction. gate: the edge of the map, where traffic comes in and goes out. origin: the junction on the map that it belongs to,
//          because a roundabout or an extra lane adds nodes of its own.
//   joins  link.joins.get(next)[lane] lists the lanes of the next link that this lane leads into.
// A network is never changed after it is built. Every edit builds a new one, and Sim.adopt moves the vehicles over.
// plan = {nodes: {id: {control, greens, split, stages: [{road: 7 or [road, …]}],   steps of the lights: who has green in each, 7 for every way on, or the streets one may drive to. greens: seconds for each step
//                      signs: {road: sign}, ring: {r, lanes, more: {arm: 1}},      more: lanes that only the stretch after that street has, on the outside
//                      joins: {arm: {lane: ['<link key>:<lane>', ...]}}}},      on a roundabout: the stretch after the arm with that street
//         roads: {id: {lanes: [there, back], kmh, bus: [bool, bool], noLorry, round: part of a large roundabout, see _loops, arrows: {dir: [mask per lane]},
//                      only: [bool, bool],                     this whole direction is for buses. The streets of a map can have it too
//                      bumps: [m, ...],                        speed bumps across the whole street, m metres along its points
//                      walks: [{at: m, delay, rest, green, every, kind, school}],    crossings for people on foot, see WALK. kind: 'zebra', 'guard' or nothing for lights. school: seconds, for a school crossing
//                      limits: {dir: [[m, kmh], ...]},         speed signs along the street, m metres after its start in the direction of travel
//                      off: {bumps, walks, limits},            what the map has along the street and the plan takes away, by its metres, see postsAlong
//                      extra: {dir: {kerb: m, mid: m}},        one more lane on that side for the last m metres before the junction, or one fewer when m is negative
//                      leave: {dir: {kerb: m, mid: m}},        the same for the first m metres after the junction where that direction starts
//                      joins: {dir: {lane: ['<link key>:<lane>', ...]}},   lanes without joins choose for themselves
//                      exits: {dir: {lane: [road, ...]}},      lanes into a roundabout: the streets by which they may leave it. Others may use every exit
//                      first: {dir: [lane, ...]}}}}            the same for the first exit only. Older plans have it, the page now writes exits
// plan.built holds the roads people drew, see extend(). Numbers of nodes and roads count in the map that extend() makes.
// control: 'priority', 'lights', 'mini' (a painted circle that everybody drives round), 'ring' or 'free' (no junction: every lane just leads on, see openLanes).
// The roundabouts have lights when there are stages.
// Arrow masks: 1 left, 2 straight, 4 right.
class Network {
  // The order matters: streets are cut for extra lanes first, then roundabouts replace junctions, then lengths are measured, and only
  // then do links, lane choices, signals and bus lines follow.
  constructor(level, plan) {
    this.level = level = extend(level, plan); this.plan = plan = plan || {nodes: {}, roads: {}};
    this.side = level.drive_side === 'left' ? -1 : 1; const law = goesFirst(level); this.first = law.who; this.endYields = law.end;
    this.error = level.wrong || null;
    this.nodes = level.nodes.map((n, i) => ({id: i, x: n.x, y: n.y, gate: n.gate, in: [], out: [], origin: i, end: n.end,
      signal: n.signal, ...pickEdit(plan.nodes[i], n.ring, n.mini)}));
    const all = (r, e, kind, d) => r.gone ? [] : postsAlong(r, e, kind, d).map(x => x.q);
    this.roads = level.roads.map((r, i) => {
      const e = plan.roads[i] || {};
      return {id: i, key: 'r' + i, a: r.a, b: r.b, pts: r.pts, name: r.name, cls: r.cls, level: r.level, lanes: !r.gone && e.lanes || r.lanes,
        kmh: e.kmh || r.kmh, bus: e.bus || [false, false], only: e.only || r.only || [false, false], noLorry: !!(e.noLorry ?? r.noLorry), round: e.round ?? !!r.round, arrows: e.arrows || {}, joins: e.joins || {}, first: e.first || {}, exits: e.exits || {}, extra: e.extra, leave: e.leave, limits: {0: all(r, e, 'limit', 0), 1: all(r, e, 'limit', 1)}, bumps: all(r, e, 'bump'), walks: all(r, e, 'walk'), trim: [0, 0],
        root: r.root ?? i, at: r.at || [0, 0], built: r.built, split: r.split, moved: !!r.moved};
    }).filter(r => r.lanes[0] + r.lanes[1] > 0);
    // A point where just two stretches meet is no junction: vehicles drive on, and only the number of lanes may change.
    const arms = this.nodes.map(() => []); for (const r of this.roads) { arms[r.a].push(r); arms[r.b].push(r); }
    this.nodes.forEach((n, i) => {
      const [x, y] = arms[i]; if (arms[i].length !== 2 || x === y || n.gate || n.signal || n.control || n.end || [x, y].some(r => { const d = r.b === i ? 0 : 1; return r.joins[d] || r.arrows[d] || r.extra?.[d] || r.leave?.[1 - d]; })) return;
      if (x.lanes.some((k, d) => !k !== !y.lanes[(x.b === i) === (y.a === i) ? d : 1 - d])) return; n.widen = n.pass = true; n.even = x.lanes[0] + x.lanes[1] === y.lanes[0] + y.lanes[1];
    });
    this._twins();
    this._widen();
    this.rings = {};
    this.badRings = [];
    if (this.nodes.some(n => n.control === 'ring')) {
      const at = this.nodes.map(() => []); for (const r of this.roads) { at[r.a].push(r); at[r.b].push(r); }
      for (const n of this.nodes.slice()) if (n.control === 'ring') { const was = this.error; this.error = null; this._ring(n, at[n.id]); if (this.error) this.badRings.push(n.id); this.error = was || this.error; }
    }
    this._loops(); this.anyLoop = Object.values(this.rings).some(g => g.loop);
    this._measure();
    this.links = []; this.byKey = new Map();
    for (const r of this.roads) for (const d of [0, 1]) if (r.lanes[d] > 0) this._link(r, d);
    this.anyOnly = this.links.some(l => l.only);                 // is any direction for buses only?
    this.pieces = new Map();
    for (const l of this.links) if (l.road.id >= 0) { const k = 'r' + l.road.id + (l.dir ? '<' : '>'); if (!this.pieces.has(k)) this.pieces.set(k, []); this.pieces.get(k).push(l); }
    for (const p of this.pieces.values()) p.sort((a, b) => a.s0 - b.s0);
    this.chains = new Map();                                     // the same for whole streets, also over the junctions of drawn roads
    for (const l of this.links) if (l.road.id >= 0) { const k = l.road.root + '<>'[1 - l.dir]; if (!this.chains.has(k)) this.chains.set(k, []); this.chains.get(k).push(l); }
    for (const p of this.chains.values()) p.sort((a, b) => a.abs - b.abs);
    this._walks();
    this.turns = new Map();
    this._connect();
    this._lanes();
    this._signals();
    this.turns = new Map(); this.routes = new Map();              // again, because the lights change who goes first on a path
    this._keepApart();
    this._buses();
  }
  // Some streets of the map lie on top of each other: two carriageways between the same two junctions, once the importer has straightened
  // them. They go side by side here, with a narrow gap. road.beside = {edge, dir, set}: the side of the street that faces the other one
  // stays edge metres to the right of the line in the map, and the street grows from there in direction dir.
  _twins() {
    this.lines = new Map();
    const map = this.level.map || this.level; if (!twins.has(map)) twins.set(map, findTwins(map));
    twins.get(map).forEach((group, set) => {
      const all = group.map(({i, flip, lat}) => {
        const own = this.roads.filter(r => r.root === i && !r.moved), lanes = [0, 1].map(d => Math.max(0, ...own.map(r => r.lanes[d]))), way = Math.sign(lanes[0]) - Math.sign(lanes[1]);
        return {own, flip, lat, n: Math.max(0, ...own.map(r => r.lanes[0] + r.lanes[1])), way: (flip ? -way : way) * this.side};       // way: 1 when its traffic belongs on the right of the line
      }).filter(t => t.n);
      if (all.length < 2) return;
      all.sort((x, y) => x.way - y.way || (Math.abs(x.lat - y.lat) > 1 ? x.lat - y.lat : (y.n - x.n) * x.way));       // the narrower one is nearer to the kerb
      let at = -(all.reduce((w, t) => w + t.n * LANE, 0) + (all.length - 1) * ISLAND) / 2;
      for (const t of all) {
        const h = t.n * LANE / 2, c = at + h, dir = Math.abs(c) < .1 ? 0 : Math.sign(c), k = t.flip ? -1 : 1; at += 2 * h + ISLAND;
        for (const r of t.own) { r.beside = {edge: (c - dir * h) * k, dir: dir * k, set}; this.lines.set(r.id, offsetLine(r.pts, this._aside(r))); }
      }
    });
  }
  // How far a street lies beside its line in the map, in metres; positive is to the right along its points.
  _aside(r) { return r.beside ? r.beside.edge + r.beside.dir * (r.lanes[0] + r.lanes[1]) * LANE / 2 : 0; }
  // The middle of street i where it is drawn. That is its line in the map, except for streets that _twins moved.
  lineOf(i) { return this.lines.get(i) || this.level.roads[i].pts; }
  // A street with other lanes near its ends, before a junction (extra) or after one (leave), is cut into pieces, each with its own number of lanes. The first piece in a
  // direction keeps the street's own link key, the last one gets a +.
  _widen() {
    const out = [];
    for (const r of this.roads) {
      const L = lengths(r.pts).pop(), at = [], cuts = [], mouth = n => { const m = this.nodes[n]; return m.control === 'ring' ? (m.ring || {r: 16}).r + 6 : 8; };
      for (const d of [0, 1]) for (const out of [false, true]) {
        const want = (out ? r.leave : r.extra)?.[d]; if (!want || !r.lanes[d]) continue;
        const atB = out ? d === 1 : d === 0, least = mouth(atB ? r.b : r.a) + 14, most = L - mouth(atB ? r.a : r.b) - 16;      // atB: the junction is at the end of the points
        for (const side of ['kerb', 'mid']) if (want[side]) {
          if (most < least) { this.error = out ? 'This street is too short to change lanes just after the junction.' : 'This street is too short to change lanes just before the junction.'; continue; }
          const len = clamp(Math.abs(want[side]), least, most); at.push({d, side, out, atB, by: Math.sign(want[side]), s: atB ? L - len : len});
        }
      }
      if (!at.length) { out.push(r); continue; }
      at.sort((x, y) => x.s - y.s);
      for (const x of at) { const c = cuts.find(c => Math.abs(c.s - x.s) < 16); if (c) x.s = c.s; else cuts.push({s: x.s, origin: x.atB ? r.b : r.a}); }
      const c = lengths(r.pts); let prev = r.a, s0 = 0;
      [...cuts, {s: L}].forEach((k, i, all) => {
        let to = r.b;
        if (k.origin !== undefined) { const p = sample(r.pts, c, k.s); to = this.nodes.length; this.nodes.push({id: to, x: p[0], y: p[1], gate: false, in: [], out: [], origin: k.origin, signal: false, signs: {}, widen: true}); }
        const mid = (s0 + k.s) / 2, ext = [0, 1].map(d => { 
          const has = (side, out) => at.find(x => x.d === d && x.side === side && x.out === out && (x.atB ? mid > x.s : mid < x.s))?.by || 0, before = {kerb: has('kerb', false), mid: has('mid', false)}, after = {kerb: has('kerb', true), mid: has('mid', true)};
          return {kerb: clamp(before.kerb + after.kerb, -1, 1), mid: clamp(before.mid + after.mid, -1, 1), before, after};      // where both lie over each other, it is one lane that runs on
        });
        if (r.lanes.some((n, d) => n && n + ext[d].kerb + ext[d].mid < 1)) { this.error = 'At least one lane has to stay open all the way.'; for (const e of ext) e.kerb = e.mid = 0; }
        const first = i === 0, last = i === all.length - 1, mark = (a, z) => a ? '' : z ? '+' : '~' + i, only = o => Object.fromEntries([0, 1].filter(d => (d ? first : last) && o[d]).map(d => [d, o[d]]));
        out.push({...r, a: prev, b: to, pts: cut(r.pts, s0, k.s), lanes: r.lanes.map((n, d) => n ? n + ext[d].kerb + ext[d].mid : 0), bus: r.bus.map((b, d) => b && !ext[d].kerb), arrows: only(r.arrows), joins: only(r.joins), first: only(r.first), exits: only(r.exits),
          trim: [0, 0], ext, keys: [r.key + '>' + mark(first, last), r.key + '<' + mark(last, first)], span: [s0, L - k.s]});
        prev = to; s0 = k.s;
      });
    }
    this.roads = out;
  }
  // The pieces of a street in one direction, in driving order. Most streets have just one. along: between two junctions, by road number.
  // chain: the whole street of the map or the whole drawn road, by root.
  chain(root, d) { return this.chains.get(root + (d ? '<' : '>')) || []; }
  along(id, d) { return this.pieces.get('r' + id + (d ? '<' : '>')) || []; }
  // Replaces junction n by a circle: every street is cut where it meets the circle and gets a node there, and one-way pieces of road join
  // those nodes. When it can't be done, this.error says why and the junction stays an ordinary one.
  _ring(n, near) {
    const spec = n.ring || {r: 16, lanes: 1}, R = spec.r, c = [n.x, n.y], half = spec.lanes * LANE / 2, more = id => spec.more?.[id] || 0, most = Math.max(...near.map(r => spec.lanes + more(r.id)));
    const arms = near.map(r => {
      const end = r.a === n.id ? 0 : 1, p = end ? r.pts.slice().reverse() : r.pts.slice();
      let i = 1; while (i < p.length - 1 && dist(p[i], c) < R) i++;
      const q = p[i], d0 = dist(p[i - 1], c), d1 = dist(q, c), k = d1 > d0 ? clamp((R - d0) / (d1 - d0), 0, 1) : 1;
      const at = [p[i - 1][0] + (q[0] - p[i - 1][0]) * k, p[i - 1][1] + (q[1] - p[i - 1][1]) * k];
      const rest = [at, ...p.slice(i)];
      return {r, end, rest, len: lengths(rest).pop(), t: Math.atan2(at[1] - c[1], at[0] - c[0]) + this._aside(r) * (end ? -1 : 1) * .002, w: (r.lanes[0] + r.lanes[1]) * LANE / 2};
    }).sort((x, y) => x.t - y.t);
    if (arms.length < 3) { this.error = 'A roundabout needs at least three roads.'; n.control = undefined; return; }
    if (arms.some(a => a.len < 12)) { this.error = 'There is no room for that size: a neighbouring junction is too close.'; n.control = undefined; return; }
    if (spec.lanes > 2 && R - half < 6) { this.error = 'There is no room for that many lanes. Choose a larger roundabout.'; n.control = undefined; return; }
    // push arms apart until a car fits between every two of them
    const was = arms.map(a => a.t), N = arms.length;
    let tight = false;
    for (let pass = 0; pass < 200; pass++) {
      tight = false;
      for (let i = 0; i < N; i++) {
        const a = arms[i], b = arms[(i + 1) % N], gap = b.t - a.t + (i === N - 1 ? Math.PI * 2 : 0), need = (a.w + b.w + 5) / R;
        if (gap < need - .002) { a.t -= (need - gap) / 2; b.t += (need - gap) / 2; tight = true; }
      }
      if (!tight) break;
    }
    if (tight) { this.error = 'Too many roads meet here for that size. Try a larger roundabout.'; n.control = undefined; return; }
    const level = meetAt(arms.map(a => a.r.level)), ring = this.rings[n.id] = {node: n.id, x: n.x, y: n.y, r: R, half, most, links: [], roads: []};
    arms.forEach((a, i) => {
      const p = [c[0] + R * Math.cos(a.t), c[1] + R * Math.sin(a.t)];
      const m = a.node = {id: this.nodes.length, x: p[0], y: p[1], gate: false, in: [], out: [], origin: n.id, signal: false, ringNode: true, signs: {}};
      this.nodes.push(m);
      let rest = a.rest;
      if (Math.abs(a.t - was[i]) > .02) { const L = a.len, s = Math.min(12, L * .4); rest = cut(rest, s, L); }
      else rest = rest.slice(1);
      let pts = [p, ...rest.filter(q => dist(q, p) > .5)];
      if (pts.length < 2) pts.push(a.rest[a.rest.length - 1]);
      if (a.end) pts.reverse();
      a.r.pts = pts; a.r[a.end ? 'b' : 'a'] = m.id;
    });
    const dir = this.side < 0 ? 1 : -1;       // clockwise where people drive on the left
    arms.forEach((a, i) => {
      const b = arms[(i + dir + N) % N];
      let sweep = (b.t - a.t) * dir; while (sweep <= 0) sweep += Math.PI * 2;
      const steps = Math.max(3, Math.ceil(sweep / .22)), pts = [], wide = R + more(a.r.id) * LANE / 2;      // a lane that only this stretch has lies on the outside
      for (let k = 0; k <= steps; k++) { const t = a.t + dir * sweep * k / steps; pts.push([c[0] + wide * Math.cos(t), c[1] + wide * Math.sin(t)]); }
      const road = {id: -1, key: 'o' + n.id + ':' + a.r.id, a: a.node.id, b: b.node.id, pts, name: 'Roundabout', cls: 'ring', level, lanes: [spec.lanes + more(a.r.id), 0],
        kmh: Math.round(26 * Math.sqrt(Math.max(1, R / 32))), bus: [false, false], only: [false, false], noLorry: false, limits: {}, bumps: [], walks: [], arrows: {}, joins: {0: n.joins?.[a.r.id]}, trim: [0, 0], ring: n.id, arm: a.r.id, ends: [a.w, b.w]};
      this.roads.push(road); ring.roads.push(road);
    });
  }
  // Large roundabouts, such as those over a motorway, stay the streets that they are on the map, each with its own junctions, lanes, level and lights.
  // Their streets are marked with round. Where marked one-way streets close a circle in the direction in which traffic goes round here, they get road.ring
  // like the stretches of other roundabouts, so that the same rules, exits and lanes count there. this.rings has them under 'c' and a street's number, with loop: true.
  _loops() {
    const marked = this.roads.filter(r => r.round && r.ring === undefined && !r.lanes[0] !== !r.lanes[1]); if (marked.length < 2) return;
    const on = new Map(), first = r => r.lanes[0] ? r.a : r.b, last = r => r.lanes[0] ? r.b : r.a, done = new Set();
    for (const r of marked) on.set(first(r), on.has(first(r)) ? null : r);      // where two go on, it is no circle
    for (const r0 of marked) {
      if (done.has(r0)) continue; const L = []; let r = r0;
      while (r && !done.has(r)) { done.add(r); L.push(r); r = on.get(last(r)); }
      if (r !== r0 || L.some(r => this.nodes[first(r)].control === 'mini')) continue;
      const pts = L.flatMap(r => r.lanes[0] ? r.pts : r.pts.slice().reverse()), turn = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      const mine = new Set(L), nodes = new Set(L.map(first)), arms = this.roads.filter(r => !mine.has(r) && (nodes.has(r.a) || nodes.has(r.b)));
      if (turn * this.side > 0 || arms.length < 3) continue;
      const X = pts.map(p => p[0]), Y = pts.map(p => p[1]), x = (Math.min(...X) + Math.max(...X)) / 2, y = (Math.min(...Y) + Math.max(...Y)) / 2, key = 'c' + Math.min(...L.map(r => r.id));
      for (const r of L) r.ring = key; for (const n of nodes) this.nodes[n].onLoop = key;
      this.rings[key] = {loop: true, x, y, r: Math.max(...pts.map(p => dist(p, [x, y]))), half: Math.max(...L.map(r => r.lanes[0] + r.lanes[1])) * LANE / 2, links: [], roads: L};
    }
  }
  // The one-way streets that make a circle with street i, in driving order, or null. Only a circle in the direction of traffic going round counts. The page offers to
  // make a roundabout of them. MOST: metres round the circle.
  circleOf(i) {
    const MOST = 3000, start = this.links.find(l => l.road.id === i), one = l => l.road.id >= 0 && !l.road.lanes[1 - l.dir] && !l.only; if (!start || !one(start)) return null;
    const from = new Map([[start, null]]), far = new Map([[start, start.length]]), todo = [start];
    while (todo.length) {
      let k = 0; todo.forEach((l, j) => { if (far.get(l) < far.get(todo[k])) k = j; }); const l = todo.splice(k, 1)[0]; if (far.get(l) > MOST) return null;
      if (l.to === start.from) {
        const L = []; for (let o = l; o; o = from.get(o)) L.unshift(o); const P = L.flatMap(o => o.lanes[0].pts), turn = P.reduce((s, p, j) => { const q = P[(j + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), ids = [...new Set(L.map(o => o.road.id))];
        return turn * this.side < 0 && ids.length > 1 && this.links.filter(o => !ids.includes(o.road.id) && L.some(x => o.to === x.to || o.from === x.to)).length > 2 ? ids : null;
      }
      for (const o of this.nodes[l.to].out) if (one(o) && o.road !== l.road && !from.has(o)) { from.set(o, l); far.set(o, far.get(l) + o.length); todo.push(o); }
    }
    return null;
  }
  // How far each road stops short of the middle of its junctions: where neighbouring kerbs meet, plus a crossing.
  _measure() {
    const at = this.nodes.map(() => []);
    for (const r of this.roads) for (const e of [0, 1]) {
      const p = e ? r.pts.slice().reverse() : r.pts;
      at[e ? r.b : r.a].push({r, e, d: unit(p[0], sample(p, lengths(p), Math.min(8, lengths(p).pop()))), h: (r.lanes[0] + r.lanes[1]) * LANE / 2});
    }
    this.nodes.forEach((n, i) => {
      if (n.gate) return;
      if (n.control === 'mini') {
        if (at[i].length < 3) { this.error = 'A mini roundabout needs at least three roads.'; n.control = undefined; }
        else { const wide = Math.max(...at[i].map(m => m.r.lanes[1 - m.e])); n.dome = DOME; n.room = ROUND + (wide - 1) * LANE + 1.9; }   // paved out to here
      }
      for (const m of at[i]) {
        if (n.ringNode) { m.r.trim[m.e] = m.r.ring !== undefined ? m.r.ends[m.e] + .8 : Math.max(...at[i].filter(o => o.r.ring !== undefined).map(o => o.h)) + 2.2 + (Math.max(...at[i].map(o => o.r.ring !== undefined ? o.r.lanes[0] : 0)) - Math.min(...at[i].map(o => o.r.ring !== undefined ? o.r.lanes[0] : 9))) * LANE / 2; continue; }
        let back = 0;
        const wide = o => o.h + Math.abs(this._aside(o.r)), twin = o => o.r.beside && m.r.beside && o.r.beside.set === m.r.beside.set;
        for (const o of at[i]) if (o !== m && !twin(o)) {
          const t = Math.abs(angleTo(m.d, o.d));
          if (t < 2.6) back = Math.max(back, (wide(o) + wide(m) * Math.cos(t)) / Math.max(Math.sin(t), .05));
        }
        m.r.trim[m.e] = clamp(back + (at[i].length > 2 ? CROSSING : 1), n.dome ? n.room + .8 : n.even ? 1.5 : 4, 26);
      }
      for (const m of at[i]) if (m.r.beside && !n.ringNode) m.r.trim[m.e] = Math.max(...at[i].filter(o => o.r.beside?.set === m.r.beside.set).map(o => o.r.trim[o.e]));       // they end at one line
    });
    for (const r of this.roads) {
      const full = lengths(r.pts).pop(), room = r.ring !== undefined && r.id < 0 ? full * .66 : Math.max(full - 14, full * .3), sum = r.trim[0] + r.trim[1];
      if (sum > room) r.trim = r.trim.map(t => t * room / sum);
      r.mid = cut(r.pts, r.trim[0], full - r.trim[1]);
      if (r.beside) {                                            // at a roundabout the two are apart already
        const c = lengths(r.mid), L = c[c.length - 1], k = [r.a, r.b].map(n => this.nodes[n].ringNode ? 0 : 1), off = offsetLine(r.mid, this._aside(r));
        r.mid = r.mid.map((p, i) => { const w = k[0] + (k[1] - k[0]) * c[i] / L; return [p[0] + (off[i][0] - p[0]) * w, p[1] + (off[i][1] - p[1]) * w]; });
      }
    }
    this.nodes.forEach((n, i) => {
      n.mouths = n.gate ? [] : at[i].map(m => {
        const p = m.r.mid, L = p.length;
        return {p: m.e ? p[L - 1] : p[0], d: m.e ? unit(p[L - 1], p[L - 2]) : unit(p[0], p[1]), h: m.h, road: m.r, t: Math.atan2(m.d[1], m.d[0]) + this._aside(m.r) * (m.e ? -1 : 1) * .002};       // streets side by side have the same angle
      }).sort((x, y) => x.t - y.t);
    });
  }
  // Makes the link for one direction of a road. d: 0 along its points, 1 against them.
  _link(r, d) {
    const n = r.lanes[d], other = r.lanes[1 - d], mid = d ? r.mid.slice().reverse() : r.mid;
    const l = {id: this.links.length, key: r.keys ? r.keys[d] : r.key + (d ? '<' : '>'), road: r, ext: r.ext ? r.ext[d] : {kerb: 0, mid: 0}, s0: (r.span ? r.span[d] : 0) + r.trim[d], abs: (r.at?.[d] || 0) + (r.span ? r.span[d] : 0) + r.trim[d], dir: d, from: d ? r.b : r.a, to: d ? r.a : r.b, n,
      speed: clamp(r.kmh, 10, 120) / 3.6, rank: r.ring !== undefined ? 10 : RANKS[r.cls] ?? 1, level: r.level, lanes: [], out: [], into: [],
      length: lengths(mid).pop(), bus: r.bus[d] && n > 1, only: r.only[d], noLorry: r.noLorry, phase: -1, post: null, turnLights: false, loss: 0, flow: 1, count: 0, sumLoss: 0, sumRun: 0};
    for (let i = 0; i < n; i++) {                                // lane 0 is next to the kerb
      const off = (n + other - 1) / 2 - i, p = offsetLine(mid, off * LANE * this.side), c = lengths(p);
      l.lanes.push({pts: p, cum: c, len: c[c.length - 1], cars: [], used: 0});
    }
    const p = l.lanes[0].pts, c = l.lanes[0].cum, L = l.lanes[0].len;
    l.end = unit(sample(p, c, L - Math.min(6, L)), p[p.length - 1]); l.start = unit(p[0], sample(p, c, Math.min(6, L)));
    this._signs(l, mid);
    l.sign = !this.nodes[l.to].dome && this.nodes[l.to].signs?.[r.id] || 'auto';
    l.prio = l.sign === 'main' ? 9 : l.sign === 'auto' ? l.rank : -1;
    if (r.ring !== undefined) this.rings[r.ring].links.push(l);
    this.links.push(l); this.byKey.set(l.key, l);
    this.nodes[l.to].in.push(l); this.nodes[l.from].out.push(l);
  }
  // Speed signs and bumps along a link. l.zones = [{pos, v, kmh, k}]: from pos metres on, v is the limit in m/s, up to the next sign or the
  // end of the link. k: which sign of the street stands there (see postsAlong), or -1 when it stands further back, on an earlier piece of the street. null
  // without signs. l.bumps: where the bumps are, or null. Also sets the time an empty link takes, and how much through traffic shuns it.
  _signs(l, mid) {
    const r = l.road, signs = (r.limits[l.dir] || []).map(([m, kmh], k) => ({m, kmh, k})).sort((a, b) => a.m - b.m); l.zones = l.bumps = null; let slow = 0;
    if (signs.length || r.bumps.length) {
      const P = this.level.roads[r.id].pts, pts = l.dir ? P.slice().reverse() : P, c = lengths(pts), L = c[c.length - 1], from = r.span ? r.span[l.dir] : 0, to = L - (r.span ? r.span[1 - l.dir] : 0), Z = [];
      const place = m => project(sample(pts, c, m), mid).s;       // by place, because a roundabout shortens the street
      for (const {m, kmh, k} of signs) {
        const pos = m < from ? 0 : place(m); if (m >= to || pos > l.length - 1) continue;
        while (Z.length && Z[Z.length - 1].pos >= pos) Z.pop();
        Z.push({pos, v: clamp(kmh, 10, 120) / 3.6, kmh, k: m < from ? -1 : k});
      }
      if (Z.length) l.zones = Z;
      const B = r.bumps.map(m => l.dir ? L - m : m).filter(m => m >= from && m < to).map(place).sort((a, b) => a - b); if (B.length) l.bumps = B;
      for (const b of B) { const v = this.limitAt(l, b); if (v > BUMP) slow += (v - BUMP) ** 2 / (EASE * v); }      // seconds lost by braking and speeding up again
    }
    l.travel = l.free = slow + (l.zones ? l.zones.reduce((t, z, i) => t + ((l.zones[i + 1]?.pos ?? l.length) - z.pos) / z.v, l.zones[0].pos / l.speed) : l.length / l.speed);
    l.shun = r.ring !== undefined ? 0 : l.free * ((l.rank <= LOCAL ? SHUN : 0) + clamp(CALM * l.free / l.length - 1, 0, 1.5) / 2) + (l.bumps ? l.bumps.length * JOLT : 0);
  }
  // The crossings for people on foot. walk = {road, k: which one of the street, p: its middle, d: the way the street runs, w: the width of the street, live: lights and
  // people, see Sim._walk}. link.walks = [{walk, at: [metres along each lane], y: [metres from the
  // middle of the street to each lane, as people walk]}] in driving order, or undefined when there are none.
  _walks() {
    this.walks = [];
    for (const r of this.roads) r.walks.forEach((e, k) => {
      const P = this.level.roads[r.id].pts, c = lengths(P), L = c[c.length - 1], [from, rest] = r.span || [0, 0]; if (e.at < from || e.at >= L - rest) return;
      const m = lengths(r.mid), long = m[m.length - 1], s = project(sample(P, c, e.at), r.mid).s; if (s < 2 || s > long - 2) return;      // swallowed by a junction that has grown
      const p = sample(r.mid, m, s), walk = {road: r, k, p, d: unit(p, sample(r.mid, m, s + 1)), w: (r.lanes[0] + r.lanes[1]) * LANE, ...WALK, ...e, live: null}; this.walks.push(walk);
      walk.clear = (walk.w + 1.6) / PACE;                        // who steps off at the last moment still gets across
      const red = walk.kind ? walk.clear : AMBER + ALL_STOP + walk.green + walk.clear, round = walk.kind ? walk.every + red : Math.max(walk.rest + walk.green, walk.delay + walk.every + red), wait = walk.kind === 'guard' ? 0 : (red + 4) ** 2 / (2 * round);      // an estimate, for choosing a way. Guards are there for a short time only
      for (const d of [0, 1]) { const l = this.byKey.get(r.keys ? r.keys[d] : r.key + (d ? '<' : '>')); if (!l || l.road !== r) continue; (l.walks || (l.walks = [])).push({walk, at: l.lanes.map(q => project(p, q.pts).s), y: l.lanes.map(q => { const o = sample(q.pts, lengths(q.pts), project(p, q.pts).s); return (o[1] - p[1]) * walk.d[0] - (o[0] - p[0]) * walk.d[1]; })}); l.travel = l.free += wait; l.shun += wait / 2; }
    });
    for (const l of this.links) if (l.walks) l.walks.sort((a, b) => a.at[0] - b.at[0]);
  }
  // What the lights at a crossing show to vehicles: 0 red, 1 amber, 2 green.
  walkLight(walk) { const f = walk.live?.phase || 0; return f ? f === 1 ? 1 : 0 : 2; }
  // The limit at pos metres along a link, in m/s.
  limitAt(l, pos) { let v = l.speed; if (l.zones) for (const z of l.zones) { if (z.pos > pos) break; v = z.v; } return v; }
  // The limit that somebody sees who leaves the link at its end, in km/h.
  lastKmh(l) { return l.zones ? l.zones[l.zones.length - 1].kmh : l.road.kmh; }
  // Three ways to look at a turn from link a into link b: the angle on screen, the angle with crossing oncoming traffic as positive
  // (so the same rules work on both sides of the road), and the arrow mask 1 left, 2 straight, 4 right.
  screenAngle(a, b) { return angleTo(a.end, b.start); }
  turnAngle(a, b) { return -this.screenAngle(a, b) * this.side; }   // positive crosses oncoming traffic
  heading(a, b) { const t = this.screenAngle(a, b); return t < -.6 ? 1 : t > .6 ? 4 : 2; }
  // Does anybody on link l, or in its lane i, meet more important traffic at its junction? Only where the ways really touch, lane by lane: who
  // gets a lane of their own behind the junction, or stays on the other side of the street, has nobody to give way to.
  givesWay(l, i) {
    const n = this.nodes[l.to]; if (n.widen || n.control === 'free') return false;
    return n.in.some(o => o !== l && o.prio > l.prio && this.paths(o).some(u => this.paths(l, i).some(t => this.clearAfter(t, false, u, false) >= 0)));
  }
  // Decides which links follow which: by angle, by the arrows in the plan, and by lines that were drawn by hand.
  _connect() {
    for (const l of this.links) {
      if (this.nodes[l.to].gate) continue;
      const all = this.nodes[l.to].out.filter(o => o.road !== l.road);
      l.out = all.filter(o => Math.abs(this.turnAngle(l, o)) < U_TURN);
      if (!l.out.length) l.out = all;                            // better a tight turn than a dead end
      const open = this.nodes[l.to].control === 'free', masks = !open && l.road.arrows[l.dir];      // without a junction every lane has its way already
      l.masks = masks && masks.length === l.n ? masks : null;
      l.ways = l.out;                                            // every way on, also those that the plan closes with arrows
      l.possible = l.out.reduce((m, o) => m | this.heading(l, o), 0);
      if (l.masks) { const any = l.masks.reduce((x, y) => x | y, 0); l.out = l.out.filter(o => this.heading(l, o) & any); }
      // lanes that the plan connects by hand
      const raw = !open && l.road.joins[l.dir] || {};
      l.fixed = l.lanes.map((_, i) => {
        const to = (raw[i] || []).map(ref => { const at = ref.lastIndexOf(':'); return {b: this.byKey.get(ref.slice(0, at)), j: +ref.slice(at + 1)}; })
          .filter(t => t.b && t.b.from === l.to && t.b.road !== l.road && t.j < t.b.n);
        return to.length ? to : null;
      });
      l.byHand = l.fixed.some(Boolean);
      l.usual = l.fixed.every(Boolean) ? [] : l.out;
      if (l.byHand) { l.out = [...new Set([...l.usual, ...l.fixed.flatMap(f => f ? f.map(t => t.b) : [])])]; l.possible = l.out.reduce((m, o) => m | this.heading(l, o), l.possible); l.ways = [...new Set([...l.ways, ...l.out])]; }
    }
    const into = this._into = () => { for (const l of this.links) l.into = []; for (const l of this.links) for (const o of l.out) o.into.push(l); };
    into();
    for (const l of this.trapped()) if (!l.masks && !l.byHand) for (const o of this.nodes[l.to].out) if (o.road !== l.road && !l.out.includes(o)) { l.out.push(o); if (!l.ways.includes(o)) l.ways = [...l.ways, o]; }
    into();
    for (const n of this.nodes) if (!n.gate && !n.dome && new Set([...n.in, ...n.out].map(l => l.road)).size < 3) for (const l of n.in) { l.sign = 'auto'; l.prio = l.rank; }      // a side street was closed: its signs go too
  }
  trapped() {                                                    // links that somebody could never leave. Cars don't get out through a street for buses only
    const free = new Set(this.links.filter(l => this.nodes[l.to].gate || this.nodes[l.to].end)), todo = [...free];
    while (todo.length) { const o = todo.pop(); for (const i of o.into) if (!free.has(i) && (!o.only || i.only)) { free.add(i); todo.push(i); } }
    return this.links.filter(l => !free.has(l));
  }
  // Decides which lane leads into which lanes of the next link, and fills this.back, the table that route() searches.
  _lanes() {
    for (const n of this.nodes) if (n.control === 'free' && !(n.open = this.openLanes(n))) this.error = this.error || 'The ways through this junction cross each other, so it has to stay a junction.';
    for (const l of this.links) {
      const every = l.lanes.map((_, i) => i), n = l.n;
      l.lanesTo = new Map(); l.every = every;
      for (const b of l.out) {
        let lanes = every;
        if (l.masks) lanes = every.filter(i => l.masks[i] & this.heading(l, b));
        else if (n > 1) {
          const ang = this.turnAngle(l, b), others = l.out.filter(o => o !== b).map(o => this.turnAngle(l, o));
          if (ang < -.6 && others.some(a => a > ang)) lanes = [0];
          else if (ang > .6 && others.some(a => a <= ang)) lanes = [n - 1];
          else {                                                 // an extra lane belongs to its turn, if there is one
            const own = every.filter(i => !(l.ext.kerb > 0 && !i && Math.min(...others) < -.6 || l.ext.mid > 0 && i === n - 1 && Math.max(...others) > .6));
            if (own.length) lanes = own;
          }
        }
        if (!l.masks && this._orderly(l)) lanes = b.road.ring === l.road.ring ? every.filter(i => i >= this._leaves(l)) : every.filter(i => i < Math.max(1, Math.min(this.onward(l) ? n - 1 : n, Math.max(b.n, this._leaves(l)))));
        l.lanesTo.set(b, lanes);
      }
      // joins: for every exit and lane, the lanes it may enter
      l.joins = new Map(l.out.map(b => [b, every.map(i => l.fixed[i] ? l.fixed[i].filter(t => t.b === b).map(t => t.j).sort() : l.usual.includes(b) && l.lanesTo.get(b).includes(i) ? b.lanes.map((_, j) => j).filter(j => !this._orderly(l) || this._beside(l, i, b, j)) : [])]));
      if (l.byHand) for (const b of l.usual) if (!l.joins.get(b).some(j => j.length)) {   // lanes that choose for themselves take over turns nobody serves
        const free = every.filter(i => !l.fixed[i]), i = this.turnAngle(l, b) > 0 ? free[free.length - 1] : free[0];
        l.joins.get(b)[i] = b.lanes.map((_, j) => j);
      }
      if (this.nodes[l.to].widen) for (const b of l.out) {        // same street, other lanes: keep your lane, move into a new one or merge
        l.eases = b.n >= l.n;                                    // nobody has to merge, so nobody has to slow down
        const more = b.ext.kerb - l.ext.kerb, wide = b.ext.mid - l.ext.mid;
        l.joins.set(b, every.map(i => [...new Set([...(more > 0 && !i ? [0] : []), clamp(i + more, 0, b.n - 1), ...(wide > 0 && i === n - 1 ? [b.n - 1] : []), ...(this.nodes[l.to].pass && i === n - 1 ? b.lanes.map((_, j) => j).slice(n) : [])])]));
      }
      const open = this.nodes[l.to].open;
      if (open) { l.joins = open.get(l); l.out = [...l.joins.keys()]; l.eases = l.out.every(b => { const J = l.joins.get(b).flat(); return new Set(J).size === J.length; }); }      // two lanes that become one still slow down
      l.out = l.out.filter(b => l.joins.get(b).some(j => j.length));
    }
    this._exits();
    for (const l of this.links) {
      const every = l.every;
      l.lanesTo = new Map(l.out.map(b => [b, every.filter(i => l.joins.get(b)[i].length)]));
      l.shown = every.map(i => l.out.reduce((m, o) => l.lanesTo.get(o).includes(i) ? m | this.heading(l, o) : m, 0));
      if (l.masks && !l.byHand) l.shown = l.masks.map(m => m & l.possible);
      if (l.road.ring === undefined && this.entersRing(l) && (this.nodes[l.to].ringNode || l.goes)) l.shown = every.map(i => l.goes?.[i] ? l.goes[i].reduce((m, x) => x.road === l.road ? m : m | this.heading(l, x), 0) || (this.side < 0 ? 4 : 1) : 7);
    }
    this._into();
    // the same network lane by lane, for finding the way
    this.states = 0; this.owner = [];            // owner: the link that a state, which is one lane of one link, belongs to
    for (const l of this.links) { l.base = this.states; this.states += l.n; for (let i = 0; i < l.n; i++) this.owner.push(l); }
    this.back = Array.from({length: this.states}, () => []);
    for (const l of this.links) for (const b of l.out) l.joins.get(b).forEach((to, i) => {
      if (!l.goes?.[i]) { for (const j of to) this.back[b.base + j].push([l, i]); return; }
      for (const x of l.goes[i]) {                               // straight to each of its exits: from this lane there is no other way
        const R = this.lanesFor(x), via = []; let on = to.filter(j => R.get(b)?.[j]);
        for (let o = b; on.length;) {
          via.push(o);
          if (x.from === o.to) { for (const k of new Set(on.flatMap(j => o.joins.get(x)[j]))) this.back[x.base + k].push([l, i, via, x]); break; }
          const n = this.onward(o); on = [...new Set(on.flatMap(j => o.joins.get(n)[j]))].filter(j => R.get(n)[j]); o = n;
        }
      }
    });
  }
  // The lanes through a place that is no junction: which lane leads on into which, so that no way crosses another. The result is
  // {link => {next link => [lanes that each lane leads into]}}, or null where that is impossible. The straightest ways come first. Lanes stay side by side;
  // what is left over merges into the lane beside it, or opens up from it. Where two arrangements work, the one with fewer merges is taken.
  openLanes(n) {
    const S = n.in.flatMap(l => n.out.filter(b => b.road !== l.road && (!b.only || l.only)).map(b => ({l, b, ang: Math.abs(this.turnAngle(l, b))}))).filter(s => s.ang < U_TURN).sort((x, y) => x.ang - y.ang || x.l.id - y.l.id || x.b.id - y.b.id);
    // two ways that only come close are all right if one of them can bend sooner or later, see _keepApart
    const bends = t => t.bends || (t.bends = BENDS.map(([x, y]) => this._curve(t.a, t.i, t.b, t.j, x, y)));
    const hits = (t, L) => L.some(u => (u.a !== t.a || u.i !== t.i && u.b !== t.b) && this.clearAfter(t, false, u, false) >= 0
      && (u.a === t.a || u.b === t.b && u.j === t.j || !bends(t).some(p => between(p, u.pts) > CLOSE) && !bends(u).some(p => between(p, t.pts) > CLOSE))), near = (L, k, v) => L.reduce((x, y) => Math.abs(y[k] - v) < Math.abs(x[k] - v) ? y : x);
    let best = null, low = Infinity;
    const finish = done => {
      const all = done.slice(); let cost = 0;
      for (const l of n.in) {
        const own = done.filter(t => t.a === l); if (!own.length) return;
        for (let i = 0; i < l.n; i++) if (!own.some(t => t.i === i)) { const o = near(own, 'i', i), t = this.turn(l, i, o.b, o.j); if (hits(t, all)) return; all.push(t); cost++; }
      }
      for (const b of n.out) {
        const own = done.filter(t => t.b === b), from = S.filter(s => s.b === b); if (!from.length) continue;
        if (own.length) { for (let j = 0; j < b.n; j++) if (!own.some(t => t.j === j)) { const o = near(own, 'j', j), t = this.turn(o.a, o.i, b, j); if (!hits(t, all)) all.push(t); } continue; }
        // nobody has this street to themselves: an outer lane leads there too
        const more = from.flatMap(({l}) => [0, l.n - 1].map(i => Array.from({length: b.n}, (_, j) => this.turn(l, i, b, j)))).find(L => !L.some(t => hits(t, all)));
        if (!more) return; all.push(...more); cost++;
      }
      if (cost < low) { low = cost; best = all; }
    };
    const pick = (k, done) => {
      if (k === S.length) return finish(done);
      const {l, b} = S[k], I = l.lanes.map((_, i) => i).filter(i => !done.some(t => t.a === l && t.i === i)), J = b.lanes.map((_, j) => j).filter(j => !done.some(t => t.b === b && t.j === j)), m = Math.min(I.length, J.length); let fits = false;
      if (m) for (const x of new Set([0, I.length - m])) for (const y of new Set([0, J.length - m])) {
        const L = Array.from({length: m}, (_, k) => this.turn(l, I[x + k], b, J[y + k])); if (L.some(t => hits(t, done))) continue;
        fits = true; pick(k + 1, [...done, ...L]);
      }
      if (!fits) pick(k + 1, done);
    };
    if (n.in.length && n.out.length) pick(0, []); if (!best) return null;
    const out = new Map(n.in.map(l => [l, new Map()]));
    for (const t of best) { const M = out.get(t.a); if (!M.has(t.b)) M.set(t.b, t.a.lanes.map(() => [])); const J = M.get(t.b)[t.i]; if (!J.includes(t.j)) J.push(t.j); }
    for (const M of out.values()) for (const L of M.values()) for (const J of L) J.sort((x, y) => x - y);
    return out;
  }
  // Roundabouts with more than two lanes, with lanes on only a part, or as large as a loop need more order than small ones. An exit takes as many lanes as
  // it has, counted from the kerb. _leaves: how many lanes end at the exit because the next stretch has fewer. _beside: from lane to lane, drivers move over by one at most.
  _orderly(l) { if (l.road.ring === undefined || this.nodes[l.to].widen) return false; const on = this.onward(l); return l.road.id >= 0 || l.n > 2 || !!on && on.n !== l.n; }
  _leaves(l) { const on = this.onward(l); return on && this.exits(l).length ? Math.max(0, l.n - on.n) : 0; }
  _beside(l, i, b, j) { return b.road.ring === l.road.ring ? Math.abs(j - this.keepLane(l, i, b)) < 2 : j === Math.min(i, b.n - 1) || j > i && i === Math.max(...l.lanesTo.get(b)); }
  // The lane of stretch b that somebody in lane i of link l comes into who keeps the same distance from the middle of the roundabout.
  // From a street outside, the lanes are spread over those inside.
  keepLane(l, i, b) { return l.road.ring === undefined ? l.n > 1 ? Math.round(i * (b.n - 1) / (l.n - 1)) : 0 : this.nodes[l.to].widen ? Math.min(i, b.n - 1) : clamp(i + b.n - l.n, 0, b.n - 1); }
  // The streets that a stretch of a roundabout leads out to, and the stretch that comes after it.
  exits(o) { return o.out.filter(b => b.road.ring === undefined); }
  onward(o) { return o.out.find(b => b.road.ring !== undefined); }
  // Does link l lead from outside into a roundabout?
  entersRing(l) { const n = this.nodes[l.to]; return l.road.ring === undefined && (!!n.ringNode || n.onLoop !== undefined) && !!this.onward(l); }
  // Every exit of the roundabout at the end of link l, in the order in which one passes them.
  exitsFrom(l) { const all = [], seen = new Set(); for (let o = this.onward(l); o && !seen.has(o); o = this.onward(o)) { seen.add(o); all.push(...this.exits(o)); } return all; }
  // For every stretch of a roundabout: which of its lanes lead to exit x, when the lanes are as the plan has them.
  lanesFor(x) {
    if (x.lanesFor) return x.lanesFor;
    const R = x.lanesFor = new Map(), before = n => this.nodes[n].in.find(l => l.road.ring !== undefined); let o = before(x.from);
    if (!o || !o.out.includes(x)) return R;
    R.set(o, o.every.map(j => o.joins.get(x)[j].length > 0));
    for (let p = before(o.from); p && !R.has(p); o = p, p = before(p.from)) { const J = p.joins.get(o), ok = R.get(o); R.set(p, p.every.map(j => !!J && J[j].some(k => ok[k]))); }
    return R;
  }
  // Lanes into a roundabout that may leave it only by some streets. l.goes: for every lane the links of those exits, or null for all of them.
  _exits() {
    this.anyExits = false;
    for (const l of this.links) {
      l.goes = null; if (!this.entersRing(l)) continue;
      const own = l.road.exits[l.dir], first = l.road.first[l.dir]; if (!own && !first) continue;
      const all = this.exitsFrom(l), goes = l.every.map(i => { const q = all.filter(x => own?.[i] ? own[i].includes(x.road.id) : first?.includes(i) && x.from === all[0].from); return q.length ? q : null; });
      if (!goes.some(Boolean)) continue;
      l.goes = goes; this.anyExits = true;
      for (const b of l.out) l.joins.set(b, l.joins.get(b).map((to, i) => {
        if (!goes[i] || !to.length) return to;
        if (goes[i].some(x => !to.some(j => this.lanesFor(x).get(b)?.[j]))) this.error = this.error || 'A lane into the roundabout leads to a lane inside it that does not reach its exit.';
        return to.filter(j => goes[i].some(x => this.lanesFor(x).get(b)?.[j]));
      }));
    }
  }
  // Shares the exits between the lanes of link l, as on a turbo roundabout: the first ones for the lane at the kerb, the last ones and the way
  // back for the lane at the middle. The result is for plan.roads[id].exits.
  shareExits(l) {
    const all = this.exitsFrom(l), X = [...new Set(all.filter(x => x.road !== l.road && (!x.only || l.only)).map(x => x.road.id))], back = all.some(x => x.road === l.road) ? [l.road.id] : [], m = X.length, n = l.n;
    return Object.fromEntries(l.every.map(i => [i, m < n ? [X[Math.floor(i * m / n)]] : X.filter((_, k) => Math.floor(k * n / m) === i)]).map(([i, L]) => [i, i === n - 1 ? [...L, ...back] : L]));
  }
  // The way on from stretch o of a roundabout for somebody who has to leave it by exit x.
  leave(x, o) { if (o.out.includes(x)) return x; const on = this.onward(o); return on && this.lanesFor(x).get(on)?.some(Boolean) ? on : undefined; }
  // The exit that a vehicle on route r takes when it comes out of lane i of link l, if that lane is only for some exits. Otherwise null, and it may choose on the way round.
  exitOf(r, l, i = this.bestLane(r, l)) { return l.goes?.[i] && r.exit.get(l.base + i) || null; }
  // Lights. They go through steps, and every step says who has green: n.steps = [{<road>: 7 or [<road>, …]}], 7 for everybody from that
  // street, a list for those on the way to these streets. A plan can also hold arrow masks, from before there were lists. They can't tell
  // two ways on apart that bend to the same side, so greens() turns them into lists. Without steps in the plan they are made here. n.phases: the links with a green in each step. l.post: the junction whose lights
  // stop link l. l.green: for every way on, in which steps it is green. l.phase: the first of them, or -1 for a link without a light.
  _signals() {
    for (const n of this.nodes) { n.phases = []; n.steps = []; n.now = 0; n.next = null; n.clock = (n.id * 7.3) % 20; }
    for (const n of this.nodes) {
      const ring = this.rings[n.id], circle = ring || n.control === 'mini', lit = circle ? n.stages : n.control ? n.control === 'lights' : n.signal;      // a roundabout of either size has lights only with steps in the plan
      if (n.gate || n.ringNode || !lit) continue;
      const ins = this.entries(n), here = new Set(ins.map(l => String(l.road.id)));
      let steps = (n.stages || []).map(s => Object.fromEntries(Object.entries(s).filter(([r, m]) => m && here.has(r)).map(([r, m]) => [r, ring ? 7 : this.greens(ins.find(l => l.road.id === +r), m)])));
      const own = steps.length > 1 && steps.some(s => Object.keys(s).length);
      if (!own) {
        if (circle) continue;
        steps = this.stepsFor(this.usuallyLit(n), n.split ? 'split' : 'pairs', !!n.control);
        if (steps.length < 2) continue;
      }
      n.steps = steps;
      const light = (l, go, ways) => { l.post = n; l.go = go; l.phase = go.indexOf(true); l.green = new Map(l.ways.map(b => [b, ways(b)])); go.forEach((g, i) => { if (g) (n.phases[i] || (n.phases[i] = [])).push(l); }); };
      n.phases = steps.map(() => []);
      for (const l of ins) {
        const mask = steps.map(s => s[l.road.id] || 0), go = mask.map(Boolean);
        if (!go.some(Boolean)) { if (own && !ring && this._roomy(l)) l.prio = -1; continue; }      // without a light it waits for those who have one
        light(l, go, b => { const way = ring ? go : mask.map(m => m === 7 || !!m && m.includes(b.road.id)); return way.some(Boolean) ? way : go; });      // a way without any green goes along with the rest
        l.turnLights = !ring && new Set(l.out.map(b => String(l.green.get(b)))).size > 1;
        // on a roundabout, whoever goes round waits while this street has green; those who leave here are in nobody's way
        const round = ring && this.nodes[l.to].in.find(o => o.road.ring !== undefined);
        if (round && go.every(Boolean)) this.error = this.error || `Traffic on the roundabout would never get past ${l.road.name || 'one of the streets'}. Take its green away in at least one step.`;
        else if (round) light(round, go.map(g => !g), b => b.road.ring !== undefined ? go.map(g => !g) : go.map(() => true));
      }
      n.greens = n.greens && n.greens.length === steps.length ? n.greens.slice() : steps.map(s => this.usualGreen(n, s));
    }
  }
  // Seconds of green when nobody has chosen: short for steps with nothing but turns, or with no green at all.
  usualGreen(n, s) {
    const ins = this.entries(n).filter(l => s[l.road.id]), on = (l, b) => this.heading(l, b) === 2 || ins.some(o => o.road === b.road && this.facing(o, l));
    return !ins.length ? 10 : ins.some(l => s[l.road.id] === 7 || l.ways.some(b => s[l.road.id].includes(b.road.id) && on(l, b))) ? GREEN : 9;
  }
  // Who from link l has green, in the form of n.steps. m: an arrow mask, a list of streets, or a question about each way on.
  greens(l, m) {
    const ways = l.ways.filter(typeof m === 'function' ? m : Array.isArray(m) ? b => m.includes(b.road.id) : b => m & this.heading(l, b));
    return m === 7 || ways.length === l.ways.length ? 7 : ways.map(b => b.road.id);
  }
  // The links that lead into junction n from outside, also when it is a roundabout.
  entries(n) { const g = this.rings[n.id]; return g ? g.links.flatMap(o => this.nodes[o.to].in.filter(l => l.road.ring === undefined)) : n.in; }
  // A short stretch between two junctions gets no light of its own unless somebody asks for it, so that it stays clear.
  usuallyLit(n) { const all = this.entries(n), some = all.filter(l => this._roomy(l)); return this.rings[n.id] || some.length < 2 ? all : some; }
  _roomy(l) { return l.length > SHORT || !!this.nodes[l.from].gate || !!this.nodes[l.from].widen; }
  // Two drivers on links l and f arrive together at a junction where neither street has priority. Does the one on l let the other go first? undefined: the
  // law doesn't say, or they face each other, and then the one who crosses the other's way waits.
  lets(l, f) {
    if (this.first === 'none' || this.facing(l, f)) return undefined;
    if (this.endYields) { const a = this._stem(l), b = this._stem(f); if (a !== b) return a; }
    return angleTo(l.end, f.end) < 0 === (this.first !== 'left');      // who comes from the right drives towards the left
  }
  // Does the street of link l end here, at a T-junction with a street that goes on?
  _stem(l) {
    if (l.stem === undefined) { const M = this.nodes[l.to].mouths, on = (a, b) => dot(a.d, b.d) < -.7, me = M.find(m => m.road === l.road); l.stem = M.length === 3 && !!me && !M.some(m => m !== me && on(m, me)) && M.some(m => m !== me && M.some(o => o !== me && o !== m && on(m, o))); }
    return l.stem;
  }
  // Do these two links come from opposite sides?
  facing(a, b) { return dot(a.end, b.end) < -.7; }
  // Ready-made steps for these links. how: 'pairs' opposite approaches together, 'split' one approach at a time, 'turns' like pairs, but
  // turns that cross oncoming traffic wait for a step of their own. fill: where these links have nobody to take turns with, add a step
  // without green, so that the light stops them now and then.
  stepsFor(links, how, fill = true) {
    const todo = links.slice(), out = [], mid = this.side < 0 ? 4 : 1;
    while (todo.length) {
      const a = todo.shift(), group = [a];
      if (how !== 'split') {
        let best = -1, low = -.7;
        todo.forEach((b, i) => { const d = dot(a.end, b.end); if (d < low) { low = d; best = i; } });
        if (best >= 0) group.push(...todo.splice(best, 1));
      }
      const all = m => Object.fromEntries(group.map(l => [l.road.id, m(l)]).filter(x => x[1]));
      // where a street bends, the way to the street on the other side is no turn, even if the angle looks like one
      const over = l => b => this.heading(l, b) === mid && !group.some(o => o.road === b.road), turns = l => l.ways.some(over(l));
      if (how !== 'turns' || group.length < 2 || !group.some(turns)) { out.push(all(() => 7)); continue; }
      const first = all(l => l.ways.every(over(l)) ? 0 : this.greens(l, b => !over(l)(b)));      // where the other side has no such turn, the whole approach may go
      if (Object.keys(first).length) out.push(first);
      out.push(all(l => turns(l) ? group.some(o => o !== l && turns(o)) ? this.greens(l, over(l)) : 7 : 0));
    }
    if (out.length === 1 && fill) out.push({});
    return out;
  }
  // Steps in which traffic from two approaches that don't face each other crosses: [[step, road, road]]. Nobody crashes here, but real lights don't allow it.
  clashes(n) {
    const out = []; if (this.rings[n.id]) return out;
    const ways = (l, i) => l.out.filter(b => l.green.get(b)[i] && this.turnAngle(l, b) > -.6);
    n.phases.forEach((g, i) => g.forEach((a, k) => { for (const b of g.slice(k + 1)) if (!this.facing(a, b) && ways(a, i).some(x => ways(b, i).some(y => this.clearAfter(this.turn(a, 0, x, 0), false, this.turn(b, 0, y, 0), false) >= 0))) out.push([i, a.road.id, b.road.id]); }));
    return out;
  }
  // What the driver on link l sees who wants to go on to link b. Without b: the best light that anybody on l has.
  light(l, b) {                                                  // 0 red, 1 amber, 2 green
    if (l.phase < 0) return 2;
    const n = l.post, way = b && l.green.get(b) || l.go, into = n.clock - n.greens[n.now];
    return !way[n.now] ? 0 : into < 0 || way[n.next ?? (n.now + 1) % way.length] ? 2 : into < AMBER ? 1 : 0;      // no amber when the next step is green too
  }
  // The path across a junction from lane i of link a to lane j of link b. Made when first needed, then kept.
  // rank decides who goes first where there are no lights: higher goes before lower.
  turn(a, i, b, j) {
    const key = ((a.id * 8 + i) * 8192 + b.id) * 8 + j;
    let t = this.turns.get(key);
    if (t) return t;
    const pts = this._curve(a, i, b, j), p0 = pts[0], p3 = pts[10];
    const ang = this.turnAngle(a, b), dome = this.nodes[a.to].dome && this._round(a, i, b, p0, p3), line = dome ? dome.pts : pts, cum = lengths(line);
    t = {id: this.turns.size, a, i, b, j, pts: line, cum, length: Math.max(cum[cum.length - 1], .5), bent: Math.abs(ang) > .6 || !!dome, swing: Math.abs(ang) > .6, sweep: dome ? dome.sweep : 0, clear: new Map(), parts: new Map(),
      rank: (a.phase >= 0 ? 0 : a.prio * 2) + (ang > .6 ? 0 : a.phase >= 0 && ang < -.6 ? .5 : 1)};
    this.turns.set(key, t);
    return t;
  }
  // The line of a turn. early, late: how far it goes straight on at its start and at its end, as a part of its length. Less early means that it bends sooner.
  _curve(a, i, b, j, early = .4, late = .4) {
    const p0 = a.lanes[i].pts[a.lanes[i].pts.length - 1], p3 = b.lanes[j].pts[0], h = dist(p0, p3), pts = [];
    const p1 = [p0[0] + a.end[0] * h * early, p0[1] + a.end[1] * h * early], p2 = [p3[0] - b.start[0] * h * late, p3[1] - b.start[1] * h * late];
    for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; pts.push([0, 1].map(x => u * u * u * p0[x] + 3 * u * u * t * p1[x] + 3 * u * t * t * p2[x] + t * t * t * p3[x])); }
    return pts;
  }
  // Where no way through a junction crosses another, some still come close in the middle, because a turn first leads on towards the lanes beside it.
  // Drivers there bend sooner or later and keep apart, so that long vehicles pass each other too. All lanes of a turn change together.
  _keepApart() {
    for (const n of this.nodes) {
      if (n.gate || n.widen || n.dome || n.ringNode || n.in.length < 2 || n.in.length > 4 || n.in.some(l => l.phase >= 0)) continue;
      const P = n.in.flatMap(l => l.out.flatMap(b => l.joins.get(b).flatMap((to, i) => to.map(j => ({l, i, b, j, a: last(l.lanes[i].pts), z: b.lanes[j].pts[0]})))));
      if (P.some((t, k) => P.some((u, m) => m > k && u.l !== t.l && (u.b === t.b && u.j === t.j || segSeg(t.a, t.z, u.a, u.z) < 1)))) continue;      // most junctions: two ways meet
      const T = P.map(t => this.turn(t.l, t.i, t.b, t.j)), room = (L, pts) => Math.min(WIDE, ...L.map((t, k) => Math.min(...T.map(u => u.a === t.a ? WIDE : between(pts[k], u.pts)))));
      for (const l of n.in) for (const b of l.out) {
        const L = T.filter(t => t.a === l && t.b === b); let most = room(L, L.map(t => t.pts)), best = null;
        for (const [x, y] of BENDS) { if (most >= WIDE) break; const pts = L.map(t => this._curve(l, t.i, b, t.j, x, y)), m = room(L, pts); if (m > most + .05) { most = m; best = pts; } }
        if (best) L.forEach((t, k) => { t.pts = best[k]; t.cum = lengths(t.pts); t.length = Math.max(last(t.cum), .5); });
      }
    }
  }
  // The way round the painted circle of a mini roundabout, always on the proper side of it.
  _round(a, i, b, p0, p3) {
    const n = this.nodes[a.to], dir = this.side < 0 ? 1 : -1, R = ROUND + (a.n - 1 - i) * LANE, t0 = Math.atan2(p0[1] - n.y, p0[0] - n.x), t1 = Math.atan2(p3[1] - n.y, p3[0] - n.x);
    const sweep = this.sweep(t0, t1), lead = Math.min(.75, sweep * .4), on = t => [n.x + R * Math.cos(t), n.y + R * Math.sin(t)], along = t => [-Math.sin(t) * dir, Math.cos(t) * dir];
    const curve = (p, d, q, e) => { const h = dist(p, q) * .38, o = []; for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; o.push([0, 1].map(x => u * u * u * p[x] + 3 * u * u * t * (p[x] + d[x] * h) + 3 * u * t * t * (q[x] - e[x] * h) + t * t * t * q[x])); } return o; };
    const plain = curve(p0, a.end, p3, b.start);                  // the first way out rarely touches the circle
    if (sweep < 1.9 && plain.every(q => dist(q, [n.x, n.y]) > 2.8)) return {sweep, pts: plain};
    const s0 = t0 + dir * lead, s1 = t0 + dir * (sweep - lead), arc = [];
    for (let k = 1; k < 10; k++) arc.push(on(s0 + (s1 - s0) * k / 10));
    const all = [...curve(p0, a.end, on(s0), along(s0)), ...arc, ...curve(on(s1), along(s1), p3, b.start)], c = lengths(all);
    return {sweep, pts: Array.from({length: 17}, (_, k) => k < 16 ? sample(all, c, c[c.length - 1] * k / 16) : p3)};
  }
  // How far round from one bearing to another, the way traffic circulates.
  sweep(t0, t1) { const s = (t1 - t0) * (this.side < 0 ? 1 : -1) % (Math.PI * 2); return s < 0 ? s + Math.PI * 2 : s; }
  // Metres along t that a vehicle's rear must reach before s is free; -1 when two vehicles on these paths never touch. sLong, tLong: whether
  // the vehicles on them are long ones. In a turn these cut the corner, so they need more room, but only on the inner side of their turn.
  clearAfter(s, sLong, t, tLong) {
    if (s.a === t.a && s.i === t.i) return -1;
    if (s.b === t.b && s.j === t.j) return t.length;
    const key = t.id * 4 + (sLong ? 2 : 0) + (tLong ? 1 : 0);
    let v = s.clear.get(key);
    if (v !== undefined) return v;
    // slim: closer than this and they touch. wide: the distance drivers keep from a path that does touch theirs.
    // Two streams that only pass each other on the same street may come closer: where the number of lanes changes, both shift sideways together.
    const beside = s.a === t.a, pass = !s.swing && !t.swing && s.a.road === t.b.road && s.b.road === t.a.road, slim = beside || pass ? 1.2 : 2.2 + (sLong ? .25 : 0) + (tLong ? .25 : 0), wide = beside ? 1.2 : 2.7;
    const inner = (u, k, q) => { const a = u.pts[k], b = u.pts[k + 1]; return ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) * this.screenAngle(u.a, u.b) > 0; };
    let touch = false; v = -1;
    for (let i = t.pts.length - 2; i >= 0 && !(touch && v >= 0); i--) for (let j = 0; j < s.pts.length - 1; j++) {
      const d = segSeg(t.pts[i], t.pts[i + 1], s.pts[j], s.pts[j + 1]); if (d >= 4.2) continue;
      const more = !beside && (sLong && s.swing && inner(s, j, t.pts[i + 1]) || tLong && t.swing && inner(t, i, s.pts[j + 1])) ? 1.5 : 0;
      if (v < 0 && d < wide + more) v = t.cum[i + 1];
      if (d < slim + more) touch = true;
    }
    if (!touch) v = -1;
    s.clear.set(key, v);
    return v;
  }
  // Two paths t and u out of the same lane: how many metres along u a vehicle's rear must be, so that somebody on t can pass it. Infinity when both lead to
  // the same lane.
  partsAt(t, tLong, u, uLong) {
    if (t === u || t.b === u.b && t.j === u.j) return Infinity;
    const key = u.id * 4 + (tLong ? 2 : 0) + (uLong ? 1 : 0); let v = t.parts.get(key); if (v !== undefined) return v;
    const need = 2.2 + (tLong ? .25 : 0) + (uLong ? .25 : 0) + (tLong && t.swing || uLong && u.swing ? 1.5 : 0);      // a long vehicle cuts the corner
    v = 0; for (let k = u.pts.length - 2; k >= 0 && !v; k--) for (let j = 0; j < t.pts.length - 1; j++) if (segSeg(u.pts[k], u.pts[k + 1], t.pts[j], t.pts[j + 1]) < need) { v = u.cum[k + 1]; break; }
    t.parts.set(key, v); return v;
  }
  // All paths across the junction at the end of link l, from lane i or from every lane.
  paths(l, i) {
    const all = l.paths || (l.paths = l.out.flatMap(b => l.joins.get(b).flatMap((to, i) => to.map(j => this.turn(l, i, b, j)))));
    return i === undefined ? all : all.filter(t => t.i === i);
  }
  // Does nobody else at the junction ever get in the way of path t? Then a queue may stand on it, because it blocks nobody. Only for junctions
  // without lights, where nobody walks across, and not for roundabouts. Somebody beside t who could stay in their own lane but wants to change to another one
  // doesn't count, as long as t keeps its lane: lanes that lead on side by side don't block each other.
  lonely(t) {
    if (t.alone === undefined) {
      const n = this.nodes[t.a.to], keeps = this.ownLane(t.a, t.i, t.b) === t.j, beside = u => keeps && u.a === t.a && u.b === t.b && u.j !== u.i && this.ownLane(u.a, u.i, u.b) >= 0;
      t.alone = !n.ringNode && !n.dome && n.in.every(l => l.phase < 0 && this.paths(l).every(u => beside(u) || this.clearAfter(t, true, u, true) < 0 && this.clearAfter(u, true, t, true) < 0));
    }
    return t.alone;
  }
  // The lane of link b that lane i of link l simply leads on into, or -1 where the lanes don't run on side by side.
  ownLane(l, i, b) { return l.n <= b.n && !b.bus && l.joins.get(b)?.[i].includes(i) ? i : -1; }
  // dest is 'n<id>' for a way out of the map or 'r<id>' for a street in it. bus: for a bus, which may also use the directions for buses only.
  ends(dest, bus) {
    const id = +dest.slice(1), may = l => bus || !l.only;
    if (dest[0] === 'n') return this.nodes[id].in.filter(may);
    const on = this.links.filter(l => l.road.id === id && may(l));
    if (on.length) return on;
    const r = this.level.roads[id];                              // closed: park round the corner
    return this.links.filter(l => may(l) && [l.from, l.to].some(n => { const o = this.nodes[n].origin; return o === r.a || o === r.b; }));
  }
  // Can vehicles stop on street i? Not on a roundabout, and cars not where only buses may go.
  usable(i, bus) { return [0, 1].some(d => this.along(i, d).some(l => l.road.ring === undefined && (bus || !l.only))); }
  // The roads of this layout that lead into an area: [{i: street, x, y: where vehicles turn in, road: what it belongs to, link: true when the person linked it}].
  // For a car park these are the drawn and the moved roads that run into its outline, also when they just end there. For every area they are the roads in a.doors,
  // [{at: [x, y] on the street, id: of a drawn road}], which the person linked. The streets of the map inside the outline are missing here, because
  // the trips know those themselves (Demand.doors) and have to stay the same for every plan.
  entrances(a) {
    const key = [lotKey(a), a.kind, JSON.stringify(a.doors)].join('|'), had = this.into || (this.into = new Map()); if (had.has(key)) return had.get(key);
    const lv = this.level, map = lv.map || lv, edge = [...a.pts, a.pts[0]], best = new Map(), rootOf = k => lv.roads[k].root ?? k, off = p => inPoly(p, a.pts) ? 0 : project(p, edge).d;
    const add = (road, e) => { const was = best.get(road); if (!was || e.score > was.score) best.set(road, {...e, road}); };
    if (KINDS[a.kind]?.lot) lv.roads.forEach((r, i) => {
      if (r.gone || r.level || r.cls === 'motorway' || r.cls === 'trunk' || r.built === undefined && !(r.moved?.length && !runsInto(map.roads[rootOf(i)].pts, a.pts))) return;
      const road = r.built !== undefined ? 'b' + r.built : 'm' + rootOf(i), end = [r.a, r.b].map(n => lv.nodes[n]).find(n => n.end && off([n.x, n.y]) < DOORSTEP), run = runsInto(r.pts, a.pts);
      if (end) add(road, {i, x: end.x, y: end.y, score: 1e6}); else if (run) add(road, {i, x: run.at[0], y: run.at[1], score: run.length});
    });
    const ran = new Set(best.keys());
    for (const d of a.doors || []) {
      let root = -1, far = 30; if (d.id === undefined) map.roads.forEach((r, k) => { const m = project(d.at, r.pts).d; if (m < far) { far = m; root = k; } });
      const road = d.id !== undefined ? 'b' + d.id : 'm' + root; if (ran.has(road)) continue;
      lv.roads.forEach((r, i) => {
        if (r.gone || (d.id !== undefined ? r.built !== d.id : r.built !== undefined || rootOf(i) !== root)) return;
        const c = lengths(r.pts), L = c[c.length - 1]; for (let s = 0; s < L + 4; s += 4) { const p = sample(r.pts, c, Math.min(s, L)); add(road, {i, x: p[0], y: p[1], link: true, score: -off(p)}); }
      });
    }
    const o = [...best.values()]; had.set(key, o); return o;
  }
  // Where a trip really starts or ends on this layout: {dest, spot}. The trips themselves don't know the drawn roads, so that they stay the
  // same for every plan. A street that was cut needs the right piece. A place that is closer to a drawn road is reached from there. And when
  // a drawn road ends at a car park, half of the cars for places within PARK metres go there. luck: a number from 0 to 1 that belongs to the trip; 2 keeps it on its own street.
  // A spot in an area (spot.area) may be reached by one of its other entrances instead, each with the same share of the vehicles, see entrances().
  // luck of 2 and a fraction: only those entrances or its own street.
  seat(dest, spot, car, luck, bus) {
    const lv = this.level; if (spot?.area && dest[0] === 'r' && luck !== 2) {
      const E = this.entrances(spot.area).filter(e => this.usable(e.i, bus)), root = +dest.slice(1), own = E.length && lv.roads.some((r, k) => (k === root || r.root === root) && this.usable(k, bus)) ? spot.own : 0, e = E[Math.floor(luck % 1 * (own + E.length)) - own];
      if (e) return {dest: 'r' + e.i, spot: {x: e.x, y: e.y, at: true}};
    }
    if (this.anyLoop && dest[0] === 'r' && spot && this.along(+dest.slice(1), 0).concat(this.along(+dest.slice(1), 1)).some(l => l.road.ring !== undefined)) {      // nobody stops on a roundabout: the nearest street beside it
      let b = -1, d = Infinity; lv.roads.forEach((r, i) => { if (r.gone || lv.nodes[r.a].gate || lv.nodes[r.b].gate || ![0, 1].some(k => this.along(i, k).some(l => l.road.ring === undefined && (bus || !l.only)))) return; const k = project([spot.x, spot.y], r.pts).d; if (k < d) { d = k; b = i; } });
      if (b >= 0) return {dest: 'r' + b, spot};
    }
    if (!lv.map || !spot || dest[0] !== 'r') return {dest, spot};
    const root = +dest.slice(1), p = [spot.x, spot.y], open = i => [0, 1].some(d => this.along(i, d).some(l => bus || !l.only));
    if (car && luck < .5 && !spot.lot) { let best = null, d = PARK; for (const n of lv.parks) { const k = near(lv.nodes[n], p), i = lv.roads.findIndex(r => r.a === n || r.b === n); if (k < d && open(i)) { d = k; best = {dest: 'r' + i, spot: {x: lv.nodes[n].x, y: lv.nodes[n].y, at: true, park: true}}; } } if (best) return best; }
    let i = root, d = Infinity; const own = lv.map.roads.length, score = (r, k) => project(p, r.pts).d + k;
    lv.roads.forEach((r, k) => { if (k !== root && k < own || !open(k)) return; const mine = (r.root ?? k) === root; if (!mine && (luck > 1 || r.built === undefined || r.level || r.cls === 'motorway' || !spot.at)) return; const v = score(r, mine ? 0 : 5); if (v < d) { d = v; i = k; } });
    return {dest: 'r' + i, spot};
  }
  // The best way to dest from every lane of the whole map at once: a Dijkstra search backwards from the destination. cost is in seconds and
  // counts today's queues, so drivers avoid jams. pass: for traffic that only passes through, which keeps to main roads. The result is shared by everybody going there and renewed when it is older than keep seconds.
  // exit: for lanes into a roundabout that are only for some exits, the one to take.
  // Only a bus gets a way into a direction for buses only. Somebody who is in one already, because it was just made one, still finds the way out.
  route(dest, now, lorry, pass, bus) {
    bus = bus || !this.anyOnly; const key = dest + (lorry ? 'L' : '') + (pass ? 'P' : '') + (bus ? '' : 'C'), old = this.routes.get(key);
    if (old && now - old.at < old.keep) return old;
    const N = this.states, next = new Array(N).fill(undefined), exit = new Map(), cost = new Float64Array(N).fill(Infinity);
    // The heap is two plain lists, costs and states, because this search is where a large map spends most of its time.
    const H = [], Q = []; let n = 0;
    const push = (c, s) => { let i = n++; while (i) { const p = i - 1 >> 1; if (H[p] <= c) break; H[i] = H[p]; Q[i] = Q[p]; i = p; } H[i] = c; Q[i] = s; };
    const drop = () => { const c = H[--n], s = Q[n]; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && H[k + 1] < H[k]) k++; if (H[k] >= c) break; H[i] = H[k]; Q[i] = Q[k]; i = k; } if (n) { H[i] = c; Q[i] = s; } };
    const time = this.links.map(l => {
      let t = l.travel;
      for (const k of l.lanes) if (k.cars.length) t = Math.max(t, Math.min(now - k.cars[0].entered, 400));
      return t + (this.nodes[l.to].widen || this.nodes[l.to].open ? 0 : 2) + (lorry && l.noLorry ? 1e5 : 0) + (pass ? l.shun : 0);
    });
    for (const e of this.ends(dest, bus)) for (let i = 0; i < e.n; i++) { const s = e.base + i; cost[s] = time[e.id]; next[s] = null; push(cost[s], s); }
    while (n) {
      const c = H[0], s = Q[0]; drop();
      const l = this.owner[s]; if (c > cost[s] || l.only && !bus) continue;
      for (const [p, i, via, x] of this.back[s]) { let k = c + time[p.id]; if (via) for (const o of via) k += time[o.id]; const q = p.base + i; if (k < cost[q]) { cost[q] = k; next[q] = via ? via[0] : l; if (via) exit.set(q, x); push(k, q); } }
    }
    const r = {at: now, next, cost, exit, bus, keep: this.level.big ? (110 + this.routes.size * 37 % 90) * (this.level.span > 10500 ? 2.5 : 1) : 30};   // big maps take turns, so that nothing hitches. On huge ones trips are long and a jam matters later
    this.routes.set(key, r);
    return r;
  }
  // The best lane of a link for a route, or -1 when none leads there.
  bestLane(r, l) { let b = -1; for (let i = 0; i < l.n; i++) if (r.cost[l.base + i] < Infinity && (b < 0 || r.cost[l.base + i] < r.cost[l.base + b])) b = i; return b; }
  nextLink(r, l) { const i = this.bestLane(r, l); return i < 0 ? undefined : r.next[l.base + i]; }
  // Turns each bus line of the map into a list of links with its stops. A line whose street is closed goes round by the quickest way.
  _buses() {
    this.buses = [];
    (this.level.bus_lines || []).forEach((b, k) => {
      const line = {index: k, ref: b.ref, to: b.to, links: [], stops: [], due: k * 97 % (this.level.bus_every || BUS_EVERY)}, place = {};
      b.legs.forEach(([road, d], i) => {
        const all = this.along(road, d), l = all[0];
        if (!l) return;                                          // closed in this direction: go round it
        let at = line.links[line.links.length - 1];
        if (at && !at.out.includes(l)) {
          const way = this.route('r' + road, 0, false, false, true), seen = new Set(); let quit = null;
          const next = l => { const q = l.road.ring === undefined ? this.exitOf(way, l) : quit; return l.road.ring !== undefined && q && this.leave(q, l) || this.nextLink(way, l); };
          const via = [];
          while (at && next(at) && next(at) !== l && !seen.has(at)) { seen.add(at); const to = next(at); if (at.road.ring === undefined) quit = this.exitOf(way, at); at = to; via.push(at); }
          if (!at || next(at) !== l) return;
          line.links.push(...via);
        }
        place[i] = line.links.length; line.links.push(...all);
      });
      if (!line.links.length || !this.nodes[line.links[0].from].gate || !this.nodes[line.links[line.links.length - 1].to].gate) return;
      for (const [leg, m] of b.stops) if (place[leg] !== undefined) {
        const all = this.along(...b.legs[leg]); let k = all.length - 1; while (k && all[k].s0 > m) k--;
        const l = all[k];
        if (l.length <= 14) continue;
        let at = clamp(m - l.s0, 12.5, Math.max(12.5, l.length - 1.5));
        for (const w of l.walks || []) if (at > w.at[0] - WAIT_LINE && at < w.at[0] + HALF + 12) at = w.at[0] - WAIT_LINE - .5;      // no bus stops on top of a crossing
        line.stops.push([place[leg] + k, Math.max(at, 1)]);
      }
      line.stops.sort((a, b) => a[0] - b[0] || a[1] - b[1]); this.buses.push(line);
    });
    this.routes.clear();
  }
  // Which ways in reach which ways out, for a car. Most do so through one common heart, so only the rest is searched one by one.
  gatePairs() {
    const pairs = new Set(), N = this.states, links = this.links.filter(l => !l.only), owner = new Array(N);
    for (const l of links) for (let i = 0; i < l.n; i++) owner[l.base + i] = l;
    const ahead = Array.from({length: N}, () => []);
    for (let s = 0; s < N; s++) if (owner[s]) for (const [p, i] of this.back[s]) if (!p.only) ahead[p.base + i].push(s);
    const walk = (seed, next) => { const seen = new Uint8Array(N), todo = seed.slice(); for (const s of todo) seen[s] = 1; while (todo.length) for (const t of next(todo.pop())) if (!seen[t]) { seen[t] = 1; todo.push(t); } return seen; };
    const fwd = s => ahead[s], bwd = s => this.back[s].filter(([p]) => !p.only).map(([p, i]) => p.base + i), all = l => l.lanes.map((_, i) => l.base + i);
    let heart = null, from = null, to = null, size = -1;
    for (let k = 0; k < 6 && links.length; k++) {
      const l = links[Math.floor((k + .5) / 6 * links.length)], a = walk([l.base], fwd), b = walk([l.base], bwd); let n = 0;
      for (let s = 0; s < N; s++) if (a[s] && b[s]) n++;
      if (n > size) { size = n; heart = l; from = a; to = b; }
    }
    const outs = this.nodes.filter(n => n.gate).map(n => ({id: n.id, in: n.in.filter(l => !l.only)})).filter(n => n.in.length);
    for (const l of links) if (this.nodes[l.from].gate) {
      const direct = all(l).some(s => to[s]); let seen = null;
      for (const n of outs) {
        const ok = direct && n.in.some(e => all(e).some(s => from[s])) || (seen || (seen = walk(all(l), fwd)), n.in.some(e => all(e).some(s => seen[s])));
        if (ok) pairs.add(l.from + '>' + n.id);
      }
    }
    return pairs;
  }
}
// Builds only this junction and the streets that touch it, with the far ends of those streets as map edges.
// Would a roundabout fit at this junction, whatever happens elsewhere?
function ringFits(level, id, ring) {
  const roads = level.roads.map(r => r.a === id || r.b === id ? r : null), nodes = level.nodes.map((n, i) => ({...n, ring: i === id ? ring : undefined}));
  const keep = roads.filter(Boolean), used = new Map(); keep.forEach(r => { for (const n of [r.a, r.b]) if (!used.has(n)) used.set(n, used.size); });
  return !new Network({...level, map: undefined, bus_lines: [], nodes: [...used.keys()].map(n => ({...nodes[n], gate: n !== id})), roads: keep.map(r => ({...r, a: used.get(r.a), b: used.get(r.b)}))}, null).badRings.length;
}
// The control of a junction: what the plan says, or else what is there today.
const pickEdit = (e, ring, mini) => ({control: ring ? 'ring' : mini ? 'mini' : undefined, ring, signs: {}, ...(e ? {greens: e.greens, split: e.split, stages: e.stages, signs: e.signs || {}, joins: e.joins, ...(e.control ? {control: e.control, ring: e.ring || ring} : {})} : {})});   // ring: a roundabout that is there today

// A street that nobody can reach, or that nobody can leave, once a street was taken away. Returns its name, or null. base: streets that are cut off today don't count.
function cutOff(net, base) {
  if (!net.level.loose?.size) return null;
  const walk = (seed, next) => { const seen = new Set(seed), todo = [...seen]; while (todo.length) for (const l of next(todo.pop())) if (!l.only && !seen.has(l)) { seen.add(l); todo.push(l); } return seen; };
  const lost = net => {
    const L = net.links.filter(l => !l.only && l.road.id >= 0), into = walk(net.links.filter(l => net.nodes[l.from].gate), l => l.out), away = walk(net.links.filter(l => net.nodes[l.to].gate), l => l.into);
    return new Set([into, away].flatMap(ok => { const on = new Set([...ok].map(l => l.road.id)); return L.filter(l => !on.has(l.road.id)).map(l => l.road.id); }));
  };
  const was = base.lost || (base.lost = lost(base)), i = [...lost(net)].find(i => !was.has(net.level.roads[i].root ?? i)); return i === undefined ? null : net.level.roads[i].name || 'One street';
}
// Every edit goes through here before it is used. gaps: only say whether it can be built at all. That is for a plan that takes streets away: until somebody draws
// a new road, trips that have no way are left out. level may be the map itself or the one with drawn roads in it. base is the network without a plan: what could be reached today must stay reachable.
// Can everybody still get everywhere? Returns a reason why not, or null.
function check(level, plan, base, gaps) {
  const net = new Network(level, plan);
  if (net.error || gaps) return net.error;
  const alone = cutOff(net, base); if (alone) return `${alone} would be cut off from the other streets.`;
  if (net.links.some(l => !net.nodes[l.to].gate && !net.nodes[l.to].end && !l.out.some(o => !o.only || l.only))) return 'Traffic on one of these roads would have nowhere to go.';
  if (net.trapped().length) return 'Some traffic would get in and never get out again.';
  const now = net.gatePairs(), roads = base.level.roads;
  for (const p of base.pairs || (base.pairs = base.gatePairs())) if (!now.has(p)) {
    const [a, b] = p.split('>').map(g => (roads.find(r => (r.a == g || r.b == g) && r.name) || {name: 'one edge'}).name);
    return `Nobody could get from ${a} to ${b} any more.`;
  }
  return null;
}

// ---- who wants to go where: the same trips for the same seed, whatever the plan ----
// Every vehicle has a reason to be on the road (why) and a place that goes with it. When the map has no such place,
// or the driver prefers one elsewhere, the trip leads off the map: a hospital in the next district, say.
class Demand {
  // base: the network without a plan, so that trips don't depend on it. entries and exits are at the edge of the map.
  constructor(base, seed, settings) {
    this.base = base; this.seed = seed; this.rng = random(seed); this.settings = settings; this.due = 0;
    this.clock = (settings.from || 0) * 3600; this.hold = false;  // seconds since midnight, used only when settings.day is there. hold: the clock stands still
    this.shares = TYPES.map(t => t.share);
    this.entries = base.links.filter(l => base.nodes[l.from].gate && !l.only); this.entryW = this.entries.map(l => DEMAND[l.rank]);
    this.exits = base.nodes.filter(n => n.gate && n.in.some(l => !l.only)); this.exitW = this.exits.map(n => n.in.reduce((s, l) => s + (l.only ? 0 : DEMAND[l.rank]), 0));
    this.streets = base.roads.filter(r => r.ring === undefined && lengths(r.pts).pop() > 40 && !base.nodes[r.a].gate && !base.nodes[r.b].gate);
    if (!base.targets) base.targets = findTargets(base.level, this.streets);
    if (!base.reach) base.reach = base.gatePairs();
    this.sides = edgesOf(base.level);
    this.crash = random(seed + 999); this.more = random(seed + 555); this.rebuild();
  }
  // The lists to draw from. Drawn areas make their streets more or less likely as a start or an end.
  rebuild() {
    const areas = this.areas = this.settings.areas || [], lv = this.base.level;
    this.factor = new Map(); this.all = Object.fromEntries(Object.entries(this.base.targets).map(([k, v]) => [k, v.slice()]));
    this.marked = areas.filter(a => this.kind(a)).map(a => {     // marked areas have traffic of their own, in place of what the map knows there
      if (!this.kind(a).lot) for (const k in this.all) this.all[k] = this.all[k].filter(t => !inPoly([t.x, t.y], a.pts));      // a car park takes no place away
      return {a, due: [0, 0], doors: this.doors(a)};
    });
    // The car parks of the map. Their cars come out of the usual traffic, see swap().
    this.lotsSet = this.settings.lots; this.version = (this.version || 0) + 1; this.swapFor = null; const doors = this.base.lotDoors || (this.base.lotDoors = new Map());
    this.mapped = lotsOn(lv, areas, this.lotsSet).map(({i, a}) => {
      const key = i + a.use + JSON.stringify(a.doors), o = lv.parking[i]; if (!doors.has(key)) doors.set(key, this.doors(a).filter(t => this.streets[t.i].pts.some((p, j, P) => j && pointSeg([o.x, o.y], P[j - 1], p) < FAR_STREET))); return {i, a, doors: doors.get(key)};      // one that is far from every street of the map has no traffic
    }).filter(m => m.doors.length);
    for (const a of areas) if (!a.kind && !['home', 'work'].some(k => this.all[k].some(t => inPoly([t.x, t.y], a.pts)))) this.streets.forEach((r, i) => {
      const c = lengths(r.pts), L = c[c.length - 1], p = sample(r.pts, c, L / 2);     // the map knows no homes here, but somebody drew it, so people live here
      if (inPoly(p, a.pts)) this.all.home.push({i, x: p[0], y: p[1], w: L / 12, name: ''});
    });
    for (const a of areas) if (!a.kind && a.doors?.length) { const own = new Set(this.doors(a).filter(t => t.own).map(t => t.i)).size; for (const k in this.all) this.all[k] = this.all[k].map(t => inPoly([t.x, t.y], a.pts) ? {...t, area: a, own} : t); }      // roads that the person linked to it
    const of = (o, p) => { let a = null; for (const x of areas) if (inPoly(p, x.pts)) a = x; this.factor.set(o, !a ? [1, 1, null] : a.kind ? [1, 1, a] : [a.out, a.in, a]); };
    for (const k in this.all) for (const t of this.all[k]) of(t, [t.x, t.y]);
    for (const m of this.mapped) for (const t of m.doors) of(t, [t.x, t.y]);
    for (const l of this.entries) { const n = this.base.nodes[l.from]; of(l, [n.x, n.y]); }
    for (const n of this.exits) of(n, [n.x, n.y]);
    this.edges = this.settings.edges; this.edge = new Map();      // the person's settings for streets at the edge of the map, by junction there
    for (const [E, e] of matchEdges(this.sides, this.edges)) for (const n of E.nodes) this.edge.set(n, e);
    const free = areas.filter(a => !a.kind); this.most = free.reduce((m, a) => Math.max(m, a.out), 1) * free.reduce((m, a) => Math.max(m, a.in), 1) * [...this.edge.values()].reduce((m, e) => Math.max(m, e.in, e.out), 1);
    this.from = {}; this.to = {};
    let goals = null;
    if (lv.big && this.streets.length > 140) {                   // on a big map trips end at a fixed set of streets, to save time
      const r = random(77), kinds = Object.keys(this.all).filter(k => this.all[k].length); goals = new Set();
      for (let k = 0; goals.size < 140 && kinds.length && k < 4000; k++) { const list = this.all[kinds[k % kinds.length]]; goals.add(list[Math.floor(r() * list.length)].i); }
      for (const a of areas) { const own = [...new Set(kinds.flatMap(k => this.all[k].filter(t => this.factor.get(t)[2] === a).map(t => t.i)))]; for (let k = 0; k < 30 && own.length; k++) goals.add(own.splice(Math.floor(r() * own.length), 1)[0]); }
    }
    for (const k in this.all) {
      const w = this.all[k].map(t => t.w); this.from[k] = table(this.all[k], w);
      if (!goals) { this.to[k] = this.from[k]; continue; }
      const own = t => this.factor.get(t)[2], full = new Map(), part = new Map(), list = this.all[k].filter(t => goals.has(t.i));
      for (const t of this.all[k]) full.set(own(t), (full.get(own(t)) || 0) + t.w);
      for (const t of list) part.set(own(t), (part.get(own(t)) || 0) + t.w);
      this.to[k] = table(list, list.map(t => t.w * full.get(own(t)) / part.get(own(t))));
    }
    const sum = k => this.all[k].reduce((s, t) => s + t.w, 0), h = sum('home'), w = sum('work'); this.homes = h / Math.max(h + w, 1);
    this.odds = {}; for (const k in WHY) this.odds[k] = k === 'goods' || k === 'ride' || k === 'pass' ? .9 : 1 - Math.exp(-this.all[k].length / WHY[k].enough);
    this.gates = table(this.entries, this.entryW);
    // Traffic of marked areas has its own amount, so a setting at the edge only changes which way it comes and goes.
    const inW = this.entries.map((l, i) => this.entryW[i] * (this.edge.get(l.from)?.in ?? 1)); this.waysIn = inW.some(w => w) ? table(this.entries, inW) : null;
    this.outW = this.exits.map((n, i) => this.exitW[i] * (this.edge.get(n.id)?.out ?? 1)); this.waysOut = this.outW.some(w => w);
  }
  // What a marked area is: one of KINDS, or a kind the person made (settings.kinds).
  kind(a) { return !a.kind ? null : Object.hasOwn(KINDS, a.kind) ? KINDS[a.kind] : this.settings.kinds?.[a.kind] || null; }
  // Do children go to school or back now? On a day when the schools are closed they don't. The times without a clock that fall into their hours are the morning and the school run.
  get schoolTime() {
    const day = this.settings.day, m = this.clock / 60; if (!day) return SCHOOL_HOURS.some(([a, b]) => CLOCK[this.settings.time] * 60 >= a && CLOCK[this.settings.time] * 60 < b);
    return SCHOOL_HOURS.some(([a, b]) => m >= a && m < b) && (day.hours.school || WEEKDAY.school).some(v => v > 0);
  }
  get hour() { return Math.floor(this.clock / 3600) % 24; }
  // The numbers for now: the chosen time of day, or the present hour of the chosen day.
  get now() {
    const day = this.settings.day; if (!day) return TIMES[this.settings.time];
    if (this._day !== day || this._hour !== this.hour) { this._day = day; this._hour = this.hour; this._now = hourOf(day, this.hour); }
    return this._now;
  }
  // How much traffic there is now, compared with midday.
  get busy() { const A = this.settings.day?.amount; return A ? amountAt(A, this.clock / 60) / 100 : this.now.busy; }
  get rate() { return (this.base.level.flow || 3000) * this.busy * this.settings.volume; }    // vehicles per hour, before any area
  // Makes the lists again when the areas or the edges have changed.
  fresh() { if ((this.settings.areas || []) !== this.areas && (this.settings.areas || this.areas.length) || this.settings.edges !== this.edges || this.settings.lots !== this.lotsSet) this.rebuild(); }
  // The trips that start in the next dt seconds. most is the highest factor of any area or street at the edge: that many more trips are drawn, and one()
  // throws away the surplus elsewhere. That way areas raise traffic without changing the other trips.
  *trips(dt) {
    this.fresh();
    const extra = []; this.due += this.rate * this.most / 3600 * dt;
    while (this.due >= 1) { this.due--; const t = this.one(); if (t) yield t; }
    for (const m of this.marked) this.typical(m.a).forEach((v, k) => {
      m.due[k] += v * (k ? m.a.out : m.a.in) / 3600 * dt;
      while (m.due[k] >= 1) { m.due[k]--; const t = this.own(m, k); if (t) extra.push(t); }
    });
    if (this.settings.day && !this.hold) this.clock = (this.clock + dt * (this.settings.pace || 1)) % 86400;      // pace: how much faster than the traffic the day goes by
    yield* extra;
  }
  // Vehicles an hour [coming to, leaving] a marked area, before its own settings.
  typical(a) {
    const K = this.kind(a), P = a.pts; let A = 0;
    if (K.lot) {                                                 // by its places, not by its size
      const {like, turn} = lotOf(a), v = placesOf(a) * turn * this.settings.volume, day = this.settings.day, h = this.hour; if (!day) return KINDS[like][this.settings.time].map(n => n / PEAK[like] * v);
      const n = v * (day.hours[like] || WEEKDAY[like])[h] / 100, k = ARRIVING[like][h] / 100; return [n * k, n * (1 - k)];
    }
    P.forEach((p, i) => { const q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; });
    if (K.hours) return this.ownHours(a.kind, K).map(v => v * this.settings.volume);      // a kind of one's own has a number of vehicles, whatever its size
    const size = clamp(Math.abs(A) / 20000 / K.ha, K.lo, K.hi) * this.settings.volume, day = this.settings.day, h = this.hour;
    if (!day) return K[this.settings.time].map(v => v * size);
    if (a.kind === 'home') return [K.evening[0] * this.now.home[0] * size, K.morning[1] * this.now.home[1] * size];
    const v = PEAK[a.kind] * (day.hours[a.kind] || WEEKDAY[a.kind])[h] / 100 * size, k = ARRIVING[a.kind][h] / 100; return [v * k, v * (1 - k)];
  }
  // The same for a kind of one's own: {name, peak: vehicles arriving in the busiest hour, stay: hours until they leave, hours: [24 numbers]}.
  // A day may have other hours for it.
  ownHours(key, K) {
    const day = this.settings.day, h = day ? this.hour : CLOCK[this.settings.time], H = day?.hours[key] || K.hours;
    return [K.peak * H[h] / 100, K.peak * H[(h - K.stay + 24) % 24] / 100];
  }
  // The share of places that is taken in a car park when the traffic starts.
  taken(a) { const h = this.hour, far = t => { const d = Math.abs(CLOCK[t] - h); return Math.min(d, 24 - d); }; return lotOf(a).taken[this.settings.day ? Object.keys(CLOCK).reduce((x, y) => far(y) < far(x) ? y : x) : this.settings.time]; }
  // The shares of trips [passing through, coming in, going out, staying inside] now. In the morning people leave where homes are and arrive where jobs are,
  // in the evening the other way round.
  get mix() {
    const T = this.now, h = .05 + .9 * this.homes, both = T.mix[1] + T.mix[2]; if (!T.tide) return T.mix;
    return [T.mix[0], both * (.5 + Math.abs(T.tide) * ((T.tide > 0 ? 1 - h : h) - .5)), both * (.5 + Math.abs(T.tide) * ((T.tide > 0 ? h : 1 - h) - .5)), T.mix[3]];
  }
  // The car parks of the map get their cars from the usual traffic, or a city centre with thousands of places would lock up. swap(k, r, s) gives the spot of a
  // car park that stands in for the place where a trip ends (k 0) or starts (1), or null when the trip stays as it is. r and s are between 0 and 1.
  // So many trips are swapped that every car park has its typical traffic, but never more than SWAP of the trips that could be.
  swap(k, r, s) {
    if (!this.mapped.length) return null;
    const T = this.now; if (this.swapFor !== T || this.swapBusy !== this.busy) {
      this.swapFor = T; this.swapBusy = this.busy;
      const v = this.mapped.map(m => this.typical(m.a)), all = o => Object.values(o).reduce((a, b) => a + b, 0), mix = this.mix, cars = this.shares.slice(0, 3).reduce((a, b) => a + b, 0) / all(this.shares), home = (T.why.home || 0) / all(T.why);
      const there = Object.keys(T.why).reduce((a, w) => a + (w === 'home' ? 0 : T.why[w] * this.odds[w]), 0) / all(T.why), supply = [(mix[1] + mix[3]) * there, (mix[2] + mix[3]) * (home + (1 - home) * .2)].map(x => x * cars * this.rate);
      this.swaps = [0, 1].map(j => { const w = v.map(x => x[j]), sum = all(w); return {share: supply[j] > 0 ? Math.min(SWAP, sum / supply[j]) : 0, from: sum ? table(this.mapped, w) : null}; });
    }
    const {share, from} = this.swaps[k]; if (!from || r >= share) return null;
    const m = from.get(r / share); return m.doors[Math.floor(s * m.doors.length)];
  }
  // Where vehicles turn in: spots on the streets inside the outline and where a lane from inside comes out on a street (a.into, from the importer), or on the
  // nearest street when there is neither. own: how many entrances these are, 0 for the nearest street, which is only a guess. Network.seat adds the
  // roads of the plan.
  doors(a) {
    const lot = this.kind(a).lot ? {lot: lotKey(a), why: lotOf(a).why} : null, o = [], X = a.pts.reduce((s, p) => s + p[0], 0) / a.pts.length, Y = a.pts.reduce((s, p) => s + p[1], 0) / a.pts.length; let near = null, best = 1e9;
    this.streets.forEach((r, i) => { if (lot && (r.level || r.cls === 'motorway' || r.cls === 'trunk')) return; const c = lengths(r.pts), L = c[c.length - 1]; for (let s = 10; s < L - 5; s += 25) { const p = sample(r.pts, c, s), d = Math.hypot(p[0] - X, p[1] - Y); if (inPoly(p, a.pts)) o.push({i, x: p[0], y: p[1], w: 1, name: a.name, at: true, ...lot}); if (d < best) { best = d; near = {i, x: X, y: Y, w: 1, name: a.name, at: true, ...lot}; } } });
    const ways = new Set(o.map(t => t.i)); let own = ways.size;
    for (const p of a.into || []) { let b = -1, d = 20; this.streets.forEach((r, i) => { const k = r.level || r.cls === 'motorway' || r.cls === 'trunk' ? d : project(p, r.pts).d; if (k < d) { d = k; b = i; } }); if (b >= 0 && !ways.has(b)) { own++; o.push({i: b, x: p[0], y: p[1], w: 1, name: a.name, at: true, ...lot}); } }
    if (!o.length) return near ? [{...near, area: a, own: 0}] : [];
    const few = Math.max(1, Math.ceil(o.length / 40)); return o.filter((_, k) => k % few === 0).map(t => ({...t, area: a, own}));
  }
  // One trip to (leaving 0) or from (1) a marked area.
  own(m, leaving) {
    const r = this.more, d = Array.from({length: 9}, r), T = this.now, k = Object.hasOwn(KINDS, m.a.kind) ? m.a.kind : 'own', door = m.doors[Math.floor(d[0] * m.doors.length)]; if (!door) return null;
    const lorry = k !== 'parking' && d[1] < ({shop: .06, work: .06, hospital: .03, fast: .03}[k] || .01), type = lorry ? LORRY : pick(this.shares.slice(0, 3), d[2]), Y = TYPES[type];
    let why = k === 'parking' ? lotOf(m.a).why : k, other = k === 'home' ? draw(T.back, d[3]) : 'home';
    if (leaving) { if (k !== 'home') why = d[3] < .8 ? 'home' : 'work'; else { const w = {...T.why}; delete w.home; why = draw(w, d[3]); } other = why; }
    if (lorry) why = 'goods';
    const t = {type, why, eager: Y.eager * (.93 + .14 * d[4]), color: Y.paint[Math.floor(d[5] * Y.paint.length)]};
    const spot = d[6] < .5 * this.odds[other] ? (leaving ? this.to : this.from)[other].get(d[7]) : null;     // about half of them live or work on this map
    if (!spot && !(leaving ? this.waysOut : this.waysIn)) return null;      // every way in or out is set to nothing
    if (leaving) { t.from = door; t.street = this.streets[door.i].id; t.dir = d[8] < .5 ? 0 : 1; if (spot) { t.to = spot; t.dest = 'r' + this.streets[spot.i].id; } else t.dest = 'n' + this.exits[pick(this.outW, d[7])].id; }
    else { t.to = door; t.dest = 'r' + this.streets[door.i].id; if (spot) { t.from = spot; t.street = this.streets[spot.i].id; t.dir = d[8] < .5 ? 0 : 1; } else { const l = this.waysIn.get(d[7]); t.entry = l.key; t.gate = l.from; } }
    return t.dest === 'r' + t.street ? null : t;
  }
  // One trip, or null. entry and gate: where it comes in from outside. street and dir: where it starts on the map. dest: see Network.ends.
  one() {
    const r = this.rng, d = Array.from({length: 12}, r), T = this.now;    // always twelve draws, so that plans stay comparable
    const type = pick(this.shares, d[1]), kind = pick(this.mix, d[0]), more = (x, n) => x * n % 1;      // more: another number from one that is drawn already
    const why = type === LORRY ? 'goods' : TYPES[type].ride ? 'ride' : draw(T.why, d[7]);
    const t = {type, why, eager: TYPES[type].eager * (.93 + .14 * d[2]), color: TYPES[type].paint[Math.floor(d[3] * TYPES[type].paint.length)]};
    let from = null, to = null, f = 1, out = 1, was = null;      // was: the place that a car park stands in for
    if (kind > 1) {                                              // sets out from a place on this map
      const k = why === 'home' ? draw(T.back, d[8]) : why === 'goods' ? 'shop' : d[8] < .8 ? 'home' : 'work';
      from = this.from[k].get(d[4]) || this.from.home.get(d[4]) || this.from.work.get(d[4]);
      if (from && type < 3 && k !== 'home' && !this.factor.get(from)[2]) { const o = this.swap(1, more(d[4], 7919), more(d[4], 104729)); if (o) { was = {from}; from = o; } }
    }
    if ((kind === 1 || kind === 3) && d[9] < this.odds[why]) { const k = why === 'goods' ? d[10] < .6 ? 'shop' : 'work' : why === 'ride' ? d[10] < .5 ? 'home' : 'work' : why; to = this.to[k].get(d[5]); 
      if (to && type < 3 && !was && why !== 'home' && !this.factor.get(to)[2]) { const o = this.swap(0, more(d[5], 7919), more(d[5], 104729)); if (o) { was = {to}; to = o; if (o.why !== 'parking') t.why = o.why; } }
    }
    if (!from && !to) t.why = 'pass';                            // comes from elsewhere and goes elsewhere
    if (from) { t.street = this.streets[from.i].id; t.dir = d[6] < .5 ? 0 : 1; t.from = from; f *= this.factor.get(from)[0]; }
    else { const l = this.gates.get(d[4]); t.entry = l.key; t.gate = l.from; f *= this.factor.get(l)[0]; }
    if (to) { t.dest = 'r' + this.streets[to.i].id; t.to = to; if (from && t.dest === 'r' + t.street) return null; f *= this.factor.get(to)[1]; }
    else {
      const w = this.exits.map((n, i) => from || n.id !== t.gate && this.base.reach.has(t.gate + '>' + n.id) ? this.exitW[i] : 0);
      if (!w.some(x => x)) return null;
      const n = this.exits[pick(w, d[5])]; t.dest = 'n' + n.id; f *= this.factor.get(n)[1]; out = this.edge.get(n.id)?.out ?? 1;
    }
    f *= bothEnds(from ? 1 : this.edge.get(t.gate)?.in ?? 1, out);
    if (was) {                                                   // the trip without the car park, for when nobody is parked there or no way leads to it
      const r = x => this.streets[x.i].id; t.plain = {...t, why, ...was, ...(was.from ? {street: r(was.from)} : {dest: 'r' + r(was.to)})}; if (t.plain.dest === 'r' + t.plain.street) t.plain = null;
    }
    return d[11] * this.most < f ? t : null;
  }
}
// The car parks of the map itself, as areas: [{i: its number in level.parking, a}]. Left out are those under an area that is marked as something, because
// that area stands in their place. lots: what the person changed, [{at: [x, y], use, places, doors}]. They are kept by position, like the edges of the map.
function lotsOn(level, areas, lots) {
  const L = level.parking || [], set = matchEdges(L.map((o, i) => ({i, at: [o.x, o.y]})), lots), own = new Map(set.map(([p, e]) => [p.i, e]));
  return L.map((o, i) => ({i, a: {name: o.name || '', kind: 'parking', use: own.get(i)?.use || o.use, places: own.get(i)?.places ?? o.places, pts: o.pts, out: 1, in: 1, ...(o.into ? {into: o.into} : {}), ...(own.get(i)?.doors ? {doors: own.get(i).doors} : {})}})).filter(({i}) => !(areas || []).some(a => a.kind && inPoly([L[i].x, L[i].y], a.pts)));
}
// The longest stretch of a line inside an outline: {length, at: its middle}, or null when it only touches it. DOORSTEP: a road that ends so close (m) to a
// car park was meant to reach it.
const DOORSTEP = 8;
function runsInto(pts, P) {
  const c = lengths(pts), L = c[c.length - 1]; let from = null, best = null;
  for (let s = 0; s <= L; s += 2) if (inPoly(sample(pts, c, s), P)) { from ??= s; if (s - from > (best ? best[1] - best[0] : 5)) best = [from, s]; } else from = null;
  return best && {length: best[1] - best[0], at: sample(pts, c, (best[0] + best[1]) / 2)};
}
// A car park is known by its outline, so it stays the same one when somebody renames it or changes its traffic.
const lotKey = a => a.pts.join(';');
// The factor for a trip from one edge of the map to another. When both ends ask for more, the higher one counts, and when both ask for less, the
// lower one. Multiplying them would give four times the through traffic to somebody who doubles a highway at both of its ends.
const bothEnds = (a, b) => a > 1 && b > 1 ? Math.max(a, b) : a < 1 && b < 1 ? Math.min(a, b) : a * b;
// The places where streets leave the map, the biggest street first: {name, rank, road: its biggest street, nodes, at: [x, y], out: direction away from
// the map, comes, goes: can vehicles enter and leave here}. The two carriageways of a highway often end at two junctions. They are one place here.
function edgesOf(level) {
  const o = [], where = new Map();
  level.roads.forEach((r, i) => { for (const e of [0, 1]) { const n = e ? r.b : r.a; if (level.nodes[n].gate) { if (!where.has(n)) where.set(n, []); where.get(n).push({r, i, e}); } } });
  for (const [n, W] of where) {
    const size = x => (RANKS[x.r.cls] ?? 1) * 20 + x.r.lanes[0] + x.r.lanes[1], m = W.reduce((a, b) => size(b) > size(a) ? b : a), same = W.filter(x => x.r.name === m.r.name), p = m.e ? m.r.pts.slice().reverse() : m.r.pts;
    const runs = (L, k) => L.some(x => { const d = k ? x.e : 1 - x.e; return x.r.lanes[d] > 0 && !x.r.only?.[d]; }) ? 1 : 0;      // for cars. k 0: out of the map, 1: into it. lanes[0] run from a to b
    o.push({name: m.r.name || '', rank: RANKS[m.r.cls] ?? 1, size: size(m), road: m.i, nodes: [n], at: [level.nodes[n].x, level.nodes[n].y], out: unit(sample(p, lengths(p), 30), p[0]), comes: !!runs(W, 1), goes: !!runs(W, 0), half: runs(same, 1) - runs(same, 0)});
  }
  o.sort((a, b) => b.size - a.size);
  for (let i = 0; i < o.length; i++) {
    const a = o[i]; if (!a.half) continue; let best = 60, k = -1;
    o.forEach((b, j) => { const d = dist(a.at, b.at); if (j > i && b.half === -a.half && a.rank === b.rank && (a.name === b.name || !a.name || !b.name) && a.out[0] * b.out[0] + a.out[1] * b.out[1] > .5 && d < best) { best = d; k = j; } });
    if (k < 0) continue;
    const [b] = o.splice(k, 1); a.nodes.push(b.nodes[0]); a.at = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2]; a.name = a.name || b.name; a.comes = a.goes = true; a.half = 0;
  }
  return o;
}
// Finds the places that the settings of a plan belong to. They are kept by position, [{at: [x, y], in, out}], so that they also fit a fresh copy
// of the map. Returns [[place, setting]]. far: how many metres the place may have moved.
function matchEdges(places, list, far = 15) {
  const o = new Map();
  for (const e of list || []) { let best = far, E = null; for (const p of places) { const d = dist(p.at, e.at); if (d < best && !o.has(p)) { best = d; E = p; } } if (E) o.set(E, e); }
  return [...o];
}
// Vehicles an hour that come in and leave at one place at the edge of the map.
function countEdge(base, settings, E, tries = 12000) {
  const D = new Demand(base, 31, settings), per = D.rate * D.most / tries, o = {in: 0, out: 0}, here = new Set(E.nodes), goals = new Set(E.nodes.map(n => 'n' + n));
  const add = (t, v) => { if (t && here.has(t.gate)) o.in += v; if (t && goals.has(t.dest)) o.out += v; };
  for (let i = 0; i < tries; i++) add(D.one(), per);
  for (const m of D.marked) D.typical(m.a).forEach((v, k) => { for (let i = 0; i < 400; i++) add(D.own(m, k), v * (k ? m.a.out : m.a.in) / 400); });
  return o;
}
// How many vehicles an hour set out from an area and arrive in it, and what for.
function countArea(base, settings, area, tries = 12000) {
  if (area.kind) {
    const D = new Demand(base, 31, settings), m = D.marked.find(m => m.a === area), v = D.typical(area), o = {in: v[0] * area.in, out: v[1] * area.out, why: {}};
    [o.in, o.out].forEach((v, k) => { for (let i = 0; i < 600; i++) { const t = D.own(m, k); if (t) o.why[t.why] = (o.why[t.why] || 0) + v / 600; } });
    return o;
  }
  const D = new Demand(base, 31, settings), per = D.rate * D.most / tries, o = {out: 0, in: 0, why: {}};
  for (let i = 0; i < tries; i++) {
    const t = D.one(); if (!t) continue;
    const a = D.factor.get(t.from || D.entries.find(l => l.key === t.entry))[2] === area, b = D.factor.get(t.to || D.exits.find(n => 'n' + n.id === t.dest))[2] === area;
    if (a) o.out += per; if (b) o.in += per; if (a || b) o.why[t.why] = (o.why[t.why] || 0) + per;
  }
  return o;
}
// draw: a key of o, in proportion to its value. inPoly: is point p inside outline P?
const draw = (o, r) => { const k = Object.keys(o); return k[pick(Object.values(o), r)]; };
const inPoly = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
function table(list, w) {                                        // draw from a long list quickly
  let s = 0; const sums = w.map(x => s += x);
  return {list, get(r) { if (!list.length) return null; r *= s; let a = 0, b = list.length - 1; while (a < b) { const m = a + b >> 1; if (sums[m] > r) b = m; else a = m + 1; } return list[a]; }};
}
// The places people drive to, by reason: {i: street, x, y, w: weight, name, at: true when the exact spot is known}.
function findTargets(level, streets) {
  const o = {}; for (const k in WHY) o[k] = [];
  const C = 120, grid = new Map(), far = level.big ? 260 : 110;
  streets.forEach((r, i) => { for (let j = 1; j < r.pts.length; j++) { const a = r.pts[j - 1], b = r.pts[j]; for (let x = Math.floor(Math.min(a[0], b[0]) / C); x <= Math.floor(Math.max(a[0], b[0]) / C); x++) for (let y = Math.floor(Math.min(a[1], b[1]) / C); y <= Math.floor(Math.max(a[1], b[1]) / C); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([i, a, b]); } } });
  const near = p => { let best = far, k = -1; const X = Math.floor(p[0] / C), Y = Math.floor(p[1] / C), R = Math.ceil(far / C); for (let x = X - R; x <= X + R; x++) for (let y = Y - R; y <= Y + R; y++) for (const [i, a, b] of grid.get(x + ',' + y) || []) { const d = pointSeg(p, a, b); if (d < best) { best = d; k = i; } } return k; };
  const put = (k, p, w, name) => { const i = near(p); if (i >= 0) o[k].push({i, x: p[0], y: p[1], w, name: name || '', at: true}); };
  for (const [k, x, y, name, size] of level.targets || []) if (o[k]) { put(k, [x, y], size || k === 'hospital' && /hosp|hôp|szpital|krankenhaus|klinik|病院/i.test(name) ? 12 : 1, name); put('work', [x, y], Math.max(size || 0, k === 'hospital' || k === 'school' ? 4 : 1), name); }
  for (const b of level.buildings) {
    let x = 0, y = 0, area = 0;
    b.pts.forEach((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; x += p[0]; y += p[1]; area += p[0] * q[1] - q[0] * p[1]; });
    const c = [x / b.pts.length, y / b.pts.length]; area = Math.abs(area) / 200;
    if (b.use === 'home') put('home', c, area);
    if (b.use === 'office' || b.use === 'shop') put('work', c, area);
    if (b.use === 'school') { if (!level.targets) put('school', c, area * .3); put('work', c, area * .5); }
    if (b.use === 'health') { if (!level.targets) put('hospital', c, area * .3); put('work', c, area * .5); }
    if (b.use === 'shop' && !level.targets) for (const k of ['shop', 'eat', 'fast', 'pub']) put(k, c, area);   // maps saved before places were kept
  }
  // big maps know land use, not single buildings
  const land = new Set(), mid = streets.map(r => { const c = lengths(r.pts); return [sample(r.pts, c, c[c.length - 1] / 2), c[c.length - 1]]; });
  for (const z of level.zones || []) {
    const xs = z.pts.map(p => p[0]), ys = z.pts.map(p => p[1]), b = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    mid.forEach(([p, L], i) => {
      if (p[0] < b[0] || p[0] > b[1] || p[1] < b[2] || p[1] > b[3] || !inPoly(p, z.pts)) return;
      land.add(i);
      if (z.use === 'home') o.home.push({i, x: p[0], y: p[1], w: L / 12, name: ''});
      else { o.work.push({i, x: p[0], y: p[1], w: L / 4, name: ''}); if (z.use === 'shop' && !level.targets) for (const k of ['shop', 'eat', 'fast']) o[k].push({i, x: p[0], y: p[1], w: L / 12, name: ''}); }
    });
  }
  if (level.big && !level.buildings.length) mid.forEach(([p, L], i) => { if (!land.has(i) && /^(residential|living_street)$/.test(streets[i].cls)) o.home.push({i, x: p[0], y: p[1], w: L / 12, name: ''}); });
  if (!o.home.length && !o.work.length) mid.forEach(([p, L], i) => { for (const k of ['home', 'work']) o[k].push({i, x: p[0], y: p[1], w: L / 100, name: ''}); });   // nothing known: any street will do
  return o;
}

// ---- vehicles on the move ----
// A vehicle c: link, lane and pos (metres along the lane, of its front) say where it is. pos is negative while it is still on the turn that
// leads into its lane. next, nextLane: where it goes after this link. granted: the turn it may make. turn: the turn it is still on.
// crossed: a number that grows with every vehicle that drives into a junction, so the lower one went first. door: where on its last street it stops. quit: the exit it has to take,
// when it came onto the roundabout in a lane that is only for some exits.
// lane.used is the length taken by vehicles in a lane, including those that were granted a turn into it.
class Sim {
  constructor(net, demand) {
    this.demand = demand; this.now = 0; this.waiting = []; this.arrived = []; this.done = 0; this.made = 0; this.count = 0; this.lost = 0; this.driven = 0; this.time = 0;
    this.vsec = 0; this.stuck = 0; this.crashes = []; this.crashDue = 1; this.nextId = 1; this.crossings = 0; this.rescued = 0;
    this.lots = new Map(); this.lot(''); this._read(net);
  }
  // The car park with this key: {a: its area, places, taken: how many are, full: how many vehicles found it full}. Areas can change at any time, so the list
  // is made again when they do. A car park keeps its cars, unless its outline, type or number of places changes.
  lot(key) {
    const D = this.demand; D.fresh(); if (this.lotsFor !== D.version) {
      const old = this.lots; this.lotsFor = D.version; this.lots = new Map();
      for (const {a, doors} of [...D.marked, ...D.mapped]) if (D.kind(a).lot) { const k = lotKey(a), was = old.get(k); this.lots.set(k, {a, doors, places: placesOf(a), taken: was && lotOf(was.a) === lotOf(a) && was.places === placesOf(a) ? was.taken : Math.round(placesOf(a) * D.taken(a)), full: was ? was.full : 0}); }
    }
    return this.lots.get(key);
  }
  // Vehicle c has come to its car park. True when it stays. When all places are taken it drives on, to the nearest car park of the same type or for
  // everybody that has a free place, or else off the map.
  _park(c, l) {
    const L = this.lot(c.to.lot); if (!L) return true;
    if (L.taken < L.places) { L.taken++; return true; }
    L.full++; (c.tried || (c.tried = [])).push(c.to.lot);
    const go = (goal, to) => { const s = this.net.seat(goal, to, false, 2 + c.luck % 1, false); c.goal = goal; c.to = to; c.dest = s.dest; c.spot = s.spot; c.door = 0; c.quit = null; this._chooseNext(c); return c.next !== undefined; };
    const here = this._point(c, c.pos), D = this.demand, next = [...this.lots].filter(([k, o]) => !c.tried.includes(k) && o.taken < o.places && o.doors.length && [L.a.use || 'general', 'general'].includes(o.a.use || 'general'))
      .map(([, o]) => { const door = o.doors.reduce((a, b) => dist(here, [b.x, b.y]) < dist(here, [a.x, a.y]) ? b : a); return {door, d: dist(here, [door.x, door.y])}; }).filter(o => o.d < WALK_ON).sort((a, b) => a.d - b.d);
    let ok = next.some(o => go('r' + D.streets[o.door.i].id, o.door));
    if (!ok && D.exits.length) { const k = pick(D.waysOut ? D.outW : D.exitW, c.luck % 1); ok = [D.exits[k], ...D.exits].some(n => go('n' + n.id, null)); }
    if (!ok) return true;                                        // no way on at all
    c.pos = Math.min(c.pos, l.lanes[c.lane].len - .3); return false;
  }
  // reserved: for every junction, the vehicles that may cross it now or are crossing it.
  _read(net) {
    this.net = net; this.reserved = net.nodes.map(() => []);
    for (const w of net.walks) if (!w.live) { const draw = random(Math.round(w.p[0] * 10) * 73856093 ^ Math.round(w.p[1] * 10) * 19349663 ^ this.demand.seed * 83492791); w.live = {phase: 0, t: MIN_GO, since: Infinity, pressed: null, folk: [], draw, due: draw(), came: 0, over: 0, waited: 0}; }
  }
  // How often somebody comes to a crossing now, in seconds. live.due counts down to the next one, as a share of this.
  _every(w) { return w.school && this.demand.schoolTime ? w.school : w.every; }
  // The lights and the people at a crossing, for one step. live.phase: 0 vehicles go, 1 amber, 2 all stop, 3 people have green, 4 the last ones get across.
  // t: seconds in this phase. since: seconds since people last had green. pressed: seconds since somebody pressed the button, or null.
  // folk: {at: when they came, side: the kerb they start from, y: where on the crossing, go: metres walked, or null while they wait}.
  // People have random numbers of their own, which depend on the place, so they change nothing about the trips.
  _walk(w) {
    if (w.kind) return w.kind === 'guard' ? this._guard(w) : this._zebra(w);
    const q = w.live; q.t += DT; if (q.phase !== 3) q.since += DT; if (q.pressed !== null) q.pressed += DT;
    if ((q.due -= DT / this._every(w)) <= 0) {
      q.due = -Math.log(1 - q.draw()); q.came++; q.folk.push({at: this.now, side: q.draw() < .5 ? 0 : 1, y: q.draw() * 2 - 1, go: null});
      if (q.phase !== 3 && q.pressed === null) q.pressed = 0;
    }
    const to = f => { q.phase = f; q.t = 0; };
    if (q.phase === 0) { if (q.pressed !== null && q.pressed >= w.delay && q.t >= MIN_GO && q.since >= w.rest - AMBER - ALL_STOP) to(1); }
    else if (q.phase === 1) { if (q.t >= AMBER) to(2); }
    else if (q.phase === 2) { if (q.t >= ALL_STOP) { to(3); q.pressed = null; } }
    else if (q.phase === 3) { if (q.t >= w.green) { to(4); q.since = 0; } }
    else if (q.t >= w.clear) to(0);
    for (const f of q.folk) { if (f.go !== null) f.go += PACE * DT; else if (q.phase === 3) { f.go = 0; q.over++; q.waited += this.now - f.at; } }
    if (q.folk.length && q.folk[0].go > w.w + 1.6) q.folk.shift();
  }
  // The same for a crossing without lights. People step off as soon as every vehicle that is near can still stop for them, and has to, see _shut.
  _zebra(w) {
    const q = w.live;
    if ((q.due -= DT / this._every(w)) <= 0) { q.due = -Math.log(1 - q.draw()); q.came++; q.folk.push({at: this.now, side: q.draw() < .5 ? 0 : 1, y: q.draw() * 2 - 1, go: null}); }
    const free = q.folk.some(f => f.go === null && this.now - f.at >= LOOK) && this._clear(w); if (free) q.blocked = false;
    for (const f of q.folk) { if (f.go !== null) f.go += PACE * DT; else if (free && this.now - f.at >= LOOK) { f.go = 0; q.over++; q.waited += this.now - f.at; } }
    if (q.folk.length && q.folk[0].go > w.w + 1.6) q.folk.shift();
  }
  // The same for a school guard. live.phase: 0 vehicles go, 1 the guard is about to step out, 3 children start to cross, 4 the last ones get across. since: seconds
  // since the guard last stopped the traffic. Children come only while the guard is there, and the guard stays until they are across.
  _guard(w) {
    const q = w.live, to = f => { q.phase = f; q.t = 0; }; q.t += DT; q.since += DT;
    if (this.demand.schoolTime && (q.due -= DT / this._every(w)) <= 0) { q.due = -Math.log(1 - q.draw()); q.came++; q.folk.push({at: this.now, side: q.draw() < .5 ? 0 : 1, y: q.draw() * 2 - 1, go: null}); }
    if (q.phase !== 1) q.blocked = false;
    if (q.phase === 0) { if (q.folk.length && q.since >= w.rest && q.t >= MIN_GO) { to(1); q.since = 0; } }
    else if (q.phase === 1) { if (q.t >= LOOK && this._clear(w)) to(3); }
    else if (q.phase === 3) { if (q.t >= w.green) to(4); }
    else if (q.t >= w.clear) to(0);
    for (const f of q.folk) { if (f.go !== null) f.go += PACE * DT; else if (q.phase === 3) { f.go = 0; q.over++; q.waited += this.now - f.at; } }
    if (q.folk.length && q.folk[0].go > w.w + 1.6) q.folk.shift();
  }
  // Is nobody on the crossing, or too close to it to stop? live.blocked: a vehicle stands on it. People can't start then, so the other lanes don't wait for
  // them. Otherwise that vehicle could be waiting for one that waits for the people.
  _clear(w) {
    let clear = true; w.live.blocked = false; const late = (c, d) => d < 0 || c.v * c.v / 8 > d;
    for (const l of this.net.links) for (const o of l.walks || []) if (o.walk === w) {
      for (let i = 0; i < l.n; i++) for (const c of l.lanes[i].cars) { const d = o.at[i] - WAIT_LINE - c.pos; if (c.pos - c.length < o.at[i] + HALF && late(c, d)) { clear = false; if (d < 0 && c.v < .5) w.live.blocked = true; } }
      if (o === l.walks[0]) for (const b of l.into) for (const k of b.lanes) { const c = k.cars[0]; if (c && c.granted && c.next === l && late(c, k.len - c.pos + c.granted.length + o.at[c.nextLane] - WAIT_LINE)) clear = false; }      // about to come round the corner
    }
    return clear;
  }
  // Does lane j have to wait at a crossing of link.walks? At one without lights it waits for everybody who wants to cross or has not passed that lane yet.
  _shut(o, j) {
    const w = o.walk; if (w.kind === 'guard' && w.live.phase === 1) return !w.live.blocked; if (w.kind !== 'zebra') return this.net.walkLight(w) !== 2;
    return w.live.folk.some(f => { if (f.go === null) return !w.live.blocked; const s = f.go - w.w / 2 - .8, y = f.side ? -o.y[j] : o.y[j]; return s < y + LANE / 2 + .3; });
  }
  // How far c may still drive before it has to wait in front of a crossing. Infinity when nothing keeps it. ahead: the vehicle in front in the same lane, if
  // there is one. A vehicle that is too close to stop drives on, and nobody stops on the crossing itself when the traffic behind it stands.
  _held(c, l, ahead) {
    const near = d => d >= 0 && c.v * c.v / 8 <= d;
    for (const w of l.walks || []) {
      const at = w.at[c.lane], d = at - WAIT_LINE - c.pos; if (!near(d)) continue;
      if (this._shut(w, c.lane)) return d;
      const rear = ahead ? ahead.pos - ahead.length : 0; if (ahead && rear > at - WAIT_LINE && ahead.v < 2 && rear < at + HALF + c.length + GAP) return d;
    }
    if (!ahead && c.granted && c.next?.walks) {                  // the one just after the junction
      const w = c.next.walks[0], d = l.lanes[c.lane].len - c.pos + c.granted.length + w.at[c.nextLane] - WAIT_LINE; if (near(d) && this._shut(w, c.nextLane)) return d;
    }
    return Infinity;
  }
  // Is there room for c between the junction and a crossing behind it where vehicles have to wait? If not, it would wait on the junction.
  _roomBefore(to, j, c) {
    const w = to.walks[0]; if (!this._shut(w, j)) return true;
    const k = to.lanes[j], line = w.at[j] - WAIT_LINE; let used = k.used; for (const o of k.cars) if (o.pos > line) used -= o.length + GAP;
    return used + c.length <= line;
  }
  // Takes back leave to cross the junction, because a crossing in front of it turned red first.
  _revoke(c, l) { const r = this.reserved[l.to], k = r.indexOf(c); if (k >= 0) r.splice(k, 1); c.next.lanes[c.nextLane].used -= c.length + GAP; c.granted = null; }
  // One step of DT seconds: signals, new trips, buses, waiting vehicles, then everybody moves.
  step() {
    const net = this.net;
    this.now += DT;
    for (const n of net.nodes) if (n.phases.length) {
      n.clock += DT;
      if (n.next === null && n.clock >= n.greens[n.now]) n.next = this._nextStep(n);
      if (n.clock >= n.greens[n.now] + AMBER + ALL_RED) { n.clock = 0; n.now = n.next; n.next = null; }
    }
    for (const w of net.walks) this._walk(w);
    const second = Math.floor(this.now) !== Math.floor(this.now - DT);
    if (second) { this._skipEmptyGreens(); this._measure(); this._accidents(); }
    for (const t of this.demand.trips(DT)) this._spawn(t);
    for (const b of net.buses) if ((b.due -= DT) <= 0) {
      b.due += net.level.bus_every || BUS_EVERY;
      this._queue(this._car({type: CITY_BUS, eager: .9, color: TYPES[CITY_BUS].paint[0]}, {line: b}), b.links[0], 0);
    }
    const blocked = new Set();
    for (let i = 0; i < this.waiting.length; i++) {
      const w = this.waiting[i], k = w.link.id + (w.at ? .5 : 0);
      if (blocked.has(k)) continue;
      if (this._enter(w.c, w.link, w.at)) this.waiting.splice(i--, 1); else blocked.add(k);
    }
    for (const l of net.links) for (let i = 0; i < l.n; i++) if (l.lanes[i].cars.length) this._move(l, i);
  }
  // Where a trip comes in from outside. A street that was cut by a drawn road begins with another piece than the trip thinks.
  _inlet(t) { const l = this.net.byKey.get(t.entry); return l && l.from === t.gate ? l : this.net.nodes[t.gate].out[0]; }
  // Where a trip sets out. Start and end on the same drawn road would be no trip at all, so then it ends where the map says.
  _start(t, c) {
    const a = this.net.seat('r' + t.street, t.from, t.type < 3, c.luck * 7 % 1, isBus(t.type));
    if (a.dest === c.dest && t.dest !== 'r' + t.street) { const b = this.net.seat(t.dest, t.to, false, 2, isBus(t.type)); c.dest = b.dest; c.spot = b.spot; c.luck = 2; }
    return a;
  }
  // The stretch of a street where a vehicle sets out: in direction dir if it may, else in the other one.
  _first(street, dir, type) { const may = l => l && (!l.only || isBus(type)) ? l : undefined; return may(this.net.byKey.get('r' + street + '<>'[1 - dir])) || may(this.net.byKey.get('r' + street + '<>'[dir])); }
  // A new vehicle for trip t.
  _car(t, more) {
    const k = TYPES[t.type], luck = t.eager * 1e4 % 1, to = t.dest ? this.net.seat(t.dest, t.to, t.type < 3, luck, isBus(t.type)) : {dest: undefined, spot: null};
    return {goal: t.dest, luck, spot: to.spot || null, id: this.nextId++, type: t.type, length: k.length, width: k.width, accel: k.accel, bend: k.bend, eager: t.eager, color: t.color, dest: to.dest, why: t.why, from: t.from || null, to: t.to || null, door: 0,
      link: null, lane: 0, pos: 0, v: 0, next: undefined, nextLane: 0, turn: null, granted: null, crossed: 0, prev: null, prevLane: 0,
      line: null, leg: 0, stop: 0, dwell: 0, wait: 0, entered: this.now, halted: false, frozen: 0, born: this.now, ...more};
  }
  // Puts a trip in the queue to enter the map. It is dropped when no way leads to its destination.
  _spawn(t) {
    const lot = t.from?.lot && this.lot(t.from.lot); if (lot && !lot.taken) return t.plain ? this._spawn(t.plain) : undefined;      // nobody is parked there who could leave
    const net = this.net, c = this._car(t), start = t.entry ? null : this._start(t, c), street = start && +start.dest.slice(1);
    let l = t.entry ? this._inlet(t) : null;
    if (!l) {
      l = this._first(street, t.dir, t.type) || net.ends('r' + street, isBus(t.type))[0];
      if (!l) return;
    }
    let next = this._hop(c, l);
    if (next === undefined && l.road.id >= 0) { const o = net.byKey.get('r' + l.road.id + (l.dir ? '>' : '<')); if (o && (!o.only || isBus(c.type)) && !t.entry && this._hop(c, o) !== undefined) { l = o; next = 1; } }
    if (next === undefined || next === null && c.dest[0] === 'r') return t.plain ? this._spawn(t.plain) : undefined;
    this._queue(c, l, t.entry ? 0 : start.spot && start.spot.at ? this._along(l, start.spot, .15, .6) : l.length * .4);
    if (lot) lot.taken--;
  }
  // Fill the streets with everybody who set out in the last while and would still be on the way.
  prefill(minutes) {
    const net = this.net, r = random(4711), slow = 1.7, seconds = minutes * 60, held = this.demand.hold; this.demand.hold = true;
    for (let s = 0; s < seconds; s++) for (const t of this.demand.trips(1)) {
      const c = this._car(t); let left = seconds - s, street = t.entry ? 0 : this._start(t, c).dest.slice(1), l = t.entry ? this._inlet(t) : this._first(street, t.dir, t.type), k = 0;
      if (!l) continue;
      const way = this._way(c); let lane = net.bestLane(way, l), quit = null;
      while (l && lane >= 0 && left > l.free * slow + 6 && k++ < 2000) { left -= l.free * slow + 6; const n = l.road.ring !== undefined && quit && net.leave(quit, l) || way.next[l.base + lane]; if (!n) { l = null; break; } if (l.road.ring === undefined) quit = net.exitOf(way, l, lane); const to = l.joins.get(n)?.[lane] || []; let best = -1; for (const j of to) if (!(quit && n.road.ring !== undefined && !net.lanesFor(quit).get(n)?.[j]) && (best < 0 || way.cost[n.base + j] < way.cost[n.base + best])) best = j; l = n; lane = best; }
      if (!l || lane < 0 || l.road.ring !== undefined) continue;
      const lanes = l.every.filter(i => way.cost[l.base + i] < way.cost[l.base + lane] + 4), i = lanes[Math.floor(r() * lanes.length)], q = l.lanes[i];
      if (!this._room(l, i, c)) continue;
      const last = q.cars[q.cars.length - 1], pos = last ? last.pos - last.length - 3 - r() * 12 : q.len - 1 - r() * q.len * .5;
      if (pos < c.length) continue;
      c.pos = pos; c.v = net.limitAt(l, pos) * .5; c.link = l; c.lane = i; q.cars.push(c); q.used += c.length + GAP; this.count++; this._chooseNext(c);
      if (c.next === undefined) { q.cars.pop(); q.used -= c.length + GAP; this.count--; }
    }
    this.demand.due = 0; this.demand.hold = held;
  }
  // waiting: vehicles that want to enter, at the map edge or from a place along a street (at: metres).
  _queue(c, link, at) { this.made++; c.entered = this.now; this.waiting.push({c, link, at}); }
  _way(c) { return this.net.route(c.dest, this.now, c.type === LORRY, c.why === 'pass', isBus(c.type)); }
  // The link after l for this vehicle: null at the end of its trip, undefined when there is no way on.
  _hop(c, l, lane, quit = c.quit) {
    if (c.line) { const i = c.line.links.indexOf(l, c.leg); return i < 0 ? undefined : i === c.line.links.length - 1 ? null : c.line.links[i + 1]; }
    const r = this._way(c), out = quit && l.road.ring !== undefined && this.net.leave(quit, l); if (out) return out;
    const n = lane === undefined ? undefined : r.next[l.base + lane];
    return n === undefined ? this.net.nextLink(r, l) : n;        // in a lane that leads elsewhere, drivers squeeze across
  }
  // Which lane of l to take, coming from a given lane (or from outside the map).
  _best(c, l, from, lane) {
    let can = from && from.joins.get(l)?.[lane];
    if (!can || !can.length) can = l.every;
    if (c.line) {                                                // buses keep to the kerb
      const next = this._hop(c, l), good = next && l.lanesTo.get(next), street = l.road.ring === undefined && this._exit(c, l, true);
      return can.find(i => (!good || good.includes(i)) && (!street || this._suits(l, i, c, street))) ?? can.find(i => !good || good.includes(i)) ?? can[0];
    }
    const way = this._way(c), cost = way.cost, quit = l.road.ring !== undefined && from && (from.road.ring !== undefined ? c.quit : this.net.exitOf(way, from, lane));
    if (quit) { const good = can.filter(i => this.net.lanesFor(quit).get(l)?.[i]); if (good.length) can = good; }
    // who has an exit to take keeps to one lane all the way round: the kerb lane stays at the kerb, the lane at the middle goes to the inside
    if (quit && (from.road.ring !== undefined || from.n > 1)) { const own = this.net.keepLane(from, lane, l); if (can.includes(own)) return own; }
    let low = Infinity;
    for (const i of can) low = Math.min(low, cost[l.base + i]);
    let lanes = low < Infinity ? can.filter(i => cost[l.base + i] < low + 4) : can;
    if (l.bus && !isBus(c.type) && lanes.length > 1) lanes = lanes.filter(i => i);
    let best = lanes[0];
    for (const i of lanes) if (l.lanes[i].used < l.lanes[best].used) best = i;
    return best;
  }
  // Buses follow their line, so they stay out of a lane into a roundabout that is not for their exit.
  _suits(l, i, c, street) {
    if (this.net.nodes[l.to].widen) { const n = this._hop(c, l); return !n || (l.joins.get(n)?.[i] || []).some(j => this._suits(n, j, c, street)); }
    return !l.goes?.[i] || l.goes[i].includes(street);
  }
  // Does c fit in the lane? An empty lane always takes one vehicle, however short it is.
  _room(l, i, c) { const k = l.lanes[i]; return k.used <= .01 || k.used + c.length + GAP <= k.len; }
  // Puts a waiting vehicle on the street if there is a gap for it. Returns whether it worked.
  _enter(c, l, at) {
    c.next = this._hop(c, l);
    if (c.next === undefined) return false;
    c.lane = at && !this.net.anyExits ? 0 : this._best(c, l);      // pull out into the kerb lane, unless that may be a lane for the wrong exit
    c.next = this._hop(c, l, c.lane);
    const k = l.lanes[c.lane], list = k.cars;
    if (!this._room(l, c.lane, c)) return false;
    for (const w of at && l.walks || []) if (at > w.at[c.lane] - WAIT_LINE && at - c.length < w.at[c.lane] + HALF) at = w.at[c.lane] - WAIT_LINE - .3;      // nobody pulls out onto a crossing
    at = Math.min(Math.max(at, c.length), k.len - .5);
    let w = list.findIndex(o => o.pos < at); if (w < 0) w = list.length;
    if (w > 0 && list[w - 1].pos - list[w - 1].length - GAP < at) return false;
    if (w < list.length && at - c.length - GAP - list[w].v * 2.5 < list[w].pos) return false;
    const line = at > c.length || !l.walks ? null : l.walks[0].at[c.lane] - WAIT_LINE, shut = line !== null && this._shut(l.walks[0], c.lane);      // a red crossing close to the edge of the map
    if (shut && line < at) return false;
    c.pos = at; c.v = w < list.length || at > c.length ? 0 : this.net.limitAt(l, at) * .6;
    if (w > 0) c.v = Math.min(c.v, list[w - 1].v);
    if (shut) c.v = Math.min(c.v, Math.sqrt(4 * (line - at)));
    list.splice(w, 0, c); k.used += c.length + GAP; c.link = l; c.entered = this.now; this.count++;
    if (c.line) this._skipStops(c);
    this._plan(c);
    return true;
  }
  _plan(c) { if (c.next) c.nextLane = this._best(c, c.next, c.link, c.lane); }
  // The nearest vehicle that came out of the same lane as c and still has its rear on the junction, where c can't pass it. t: c's path, at: how many metres
  // along it c is. Who goes to another lane is out of the way once the two paths are far enough apart, even if it stands there.
  _tail(c, t, at) {
    let best = null;
    for (const o of this.reserved[t.a.to]) {
      const u = o.turn; if (!u || o === c || u.a !== t.a || u.i !== t.i || c.turn === t && o.crossed > c.crossed) continue;
      const rear = u.length + o.pos - o.length; if (rear >= this.net.partsAt(t, c.length > 6, u, o.length > 6)) continue;
      if (!best || rear - at < best.gap) best = {gap: rear - at, v: o.v};
    }
    return best;
  }
  // Moves all vehicles of a lane, front to back. Speed follows the Intelligent Driver Model: accelerate towards limit, but keep the
  // distance want to whatever is ahead (gap metres away, moving at lead). Ahead can be the next vehicle, one on the turn, a stop or the stop line.
  _move(l, i) {
    const lane = l.lanes[i], list = lane.cars, L = lane.len;
    for (let q = 0; q < list.length;) {
      const c = list[q]; let gap = 1000, lead = 0;
      const halt = this._toStop(c), held = l.walks || c.next && c.next.walks ? this._held(c, l, list[q - 1]) : Infinity; c.held = held < L - c.pos;
      if (c.held && c.granted) this._revoke(c, l);
      if (q > 0) { const a = list[q - 1]; gap = a.pos - a.length - c.pos; lead = a.v; }
      else if (c.next) {
        const d = L - c.pos;
        if (halt < 0 && !c.held && !c.granted && !c.frozen && d < (l.eases ? 70 : c.v * c.v / (2 * BRAKE) + c.v * .6 + 3)) this._ask(c, l, d);
        if (c.granted) {
          const ahead = c.next.lanes[c.nextLane].cars;
          if (ahead.length) { const a = ahead[ahead.length - 1]; gap = d + c.granted.length + a.pos - a.length; lead = a.v; }
          const b = this._tail(c, c.granted, -d); if (b && b.gap < gap) { gap = b.gap; lead = b.v; }
        } else gap = d + GAP - .5;
      }
      if (halt >= 0 && halt + GAP - .5 < gap) { gap = halt + GAP - .5; lead = 0; }
      if (held + GAP - .5 < gap) { gap = held + GAP - .5; lead = 0; }
      if (c.turn) { const b = this._tail(c, c.turn, c.turn.length + c.pos); if (b && b.gap < gap) { gap = b.gap; lead = b.v; } }
      let limit = l.speed * c.eager;
      // slow down gently, so that the new speed is reached at the sign or the bump
      if (l.zones) {
        limit = this.net.limitAt(l, c.pos);
        for (const z of l.zones) if (z.pos > c.pos && z.v < limit) limit = Math.min(limit, Math.sqrt(z.v * z.v + 2 * EASE * (z.pos - c.pos)));
        limit *= c.eager;
      }
      if (l.bumps) for (const b of l.bumps) if (c.pos < b + Math.min(c.length, 6)) { const v = c.length > 8 ? BUMP_LONG : BUMP; limit = Math.min(limit, Math.sqrt(v * v + 2 * EASE * Math.max(b - c.pos, 0))); }
      const t = c.pos < 0 ? c.turn : c.granted && L - c.pos < 12 ? c.granted : null;
      if (t && t.bent && t.length > 3) limit = Math.min(limit, c.bend);
      const want = GAP + Math.max(0, c.v * HEADWAY + c.v * (c.v - lead) / (2 * Math.sqrt(c.accel * BRAKE)));
      const x = c.v / limit, y = want / Math.max(gap, .1);
      c.v = Math.max(0, c.v + Math.max(c.accel * (1 - x * x * x * x - y * y), -8) * DT);
      c.v = Math.min(c.v, Math.max(0, gap - .4) / DT);
      if (q === 0 && c.next && !c.granted) c.v = Math.min(c.v, Math.max(0, L - c.pos - .2) / DT);   // never past a closed stop line
      if (held < Infinity) c.v = Math.min(c.v, Math.max(0, held - .2) / DT);
      if (c.frozen) { if (this.now > c.frozen) c.frozen = 0; else c.v = 0; }
      c.pos += c.v * DT; this.driven += c.v * DT;
      if (!c.next && (c.pos >= L || c.dest && c.dest[0] === 'r' && !c.line && c.pos > (c.door || (c.door = c.spot && c.spot.at ? this._along(l, c.spot, .25, .85) : l.length * .6))) && !(c.to?.lot && !this._park(c, l))) {
        if (c.pos < L) { const [x, y] = this._point(c, c.pos); this.arrived.push({x, y, why: c.why, to: c.to, t: this.now}); if (this.arrived.length > 60) this.arrived.shift(); }
        this._release(c); list.splice(q, 1); lane.used -= c.length + GAP; this.count--; this.done++; this.time += this.now - c.born; continue;
      }
      if (c.turn && c.pos - c.length >= 0) this._release(c);
      if (q === 0 && c.next && c.pos >= L) { this._cross(c, l, lane, i); continue; }
      q++;
    }
  }
  // how far along a street the door is, for somebody driving down link l
  _along(l, p, lo, hi) {
    const P = l.lanes[0].pts; let best = 1e9, s = 0, run = 0;
    for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], L = dist(a, b), u = clamp(((p.x - a[0]) * (b[0] - a[0]) + (p.y - a[1]) * (b[1] - a[1])) / (L * L || 1), 0, 1), d = Math.hypot(p.x - a[0] - u * (b[0] - a[0]), p.y - a[1] - u * (b[1] - a[1])); if (d < best) { best = d; s = run + u * L; } run += L; }
    return clamp(s, l.length * lo, l.length * hi);
  }
  // The vehicle's rear has left the junction, so others may cross its path.
  _release(c) { if (c.turn) { const r = this.reserved[c.link.from], k = r.indexOf(c); if (k >= 0) r.splice(k, 1); c.turn = null; } }
  // The front passes the stop line: from here the vehicle belongs to the next link, with a negative position while it is on the turn.
  _cross(c, l, lane, i) {
    this._release(c);
    lane.cars.shift(); lane.used -= c.length + GAP;
    c.crossed = ++this.crossings;
    l.travel += (Math.max(this.now - c.entered, l.free) - l.travel) * .15;
    c.prev = l; c.prevLane = i; c.turn = c.granted; c.granted = null;
    c.pos -= lane.len + c.turn.length;
    c.link = c.next; c.lane = c.nextLane; c.link.lanes[c.lane].cars.push(c);
    c.quit = !c.line && c.link.road.ring !== undefined && (l.road.ring !== undefined ? c.quit : l.goes && this.net.exitOf(this._way(c), l, i)) || null;
    c.entered = this.now; c.wait = 0; c.halted = false;
    if (c.line) { c.leg++; this._skipStops(c); }
    this._chooseNext(c);
  }
  _chooseNext(c) { c.next = this._hop(c, c.link, c.lane); this._plan(c); }
  // Buses. _skipStops passes over stops already behind the bus. _toStop: metres to the next stop on this link, or -1.
  _skipStops(c) { const s = c.line.stops; while (c.stop < s.length && (s[c.stop][0] < c.leg || s[c.stop][0] === c.leg && s[c.stop][1] < c.pos)) c.stop++; }
  _toStop(c) {
    if (!c.line || c.stop >= c.line.stops.length || c.line.stops[c.stop][0] !== c.leg) return -1;
    const d = c.line.stops[c.stop][1] - c.pos;
    if (c.v < .4 && d < 2.5 && (c.dwell += DT) >= DWELL) { c.dwell = 0; c.stop++; return -1; }
    return Math.max(d, 0);
  }
  // May the first car in a lane start to cross the junction?
  _ask(c, l, d) {
    const net = this.net, lamp = net.light(l, c.next), last = lamp === 1 && c.wait > 4 && d < 3;
    if (lamp === 0 || lamp === 1 && c.v * c.v / 8 < d && !last) return;
    if (c.v < .5) { c.wait += DT; if (d < 3) c.halted = true; if (c.wait > 45 && c.wait % 15 < DT && !c.line) { this._otherWay(c, l); if (net.light(l, c.next) !== 2) return; } }
    if (l.sign === 'stop' && l.phase < 0 && !c.halted) return;
    this._plan(c);
    const to = c.next;
    if (!c.line && !(this._room(to, c.nextLane, c) && this._follows(to, c.nextLane, c))) {      // the queue there reaches back to here: stay in this lane, where it may stand across the junction
      const own = net.ownLane(l, c.lane, to), cost = this._way(c).cost;
      if (own >= 0 && cost[to.base + own] < cost[to.base + c.nextLane] + 4 && net.lonely(net.turn(l, c.lane, to, own))) c.nextLane = own;
    }
    const t = net.turn(l, c.lane, to, c.nextLane), long = c.length > 6, res = this.reserved[l.to];
    const open = net.nodes[l.to].widen;                          // only the number of lanes changes here
    const free = open || !!net.nodes[l.to].open || net.lonely(t);      // a queue may stand across the junction
    if (free && !open) for (const k of l.lanes) { const o = k.cars[0]; if (o && o !== c && !o.granted && o.next === to && o.nextLane === c.nextLane && o.wait > PATIENCE && o.wait > c.wait) return; }      // somebody beside has to get into this lane: let them in
    const round = l.road.ring !== undefined && to.road.ring !== undefined && !(l.road.id >= 0 && l.phase >= 0);   // going on round: close up behind the next vehicle, never wait for a whole free stretch
    const enters = to.road.ring !== undefined && l.road.ring === undefined;
    if (!free && !round && !(enters ? this._follows(to, c.nextLane, c) : this._room(to, c.nextLane, c))) return;
    if (!free && to.walks && !this._roomBefore(to, c.nextLane, c)) return;
    if (!free && !round) { const b = this._tail(c, t, -d); if (b && b.v < .5) return; }      // whoever went first stands in the way: wait at the line, not in the middle of the junction
    if (enters) {                                                // keep a roundabout from filling up and locking
      // Count every vehicle once: whoever drives on to the next stretch has a place kept there and is still on this one. Small ones have a good part of their length on the junctions.
      const ring = net.rings[to.road.ring]; let used = 0, len = ring.loop ? 0 : Math.PI * 2 * ring.r * Math.min(...ring.links.map(o => o.n));
      for (const o of ring.links) for (const k of o.lanes) { used += k.used; if (ring.loop) len += k.len; for (const v of k.cars) if (v.granted && v.next.road.ring !== undefined) used -= v.length + GAP; }
      if (used + c.length + GAP > len * .7 && used > 0) return;
      if (!this._wayOut(c, to)) return;
    }
    for (const o of res) {
      const u = o.granted && o.link.to === l.to ? o.granted : o.turn;
      if (!u) continue;
      const busy = net.clearAfter(t, long, u, o.length > 6);
      if (busy >= 0 && (u === o.turn ? u.length + o.pos - o.length : -Infinity) < busy) return;
    }
    if (!open && this._mustYield(c, l, t, long, c.wait < (net.nodes[l.to].dome ? 5 : PATIENCE) && !last)) return;
    c.granted = t; to.lanes[c.nextLane].used += c.length + GAP; res.push(c);
  }
  // May c come onto stretch l of a roundabout? The stretches are short, often shorter than two cars, so a whole free place is too much to ask:
  // behind somebody who drives on there is room soon. Only behind somebody who stands does c need its full length.
  _follows(l, i, c) { const k = l.lanes[i].cars, o = k[k.length - 1]; return !o || o.v > 2 || o.pos - o.length >= c.length + GAP; }
  // Where a vehicle on a roundabout, or about to enter it, is going to leave it.
  _exit(c, l, past) {                                            // past: only the first street after a roundabout counts
    if (c.line) { let i = c.line.links.indexOf(l, c.leg); if (past) while (i >= 0 && i < c.line.links.length && c.line.links[i].road.ring === undefined) i++; for (; i >= 0 && i < c.line.links.length; i++) if (c.line.links[i].road.ring === undefined) return c.line.links[i]; return null; }
    const way = this._way(c), quit = c.link.road.ring !== undefined ? c.quit : this.net.exitOf(way, c.link, c.lane);
    for (let k = 0; l && k < 60; k++) { if (l.road.ring === undefined) return l; l = quit && this.net.leave(quit, l) || this.net.nextLink(way, l); }
    return null;
  }
  // Nobody may enter who could end up standing on the roundabout: the street they leave by needs room for them
  // and for everybody on the roundabout who is going there too.
  _wayOut(c, first) {
    const out = this._exit(c, first); if (!out) return true;
    let need = c.length + GAP, others = 0;
    for (const o of this.net.rings[first.road.ring].links) for (const k of o.lanes) for (const v of k.cars)
      if (!(v.granted && v.next === out) && this._exit(v, o) === out) { need += v.length + GAP; others++; }
    let free = 0; for (const k of out.lanes) free += Math.max(0, k.len - k.used);
    // a street too short for two cars is soon empty again while nobody stands in it, so two more may be on their way to it
    if (out.length < 16 && out.lanes.every(k => k.cars.every(v => v.v > 1))) free += 14;
    // round a large one a queue may stand on the stretches before the exit without locking anything
    if (this.net.rings[first.road.ring].loop) { let o = this.net.nodes[out.from].in.find(l => l.road.ring !== undefined), room = 0; for (let k = 0; o && k < 3 && room < 80; k++) { room += o.length; o = this.net.nodes[o.from].in.find(l => l.road.ring !== undefined); } free += room; }
    return need <= free || !others && out.lanes.some(k => k.used <= .01);     // a very short street takes one at a time
  }
  // Does c have to let somebody else go first? polite is false once the driver has waited too long.
  _mustYield(c, l, t, long, polite) {
    const net = this.net, mini = net.nodes[l.to].dome, bearing = k => { const n = net.nodes[l.to], p = k.lanes[0].pts, q = p[p.length - 1]; return Math.atan2(q[1] - n.y, q[0] - n.x); };
    for (const f of net.nodes[l.to].in) {
      if (f === l) continue;
      for (let i = 0; i < f.n; i++) {
        const o = f.lanes[i].cars[0];
        if (!o || !o.next || o.granted || o.frozen || o.held || net.light(f, o.next) !== 2) continue;
        const d = f.lanes[i].len - o.pos;
        // Between streets of the same importance, without lights, the law of the country decides. It counts for everybody who arrives at about the same time.
        const law = !mini && l.phase < 0 && f.phase < 0 && l.prio === f.prio && l.road.ring === undefined ? net.lets(l, f) : undefined;
        if (d > Math.max(Math.max(o.v, 2) * (mini ? 2 : 3), law ? o.v * ((l.lanes[c.lane].len - c.pos) / Math.max(c.v, 2) + 1.5) : 0)) continue;
        const u = net.turn(f, i, o.next, o.nextLane), stuck = o.wait > FAIR && o.wait > c.wait && d < 3 && l.road.ring === undefined;   // on a roundabout nobody stops to let others in, or all would stand
        if (mini) {                                              // give way to whoever comes round past this entry
          const up = net.sweep(bearing(f), bearing(l)), past = up < u.sweep, me = Math.PI * 2 - up < t.sweep;
          if (!stuck && (!polite || !past || me && up > Math.PI)) continue;
        } else {
          // Where everybody waits for the next one, whoever has waited longest starts.
          const turn = o.wait === c.wait ? c.id < o.id : c.wait > o.wait;
          const go = law === undefined ? u.rank < t.rank || u.rank === t.rank && o.wait <= c.wait : net.first === 'first' && o.wait !== c.wait ? o.wait < c.wait : !law || o.wait > KNOT && turn;
          if (!stuck && (!polite || go)) continue;
        }
        // somebody who goes on round comes past even without a whole free place ahead, see round in _ask
        if (net.clearAfter(t, long, u, o.length > 6) >= 0 && (f.road.ring !== undefined && o.next.road.ring !== undefined || this._room(o.next, o.nextLane, o))) return true;
      }
    }
    return false;
  }
  // After a long wait, take another way that also leads there and has room.
  _otherWay(c, l) {
    const cost = this._way(c).cost;
    if (c.quit) return;                                          // its lane was only for that exit
    for (const o of l.out) if (o !== c.next && (!o.only || isBus(c.type)) && l.joins.get(o)[c.lane].length) {
      const j = this._best(c, o, l, c.lane);
      if (cost[o.base + j] < Infinity && this._room(o, j, c)) { c.next = o; c.nextLane = j; return; }      // both together: others look at its path before its own turn comes, and the old lane may not exist there
    }
  }
  // Is somebody near who has green in step i of the lights at n?
  _wanted(n, i) {
    const near = (k, d) => k.cars.length && k.len - k.cars[0].pos < d && k.cars[0], goes = (l, b) => !b || (l.green.get(b) || l.go)[i];
    return n.phases[i].some(l => l.lanes.some(k => { const c = near(k, 35); return c && goes(l, c.next); }) || l.road.ext && l.length < 35 &&
      l.into.some(a => a.road.id === l.road.id && a.lanes.some(k => { const c = near(k, 35 - l.length); return c && goes(l, c.next === l && this._hop(c, l, c.nextLane)); })));
  }
  // A green that nobody uses ends early when somebody waits at another light. A step in which everybody waits always lasts its time.
  _skipEmptyGreens() {
    for (const n of this.net.nodes) if (n.phases.length && n.clock >= MIN_GREEN && n.clock < n.greens[n.now] && n.phases[n.now].length && !this._wanted(n, n.now) && n.phases.some((g, i) => i !== n.now && this._wanted(n, i)))
      n.clock = n.greens[n.now];
  }
  // The step after this one. Steps that nobody waits for are left out.
  _nextStep(n) {
    const N = n.phases.length;
    for (let k = 1; k < N; k++) { const i = (n.now + k) % N; if (!n.phases[i].length || this._wanted(n, i)) return i; }
    return (n.now + 1) % N;
  }
  _measure() {
    this.stuck = 0;
    for (const l of this.net.links) {
      // Once a second. loss is the number of vehicles held up on a link, smoothed; the map colours and the list of jams come from it.
      let n = 0, lost = 0, sum = 0, run = 0;
      for (const k of l.lanes) for (const c of k.cars) {
        const f = Math.min(c.v / ((l.zones ? this.net.limitAt(l, c.pos) : l.speed) * Math.min(c.eager, 1)), 1), stop = c.dwell > 0 ? 0 : 1 - f;
        n++; sum += f; lost += stop; run += c.v;
        if (this.now - c.entered > STUCK + l.free) this.stuck++;
      }
      l.count = n; l.loss += (lost - l.loss) * .05; l.flow += ((n ? sum / n : 1) - l.flow) * .06; l.sumLoss += lost; l.sumRun += run; this.lost += lost; this.vsec += n;
    }
    for (const w of this.waiting) { this.lost++; w.link.sumLoss++; if (this.now - w.c.entered > STUCK) this.stuck++; }
  }
  // A breakdown or crash holds up the first vehicle on a street. Same streets and times for every plan.
  _accidents() {
    const rate = ACCIDENTS[this.demand.settings.accidents] || 0, r = this.demand.crash;
    this.crashes = this.crashes.filter(k => k.c.frozen);
    if (!rate) return;
    const a = r(), b = r(), d = r();
    if (a < rate) this.pending = {road: this.demand.streets[Math.floor(b * this.demand.streets.length)].id, long: 90 + 150 * d};
    if (!this.pending) return;
    for (const l of this.net.links) if (l.road.root === this.pending.road) for (const k of l.lanes) for (const c of k.cars)
      if (!c.line && c.pos > c.length && !c.granted && c.v > 2) { c.frozen = this.now + this.pending.long; this.crashes.push({c}); this.pending = null; return; }
  }
  resetTotals() { this.done = this.made = this.lost = this.driven = this.time = this.vsec = 0; for (const l of this.net.links) l.sumLoss = l.sumRun = 0; }
  // Carry on with a changed network. Vehicles keep their place where their lane still exists; the few that don't fit leave.
  adopt(net) {
    const old = this.net, kept = new Set(), cars = [];
    for (const l of old.links) for (const k of l.lanes) for (const c of k.cars) cars.push(c);
    // where a place on the old street is on the new one, now that it may be cut into other pieces
    const was = l => old.chain(l.road.root, l.dir), now = l => net.chain(l.road.root, l.dir), spot = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < .5;
    const same = l => l.road.id < 0 || was(l).length === 1 && now(l).length === 1, twin = l => l.road.id < 0 ? net.byKey.get(l.key) : now(l)[0];
    const place = (l, pos) => alongTo(old.level, net.level, l.road.root, l.dir, l.abs + Math.max(pos, 0)) + Math.min(pos, 0);      // a street may have got another line, and then it is longer or shorter
    const moved = (l, pos) => { if (same(l)) return twin(l); const all = now(l); const s = place(l, pos); let k = all.length - 1; while (k > 0 && all[k].abs > s) k--; return all[k]; };
    const end = l => { if (same(l)) return twin(l); const list = was(l), all = now(l); return all.find(x => spot(net.nodes[x.to], old.nodes[l.to])) || (list[list.length - 1] === l ? all[all.length - 1] : undefined); };
    const slide = (i, a, b) => same(a) ? i : clamp(i - a.ext.kerb + b.ext.kerb, 0, b.n - 1);
    cars.sort((a, b) => b.link.abs + b.pos - a.link.abs - a.pos);
    for (const l of old.links) { const t = net.byKey.get(l.key); if (t && t.road.root === l.road.root) { t.travel = l.travel; t.loss = l.loss; t.flow = l.flow; t.sumLoss = l.sumLoss; t.sumRun = l.sumRun; } }
    for (const n of net.nodes) { const o = old.nodes[n.id]; if (o && spot(n, o) && !n.ringNode && o.phases.length === n.phases.length) { n.now = o.now; n.clock = o.clock; n.next = o.next; } }
    for (const b of net.buses) { const o = old.buses.find(o => o.index === b.index); if (o) b.due = o.due; }
    for (const w of net.walks) { const o = old.walks.find(o => o.road.root === w.road.root && dist(o.p, w.p) < .5 && o.kind === w.kind); if (o) w.live = o.live; }
    this._read(net); this.count = 0;
    for (const c of cars) {
      const l = moved(c.link, Math.max(c.pos, 0)), p = c.prev && end(c.prev);
      c.granted = null; c.wait = 0; c.halted = false; c.door = 0; if (c.quit) c.quit = net.byKey.get(c.quit.key) || null;
      if (l && !same(c.link)) { c.pos = place(c.link, c.pos) - l.abs; c.lane = slide(c.lane, c.link, l); }
      if (p) c.prevLane = slide(c.prevLane, c.prev, p);
      if (!l || c.lane >= l.n) continue;
      if (c.goal) { const to = net.seat(c.goal, c.to, c.type < 3, c.luck, isBus(c.type)); c.dest = to.dest; c.spot = to.spot; }
      if (c.line) {
        c.line = net.buses.find(b => b.index === c.line.index) || null;
        c.leg = c.line ? c.line.links.indexOf(l) : 0;
        if (!c.line || c.leg < 0) continue;
      }
      const k = l.lanes[c.lane], ahead = k.cars[k.cars.length - 1];
      if (c.turn) {
        if (p && c.prevLane < p.n && p.to === l.from && p.out.includes(l)) { c.turn = net.turn(p, c.prevLane, l, c.lane); c.pos = Math.max(c.pos, -c.turn.length); }
        else { c.turn = null; c.pos = Math.max(c.pos, c.length); }
      }
      c.pos = Math.min(c.pos, k.len - .3);
      if (ahead) c.pos = Math.min(c.pos, ahead.pos - ahead.length - .6);
      if (c.pos < 0 && !c.turn) continue;
      c.link = l; c.prev = p || null; c.v = Math.min(c.v, net.limitAt(l, c.pos));
      if (c.turn) this.reserved[l.from].push(c);
      k.cars.push(c); k.used += c.length + GAP; kept.add(c); this.count++;
      if (c.line) { c.stop = 0; this._skipStops(c); }
    }
    for (const c of kept) {
      this._chooseNext(c);
      if (c.next === undefined) { const k = c.link.lanes[c.lane]; this._release(c); k.cars.splice(k.cars.indexOf(c), 1); k.used -= c.length + GAP; this.count--; }
    }
    this.waiting = this.waiting.filter(w => {
      const gate = old.nodes[w.link.from].gate, k = net.byKey.get(w.link.key), l = gate && !w.at ? k && k.from === w.link.from ? k : net.nodes[w.link.from].out[0] : moved(w.link, w.at);
      if (!l || l.only && !isBus(w.c.type)) return false;
      if (w.at) w.at = Math.max(place(w.link, w.at) - l.abs, 1);
      if (w.c.goal) { const to = net.seat(w.c.goal, w.c.to, w.c.type < 3, w.c.luck, isBus(w.c.type)); w.c.dest = to.dest; w.c.spot = to.spot; }
      if (w.c.line) { w.c.line = net.buses.find(b => b.index === w.c.line.index); if (!w.c.line) return false; w.link = w.c.line.links[0]; return true; }
      w.link = l; return this._hop(w.c, l) !== undefined;
    });
  }
  // For drawing: [x, y, angle] of the middle of a vehicle, ahead metres further than it is, so that it moves smoothly between steps.
  pose(c, ahead) {
    const f = this._point(c, c.pos + ahead), r = this._point(c, c.pos + ahead - c.length);
    return [(f[0] + r[0]) / 2, (f[1] + r[1]) / 2, Math.atan2(f[1] - r[1], f[0] - r[0])];
  }
  // The place s metres along the vehicle's lane. Negative s lies on the turn behind it, or on the link before that.
  _point(c, s) {
    const k = c.link.lanes[c.lane];
    if (s >= 0 || !c.prev || c.prevLane >= c.prev.n || c.prev.to !== c.link.from) return sample(k.pts, k.cum, s);
    const t = this.net.turn(c.prev, c.prevLane, c.link, c.lane);
    s += t.length;
    if (s >= 0) return sample(t.pts, t.cum, s);
    const p = c.prev.lanes[c.prevLane];
    return sample(p.pts, p.cum, p.len + s);
  }
}
// This is what "Test my plan" runs, many times with different seeds, in workers.
// One measured run: five minutes to fill the streets, then the minutes that count. Without minutes it runs the whole of settings.day,
// from settings.from round to the same hour, and also returns hours: for every hour the vehicles held up on average and the most that were stuck.
function measure(level, plan, seed, settings, minutes, onProgress) {
  const base = new Network(level, null), net = new Network(level, plan), sim = new Sim(net, new Demand(base, seed, settings)), D = sim.demand, whole = !minutes;
  if (level.big) sim.prefill(40);
  const pace = settings.pace || 1, warm = level.big ? 1800 : 3000, total = warm + Math.round((whole ? 1440 / pace : minutes) * 600), hours = whole ? Array.from({length: 24}, () => ({held: 0, stuck: 0})) : null;
  D.hold = true;
  for (let i = 0; i < total; i++) {
    if (i === warm) { sim.resetTotals(); D.hold = !whole; }
    const h = D.hour, lost = sim.lost; sim.step();
    if (whole && i >= warm) { const o = hours[h]; o.held += (sim.lost - lost) * pace / 3600; o.stuck = Math.max(o.stuck, sim.stuck); }
    if (i % 200 === 0 && onProgress) onProgress(i / total);
  }
  const roads = {}, nodes = {}, run = {};                        // run: metres driven, by street and by roundabout
  for (const l of net.links) if (l.road.id >= 0) roads[l.road.root] = (roads[l.road.root] || 0) + l.sumLoss; else nodes[l.road.ring] = (nodes[l.road.ring] || 0) + l.sumLoss;
  for (const l of net.links) { const k = l.road.id >= 0 ? l.road.root : 'o' + l.road.ring; run[k] = (run[k] || 0) + l.sumRun; }
  return {hours, run, lost: sim.lost / Math.max(sim.made, 1), made: sim.made, done: sim.done, stuck: sim.stuck, waiting: sim.waiting.length,
    trip: sim.time / Math.max(sim.done, 1), kmh: sim.driven / Math.max(sim.vsec, 1) * 3.6, roads, nodes};
}
// Miles per hour in the United Kingdom, the Crown Dependencies and the United States, kilometres everywhere else.
// Rough outlines: speed limit signs on an imported map decide first.
const MPH = [[-5.8, 49.8, 1.8, 55.9], [-7.8, 55.3, -1, 61], [-8.1, 54.5, -5.4, 55.3], [-7, 54.1, -5.4, 54.6], [-2.8, 49.1, -1.9, 49.8],
  [-124.8, 32.5, -95, 49], [-106.5, 25.8, -80, 42], [-95, 42, -82.5, 47], [-81.8, 24.4, -80, 31], [-83.5, 32, -67, 42.9], [-79, 42.9, -71.5, 45], [-71.5, 42.9, -67, 47.2], [-169, 54, -141, 71.5], [-160.5, 18.8, -154.7, 22.4], [-67.4, 17.6, -64.5, 18.6]];
const unitsAt = (lat, lon) => MPH.some(b => lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3]) && !(lon > 1.4 && lat < 51.05) ? 'mph' : 'kmh';
// Who goes first at a junction without signs or lights, between streets of the same size. 'right': whoever comes from the right. 'left': from the left.
// 'none': nobody has priority. 'first': whoever arrives first, and the one from the right if they arrive together. end: a street that ends at a T-junction waits.
// The Geneva Convention on Road Traffic (1949, annex 2) says: from the right where people drive on the right, and from the left where they drive on the left.
// Countries with a rule of their own are in the list, with rough outlines: [who, end, west, south, east, north]. Sources are in docs/DEVELOPMENT.md.
const LAWS = [['none', false, 14.1, 35.7, 14.7, 36.2],                                                      // Malta
  ['right', true, 112.5, -44, 154, -10.7], ['right', true, 166, -48, 179, -34], ['right', false, 103.6, 1.15, 104.1, 1.48],      // Australia, New Zealand, Singapore
  ...[[69.5, 20, 88, 24.3], [71.5, 24.3, 88, 26.3], [75, 26.3, 80, 35], [80, 26.3, 83.5, 27.3], [72.6, 7.9, 79.4, 20], [79.4, 10, 87, 20], [87, 21.5, 88.8, 24.3], [89.7, 26, 96, 26.7]].map(b => ['right', false, ...b])];      // India
function goesFirst(level) {
  const left = level.drive_side === 'left', [lat, lon] = level.at || [], miles = (level.units || (level.at ? unitsAt(lat, lon) : '')) === 'mph', is = (who, end = false) => ({who, end});
  if (!left) return is(miles || lon > -141 && lon < -52 && (lat > 48.3 || lat > 41.6 && lon > -95) ? 'first' : 'right');      // the United States and Canada
  if (miles) return is('none');                                  // the United Kingdom
  if (lon > -11 && lon < -5 && lat > 51 && lat < 56) return is('right', true);      // Ireland
  const own = LAWS.find(b => lon > b[2] && lat > b[3] && lon < b[4] && lat < b[5]); return own ? is(own[0], own[1]) : is('left');
}
root.Traffic = {goesFirst, postsAlong, postsTurned, SAME, BESIDE, RANKS, BUILD, RIM, extend, turnDots, dotsOf, ringSpot, reseat, shape, project, WHY, KINDS, LOTS, PLACES, MOST_PLACES, lotOf, placesOf, lotKey, lotsOn, runsInto, fitting, countArea, countEdge, edgesOf, matchEdges, inPoly, unitsAt, ringFits, Network, Sim, Demand, check, measure, TYPES, TIMES, DAYS, WEEKDAY, CLOCK, hourOf, busyBy, amountAt, tidyAmount, MOST, LONGEST, LANE, DT, STUCK, AMBER, WALK, WALK_MOST, GUARD, PACE, LEVELS, LEVEL, STEEP, meetAt, slopeOf, dist, unit, sample, lengths, offsetLine, pointSeg, clamp, isBus};
})(typeof self !== 'undefined' ? self : globalThis);
