// Werkbank als eigenes Programm: eingebauter Browser, der nur die eigene Werkbank anzeigt. Läuft im Hintergrund neben
// der Uhr weiter, damit neue Nachrichten gemeldet werden. Keine eigenen Daten, alles kommt von der Website.
'use strict';
const { app, BrowserWindow, Tray, Menu, shell, session, ipcMain, nativeImage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const update = require('./update.js');

const CONFIG = require('./config.json'), BUILD = CONFIG.build || 0;
const HOME = new URL(CONFIG.url);
if (HOME.protocol !== 'https:') throw new Error('Die Adresse in config.json muss mit https:// beginnen');
const ours = u => { try { return new URL(u).origin === HOME.origin; } catch { return false; } };
const outside = u => { if (/^(https?|mailto):/i.test(u)) shell.openExternal(u); }; // fremde Seiten im normalen Browser
const icon = () => nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
let win = null, tray = null, quitting = false, retry = null;

function show() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function load() { clearTimeout(retry); win.loadURL(HOME.href).catch(() => {}); }

// Windows zeigt Benachrichtigungen nur für Programme mit Eintrag im Startmenü
function startMenu() {
  if (process.platform !== 'win32') return;
  const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Werkbank.lnk');
  try { shell.writeShortcutLink(link, fs.existsSync(link) ? 'replace' : 'create', { target: process.execPath, appUserModelId: 'Werkbank', icon: path.join(__dirname, 'icon.ico'), iconIndex: 0, description: 'Werkbank' }); } catch (e) { console.error(e.message); }
}
const autostart = () => app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin;
function quit() { quitting = true; app.quit(); }

// Mini-Fenster: dasselbe Fenster wird klein und bleibt im Vordergrund. So läuft z. B. der Fokus-Timer einfach weiter.
const MINI = { fokus: [300, 380], arbeitszeit: [300, 270] };
let big = null, miniAt = null; // gemerkte große Ansicht und letzter Platz des kleinen Fensters
function mini(on, kind) {
  if (on && Object.hasOwn(MINI, kind)) {
    if (!big) { big = { max: win.isMaximized() }; if (big.max) win.unmaximize(); big.bounds = win.getBounds(); }
    const [w, h] = MINI[kind];
    win.setMinimumSize(240, 200); win.setAlwaysOnTop(true, 'floating');
    win.setBounds({ x: miniAt?.x ?? big.bounds.x + big.bounds.width - w, y: miniAt?.y ?? big.bounds.y, width: w, height: h });
    show();
  } else if (big) {
    const b = win.getBounds(); miniAt = { x: b.x, y: b.y };
    win.setAlwaysOnTop(false); win.setBounds(big.bounds); win.setMinimumSize(380, 500); if (big.max) win.maximize(); big = null;
  }
}
const openMini = page => { win.loadURL(new URL('/apps/' + page + '#mini', HOME).href).catch(() => {}); show(); };
function trayMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Werkbank öffnen', click: show },
    { label: 'Messenger', click: () => { win.loadURL(new URL('/apps/messenger', HOME).href).catch(() => {}); show(); } },
    { label: 'Mini-Fenster: Fokus-Timer', click: () => openMini('fokus') },
    { label: 'Mini-Fenster: Zeiterfassung', click: () => openMini('arbeitszeit') },
    { label: 'Mit Windows starten', type: 'checkbox', checked: autostart(), visible: process.platform === 'win32', click: i => { app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--hidden'] }); trayMenu(); } },
    { type: 'separator' },
    { label: 'Werkbank komplett beenden', click: quit }
  ]));
}

function create() {
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 380, minHeight: 500, show: false, backgroundColor: '#14110f', title: 'Werkbank', icon: icon(), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: true } });
  win.removeMenu();
  const web = win.webContents;
  web.on('did-navigate', () => mini(false)); // neue Seite: wieder groß (sie kann selbst erneut verkleinern)
  web.setUserAgent(web.getUserAgent() + ' WerkbankDesktop/' + app.getVersion() + ' WerkbankBuild/' + BUILD);
  web.setWindowOpenHandler(({ url }) => { if (ours(url)) win.loadURL(url).catch(() => {}); else outside(url); return { action: 'deny' }; });
  for (const name of ['will-navigate', 'will-redirect']) web.on(name, (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  web.on('did-fail-load', (_e, code, _d, _u, isMainFrame) => { if (!isMainFrame || code === -3) return; win.loadFile(path.join(__dirname, 'offline.html')).catch(() => {}); clearTimeout(retry); retry = setTimeout(load, 20000); });
  web.on('did-navigate', (_e, url, status) => { if (ours(url) && status >= 500) { clearTimeout(retry); retry = setTimeout(load, 20000); } });
  web.on('render-process-gone', () => { clearTimeout(retry); retry = setTimeout(load, 5000); });
  web.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'F5') web.reload(); });
  // Während eines Uploads hält die Seite das Beenden an. Ohne Nachfrage passierte beim Klick auf „Beenden“ scheinbar nichts.
  web.on('will-prevent-unload', e => {
    if (!quitting) return;
    if (updating || dialog.showMessageBoxSync({ type: 'warning', title: 'Werkbank', message: 'Es wird noch etwas hochgeladen.', detail: 'Beim Beenden geht der Upload verloren.', buttons: ['Trotzdem beenden', 'Weiterlaufen lassen'], defaultId: 1, cancelId: 1, noLink: true }) === 0) e.preventDefault();
    else quitting = false;
  });
  // Schließen heißt: im Hintergrund weiterlaufen
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  load();
}

// Knopf „Update“ auf der Website: neue Version holen, prüfen, an das neue Programm übergeben
let updating = false;
async function runUpdate(web) {
  if (updating) return { error: 'Die Aktualisierung läuft schon' };
  updating = true;
  try {
    const get = p => session.defaultSession.fetch(new URL(p, HOME).href, { credentials: 'include', cache: 'no-store' });
    const ready = await update.prepare({ get, have: BUILD, temp: app.getPath('temp'), exe: process.execPath, progress: s => { if (!web.isDestroyed()) web.send('wb-update-state', s); } });
    await update.handOver(ready, process.execPath);
    setTimeout(quit, 300);
    return { ok: true };
  } catch (e) { updating = false; return { error: e.message }; }
}

if (update.arg('wb-update')) update.runInstaller(app, dialog);
else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('Werkbank');
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => {});
  app.whenReady().then(() => {
    // Rechte nur für die eigene Werkbank: Meldungen, Mikrofon, Zwischenablage, Standort (Wetter)
    const ALLOW = ['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'geolocation', 'fullscreen'];
    session.defaultSession.setPermissionRequestHandler((wc, perm, done, details) => done(ALLOW.includes(perm) && ours(details.requestingUrl || wc.getURL()) && !(details.mediaTypes || []).includes('video')));
    session.defaultSession.setPermissionCheckHandler((_wc, perm, origin) => ALLOW.includes(perm) && ours(origin));
    ipcMain.on('wb-show', e => { if (ours(e.senderFrame?.url)) show(); });
    ipcMain.on('wb-mini', (e, on, kind) => { if (ours(e.senderFrame?.url)) mini(!!on, kind); });
    ipcMain.handle('wb-update', e => ours(e.senderFrame?.url) ? runUpdate(e.sender) : { error: 'nicht erlaubt' });
    update.cleanUp(app.getPath('temp'));
    startMenu(); create();
    tray = new Tray(icon().resize({ width: 32, height: 32 })); tray.setToolTip('Werkbank'); tray.on('click', show); trayMenu();
  });
}
