// Tickets: Jedes Konto kann Fehler melden und sieht nur die eigenen Tickets. Admins sehen alle,
// antworten, setzen den Stand und löschen. Beim Anlegen gilt ein festes Formular, danach läuft ein Chat.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = ({ on, send, err, json, DATA, log, ipOf, readJSON, writeJSON, findUser, shownName }) => {
  const FILE = path.join(DATA, 'tickets.json');
  const db = readJSON(FILE, { nr: 0, list: [] });
  const save = () => writeJSON(FILE, db);

  // Die Felder des Formulars: [Pflicht-Mindestlänge, Höchstlänge]
  const TEXT = { titel: [4, 100], passiert: [10, 4000], erwartet: [0, 2000], schritte: [3, 4000] };
  const NAMES = { titel: 'Titel', passiert: 'Was ist passiert?', erwartet: 'Was hättest du erwartet?', schritte: 'So kann man es nachstellen' };
  const CHOICE = { schwere: ['blockiert', 'stört', 'kleinigkeit'], geraet: ['pc', 'handy', 'tablet'] };
  const ARTEN = ['bug', 'vorschlag', 'wunsch', 'frage', 'sonstiges']; // Kategorie; nur 'bug' braucht das ganze Formular
  const STATUS = ['offen', 'arbeit', 'erledigt'];
  const MAX_OPEN = 30, PER_HOUR = 10, MAX_MSGS = 300, MAX_ALL = 2000, MSG_LEN = 4000, NOTE_LEN = 2000, MAX_NOTES = 100;
  // Zeilenumbrüche bleiben, übrige Steuerzeichen fliegen raus
  const clean = v => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();

  const who = id => { const u = findUser(id); return u ? shownName(u) : 'gelöschtes Konto'; };
  // Ungelesen = Nachrichten oder Statuswechsel anderer seit dem letzten Öffnen; für Admins zählt auch ein neues Ticket
  const unread = (t, uid) => { const seen = t.seen[uid] || 0; return t.msgs.filter(m => m.uid !== uid && m.t > seen).length + (t.uid !== uid && !seen ? 1 : 0); };
  const head = (t, uid) => ({ id: t.id, nr: t.nr, titel: t.titel, art: t.art || 'bug', bereich: t.bereich, schwere: t.schwere, status: t.status, von: who(t.uid), created: t.created, updated: t.updated, antworten: t.msgs.filter(m => !m.status).length, neu: unread(t, uid) });
  const full = (t, uid) => ({ ...head(t, uid), geraet: t.geraet, browser: t.ua, passiert: t.passiert, erwartet: t.erwartet, schritte: t.schritte,
    msgs: t.msgs.map(m => ({ id: m.id, von: who(m.uid), ich: m.uid === uid, admin: !!m.admin, t: m.t, ...(m.status ? { status: m.status } : { text: m.text }) })) });
  // Interne Notizen stehen nur in den Antworten der Verwaltung, nie in full(): die meldende Person bekommt sie nie
  const forAdmin = (t, uid) => ({ ...full(t, uid), notizen: (t.notes || []).map(n => ({ id: n.id, von: who(n.uid), t: n.t, text: n.text, fertig: !!n.done })) });
  const noteError = (t, text) => text.length > NOTE_LEN ? `Notiz: höchstens ${NOTE_LEN} Zeichen` : text && (t.notes || []).length >= MAX_NOTES ? 'Dieses Ticket hat zu viele Notizen' : '';
  // Notizen ändern weder „updated“ noch den Verlauf, damit die meldende Person nichts davon merkt
  const addNote = (t, uid, text, done) => (t.notes ||= []).push({ id: crypto.randomBytes(6).toString('hex'), uid, t: Date.now(), text, done: done || undefined });
  const sorted = (list, uid) => list.map(t => head(t, uid)).sort((a, b) => (a.status === 'erledigt') - (b.status === 'erledigt') || b.updated - a.updated);
  // Öffnen merkt sich den Zeitpunkt; gespeichert wird nur, wenn es etwas Neues gab
  function open(res, t, uid, view = full) {
    const out = view(t, uid);
    if (!t.seen[uid] || out.neu) { t.seen[uid] = Date.now(); save(); }
    send(res, 200, out);
  }
  const now = t => t.updated = Math.max(Date.now(), t.updated + 1); // Zeiten steigen immer, auch zweimal in derselben Millisekunde
  const push = (t, m) => { const at = now(t); t.msgs.push({ id: crypto.randomBytes(6).toString('hex'), t: at, ...m }); t.seen[m.uid] = at; };

  async function message(q, res, t, admin) {
    const text = clean((await json(q.req)).text);
    if (!text || text.length > MSG_LEN) return err(res, 400, `Nachricht: 1 bis ${MSG_LEN} Zeichen`);
    if (t.msgs.filter(m => !m.status).length >= MAX_MSGS) return err(res, 400, 'Dieses Ticket ist voll, bitte ein neues anlegen');
    if (t.msgs.filter(m => m.uid === q.u.id && m.t > Date.now() - 60e3).length >= 20) return err(res, 429, 'Zu viele Anfragen, bitte kurz warten');
    // Schreibt die meldende Person in ein erledigtes Ticket, ist es wieder offen
    if (t.status === 'erledigt' && !admin) { t.status = 'offen'; push(t, { uid: q.u.id, status: 'offen' }); }
    push(t, { uid: q.u.id, text, admin: admin || undefined }); save(); send(res, 200, (admin ? forAdmin : full)(t, q.u.id));
  }

  // ---------- Eigene Tickets (jedes Konto) ----------
  const mine = { app: 'tickets' };
  const own = (q, id) => db.list.find(t => t.id === id && t.uid === q.u.id);
  const gone = res => err(res, 404, 'Dieses Ticket gibt es nicht');
  on('GET', /^\/api\/tickets$/, (q, res) => send(res, 200, { tickets: sorted(db.list.filter(t => t.uid === q.u.id), q.u.id) }), mine);
  on('POST', /^\/api\/tickets$/, async (q, res) => {
    const b = await json(q.req), v = { art: b.art === undefined ? 'bug' : b.art }; // ältere Seiten ohne Kategorie melden Bugs
    if (!ARTEN.includes(v.art)) return err(res, 400, 'Bitte eine Kategorie wählen');
    const bug = v.art === 'bug';
    // Andere Kategorien brauchen nur Titel und Beschreibung; die übrigen Felder bleiben leer
    for (const [k, [min, max]] of Object.entries(TEXT)) {
      if (!bug && (k === 'erwartet' || k === 'schritte')) { v[k] = ''; continue; }
      v[k] = clean(b[k]); if (k === 'titel') v[k] = v[k].replace(/\s+/g, ' ');
      if (v[k].length < min || v[k].length > max) return err(res, 400, `Bitte „${!bug && k === 'passiert' ? 'Beschreibung' : NAMES[k]}“ ausfüllen (${min} bis ${max} Zeichen)`);
    }
    for (const [k, ok] of Object.entries(CHOICE)) { if (!bug) { v[k] = ''; continue; } if (!ok.includes(b[k])) return err(res, 400, 'Bitte alle Auswahlfelder ausfüllen'); v[k] = b[k]; }
    v.bereich = clean(b.bereich).replace(/\s+/g, ' ');
    if (!v.bereich || v.bereich.length > 40) return err(res, 400, 'Bitte alle Auswahlfelder ausfüllen');
    const all = db.list.filter(t => t.uid === q.u.id);
    if (all.filter(t => t.status !== 'erledigt').length >= MAX_OPEN) return err(res, 429, 'Du hast sehr viele offene Tickets. Warte, bis welche erledigt sind.');
    if (all.filter(t => t.created > Date.now() - 3600e3).length >= PER_HOUR) return err(res, 429, 'Zu viele neue Tickets in einer Stunde, bitte später weiter');
    if (db.list.length >= MAX_ALL) return err(res, 507, 'Der Ticket-Speicher ist voll. Ein Admin muss alte Tickets löschen.');
    const at = Date.now(), t = { id: crypto.randomBytes(8).toString('hex'), nr: ++db.nr, uid: q.u.id, ...v, ua: String(q.req.headers['user-agent'] || '').slice(0, 200), status: 'offen', created: at, updated: at, msgs: [], seen: { [q.u.id]: at } };
    db.list.push(t); save(); log('ticket-neu', q.u.name, ipOf(q.req), `#${t.nr} ${t.titel}`); send(res, 200, { id: t.id, nr: t.nr });
  }, mine);
  on('GET', /^\/api\/tickets\/([a-f0-9]{16})$/, (q, res, m) => { const t = own(q, m[1]); return t ? open(res, t, q.u.id) : gone(res); }, mine);
  on('POST', /^\/api\/tickets\/([a-f0-9]{16})\/msg$/, (q, res, m) => { const t = own(q, m[1]); return t ? message(q, res, t, false) : gone(res); }, mine);

  // ---------- Alle Tickets (Admins) ----------
  const adm = { app: 'ticketadmin', admin: true };
  const any = id => db.list.find(t => t.id === id);
  on('GET', /^\/api\/ticketadmin$/, (q, res) => send(res, 200, { tickets: sorted(db.list, q.u.id) }), adm);
  on('GET', /^\/api\/ticketadmin\/([a-f0-9]{16})$/, (q, res, m) => { const t = any(m[1]); return t ? open(res, t, q.u.id, forAdmin) : gone(res); }, adm);
  on('POST', /^\/api\/ticketadmin\/([a-f0-9]{16})\/msg$/, (q, res, m) => { const t = any(m[1]); return t ? message(q, res, t, true) : gone(res); }, adm);
  on('POST', /^\/api\/ticketadmin\/([a-f0-9]{16})\/status$/, async (q, res, m) => {
    const t = any(m[1]); if (!t) return gone(res); const b = await json(q.req), s = b.status;
    if (!STATUS.includes(s)) return err(res, 400, 'Unbekannter Status');
    const note = s === 'erledigt' ? clean(b.notiz) : '', bad = noteError(t, note); if (bad) return err(res, 400, bad);
    if (s !== t.status) {
      if (note) addNote(t, q.u.id, note, true);
      t.status = s; const last = t.msgs[t.msgs.length - 1];
      if (last && last.status && last.uid === q.u.id) t.msgs.pop(); // hin und her schalten füllt den Verlauf nicht
      push(t, { uid: q.u.id, status: s, admin: true }); save(); log('ticket-stand', q.u.name, ipOf(q.req), `#${t.nr} ${s}`);
    }
    send(res, 200, forAdmin(t, q.u.id));
  }, adm);
  on('POST', /^\/api\/ticketadmin\/([a-f0-9]{16})\/notiz$/, async (q, res, m) => {
    const t = any(m[1]); if (!t) return gone(res); const text = clean((await json(q.req)).text);
    if (t.status === 'offen' && !t.notes?.length) return err(res, 400, 'Notizen gibt es bei Tickets in Arbeit oder erledigt');
    const bad = !text ? 'Die Notiz ist leer' : noteError(t, text); if (bad) return err(res, 400, bad);
    addNote(t, q.u.id, text); save(); send(res, 200, forAdmin(t, q.u.id));
  }, adm);
  on('DELETE', /^\/api\/ticketadmin\/([a-f0-9]{16})$/, (q, res, m) => {
    const i = db.list.findIndex(t => t.id === m[1]); if (i < 0) return gone(res);
    const [t] = db.list.splice(i, 1); save(); log('ticket-gelöscht', q.u.name, ipOf(q.req), `#${t.nr} ${t.titel}`); send(res, 200, { ok: true });
  }, adm);

  return {
    // Beim Löschen eines Kontos verschwinden seine Tickets mit
    forget(uid) { const n = db.list.length; db.list = db.list.filter(t => t.uid !== uid); for (const t of db.list) delete t.seen[uid]; if (n !== db.list.length) save(); }
  };
};
