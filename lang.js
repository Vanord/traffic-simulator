// The languages of the page. English is written in the code itself; the other languages are in lang/*.json, as {English text: translation}.
// A text can hold {0}, {1}… for values, and {0|lane|lanes} for a word that depends on a number. A translation may give as many forms
// as its language has, in the order one, few, many: {0|pas|pasy|pasów} in Polish.
(function () {
'use strict';
const T = globalThis.Traffic;
const LANGS = {en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español', pt: 'Português', it: 'Italiano', pl: 'Polski'};
let code = 'en', words = {}, rules = new Intl.PluralRules('en'), patterns = [];

// The form of a word for the number n. Two forms are "one" and everything else.
function form(n, forms) { const k = rules.select(+n); return forms[k === 'one' ? 0 : k === 'few' ? 1 : forms.length - 1] ?? forms.at(-1); }
// A text of the page in the chosen language. Values go in as they are, so what ends up in HTML needs esc() first, as everywhere.
function tr(text, ...v) {
  return (Object.hasOwn(words, text) ? words[text] : text).replace(/\{(\d)((?:\|[^|{}]*)+)?\}/g, (_, i, f) => f ? form(v[i], f.slice(1).split('|')) : v[i]);
}
// Marks a text that is kept in a list and goes through tr() only when it is shown, so that a change of language reaches it. tests/lang.js looks for it.
const later = text => text;
// A number with the decimal sign of the language.
const dec = (v, digits = 0) => (+v).toLocaleString(code, {minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false});

// The model in sim.js and import.js speaks English only, because it also runs in workers and in Node. These are its messages, so that said() can recognise them.
// The first one that fits is used.
const SAID = [
  'This road can’t join that street here.', 'That street is too short for another junction.', '{0} is too short for another junction.', 'This street is too short to split it here.',
  'Two streets are too close together where this road meets them. Move it a little.', 'The end of this road is too close to a street. End it on that street, or further away.',
  'This road lies on top of another street. Draw it beside that street, or change the street itself.', 'This road lies on top of {0}. Draw it beside that street, or change the street itself.',
  'This road meets another street at too sharp an angle. Let it arrive more from the side.', 'This road meets {0} at too sharp an angle. Let it arrive more from the side.',
  'This street is too short to change lanes just before the junction.', 'This street is too short to change lanes just after the junction.', 'At least one lane has to stay open all the way.', 'There is no room for that size: a neighbouring junction is too close.',
  'Too many roads meet here for that size. Try a larger roundabout.', 'A lane into the roundabout leads to a lane inside it that does not reach its exit.',
  'Traffic on the roundabout would never get past one of the streets. Take its green away in at least one step.', 'Traffic on the roundabout would never get past {0}. Take its green away in at least one step.',
  'Traffic on one of these roads would have nowhere to go.', 'Some traffic would get in and never get out again.', 'Nobody could get from {0} to {1} any more.', 'One street would be cut off from the other streets.', '{0} would be cut off from the other streets.',
  'This street leaves the map here, so this end has to stay.',
  'On this level it would run into another street. Choose another one.', 'On this level it would run into {0}. Choose another one.',
  'A road has to be at least 20 m long.', 'A road can’t cross itself.', 'A road has to join a street. Start or end it on one.', 'A one-way road has to join a street at both ends, or nobody could get in or out.',
  'A road can’t come back to a junction it has already joined.', 'A roundabout needs at least three roads.', 'There is no room for that many lanes. Choose a larger roundabout.', 'A mini roundabout needs at least three roads.', 'The ways through this junction cross each other, so it has to stay a junction.',
  'The file is damaged: it stops half way.', 'This file holds no OpenStreetMap data.', 'This is not an OpenStreetMap file. It should end in .osm.', 'The file is damaged: it stops half way. Download it again.',
  'There are no streets in this file.', 'That file is empty.', 'The map server was too busy and sent a file without all the streets.', 'That is not an OpenStreetMap file.',
  'That file stops half way, so the download was not finished.', 'That file has no streets in it.', 'This area is too small. Choose at least {0} m on each side.',
  'The file covers more than {0} km, so only its middle is used.', 'Only main streets are on this map, so side streets carry no traffic.', 'Only larger roads are on this map, so smaller streets carry no traffic.', 'Only highways and major roads are on this map, so smaller streets carry no traffic.', 'Some zones of this map have only their larger roads, so smaller streets carry no traffic there.', 'There are no streets for cars in this area.',
  'No street here leads through the area, so there would be no traffic. Choose a larger area.', 'Traffic could not get in and out of this area. Choose a larger one.',
  '1 real roundabout sits too close to other junctions, so it is shown as a plain junction.', '{0} real roundabouts sit too close to other junctions, so they are shown as a plain junction.'];
const EDGE = later('one edge');                     // what the model calls a way out of the map without a name
// A message of the model in the chosen language. Anything else comes back as it was, so it does no harm to ask twice.
function said(text) {
  if (!text || code === 'en') return text;
  if (SAID.includes(text)) return tr(text);
  for (const [key, re] of patterns) { const m = text.match(re); if (m) return tr(key, ...m.slice(1).map(x => x === EDGE ? tr(EDGE) : named(x))); }
  return text;
}

// Names that the page gives by itself are kept in English in plans and maps, and translated when they are shown. OWN: names that always have a number.
const OWN = [later('Area'), later('New road')], FIXED = [later('My place'), later('My day'), later('My traffic times'), later('My map'), later('New road'), later('London, Bank'), later('Paris, Opéra'), later('New York, Midtown')];
// A name as people should see it: translated if the page made it up, else as it is.
function named(name) {
  if (!name || code === 'en') return name;
  const copy = name.match(/^Copy of (.+?)( \d+)?$/); if (copy) return tr('Copy of {0}', named(copy[1])) + (copy[2] || '');
  const lent = name.match(/^(.+) \(shared\)$/); if (lent) return tr('{0} (shared)', named(lent[1]));
  const [, base, n = ''] = name.match(/^(.*?)( \d+)?$/), is = L => L.includes(base);
  return (n && is([...OWN, ...Object.values(T.KINDS).map(k => k.name)]) || is(FIXED) || !n && is(Object.values(T.DAYS).map(d => d.name))) ? tr(base) + n : name;
}

// The first language of the browser that the page has, or English.
const guess = () => { for (const l of globalThis.navigator?.languages || []) { const k = l.slice(0, 2).toLowerCase(); if (Object.hasOwn(LANGS, k)) return k; } return 'en'; };
// Makes k the language. table: its translations, empty for English.
function setLang(k, table = {}) {
  code = k; words = table; rules = new Intl.PluralRules(k);
  patterns = SAID.filter(s => s.includes('{')).map(s => [s, new RegExp('^' + s.replace(/[.*+?^$()[\]\\|]/g, '\\$&').replace(/\{\d\}/g, '(.+)') + '$')]);
}
Object.assign(T, {LANGS, SAID, tr, later, dec, said, named, guess, setLang, langNow: () => code});
})();
