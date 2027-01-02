// Checks the translations: every text of the page is in every language, with the same values in it, and nothing is left over.
// Usage: node tests/lang.js      With --list it prints the English texts as JSON, to start a new language from.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
globalThis.Traffic = {}; globalThis.window = globalThis; require('../sim.js'); require('../import.js'); require('../lang.js');
const T = globalThis.Traffic, keys = new Set(T.SAID), add = (...a) => a.forEach(k => keys.add(k));
for (const f of ['app.js', 'view.js', 'lang.js']) for (const m of read(f).matchAll(/\b(?:tr|later)\(('(?:[^'\\]|\\.)*')/g)) add(eval(m[1]));
// later() also stands in the middle of a choice, as in tr(a ? later('…') : later('…')), which the line above finds too. tr(a ? 'x' : 'y') it would not find, so that is an error.
let bad = 0; const fail = t => { bad++; console.log('FAIL', t); };
for (const m of read('app.js').matchAll(/\btr\([^'()]*\? '/g)) fail('use later() inside ' + m[0]);
for (const m of read('index.html').matchAll(/<[^>]*\bdata-tr(?:-label)?\b[^>]*>([^<]*)/g)) { if (/\bdata-tr\b(?!-)/.test(m[0])) add(m[1]); if (/data-tr-label/.test(m[0])) add(m[0].match(/aria-label="([^"]*)"/)[1]); }
for (const L of [T.TIMES, T.BUILD, T.WHY, T.KINDS, T.LOTS, T.DETAIL]) for (const x of Object.values(L)) add(x.label);
for (const L of Object.values(T.NEWS)) add(...L);
for (const x of [...Object.values(T.KINDS), ...Object.values(T.DAYS), ...Object.values(T.TYPES)]) add(x.name);
add(...[...read('view.js').match(/const USES = \{(.*?)\};/)[1].matchAll(/: '([^']*)'/g)].map(m => m[1]));
if (process.argv[2] === '--list') { console.log(JSON.stringify([...keys], null, 1)); process.exit(); }
// Every message of the model has to be in T.SAID. Values are replaced by a word, to see whether it is recognised.
const holes = s => [...s.matchAll(/\{\d/g)].map(x => x[0]).filter((x, i, a) => a.indexOf(x) === i).sort().join();
T.setLang('xx' in T.LANGS ? 'xx' : 'de', Object.fromEntries([...keys].map(k => [k, '#' + k])));
for (const f of ['sim.js', 'import.js']) for (const m of read(f).matchAll(/(?:error = (?:this\.error \|\| )?|return |\? null : |new Error\(|notes\.push\()(['`])([A-Z](?:(?!\1).)*\.)\1/g)) {
  const text = m[2].replace(/\$\{[^{}]*\}/g, '7'); if (/real roundabout/.test(text)) continue;
  if (!T.said(text).startsWith('#')) fail(`${f} says something that is not in SAID in lang.js: ${text}`);
}
for (const l of Object.keys(T.LANGS)) if (l !== 'en') {
  const t = JSON.parse(read(`lang/${l}.json`)); let n = 0;
  for (const k of keys) if (!Object.hasOwn(t, k)) { fail(`${l} misses: ${k}`); n++; }
  for (const k in t) {
    if (!keys.has(k)) fail(`${l} has a text that the page no longer uses: ${k}`);
    else if (holes(k) !== holes(t[k])) fail(`${l} has other values than the English text: ${k}`);
    else if ((k.match(/<[^>]*>/g) || []).sort().join() !== (t[k].match(/<[^>]*>/g) || []).sort().join()) fail(`${l} has other tags than the English text: ${k}`);
    if (!/</.test(k) && /["<>]/.test(t[k])) fail(`${l} has a character that breaks the page: ${t[k]}`);
    for (const m of t[k].matchAll(/\{\d\|([^}]*)\}/g)) if (m[1].split('|').length !== (l === 'pl' ? 3 : 2)) fail(`${l} has the wrong number of forms: ${t[k]}`);
  }
  console.log(l, Object.keys(t).length, 'texts,', n, 'missing');
}
console.log('texts', keys.size, 'faults', bad); process.exit(bad ? 1 : 0);
