// Selbst-Aktualisierung des Windows-Programms, ohne Zusatzpakete und ohne Skripte.
// 1. Das laufende Programm lädt die neue ZIP von der eigenen Werkbank, prüft die Prüfsumme und entpackt sie in einen
//    Zwischenordner. 2. Es startet das NEUE Programm von dort und beendet sich erst, wenn dieses sich gemeldet hat.
// 3. Das neue Programm kopiert sich über den alten Ordner (vorher gesichert, bei Fehlern zurückgespielt) und startet ihn.
// Es werden nur Dateien überschrieben, die in der neuen Version vorkommen; gelöscht wird im Programmordner nichts.
'use strict';
const fs = require('original-fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { promisify } = require('util');
const inflate = promisify(zlib.inflateRaw);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PREFIX = 'werkbank-update-';

// Kleiner ZIP-Leser (gespeichert oder „deflate“, ohne ZIP64): mehr erzeugt desktop/bauen.py nicht
async function unzip(file, dest) {
  const buf = await fs.promises.readFile(file);
  let end = buf.length - 22; while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Die heruntergeladene Datei ist kein ZIP');
  const count = buf.readUInt16LE(end + 10); let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('ZIP beschädigt');
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), n = buf.readUInt16LE(at + 28), x = buf.readUInt16LE(at + 30), c = buf.readUInt16LE(at + 32);
    const mode = buf.readUInt32LE(at + 38) >>> 16, local = buf.readUInt32LE(at + 42), name = buf.toString('utf8', at + 46, at + 46 + n);
    at += 46 + n + x + c;
    if (name.endsWith('/')) continue;
    const out = path.resolve(dest, name);
    if (!out.startsWith(path.resolve(dest) + path.sep)) throw new Error('ZIP enthält einen unerlaubten Pfad');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), raw = buf.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw new Error('ZIP-Verfahren wird nicht unterstützt');
    await fs.promises.mkdir(path.dirname(out), { recursive: true });
    await fs.promises.writeFile(out, method ? await inflate(raw) : raw, mode & 0o111 ? { mode: 0o755 } : {});
  }
}

// Schritt 1 und 2, im laufenden Programm. get(pfad) liefert eine fetch-Antwort der eigenen Werkbank.
async function prepare({ get, have, temp, exe, progress }) {
  const list = await (await get('/api/apps/downloads')).json();
  const info = list.find(f => f.os === 'windows');
  if (!info?.sha256 || !(info.build > have)) throw new Error('Es gibt keine neuere Version');
  const dir = fs.mkdtempSync(path.join(temp, PREFIX)), zip = path.join(dir, 'neu.zip');
  const res = await get('/download/' + info.name);
  if (!res.ok || !res.body) throw new Error('Herunterladen fehlgeschlagen (' + res.status + ')');
  const total = +res.headers.get('content-length') || 0, hash = crypto.createHash('sha256'), out = await fs.promises.open(zip, 'w');
  let got = 0, shown = -1;
  try {
    for await (const part of res.body) {
      hash.update(part); await out.write(part); got += part.length;
      const pct = total ? Math.floor(got / total * 100) : 0; if (pct !== shown) progress('lädt ' + (shown = pct));
    }
  } finally { await out.close(); }
  if (hash.digest('hex') !== info.sha256) throw new Error('Prüfsumme stimmt nicht, nichts wurde geändert');
  progress('entpackt');
  await unzip(zip, path.join(dir, 'neu'));
  const next = path.join(dir, 'neu', 'Werkbank', path.basename(exe));
  if (!fs.existsSync(next) || !fs.existsSync(path.join(dir, 'neu', 'Werkbank', 'resources', 'app', 'main.js'))) throw new Error('Im Paket fehlt das Programm');
  return { dir, next };
}

// Das neue Programm aus dem Zwischenordner starten und auf sein Zeichen warten. Erst dann darf sich das alte beenden.
async function handOver({ dir, next }, exe, wait = 30000) {
  const ready = path.join(dir, 'bereit');
  const child = spawn(next, ['--wb-update=' + path.dirname(exe), '--wb-pid=' + process.pid], { cwd: dir, detached: true, stdio: 'ignore' });
  let failed = null; child.on('error', e => { failed = e; }); child.on('exit', c => { failed ||= new Error('beendet mit ' + c); });
  for (let t = 0; t < wait; t += 200) {
    if (fs.existsSync(ready)) { child.unref(); return; }
    if (failed) break;
    await sleep(200);
  }
  child.kill();
  throw new Error('Die neue Version ließ sich nicht starten' + (failed ? ': ' + failed.message : '') + '. Nichts wurde geändert.');
}

const files = (root, sub = '') => fs.readdirSync(path.join(root, sub), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? files(root, path.join(sub, e.name)) : [path.join(sub, e.name)]);
async function retry(fn, tries = 60) { for (let i = 1; ; i++) { try { return fn(); } catch (e) { if (i >= tries) throw e; await sleep(500); } } } // Windows gibt Dateien verzögert frei

// Schritt 3, im neuen Programm: alten Ordner sichern, überschreiben, bei Fehlern zurückspielen
async function install({ from, to, backup }) {
  if (!fs.existsSync(path.join(to, 'resources', 'app', 'main.js'))) throw new Error('Das ist kein Werkbank-Programmordner: ' + to);
  const list = files(from), done = [];
  for (const f of list) if (fs.existsSync(path.join(to, f))) { fs.mkdirSync(path.dirname(path.join(backup, f)), { recursive: true }); fs.copyFileSync(path.join(to, f), path.join(backup, f)); }
  try {
    for (const f of list) {
      fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
      done.push(f); await retry(() => fs.copyFileSync(path.join(from, f), path.join(to, f)));
    }
  } catch (e) {
    for (const f of done) if (fs.existsSync(path.join(backup, f))) await retry(() => fs.copyFileSync(path.join(backup, f), path.join(to, f)), 10).catch(() => {});
    throw e;
  }
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const arg = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3);

// Läuft statt des normalen Programms, wenn mit --wb-update gestartet
async function runInstaller(app, dialog) {
  const to = arg('wb-update'), pid = +arg('wb-pid'), exe = process.execPath, from = path.dirname(exe), dir = process.cwd();
  app.setPath('userData', path.join(dir, 'daten')); // die Daten des Programms nicht anfassen
  await app.whenReady();
  const start = () => spawn(path.join(to, path.basename(exe)), ['--wb-updated'], { cwd: to, detached: true, stdio: 'ignore' }).unref();
  try {
    if (!path.basename(dir).startsWith(PREFIX) || !to || !pid) throw new Error('Falscher Aufruf');
    fs.writeFileSync(path.join(dir, 'bereit'), '');
    for (let t = 0; alive(pid); t++) { if (t > 120) throw new Error('Das alte Programm läuft noch'); await sleep(500); }
    await install({ from, to, backup: path.join(dir, 'sicherung') });
    start();
  } catch (e) {
    dialog.showErrorBox('Werkbank konnte nicht aktualisiert werden', e.message + '\n\nLade die neue Version über die Website und entpacke sie von Hand. Eine Sicherung liegt in:\n' + dir);
    if (to && !alive(pid)) start();
  }
  app.quit();
}

// Beim nächsten normalen Start die eigenen Zwischenordner wegräumen (die der letzten 10 Minuten bleiben)
function cleanUp(temp) {
  try {
    for (const name of fs.readdirSync(temp)) {
      const dir = path.join(temp, name);
      if (name.startsWith(PREFIX) && (process.argv.includes('--wb-updated') || Date.now() - fs.statSync(dir).mtimeMs > 6e5)) fs.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 1000 }, () => {});
    }
  } catch {}
}

module.exports = { unzip, prepare, handOver, install, runInstaller, cleanUp, arg };
