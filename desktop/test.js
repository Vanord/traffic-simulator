// Starts the packed app and uses it as a person would. Build it first, then: npm test
// "npm test -- --map" also imports a small map with its hills, which needs the internet. Pictures go to dist/test/.
const {_electron} = require('playwright-core'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), {spawn} = require('child_process');
const exe = path.join(__dirname, 'dist', process.platform === 'win32' ? 'win-unpacked/City traffic lab.exe' : 'linux-unpacked/city-traffic-lab');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-')), shots = path.join(__dirname, 'dist/test'), withMap = process.argv.includes('--map');
fs.mkdirSync(shots, {recursive: true});
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const args = ['--user-data-dir=' + home, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(process.env.HTTPS_PROXY ? ['--proxy-server=' + process.env.HTTPS_PROXY] : [])];
async function start(more = []) {
  const app = await _electron.launch({executablePath: exe, args: [...args, ...more]}), page = await app.firstWindow(); page.setDefaultTimeout(20000);
  page.on('pageerror', e => check(false, 'error in the page: ' + e.message));
  await page.waitForFunction(() => /[1-9]/.test(document.getElementById('stats')?.textContent ?? ''));
  return {app, page};
}

(async () => {
  let {app, page} = await start();
  check(page.url() === 'app://lab/', 'the page has its own address');
  check(await app.evaluate(({app}) => app.isPackaged), 'this is the packed app');
  await page.screenshot({path: path.join(shots, 'start.png')});
  const asked = await page.evaluate(() => Promise.all(['sim.js', 'data/paris.json', 'nothing.js', '%2e%2e%2fapp.asar', '..%5capp.asar'].map(f => fetch(f).then(r => r.status))));
  check(asked.join() === '200,200,404,404,404', 'only the site’s own files are served: ' + asked);

  // A change, found by trying every type of junction. That runs in workers.
  await page.click('[data-do="go"][data-k="node"]');
  await page.click('[data-do="try"]'); await page.click('[data-do="usetry"]', {timeout: 120000});
  check(true, 'every type of junction was tried, and one is in the plan');

  // Saving to a file. The app asks where; the test answers.
  const file = path.join(home, 'my city.trafficlab');
  await app.evaluate(({session}, f) => session.defaultSession.on('will-download', (_, d) => d.setSavePath(f)), file);
  for (let i = 0; i < 4 && !await page.isVisible('[data-do="import"]'); i++) await page.click('[data-do="back"]');
  await page.click('[data-do="import"]'); await page.click('[data-do="savemap"]');
  for (let i = 0; i < 50 && !fs.existsSync(file); i++) await page.waitForTimeout(100);
  await page.waitForTimeout(300); const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  check(Object.keys(saved.plans).join() === 'london' && saved.levels.london.roads.length > 50, 'the city is saved to a file, with its map');

  if (withMap) {
    await page.fill('#where', '51.5560, -1.7714'); await page.selectOption('#span', '600'); await page.click('[data-do="fetchmap"]');
    await page.waitForFunction(() => document.getElementById('city').selectedOptions[0].value.length > 7 || !document.getElementById('toast').hidden, null, {timeout: 120000});
    await page.waitForTimeout(3000); await page.screenshot({path: path.join(shots, 'map.png')});
    // Heights come from another server, and hills.js keeps them in the browser's database once they are in.
    const keys = await page.evaluate(() => new Promise(r => { indexedDB.open('city-traffic-lab').onsuccess = e => { const d = e.target.result, s = d.objectStoreNames[0]; d.transaction(s).objectStore(s).getAllKeys().onsuccess = x => r(x.target.result); }; }));
    check(keys.some(k => /^my-/.test(k)) && keys.some(k => /^hills:my-/.test(k)), 'the map and its hills are in: ' + keys);
  }
  const before = await page.evaluate(() => JSON.stringify([document.getElementById('city').value, localStorage.getItem('ctl-plan-london')]));
  await app.close();

  ({app, page} = await start());
  const after = await page.evaluate(() => JSON.stringify([document.getElementById('city').value, localStorage.getItem('ctl-plan-london')]));
  check(before === after && after.length > 30, 'the map and the plan are still there after a restart: ' + after.slice(0, 120));
  // Opening that file, as a double-click does: first with the app already running, then as the app starts. The plan here is changed in between, so the file comes in as a map of its own.
  const city = p => p.evaluate(() => document.getElementById('city').value), comes = async (p, was) => { for (let i = 0; i < 100 && await city(p) === was; i++) await p.waitForTimeout(100); await p.waitForTimeout(300); return city(p); };
  await page.evaluate(() => lab.edit(p => { p.areas = [{name: 'Mine', kind: 'school', out: 2, in: 1, pts: [[0, 0], [50, 0], [50, 50]]}]; }));
  spawn(exe, [...args, file], {stdio: 'ignore'}); const first = await city(page), beside = await comes(page, first);
  check(/^my-/.test(beside) && await page.evaluate(() => localStorage.getItem('ctl-plan-london').includes('Mine')), 'a file opens in the app that is running, and nothing is overwritten: ' + beside);
  await page.evaluate(() => { const c = document.getElementById('city'); c.value = 'paris'; c.dispatchEvent(new Event('change', {bubbles: true})); }); await comes(page, beside);
  await app.close(); ({app, page} = await start([file]));
  const again = await comes(page, 'paris'); check(again === beside, 'the app starts with a file, and knows the map that it has: ' + again);
  // Links open in the person's browser, never inside the app. This comes last, because Playwright keeps waiting for a page that the app refused to open.
  await app.evaluate(({shell}) => { globalThis.opened = []; shell.openExternal = async u => { globalThis.opened.push(u); }; });
  await page.evaluate(() => { document.getElementById('coffee').click(); document.getElementById('source').click(); });
  await page.evaluate(() => { const a = document.createElement('a'); a.href = 'file:///etc/hosts'; a.target = '_blank'; document.body.append(a); a.click(); a.remove(); });
  await page.waitForTimeout(500);
  const opened = await app.evaluate(() => globalThis.opened);
  check(opened.length === 2 && opened.every(u => u.startsWith('https://')) && page.url() === 'app://lab/' && app.windows().length === 1, 'links open outside: ' + opened);
  await app.close(); fs.rmSync(home, {recursive: true, force: true});
  console.log(bad ? bad + ' failed' : 'all well'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
