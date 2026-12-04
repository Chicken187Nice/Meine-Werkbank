// Web-Push für die installierte App: Benachrichtigung bei neuen Messenger-Nachrichten, auch wenn die App geschlossen ist.
// Ohne Zusatzpakete: Verschlüsselung nach RFC 8291 (aes128gcm), Absendernachweis nach RFC 8292 (VAPID).
// Die Meldung läuft über den Push-Dienst des Browsers (Google, Mozilla, Apple, Microsoft). Der sieht nur Geheimtext;
// darin steht nur, von wem eine Nachricht kam, nie ihr Inhalt (den kennt auch der Server nicht).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const b64 = b => Buffer.from(b).toString('base64url'), un = s => Buffer.from(String(s || ''), 'base64url');
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

// fix: nur für den Prüfwert aus RFC 8291 (fester Schlüssel und Salz)
function encrypt(plain, p256dh, auth, fix = {}) {
  const ua = un(p256dh), eph = crypto.createECDH('prime256v1');
  if (fix.key) eph.setPrivateKey(un(fix.key)); else eph.generateKeys();
  const as = eph.getPublicKey(), salt = fix.salt ? un(fix.salt) : crypto.randomBytes(16);
  const ikm = hkdf(un(auth), eph.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12));
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(plain), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, body]);
}
function vapidHeader(vapid, endpoint, subject) {
  const part = o => b64(JSON.stringify(o));
  const data = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject });
  const sig = crypto.sign('sha256', Buffer.from(data), { key: crypto.createPrivateKey({ key: vapid.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64(sig)}, k=${vapid.pub}`;
}
// Nur die bekannten Push-Dienste: Die Adresse kommt vom Browser, der Server darf damit nicht beliebige Ziele aufrufen
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;
const goodEndpoint = e => { try { const u = new URL(e); return typeof e === 'string' && e.length < 1000 && u.protocol === 'https:' && !u.port && !u.username && HOSTS.test(u.hostname); } catch { return false; } };

function setup({ on, send, err, json, DATA, readJSON, writeJSON, sessionAlive, fetcher = fetch }) {
  const FILE = path.join(DATA, 'push.json');
  const db = readJSON(FILE, null) || {};
  if (!db.vapid) { const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); const jwk = privateKey.export({ format: 'jwk' });
    db.vapid = { jwk, pub: b64(Buffer.concat([Buffer.from([4]), un(jwk.x), un(jwk.y)])) }; db.subs = []; }
  const save = () => { writeJSON(FILE, db); try { fs.chmodSync(FILE, 0o600); } catch {} };
  save();
  const SUBJECT = process.env.WB_PUSH_SUBJECT || 'mailto:admin@example.com';
  const drop = test => { const n = db.subs.length; db.subs = db.subs.filter(s => !test(s)); if (db.subs.length !== n) save(); };

  // Meldung an alle Geräte eines Kontos, deren Anmeldung noch gilt. Abgemeldet = keine Meldungen mehr.
  async function notify(uid, message) {
    drop(s => !sessionAlive(s.session, s.uid));
    const results = await Promise.all(db.subs.filter(s => s.uid === uid).map(async s => {
      try {
        const r = await fetcher(s.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: encrypt(JSON.stringify({ ...s.text && { title: s.text.title }, hint: s.text?.body, ...message }), s.p256dh, s.auth),
          headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapidHeader(db.vapid, s.endpoint, SUBJECT) } });
        if (r.status === 404 || r.status === 410) drop(x => x === s); else if (r.status >= 300) console.error('Push abgelehnt:', new URL(s.endpoint).hostname, r.status);
        return r.status < 300;
      } catch (e) { console.error('Push nicht gesendet:', e.message); return false; }
    }));
    return results.filter(Boolean).length;
  }

  const ms = { app: 'messenger' };
  on('GET', /^\/api\/push\/key$/, (q, res) => send(res, 200, { key: db.vapid.pub }), ms);
  on('POST', /^\/api\/push\/subscribe$/, async (q, res) => {
    const b = await json(q.req), k = b.keys || {};
    if (!goodEndpoint(b.endpoint) || un(k.p256dh).length !== 65 || un(k.p256dh)[0] !== 4 || un(k.auth).length !== 16) return err(res, 400, 'Dieses Gerät lässt sich nicht für Benachrichtigungen anmelden');
    try { encrypt('x', k.p256dh, k.auth); } catch { return err(res, 400, 'Dieses Gerät lässt sich nicht für Benachrichtigungen anmelden'); }
    const word = v => String(v || '').slice(0, 60);
    db.subs = db.subs.filter(s => s.endpoint !== b.endpoint);
    const mine = db.subs.filter(s => s.uid === q.u.id); if (mine.length >= 10) db.subs.splice(db.subs.indexOf(mine[0]), 1);
    db.subs.push({ uid: q.u.id, session: q.sess.key, endpoint: b.endpoint, p256dh: k.p256dh, auth: k.auth, text: { title: word(b.title), body: word(b.body) }, t: Date.now() }); save(); send(res, 200, { ok: true });
  }, ms);
  on('POST', /^\/api\/push\/unsubscribe$/, async (q, res) => { const b = await json(q.req); drop(s => s.uid === q.u.id && s.endpoint === b.endpoint); send(res, 200, { ok: true }); }, ms);
  let lastTest = new Map();
  on('POST', /^\/api\/push\/test$/, async (q, res) => {
    if (Date.now() - (lastTest.get(q.u.id) || 0) < 10e3) return err(res, 429, 'Zu viele Anfragen, bitte kurz warten'); lastTest.set(q.u.id, Date.now());
    send(res, 200, { sent: await notify(q.u.id, { from: 'Werkbank', tag: 'test', url: '/apps/konto' }) });
  }, ms);
  return { notify, forget: uid => drop(s => s.uid === uid) };
}
module.exports = Object.assign(setup, { encrypt, vapidHeader, goodEndpoint });
