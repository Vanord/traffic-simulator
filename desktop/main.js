// The desktop app: one window that shows the website from files on this computer.
// The page itself stays as it is. Anything that only a desktop app needs belongs here, not in app.js.
const {app, BrowserWindow, Menu, nativeTheme, net, protocol, screen, session, shell} = require('electron');
const fs = require('fs'), path = require('path'), {pathToFileURL} = require('url');

// The website's files: packed beside the app, or the folder above while developing. See extraResources in package.json.
const SITE = app.isPackaged ? path.join(process.resourcesPath, 'site') : path.join(__dirname, '..');
// The page's address. Saved maps and plans belong to it, so a different address would lose them.
const HOME = 'app://lab/';
// A page opened from file:// may not load its own maps or start workers, so it gets an address of its own.
protocol.registerSchemesAsPrivileged([{scheme: 'app', privileges: {standard: true, secure: true, supportFetchAPI: true}}]);

// A saved city that the person opened with the app, for example with a double-click. The page can read this one file, at the address OPENED, and no other.
const OPENED = '/opened-file'; let given = null;
const cityIn = (args, dir) => { const f = args.find(a => !a.startsWith('-') && /\.trafficlab$/i.test(a)); return f ? path.resolve(dir, f) : null; };
function hand(file) {
  if (!file || !win) return; given = file;
  loaded.then(() => win?.webContents.executeJavaScript(`lab.openFile(${JSON.stringify(OPENED)}, ${JSON.stringify(path.basename(file))})`)).catch(() => {});
}

function serve(request) {
  const {host, pathname} = new URL(request.url);
  let name; try { name = decodeURIComponent(pathname); } catch { return new Response('', {status: 400}); }
  if (host === 'lab' && name === OPENED) return given ? net.fetch(pathToFileURL(given).href).catch(() => new Response('', {status: 404})) : new Response('', {status: 404});
  const file = path.join(SITE, name === '/' ? 'index.html' : name);
  if (host !== 'lab' || !file.startsWith(SITE + path.sep)) return new Response('', {status: 404});
  return net.fetch(pathToFileURL(file).href).catch(() => new Response('', {status: 404}));
}

// Where the window was last time, kept in a small file beside the saved maps.
const placeFile = () => path.join(app.getPath('userData'), 'window.json');
function lastPlace() {
  try {
    const p = JSON.parse(fs.readFileSync(placeFile(), 'utf8')), {x, y, width, height} = p.bounds;
    // The screen it was on may be gone.
    const seen = screen.getAllDisplays().some(({workArea: a}) => x < a.x + a.width - 100 && x + width > a.x + 100 && y >= a.y - 20 && y < a.y + a.height - 100);
    return seen ? {bounds: {x, y, width, height}, full: !!p.full} : null;
  } catch { return null; }
}

// Only web and mail addresses go to the person's browser. Other kinds could start programs.
const outside = url => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); };

let win, loaded;                                   // loaded: resolves when the page is there
function open() {
  const last = lastPlace();
  win = new BrowserWindow({width: 1440, height: 900, ...last?.bounds, minWidth: 480, minHeight: 480, show: false, title: 'City traffic lab',
    icon: path.join(__dirname, 'icon.png'), backgroundColor: nativeTheme.shouldUseDarkColors ? '#20242c' : '#ffffff'});
  win.setMenuBarVisibility(false);
  if (!last || last.full) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => { try { fs.writeFileSync(placeFile(), JSON.stringify({bounds: win.getNormalBounds(), full: win.isMaximized()})); } catch {} });
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(({url}) => { outside(url); return {action: 'deny'}; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) { e.preventDefault(); outside(url); } });
  loaded = win.loadURL(HOME); loaded.catch(() => {});
}

// Two copies would write to the same saved maps, so a second start only brings the window forward.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, args, dir) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); hand(cityIn(args.slice(1), dir)); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    protocol.handle('app', serve);
    session.defaultSession.setSpellCheckerLanguages([]);      // spell checking would fetch word lists from Google
    // The page needs nothing but copying text. Everything else, such as the camera, is refused.
    session.defaultSession.setPermissionRequestHandler((_, what, answer) => answer(what === 'clipboard-sanitized-write'));
    // The menu is never shown, so it needs no translation. It only brings the usual keys: F11, Ctrl and +, − or 0, Ctrl+R.
    Menu.setApplicationMenu(Menu.buildFromTemplate([{label: 'View', submenu: ['togglefullscreen', 'zoomIn', 'zoomOut', 'resetZoom', 'reload', 'toggleDevTools', 'quit'].map(role => ({role}))}]));
    open(); hand(cityIn(process.argv.slice(1), process.cwd()));
  });
}
