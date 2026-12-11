// Flatpack Codes: Zugangs-Codes für das Spiel „Flatpack Empire“ erstellen, sperren und wieder freigeben.
// - Das Spiel prüft die Signatur eines Codes selbst und lädt die Sperrliste aus Unity Remote Config. Die Werkbank
//   verwaltet nur: Datenbank, Codes, Sperrliste hochladen. Ist der Server aus, funktioniert im Spiel alles weiter.
// - Code-Schlüssel und Unity-Service-Konto bleiben auf dem Server (aus .env). Sie gehen nie an den Browser und nie ins
//   Protokoll. Codes werden nicht gespeichert, nur ihre Nummern: Der Code ergibt sich aus Nummer und Schlüssel.
// - Online steht unter „revoked_access_codes“ nur die Liste gesperrter Nummern. Hochgeladen werden nur die eigenen
//   offenen Änderungen. Was anderswo online gesperrt wurde, wird nie stillschweigend wieder freigegeben.
// - Codes werden nie gelöscht, nur gesperrt.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- Code-Format (muss exakt zum Spiel passen) ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ID = 2147483646;
const signature = (key, id) => crypto.createHmac('sha256', key).update('flatpack-server-access:' + id, 'ascii').digest().subarray(0, 5);
function b32(data) {
  let out = '', buf = 0, bits = 0;
  for (const b of data) {
    buf = ((buf << 8) | b) >>> 0; bits += 8;
    while (bits >= 5) { out += ALPHABET[(buf >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) out += ALPHABET[(buf << (5 - bits)) & 31];
  return out;
}
function create(key, id) {
  const head = Buffer.alloc(4); head.writeUInt32BE(id);
  const body = b32(Buffer.concat([head, signature(key, id)]));
  return `FPE-${body.slice(0, 5)}-${body.slice(5, 10)}-${body.slice(10, 15)}`;
}
// Nummer des Codes oder null, wenn er nicht echt ist
function verify(key, code) {
  let s = String(code).toUpperCase().replace(/[\s-]/g, '');
  if (s.startsWith('FPE')) s = s.slice(3);
  if (s.length !== 15 || [...s].some(c => !ALPHABET.includes(c))) return null;
  let buf = 0, bits = 0; const data = [];
  for (const c of s) {
    buf = ((buf << 5) | ALPHABET.indexOf(c)) >>> 0; bits += 5;
    if (bits >= 8) { data.push((buf >>> (bits - 8)) & 255); bits -= 8; }
  }
  const bytes = Buffer.from(data), id = bytes.readUInt32BE(0);
  if (id < 1 || id > MAX_ID) return null;
  return crypto.timingSafeEqual(bytes.subarray(4, 9), signature(key, id)) ? id : null;
}
// Der Schlüssel so, wie er aus ServerAccess.cs kopiert wird: mit 0x, Kommas, Leerzeichen, Zeilenumbrüchen,
// auch mit Name, Klammern und Kommentaren. Ersatzweise 64 Hex-Zeichen am Stück.
function parseKey(text) {
  const clean = String(text || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ').trim();
  if (!clean) return { missing: true };
  const hex = clean.match(/\b0x[0-9a-f]{1,2}\b/gi);
  if (hex) return hex.length === 32 ? { key: Buffer.from(hex.map(h => parseInt(h, 16))) } : { error: `${hex.length} Bytes erkannt, es müssen 32 sein` };
  const one = clean.replace(/[\s,;:-]/g, '');
  if (/^[0-9a-f]{64}$/i.test(one)) return { key: Buffer.from(one, 'hex') };
  return { error: 'Keine 32 Bytes erkannt (erwartet werden 32 Werte wie 0x59, …)' };
}

// ---------- Fest zum Spiel ----------
const PROJECT = 'e500f4b1-11f6-46e0-a722-3c49489724a1';
const ENVIRONMENT = 'a63e4d55-85c5-4b7d-af0e-4cb5255acd03'; // production
const API = 'https://services.api.unity.com/remote-config/v1';
const ENTRY = 'revoked_access_codes';
const MAX_LEN = 10000, WARN_LEN = 9000;
// Prüfwert: Mit dem richtigen Schlüssel ergibt diese Nummer genau meinen Test-Code. Hier steht nur ein scrypt-Wert davon:
// scrypt ist absichtlich langsam, so lässt sich der Code aus dem öffentlichen Quelltext nicht durchprobieren.
const TEST_ID = 2017677737, TEST_HASH = '0cd9c8784b2bb7c7cdc4f5953e9284a0ed1ee49a46858008810b8f2ff5a0650e';
const fingerprint = code => crypto.scryptSync(code, 'flatpack-pruefwert', 32).toString('hex');
const NOTE_MAX = 500, CODES_MAX = 20000, KEEP_DAYS = 30;

// ---------- Zahlen in der Remote Config Zeichen für Zeichen erhalten ----------
// Beim Hochladen gehen alle anderen Einträge mit. Große „long“-Werte würde JavaScript sonst runden.
const MARK = '__zahl_' + crypto.randomBytes(6).toString('hex') + '_';
const parseKeep = text => { JSON.parse(text); // nur gültiges JSON weiterverarbeiten
  return JSON.parse(text.replace(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, m => m[0] === '"' ? m : `"${MARK}${m}"`)); };
const stringifyKeep = v => JSON.stringify(v).replace(new RegExp(`"${MARK}([-+.0-9eE]+)"`, 'g'), '$1');
const plain = v => typeof v === 'string' && v.startsWith(MARK) ? v.slice(MARK.length) : v;
// Vergleich unabhängig von Reihenfolge der Felder und Schreibweise von Kommazahlen
const canon = v => JSON.stringify(v, (k, x) => {
  if (typeof x === 'string' && x.startsWith(MARK)) { const raw = plain(x); return '#' + (/^-?\d+$/.test(raw) ? raw : Number(raw)); }
  return x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x;
});

const listText = set => [...set].sort((a, b) => a - b).join(' ');
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
// Nummern aus dem Online-Wert. Großzügig beim Trennzeichen (lieber zu viel als gesperrt erkennen), „junk“ = keine Nummer.
function numbers(value) {
  const set = new Set(); let junk = 0;
  for (const t of String(value).split(/[\s,;]+/).filter(Boolean)) { const n = Number(t); if (/^\d{1,10}$/.test(t) && n >= 1 && n <= MAX_ID) set.add(n); else junk++; }
  return { set, junk };
}
const pad = n => String(n).padStart(2, '0');
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = t => t ? `${localDay(new Date(t))} ${pad(new Date(t).getHours())}:${pad(new Date(t).getMinutes())}` : '';
const cleanNote = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, NOTE_MAX);

class UnityError extends Error {}

module.exports = ({ on, send, err, json, DATA, log, ipOf }) => {
  const KEY_ID = (process.env.UNITY_SERVICE_KEY_ID || '').trim(), SECRET = (process.env.UNITY_SERVICE_SECRET || '').trim();
  const unityMissing = [!KEY_ID && 'UNITY_SERVICE_KEY_ID', !SECRET && 'UNITY_SERVICE_SECRET'].filter(Boolean);
  const parsed = parseKey(process.env.FPE_CODE_KEY), key = parsed.key || null;
  const keyState = parsed.missing ? 'missing' : parsed.error ? 'invalid'
    : fingerprint(create(key, TEST_ID)) === TEST_HASH ? 'ok' : 'wrong';
  const canCode = keyState === 'ok';
  const codeOf = n => canCode ? create(key, n) : null;
  console.log(`Flatpack Codes: Code-Schlüssel ${{ ok: 'richtig', missing: 'fehlt', invalid: 'unbrauchbar', wrong: 'FALSCH – neue Codes sind gesperrt' }[keyState]}, Unity-Service-Konto ${unityMissing.length ? 'fehlt' : 'eingetragen'}`);

  // ---------- Datenbank (im Daten-Volume) und tägliches Backup ----------
  const FILE = path.join(DATA, 'flatpack.json');
  const BACKUP = process.env.WB_FPE_BACKUP_DIR || path.join(DATA, 'backups', 'flatpack-codes');
  const BFILE = /^flatpack-codes-(\d{4}-\d\d-\d\d)(-vorher-\d{6})?\.json$/;
  const empty = () => ({ v: 1, codes: [], history: [], online: null, junk: 0, syncAt: null, uploadedAt: null, error: '', errorAt: null });
  let db = empty(), broken = '', backupInfo = { at: null, error: '' };

  const history = (ev, n, user, extra) => { db.history.push({ t: new Date().toISOString(), ev, n, user, ...extra }); if (db.history.length > 20000) db.history = db.history.slice(-20000); };

  function backup() {
    if (broken) return;
    try {
      fs.mkdirSync(BACKUP, { recursive: true });
      const now = new Date(), file = path.join(BACKUP, `flatpack-codes-${localDay(now)}.json`);
      // Fehlen Codes, die die heutige Sicherung noch hat (z. B. neue leere Datenbank nach Datenverlust), bleibt die alte liegen
      let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      if (old && Array.isArray(old.codes)) { const have = new Set(db.codes.map(c => c.n));
        if (old.codes.some(c => !have.has(c.n))) fs.renameSync(file, file.replace(/\.json$/, `-vorher-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`)); }
      fs.writeFileSync(file + '.tmp', JSON.stringify(db, null, 1), { mode: 0o600 }); fs.renameSync(file + '.tmp', file);
      const limit = localDay(new Date(now.getTime() - KEEP_DAYS * 864e5));
      for (const f of fs.readdirSync(BACKUP)) { const m = f.match(BFILE); if (m && m[1] < limit) fs.rmSync(path.join(BACKUP, f), { force: true }); }
      backupInfo = { at: now.toISOString(), error: '' };
    } catch (e) { backupInfo = { at: backupInfo.at, error: 'Backup fehlgeschlagen (' + (e.code || e.name) + '). Ist der Backup-Ordner für die Werkbank beschreibbar?' }; console.error('Flatpack Codes: Backup fehlgeschlagen', e.code || e.name); }
  }
  function save() {
    if (broken) return;
    fs.writeFileSync(FILE + '.tmp', JSON.stringify(db), { mode: 0o600 }); fs.renameSync(FILE + '.tmp', FILE);
    backup();
  }

  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!d || !Array.isArray(d.codes) || !Array.isArray(d.history)) throw new Error('Aufbau');
    db = { ...empty(), ...d }; backup();
  } catch (e) {
    if (e.code === 'ENOENT') {
      // Ersteinrichtung: der Test-Code, gesperrt. Der erste Abgleich sperrt ihn auch online.
      const made = new Date(2026, 11, 11, 13, 55).toISOString(), now = new Date().toISOString();
      db.codes.push({ n: TEST_ID, note: 'Test', created: made, added: made, revoked: true, revokedAt: now, pending: true, known: true });
      db.history.push({ t: made, ev: 'erstellt', n: TEST_ID, user: 'Ersteinrichtung' }, { t: now, ev: 'gesperrt', n: TEST_ID, user: 'Ersteinrichtung' });
      save();
    } else {
      // Nie über eine unlesbare Datenbank schreiben (und auch nicht über ihre Sicherung)
      broken = 'Die Datenbank flatpack.json ist beschädigt oder nicht lesbar. Spiel ein Backup ein und starte die Werkbank neu.';
      console.error('Flatpack Codes: Datenbank nicht lesbar', e.code || e.name);
    }
  }
  setInterval(backup, 3600e3).unref();

  // ---------- Unity Remote Config ----------
  const auth = 'Basic ' + Buffer.from(KEY_ID + ':' + SECRET).toString('base64');
  function reason(text) {
    let m = '';
    try { const j = JSON.parse(text); m = [j.title, j.detail || j.message || j.error].filter(x => typeof x === 'string' && x).join(': ');
      if (Array.isArray(j.details)) m += ' ' + j.details.map(d => typeof d === 'string' ? d : d?.message || '').join(' '); }
    catch { m = String(text).replace(/<[^>]*>/g, ' '); }
    for (const s of [SECRET, auth.slice(6)]) if (s) m = m.split(s).join('…');
    return m.replace(/\s+/g, ' ').trim().slice(0, 300);
  }
  async function call(method, url, body) {
    let r, text;
    try {
      r = await fetch(API + url, { method, redirect: 'error', signal: AbortSignal.timeout(15000), body,
        headers: { Authorization: auth, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } });
      text = await r.text();
    } catch (e) { throw new UnityError(e.name === 'TimeoutError' ? 'Unity antwortet nicht (Zeitüberschreitung)' : 'Unity ist nicht erreichbar'); }
    if (!r.ok) throw new UnityError(`Unity meldet ${r.status}: ${reason(text) || r.statusText}` + ([401, 403].includes(r.status)
      ? ' – Key ID, Secret Key und die Projektrollen „Remote Config API Reader“ und „Remote Config API Editor“ prüfen.' : ''));
    return text;
  }
  async function readConfig() {
    const text = await call('GET', `/projects/${PROJECT}/environments/${ENVIRONMENT}/configs`);
    let data; try { data = parseKeep(text); } catch { data = null; }
    if (!data || !Array.isArray(data.configs)) throw new UnityError('Unverständliche Antwort von Unity');
    const cfg = data.configs.find(c => c && c.type === 'settings') || null;
    // Lieber abbrechen als eine Liste hochzuladen, in der vorhandene Einträge fehlen
    if (cfg && (!cfg.id || !Array.isArray(cfg.value))) throw new UnityError('Unverständliche Antwort von Unity (Einstellungen ohne Liste)');
    const entries = cfg ? cfg.value : [], entry = entries.find(e => e && e.key === ENTRY);
    return { id: cfg ? String(cfg.id) : null, entries, exists: !!entry, value: entry ? String(plain(entry.value) ?? '') : '' };
  }
  // PUT ersetzt die ganze Liste: alle anderen Einträge unverändert mitschicken. Danach zurücklesen und vergleichen.
  async function writeValue(cur, value) {
    const entries = cur.exists ? cur.entries.map(e => e.key === ENTRY ? { ...e, type: 'string', value } : e) : [...cur.entries, { key: ENTRY, type: 'string', value }];
    if (cur.id) await call('PUT', `/projects/${PROJECT}/configs/${encodeURIComponent(cur.id)}`, stringifyKeep({ type: 'settings', value: entries }));
    else await call('POST', `/projects/${PROJECT}/configs`, stringifyKeep({ environmentId: ENVIRONMENT, type: 'settings', value: entries }));
    const others = got => { const map = new Map(got.map(e => [e.key, e]));
      return entries.every(e => e.key === ENTRY || (map.has(e.key) && canon([map.get(e.key).type, map.get(e.key).value]) === canon([e.type, e.value]))); };
    let now;
    for (let i = 1; i <= 3; i++) {
      now = await readConfig(); // direkt nach dem Schreiben kann Unity noch kurz den alten Stand liefern
      if (now.value === value && others(now.entries)) return { cur: now, warning: '' };
      if (i < 3) await new Promise(ok => setTimeout(ok, i * 700));
    }
    if (now.value !== value) throw new UnityError('Der zurückgelesene Wert stimmt nicht mit dem geschriebenen überein');
    return { cur: now, warning: 'Die Sperrliste ist hochgeladen, aber andere Remote-Config-Einträge sehen jetzt anders aus. Bitte im Unity-Dashboard prüfen.' };
  }

  // ---------- Abgleich ----------
  // Online gesperrte Nummern, die hier fehlen, übernehmen
  function adopt(set) {
    const have = new Set(db.codes.map(c => c.n)), now = new Date().toISOString();
    for (const n of set) if (!have.has(n)) { db.codes.push({ n, note: '', created: null, added: now, revoked: true, revokedAt: now, pending: false, known: false }); history('übernommen', n, 'Abgleich'); }
  }
  // 'abgleich': lesen und die eigenen offenen Änderungen hochladen
  // 'uebernehmen': den Online-Stand hier übernehmen · 'ueberschreiben': den eigenen Stand hochladen
  async function exchange(mode, user) {
    if (broken || unityMissing.length) return;
    try {
      let cur = await readConfig(), online = numbers(cur.value), warning = '', target = null;
      db.online = [...online.set]; db.junk = online.junk; // gilt auch, wenn das Hochladen danach scheitert
      adopt(online.set);
      if (mode === 'uebernehmen') {
        const now = new Date().toISOString();
        for (const c of db.codes) { const r = online.set.has(c.n); if (c.revoked !== r) { c.revoked = r; c.revokedAt = r ? now : null; history(r ? 'gesperrt' : 'freigegeben', c.n, user, { from: 'online' }); } c.pending = false; }
      } else if (mode === 'ueberschreiben') target = new Set(db.codes.filter(c => c.revoked).map(c => c.n));
      else {
        const open = db.codes.filter(c => c.pending);
        if (open.length) { target = new Set(online.set); for (const c of open) c.revoked ? target.add(c.n) : target.delete(c.n); }
      }
      if (target && (!sameSet(target, online.set) || (!cur.exists && target.size) || (mode === 'ueberschreiben' && online.junk))) {
        const value = listText(target);
        if (value.length > MAX_LEN) throw new UnityError(`Die Sperrliste wäre ${value.length} Zeichen lang, höchstens ${MAX_LEN} sind möglich. Nichts hochgeladen.`);
        ({ cur, warning } = await writeValue(cur, value));
        online = numbers(cur.value); db.uploadedAt = new Date().toISOString();
      }
      // Erledigt ist, was online jetzt so steht wie hier (auch wenn zwischendurch noch einmal umgeschaltet wurde)
      for (const c of db.codes) if (c.pending && c.revoked === online.set.has(c.n)) c.pending = false;
      Object.assign(db, { online: [...online.set], junk: online.junk, syncAt: new Date().toISOString(), error: warning, errorAt: warning ? new Date().toISOString() : null });
    } catch (e) {
      if (!(e instanceof UnityError)) throw e;
      db.error = e.message; db.errorAt = new Date().toISOString();
      console.error('Flatpack Codes:', e.message);
    }
    save();
  }
  // Nie zwei Durchgänge gleichzeitig: sonst könnte einer die Liste des anderen überschreiben
  let chain = Promise.resolve();
  const queue = (mode, user) => { const p = chain.then(() => exchange(mode, user)); chain = p.catch(() => {}); return p; };
  if (!broken && !unityMissing.length) setTimeout(() => queue('abgleich', 'Start').then(() => console.log('Flatpack Codes: Abgleich beim Start ' + (db.error ? 'fehlgeschlagen' : 'ok')))
    .catch(e => console.error('Flatpack Codes: Abgleich beim Start fehlgeschlagen', e.code || e.name)), 3000).unref();

  // ---------- Stand für die Seite ----------
  function state() {
    const online = db.online ? new Set(db.online) : null, by = new Map(db.codes.map(c => [c.n, c]));
    const pending = db.codes.filter(c => c.pending).length;
    const onlyOnline = online ? [...online].filter(n => { const c = by.get(n); return !c || (!c.revoked && !c.pending); }) : [];
    const onlyLocal = online ? db.codes.filter(c => c.revoked && !c.pending && !online.has(c.n)).map(c => c.n) : [];
    const wanted = new Set(online || []); for (const c of db.codes) if (c.revoked) wanted.add(c.n); else if (c.pending) wanted.delete(c.n);
    const sync = unityMissing.length ? 'off' : db.error ? 'error' : !db.syncAt ? 'never' : pending || onlyOnline.length || onlyLocal.length || db.junk ? 'diff' : 'ok';
    const revoked = db.codes.filter(c => c.revoked).length;
    return { broken, key: keyState, keyDetail: parsed.error || '', unityMissing,
      sync: { state: sync, error: db.error, at: db.syncAt, uploadedAt: db.uploadedAt },
      diff: { onlyOnline, onlyLocal }, pending, junk: db.junk || 0, length: listText(wanted).length, max: MAX_LEN, warnAt: WARN_LEN,
      counts: { active: db.codes.length - revoked, revoked },
      codes: [...db.codes].sort((a, b) => String(b.created || b.added || '').localeCompare(String(a.created || a.added || '')))
        .map(c => ({ n: c.n, code: c.known === false ? null : codeOf(c.n), note: c.note, created: c.created, revoked: c.revoked, revokedAt: c.revokedAt, pending: !!c.pending, known: c.known !== false })),
      history: db.history.slice(-300).reverse(), backup: backupInfo };
  }

  // ---------- Ändern ----------
  function setRevoked(c, revoked, user) {
    if (c.revoked === revoked) return false;
    c.revoked = revoked; c.revokedAt = revoked ? new Date().toISOString() : null; c.pending = true;
    history(revoked ? 'gesperrt' : 'freigegeben', c.n, user);
    return true;
  }
  // Eingabe „Code oder Nummer“ → Nummer
  function resolve(input) {
    const s = String(input || '').trim(), digits = s.replace(/\s/g, '');
    if (/^\d+$/.test(digits)) { const n = Number(digits); return n >= 1 && n <= MAX_ID ? { n, code: false } : { error: 'Keine gültige Nummer (1 bis 2147483646)' }; }
    if (!canCode) return { error: 'Ohne richtigen Schlüssel lassen sich Codes nicht prüfen. Sperr stattdessen die Nummer.' };
    const n = verify(key, s);
    return n ? { n, code: true } : { error: 'Kein gültiger Code (die Signatur stimmt nicht)' };
  }
  // Sperrt eine Nummer, auch wenn sie noch nicht in der Liste steht
  function revoke({ n, code }, user) {
    let c = db.codes.find(x => x.n === n);
    if (!c) { c = { n, note: '', created: null, added: new Date().toISOString(), revoked: false, revokedAt: null, pending: false, known: code }; db.codes.push(c); }
    else if (code) c.known = true;
    return setRevoked(c, true, user);
  }
  // Text aus ServerCodes.txt (Codes mit Datum) und RevokedCodes.txt (je Zeile ein Code oder eine Nummer)
  function importText(text, user, dry) {
    const made = [], blocked = [], invalid = [];
    text.split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim(), bad = why => invalid.push({ line: i + 1, why });
      if (!line || line.startsWith('#')) return;
      const m = line.match(/^(\d{4})-(\d\d)-(\d\d)[ T]+(\d\d?):(\d\d)(?::\d\d)?\s+(FPE[A-Z0-9-]+)\s+\(id\s*(\d+)\)\s*(.*)$/i);
      if (m) {
        const [, y, mo, d, h, mi, code, id, note] = m, when = new Date(+y, mo - 1, +d, +h, +mi), n = verify(key, code);
        if (!n) return bad('Signatur stimmt nicht');
        if (n !== Number(id)) return bad('Nummer in Klammern passt nicht zum Code');
        if (when.getMonth() !== mo - 1 || +h > 23 || +mi > 59) return bad('Datum stimmt nicht');
        made.push({ n, note: cleanNote(note), created: when.toISOString() });
      } else {
        const entry = line.split('#')[0].trim(); if (!entry) return;
        const r = resolve(entry); if (r.error) return bad(r.error); blocked.push(r);
      }
    });
    // Erst die erstellten Codes, dann die Sperren, damit die Sperren die neuen Einträge treffen
    const seen = new Map(db.codes.map(c => [c.n, { known: c.known !== false, revoked: c.revoked, dated: !!c.created }]));
    const add = [], complete = [], lock = []; let duplicates = 0;
    for (const e of made) { const have = seen.get(e.n);
      if (!have) { add.push(e); seen.set(e.n, { known: true, revoked: false, dated: true }); }
      else if (!have.known || !have.dated) { complete.push(e); have.known = have.dated = true; }
      else duplicates++; }
    for (const e of blocked) { const have = seen.get(e.n);
      if (have?.revoked) { if (e.code && !have.known) { complete.push({ n: e.n, note: '', created: null }); have.known = true; } else duplicates++; }
      else { lock.push(e); seen.set(e.n, { known: have?.known || e.code, revoked: true, dated: have?.dated }); } }
    if (db.codes.length + add.length + lock.length > CODES_MAX) return { error: 'Zu viele Codes' };
    if (!dry) {
      const now = new Date().toISOString();
      for (const e of add) { db.codes.push({ ...e, added: now, revoked: false, revokedAt: null, pending: false, known: true }); history('importiert', e.n, user); }
      for (const e of complete) { const c = db.codes.find(x => x.n === e.n); c.known = true; c.note ||= e.note; c.created ||= e.created; history('importiert', e.n, user); }
      for (const e of lock) revoke(e, user);
    }
    return { added: add.length, completed: complete.length, revoked: lock.length, duplicates, invalidCount: invalid.length, invalid: invalid.slice(0, 30) };
  }

  function exportFile(format) {
    const rows = state().codes;
    if (format === 'csv') {
      // Zellen, die Tabellenprogramme als Formel ausführen würden, entschärfen
      const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      return '\ufeff' + [['Code', 'Nummer', 'Notiz', 'Status', 'Erstellt', 'Gesperrt am', 'Hochgeladen'],
        ...rows.map(c => [c.code, c.n, c.note, c.revoked ? 'gesperrt' : 'aktiv', localTime(c.created), localTime(c.revokedAt), c.pending ? 'nein' : 'ja'])]
        .map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
    }
    return JSON.stringify({ app: 'flatpack-codes', exportedAt: new Date().toISOString(),
      codes: rows.map(c => ({ code: c.code, number: c.n, note: c.note, status: c.revoked ? 'gesperrt' : 'aktiv', createdAt: c.created, revokedAt: c.revokedAt, pendingUpload: c.pending, onlyNumber: !c.known })),
      history: db.history }, null, 1);
  }

  // ---------- Routen: alle nur mit Freigabe für diese Seite, Ändern nur mit CSRF-Kopf (siehe server.js) ----------
  const route = (method, re, fn) => on(method, re, async (q, res, m) => {
    if (broken && method !== 'GET') return err(res, 503, broken);
    return fn(q, res, m);
  }, { app: 'flatpack' });
  const body = async q => { const b = await json(q.req); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; };
  const reply = (res, extra) => send(res, 200, { ...extra, state: state() });
  const pick = n => Number.isInteger(n) ? db.codes.find(c => c.n === n) : null;
  const noteOk = v => v === undefined || (typeof v === 'string' && v.length <= NOTE_MAX);
  const GONE = 'Diesen Code gibt es nicht', LONG = `Notiz: höchstens ${NOTE_MAX} Zeichen`;

  route('GET', /^\/api\/flatpack$/, (q, res) => send(res, 200, state()));

  route('POST', /^\/api\/flatpack\/neu$/, async (q, res) => {
    const b = await body(q);
    if (!canCode) return err(res, 409, 'Neue Codes sind gesperrt: Der Code-Schlüssel fehlt oder ist falsch');
    if (!noteOk(b.note)) return err(res, 400, LONG);
    if (db.codes.length >= CODES_MAX) return err(res, 409, 'Zu viele Codes');
    const have = new Set(db.codes.map(c => c.n)); let n; do n = crypto.randomInt(1, MAX_ID + 1); while (have.has(n));
    const now = new Date().toISOString();
    db.codes.push({ n, note: cleanNote(b.note), created: now, added: now, revoked: false, revokedAt: null, pending: false, known: true });
    history('erstellt', n, q.u.name); save(); log('flatpack-neu', q.u.name, ipOf(q.req));
    reply(res, { n, code: create(key, n) });
  });

  route('POST', /^\/api\/flatpack\/notiz$/, async (q, res) => {
    const b = await body(q), c = pick(b.n);
    if (!c) return err(res, 404, GONE);
    if (typeof b.note !== 'string' || !noteOk(b.note)) return err(res, 400, LONG);
    c.note = cleanNote(b.note); save(); reply(res);
  });

  // Sperren und Freigeben: erst speichern, dann sofort hochladen und zurücklesen. Klappt das nicht, bleibt „nicht hochgeladen“.
  route('POST', /^\/api\/flatpack\/status$/, async (q, res) => {
    const b = await body(q), c = pick(b.n);
    if (!c) return err(res, 404, GONE);
    if (typeof b.revoked !== 'boolean') return err(res, 400, 'Ungültige Angabe');
    if (setRevoked(c, b.revoked, q.u.name)) { save(); log(b.revoked ? 'flatpack-gesperrt' : 'flatpack-frei', q.u.name, ipOf(q.req)); }
    await queue('abgleich', q.u.name); reply(res);
  });

  route('POST', /^\/api\/flatpack\/sperren$/, async (q, res) => {
    const b = await body(q);
    if (typeof b.input !== 'string' || !b.input.trim() || b.input.length > 100) return err(res, 400, 'Code oder Nummer eingeben');
    const r = resolve(b.input);
    if (r.error) return err(res, 400, r.error);
    if (db.codes.length >= CODES_MAX && !pick(r.n)) return err(res, 409, 'Zu viele Codes');
    const changed = revoke(r, q.u.name); save();
    if (changed) log('flatpack-gesperrt', q.u.name, ipOf(q.req));
    await queue('abgleich', q.u.name); reply(res, { n: r.n, already: !changed });
  });

  route('POST', /^\/api\/flatpack\/abgleich$/, async (q, res) => { await queue('abgleich', q.u.name); reply(res); });

  route('POST', /^\/api\/flatpack\/(uebernehmen|ueberschreiben)$/, async (q, res, m) => {
    if (unityMissing.length) return err(res, 409, 'Das Unity-Service-Konto fehlt');
    await queue(m[1], q.u.name);
    log('flatpack-' + m[1], q.u.name, ipOf(q.req)); reply(res);
  });

  route('POST', /^\/api\/flatpack\/import$/, async (q, res) => {
    const b = await body(q);
    if (typeof b.text !== 'string' || !b.text.trim()) return err(res, 400, 'Nichts zum Importieren');
    if (b.text.length > 500000) return err(res, 400, 'Zu viel Text auf einmal');
    if (!canCode) return err(res, 409, 'Import geht nur mit richtigem Code-Schlüssel, weil jeder Code geprüft wird');
    const result = importText(b.text, q.u.name, b.dryRun === true);
    if (result.error) return err(res, 409, result.error);
    if (b.dryRun !== true && (result.added || result.completed || result.revoked)) {
      save(); log('flatpack-import', q.u.name, ipOf(q.req), `${result.added + result.completed} übernommen, ${result.revoked} gesperrt`);
      if (result.revoked) await queue('abgleich', q.u.name);
    }
    reply(res, { result });
  });

  route('GET', /^\/api\/flatpack\/export$/, (q, res) => {
    const format = q.url.searchParams.get('format') === 'csv' ? 'csv' : 'json';
    log('flatpack-export', q.u.name, ipOf(q.req), format);
    res.setHeader('Content-Disposition', `attachment; filename="flatpack-codes-${localDay(new Date())}.${format}"`);
    send(res, 200, exportFile(format), format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8');
  });
};
module.exports.format = { create, verify, parseKey, parseKeep, stringifyKeep };
