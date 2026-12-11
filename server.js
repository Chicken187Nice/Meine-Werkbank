// Werkbank – Server ohne externe Abhängigkeiten
// Login (scrypt, Sessions, Sperre nach Fehlversuchen, optional 2FA/TOTP), Rechte pro App,
// Daten pro Nutzer, Ende-zu-Ende-Messenger-Backend (speichert nur Geheimtext), RSS-Wochenbericht, HTTPS.
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const net = require('net');
const tls = require('tls');
const os = require('os');

const PORT = +process.env.PORT || 8080;
const HTTPS_PORT = +process.env.HTTPS_PORT || 8443;
const OWNER = (process.env.WB_OWNER || 'admin').toLowerCase(); // Name des ersten Kontos, nur bei der Ersteinrichtung wichtig
const PUB = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
for (const d of ['u', 'msg/keys', 'msg/conv', 'tls', 'outfits']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

const APPS = ['finanzen', 'abos', 'kueche', 'gewohnheiten', 'aufgaben', 'notizen', 'countdown', 'fokus', 'lesezeichen', 'wochenbericht',
  'berichtsheft', 'schule', 'lernen', 'tippen', 'erklaert', 'bewerbung', 'outfits', 'messenger', 'spiele', 'entscheiden', 'rechner', 'reisen', 'passwort', 'pihole', 'monitor', 'system', 'protokoll', 'docker', 'wartung', 'geraete', 'pakete', 'jellyfin',
  'kalender', 'arbeitszeit', 'merkliste', 'ablage', 'devtools', 'ki', 'haushalt', 'fahrzeug', 'wetter', 'amp', 'tickets', 'ticketadmin', 'probleme', 'karte', 'serverdb', 'aktivdb', 'flatpack'];
const ADMIN_APPS = ['protokoll', 'docker', 'wartung', 'geraete', 'ticketadmin', 'system', 'pihole', 'monitor', 'karte', 'serverdb', 'aktivdb', 'flatpack']; // Server- und Netzdaten, fremde IPs, Spiel-Codes: nie für normale Nutzer
// Ohne Freigabe in der Verwaltung: „Bug melden“ hat jedes Konto, die Ticket-Übersicht jeder Admin
const AUTO_APPS = { tickets: () => true, probleme: () => true, ticketadmin: u => !!(u.admin || u.owner) };

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

// ---------- Dateien ----------
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f); };
const F = { users: path.join(DATA, 'users.json'), sessions: path.join(DATA, 'sessions.json'), audit: path.join(DATA, 'audit.json') };
let users = readJSON(F.users, []);
let sessions = readJSON(F.sessions, {});
let audit = readJSON(F.audit, []);
const saveUsers = () => writeJSON(F.users, users);
// Einmalig: bisherige Konten mit dem alten Standard (12 Stunden) bleiben jetzt angemeldet (sessionHours 0)
const STAY_MARK = path.join(DATA, 'migration-angemeldet-bleiben');
if (!fs.existsSync(STAY_MARK)) { for (const u of users) if ((u.sessionHours || 12) === 12) u.sessionHours = 0; if (users.length) saveUsers(); fs.writeFileSync(STAY_MARK, new Date().toISOString()); }
let sessT; const saveSessions = () => { clearTimeout(sessT); sessT = setTimeout(() => writeJSON(F.sessions, sessions), 500); };
function log(ev, user, ip, detail = '') { audit.push({ t: new Date().toISOString(), ev, user, ip, detail }); if (audit.length > 2000) audit = audit.slice(-2000); writeJSON(F.audit, audit); }

let jf = null, amp = null, tickets = null; // Module, werden beim Aufbau der Routen gesetzt

// ---------- Passwörter ----------
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const hashPw = pw => new Promise((ok, no) => { const salt = crypto.randomBytes(16);
  crypto.scrypt(pw, salt, 64, SCRYPT, (e, k) => e ? no(e) : ok(`scrypt$${SCRYPT.N}$${salt.toString('base64')}$${k.toString('base64')}`)); });
const checkPw = (pw, stored) => new Promise(ok => {
  const [, N, s, h] = (stored || 'scrypt$32768$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '==').split('$');
  crypto.scrypt(pw, Buffer.from(s, 'base64'), 64, { ...SCRYPT, N: +N }, (e, k) => {
    const hb = Buffer.from(h, 'base64'); ok(!e && !!stored && hb.length === k.length && crypto.timingSafeEqual(hb, k)); }); });
// Erzeugte Einmalpasswörter (16 Zeichen in Vierergruppen, ⟳ in der Verwaltung): Bindestriche und Leerzeichen sind
// beim Eingeben egal. Selbst gewählte Passwörter zählen weiter genau so, wie sie sind.
function pwVariants(p) {
  const bare = p.replace(/[\s\-\u2010-\u2015\u2212]/g, '');
  return /^[A-HJ-NP-Za-km-np-z2-9]{16}$/.test(bare) ? [...new Set([p, bare.match(/.{4}/g).join('-'), bare])] : [p];
}
async function matchPw(p, stored) { for (const v of pwVariants(p)) if (await checkPw(v, stored)) return true; return false; }
const COMMON = ['passwort', 'password', '123456', '12345678', '123456789', 'qwertz', 'qwerty', 'hallo', 'letmein', 'iloveyou', 'admin', 'welcome', 'werkbank', OWNER, 'sommer', 'winter', 'fussball', 'schatz', 'abc123', 'baller'];
// --- weakPw: Muster- und Wörterprüfung (Server und passwort-hilfe.js enthalten diesen Block wortgleich) ---
const PW_WORDS = ['passwort', 'password', 'passwd', 'kennwort', 'geheim', 'secret', 'qwertz', 'qwerty', 'asdfgh', 'yxcvbn', 'zxcvbn', 'hallo', 'hello', 'welt', 'world', 'letmein', 'iloveyou', 'ichliebedich', 'admin', 'administrator', 'root', 'user', 'login', 'guest', 'test', 'testen', 'welcome', 'willkommen', 'werkbank', 'master', 'monkey', 'dragon', 'shadow', 'sunshine', 'princess', 'football', 'baseball', 'soccer', 'superman', 'batman', 'starwars', 'pokemon', 'minecraft', 'fortnite', 'google', 'facebook', 'instagram', 'whatsapp', 'apple', 'samsung', 'iphone', 'computer', 'internet', 'fussball', 'bayern', 'dortmund', 'schalke', 'werder', 'muenchen', 'berlin', 'hamburg', 'deutschland', 'germany', 'schatz', 'liebe', 'mama', 'papa', 'mutti', 'vati', 'baby', 'engel', 'hase', 'maus', 'hund', 'katze', 'blume', 'sonne', 'mond', 'sterne', 'himmel', 'sommer', 'winter', 'fruehling', 'herbst', 'januar', 'februar', 'maerz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag', 'abc', 'abcd', 'abcdef', 'abc123', 'baller', 'zuhause', 'freunde', 'familie', 'schule', 'ausbildung', 'michael', 'thomas', 'andreas', 'daniel', 'christian', 'alexander', 'sebastian', 'maximilian', 'lukas', 'jonas', 'leon', 'felix', 'julia', 'sarah', 'laura', 'lisa', 'anna', 'maria', 'sophie', 'lena', 'changeme', 'default', 'temp', 'temporary', 'newpass', 'neu', 'asdf', 'qaywsx', 'trustno', 'abgabe'];
const PW_SEQ = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertzuiop', 'qwertyuiop', 'asdfghjkl', 'yxcvbnm', 'zxcvbnm'];
function weakPw(p) {
  const l = p.toLowerCase();
  // 1. Wiederholt sich (z. B. „Ab1!Ab1!Ab1!“ oder „aaaaaaaaaaaa“)
  for (let k = 1; k <= l.length / 2; k++) { let same = true; for (let i = 0; i + k < l.length; i++) if (l[i] !== l[i + k]) { same = false; break; } if (same) return 'Das Passwort wiederholt sich. Nimm etwas, das sich nicht wiederholt';
  }
  if (new Set(l).size < 6) return 'Das Passwort hat zu wenige verschiedene Zeichen';
  // 2. Zeichenfolgen (abc, 321, qwertz) und gleiche Zeichen in Reihe zählen nur einmal
  let cut = 0, i = 0;
  while (i < l.length - 1) {
    let best = 1, j = i; while (j + 1 < l.length && l[j + 1] === l[i]) j++; best = j - i + 1;
    for (const sq of PW_SEQ) { const a = sq.indexOf(l[i]); if (a < 0) continue; for (const d of [1, -1]) { let n = 1; while (i + n < l.length && sq[a + d * n] === l[i + n]) n++; best = Math.max(best, n); } }
    if (best >= 3) { cut += best - 1; i += best; } else i++;
  }
  if (l.length - cut < 8) return 'Das Passwort besteht zu sehr aus einfachen Mustern wie Wiederholungen, Zeichenfolgen (abc, 123) oder Tastaturreihen';
  // 3. Besteht es (fast) nur aus häufigen Wörtern, Zahlen und Zeichen? Auch ab 16 Zeichen
  const base = l.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  const words = [...PW_WORDS].sort((a, b) => b.length - a.length);
  // Einmal mit den Zeichen wie getippt, einmal mit Ersatzschreibweisen (P@ssw0rt, 5ommer): Ziffern und Sonderzeichen zählen nicht als eigener Inhalt
  const leet = one => base.replace(/0/g, 'o').replace(/1/g, one).replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's');
  for (const text of [base, leet('i'), leet('l')]) {
    let s = text.replace(/[^a-z0-9]/g, ''), found = false;
    for (const w of words) { const w2 = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'); if (s.includes(w2)) { found = true; s = s.split(w2).join('.'); } }
    if (found && s.replace(/[^a-z]/g, '').length <= 3) return 'Das Passwort besteht fast nur aus häufigen Wörtern und Zahlen. Nimm etwas Eigenes oder eine Passphrase aus mehreren ungewöhnlichen Wörtern';
  }
  return null;
}
// --- Ende weakPw ---
function pwPolicy(p, name) {
  if (typeof p !== 'string' || p.length < 10 || p.length > 200) return 'Passwort: mindestens 10 Zeichen';
  const l = p.toLowerCase(); if (name && l.includes(String(name).toLowerCase())) return 'Passwort darf deinen Namen nicht enthalten';
  if (COMMON.some(c => l.includes(c)) && p.length < 16) return 'Passwort enthält ein sehr häufiges Wort. Nimm etwas Eigenes oder eine längere Passphrase';
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(p)).length;
  if (p.length < 16 && classes < 3) return 'Unter 16 Zeichen brauchst du mindestens drei Arten: Klein-, Großbuchstaben, Ziffern, Sonderzeichen';
  if (/^(.)\1+$/.test(p)) return 'Passwort zu einfach';
  return weakPw(p);
}

// ---------- TOTP (RFC 6238) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = buf => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
const b32dec = s => { let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v < 0) continue; bits += v.toString(2).padStart(5, '0'); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
function totp(secret, step) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', b32dec(secret)).update(b).digest(); const o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); }
const totpOk = (secret, code) => { const s = Math.floor(Date.now() / 30000); return [-1, 0, 1].some(d => totp(secret, s + d) === String(code || '').replace(/\s/g, '')); };

// ---------- Nutzer & Sessions ----------
// 2FA: Admins immer, alle anderen wenn ein Admin es verlangt. setup2fa = Pflicht, aber noch nicht eingerichtet.
const needs2fa = u => !!(u.admin || u.owner || u.require2fa);
const setup2fa = u => needs2fa(u) && !(u.totp && u.totp.enabled);
const locked = u => !!u.mustChange || setup2fa(u); // nur noch „Mein Konto“ erreichbar
const appsOf = u => [...new Set([...(u.owner ? APPS : u.apps), ...Object.keys(AUTO_APPS)])].filter(a => APPS.includes(a) && (AUTO_APPS[a] ? AUTO_APPS[a](u) : u.admin || !ADMIN_APPS.includes(a)));
// name = vom Admin angelegter Benutzername (zum Anmelden), display = selbst gewählter Name
const shownName = u => u.display || u.name;
const foldName = s => String(s || '').toLowerCase().replace(/[ ._'-]/g, '');
const nameTaken = (n, self) => users.some(u => u !== self && [u.name, u.display].some(x => x && foldName(x) === foldName(n)));
const pub = u => ({ id: u.id, name: u.name, display: u.display || '', shown: shownName(u), askName: !u.nameAsked, require2fa: needs2fa(u), setup2fa: setup2fa(u), admin: !!u.admin, owner: !!u.owner, apps: appsOf(u), active: u.active,
  mustChange: !!u.mustChange, cockpit: !!(u.owner || (u.admin && u.cockpit !== false)), /* Server-Anzeigen nur für Admins */ expires: u.expires || null, sessionHours: u.sessionHours, totp: !!(u.totp && u.totp.enabled), created: u.created, lastLogin: u.lastLogin || null, block: blocked(u) ? { until: u.block.until || null, by: u.block.by || '' } : null, note: u.note || '',
  lang: L.valid(u.lang), siteLang: L.valid(settings().lang) || 'de' });
const findUser = id => users.find(u => u.id === id);
const canApp = (u, app) => Object.hasOwn(AUTO_APPS, app) ? AUTO_APPS[app](u) : u.owner || (u.admin || !ADMIN_APPS.includes(app)) && (app === 'messenger' || APPS.includes(app)) && u.apps.includes(app);
// Sperre durch einen Admin: bis zu einer Zeit oder bis zur Entsperrung (until = null). Wirkt überall wie ein abgelaufener Zugang.
const blocked = u => !!(u && u.block && (!u.block.until || Date.now() < u.block.until));
const expired = u => blocked(u) || !!(u.expires && new Date().toISOString().slice(0, 10) > u.expires);
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
function parseCookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
// sessionHours 0 = angemeldet bleiben (läuft erst nach 400 Tagen ohne Besuch ab, länger speichern Browser keine Cookies)
const STAY_MS = 400 * 864e5;
const idleMs = u => u.sessionHours === 0 ? STAY_MS : (u.sessionHours || 12) * 3600e3;
// Was die Programme von selbst abrufen, ist keine Nutzung und verlängert die Anmeldung nicht: das Mithören im Hintergrund,
// in den Programmen außerdem Seitenaufrufe, die Messenger-Verbindung und alles, was core.js ohne kürzliche Eingabe abruft
function passive(req) {
  if (/^\/api\/msg\/stream\?(.*&)?hintergrund=1(&|$)/.test(req.url)) return true;
  if (!/ Werkbank(Desktop|Android)\//.test(req.headers['user-agent'] || '')) return false;
  return req.headers['x-wb-ruhe'] === '1' || !req.url.startsWith('/api/') || req.url.startsWith('/api/msg/stream');
}
function getSession(req, res) {
  const tok = parseCookies(req).wb_s; if (!tok) return null; const key = sha(tok); const s = sessions[key]; if (!s) return null;
  const u = findUser(s.uid); const now = Date.now();
  if (!u || !u.active || expired(u) || now > s.exp || now - s.last > idleMs(u) || (u.sessionHours !== 0 && now - s.created > 30 * 864e5)) { delete sessions[key]; saveSessions(); closeStreams(key); return null; }
  if (now - s.last > 60000 && !passive(req)) { s.last = now; s.exp = now + idleMs(u); saveSessions(); if (res) setCookie(res, req, tok, idleMs(u) / 1000); } // Cookie mitverlängern
  req.wbUser = u.name;
  return { key, s, u };
}
function newSession(res, req, u) {
  const tok = crypto.randomBytes(32).toString('base64url'); const now = Date.now();
  const prev = parseCookies(req).wb_s; if (prev) { delete sessions[sha(prev)]; closeStreams(sha(prev)); } // alte Sitzung dieses Browsers ersetzen
  sessions[sha(tok)] = { id: crypto.randomBytes(6).toString('hex'), uid: u.id, created: now, last: now, exp: now + idleMs(u), ip: ipOf(req), ua: String(req.headers['user-agent'] || '').slice(0, 160) };
  saveSessions(); setCookie(res, req, tok, idleMs(u) / 1000);
}
// Setzt ein Cookie, ohne andere Cookies derselben Antwort zu verwerfen
function addCookie(res, c) { const name = c.slice(0, c.indexOf('=') + 1); res.setHeader('Set-Cookie', [...[].concat(res.getHeader('Set-Cookie') || []).filter(x => !x.startsWith(name)), c]); }
const setCookie = (res, req, tok, maxAge) => addCookie(res, `wb_s=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(maxAge)}${isHttps(req) ? '; Secure' : ''}`);
function killSessions(uid, exceptKey) { for (const [k, s] of Object.entries(sessions)) if (s.uid === uid && k !== exceptKey) { delete sessions[k]; closeStreams(k); } saveSessions(); }
setInterval(() => { const n = Date.now(); let ch = false; for (const [k, s] of Object.entries(sessions)) if (n > s.exp) { delete sessions[k]; closeStreams(k); ch = true; } if (ch) saveSessions(); }, 10 * 60e3);

// ---------- Brute-Force-Schutz (bleibt über Neustarts erhalten) ----------
// Drei Ebenen: Name+IP (5 Fehler → 15 Min), Konto über alle IPs (10 → 30 Min), IP über alle Konten (20 → 60 Min).
// Wiederholte Sperren verdoppeln die Dauer (bis 8×). Bekannte Geräte (Gerätecookie) sind von der Kontosperre ausgenommen,
// damit ein Angreifer dich nicht aussperren kann. Jede fehlgeschlagene Anmeldung wird zusätzlich künstlich verzögert.
const TRUST_PROXY = process.env.WB_TRUST_PROXY === '1';
// Eigener Eingang nur für Caddy. Er wird nie auf dem Host veröffentlicht, ist also aus dem Heimnetz nicht erreichbar.
// Nur hier zählen X-Forwarded-For und X-Forwarded-Proto. Auf 8080/8443 könnte sie jedes Gerät fälschen.
const PROXY_PORT = 8082;
const viaProxy = req => TRUST_PROXY && req.socket.localPort === PROXY_PORT;
const LOCK_FILE = path.join(DATA, 'lockouts.json');
let guard = readJSON(LOCK_FILE, {}); let guardT;
const saveGuard = () => { clearTimeout(guardT); guardT = setTimeout(() => writeJSON(LOCK_FILE, guard), 300); };
const RULES = { ipacct: [5, 15], acct: [10, 30], ip: [20, 60], reset: [5, 60], jf: [5, 15], amp: [5, 15] };
const isPrivateIp = ip => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80:|localhost$)/i.test(ip || '');
function ipOf(req) {
  const sock = (req.socket.remoteAddress || '').replace('::ffff:', '');
  if (viaProxy(req) && req.headers['x-forwarded-for']) { const l = String(req.headers['x-forwarded-for']).split(',').map(x => x.trim()).filter(Boolean); return (l[l.length - 1] || sock).replace('::ffff:', ''); }
  return sock;
}
const isHttps = req => !!req.socket.encrypted || (viaProxy(req) && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
function lockLeft(keys) { const now = Date.now(); let m = 0; for (const k of keys) { const g = guard[k]; if (g && g.until > now) m = Math.max(m, Math.ceil((g.until - now) / 60000)); } return m; }
function recordFail(kind, key) {
  const k = kind + ':' + key, now = Date.now(); let g = guard[k];
  if (!g || now - g.first > 3600e3) g = { n: 0, first: now, until: g ? g.until : 0, level: g ? g.level || 0 : 0 };
  g.n++; const [lim, min] = RULES[kind];
  if (g.n >= lim) { g.level = (g.level || 0) + 1; g.until = now + min * 60e3 * Math.min(8, 2 ** (g.level - 1)); g.n = 0; g.first = now; log('sperre-' + kind, key.split('|')[0], key.split('|')[1] || '', `${min * Math.min(8, 2 ** (g.level - 1))} Min`); }
  guard[k] = g; saveGuard();
}
const clearFails = (...keys) => { keys.forEach(k => delete guard[k]); saveGuard(); };
// Wie viele Fehlversuche bis zur nächsten Sperre bleiben und wie lange sie dann dauert (zählt wie recordFail)
function triesLeft(pairs) {
  const now = Date.now(); let best = null;
  for (const [kind, key] of pairs) { const g = guard[kind + ':' + key], [lim, min] = RULES[kind], left = lim - (g && now - g.first <= 3600e3 ? g.n : 0);
    if (!best || left < best.left) best = { left, min: min * Math.min(8, 2 ** ((g && g.level) || 0)) }; }
  return best;
}
const triesText = t => `${t.left === 1 ? 'Noch 1 Versuch' : `Noch ${t.left} Versuche`}, danach ist die Anmeldung ${t.min} Min. gesperrt.`;
const LOCK_HINT = 'Auch das richtige Passwort wird bis dahin abgelehnt. Ein Admin kann die Sperre sofort aufheben.';
const errLocked = (res, min, more = '') => err(res, 429, `Zu viele Fehlversuche. Bitte in ${min} Min. erneut versuchen.`, { retryMin: min, hint: (more ? more + ' ' : '') + LOCK_HINT });
// Längste laufende Sperre eines Namens in Millisekunden seit 1970 (0 = keine)
const userLock = name => { const now = Date.now(); return Math.max(0, ...Object.entries(guard).filter(([k, g]) => g.until > now && (k === 'acct:' + name || k === 'reset:' + name || k.startsWith('ipacct:' + name + '|'))).map(([, g]) => g.until)); };
// Sperren und Zähler eines Namens entfernen (neues Passwort durch den Admin, neu angelegtes Konto); meldet, ob eine Sperre lief
function clearUserLocks(name) {
  const keys = Object.keys(guard).filter(k => k === 'acct:' + name || k === 'reset:' + name || k.startsWith('ipacct:' + name + '|'));
  const active = keys.some(k => guard[k].until > Date.now()); if (keys.length) clearFails(...keys); return active;
}
setInterval(() => { const now = Date.now(); let ch = false; for (const [k, g] of Object.entries(guard)) if (g.until < now && now - g.first > 24 * 3600e3) { delete guard[k]; ch = true; } if (ch) saveGuard(); }, 3600e3);
const slow = () => new Promise(r => setTimeout(r, 600 + Math.random() * 600));
// Bekannte Geräte
const devOk = (req, u) => { const t = parseCookies(req).wb_d; return !!(t && u && (u.devices || []).some(d => d.h === sha(t) && d.exp > Date.now())); };
function rememberDevice(res, req, u) {
  if (devOk(req, u)) return; const t = crypto.randomBytes(24).toString('base64url');
  u.devices = [...(u.devices || []).filter(d => d.exp > Date.now()), { h: sha(t), exp: Date.now() + 365 * 864e5 }].slice(-10);
  addCookie(res, `wb_d=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${365 * 86400}${isHttps(req) ? '; Secure' : ''}`);
}
// Einfaches Tempolimit für nicht angemeldete Anfragen
const rate = new Map();
function rateOk(ip, limit = 40) { const now = Date.now(), r = rate.get(ip) || { n: 0, t: now }; if (now - r.t > 60e3) { r.n = 0; r.t = now; } r.n++; rate.set(ip, r); return r.n <= limit; }
setInterval(() => { const now = Date.now(); for (const [k, r] of rate) if (now - r.t > 120e3) rate.delete(k); }, 120e3);
// TOTP mit Schutz gegen Wiederverwendung + Wiederherstellungscodes
function totpUse(u, code) {
  if (!u.totp || !u.totp.secret) return false; const c = String(code || '').replace(/\s/g, ''); const s0 = Math.floor(Date.now() / 30000);
  for (const d of [-1, 0, 1]) if (totp(u.totp.secret, s0 + d) === c) { if ((u.totp.last || 0) >= s0 + d) return false; u.totp.last = s0 + d; return true; }
  return false;
}
function recoveryUse(u, code) { const h = sha(String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')); const i = (u.recovery || []).indexOf(h); if (i < 0) return false; u.recovery.splice(i, 1); return true; }
function newRecovery(u) { const codes = Array.from({ length: 10 }, () => b32enc(crypto.randomBytes(5)).slice(0, 8)); u.recovery = codes.map(c => sha(c)); return codes.map(c => c.slice(0, 4) + '-' + c.slice(4)); }
const secondFactor = (u, code) => totpUse(u, code) || recoveryUse(u, code);

// ---------- Sprache ----------
const L = require('./sprachen.js')(path.join(__dirname, 'i18n'));
// Eigene Wahl des Kontos, vor der Anmeldung die zuletzt in diesem Browser benutzte, sonst die Sprache der Website
const langOf = (req, u) => L.valid(u?.lang) || (!u && L.valid(parseCookies(req).wb_lang)) || L.valid(settings().lang) || 'de';

// ---------- HTTP-Helfer ----------
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Permitted-Cross-Domain-Policies': 'none',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.shopify.com https://www.themealdb.com; connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"
};
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SEC });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
// error = kurze Meldung, hint = genauere Erklärung darunter
const err = (res, code, msg, more) => send(res, code, { error: msg, ...more });
const readRaw = (req, limit = 4 * 1024 * 1024) => new Promise((ok, no) => { let size = 0; const ch = [];
  req.on('data', c => { size += c.length; if (size > limit) { no(new Error('Anfrage zu groß')); req.destroy(); } else ch.push(c); });
  req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no); });
const readBody = async (req, limit) => (await readRaw(req, limit)).toString('utf8');
const json = async req => { const b = await readBody(req); try { return b ? JSON.parse(b) : {}; } catch { throw new Error('Ungültiges JSON'); } };
const page = (res, code, title, text) => send(res, code, L.inject(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/base.css"><script src="/assets/design.js"></script><script src="/assets/core.js"></script><title>${title}</title></head><body><main class="wrap" style="padding-top:12vh;max-width:560px"><div class="label">${code}</div><h1 style="margin:8px 0 12px">${title}</h1><p class="mute">${text}</p><p style="margin-top:22px"><a class="btn primary" href="/">Zur Werkbank</a></p></main></body></html>`, res.wbLang), 'text/html; charset=utf-8');
const userDir = uid => path.join(DATA, 'u', uid);

// ---------- Protokoll: Zugriffe auf die Werkbank und Anmeldeversuche ----------
// Zugriffe: eine Datei pro Tag (JSON je Zeile), 14 Tage. Wird sie zu groß, bleibt der neueste Teil erhalten.
// Anmeldungen: eigene Datei, damit viele Zugriffe sie nicht verdrängen. Gespeichert werden nie Passwörter, Codes oder URL-Parameter.
const LOG_DIR = path.join(DATA, 'log'); fs.mkdirSync(LOG_DIR, { recursive: true });
const TRAFFIC_DAYS = 14, TRAFFIC_PART = 5 * 1024 * 1024, LOGIN_PART = 5 * 1024 * 1024;
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function sourceOf(req) {
  if (viaProxy(req)) return 'tunnel'; const ip = ipOf(req);
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return 'tailscale';
  return isPrivateIp(ip) ? 'heimnetz' : 'internet';
}
function appendLog(file, text, max) {
  try { try { if (fs.statSync(file).size > max) fs.renameSync(file, file + '.1'); } catch (e) { if (e.code !== 'ENOENT') throw e; } fs.appendFileSync(file, text); }
  catch (e) { console.error('Protokoll:', e.message); }
}
const readLog = file => [file + '.1', file].flatMap(f => { let t; try { t = fs.readFileSync(f, 'utf8'); } catch { return []; }
  return t.split('\n').flatMap(l => { if (!l) return []; try { return [JSON.parse(l)]; } catch { return []; } }); });
const trafficFile = day => path.join(LOG_DIR, `zugriffe-${day}.jsonl`);
let trafficBuf = [];
function flushTraffic() {
  if (!trafficBuf.length) return; const byDay = {};
  for (const e of trafficBuf) (byDay[dayKey(new Date(e.t))] ||= []).push(JSON.stringify(e) + '\n');
  trafficBuf = []; for (const [d, l] of Object.entries(byDay)) appendLog(trafficFile(d), l.join(''), TRAFFIC_PART);
}
const trafficDays = () => [...new Set(fs.readdirSync(LOG_DIR).map(f => (f.match(/^zugriffe-(\d{4}-\d\d-\d\d)\.jsonl/) || [])[1]).filter(Boolean))].sort().reverse();
function cleanTraffic() { const old = dayKey(new Date(Date.now() - (TRAFFIC_DAYS - 1) * 864e5));
  for (const f of fs.readdirSync(LOG_DIR)) { const m = f.match(/^zugriffe-(\d{4}-\d\d-\d\d)\.jsonl/); if (m && m[1] < old) fs.rmSync(path.join(LOG_DIR, f), { force: true }); } }
setInterval(flushTraffic, 2000); setInterval(cleanTraffic, 3600e3); cleanTraffic();
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { flushTraffic(); setTimeout(() => process.exit(0), 800); }); // 800 ms: offene Speichervorgänge abwarten
function trackRequest(req, res) {
  const t = Date.now(), sock = req.socket, sent = sock.bytesWritten || 0, ip = ipOf(req), s = sourceOf(req);
  res.once('close', () => {
    const p = String(req.url).split('?')[0].slice(0, 200);
    if (s !== 'tunnel' && ip === '127.0.0.1' && p === '/api/health') return; // Selbsttest des Containers
    if (p.startsWith('/api/protokoll') && res.statusCode < 400) return;       // das Protokoll protokolliert sich nicht selbst
    if ((p === '/api/cockpit' || p === '/api/system/strom' || p === '/api/auth/me')  && res.statusCode < 400) return; // die Anzeigen fragen alle paar Sekunden
    const head = req.method.length + req.url.length + 12 + req.rawHeaders.reduce((n, h) => n + h.length + 2, 0);
    trafficBuf.push({ t, ip, s, m: req.method, p, c: res.statusCode, ms: Date.now() - t, i: head + (req.complete ? +req.headers['content-length'] || 0 : 0),
      o: Math.max(0, (sock.bytesWritten || 0) - sent), u: req.wbUser || '' });
    if (trafficBuf.length > 500) flushTraffic();
  });
}
const LOGIN_FILE = path.join(LOG_DIR, 'anmeldungen.jsonl');
const LOGIN_OK = ['ok', 'setup', 'reset-ok'], LOGIN_WAIT = ['code-nötig'];
function loginLog(req, name, r, extra = {}) {
  appendLog(LOGIN_FILE, JSON.stringify({ t: Date.now(), name: String(name).slice(0, 40), r, ip: ipOf(req), s: sourceOf(req), ua: String(req.headers['user-agent'] || '').slice(0, 160), ...extra }) + '\n', LOGIN_PART);
}
// Einmalig: bisherige Anmeldungen aus dem Verwaltungs-Protokoll übernehmen
if (!fs.existsSync(LOGIN_FILE)) {
  const map = { login: 'ok', 'login-fehler': 'passwort', '2fa-fehler': 'code-falsch', 'login-gesperrt': 'gesperrt', 'login-deaktiviert': 'deaktiviert', 'login-abgelaufen': 'abgelaufen',
    setup: 'setup', 'setup-blockiert': 'setup-blockiert', 'reset-fehler': 'reset-fehler', 'passwort-selbst-zurückgesetzt': 'reset-ok' };
  appendLog(LOGIN_FILE, audit.filter(a => Object.hasOwn(map, a.ev)).map(a => JSON.stringify({ t: Date.parse(a.t), name: a.user, r: map[a.ev], ip: a.ip, s: '', ua: '' }) + '\n').join(''), LOGIN_PART);
}

// ---------- RSS ----------
const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&(bdquo|ldquo|rdquo);/g, '"').replace(/&(ndash|mdash);/g, '–').replace(/&hellip;/g, '…')
  .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff))).replace(/&#(\d{1,7});/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? decode(m[1]) : ''; };
function parseFeed(xml, source) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.slice(0, 80).map(b => { let link = tag(b, 'link'); if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/i); link = m ? m[1] : ''; }
    const t = Date.parse(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    return { title: tag(b, 'title').slice(0, 300), link: /^https?:\/\//.test(link) ? link.slice(0, 1000) : '', summary: (tag(b, 'description') || tag(b, 'summary') || tag(b, 'content')).replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 700), date: isNaN(t) ? null : new Date(t).toISOString(), source }; });
}
const dnsP = require('dns').promises;
async function publicHost(url) { const h = new URL(url).hostname.replace(/^\[|\]$/g, ''); const addrs = net.isIP(h) ? [h] : (await dnsP.lookup(h, { all: true })).map(a => a.address);
  if (!addrs.length || addrs.some(a => isPrivateIp(a.replace('::ffff:', '')) || a === '0.0.0.0')) throw new Error('Interne Adressen sind für Feeds gesperrt'); }
async function fetchFeed(url, name) {
  if (!/^https?:\/\//i.test(url)) throw new Error('nur http/https');
  await publicHost(url);
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 12000);
  try { let r = await fetch(url, { signal: ctrl.signal, redirect: 'manual', headers: { 'User-Agent': 'Werkbank/1.0 (+RSS)' } });
    for (let i = 0; i < 3 && r.status >= 300 && r.status < 400 && r.headers.get('location'); i++) { const nu = new URL(r.headers.get('location'), url).href; await publicHost(nu); r = await fetch(nu, { signal: ctrl.signal, redirect: 'manual', headers: { 'User-Agent': 'Werkbank/1.0 (+RSS)' } }); }
    // Zeichensatz aus Kopfzeile oder XML-Angabe, sonst gehen Umlaute kaputt
    const raw = Buffer.from(await r.arrayBuffer()).subarray(0, 3e6);
    const cs = (/charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') || '') || /^[^>]*encoding=["']([\w-]+)/i.exec(raw.subarray(0, 200).toString('latin1')) || [])[1] || 'utf-8';
    let xml; try { xml = new TextDecoder(cs).decode(raw); } catch { xml = raw.toString('utf8'); }
    return parseFeed(xml, name || new URL(url).hostname); }
  finally { clearTimeout(to); }
}
const isoWeek = d => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return `${x.getUTCFullYear()}-W${String(Math.ceil(((x - y) / 864e5 + 1) / 7)).padStart(2, '0')}`; };
const bericht = require('./bericht.js');
const poolFile = id => path.join(userDir(id), 'news', 'pool.json');
const feedsOf = cfg => (Array.isArray(cfg.feeds) ? cfg.feeds : []).filter(f => f && typeof f.url === 'string').slice(0, 30);
const reportOpts = cfg => ({ keywords: Array.isArray(cfg.keywords) ? cfg.keywords : [], only: cfg.only === true, count: [5, 7, 10].includes(cfg.count) ? cfg.count : 7 });
// Holt die Quellen ab und legt alles zum Bestand der letzten sieben Tage
async function collectNews(id, cfg, cache) {
  const fresh = [], errors = [], feeds = feedsOf(cfg);
  await Promise.all(feeds.map(async f => { try { const k = f.url + '\n' + (f.name || ''); const p = cache?.get(k) || fetchFeed(f.url, f.name); cache?.set(k, p); fresh.push(...(await p).map(i => ({ ...i, feed: f.url }))); } catch { errors.push(f.name || f.url); } }));
  const urls = new Set(feeds.map(f => f.url));
  const pool = bericht.mergePool(readJSON(poolFile(id), []).filter(i => urls.has(i.feed)), fresh);
  writeJSON(poolFile(id), pool);
  return { pool, errors };
}
async function buildReport(id, cfg) {
  const { pool, errors } = await collectNews(id, cfg), o = reportOpts(cfg);
  return { v: 2, week: isoWeek(new Date()), created: new Date().toISOString(), keywords: o.keywords, only: o.only, errors, ...bericht.summarize(pool, o) };
}
// Ein Bericht in der Sprache der Person: schon Übersetztes sofort, der Rest folgt im Hintergrund. Gespeichert bleibt das Original
function reportIn(r, lang) {
  if (!Array.isArray(r?.events)) return r;
  const events = r.events.map(e => ({ ...e, links: (e.links || []).map(l => ({ ...l })) }));
  const bySource = new Map();
  for (const e of events) { for (const l of e.links) bySource.set(l.source, (bySource.get(l.source) || '') + ' ' + l.title);
    if (e.sources?.length === 1) bySource.set(e.sources[0], (bySource.get(e.sources[0]) || '') + ' ' + e.title + ' ' + (e.text || '')); }
  for (const [name, text] of bySource) bySource.set(name, translator.guess(text));
  const todo = [], add = (obj, key, source) => { if (obj[key] && (bySource.get(source) || translator.guess(obj[key])) !== lang) todo.push([obj, key]); };
  const sourceOf = e => e.links.find(l => l.title === e.title)?.source ?? e.sources?.[0];
  for (const e of events) { add(e, 'title', sourceOf(e)); add(e, 'text', sourceOf(e)); }
  for (const e of events) for (const l of e.links) add(l, 'title', l.source);
  if (!todo.length) return r;
  const t = translator.get(todo.map(([o, k]) => o[k]), lang, 'news');
  todo.forEach(([o, k], i) => { o[k] = t.out[i]; });
  return { ...r, events, uebersetzung: { offen: t.offen, fehler: t.fehler } };
}
let reporting = false;
async function autoReports() {
  if (reporting) return; reporting = true;
  try { const now = new Date(), cache = new Map(), early = now.getDay() === 1 && now.getHours() < 7;
    for (const u of users) { if (!u.active || !canApp(u, 'wochenbericht')) continue;
      const cfg = readJSON(path.join(userDir(u.id), 'wochenbericht.json'), null); if (!cfg || !cfg.auto || !feedsOf(cfg).length) continue;
      const f = path.join(userDir(u.id), 'reports', isoWeek(now) + '.json');
      try { if (early || fs.existsSync(f)) await collectNews(u.id, cfg, cache); else { const r = await buildReport(u.id, cfg); writeJSON(f, r); console.log('Wochenbericht', u.name, isoWeek(now)); reportIn(r, langOf(null, u)); } } catch (e) { console.error('Wochenbericht', e.message); } } }
  finally { reporting = false; }
}
setInterval(autoReports, 3600e3); setTimeout(autoReports, 20000);


// ---------- Outfits der Woche ----------
// Jeden Montag (neue Kalenderwoche) 6 Outfits aus ECHTEN Produkten von Streetwear-Shops (öffentliche Shopify-Produktlisten).
// Jedes Teil: Original-Produktfoto + exakter Name + Preis + Direktlink zum Produkt. Gemischt Schwarz-Weiß und Schwarz-Rot,
// oben slim/fitted, unten baggy/wide/loose. Bilder werden direkt vom Shop-CDN geladen, es liegen keine Bilddateien lokal.
const OUT_DIR = path.join(DATA, 'outfits');
const STORES = [
  { id: 'asphaltgold', name: 'Asphaltgold', url: 'https://www.asphaltgold.com', cur: 'EUR', pages: 8 },
  { id: 'mnml', name: 'mnml', url: 'https://mnml.la', cur: 'USD', pages: 5 },
  { id: 'pegador', name: 'Pegador', url: 'https://www.pegador.com', cur: 'EUR', pages: 5 },
  { id: 'represent', name: 'Represent', url: 'https://representclo.com', cur: 'GBP', pages: 4 }
];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
let outfitStatus = { last: null, error: null, stores: {} };
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
async function getJSON(url) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 20000);
  try { const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA, Accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(to); }
}
const WOMEN = /\b(women|womens|wmns|damen|female|ladies|girls|kids|kinder|junior|bra|corset|skirt|dress|leggings|bikini)\b|\| women/i;
const COLORS = [['red', /\b(red|rot|rote[nrs]?|burgundy|bordeaux|cherry|crimson|maroon|scarlet|ruby|wine|varsity red|university red|fire red)\b/i],
  ['white', /\b(white|weiß|weiss|off[- ]?white|cream|ivory|chalk|sail|summit white|cloud white)\b/i],
  ['black', /\b(black|schwarz|jet black|washed black|onyx|anthracite|core black|triple black|tnf black)\b/i]];
const BAD_COLOR = /\b(blue|navy|green|olive|khaki|beige|brown|tan|pink|purple|lilac|yellow|orange|grey|gray|grau|silver|gold|camo|denim blue|indigo|teal|mint|sand|stone|taupe|mocha|espresso|light wash|mid wash|blau|grün|braun|rosa)\b/i;
function colorsOf(t) { return COLORS.filter(([, re]) => re.test(t)).map(([c]) => c); }
function slotOf(p) {
  const t = `${p.title} ${p.product_type} ${(p.tags || []).join(' ')}`;
  if (WOMEN.test(t)) return null;
  const title = p.title;
  if (/sneaker|shoe|schuh|footwear|trainer|runner|dunk|jordan|air force|samba|gazelle|campus|new balance|asics|vans|converse/i.test(`${p.product_type} ${title}`) && !/sock|lace|cleaner|bag|shirt|hoodie|cap/i.test(title)) return 'shoes';
  if (/\b(baggy|wide|loose|relaxed|parachute|balloon|carpenter|double knee|skate pant)\b/i.test(title) && /pant|jean|denim|trouser|cargo|sweatpant|jogger|bottom|hose/i.test(t) && !/short/i.test(title)) return 'pants';
  if (/\b(slim|fitted|muscle|rib|ribbed|ripp|tank|compression|tight|baby tee|athletic fit)\b/i.test(title) && /tee|t-shirt|shirt|top|longsleeve|long sleeve|tank|polo|knit|sweater/i.test(t) && !/oversized|hoodie|short/i.test(title)) return 'top';
  if (/\b(t-shirt|tee|longsleeve|long sleeve|l\/s tee|tank top|henley)\b/i.test(title) && !/oversized|boxy|heavy|hoodie|short|sweat/i.test(title)) return 'top2';
  if (/jacket|bomber|varsity|leather|coach|puffer|vest|weste|jacke|overshirt|windbreaker|track top/i.test(title) && !/vest top/i.test(title)) return 'outer';
  if (/beanie|cap\b|chain|necklace|crossbody|shoulder bag|belt|gürtel|bandana/i.test(title)) return 'acc';
  return null;
}
async function loadCatalog() {
  const items = []; outfitStatus.stores = {};
  await Promise.all(STORES.map(async st => {
    let n = 0;
    try {
      for (let pg = 1; pg <= st.pages; pg++) {
        const j = await getJSON(`${st.url}/products.json?limit=250&page=${pg}`); const ps = j.products || []; if (!ps.length) break;
        for (const p of ps) {
          const slot = slotOf(p); if (!slot) continue;
          const t = `${p.title} ${(p.options || []).map(o => (o.values || []).join(' ')).join(' ')}`;
          const cols = colorsOf(p.title); if (!cols.length || BAD_COLOR.test(p.title)) continue;
          const v = (p.variants || []).filter(x => x.available); if (!v.length || !p.images || !p.images[0]) continue;
          items.push({ store: st.id, storeName: st.name, slot, colors: cols, title: p.title, type: p.product_type || '', vendor: p.vendor || '',
            url: `${st.url}/products/${p.handle}`, img: p.images[0].src.replace(/^http:/, 'https:'), price: Math.min(...v.map(x => +x.price || 0)), cur: st.cur,
            sizes: [...new Set(v.map(x => x.option1).filter(Boolean))].slice(0, 12) });
          n++;
        }
      }
      outfitStatus.stores[st.id] = { ok: true, items: n };
    } catch (e) { outfitStatus.stores[st.id] = { ok: false, error: e.message, items: n }; }
  }));
  return items;
}
const SLOT_DE = { top: 'Oberteil (slim)', top2: 'Oberteil', outer: 'Jacke', pants: 'Hose (baggy)', shoes: 'Schuhe', acc: 'Accessoire' };
const NAMES = { bw: ['Mono Noir', 'Ink & Chalk', 'Contrast Mode', 'Paper & Coal', 'Night Shift', 'Static'], br: ['Red Signal', 'Night Ember', 'Black Cherry', 'Redline', 'Crimson Shift', 'Heat Map'] };
function assemble(cat, pal, used) {
  const okCol = it => pal === 'bw' ? it.colors.every(c => c !== 'red') : it.colors.some(c => c === 'red' || c === 'black');
  const pool = slot => shuffle(cat.filter(it => it.slot === slot && !used.has(it.url) && okCol(it)));
  for (let tries = 0; tries < 60; tries++) {
    const top = pool('top')[0] || pool('top2')[0], pants = pool('pants')[0], shoes = pool('shoes')[0];
    if (!top || !pants || !shoes) return null;
    const pieces = [top];
    const outer = Math.random() < .45 ? pool('outer')[0] : null; if (outer) pieces.push(outer);
    pieces.push(pants, shoes);
    const acc = Math.random() < .5 ? pool('acc')[0] : null; if (acc) pieces.push(acc);
    const reds = pieces.filter(p => p.colors.includes('red')).length;
    const whites = pieces.filter(p => p.colors.includes('white')).length;
    if (pal === 'br' && (reds < 1 || reds > 2)) continue;
    if (pal === 'bw' && whites < 1 && Math.random() < .7) continue; // meist echter Kontrast
    pieces.forEach(p => used.add(p.url));
    return pieces;
  }
  return null;
}
let outfitBuild = null;
function buildOutfits(force) {
  if (outfitBuild) return outfitBuild;
  outfitBuild = (async () => {
    const week = isoWeek(new Date()), dir = path.join(OUT_DIR, week);
    const cur = readJSON(path.join(dir, 'week.json'), null);
    if (!force && cur && cur.v === 2 && (cur.outfits.length >= 6 || Date.now() - Date.parse(cur.created) < 25 * 60e3)) return;
    const cat = await loadCatalog();
    const used = new Set(), names = new Set(), outfits = [];
    for (const pal of shuffle(['bw', 'bw', 'bw', 'br', 'br', 'br'])) {
      const pieces = assemble(cat, pal, used); if (!pieces) continue;
      const name = shuffle(NAMES[pal]).find(n => !names.has(n)); names.add(name);
      outfits.push({ id: crypto.randomBytes(5).toString('hex'), name, palette: pal,
        pieces: pieces.map(p => ({ slot: p.slot, kind: SLOT_DE[p.slot], title: p.title, vendor: p.vendor, store: p.storeName, url: p.url, img: p.img, price: p.price, cur: p.cur, sizes: p.sizes, colors: p.colors })) });
    }
    outfitStatus = { ...outfitStatus, last: new Date().toISOString(), error: outfits.length ? null : 'Keine passenden Produkte gefunden (Internet im Container?)', catalog: cat.length,
      bySlot: cat.reduce((o, i) => (o[i.slot] = (o[i.slot] || 0) + 1, o), {}) };
    fs.mkdirSync(dir, { recursive: true });
    writeJSON(path.join(dir, 'week.json'), { v: 2, week, created: new Date().toISOString(), outfits });
    for (const f of fs.readdirSync(OUT_DIR)) if (f !== week) fs.rmSync(path.join(OUT_DIR, f), { recursive: true, force: true }); // alte Wochen weg
    for (const f of fs.readdirSync(dir)) if (f !== 'week.json') fs.rmSync(path.join(dir, f), { force: true });                  // keine Altdateien
    console.log('Outfits', week, ':', outfits.length, 'Looks aus', cat.length, 'Produkten');
  })().catch(e => { outfitStatus.error = e.message; console.error('Outfits:', e.message); }).finally(() => { outfitBuild = null; });
  return outfitBuild;
}
setInterval(() => buildOutfits(false), 30 * 60e3); setTimeout(() => buildOutfits(false), 8000);


// ---------- Technik: Einstellungen, Pi-hole, Dienste-Monitor, System ----------
const SETTINGS = path.join(DATA, 'settings.json');
const settings = () => readJSON(SETTINGS, {});
const saveSettings = st => writeJSON(SETTINGS, st);
// HTTP(S)-Anfrage mit optional ungeprüftem Zertifikat (Pi-hole/Router nutzen oft selbst signierte)
function req(url, { method = 'GET', headers = {}, body = null, timeout = 8000, insecure = true } = {}) {
  return new Promise((ok, no) => {
    let u; try { u = new URL(url); } catch { return no(new Error('Ungültige Adresse')); }
    const mod = u.protocol === 'https:' ? https : http; const t0 = Date.now();
    const r = mod.request(u, { method, headers: { 'User-Agent': 'Werkbank/1.0', ...headers }, rejectUnauthorized: !insecure, timeout }, res => {
      const ch = []; let size = 0;
      res.on('data', c => { size += c.length; if (size < 3e6) ch.push(c); });
      res.on('end', () => ok({ status: res.statusCode, ms: Date.now() - t0, text: Buffer.concat(ch).toString('utf8'), headers: res.headers }));
    });
    r.on('timeout', () => r.destroy(new Error('Zeitüberschreitung'))); r.on('error', no);
    if (body) r.write(body); r.end();
  });
}
// --- Pi-hole (v6 mit Sitzung, v5 mit API-Token) ---
let phCache = { t: 0, data: null }, phSid = null;
async function piholeStatus(force) {
  const c = settings().pihole; if (!c || !c.url) return { configured: false };
  if (!force && phCache.data && Date.now() - phCache.t < 30000) return phCache.data;
  const base = c.url.replace(/\/+$/, '').replace(/\/admin$/, '');
  let out;
  try {
    const v6 = async (pth) => {
      const get = () => req(`${base}/api${pth}`, { headers: phSid ? { 'X-FTL-SID': phSid } : {} });
      let r = await get();
      if (r.status === 401) {
        const a = await req(`${base}/api/auth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: c.password || '' }) });
        const j = JSON.parse(a.text || '{}'); if (!j.session || !j.session.valid) throw new Error('Pi-hole: Passwort falsch'); phSid = j.session.sid; r = await get();
      }
      if (r.status !== 200) throw new Error('Pi-hole antwortet mit ' + r.status); return JSON.parse(r.text);
    };
    let v = 6, sum, msgs = [], blocking, ver = null;
    try { sum = await v6('/stats/summary'); }
    catch (e) { if (/Passwort/.test(e.message)) throw e; v = 5; }
    if (v === 6) {
      try { msgs = ((await v6('/info/messages')).messages || []).map(m => ({ id: m.id, type: m.type, text: m.plain || m.html || '', time: m.timestamp ? new Date(m.timestamp * 1000).toISOString() : null })); } catch {}
      try { blocking = (await v6('/dns/blocking')).blocking; } catch {}
      try { const vv = await v6('/info/version'); ver = vv.version && vv.version.core && vv.version.core.local ? vv.version.core.local.version : null; } catch {}
      out = { configured: true, ok: true, version: 6, ver, blocking, total: sum.queries.total, blocked: sum.queries.blocked, percent: sum.queries.percent_blocked,
        domains: sum.gravity.domains_being_blocked, gravityUpdated: sum.gravity.last_update ? new Date(sum.gravity.last_update * 1000).toISOString() : null, clients: sum.clients.active, messages: msgs };
    } else {
      const r = await req(`${base}/admin/api.php?summaryRaw&auth=${encodeURIComponent(c.password || '')}`); const j = JSON.parse(r.text || '{}');
      if (!j.dns_queries_today && j.dns_queries_today !== 0) throw new Error('Pi-hole nicht erkannt (Adresse oder API-Token prüfen)');
      out = { configured: true, ok: true, version: 5, blocking: j.status, total: j.dns_queries_today, blocked: j.ads_blocked_today, percent: +j.ads_percentage_today,
        domains: j.domains_being_blocked, gravityUpdated: j.gravity_last_updated && j.gravity_last_updated.absolute ? new Date(j.gravity_last_updated.absolute * 1000).toISOString() : null, clients: j.unique_clients, messages: [] };
    }
    const age = out.gravityUpdated ? (Date.now() - Date.parse(out.gravityUpdated)) / 864e5 : null;
    out.warnings = [...out.messages.map(m => m.text), ...(out.blocking && out.blocking !== 'enabled' ? ['Werbeblocker ist ausgeschaltet'] : []), ...(age > 14 ? [`Blocklisten seit ${Math.floor(age)} Tagen nicht aktualisiert`] : [])];
  } catch (e) { out = { configured: true, ok: false, error: e.message, warnings: ['Pi-hole nicht erreichbar: ' + e.message] }; }
  out.url = base; phCache = { t: Date.now(), data: out }; return out;
}
async function piholeBlocking(enable, seconds) {
  const c = settings().pihole; const base = c.url.replace(/\/+$/, '').replace(/\/admin$/, '');
  if (!phSid) await piholeStatus(true);
  const r = await req(`${base}/api/dns/blocking`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(phSid ? { 'X-FTL-SID': phSid } : {}) }, body: JSON.stringify({ blocking: enable, timer: seconds || null }) });
  if (r.status !== 200) throw new Error('Umschalten nicht möglich (nur Pi-hole v6)'); phCache.t = 0; return JSON.parse(r.text);
}
// --- Dienste-Monitor ---
const MON_STATE = path.join(DATA, 'monitor-state.json');
let monState = readJSON(MON_STATE, {});
const monTargets = () => (settings().monitor || {}).targets || [];
function tcpCheck(host, port, timeout = 5000) { return new Promise(ok => { const t0 = Date.now(); const s = net.connect({ host, port, timeout });
  s.on('connect', () => { s.destroy(); ok({ up: true, ms: Date.now() - t0 }); }); s.on('timeout', () => { s.destroy(); ok({ up: false, error: 'Zeitüberschreitung' }); }); s.on('error', e => ok({ up: false, error: e.code || e.message })); }); }
function tlsCheck(host, port = 443) { return new Promise(ok => { const t0 = Date.now(); const s = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout: 6000 }, () => {
  const c = s.getPeerCertificate(); s.end(); const days = c && c.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 864e5) : null;
  ok({ up: true, ms: Date.now() - t0, days, issuer: c && c.issuer ? (c.issuer.O || c.issuer.CN) : '', authorized: s.authorized }); });
  s.on('timeout', () => { s.destroy(); ok({ up: false, error: 'Zeitüberschreitung' }); }); s.on('error', e => ok({ up: false, error: e.code || e.message })); }); }
async function checkTarget(t) {
  try {
    if (t.type === 'http') { const r = await req(t.target, { timeout: 8000 }); return { up: r.status < 400 || r.status === 401 || r.status === 403, ms: r.ms, code: r.status }; }
    const [host, port] = t.target.split(':');
    if (t.type === 'tcp') return await tcpCheck(host, +port || 80);
    if (t.type === 'tls') { const r = await tlsCheck(host, +port || 443); if (r.up && r.days != null && r.days < (t.warnDays || 14)) r.warn = `Zertifikat läuft in ${r.days} Tagen ab`; return r; }
  } catch (e) { return { up: false, error: e.message }; }
  return { up: false, error: 'Unbekannter Typ' };
}
let monRunning = false;
async function runMonitor() {
  if (monRunning) return; monRunning = true;
  try {
    const ts = monTargets(), now = Date.now();
    await Promise.all(ts.map(async t => { const r = await checkTarget(t); const st = monState[t.id] || { hist: [], since: now, up: null };
      if (st.up !== r.up) st.since = now; Object.assign(st, { up: r.up, ms: r.ms, error: r.error || null, code: r.code, days: r.days, warn: r.warn || null, issuer: r.issuer, last: now });
      st.hist.push(r.up ? (r.ms || 1) : -1); st.hist = st.hist.slice(-90); monState[t.id] = st; }));
    for (const k of Object.keys(monState)) if (!ts.some(t => t.id === k)) delete monState[k];
    writeJSON(MON_STATE, monState);
  } finally { monRunning = false; }
}
setInterval(runMonitor, 60e3); setTimeout(runMonitor, 5000);
// --- System ---
// Stromverbrauch vom eigenen Strom-Dashboard (~/docker/strom). Nur die Werkbank fragt dort an, der Browser bekommt nur die Wattzahl.
const STROM_URL = (process.env.WB_STROM_URL || '').replace(/\/+$/, '');
async function stromNow() {
  if (!STROM_URL) return { on: false };
  const out = { on: true, port: +new URL(STROM_URL).port || 80, watt: null };
  try { const d = await (await fetch(STROM_URL + '/api/power', { redirect: 'error', signal: AbortSignal.timeout(2000) })).json();
    if (Number.isFinite(d.power_watt) && d.power_watt >= 0) out.watt = d.power_watt; } catch {}
  return out;
}
function dirSize(d) { let n = 0; try { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); n += f.isDirectory() ? dirSize(p) : fs.statSync(p).size; } } catch {} return n; }
let cpuPrev = os.cpus();
function cpuPct() { const cur = os.cpus(); let idle = 0, tot = 0; cur.forEach((c, i) => { const p = cpuPrev[i] || c; for (const k in c.times) tot += c.times[k] - p.times[k]; idle += c.times.idle - p.times.idle; }); cpuPrev = cur; return tot ? Math.round((1 - idle / tot) * 100) : 0; }
const sysHist = []; setInterval(() => { sysHist.push({ t: Date.now(), cpu: cpuPct(), mem: Math.round((1 - os.freemem() / os.totalmem()) * 100) }); if (sysHist.length > 120) sysHist.shift(); }, 30e3);
// Zusätzliche Laufwerke des Servers (unter /mnt oder /media eingehängt), gemeldet vom Sammler
const extraDrives = sys => (sys.disks || []).filter(d => /^\/(mnt|media)\//.test(d.mount))
  .map(d => ({ mount: d.mount, name: path.basename(d.mount).toUpperCase(), total: d.total, free: d.free, percent: d.percent }));
function systemInfo() {
  let disk = null; try { const st = fs.statfsSync(DATA); disk = { total: st.blocks * st.bsize, free: st.bavail * st.bsize }; } catch {}
  const mem = { total: os.totalmem(), free: os.freemem() };
  const warnings = [];
  if (disk && disk.free / disk.total < .1) warnings.push('Speicherplatz fast voll');
  if (mem.free / mem.total < .08) warnings.push('Arbeitsspeicher fast voll');
  const drives = extraDrives(hostData('system', 10));
  for (const d of drives) if (d.free / d.total < .1) warnings.push(`Platte ${d.name} läuft voll`);
  return { drives, host: os.hostname(), platform: `${os.type()} ${os.release()}`, cpus: os.cpus().length, cpuModel: (os.cpus()[0] || {}).model, load: os.loadavg(),
    uptime: os.uptime(), appUptime: process.uptime(), node: process.version, mem, disk, dataSize: dirSize(DATA), users: users.length,
    sessions: Object.keys(sessions).length, hist: sysHist, warnings, started: new Date(Date.now() - process.uptime() * 1000).toISOString() };
}

// ---------- Messenger ----------
const streams = new Map(); // uid -> Set({res, key})
const convFile = (a, b) => path.join(DATA, 'msg/conv', [a, b].sort().join('__') + '.json');
function push(uid, ev) { for (const c of streams.get(uid) || []) c.res.write(`data: ${JSON.stringify(ev)}\n\n`); }
function pushAll(ev) { for (const uid of streams.keys()) push(uid, ev); }
function closeStreams(key) { jf?.cutSession(key); for (const [uid, set] of streams) for (const c of set) if (c.key === key) { c.res.end(); set.delete(c); presence(uid); } }
setInterval(() => { for (const set of streams.values()) for (const c of set) c.res.write(': ping\n\n'); }, 25000);
const b64ok = (s, max) => typeof s === 'string' && s.length <= max && /^[A-Za-z0-9+/=]*$/.test(s);

// ---------- Router ----------
const routes = [];
const on = (method, re, fn, opt = {}) => routes.push({ method, re, fn, ...opt });

on('GET', /^\/api\/health$/, (q, res) => { const ss = getSession(q.req, res);
  send(res, 200, ss && ss.u.admin && !locked(ss.u) ? { ok: true, outfits: { last: outfitStatus.last, error: outfitStatus.error, catalog: outfitStatus.catalog, bySlot: outfitStatus.bySlot, stores: outfitStatus.stores } } : { ok: true }); }, { open: true });
on('GET', /^\/api\/auth\/state$/, (q, res) => send(res, 200, { setup: users.length === 0, owner: users.length ? undefined : OWNER, lang: L.valid(settings().lang) || 'de' }), { open: true });

on('POST', /^\/api\/auth\/setup$/, async (q, res) => {
  if (users.length) return err(res, 403, 'Bereits eingerichtet');
  // Ersteinrichtung nur aus dem eigenen Netz, nie aus dem Internet
  if (viaProxy(q.req) || (!isPrivateIp(ipOf(q.req)) && process.env.WB_ALLOW_REMOTE_SETUP !== '1')) { log('setup-blockiert', OWNER, ipOf(q.req)); loginLog(q.req, OWNER, 'setup-blockiert'); return err(res, 403, 'Die Ersteinrichtung geht nur aus dem eigenen Netz'); }
  const b = await json(q.req); const pe = pwPolicy(b.pass, OWNER); if (pe) return err(res, 400, pe);
  if (L.valid(b.lang)) saveSettings({ ...settings(), lang: b.lang }); // bei der Einrichtung gewählte Sprache der Website
  const u = { id: crypto.randomBytes(8).toString('hex'), name: OWNER, pwAt: new Date().toISOString(), pwBy: OWNER, hash: await hashPw(b.pass), admin: true, owner: true, apps: [...APPS], active: true, mustChange: false, sessionHours: 0, created: new Date().toISOString() };
  users.push(u); rememberDevice(res, q.req, u); saveUsers(); log('setup', u.name, ipOf(q.req)); loginLog(q.req, u.name, 'setup'); newSession(res, q.req, u); send(res, 200, { ok: true });
}, { open: true });

on('POST', /^\/api\/auth\/login$/, async (q, res) => {
  const b = await json(q.req); const name = String(b.name || '').trim().toLowerCase().slice(0, 40); const ip = ipOf(q.req);
  const u = users.find(x => x.name === name); const known = devOk(q.req, u);
  const lk = lockLeft(['ipacct:' + name + '|' + ip, 'ip:' + ip, ...(known ? [] : ['acct:' + name])]);
  if (lk) { await slow(); log('login-gesperrt', name, ip); loginLog(q.req, name, 'gesperrt'); return errLocked(res, lk); }
  const ok = await matchPw(String(b.pass || ''), u && u.hash);
  const failNow = async (msg, ev) => { recordFail('ipacct', name + '|' + ip); recordFail('acct', name); recordFail('ip', ip); log(ev, name, ip); loginLog(q.req, name, ev === '2fa-fehler' ? 'code-falsch' : 'passwort', u ? {} : { unbekannt: true });
    // Zählt für bekannte und unbekannte Namen gleich, verrät also nicht, ob es das Konto gibt
    const keys = [['ipacct', name + '|' + ip], ...(known ? [] : [['acct', name]]), ['ip', ip]]; const now = lockLeft(keys.map(k => k.join(':'))); await slow();
    const help = ev === '2fa-fehler' ? 'Nimm den aktuellen 6-stelligen Code aus der App. Jeder Code gilt nur einmal, warte notfalls auf den nächsten. Stimmt die Uhrzeit am Handy? Ein Wiederherstellungscode geht auch.'
      : 'Achte auf Groß- und Kleinschreibung. Beim erzeugten Einmalpasswort sind die Bindestriche egal. Wurde dein Passwort gerade neu gesetzt, lösche ein vom Browser vorausgefülltes altes.';
    return now ? err(res, 401, msg, { retryMin: now, hint: `Das war ein Versuch zu viel: Die Anmeldung ist jetzt ${now} Min. gesperrt. ${LOCK_HINT}` }) : err(res, 401, msg, { hint: help + ' ' + triesText(triesLeft(keys)) }); };
  if (!u || !ok) return failNow('Name oder Passwort falsch', 'login-fehler');
  if (!u.active) { log('login-deaktiviert', name, ip); loginLog(q.req, name, 'deaktiviert'); return err(res, 403, 'Dieser Zugang ist deaktiviert', { hint: 'Name und Passwort stimmen. Bitte einen Admin, den Zugang wieder zu aktivieren.' }); }
  if (blocked(u)) { log('login-gesperrt-admin', name, ip); loginLog(q.req, name, 'blockiert'); return err(res, 403, 'Dein Zugang ist gesperrt', { hint: 'Name und Passwort stimmen. Ein Admin hat deinen Zugang ' + (u.block.until ? 'bis ' + new Date(u.block.until).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' Uhr ' : '') + 'gesperrt. Frag bei ihm nach.' }); }
  if (expired(u)) { log('login-abgelaufen', name, ip); loginLog(q.req, name, 'abgelaufen'); return err(res, 403, 'Dieser Zugang ist abgelaufen', { hint: 'Name und Passwort stimmen. Bitte einen Admin, das Ablaufdatum zu verlängern.' }); }
  if (u.totp && u.totp.enabled) { if (!b.code) { loginLog(q.req, name, 'code-nötig'); return send(res, 200, { need2fa: true }); } if (!secondFactor(u, b.code)) return failNow('Code falsch', '2fa-fehler'); }
  clearFails('ipacct:' + name + '|' + ip); if (!known) log('login-neues-gerät', name, ip, String(q.req.headers['user-agent'] || '').slice(0, 80));
  u.lastLogin = new Date().toISOString(); rememberDevice(res, q.req, u); saveUsers(); log('login', name, ip); loginLog(q.req, name, 'ok', known ? {} : { neu: true });
  newSession(res, q.req, u); send(res, 200, { ok: true, mustChange: !!u.mustChange, setup2fa: setup2fa(u), recoveryLeft: u.totp && u.totp.enabled ? (u.recovery || []).length : null });
}, { open: true });

// Passwort vergessen: nur mit zweitem Faktor (Authenticator-Code oder Wiederherstellungscode)
on('POST', /^\/api\/auth\/reset$/, async (q, res) => {
  const b = await json(q.req); const name = String(b.name || '').trim().toLowerCase().slice(0, 40); const ip = ipOf(q.req);
  const lk = lockLeft(['reset:' + name, 'reset:' + ip, 'ip:' + ip]); if (lk) { await slow(); loginLog(q.req, name, 'gesperrt'); return err(res, 429, `Zu viele Versuche. Bitte in ${lk} Min. erneut versuchen.`, { retryMin: lk, hint: 'Ein Admin kann die Sperre aufheben oder dir ein neues Passwort setzen.' }); }
  const u = users.find(x => x.name === name);
  if (!u || !u.active || expired(u) || !(u.totp && u.totp.enabled) || !secondFactor(u, b.code)) {
    recordFail('reset', name); recordFail('reset', ip); recordFail('ip', ip); log('reset-fehler', name, ip); loginLog(q.req, name, 'reset-fehler'); await slow();
    return err(res, 401, 'Das hat nicht geklappt. Zurücksetzen geht nur mit eingerichteter Zwei-Faktor-Anmeldung, sonst frag den Admin.'); }
  const pe = pwPolicy(b.pass, name); if (pe) { saveUsers(); return err(res, 400, pe); }
  u.hash = await hashPw(b.pass); u.mustChange = false; u.pwAt = new Date().toISOString(); u.pwBy = u.name; saveUsers(); killSessions(u.id);
  fs.rmSync(path.join(DATA, 'msg/keys', u.id + '.json'), { force: true }); pushAll({ type: 'keys' });
  clearFails('reset:' + name, 'acct:' + name, 'ipacct:' + name + '|' + ip); log('passwort-selbst-zurückgesetzt', name, ip); loginLog(q.req, name, 'reset-ok');
  send(res, 200, { ok: true, recoveryLeft: (u.recovery || []).length });
}, { open: true });

on('POST', /^\/api\/auth\/logout$/, (q, res) => { delete sessions[q.sess.key]; saveSessions(); closeStreams(q.sess.key); log('logout', q.u.name, ipOf(q.req)); setCookie(res, q.req, '', 0); send(res, 200, { ok: true }); }, { anyState: true });
on('POST', /^\/api\/auth\/logout-all$/, (q, res) => { killSessions(q.u.id); q.u.devices = []; saveUsers(); log('logout-überall', q.u.name, ipOf(q.req)); setCookie(res, q.req, '', 0); send(res, 200, { ok: true }); }, { anyState: true });
on('GET', /^\/api\/auth\/me$/, (q, res) => send(res, 200, { user: { ...pub(q.u), oldFree: oldFree(q), tfaFree: tfaFree(q), recoveryLeft: q.u.totp && q.u.totp.enabled ? (q.u.recovery || []).length : null } }), { anyState: true });
const reauth = async (q, res, pass) => { const k = q.u.name + '|' + ipOf(q.req);
  const lk = lockLeft(['ipacct:' + k, 'acct:' + q.u.name]); if (lk) { await slow(); errLocked(res, lk); return false; }
  if (!await matchPw(String(pass || ''), q.u.hash)) { recordFail('ipacct', k); recordFail('acct', q.u.name); const now = lockLeft(['ipacct:' + k, 'acct:' + q.u.name]); await slow();
    err(res, 403, 'Passwort falsch', now ? { retryMin: now, hint: `Das war ein Versuch zu viel: ${now} Min. Sperre. ${LOCK_HINT}` } : { hint: 'Gemeint ist das Passwort, mit dem du dich zuletzt angemeldet hast. Füllt dein Browser es automatisch aus, tipp es lieber selbst ein. ' + triesText(triesLeft([['ipacct', k], ['acct', q.u.name]])) }); return false; } return true; }; // nie 401: das hieße „nicht angemeldet“
// Sprache: für das eigene Konto ('' = wie die Website); nur der Owner legt den Standard der Website fest
on('POST', /^\/api\/auth\/lang$/, async (q, res) => { const b = await json(q.req);
  if (b.lang !== '' && !L.valid(b.lang)) return err(res, 400, 'Unbekannte Sprache');
  if (b.site) { if (!q.u.owner) return err(res, 403, 'Nur der Owner legt die Sprache der Website fest'); if (!b.lang) return err(res, 400, 'Unbekannte Sprache'); saveSettings({ ...settings(), lang: b.lang }); log('sprache-website', q.u.name, ipOf(q.req), b.lang); }
  else { if (b.lang) q.u.lang = b.lang; else delete q.u.lang; saveUsers(); }
  send(res, 200, { ok: true, lang: q.u.lang || '', siteLang: L.valid(settings().lang) || 'de' }); }, { anyState: true });
on('POST', /^\/api\/auth\/name$/, async (q, res) => { const b = await json(q.req);
  if (b.skip) { q.u.nameAsked = true; saveUsers(); return send(res, 200, { ok: true }); }
  const n = String(b.display ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (n && !/^(?=.{2,32}$)[A-Za-z0-9À-ÖØ-öø-ſ][A-Za-z0-9À-ÖØ-öø-ſ ._'-]*$/.test(n)) return err(res, 400, 'Name: 2–32 Zeichen, Buchstaben, Ziffern, Leerzeichen, Punkt, Bindestrich, Apostroph');
  if (n && (nameTaken(n, q.u) || (['admin', 'owner', 'system', 'werkbank'].includes(foldName(n)) && foldName(n) !== foldName(q.u.name)))) return err(res, 400, 'Dieser Name ist schon vergeben');
  const before = shownName(q.u); if (n && n !== q.u.name) q.u.display = n; else delete q.u.display; q.u.nameAsked = true; saveUsers();
  if (before !== shownName(q.u)) { pushAll({ type: 'keys' }); log('name-geändert', q.u.name, ipOf(q.req), `${before} → ${shownName(q.u)}`); }
  send(res, 200, { ok: true, display: q.u.display || '', shown: shownName(q.u) }); }, { anyState: true });
on('POST', /^\/api\/auth\/verify$/, async (q, res) => { const b = await json(q.req); if (await reauth(q, res, b.pass)) send(res, 200, { ok: true }); }, { anyState: true });
// Erzwungener Passwortwechsel direkt nach der Anmeldung: Das aktuelle Passwort wurde gerade erst geprüft und wird
// nicht noch einmal verlangt. Doch verlangt wird es bei einer älteren Sitzung (vielleicht ein offen stehendes Gerät)
// und wenn es einen Messenger-Tresor gibt, denn der lässt sich nur mit dem alten Passwort neu verschlüsseln.
const FRESH_LOGIN = 30 * 60e3;
const oldFree = q => !!q.u.mustChange && Date.now() - q.sess.s.created < FRESH_LOGIN && !fs.existsSync(path.join(DATA, 'msg/keys', q.u.id + '.json'));
// Gerade erst in dieser Sitzung das Pflicht-Passwort gesetzt: Für die folgende Zwei-Faktor-Einrichtung wird es nicht gleich noch einmal verlangt
const tfaFree = q => setup2fa(q.u) && !q.u.mustChange && Date.now() - (q.sess.s.pwSet || 0) < FRESH_LOGIN;
on('POST', /^\/api\/auth\/password$/, async (q, res) => {
  const b = await json(q.req);
  if (b.old === undefined) { if (!oldFree(q)) return err(res, 403, 'Bitte gib dein aktuelles Passwort ein'); }
  else if (!await reauth(q, res, b.old)) return;
  const pe = pwPolicy(b.pass, q.u.name); if (pe) return err(res, 400, pe); if (await matchPw(b.pass, q.u.hash)) return err(res, 400, 'Neues Passwort muss anders sein', { hint: 'Wähle eines, das du noch nicht benutzt, nicht das bisherige.' });
  const forced = !!q.u.mustChange;
  q.u.hash = await hashPw(b.pass); q.u.mustChange = false; q.u.pwAt = new Date().toISOString(); q.u.pwBy = q.u.name; saveUsers();
  if (forced) { q.sess.s.pwSet = Date.now(); saveSessions(); }
  const kf = path.join(DATA, 'msg/keys', q.u.id + '.json');
  if (b.vault && fs.existsSync(kf)) { const rec = readJSON(kf, null); if (rec && b64ok(b.vault.ct, 20000)) { rec.blob = b.vault; writeJSON(kf, rec); } }
  killSessions(q.u.id, q.sess.key); log('passwort-geändert', q.u.name, ipOf(q.req)); send(res, 200, { ok: true });
}, { anyState: true });
on('GET', /^\/api\/auth\/sessions$/, (q, res) => send(res, 200, Object.entries(sessions).filter(([, s]) => s.uid === q.u.id).map(([k, s]) => ({ id: s.id, created: s.created, last: s.last, ip: s.ip, ua: s.ua, current: k === q.sess.key }))), { anyState: true });
on('DELETE', /^\/api\/auth\/sessions\/([a-f0-9]+)$/, (q, res, m) => { for (const [k, s] of Object.entries(sessions)) if (s.uid === q.u.id && s.id === m[1]) { delete sessions[k]; closeStreams(k); } saveSessions(); send(res, 200, { ok: true }); }, { anyState: true });
on('POST', /^\/api\/auth\/totp\/begin$/, async (q, res) => { const b = await json(q.req); if (q.u.totp && q.u.totp.enabled) return err(res, 400, '2FA ist schon aktiv');
  const free = b.pass === undefined;
  if (free) { if (!tfaFree(q)) return err(res, 403, 'Bitte gib dein aktuelles Passwort ein'); }
  else if (!await reauth(q, res, b.pass)) return;
  // Ohne Passwort (Pflicht-Einrichtung): ein schon gezeigter Schlüssel bleibt beim Neuladen derselbe
  const secret = free && q.u.totp?.secret ? q.u.totp.secret : b32enc(crypto.randomBytes(20)); q.u.totp = { secret, enabled: false }; saveUsers();
  send(res, 200, { secret, uri: `otpauth://totp/Werkbank:${encodeURIComponent(q.u.name)}?secret=${secret}&issuer=Werkbank&digits=6&period=30` }); }, { anyState: true });
on('POST', /^\/api\/auth\/totp\/enable$/, async (q, res) => { const b = await json(q.req); if (!q.u.totp || q.u.totp.enabled || !totpUse(q.u, b.code)) { recordFail('ipacct', q.u.name + '|' + ipOf(q.req)); return err(res, 400, 'Code passt nicht, Uhrzeit am Handy prüfen', { hint: 'Nimm den aktuellen 6-stelligen Code zum Eintrag „Werkbank“. Hast du mehrere solche Einträge, gilt nur der mit dem Schlüssel, der gerade angezeigt wird.' }); }
  q.u.totp.enabled = true; const codes = newRecovery(q.u); saveUsers(); log('2fa-aktiviert', q.u.name, ipOf(q.req)); send(res, 200, { ok: true, recovery: codes }); }, { anyState: true });
on('POST', /^\/api\/auth\/totp\/disable$/, async (q, res) => { const b = await json(q.req); if (needs2fa(q.u)) return err(res, 403, 'Zwei-Faktor ist für dein Konto Pflicht'); if (!await reauth(q, res, b.pass)) return;
  if (!q.u.totp || !secondFactor(q.u, b.code)) { recordFail('ipacct', q.u.name + '|' + ipOf(q.req)); return err(res, 400, 'Code falsch'); }
  q.u.totp = null; q.u.recovery = []; saveUsers(); log('2fa-deaktiviert', q.u.name, ipOf(q.req)); send(res, 200, { ok: true }); }, { anyState: true });
on('POST', /^\/api\/auth\/recovery$/, async (q, res) => { const b = await json(q.req); if (!q.u.totp || !q.u.totp.enabled) return err(res, 400, '2FA ist nicht aktiv');
  if (!totpUse(q.u, b.code)) { recordFail('ipacct', q.u.name + '|' + ipOf(q.req)); return err(res, 400, 'Code falsch'); }
  const codes = newRecovery(q.u); saveUsers(); log('wiederherstellungscodes-neu', q.u.name, ipOf(q.req)); send(res, 200, { recovery: codes }); }, { anyState: true });

// Admin
const adminOnly = { admin: true };
const sanitize = (b, actor, target) => {
  const o = {};
  if (b.apps !== undefined) o.apps = (Array.isArray(b.apps) ? b.apps : []).filter(a => APPS.includes(a));
  if (b.admin !== undefined) { if (!actor.owner) throw new Error('Nur der Owner vergibt Admin-Rechte'); o.admin = !!b.admin; }
  if (b.active !== undefined) o.active = !!b.active;
  if (b.mustChange !== undefined) o.mustChange = !!b.mustChange;
  if (b.require2fa !== undefined) o.require2fa = !!b.require2fa;
  if (b.cockpit !== undefined) o.cockpit = !!b.cockpit;
  if (b.display === '' && target) o.display = ''; // Admins können einen selbst gewählten Namen nur entfernen
  if (b.expires !== undefined) o.expires = /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : null;
  if (b.sessionHours !== undefined) o.sessionHours = b.sessionHours === 0 ? 0 : Math.min(720, Math.max(1, +b.sessionHours || 12));
  if (b.note !== undefined) o.note = String(b.note).slice(0, 300);
  if (target && target.owner) { delete o.admin; delete o.active; delete o.apps; delete o.expires; delete o.cockpit; }
  return o;
};
on('GET', /^\/api\/admin\/users$/, (q, res) => send(res, 200, { apps: APPS.filter(a => !AUTO_APPS[a]), users: users.map(u => ({ ...pub(u), sessions: Object.values(sessions).filter(s => s.uid === u.id).length, msgKey: fs.existsSync(path.join(DATA, 'msg/keys', u.id + '.json')), pwAt: u.pwAt || null, pwBy: u.pwBy || null, lockedUntil: userLock(u.name) || null })) }), adminOnly);
// Konto sperren (zeitweise oder bis zur Entsperrung): der Mensch kommt auf keine Seite mehr, offene Sitzungen enden sofort
const blockTarget = (q, res, m) => { const t = findUser(m[1]); if (!t) { err(res, 404, 'Nicht gefunden'); return null; }
  if (t.owner || t.id === q.u.id) { err(res, 403, t.owner ? 'Der Owner lässt sich nicht sperren' : 'Du kannst dich nicht selbst sperren'); return null; }
  if (t.admin && !q.u.owner) { err(res, 403, 'Nur der Owner sperrt Admins'); return null; } return t; };
on('POST', /^\/api\/admin\/users\/([a-f0-9]+)\/sperre$/, async (q, res, m) => { const t = blockTarget(q, res, m); if (!t) return;
  const b = await json(q.req), h = +b.hours; if (!(h === 0 || (h >= 1 && h <= 24 * 365))) return err(res, 400, 'Dauer ungültig');
  t.block = { until: h ? Date.now() + Math.round(h * 3600e3) : null, by: q.u.name, at: Date.now() }; killSessions(t.id); saveUsers(); pushAll({ type: 'keys' });
  log('konto-gesperrt', q.u.name, ipOf(q.req), t.name + (h ? ' · ' + h + ' h' : ' · bis zur Entsperrung')); send(res, 200, { ok: true }); }, adminOnly);
on('DELETE', /^\/api\/admin\/users\/([a-f0-9]+)\/sperre$/, (q, res, m) => { const t = blockTarget(q, res, m); if (!t) return; if (!t.block) return err(res, 404, 'Dieses Konto ist nicht gesperrt');
  delete t.block; saveUsers(); pushAll({ type: 'keys' }); log('konto-entsperrt', q.u.name, ipOf(q.req), t.name); send(res, 200, { ok: true }); }, adminOnly);
on('POST', /^\/api\/admin\/users\/([a-f0-9]+)\/entsperren$/, (q, res, m) => { const t = findUser(m[1]); if (!t) return err(res, 404, 'Nicht gefunden');
  if (t.admin && !q.u.owner && t.id !== q.u.id) return err(res, 403, 'Nur der Owner bearbeitet Admins');
  if (!clearUserLocks(t.name)) return err(res, 404, 'Für diesen Namen läuft keine Sperre'); log('sperre-aufgehoben', q.u.name, ipOf(q.req), 'Verwaltung · ' + t.name); send(res, 200, { ok: true }); }, adminOnly);
on('POST', /^\/api\/admin\/users$/, async (q, res) => {
  const b = await json(q.req); const name = String(b.name || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,32}$/.test(name)) return err(res, 400, 'Name: 2–32 Zeichen, nur a–z, 0–9, Punkt, Bindestrich, Unterstrich');
  if (nameTaken(name)) return err(res, 400, 'Name ist schon vergeben');
  const pe = pwPolicy(b.pass); if (pe) return err(res, 400, pe);
  let o; try { o = sanitize({ apps: [], active: true, mustChange: true, sessionHours: 0, ...b }, q.u); } catch (e) { return err(res, 403, e.message); }
  const u = { id: crypto.randomBytes(8).toString('hex'), name, hash: await hashPw(b.pass), admin: false, owner: false, created: new Date().toISOString(), pwAt: new Date().toISOString(), pwBy: q.u.name, ...o };
  users.push(u); saveUsers(); clearUserLocks(name); log('nutzer-angelegt', q.u.name, ipOf(q.req), name); send(res, 200, pub(u));
}, adminOnly);
on('PUT', /^\/api\/admin\/users\/([a-f0-9]+)$/, async (q, res, m) => {
  const t = findUser(m[1]); if (!t) return err(res, 404, 'Nicht gefunden');
  if (t.admin && !q.u.owner && t.id !== q.u.id) return err(res, 403, 'Nur der Owner bearbeitet Admins');
  const b = await json(q.req); let o; try { o = sanitize(b, q.u, t); } catch (e) { return err(res, 403, e.message); }
  if (t.id === q.u.id) { delete o.admin; delete o.active; }
  // Erst alles prüfen, dann ändern: Eine abgelehnte Anfrage darf nichts übernehmen
  let hash = null; if (b.pass) { const pe = pwPolicy(b.pass); if (pe) return err(res, 400, pe); hash = await hashPw(b.pass); }
  Object.assign(t, o);
  if (hash) { t.hash = hash; t.pwAt = new Date().toISOString(); t.pwBy = q.u.name; t.mustChange = b.mustChange !== undefined ? !!b.mustChange : true;
    fs.rmSync(path.join(DATA, 'msg/keys', t.id + '.json'), { force: true }); pushAll({ type: 'keys' }); killSessions(t.id); log('passwort-zurückgesetzt', q.u.name, ipOf(q.req), t.name);
    if (clearUserLocks(t.name)) log('sperre-aufgehoben', q.u.name, ipOf(q.req), 'neues Passwort · ' + t.name); }
  if (!t.active || expired(t)) killSessions(t.id);
  // Live-Verbindungen kappen, sobald etwas nicht mehr erlaubt ist
  if (setup2fa(t) || !canApp(t, 'messenger')) for (const [k, s] of Object.entries(sessions)) if (s.uid === t.id) closeStreams(k);
  if (setup2fa(t) || !canApp(t, 'jellyfin')) jf.cutUser(t.id);
  if (!t.active || !canApp(t, 'amp')) await amp.forget(t.id); // gespeicherten Zugang zum Spielserver gleich verwerfen
  if (b.display === '') pushAll({ type: 'keys' });
  saveUsers(); log('nutzer-geändert', q.u.name, ipOf(q.req), t.name); send(res, 200, pub(t));
}, adminOnly);
on('DELETE', /^\/api\/admin\/users\/([a-f0-9]+)$/, async (q, res, m) => {
  const t = findUser(m[1]); if (!t) return err(res, 404, 'Nicht gefunden'); if (t.owner) return err(res, 403, 'Der Owner kann nicht gelöscht werden');
  if (t.id === q.u.id) return err(res, 403, 'Du kannst dich nicht selbst löschen'); if (t.admin && !q.u.owner) return err(res, 403, 'Nur der Owner löscht Admins');
  await jf.forget(t.id); await amp.forget(t.id); tickets.forget(t.id); killSessions(t.id); users = users.filter(u => u !== t); saveUsers(); webPush.forget(t.id); dropFiles(f => f.from === t.id || f.to === t.id);
  fs.rmSync(userDir(t.id), { recursive: true, force: true }); fs.rmSync(path.join(DATA, 'msg/keys', t.id + '.json'), { force: true });
  for (const f of fs.readdirSync(path.join(DATA, 'msg/conv'))) if (f.includes(t.id)) fs.rmSync(path.join(DATA, 'msg/conv', f), { force: true });
  pushAll({ type: 'keys' }); log('nutzer-gelöscht', q.u.name, ipOf(q.req), t.name); send(res, 200, { ok: true });
}, adminOnly);
on('POST', /^\/api\/admin\/users\/([a-f0-9]+)\/logout$/, (q, res, m) => { const t = findUser(m[1]); if (!t) return err(res, 404, 'Nicht gefunden'); killSessions(t.id, t.id === q.u.id ? q.sess.key : undefined); log('admin-abgemeldet', q.u.name, ipOf(q.req), t.name); send(res, 200, { ok: true }); }, adminOnly);
on('POST', /^\/api\/admin\/users\/([a-f0-9]+)\/reset-2fa$/, (q, res, m) => { const t = findUser(m[1]); if (!t) return err(res, 404, 'Nicht gefunden'); if ((t.owner || t.admin) && !q.u.owner && t.id !== q.u.id) return err(res, 403, 'Nur der Owner setzt 2FA von Admins zurück'); t.totp = null; t.recovery = []; saveUsers(); for (const [k, s] of Object.entries(sessions)) if (s.uid === t.id) closeStreams(k); log('2fa-zurückgesetzt', q.u.name, ipOf(q.req), t.name); send(res, 200, { ok: true }); }, adminOnly);
on('GET', /^\/api\/admin\/audit$/, (q, res) => send(res, 200, audit.slice(-400).reverse()), adminOnly);

// Daten pro Nutzer
// Stand je Datensatz: zählt nur Änderungen, die der Server selbst vornimmt (KI-Assistent). Eine Seite, die ihre
// Daten davor geladen hat, darf nicht darüberschreiben, sonst wäre der neue Eintrag wieder weg.
const STAND_FILE = path.join(DATA, 'stand.json'), stand = readJSON(STAND_FILE, {});
const standOf = (uid, key) => stand[uid + '/' + key] || 0;
const mark = (uid, key) => { stand[uid + '/' + key] = Math.max(Date.now(), standOf(uid, key) + 1); writeJSON(STAND_FILE, stand); };
const keyApp = k => k === 'hub' || k === 'cockpit' || k === 'ui' || k === 'uibild' ? true : APPS.includes(k) ? k : null;
on('GET', /^\/api\/data\/([a-z0-9_-]{1,40})$/, (q, res, m) => { const a = keyApp(m[1]); if (!a || (a !== true && !canApp(q.u, a))) return err(res, 403, 'Kein Zugriff');
  const f = path.join(userDir(q.u.id), m[1] + '.json'); res.setHeader('X-WB-Stand', standOf(q.u.id, m[1])); send(res, 200, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 'null'); }); // noch nichts gespeichert ist kein Fehler
on('PUT', /^\/api\/data\/([a-z0-9_-]{1,40})$/, async (q, res, m) => { const a = keyApp(m[1]); if (!a || (a !== true && !canApp(q.u, a))) return err(res, 403, 'Kein Zugriff');
  const v = await json(q.req), seen = q.req.headers['x-wb-stand'];
  if (seen !== undefined && !(Number(seen) >= standOf(q.u.id, m[1]))) return err(res, 409, 'Diese Seite war nicht mehr aktuell', { hint: 'Inzwischen wurde über den KI-Assistenten etwas eingetragen.' });
  const before = m[1] === 'messenger' ? msgPrefs(q.u.id).lastRead || {} : null;
  writeJSON(path.join(userDir(q.u.id), m[1] + '.json'), v); send(res, 200, { ok: true });
  // Auf einem Gerät gelesen: den eigenen anderen Geräten melden, damit deren Meldung verschwindet (unabhängig von Lesebestätigungen)
  if (before) for (const [from, ts] of Object.entries(v?.lastRead || {})) if (+ts > (+before[from] || 0)) push(q.u.id, { type: 'seen', with: from, ts: +ts }); });
on('GET', /^\/api\/backup$/, (q, res) => { const out = {}; const d = userDir(q.u.id); if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) out[f.slice(0, -5)] = readJSON(path.join(d, f), null);
  res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="werkbank-${q.u.name}.json"`, ...SEC }); res.end(JSON.stringify(out, null, 1)); });
on('POST', /^\/api\/backup$/, async (q, res) => { const o = await json(q.req); let n = 0; for (const [k, v] of Object.entries(o)) { const a = keyApp(k); if (a && (a === true || canApp(q.u, a))) { writeJSON(path.join(userDir(q.u.id), k + '.json'), v); n++; } } send(res, 200, { ok: true, restored: n }); });

// Wochenbericht
const wb = { app: 'wochenbericht' };
on('GET', /^\/api\/feed$/, async (q, res) => { let items;
  try { items = await fetchFeed(q.url.searchParams.get('url') || '', q.url.searchParams.get('name')); }
  catch (e) { return err(res, 400, /^(nur http|Interne)/.test(e.message) ? e.message : 'Feed nicht erreichbar, bitte die Adresse prüfen'); }
  send(res, 200, items); }, wb);
on('POST', /^\/api\/news\/build$/, async (q, res) => { const cfg = readJSON(path.join(userDir(q.u.id), 'wochenbericht.json'), { feeds: [] }); const r = await buildReport(q.u.id, cfg);
  writeJSON(path.join(userDir(q.u.id), 'reports', r.week + '.json'), r); send(res, 200, reportIn(r, langOf(q.req, q.u))); }, wb);
on('GET', /^\/api\/news\/reports$/, (q, res) => { const d = path.join(userDir(q.u.id), 'reports'); send(res, 200, fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort().reverse() : []); }, wb);
on('GET', /^\/api\/news\/reports\/(\d{4}-W\d{2})$/, (q, res, m) => { const f = path.join(userDir(q.u.id), 'reports', m[1] + '.json'); let r = readJSON(f, null); if (!r) return err(res, 404, 'nicht gefunden');
  // Ältere Berichte (Meldungsliste) werden beim Ansehen zusammengefasst
  if (!r.events) { const cfg = readJSON(path.join(userDir(q.u.id), 'wochenbericht.json'), {}); const { items = [], ...head } = r; r = { ...head, v: 2, ...bericht.summarize(items, { ...reportOpts(cfg), only: false }) }; }
  send(res, 200, reportIn(r, langOf(q.req, q.u))); }, wb);



// Technik
on('GET', /^\/api\/pihole$/, async (q, res) => { const d = await piholeStatus(q.url.searchParams.has('frisch')); const c = settings().pihole || {};
  send(res, 200, { ...d, cfg: q.u.admin ? { url: c.url || '', hasPassword: !!c.password } : undefined }); }, { app: 'pihole' });
on('PUT', /^\/api\/pihole\/config$/, async (q, res) => { const b = await json(q.req); const st = settings(); const old = st.pihole || {};
  if (b.url && !/^https?:\/\//.test(b.url)) return err(res, 400, 'Adresse mit http:// oder https:// angeben');
  st.pihole = { url: String(b.url || '').trim(), password: b.password === undefined ? old.password : String(b.password) }; saveSettings(st); phSid = null; phCache.t = 0;
  log('pihole-einstellung', q.u.name, ipOf(q.req)); send(res, 200, await piholeStatus(true)); }, { app: 'pihole', admin: true });
on('POST', /^\/api\/pihole\/blocking$/, async (q, res) => { const b = await json(q.req); log('pihole-blocking', q.u.name, ipOf(q.req), String(b.enable)); send(res, 200, await piholeBlocking(!!b.enable, +b.seconds || 0)); }, { app: 'pihole', admin: true });
on('GET', /^\/api\/monitor$/, (q, res) => send(res, 200, { targets: monTargets(), state: monState }), { app: 'monitor' });
on('PUT', /^\/api\/monitor\/targets$/, async (q, res) => { const b = await json(q.req);
  const l = (Array.isArray(b.targets) ? b.targets : []).slice(0, 60).map(t => ({ id: typeof t.id === 'string' && /^[a-z0-9]{4,20}$/.test(t.id) ? t.id : crypto.randomBytes(5).toString('hex'), name: String(t.name || '').slice(0, 60),
    type: ['http', 'tcp', 'tls'].includes(t.type) ? t.type : 'http', target: String(t.target || '').trim().slice(0, 300), warnDays: Math.min(90, Math.max(1, +t.warnDays || 14)), group: String(t.group || '').slice(0, 40) }))
    .filter(t => t.target && (t.type !== 'http' || /^https?:\/\//.test(t.target)));
  const st = settings(); st.monitor = { targets: l }; saveSettings(st); log('monitor-geändert', q.u.name, ipOf(q.req)); runMonitor(); send(res, 200, { ok: true, targets: l }); }, { app: 'monitor', admin: true });
on('POST', /^\/api\/monitor\/check$/, async (q, res) => { await runMonitor(); send(res, 200, { targets: monTargets(), state: monState }); }, { app: 'monitor' });
on('GET', /^\/api\/system$/, (q, res) => send(res, 200, systemInfo()), { app: 'system' });
on('GET', /^\/api\/system\/strom$/, async (q, res) => send(res, 200, await stromNow()), { app: 'system' });

// Outfits
const of = { app: 'outfits' };
on('GET', /^\/api\/outfits$/, (q, res) => { const f = path.join(OUT_DIR, isoWeek(new Date()), 'week.json'); const w = readJSON(f, null);
  if (!w || w.v !== 2) { buildOutfits(false); return send(res, 202, { building: true }); }
  send(res, 200, { ...w, building: !!outfitBuild, status: outfitStatus }); }, of);
on('POST', /^\/api\/outfits\/refresh$/, async (q, res) => { buildOutfits(true); log('outfits-neu', q.u.name, ipOf(q.req)); send(res, 202, { building: true }); }, { app: 'outfits', admin: true });

// Küche: Rezepte aus dem Netz (TheMealDB, frei & ohne Schlüssel). Antworten werden einen Tag im Speicher gehalten.
const MEAL = process.env.WB_MEALDB_URL || 'https://www.themealdb.com/api/json/v1/1/';
const mealCache = new Map();
async function mealGet(qs) { const c = mealCache.get(qs); if (c && Date.now() - c.t < 864e5) return c.v;
  const v = await getJSON(MEAL + qs); mealCache.set(qs, { t: Date.now(), v }); if (mealCache.size > 500) mealCache.delete(mealCache.keys().next().value); return v; }
const DE_EN = { nudeln: 'pasta', spaghetti: 'spaghetti', reis: 'rice', kartoffeln: 'potatoes', kartoffel: 'potatoes', eier: 'eggs', ei: 'egg', tomaten: 'tomatoes', tomate: 'tomatoes', zwiebel: 'onion', zwiebeln: 'onion',
  knoblauch: 'garlic', paprika: 'red pepper', karotte: 'carrots', karotten: 'carrots', möhren: 'carrots', käse: 'cheese', milch: 'milk', butter: 'butter', sahne: 'double cream', mehl: 'flour', zucker: 'sugar',
  hähnchen: 'chicken', huhn: 'chicken', hackfleisch: 'minced beef', rind: 'beef', schwein: 'pork', lachs: 'salmon', thunfisch: 'tuna', garnelen: 'prawns', tofu: 'tofu', linsen: 'lentils', 'rote linsen': 'red lentils',
  kichererbsen: 'chickpeas', bohnen: 'beans', kidneybohnen: 'kidney beans', mais: 'sweetcorn', spinat: 'spinach', brokkoli: 'broccoli', zucchini: 'courgettes', aubergine: 'aubergine', pilze: 'mushrooms',
  champignons: 'mushrooms', lauch: 'leek', kokosmilch: 'coconut milk', ingwer: 'ginger', zitrone: 'lemon', limette: 'lime', avocado: 'avocado', apfel: 'apple', äpfel: 'apple', banane: 'banana', bananen: 'banana',
  haferflocken: 'oats', couscous: 'couscous', feta: 'feta', mozzarella: 'mozzarella', parmesan: 'parmesan', joghurt: 'yogurt', erbsen: 'peas', gurke: 'cucumber', kürbis: 'pumpkin', süßkartoffel: 'sweet potatoes' };
// Dasselbe für Suchbegriffe auf Französisch, Spanisch, Japanisch und Chinesisch
const SEARCH = { fr: {}, es: {}, ja: {}, zh: {} };
for (const row of `pasta|pâtes|pasta|パスタ|意面
rice|riz|arroz|ご飯,米,ライス|米饭,大米,米
potatoes|pommes de terre,pomme de terre|patatas,patata,papas|じゃがいも,ジャガイモ|土豆,马铃薯
eggs|œufs,oeufs,œuf,oeuf|huevos,huevo|卵,たまご,玉子|鸡蛋
tomatoes|tomates,tomate|tomates,tomate|トマト|番茄,西红柿
onion|oignon,oignons|cebolla,cebollas|玉ねぎ,たまねぎ|洋葱
garlic|ail|ajo|にんにく,ニンニク|大蒜,蒜
red pepper|poivron,poivrons|pimiento,pimientos|パプリカ|甜椒,彩椒
carrots|carotte,carottes|zanahoria,zanahorias|にんじん,人参|胡萝卜
cheese|fromage|queso|チーズ|奶酪,芝士
milk|lait|leche|牛乳,ミルク|牛奶
butter|beurre|mantequilla|バター|黄油
double cream|crème,creme|nata|生クリーム|奶油
flour|farine|harina|小麦粉|面粉
sugar|sucre|azúcar,azucar|砂糖|糖,白糖
chicken|poulet|pollo|鶏肉,チキン|鸡肉
minced beef|viande hachée,viande hachee|carne picada,carne molida|ひき肉,挽き肉|肉末,牛肉末
beef|bœuf,boeuf|ternera,carne de res|牛肉|牛肉
pork|porc|cerdo|豚肉|猪肉
salmon|saumon|salmón,salmon|鮭,サーモン|三文鱼,鲑鱼
tuna|thon|atún,atun|ツナ,まぐろ|金枪鱼
prawns|crevettes,crevette|gambas,camarones,langostinos|えび,エビ,海老|虾,虾仁
tofu|tofu|tofu|豆腐|豆腐
lentils|lentilles|lentejas|レンズ豆|扁豆
chickpeas|pois chiches|garbanzos|ひよこ豆|鹰嘴豆
beans|haricots|alubias,frijoles,judías|豆|豆子
sweetcorn|maïs,mais|maíz,maiz|コーン,とうもろこし|玉米
spinach|épinards,epinards|espinacas|ほうれん草|菠菜
broccoli|brocoli|brócoli,brocoli|ブロッコリー|西兰花
courgettes|courgette,courgettes|calabacín,calabacin|ズッキーニ|西葫芦
aubergine|aubergine|berenjena|なす,ナス,茄子|茄子
mushrooms|champignons,champignon|champiñones,setas|きのこ,マッシュルーム|蘑菇
leek|poireau,poireaux|puerro|ネギ,ねぎ|韭葱,大葱
coconut milk|lait de coco|leche de coco|ココナッツミルク|椰奶
ginger|gingembre|jengibre|しょうが,生姜|姜,生姜
lemon|citron|limón,limon|レモン|柠檬
avocado|avocat|aguacate|アボカド|牛油果
apple|pomme,pommes|manzana,manzanas|りんご,リンゴ|苹果
banana|banane,bananes|plátano,platano,banana|バナナ|香蕉
oats|flocons d'avoine,avoine|avena|オートミール|燕麦
yogurt|yaourt,yogourt|yogur|ヨーグルト|酸奶
peas|petits pois|guisantes|グリーンピース|豌豆
cucumber|concombre|pepino|きゅうり|黄瓜
pumpkin|courge,potiron,citrouille|calabaza|かぼちゃ|南瓜
sweet potatoes|patate douce,patates douces|boniato,batata|さつまいも|红薯
soup|soupe|sopa|スープ|汤
salad|salade|ensalada|サラダ|沙拉
cake|gâteau,gateau|tarta,pastel,bizcocho|ケーキ|蛋糕
curry|curry|curry|カレー|咖喱
fish|poisson|pescado|魚|鱼`.split('\n')) { const [en, ...cols] = row.split('|'); ['fr', 'es', 'ja', 'zh'].forEach((l, i) => cols[i].split(',').forEach(w => { SEARCH[l][w] = en; })); }
function mealOut(m) { const ing = [];
  for (let i = 1; i <= 20; i++) { const n = (m['strIngredient' + i] || '').trim(); if (n) ing.push({ i: n, m: (m['strMeasure' + i] || '').trim() }); }
  const raw = String(m.strInstructions || '').replace(/\r/g, '');
  let steps = raw.split(/\n+/).map(x => x.replace(/^\s*(step\s*\d+[:.)-]?|\d+[.)]\s)\s*/i, '').trim()).filter(x => x.length > 2 && !/^step\s*\d*$/i.test(x));
  if (steps.length < 3) steps = raw.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z])/).reduce((a, x) => { if (a.length && a[a.length - 1].length < 110) a[a.length - 1] += ' ' + x; else a.push(x); return a; }, []).map(x => x.trim()).filter(Boolean);
  const ok = u => /^https:\/\//.test(u || '') ? u : '';
  return { id: m.idMeal, name: m.strMeal, cat: m.strCategory, area: m.strArea, img: /^https:\/\/www\.themealdb\.com\//.test(m.strMealThumb || '') ? m.strMealThumb : '', ing, steps: steps.slice(0, 30), src: ok(m.strSource), yt: ok(m.strYoutube) }; }
on('GET', /^\/api\/rezepte$/, async (q, res) => {
  const sp = q.url.searchParams, diet = ['veg', 'vegan'].includes(sp.get('diet')) ? sp.get('diet') : 'alle';
  const term = String(sp.get('q') || '').trim().toLowerCase().slice(0, 40).replace(/[^\p{L}\p{N} -]/gu, '');
  const cats = diet === 'vegan' ? ['Vegan'] : diet === 'veg' ? ['Vegetarian', 'Vegan'] : null;
  const lang = langOf(q.req, q.u);
  try {
    let ids = [];
    if (term) { let en = (lang === 'de' ? DE_EN[term] : SEARCH[lang]?.[term]) || DE_EN[term] || term;
      // Unbekannte Wörter übersetzt das Sprachmodell (kurz warten, sonst mit dem Wort selbst suchen)
      if (en === term && lang !== 'en') { const hit = await mealGet('search.php?s=' + encodeURIComponent(term)); if (!hit.meals) en = String((await translator.wait([term], 'en', 'rezept', 25000)).out[0]).toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 40) || term; }
      const [byName, byIng, byNameDe] = await Promise.all([mealGet('search.php?s=' + encodeURIComponent(en)), mealGet('filter.php?i=' + encodeURIComponent(en.replace(/ /g, '_'))), en !== term ? mealGet('search.php?s=' + encodeURIComponent(term)) : { meals: null }]);
      ids = [...(byName.meals || []), ...(byNameDe.meals || []), ...(byIng.meals || [])].map(m => m.idMeal);
      if (cats) { const allowed = new Set((await Promise.all(cats.map(c => mealGet('filter.php?c=' + c)))).flatMap(r => (r.meals || []).map(m => m.idMeal))); ids = ids.filter(id => allowed.has(id)); }
    } else if (cats) { ids = (await Promise.all(cats.map(c => mealGet('filter.php?c=' + c)))).flatMap(r => (r.meals || []).map(m => m.idMeal)); ids = shuffle(ids); }
    else { ids = (await Promise.all(Array.from({ length: 8 }, () => getJSON(MEAL + 'random.php')))).map(r => r.meals && r.meals[0] && r.meals[0].idMeal); }
    ids = [...new Set(ids.filter(Boolean))].slice(0, 8);
    const meals = (await Promise.all(ids.map(id => mealGet('lookup.php?i=' + encodeURIComponent(id)).catch(() => ({ meals: null }))))).map(r => r.meals && r.meals[0]).filter(Boolean).map(mealOut);
    // Namen in der Sprache der Person (das Rezept selbst wird erst übersetzt, wenn man es öffnet)
    let offen = 0;
    if (lang !== 'en' && meals.length) { const t = translator.get(meals.map(m => m.name), lang, 'rezept', true); offen = t.offen; meals.forEach((m, i) => { m.titel = t.out[i]; }); }
    send(res, 200, { diet, q: term, lang, offen, meals });
  } catch (e) { err(res, 502, 'Rezept-Dienst gerade nicht erreichbar'); }
}, { app: 'kueche' });

// Nur die Namen nachreichen
on('GET', /^\/api\/rezepte\/namen$/, async (q, res) => {
  const ids = String(q.url.searchParams.get('ids') || '').split(',').filter(x => /^\d{1,9}$/.test(x)).slice(0, 8), lang = langOf(q.req, q.u);
  try {
    const meals = (await Promise.all(ids.map(id => mealGet('lookup.php?i=' + id).catch(() => null)))).map(r => r?.meals?.[0]).filter(Boolean).map(mealOut);
    const t = lang === 'en' ? { out: meals.map(m => m.name), offen: 0 } : translator.get(meals.map(m => m.name), lang, 'rezept', true);
    send(res, 200, { offen: t.offen, namen: Object.fromEntries(meals.map((m, i) => [m.id, t.out[i]])) });
  } catch { err(res, 502, 'Rezept-Dienst gerade nicht erreichbar'); }
}, { app: 'kueche' });

// Ein Rezept in der Sprache der Person. Wird nach und nach fertig, die Seite fragt nach, solange etwas offen ist
on('GET', /^\/api\/rezepte\/(\d{1,9})\/sprache$/, async (q, res, m) => {
  const lang = langOf(q.req, q.u);
  try {
    const found = (await mealGet('lookup.php?i=' + m[1])).meals?.[0]; if (!found) return err(res, 404, 'nicht gefunden');
    const o = mealOut(found), amounts = o.ing.map(x => (x.m ? x.m + ' ' : '') + x.i), names = o.ing.map(x => x.i.toLowerCase());
    if (lang === 'en') return send(res, 200, { lang, offen: 0, fehler: 0, name: o.name, amt: amounts, steps: o.steps, ing: names });
    const all = [o.name, ...amounts, ...o.steps, ...names], t = translator.get(all, lang, 'rezept', true);
    const part = (from, n) => t.out.slice(from, from + n), a = 1 + amounts.length, b = a + o.steps.length;
    send(res, 200, { lang, offen: t.offen, fehler: t.fehler, name: t.out[0], amt: part(1, amounts.length), steps: part(a, o.steps.length), ing: part(b, names.length) });
  } catch (e) { err(res, 502, 'Rezept-Dienst gerade nicht erreichbar'); }
}, { app: 'kueche' });

// Messenger (Server sieht nur Geheimtext)
const ms = { app: 'messenger' };
const keyFile = uid => path.join(DATA, 'msg/keys', uid + '.json');
const reachable = u => u && u.active && !expired(u) && !locked(u) && canApp(u, 'messenger');
const msgPrefs = uid => readJSON(path.join(userDir(uid), 'messenger.json'), null) || {};
// Verbindungen des Programms im Hintergrund (quiet) zählen nicht als „online“
const visible = uid => [...streams.get(uid) || []].filter(c => !c.quiet).length;
const online = u => visible(u.id) > 0 && msgPrefs(u.id).showOnline !== false;
on('GET', /^\/api\/msg\/keys$/, (q, res) => { const f = keyFile(q.u.id); send(res, 200, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 'null'); }, { ...ms, anyState: true }); // null = noch kein Tresor
on('PUT', /^\/api\/msg\/keys$/, async (q, res) => { const b = await json(q.req);
  if (!b.pub || !b64ok(b.pub.ecdh, 400) || !b64ok(b.pub.ecdsa, 400) || !b.blob || !b64ok(b.blob.ct, 20000) || !b64ok(b.blob.salt, 64) || !b64ok(b.blob.iv, 64) || !(b.blob.iter >= 100000)) return err(res, 400, 'Ungültige Schlüssel');
  writeJSON(keyFile(q.u.id), { pub: b.pub, blob: b.blob, created: new Date().toISOString() }); pushAll({ type: 'keys' }); log('messenger-schlüssel', q.u.name, ipOf(q.req)); send(res, 200, { ok: true }); }, ms);
// Zugestellt: bis zu welcher Nachricht (Zeitstempel) das Gerät der Empfängerin etwas erhalten hat. Schlüssel „Empfänger>Absender“
const GOT_FILE = path.join(DATA, 'msg/got.json'); let got = readJSON(GOT_FILE, {});
function markGot(uid, from, ts) { const k = uid + '>' + from; if (!(ts > (got[k] || 0))) return; got[k] = ts; writeJSON(GOT_FILE, got); push(from, { type: 'got', from: uid, ts }); }
on('GET', /^\/api\/msg\/users$/, (q, res) => { const now = Date.now(), seen = msgPrefs(q.u.id).lastRead || {};
  send(res, 200, users.filter(u => u.id !== q.u.id && u.active && !expired(u) && canApp(u, 'messenger')).map(u => {
    const k = readJSON(keyFile(u.id), null); const l = readJSON(convFile(q.u.id, u.id), []).filter(x => !x.quiet && (!x.ttl || x.ts + x.ttl > now)); const last = l[l.length - 1];
    // Wer diese Liste abholt (Messenger oder Hinweis auf der Startseite), hat die Nachrichten erhalten
    markGot(q.u.id, u.id, Math.max(0, ...l.filter(x => x.from === u.id).map(x => x.ts)));
    return { id: u.id, name: shownName(u), pub: k ? k.pub : null, last: last ? last.ts : 0, lastFrom: last ? last.from : null, online: online(u),
      unread: l.filter(x => x.from === u.id && x.ts > (+seen[u.id] || 0)).length }; })); }, ms);
on('GET', /^\/api\/msg\/conv\/([a-f0-9]+)$/, (q, res, m) => { const now = Date.now(); send(res, 200, readJSON(convFile(q.u.id, m[1]), []).filter(x => !x.ttl || x.ts + x.ttl > now)); }, ms);

// Benachrichtigungen für die installierte App; gilt nur, solange die Anmeldung gilt, an der das Gerät hängt
const sessionAlive = (key, uid) => { const s = sessions[key], u = s && s.uid === uid && findUser(uid), now = Date.now();
  return !!u && reachable(u) && now <= s.exp && now - s.last <= idleMs(u) && (u.sessionHours === 0 || now - s.created <= 30 * 864e5); };
const webPush = require('./push.js')({ on, send, err, json, DATA, readJSON, writeJSON, sessionAlive });

// Anhänge: der Browser verschlüsselt die Datei, der Server speichert nur Geheimtext. Den Schlüssel enthält nur die Nachricht.
// WB_MSG_DIR legt die Anhänge auf ein anderes Laufwerk. Mit WB_MSG_MARKER=1 gilt der Ordner nur, wenn darin die Datei
// „.werkbank-anhaenge“ liegt: Ist das Laufwerk nicht eingehängt, wird nichts ersatzweise auf die Systemplatte geschrieben.
const OLD_FILE_DIR = path.join(DATA, 'msg/files'), FILE_DIR = process.env.WB_MSG_DIR || OLD_FILE_DIR;
// Zusätzlich eine echte Schreibprobe (höchstens alle 10 s): Ein ausgefallenes oder nur noch lesbares Laufwerk zählt als fehlend.
// Es gibt bewusst keinen Ersatzort: Ohne Laufwerk fallen nur die Anhänge weg.
let probe = { t: 0, ok: false };
function filesReady() {
  if (process.env.WB_MSG_MARKER !== '1') return true;
  try { fs.statSync(path.join(FILE_DIR, '.werkbank-anhaenge')); } catch { probe.t = 0; return false; }
  if (Date.now() - probe.t < 10e3) return probe.ok;
  const p = path.join(FILE_DIR, '.schreibprobe');
  try { const h = fs.openSync(p, 'w'); try { fs.writeSync(h, 'x'); fs.fsyncSync(h); } finally { fs.closeSync(h); } fs.rmSync(p, { force: true }); probe = { t: Date.now(), ok: true }; }
  catch { probe = { t: Date.now(), ok: false }; }
  return probe.ok;
}
const NO_DRIVE = 'Das Speicherlaufwerk fehlt: Dateien und Sprachnachrichten sind gerade nicht verfügbar';
if (filesReady()) fs.mkdirSync(FILE_DIR, { recursive: true }); else console.error('Anhänge: Laufwerk nicht eingehängt (' + FILE_DIR + ')');
// Einmaliger Umzug vorhandener Anhänge. Das Original wird erst gelöscht, wenn die Kopie bytegleich ist.
if (FILE_DIR !== OLD_FILE_DIR && filesReady() && fs.existsSync(OLD_FILE_DIR)) {
  let n = 0;
  for (const id of fs.readdirSync(OLD_FILE_DIR).filter(x => /^[a-f0-9]{32}$/.test(x))) {
    try { const from = path.join(OLD_FILE_DIR, id), to = path.join(FILE_DIR, id), data = fs.readFileSync(from);
      fs.writeFileSync(to, data); if (!fs.readFileSync(to).equals(data)) throw new Error('Kopie weicht ab'); fs.rmSync(from); n++;
    } catch (e) { console.error('Anhang nicht umgezogen:', id, e.message); }
  }
  if (n) console.log('Anhänge umgezogen:', n);
}
const FILE_INDEX = path.join(DATA, 'msg/files.json'); let files = readJSON(FILE_INDEX, {});
const saveFiles = () => writeJSON(FILE_INDEX, files);
const FILE_MB = +process.env.WB_MSG_FILE_MB || 1024, FILE_MAX = FILE_MB * 1024 * 1024 + 16 * (Math.ceil(FILE_MB / 8) + 4), /* je 8-MB-Block 16 Byte Prüfwert */ QUOTA = (+process.env.WB_MSG_QUOTA_MB || 10240) * 1024 * 1024;
// Damit Anhänge nie die Platte des Servers füllen: Grenze für alle zusammen und ein Rest, der immer frei bleibt
const QUOTA_ALL = (+process.env.WB_MSG_TOTAL_MB || 200000) * 1024 * 1024, KEEP_FREE = (+process.env.WB_MSG_MIN_FREE_MB || 2048) * 1024 * 1024;
const noRoom = size => { if (Object.values(files).reduce((n, f) => n + f.size, 0) + size > QUOTA_ALL) return true;
  try { const d = fs.statfsSync(FILE_DIR); return d.bavail * d.bsize - size < KEEP_FREE; } catch { return false; } };
// Reste abgebrochener Uploads (etwa nach einem Neustart)
if (filesReady()) for (const x of fs.readdirSync(FILE_DIR)) if (/^[a-f0-9]{32}\.part$/.test(x)) fs.rmSync(path.join(FILE_DIR, x), { force: true });
const uploading = new Map(); // Nutzer -> laufende Uploads (jeder belegt bis zum Ende Arbeitsspeicher)
// Fehlt das Laufwerk gerade, wird die Löschung vorgemerkt und nachgeholt, sobald es wieder da ist. Nur ausdrücklich
// Gelöschtes steht auf dieser Liste: Ein beschädigtes Verzeichnis kann so nie dazu führen, dass Anhänge verschwinden.
const LATER_FILE = path.join(DATA, 'msg/files-loeschen.json'); let later = readJSON(LATER_FILE, []);
function erase(id) { if (!filesReady()) return false; try { fs.rmSync(path.join(FILE_DIR, id), { force: true }); return true; } catch (e) { console.error('Anhang nicht gelöscht:', id, e.message); return false; } }
function eraseLater() { if (!later.length) return; const rest = later.filter(id => !erase(id)); if (rest.length !== later.length) { later = rest; writeJSON(LATER_FILE, later); } }
eraseLater(); setInterval(eraseLater, 60e3);
function dropFiles(test) { let n = 0, missed = 0; for (const [id, f] of Object.entries(files)) if (test(f, id)) { if (!erase(id)) { later.push(id); missed++; } delete files[id]; n++; } if (missed) writeJSON(LATER_FILE, later); if (n) saveFiles(); }
const sendRate = new Map(); // Nutzer -> { n, t }: Schutz gegen Fluten
function msgRate(uid, limit = 120) { const now = Date.now(), r = sendRate.get(uid) || { n: 0, t: now }; if (now - r.t > 60e3) { r.n = 0; r.t = now; } r.n++; sendRate.set(uid, r); return r.n <= limit; }
on('POST', /^\/api\/msg\/file\/([a-f0-9]+)$/, async (q, res, m) => {
  const to = findUser(m[1]); if (!to || to.id === q.u.id || !to.active || expired(to) || !canApp(to, 'messenger')) return err(res, 400, 'Empfänger nicht erreichbar');
  const declared = +q.req.headers['content-length'] || 0; if (declared > FILE_MAX) return err(res, 413, `Datei zu groß (höchstens ${FILE_MB >= 1024 ? +(FILE_MB / 1024).toFixed(1) + ' GB' : FILE_MB + ' MB'})`);
  const used = () => Object.values(files).filter(f => f.from === q.u.id).reduce((n, f) => n + f.size, 0);
  const running = uploading.get(q.u.id) || 0;
  if (!msgRate('file:' + q.u.id, 30) || running >= 2 || Object.values(files).filter(f => f.from === q.u.id && !f.msg).length + running >= 5) return err(res, 429, 'Zu viele Uploads, bitte kurz warten');
  const full = () => err(res, 507, 'Auf dem Server ist kein Platz für Anhänge. Sag dem Admin Bescheid.');
  if (!filesReady()) return err(res, 503, NO_DRIVE);
  const quota = () => err(res, 413, 'Dein Speicher für Anhänge ist voll. Gib in einem Chat Speicher frei.');
  if (used() + declared > QUOTA) return quota();
  if (noRoom(declared)) return full();
  uploading.set(q.u.id, running + 1);
  // Zufälliger Name ohne Endung, nicht ausführbar: Der Server öffnet den Inhalt nie, er reicht ihn nur weiter.
  // Geschrieben wird direkt auf das Laufwerk, damit große Dateien nicht im Arbeitsspeicher liegen.
  const id = crypto.randomBytes(16).toString('hex'), target = path.join(FILE_DIR, id), part = target + '.part';
  let out = null;
  try {
    out = await fs.promises.open(part, 'wx', 0o600); let size = 0;
    for await (const c of q.req) { size += c.length; if (size > FILE_MAX) { q.req.destroy(); return; } await out.writeFile(c); }
    await out.close(); out = null;
    if (!q.req.complete) return;
    if (size < 17) return err(res, 400, 'Leere Datei');
    if (used() + size > QUOTA) return quota();
    if (noRoom(size)) return full();
    fs.renameSync(part, target);
    files[id] = { from: q.u.id, to: to.id, size, t: Date.now(), msg: null }; saveFiles(); send(res, 200, { id });
  } finally {
    if (out) await out.close().catch(() => {}); try { fs.rmSync(part, { force: true }); } catch {} // Laufwerk mitten im Upload weg: Rest räumt der nächste Start auf
    const n = uploading.get(q.u.id) - 1; if (n) uploading.set(q.u.id, n); else uploading.delete(q.u.id); }
}, ms);
on('GET', /^\/api\/msg\/file\/([a-f0-9]{32})$/, (q, res, m) => { const f = Object.hasOwn(files, m[1]) && files[m[1]]; const p = path.join(FILE_DIR, m[1]);
  if (!f || (f.from !== q.u.id && f.to !== q.u.id)) return err(res, 404, 'Datei nicht gefunden');
  if (!filesReady()) return err(res, 503, NO_DRIVE);
  if (!fs.existsSync(p)) return err(res, 404, 'Datei nicht gefunden');
  res.writeHead(200, { ...SEC, 'Content-Type': 'application/octet-stream', 'Content-Length': f.size, 'Content-Disposition': 'attachment', 'Cache-Control': 'private, no-store' }); fs.createReadStream(p).on('error', e => { console.error('Anhang nicht lesbar:', e.message); res.destroy(); }).pipe(res); }, ms); // ohne Fehlerbehandlung fiele der ganze Server aus
// Eigener Speicher: Verbrauch gesamt und in diesem Chat
const mine = (uid, other) => Object.entries(files).filter(([, f]) => f.from === uid && (!other || f.to === other));
const sum = list => list.reduce((n, [, f]) => n + f.size, 0);
on('GET', /^\/api\/msg\/storage\/([a-f0-9]+)$/, (q, res, m) => { const here = mine(q.u.id, m[1]);
  send(res, 200, { ready: filesReady(), used: sum(mine(q.u.id)), quota: QUOTA, max: FILE_MB, n: here.length, bytes: sum(here) }); }, ms);
// Speicher freigeben: löscht nur die selbst gesendeten Dateien dieses Chats. Die Nachrichten (samt Text) bleiben, markiert als „gone“.
on('DELETE', /^\/api\/msg\/storage\/([a-f0-9]+)$/, (q, res, m) => {
  if (!filesReady()) return err(res, 503, NO_DRIVE);
  const here = mine(q.u.id, m[1]), freed = sum(here), ids = new Set(here.map(([id]) => id));
  if (!ids.size) return send(res, 200, { ok: true, n: 0, freed: 0 });
  const p = convFile(q.u.id, m[1]), l = readJSON(p, []), hit = l.filter(x => x.from === q.u.id && ids.has(x.file));
  for (const x of hit) { x.gone = true; if (heard[x.id]) delete heard[x.id]; }
  dropFiles((_, id) => ids.has(id)); if (hit.length) { writeJSON(p, l); writeJSON(HEARD_FILE, heard); }
  const msgs = hit.map(x => x.id); push(m[1], { type: 'gone', with: q.u.id, ids: msgs }); push(q.u.id, { type: 'gone', with: m[1], ids: msgs });
  send(res, 200, { ok: true, n: ids.size, freed }); }, ms);
// Verwaiste Uploads nach einer Stunde, abgelaufene Nachrichten samt Anhang jede Minute entfernen
setInterval(() => { const now = Date.now(); const gone = new Set();
  for (const f of fs.readdirSync(path.join(DATA, 'msg/conv'))) { if (!f.endsWith('.json')) continue; const p = path.join(DATA, 'msg/conv', f); const l = readJSON(p, []);
    const k = l.filter(m => !m.ttl || m.ts + m.ttl > now); if (k.length !== l.length) { for (const m of l) if (m.file && !k.includes(m)) { gone.add(m.file); if (typeof heard !== 'undefined' && heard[m.id]) { delete heard[m.id]; writeJSON(HEARD_FILE, heard); } } writeJSON(p, k); } }
  dropFiles((f, id) => gone.has(id) || (!f.msg && now - f.t > 3600e3)); }, 60e3);

on('POST', /^\/api\/msg\/send$/, async (q, res) => {
  const b = await json(q.req); const to = findUser(b.to);
  if (!to || to.id === q.u.id || !to.active || expired(to) || !canApp(to, 'messenger')) return err(res, 400, 'Empfänger nicht erreichbar');
  if (b.from !== q.u.id || !b64ok(b.ct, 60000) || !b64ok(b.iv, 32) || !b64ok(b.sig, 200) || Math.abs(Date.now() - b.ts) > 5 * 60e3) return err(res, 400, 'Ungültige Nachricht');
  if (!b.keys || Object.keys(b.keys).sort().join() !== [q.u.id, to.id].sort().join() || !Object.values(b.keys).every(k => b64ok(k.epk, 400) && b64ok(k.salt, 64) && b64ok(k.iv, 32) && b64ok(k.wk, 200))) return err(res, 400, 'Ungültige Schlüssel');
  const file = b.file === undefined ? null : String(b.file);
  if (file !== null && !(Object.hasOwn(files, file) && files[file].from === q.u.id && files[file].to === to.id && !files[file].msg)) return err(res, 400, 'Anhang ungültig');
  if (!msgRate(q.u.id)) return err(res, 429, 'Zu viele Nachrichten, bitte kurz warten');
  const ttl = [0, 3600e3, 86400e3, 604800e3].includes(+b.ttl) ? +b.ttl : 0;
  // quiet: Reaktion oder Bearbeitung, zählt nicht als neue Nachricht
  const msg = { id: crypto.randomBytes(8).toString('hex'), from: q.u.id, to: to.id, ts: b.ts, at: Date.now(), ttl, iv: b.iv, ct: b.ct, keys: b.keys, sig: b.sig, ...(file ? { file } : {}), ...(b.quiet ? { quiet: true } : {}) };
  const f = convFile(q.u.id, to.id); const l = readJSON(f, []); l.push(msg);
  const cut = new Set(l.slice(0, -5000).map(x => x.file).filter(Boolean)); writeJSON(f, l.slice(-5000));
  if (file) { files[file].msg = msg.id; saveFiles(); } if (cut.size) dropFiles((_, id) => cut.has(id));
  push(to.id, { type: 'msg', msg, von: shownName(q.u) }); push(q.u.id, { type: 'msg', msg }); send(res, 200, { ok: true, id: msg.id });
  // Installierte App: Meldung auch bei geschlossener App (ohne Inhalt; Reaktionen und Bearbeitungen zählen nicht)
  if (!msg.quiet && reachable(to)) webPush.notify(to.id, { from: shownName(q.u), tag: 'msg-' + q.u.id, url: '/apps/messenger' }).catch(e => console.error('Push:', e.message));
}, ms);
on('DELETE', /^\/api\/msg\/conv\/([a-f0-9]+)\/([a-f0-9]+)$/, (q, res, m) => { const f = convFile(q.u.id, m[1]); const l = readJSON(f, []); const x = l.find(y => y.id === m[2]);
  if (!x || x.from !== q.u.id) return err(res, 403, 'Nur eigene Nachrichten'); writeJSON(f, l.filter(y => y !== x)); if (x.file) dropFiles((_, id) => id === x.file);
  if (heard[x.id]) { delete heard[x.id]; writeJSON(HEARD_FILE, heard); } push(m[1], { type: 'del', id: x.id }); push(q.u.id, { type: 'del', id: x.id }); send(res, 200, { ok: true }); }, ms);

// „tippt …“ und Lesebestätigungen: nur flüchtige Hinweise, abschaltbar im Browser
on('POST', /^\/api\/msg\/typing\/([a-f0-9]+)$/, (q, res, m) => { const to = findUser(m[1]);
  if (reachable(to) && msgRate('typing:' + q.u.id, 60)) push(to.id, { type: 'typing', from: q.u.id }); send(res, 200, { ok: true }); }, ms);
const READ_FILE = path.join(DATA, 'msg/read.json'); let reads = readJSON(READ_FILE, {});
on('POST', /^\/api\/msg\/read\/([a-f0-9]+)$/, async (q, res, m) => { const b = await json(q.req), to = findUser(m[1]), ts = Math.min(Date.now() + 6 * 60e3, Math.max(0, +b.ts || 0)); // Absender-Uhren dürfen bis 5 Min vorgehen
  if (!to || !canApp(to, 'messenger')) return err(res, 400, 'Empfänger nicht erreichbar');
  const k = q.u.id + '>' + to.id; if (ts > (reads[k] || 0)) { reads[k] = ts; writeJSON(READ_FILE, reads); push(to.id, { type: 'read', from: q.u.id, ts }); } send(res, 200, { ok: true }); }, ms);
on('GET', /^\/api\/msg\/read\/([a-f0-9]+)$/, (q, res, m) => send(res, 200, { ts: reads[m[1] + '>' + q.u.id] || 0, got: got[m[1] + '>' + q.u.id] || 0 }), ms);
// Hörfortschritt von Sprachnachrichten: wie weit hat jemand zugehört (0 bis 1). Nur der Anteil, nie der Inhalt.
const HEARD_FILE = path.join(DATA, 'msg/heard.json'); let heard = readJSON(HEARD_FILE, {});
on('POST', /^\/api\/msg\/heard\/([a-f0-9]+)$/, async (q, res, m) => { const b = await json(q.req), from = findUser(m[1]);
  if (!from || from.id === q.u.id || expired(from) || !canApp(from, 'messenger')) return err(res, 400, 'Empfänger nicht erreichbar');
  if (!msgRate('heard:' + q.u.id, 240)) return err(res, 429, 'Zu viele Meldungen, bitte kurz warten');
  const id = String(b.msg || ''), x = readJSON(convFile(q.u.id, from.id), []).find(y => y.id === id);
  if (!x || x.from !== from.id || !x.file) return err(res, 400, 'Keine Sprachnachricht');
  const frac = Math.round(Math.min(1, Math.max(0, +b.f || 0)) * 100) / 100, old = heard[id];
  if (!old || frac > old.f) { heard[id] = { from: from.id, by: q.u.id, f: frac }; writeJSON(HEARD_FILE, heard); push(from.id, { type: 'heard', from: q.u.id, msg: id, f: frac }); }
  send(res, 200, { ok: true }); }, ms);
on('GET', /^\/api\/msg\/heard\/([a-f0-9]+)$/, (q, res, m) => { const out = {};
  for (const [id, h] of Object.entries(heard)) if ((h.from === q.u.id && h.by === m[1]) || (h.from === m[1] && h.by === q.u.id)) out[id] = h.f;
  send(res, 200, out); }, ms);
// Bestätigung für Nachrichten, die live angekommen sind
on('POST', /^\/api\/msg\/delivered\/([a-f0-9]+)$/, async (q, res, m) => { const b = await json(q.req), from = findUser(m[1]);
  if (!from || from.id === q.u.id || !canApp(from, 'messenger')) return err(res, 400, 'Empfänger nicht erreichbar');
  markGot(q.u.id, from.id, Math.min(Date.now() + 6 * 60e3, Math.max(0, +b.ts || 0))); send(res, 200, { ok: true }); }, ms);
function presence(uid) { const u = findUser(uid); if (!u) return; const ev = { type: 'presence', id: uid, online: online(u) }; for (const other of streams.keys()) if (other !== uid) push(other, ev); }
on('POST', /^\/api\/msg\/presence$/, (q, res) => { presence(q.u.id); send(res, 200, { ok: true }); }, ms); // nach dem Umschalten der Einstellung
on('GET', /^\/api\/msg\/stream$/, (q, res) => {
  const mine = streams.get(q.u.id) || new Set(); if (mine.size >= 20) return err(res, 429, 'Zu viele offene Verbindungen');
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...SEC }); res.write(': ok\n\n');
  const c = { res, key: q.sess.key, quiet: q.url.searchParams.get('hintergrund') === '1' }; streams.set(q.u.id, mine.add(c)); if (!c.quiet && visible(q.u.id) === 1) presence(q.u.id);
  q.req.on('close', () => { if (mine.delete(c) && !c.quiet && !visible(q.u.id)) presence(q.u.id); });
  if (c.quiet) catchUp(q.u, res, +q.url.searchParams.get('seit') || 0);
}, ms);

// Die eigenen Programme nennen beim Verbinden den letzten Stand (seit): Was in der Zwischenzeit kam und ungelesen ist,
// wird einmal je Absender nachgemeldet – nur Absender und Zeit, kein Inhalt
function catchUp(me, res, since) {
  const now = Date.now(), seen = msgPrefs(me.id).lastRead || {}, send1 = ev => res.write('data: ' + JSON.stringify(ev) + '\n\n');
  // erst, was inzwischen anderswo gelesen wurde, dann das noch Ungelesene
  for (const [from, ts] of Object.entries(seen)) if (+ts > 0) send1({ type: 'seen', with: from, ts: +ts });
  if (since > 0) for (const u of users) {
    if (u.id === me.id || !reachable(u)) continue;
    const m = readJSON(convFile(me.id, u.id), []).filter(x => x.from === u.id && !x.quiet && x.at > since && x.ts > (+seen[u.id] || 0) && (!x.ttl || x.ts + x.ttl > now)).pop();
    if (m) send1({ type: 'msg', msg: { from: u.id, to: me.id, ts: m.ts, at: m.at }, von: shownName(u) });
  }
  send1({ type: 'stand', at: now });
}

// ---------- Programme zum Herunterladen (nur angemeldet) ----------
const DL_DIR = process.env.WB_DOWNLOAD_DIR || path.join(DATA, 'downloads');
const DOWNLOADS = { 'Werkbank-Windows.zip': 'windows', 'Werkbank-Android.apk': 'android' };
const dlStat = name => { try { const s = fs.statSync(path.join(DL_DIR, name)); return s.isFile() ? s : null; } catch { return null; } };
// Baunummer und Prüfsumme legen die Bauskripte daneben; passt die Größe nicht zur Datei, gilt die Angabe nicht
const dlInfo = (name, size) => { try { const j = JSON.parse(fs.readFileSync(path.join(DL_DIR, name.replace(/\.\w+$/, '.json')), 'utf8')); return j.size === size && Number.isInteger(j.build) && /^[0-9a-f]{64}$/.test(j.sha256) ? { build: j.build, sha256: j.sha256 } : {}; } catch { return {}; } };
on('GET', /^\/api\/apps\/downloads$/, (q, res) => send(res, 200, Object.entries(DOWNLOADS).map(([name, os]) => ({ name, os, s: dlStat(name) })).filter(x => x.s).map(x => ({ name: x.name, os: x.os, mb: Math.round(x.s.size / 1048576), ...dlInfo(x.name, x.s.size) }))));

// ---------- Protokoll-Schnittstellen (nur Admins mit der Kachel) ----------
const logAdmin = { app: 'protokoll', admin: true };
on('GET', /^\/api\/protokoll\/zugriffe$/, (q, res) => {
  flushTraffic(); const days = trafficDays(), want = q.url.searchParams.get('tag'), day = days.includes(want) ? want : dayKey();
  const src = q.url.searchParams.get('quelle'), onlyErr = q.url.searchParams.get('fehler') === '1';
  const all = readLog(trafficFile(day)).filter(e => !src || e.s === src);
  const hours = Array.from({ length: 24 }, () => ({ n: 0, err: 0 })), ips = new Map(); let inB = 0, outB = 0, errors = 0;
  for (const e of all) { const bad = e.c >= 400, h = hours[new Date(e.t).getHours()]; h.n++; inB += e.i; outB += e.o; if (bad) { h.err++; errors++; }
    const k = ips.get(e.ip) || { ip: e.ip, s: e.s, n: 0, err: 0, bytes: 0, last: 0 }; k.n++; k.bytes += e.i + e.o; if (bad) k.err++; k.last = Math.max(k.last, e.t); ips.set(e.ip, k); }
  send(res, 200, { day, days, keep: TRAFFIC_DAYS, cut: fs.existsSync(trafficFile(day) + '.1'), total: all.length, errors, inB, outB, ipCount: ips.size, hours,
    ips: [...ips.values()].sort((a, b) => b.n - a.n).slice(0, 15), entries: all.filter(e => !onlyErr || e.c >= 400).sort((a, b) => b.t - a.t).slice(0, 300) });
}, logAdmin);
on('GET', /^\/api\/protokoll\/anmeldungen$/, (q, res) => {
  const f = q.url.searchParams.get('filter'), all = readLog(LOGIN_FILE).sort((a, b) => b.t - a.t);
  const kind = e => LOGIN_OK.includes(e.r) ? 'ok' : LOGIN_WAIT.includes(e.r) ? 'offen' : 'fehler';
  const day = all.filter(e => e.t > Date.now() - 864e5), failed = day.filter(e => kind(e) === 'fehler');
  send(res, 200, { total: all.length, sum: { ok: day.filter(e => kind(e) === 'ok').length, failed: failed.length, failedIps: new Set(failed.map(e => e.ip)).size },
    entries: all.map(e => ({ ...e, kind: kind(e) })).filter(e => !f || e.kind === f).slice(0, 500) });
}, logAdmin);

// ---------- Server-Kacheln: Daten vom Sammler auf dem Host (host/sammeln.py, nur lesend eingehängt) ----------
const HOST_DIR = process.env.WB_HOST_DIR || path.join(DATA, 'host');
function hostData(name, maxMin) { const d = readJSON(path.join(HOST_DIR, name + '.json'), null);
  return d && d.t ? { ...d, stale: Date.now() - d.t > maxMin * 60e3 } : { missing: true, stale: true, error: d && d.error }; }
const STALE_TEXT = 'Der Server liefert keine aktuellen Daten. Läuft der Sammler (crontab)?';

// Docker-Übersicht
function dockerProblem(c) {
  if (c.state === 'restarting') return 'startet ständig neu';
  if (c.state === 'dead') return 'defekt';
  if (c.health === 'unhealthy' && c.state === 'running') return 'unhealthy'; // gestoppte behalten ihren letzten Stand
  if (c.oom) return 'Speicher ging aus';
  if (c.state === 'exited' && ![0, 130, 137, 143].includes(c.exit)) return `abgestürzt (Code ${c.exit})`; // 130/137/143: normal gestoppt
  const n = (c.restartTimes || []).filter(t => t > Date.now() - 864e5).length;
  return n ? `${n}× neu gestartet in 24 h` : '';
}
on('GET', /^\/api\/docker$/, (q, res) => { const d = hostData('docker', 5);
  send(res, 200, { t: d.t || null, stale: d.stale, error: d.error || (d.stale ? STALE_TEXT : ''), containers: (d.containers || []).map(c => ({ ...c, problem: dockerProblem(c) })) }); }, { app: 'docker', admin: true });

// Updates & Backups
const BACKUP_DAYS = 7, DISK_WARN = 85;
function wartungData() {
  const d = hostData('system', 10), w = [], add = (text, sub, val, bad) => w.push({ text, sub, val, bad: !!bad });
  if (d.stale) add('Keine aktuellen Serverdaten', STALE_TEXT, '?', true);
  if (!d.missing) {
    const b = (d.backups || [])[0], age = b ? Math.floor((Date.now() - b.t) / 864e5) : null;
    if (!b) add('Noch keine Werkbank-Sicherung', 'auf dem Server: bash sichern.sh', '–', true);
    else if (Date.now() - b.t > BACKUP_DAYS * 864e5) add('Sicherung ist veraltet', `älter als ${BACKUP_DAYS} Tage`, age + ' T', true);
    for (const k of d.disks || []) if (k.percent >= DISK_WARN) add(`Platte ${k.mount} läuft voll`, `${k.percent} % belegt`, k.percent + ' %', k.percent >= 95);
    const a = d.apt || {};
    if (a.error) add('Updates nicht prüfbar', a.error, '?'); else if (a.security) add('Sicherheitsupdates stehen an', `${a.count} Updates insgesamt`, a.security, true);
    else if (a.count) add('Updates stehen an', 'apt', a.count);
    if (d.reboot) add('Neustart des Servers nötig', 'nach Updates', '↻');
  }
  return { ...d, backupDays: BACKUP_DAYS, diskWarn: DISK_WARN, warnings: w };
}
on('GET', /^\/api\/wartung$/, (q, res) => send(res, 200, wartungData()), { app: 'wartung', admin: true });

// Heimnetz-Geräte: bekannte Geräte merken, neue melden
const DEV_FILE = path.join(DATA, 'geraete.json');
let devs = readJSON(DEV_FILE, { first: 0, scan: 0, list: {} });
function syncDevices() {
  const d = hostData('netz', 15); if (!d.devices || !d.devices.length || d.t <= devs.scan) return d;
  const baseline = !devs.first; if (baseline) devs.first = d.t;
  for (const x of d.devices) { if (!/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(x.mac)) continue;
    let g = devs.list[x.mac];
    if (!g) { if (Object.keys(devs.list).length >= 1000) continue; g = devs.list[x.mac] = { name: '', known: baseline || !!x.self || !!x.router, first: d.t };
      if (!g.known) log('neues-gerät-im-netz', '', x.ip, `${x.mac} ${x.host || ''}`.trim()); }
    Object.assign(g, { ip: x.ip, host: x.host || g.host || '', self: !!x.self, router: !!x.router, last: d.t }); }
  devs.scan = d.t; writeJSON(DEV_FILE, devs); return d;
}
setInterval(syncDevices, 30e3); setTimeout(syncDevices, 1000);
const gr = { app: 'geraete', admin: true };
on('GET', /^\/api\/geraete$/, (q, res) => { const d = syncDevices();
  send(res, 200, { t: devs.scan || null, stale: d.stale, error: d.error || (d.stale ? STALE_TEXT : ''), net: d.net || '', since: devs.first,
    devices: Object.entries(devs.list).map(([mac, g]) => ({ mac, ...g, online: !d.stale && g.last === devs.scan, private: !!(parseInt(mac.slice(0, 2), 16) & 2) })) }); }, gr);
on('PUT', /^\/api\/geraete\/([0-9a-f:]{17})$/, async (q, res, m) => { const g = devs.list[m[1]]; if (!g) return err(res, 404, 'Gerät nicht gefunden'); const b = await json(q.req);
  if (b.name !== undefined) g.name = String(b.name).trim().slice(0, 60); if (b.known !== undefined) g.known = !!b.known; writeJSON(DEV_FILE, devs); send(res, 200, { ok: true }); }, gr);
on('DELETE', /^\/api\/geraete\/([0-9a-f:]{17})$/, (q, res, m) => { delete devs.list[m[1]]; writeJSON(DEV_FILE, devs); send(res, 200, { ok: true }); }, gr);

// Aktuell gesperrte Anmeldungen (für die Protokoll-Kachel)
function lockInfo(k) { const i = k.indexOf(':'), kind = k.slice(0, i), v = k.slice(i + 1); let name = '', ip = '';
  if (kind === 'jf' || kind === 'amp') { if (v.startsWith('ip-')) ip = v.slice(3); else name = findUser(v)?.name || v; }
  else if (kind === 'ipacct') { const x = v.lastIndexOf('|'); name = v.slice(0, x); ip = v.slice(x + 1); } else if (kind === 'acct' || (kind === 'reset' && !net.isIP(v))) name = v; else ip = v;
  return { id: sha(k).slice(0, 24), kind, name, ip }; }
const activeLocks = () => { const now = Date.now(); return Object.entries(guard).filter(([, g]) => g.until > now); };
on('GET', /^\/api\/protokoll\/sperren$/, (q, res) => send(res, 200, activeLocks().map(([k, g]) => ({ ...lockInfo(k), until: g.until, level: g.level || 1 })).sort((a, b) => b.until - a.until)), logAdmin);
// Sperre von Hand aufheben (eine über ihre Kennung oder alle). Angefangene Fehlerzähler zum selben Namen
// oder zur selben Adresse verschwinden mit, sonst wäre die Person nach einem Tippfehler gleich wieder gesperrt.
on('POST', /^\/api\/protokoll\/sperren\/aufheben$/, async (q, res) => { const b = await json(q.req);
  const hit = activeLocks().filter(([k]) => b.alle === true || sha(k).slice(0, 24) === b.id);
  if (!hit.length) return err(res, 404, 'Diese Sperre gibt es nicht mehr');
  const now = Date.now(), freed = hit.map(([k]) => lockInfo(k)), area = k => /^(jf|amp):/.exec(k)?.[1] || ''; // Fremdzugänge zählen getrennt vom Login
  clearFails(...hit.map(([k]) => k), ...Object.entries(guard).filter(([k, g]) => { if (g.until > now) return false; const o = lockInfo(k);
    return freed.some(f => area(f.kind + ':') === area(k) && (f.name && o.name === f.name || f.ip && o.ip === f.ip)); }).map(([k]) => k));
  for (const f of freed) log('sperre-aufgehoben', q.u.name, ipOf(q.req), [f.kind, f.name, f.ip].filter(Boolean).join(' · '));
  send(res, 200, { ok: true, count: freed.length }); }, logAdmin);

// ---------- Paketverfolgung ----------
// Live-Status nur für DHL über die offizielle Schnittstelle (kostenloser Schlüssel). Andere Dienste: Stand von Hand + Link.
const DHL_URL = process.env.WB_DHL_URL || 'https://api-eu.dhl.com/track/shipments';
const PKG_FILE = path.join(DATA, 'pakete-cache.json');
let pkgCache = readJSON(PKG_FILE, {}); const pkgQueue = new Set(); let pkgBusy = false, pkgPause = 0, pkgUse = { day: '', n: 0 };
const pkgDue = nr => { const c = pkgCache[nr]; return !c || Date.now() - c.checked > (c.code === 'delivered' ? 7 * 864e5 : c.error ? 30 * 60e3 : 2 * 3600e3); };
async function pkgWork() {
  const key = settings().dhlKey; if (pkgBusy || !key || !pkgQueue.size || Date.now() < pkgPause) return;
  if (pkgUse.day !== dayKey()) pkgUse = { day: dayKey(), n: 0 }; if (pkgUse.n >= 200) return; // kostenloser Zugang: 250 Abfragen pro Tag
  const nr = pkgQueue.values().next().value; pkgQueue.delete(nr); pkgBusy = true; pkgUse.n++;
  let c = { checked: Date.now() };
  try {
    const r = await fetch(`${DHL_URL}?trackingNumber=${encodeURIComponent(nr)}&language=de`, { headers: { 'DHL-API-Key': key, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (r.status === 404) c.error = 'DHL kennt die Nummer (noch) nicht';
    else if (r.status === 401 || r.status === 403) { c.error = 'DHL lehnt den API-Schlüssel ab'; pkgPause = Date.now() + 15 * 60e3; }
    else if (r.status === 429) { c.error = 'DHL-Tageslimit erreicht'; pkgPause = Date.now() + 3600e3; }
    else if (!r.ok) c.error = 'DHL antwortet mit Fehler ' + r.status;
    else { const s = ((await r.json()).shipments || [])[0], st = s && s.status;
      if (!st) c.error = 'Noch keine Daten bei DHL';
      else c = { ...c, code: String(st.statusCode || 'unknown'), text: String(st.description || st.status || '').slice(0, 300), time: String(st.timestamp || ''), place: String(st.location?.address?.addressLocality || '').slice(0, 80) }; }
  } catch { c.error = 'DHL nicht erreichbar'; }
  // Bei Fehlern den letzten bekannten Stand behalten
  pkgCache[nr] = c.error && pkgCache[nr]?.code ? { ...pkgCache[nr], checked: c.checked, error: c.error } : c;
  for (const [k, v] of Object.entries(pkgCache)) if (Date.now() - v.checked > 60 * 864e5) delete pkgCache[k];
  writeJSON(PKG_FILE, pkgCache); pkgBusy = false;
}
setInterval(() => pkgWork().catch(e => { pkgBusy = false; console.error('Pakete:', e.message); }), +process.env.WB_DHL_PAUSE || 6000); // höchstens eine Abfrage alle 6 s
const pk = { app: 'pakete' };
on('GET', /^\/api\/pakete\/status$/, (q, res) => {
  const key = !!settings().dhlKey, own = readJSON(path.join(userDir(q.u.id), 'pakete.json'), null), out = {};
  for (const p of (own && Array.isArray(own.pakete) ? own.pakete : []).slice(0, 100)) {
    if (!p || p.dienst !== 'dhl' || !/^[A-Za-z0-9]{8,40}$/.test(p.nr) || p.done) continue;
    if (key && pkgDue(p.nr)) pkgQueue.add(p.nr); if (key && pkgCache[p.nr]) out[p.nr] = pkgCache[p.nr];
  }
  send(res, 200, { key, admin: !!q.u.admin, pending: [...pkgQueue].length > 0, status: out });
}, pk);
on('PUT', /^\/api\/pakete\/schluessel$/, async (q, res) => { const b = await json(q.req), key = String(b.key || '').trim();
  if (key && !/^[A-Za-z0-9_-]{8,100}$/.test(key)) return err(res, 400, 'Das sieht nicht wie ein DHL-API-Schlüssel aus');
  const st = settings(); if (key) st.dhlKey = key; else delete st.dhlKey; saveSettings(st);
  pkgPause = 0; for (const [k, v] of Object.entries(pkgCache)) if (v.error) delete pkgCache[k]; log('dhl-schlüssel', q.u.name, ipOf(q.req), key ? 'gespeichert' : 'entfernt'); send(res, 200, { ok: true }); }, { app: 'pakete', admin: true });

// ---------- Cockpit: Anzeigen links und rechts auf der Startseite ----------
let ckPrev = os.cpus(), ckCpu = 0;
setInterval(() => { const cur = os.cpus(); let idle = 0, tot = 0; cur.forEach((c, i) => { const p = ckPrev[i] || c; for (const k in c.times) tot += c.times[k] - p.times[k]; idle += c.times.idle - p.times.idle; });
  ckPrev = cur; if (tot > 0) ckCpu = Math.round((1 - idle / tot) * 100); }, 3000);
function cpuTemp() { try { for (const z of fs.readdirSync('/sys/class/thermal')) { if (!z.startsWith('thermal_zone')) continue; const d = '/sys/class/thermal/' + z;
  if (/x86_pkg_temp|cpu|soc|coretemp|k10temp/i.test(fs.readFileSync(d + '/type', 'utf8'))) return Math.round(+fs.readFileSync(d + '/temp', 'utf8') / 1000); } } catch {} return null; }
function memAvail() { try { const m = fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/); if (m) return +m[1] * 1024; } catch {} return os.freemem(); }
on('GET', /^\/api\/cockpit$/, async (q, res) => {
  const u = q.u; if (!pub(u).cockpit) return err(res, 403, 'Das Cockpit ist für dein Konto abgeschaltet');
  const may = app => canApp(u, app), sys = hostData('system', 10), lamps = [];
  const lamp = (id, label, state, text, app) => lamps.push({ id, label, state, text, ...(app ? { app } : {}) });
  const total = os.totalmem(), temp = cpuTemp();
  let disk = sys.missing ? null : (sys.disks || []).find(d => d.mount === '/') || null;
  if (!disk) try { const st = fs.statfsSync(DATA); disk = { total: st.blocks * st.bsize, free: st.bavail * st.bsize, percent: Math.round((1 - st.bavail / st.blocks) * 100) }; } catch {}
  lamp('disk', 'Platte', !disk ? 'off' : disk.percent >= 95 ? 'bad' : disk.percent >= DISK_WARN ? 'warn' : 'ok', disk ? disk.percent + ' % belegt' : 'unbekannt', may('wartung') && 'wartung');
  for (const d of extraDrives(sys)) lamp('disk', d.name, d.percent >= 95 ? 'bad' : d.percent >= DISK_WARN ? 'warn' : 'ok', d.percent + ' % belegt', may('wartung') && 'wartung');
  lamp('temp', 'Temperatur', temp === null ? 'off' : temp >= 90 ? 'bad' : temp >= 75 ? 'warn' : 'ok', temp === null ? 'kein Sensor' : temp + ' °C');
  if (may('wartung')) { const a = sys.apt || {}, b = (sys.backups || [])[0], age = b ? Math.floor((Date.now() - b.t) / 864e5) : null;
    lamp('daten', 'Sammler', sys.stale ? 'bad' : 'ok', sys.stale ? 'keine aktuellen Daten' : 'liefert Daten', 'wartung');
    if (!sys.missing) { lamp('updates', 'Updates', a.error ? 'off' : a.security ? 'bad' : a.count ? 'warn' : 'ok', a.error ? 'nicht prüfbar' : a.count ? `${a.count} offen` : 'aktuell', 'wartung');
      lamp('neustart', 'Neustart', sys.reboot ? 'warn' : 'ok', sys.reboot ? 'nötig' : 'nicht nötig', 'wartung');
      lamp('sicherung', 'Sicherung', age === null ? 'bad' : age >= BACKUP_DAYS ? 'warn' : 'ok', age === null ? 'keine' : age ? `vor ${age} T` : 'heute', 'wartung'); } }
  if (may('docker')) { const d = hostData('docker', 5), l = d.containers || [], bad = l.filter(c => dockerProblem(c)).length, run = l.filter(c => c.state === 'running').length;
    lamp('docker', 'Container', d.stale ? 'off' : bad ? 'bad' : 'ok', d.stale ? 'keine Daten' : bad ? `${bad} auffällig` : `${run}/${l.length} laufen`, 'docker'); }
  if (may('monitor') && monTargets().length) { const down = monTargets().filter(t => monState[t.id]?.up === false).length, warn = monTargets().filter(t => monState[t.id]?.warn).length;
    lamp('dienste', 'Dienste', down ? 'bad' : warn ? 'warn' : 'ok', down ? `${down} offline` : warn ? `${warn} Hinweise` : 'alle online', 'monitor'); }
  if (may('pihole') && settings().pihole?.url) { const p = await piholeStatus().catch(() => ({ ok: false }));
    lamp('pihole', 'Pi-hole', !p.ok ? 'bad' : p.warnings?.length ? 'warn' : 'ok', !p.ok ? 'nicht erreichbar' : p.warnings?.length ? `${p.warnings.length} Warnung(en)` : `${(+p.percent || 0).toFixed(0)} % blockiert`, 'pihole'); }
  if (may('protokoll')) { const n = Object.values(guard).filter(g => g.until > Date.now()).length; lamp('sperren', 'Sperren', n ? 'bad' : 'ok', n ? `${n} aktiv` : 'keine', 'protokoll'); }
  if (may('geraete') && devs.scan) { const n = Object.values(devs.list).filter(g => !g.known).length; lamp('geraete', 'Heimnetz', n ? 'warn' : 'ok', n ? `${n} unbekannt` : `${Object.values(devs.list).filter(g => g.last === devs.scan).length} online`, 'geraete'); }
  const net = !sys.missing && !sys.stale && sys.net && Number.isFinite(sys.net.rx) ? { rx: sys.net.rx, tx: sys.net.tx } : null;
  const drives = extraDrives(sys);
  send(res, 200, { t: Date.now(), cpu: ckCpu, cores: os.cpus().length, load: os.loadavg().map(x => Math.round(x * 100) / 100), mem: { total, used: total - memAvail() }, temp,
    disk: disk ? { total: disk.total, free: disk.free, percent: disk.percent } : null, drives, uptime: Math.round(os.uptime()), net, hist: sysHist.slice(-120), lamps });
});

// ---------- Jellyfin ----------
jf = require('./jellyfin.js')({ on, send, err, json, SEC, DATA, log, ipOf, viaProxy, lockLeft, recordFail, clearFails, slow, findUser });

// ---------- AMP (Spielserver, nur Admins) ----------
amp = require('./amp.js')({ on, send, err, json, DATA, log, ipOf, lockLeft, recordFail, clearFails, slow });

// ---------- Weltkarte (nur Admins) ----------
require('./weltkarte.js')({ on, send, readLog, loginFile: LOGIN_FILE, loginOk: LOGIN_OK, hostData, monTargets, monState: () => monState });

// ---------- Tickets ----------
tickets = require('./tickets.js')({ on, send, err, json, DATA, log, ipOf, readJSON, writeJSON, findUser, shownName });

// ---------- Flatpack Codes (Zugangs-Codes fürs Spiel, nur Admins mit Freigabe) ----------
require('./flatpack.js')({ on, send, err, json, DATA, log, ipOf });

// ---------- KI-Assistent ----------
// Was die KI über den Server erfahren darf. Wer davon etwas sieht, entscheidet ki.js nach den Freigaben des Kontos.
// Zugangsdaten aus den Einstellungen sind hier bewusst nicht dabei.
const KI = require('./ki.js')({ on, send, err, json, readRaw, L, langOf, SEC, PUB, canApp, userDir, readJSON, writeJSON, mark, shared: {
  system: () => systemInfo(),
  pihole: () => piholeStatus(),
  monitor: () => ({ targets: monTargets(), state: monState }),
  docker: () => { const d = hostData('docker', 5); return { stale: d.stale, containers: (d.containers || []).map(c => ({ name: c.name, state: c.state, problem: dockerProblem(c) })) }; },
  wartung: () => wartungData(),
  geraete: () => { const d = syncDevices(); return Object.values(devs.list).map(g => ({ name: g.name, host: g.host, ip: g.ip, last: g.last, known: g.known, online: !d.stale && g.last === devs.scan })); },
  // Namen, Zeiten und Adressen nur vom fragenden Konto; von allen anderen bloß Anzahlen
  protokoll: u => { const all = readLog(LOGIN_FILE).sort((a, b) => b.t - a.t), day = all.filter(e => e.t > Date.now() - 864e5);
    const mine = [u.name, u.display].filter(Boolean).map(foldName);
    return { ok: day.filter(e => LOGIN_OK.includes(e.r)).length, failed: day.filter(e => !LOGIN_OK.includes(e.r) && !LOGIN_WAIT.includes(e.r)).length,
      locks: activeLocks().length, eigene: all.filter(e => mine.includes(foldName(e.name))).slice(0, 15).map(e => ({ t: e.t, r: e.r, ip: e.ip })) }; },
  // Namen der übrigen Konten: nur damit ki.js Fragen nach deren Einträgen erkennt, sie gehen nie ans Modell
  andere: u => users.filter(x => x.id !== u.id).flatMap(x => [x.name, x.display]).filter(Boolean),
  outfits: () => readJSON(path.join(OUT_DIR, isoWeek(new Date()), 'week.json'), null)
} });
// Rezepte und Nachrichten aus dem Netz übersetzt das Sprachmodell auf diesem Server
const translator = require('./uebersetzen.js')({ dir: path.join(DATA, 'uebersetzt'), llm: KI.translate });

// ---------- Ausliefern ----------
// Seiten und Programmdateien gehen komprimiert raus. Der Browser merkt sich jede mit einer Prüfmarke (ETag) und
// fragt nur noch nach, ob sich etwas geändert hat; sonst kommt „304“ ohne Inhalt. Nichts davon enthält Nutzerdaten.
const zlib = require('zlib');
const served = new Map();
const PACKABLE = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;
function deliver(req, res, key, file, headers, make = raw => raw) {
  const st = fs.statSync(file), stamp = st.mtimeMs + ':' + st.size;
  let e = served.get(key);
  if (!e || e.stamp !== stamp) { const raw = make(fs.readFileSync(file)); e = { stamp, raw, tag: crypto.createHash('sha1').update(raw).digest('base64url') }; served.set(key, e); }
  const accept = String(req.headers['accept-encoding'] || ''), packable = PACKABLE.test(headers['Content-Type']) && e.raw.length > 1000;
  const enc = !packable ? '' : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : '';
  // Punkt vor der Endung: Ein „-gzip“ würde Caddy aus der Rückfrage des Browsers herausschneiden
  const h = { ...headers, ETag: `"${e.tag}${enc && '.' + enc}"`, Vary: [headers.Vary, 'Accept-Encoding'].filter(Boolean).join(', ') };
  if (String(req.headers['if-none-match'] || '').split(',').some(t => t.trim().replace(/^W\//, '') === h.ETag)) { res.writeHead(304, h); return res.end(); }
  let body = e.raw;
  if (enc) { body = e[enc] ||= enc === 'br' ? zlib.brotliCompressSync(e.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: e.raw.length } }) : zlib.gzipSync(e.raw, { level: 9 }); h['Content-Encoding'] = enc; }
  res.writeHead(200, { ...h, 'Content-Length': body.length }); res.end(body);
}

// ---------- Seiten ----------
const MSG_HEADERS = { 'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(self)',
  'Content-Security-Policy': SEC['Content-Security-Policy'].replace("img-src 'self' data:", "img-src 'self' data: blob:") + "; media-src 'self' blob:" };
// Mikrofon nur dort, wo es gebraucht wird: im Messenger und auf allen Seiten eines Kontos mit KI-Assistent
function servePage(q, res, file, user) {
  const mic = user && canApp(user, 'ki') ? { 'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(self)' } : {};
  const fp = path.join(PUB, file); if (!fs.existsSync(fp)) return page(res, 404, 'Nicht gefunden', 'Diese Seite gibt es nicht.');
  const lang = langOf(q.req, user);
  deliver(q.req, res, `seite:${file}:${lang}`, fp, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache', Vary: 'Cookie', ...SEC, ...mic, ...(file === 'apps/messenger.html' ? MSG_HEADERS : {}) }, raw => Buffer.from(L.inject(raw.toString('utf8'), lang)));
}
async function handle(req, res) {
  trackRequest(req, res);
  let url, p; try { url = new URL(req.url, 'http://x'); p = decodeURIComponent(url.pathname); } catch { return err(res, 400, 'Ungültiger Pfad'); }
  const q = { req, url };
  try {
    // Unverschlüsselt nur direkt am Laptop (localhost). Alles andere wird auf HTTPS umgeleitet.
    if (!isHttps(req) && process.env.WB_ALLOW_HTTP !== '1') {
      const host = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
      if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
        res.writeHead(301, { Location: `https://${host}${viaProxy(req) || String(process.env.WB_HTTPS_PUBLIC_PORT || HTTPS_PORT) === '443' ? '' : ':' + (process.env.WB_HTTPS_PUBLIC_PORT || HTTPS_PORT)}${req.url}`, ...SEC }); return res.end(); }
    }
    if (isHttps(req) && viaProxy(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (p.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (req.headers['x-wb'] !== '1') return err(res, 403, 'CSRF-Schutz: Header fehlt');
        const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) return err(res, 403, 'Fremde Herkunft');
      }
      const r = routes.find(r => r.method === req.method && r.re.test(p)); if (!r) return err(res, 404, 'Unbekannte API');
      if (r.open && !rateOk(ipOf(req))) { if (/^\/api\/auth\/(login|reset|setup)$/.test(p)) loginLog(req, '', 'tempolimit'); return err(res, 429, 'Zu viele Anfragen, bitte kurz warten'); }
      if (!r.open) {
        const s = getSession(req, res); if (!s) return err(res, 401, 'Nicht angemeldet'); q.sess = s; q.u = s.u;
        if (s.u.mustChange && !r.anyState) return err(res, 403, 'Bitte zuerst das Passwort ändern');
        if (setup2fa(s.u) && !r.anyState) return send(res, 403, { error: 'Bitte zuerst Zwei-Faktor einrichten', setup2fa: true });
        if (r.admin && !s.u.admin) return err(res, 403, 'Nur für Admins');
        if (r.app && !canApp(s.u, r.app)) return err(res, 403, 'Kein Zugriff auf diese App');
      }
      return await r.fn(q, res, p.match(r.re));
    }
    const words = p.match(/^\/assets\/i18n\/([a-z]{2})\.js$/);
    if (words) { const js = L.script(words[1]); if (!js) return send(res, 404, 'nicht gefunden', 'text/plain');
      // Die Adresse trägt eine Versionsnummer (?v=…), deshalb darf der Browser die Wörterliste behalten
      return deliver(req, res, 'woerter:' + words[1], __filename, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': url.searchParams.get('v') === L.version ? 'private, max-age=31536000, immutable' : 'no-cache', ...SEC }, () => Buffer.from(js)); }
    if (p.startsWith('/assets/') || p === '/favicon.ico' || p === '/manifest.webmanifest' || p === '/sw.js') {
      const fp = path.normalize(path.join(PUB, p)); if (!fp.startsWith(PUB + path.sep) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) return send(res, 404, 'nicht gefunden', 'text/plain');
      return deliver(req, res, fp, fp, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SEC });
    }
    if (p === '/login' || p === '/login.html') { if (users.length && getSession(req, res) && !url.searchParams.has('bye')) { res.writeHead(302, { Location: '/' }); return res.end(); } return servePage(q, res, 'login.html'); }
    const s = getSession(req, res);
    if (!s) { res.writeHead(302, { Location: '/login?next=' + encodeURIComponent(p) }); return res.end(); }
    res.wbLang = langOf(req, s.u);
    const dl = p.startsWith('/download/') && p.slice(10);
    if (dl && Object.hasOwn(DOWNLOADS, dl)) {
      const st = dlStat(dl); if (!st) return page(res, 404, 'Nicht gefunden', 'Diese Seite gibt es nicht.');
      res.writeHead(200, { ...SEC, 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Content-Disposition': `attachment; filename="${dl}"`, 'Cache-Control': 'private, no-store' });
      return fs.createReadStream(path.join(DL_DIR, dl)).on('error', () => res.destroy()).pipe(res);
    }
    if (p === '/' || p === '/index.html') { if (locked(s.u)) { res.writeHead(302, { Location: '/apps/konto' }); return res.end(); } return servePage(q, res, 'index.html', s.u); }
    const m = p.match(/^\/apps\/([a-z]+)(\.html)?$/);
    if (m) {
      const id = m[1];
      if (locked(s.u) && id !== 'konto') { res.writeHead(302, { Location: '/apps/konto' }); return res.end(); }
      if (id === 'admin' && !s.u.admin) return page(res, 403, 'Kein Zugriff', 'Die Verwaltung ist nur für Admins.');
      if (id !== 'konto' && id !== 'admin' && !canApp(s.u, id)) return page(res, 403, 'Kein Zugriff', 'Für diese Seite hast du keine Berechtigung. Frag den Admin, falls du sie brauchst.');
      return servePage(q, res, `apps/${id}.html`, s.u);
    }
    return page(res, 404, 'Nicht gefunden', 'Diese Seite gibt es nicht.');
  } catch (e) { console.error(e); if (!res.headersSent) err(res, 500, e.message); }
}

// Große Anhänge brauchen bei langsamer Leitung länger als die üblichen 5 Minuten. Alle anderen Anfragen behalten diese Frist.
function serve(server) {
  server.requestTimeout = 3 * 3600e3; // 1 GB braucht bei 1 Mbit/s gut zwei Stunden
  server.prependListener('request', req => { if (req.method === 'GET' || /^\/api\/msg\/file\//.test(req.url)) return;
    const t = setTimeout(() => { if (!req.complete) req.destroy(); }, 5 * 60e3); t.unref(); req.once('close', () => clearTimeout(t)); });
  return server;
}
serve(http.createServer(handle)).listen(PORT, '0.0.0.0', () => console.log(`Werkbank: http://localhost:${PORT}`));
if (TRUST_PROXY) serve(http.createServer(handle)).listen(PROXY_PORT, '0.0.0.0', () => console.log(`Werkbank: interner Eingang für Caddy auf Port ${PROXY_PORT}`));

// HTTPS mit selbst signiertem Zertifikat (für Zugriff aus dem Heimnetz – Browser-Kryptografie braucht eine sichere Verbindung)
try {
  const kf = path.join(DATA, 'tls/key.pem'), cf = path.join(DATA, 'tls/cert.pem');
  const san = process.env.WB_TLS_SAN || 'DNS:localhost,IP:127.0.0.1';
  const sanFile = path.join(DATA, 'tls/san.txt');
  if (!fs.existsSync(cf) || readJSON(sanFile, '') !== san) {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-days', '825', '-subj', '/CN=Werkbank', '-addext', 'subjectAltName=' + san, '-keyout', kf, '-out', cf], { stdio: 'ignore' });
    writeJSON(sanFile, san); console.log('TLS-Zertifikat erzeugt für', san);
  }
  const tlsOpts = { key: fs.readFileSync(kf), cert: fs.readFileSync(cf), minVersion: 'TLSv1.2' };
  serve(https.createServer(tlsOpts, handle)).listen(HTTPS_PORT, '0.0.0.0', () => console.log(`Werkbank: https://localhost:${HTTPS_PORT}`));
} catch (e) { console.log('HTTPS nicht aktiv (openssl fehlt?):', e.message); }
