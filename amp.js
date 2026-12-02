// AMP (CubeCoders, Spielserver) in der Werkbank, nur für Admins. Der Browser spricht nur mit der Werkbank:
// - Jeder Admin meldet sich einmal mit seinem eigenen AMP-Konto an. Gespeichert wird nur das „Angemeldet bleiben“-Token,
//   auf dem Server, außerhalb der Nutzerdaten. Es wird nie an den Browser geschickt. Passwort und Code werden nicht gespeichert.
// - Erreichbar sind nur die hier aufgezählten Funktionen: Instanzen ansehen, starten, stoppen, neu starten, Konsole.
//   Anlegen, Löschen, Dateien, Konten und Einstellungen bleiben in AMP selbst.
// - Antworten werden auf ausgewählte Felder gekürzt. Jede Aktion steht im Protokoll.
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = ({ on, send, err, json, DATA, log, ipOf, lockLeft, recordFail, clearFails, slow }) => {
  const BASE = (process.env.WB_AMP_URL || '').replace(/\/+$/, '');
  const FILE = path.join(DATA, 'amp.json');
  let links = {}; try { links = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
  const save = () => { const t = FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(links), { mode: 0o600 }); fs.renameSync(t, FILE); };

  class AmpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
  const str = (v, n = 200) => v == null ? '' : String(v).slice(0, n);
  const num = v => Number.isFinite(+v) ? +v : 0;
  // Neuere AMP-Fassungen packen manche Antworten in { result: … }
  const unwrap = r => r && typeof r === 'object' && !Array.isArray(r) && 'result' in r && Object.keys(r).length === 1 ? r.result : r;
  const denied = r => !!r && typeof r === 'object' && /unauthor|session/i.test(String(r.Title || ''));

  async function raw(pathname, body, session, timeout = 15000) {
    if (!BASE) throw new AmpError(503, 'AMP ist nicht eingerichtet (WB_AMP_URL fehlt)');
    let r, text;
    try {
      r = await fetch(`${BASE}/API/${pathname}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session.id } : {}) },
        body: JSON.stringify({ ...body, ...(session ? { SESSIONID: session.id } : {}) }) });
      text = await r.text();
    } catch { throw new AmpError(502, 'AMP ist gerade nicht erreichbar'); }
    // AMP kann die Sitzungskennung unterwegs erneuern
    const next = /^Bearer (.+)$/.exec(r.headers.get('authorization') || ''); if (session && next) session.id = next[1];
    if (r.status === 401 || r.status === 403) return { Title: 'Unauthorized Access' };
    if (!r.ok) throw new AmpError(502, 'AMP antwortet mit Fehler ' + r.status);
    try { return text ? JSON.parse(text) : null; } catch { throw new AmpError(502, 'Unverständliche Antwort von AMP'); }
  }

  // ---------- Sitzungen (nur im Arbeitsspeicher) ----------
  const sessions = new Map(); // uid -> { id, inst: Map(instanz -> { id }), con: Map(instanz -> Zeilen) }
  const pending = new Map();  // gleichzeitige Anfragen melden sich nur einmal an
  const once = (key, make) => { if (!pending.has(key)) pending.set(key, make().finally(() => pending.delete(key))); return pending.get(key); };
  const relogin = msg => new AmpError(409, msg, { relogin: true });

  function session(uid) {
    const s = sessions.get(uid); if (s) return s;
    return once(uid, async () => {
      const l = links[uid]; if (!l) throw relogin('Noch nicht mit AMP verbunden');
      const r = await raw('Core/Login', { username: l.user, password: '', token: l.token, rememberMe: true });
      if (links[uid] !== l) throw relogin('Noch nicht mit AMP verbunden'); // inzwischen getrennt
      // Nur eine klare Absage verwirft die Verbindung, ein Ausfall oder eine Fehlermeldung nicht
      if (r && r.success === false) { delete links[uid]; save(); throw relogin('AMP-Anmeldung abgelaufen, bitte neu verbinden'); }
      if (!r || !r.success || !r.sessionID) throw new AmpError(502, 'Unverständliche Antwort von AMP');
      if (r.rememberMeToken) { l.token = String(r.rememberMeToken); save(); }
      const fresh = { id: String(r.sessionID), inst: new Map(), con: sessions.get(uid)?.con || new Map() };
      sessions.set(uid, fresh); return fresh;
    });
  }
  // Anfrage an die Hauptinstanz; bei abgelaufener Sitzung einmal neu anmelden
  async function call(uid, api, body = {}) {
    for (let n = 0; ; n++) {
      const s = await session(uid), r = await raw(api, body, s);
      if (!denied(r)) return check(r);
      if (sessions.get(uid) === s) sessions.delete(uid);
      if (n) throw new AmpError(403, 'Dein AMP-Konto darf das nicht');
    }
  }
  function check(r) {
    if (r && typeof r === 'object' && r.Title && r.Message) throw new AmpError(502, 'AMP meldet: ' + str(r.Message, 200));
    const x = unwrap(r);
    if (x && typeof x === 'object' && x.Status === false) throw new AmpError(502, 'AMP lehnt das ab: ' + str(x.Reason || 'ohne Begründung', 200));
    return x;
  }
  // Anfrage an eine einzelne Instanz (über die Hauptinstanz weitergereicht)
  async function instance(uid, iid, api, body = {}) {
    for (let n = 0; ; n++) {
      const main = await session(uid);
      let s = main.inst.get(iid);
      if (!s) s = await once(uid + '/' + iid, async () => {
        const m = await call(uid, 'ADSModule/ManageInstance', { InstanceId: iid });
        if (!m || typeof m.Result !== 'string' || !m.Result) throw new AmpError(502, 'AMP gibt für diese Instanz keinen Zugang');
        const r = await raw(`ADSModule/Servers/${iid}/API/Core/Login`, { username: links[uid]?.user || '', password: '', token: m.Result, rememberMe: false }, { id: '' });
        if (!r || !r.success || !r.sessionID) throw new AmpError(403, 'Die Instanz lehnt die Anmeldung ab');
        const made = { id: String(r.sessionID) }; (sessions.get(uid) || main).inst.set(iid, made); return made;
      });
      const r = await raw(`ADSModule/Servers/${iid}/API/${api}`, body, s);
      if (!denied(r)) return check(r);
      sessions.get(uid)?.inst.delete(iid); main.inst.delete(iid);
      if (n) throw new AmpError(403, 'Dein AMP-Konto darf das nicht');
    }
  }

  // ---------- Felder auswählen ----------
  const STATES = { '-1': 'unbekannt', 0: 'gestoppt', 5: 'startet', 7: 'startet', 10: 'startet', 20: 'online', 30: 'startet neu', 40: 'stoppt', 45: 'schläft ein', 50: 'schläft', 60: 'wartet', 70: 'wird installiert',
    75: 'wird aktualisiert', 80: 'wartet auf Eingabe', 100: 'Fehler', 200: 'gesperrt', 250: 'Wartung', 999: 'unbekannt' };
  const metric = (m, key) => { const x = m && m[key]; return x ? { value: num(x.RawValue), max: num(x.MaxValue), percent: Math.round(num(x.Percent)), units: str(x.Units, 12) } : null; };
  function view(x) {
    const state = Number.isInteger(x.AppState) ? x.AppState : -1, running = !!x.Running;
    return { id: str(x.InstanceID, 40), name: str(x.InstanceName, 80), title: str(x.FriendlyName || x.InstanceName, 80), game: str(x.ModuleDisplayName || x.Module, 60), running, state: running ? state : 0,
      zustand: x.Suspended ? 'gesperrt' : !running ? 'Instanz aus' : STATES[state] || 'unbekannt', suspended: !!x.Suspended,
      cpu: running ? metric(x.Metrics, 'CPU Usage') : null, mem: running ? metric(x.Metrics, 'Memory Usage') : null, players: running ? metric(x.Metrics, 'Active Users') : null,
      endpoint: str((x.ApplicationEndpoints || [])[0]?.Endpoint, 80) };
  }
  async function instances(uid) {
    const r = await call(uid, 'ADSModule/GetInstances');
    if (!Array.isArray(r)) throw new AmpError(502, 'Unverständliche Antwort von AMP');
    return r.flatMap(t => t?.AvailableInstances || []).filter(x => x && UUID.test(x.InstanceID) && !/^ADS(Module)?$/.test(x.Module)).map(view)
      .sort((a, b) => b.running - a.running || (b.state === 20) - (a.state === 20) || a.title.localeCompare(b.title, 'de'));
  }
  const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  // Nur Instanzen, die AMP diesem Konto selbst nennt
  async function find(uid, iid) { const x = (await instances(uid)).find(i => i.id === iid); if (!x) throw new AmpError(404, 'Diese Instanz gibt es nicht'); return x; }

  // Alle Routen: nur Admins mit der Kachel, Fehler einheitlich melden
  const route = (method, re, fn) => on(method, re, async (q, res, m) => {
    try { await fn(q, res, m); }
    catch (e) { if (!(e instanceof AmpError)) throw e; if (!res.headersSent) send(res, e.status, { error: e.message, ...e.extra }); }
  }, { app: 'amp', admin: true });

  // ---------- Verbinden ----------
  route('GET', /^\/api\/amp\/status$/, async (q, res) => {
    let reachable = false;
    if (BASE) try { reachable = !!(await raw('Core/GetModuleInfo', {}, null, 5000)); } catch {}
    const l = links[q.u.id];
    send(res, 200, { configured: !!BASE, reachable, connected: !!l, user: l ? l.user : '' });
  });
  route('POST', /^\/api\/amp\/login$/, async (q, res) => {
    const b = await json(q.req), name = String(b.user || '').trim(), pw = String(b.pass || ''), code = String(b.code || '').replace(/\s/g, '');
    if (!name || !pw || name.length > 100 || pw.length > 200 || code.length > 20) return err(res, 400, 'Bitte AMP-Name und Passwort eingeben');
    const ip = ipOf(q.req), keys = ['amp:' + q.u.id, 'amp:ip-' + ip]; const wait = lockLeft(keys);
    if (wait) { await slow(); return err(res, 429, `Zu viele Fehlversuche. Bitte in ${wait} Min. erneut versuchen.`); }
    const r = await raw('Core/Login', { username: name, password: pw, token: code, rememberMe: true });
    // Ergebnis 40 = AMP verlangt den Code der Zwei-Faktor-Anmeldung
    if (r && !r.success && r.result === 40 && !code) return send(res, 200, { need2fa: true });
    if (!r || !r.success) {
      if (r && r.result === 45) return err(res, 400, 'Richte zuerst in AMP selbst die Zwei-Faktor-Anmeldung ein');
      if (r && r.result === 20) return err(res, 400, 'Ändere zuerst in AMP selbst dein Passwort');
      recordFail('amp', q.u.id); recordFail('amp', 'ip-' + ip); log('amp-fehler', q.u.name, ip); await slow();
      return err(res, 400, code ? 'AMP lehnt die Anmeldung ab. Stimmt der Code?' : 'AMP lehnt Name oder Passwort ab');
    }
    if (!r.sessionID || !r.rememberMeToken) return err(res, 502, 'AMP hat kein dauerhaftes Zugangs-Token geliefert');
    links[q.u.id] = { user: str(r.userInfo?.Username || name, 100), token: String(r.rememberMeToken), since: new Date().toISOString(), ...(links[q.u.id]?.watch ? { watch: links[q.u.id].watch } : {}) }; save();
    sessions.set(q.u.id, { id: String(r.sessionID), inst: new Map(), con: new Map() });
    clearFails(...keys); log('amp-verbunden', q.u.name, ip, links[q.u.id].user);
    send(res, 200, { ok: true, user: links[q.u.id].user });
  });
  // Trennen: alle Sitzungen bei AMP beenden und das Token wegwerfen
  async function forget(uid) {
    const s = sessions.get(uid); sessions.delete(uid); const had = !!links[uid]; delete links[uid]; if (had) save();
    if (!s) return;
    for (const [iid, x] of s.inst) raw(`ADSModule/Servers/${iid}/API/Core/Logout`, {}, x, 5000).catch(() => {});
    try { await raw('Core/Logout', {}, s, 5000); } catch {}
  }
  route('POST', /^\/api\/amp\/logout$/, async (q, res) => { await forget(q.u.id); log('amp-getrennt', q.u.name, ipOf(q.req)); send(res, 200, { ok: true }); });

  // ---------- Ansehen ----------
  route('GET', /^\/api\/amp\/instances$/, async (q, res) => { const w = links[q.u.id]?.watch || []; send(res, 200, { instances: (await instances(q.u.id)).map(x => ({ ...x, watch: w.includes(x.id) })) }); });
  // Überwachung: angehakte Server melden sich auf der Startseite, wenn sie nicht online sind
  route('POST', /^\/api\/amp\/watch$/, async (q, res) => {
    const b = await json(q.req), l = links[q.u.id]; if (!l) throw relogin('Noch nicht mit AMP verbunden');
    if (typeof b.id !== 'string' || !UUID.test(b.id) || typeof b.on !== 'boolean') throw new AmpError(400, 'Ungültige Angabe');
    const w = new Set(l.watch || []); if (b.on) { await find(q.u.id, b.id); w.add(b.id); } else w.delete(b.id);
    l.watch = [...w].slice(0, 100); save(); alerts.delete(q.u.id); send(res, 200, { ok: true });
  });
  const alerts = new Map(); // uid -> { t, list }, kurz zwischengespeichert, damit die Startseite AMP nicht ständig fragt
  route('GET', /^\/api\/amp\/alerts$/, async (q, res) => {
    const w = links[q.u.id]?.watch || [], c = alerts.get(q.u.id);
    if (!w.length) return send(res, 200, { watching: 0, down: [] });
    if (c && Date.now() - c.t < 20000) return send(res, 200, c.out);
    let out; try { const all = await instances(q.u.id), mine = all.filter(x => w.includes(x.id));
      out = { watching: mine.length, down: mine.filter(x => !(x.running && x.state === 20)).map(x => ({ id: x.id, title: x.title, zustand: x.zustand, mid: x.running && [5, 7, 10, 30, 70, 75].includes(x.state) })) }; }
    catch (e) { if (!(e instanceof AmpError)) throw e; if (e.status === 409) return send(res, 409, { error: e.message }); out = { watching: w.length, down: [{ id: '', title: 'AMP', zustand: 'nicht erreichbar', mid: false }] }; }
    alerts.set(q.u.id, { t: Date.now(), out }); send(res, 200, out);
  });
  // Konsole und Spieler einer Instanz. AMP liefert nur Neues seit der letzten Frage, deshalb merkt sich die Werkbank die letzten Zeilen.
  route('GET', /^\/api\/amp\/instance\/([0-9a-fA-F-]{36})$/, async (q, res, m) => {
    const x = await find(q.u.id, m[1]); x.watch = (links[q.u.id]?.watch || []).includes(x.id); const out = { instance: x, lines: [], players: [] };
    if (!x.running || x.suspended) return send(res, 200, out);
    const up = await instance(q.u.id, x.id, 'Core/GetUpdates');
    const s = await session(q.u.id), lines = s.con.get(x.id) || [];
    for (const e of up?.ConsoleEntries || []) lines.push({ t: str(e.Timestamp, 40), source: str(e.Source, 60), text: str(e.Contents, 1000) });
    s.con.set(x.id, lines.splice(Math.max(0, lines.length - 300)));
    out.lines = s.con.get(x.id);
    if (Number.isInteger(up?.Status?.State)) { x.state = up.Status.State; x.zustand = STATES[x.state] || 'unbekannt'; }
    if (x.state === 20) try { const users = await instance(q.u.id, x.id, 'Core/GetUserList'); out.players = Object.values(users || {}).filter(v => typeof v === 'string').slice(0, 200).map(v => str(v, 60)); } catch {}
    send(res, 200, out);
  });

  // ---------- Steuern ----------
  const ACTIONS = {
    'instanz-start': ['ADSModule/StartInstance', false], 'instanz-stop': ['ADSModule/StopInstance', false], 'instanz-neustart': ['ADSModule/RestartInstance', false],
    start: ['Core/Start', true], stop: ['Core/Stop', true], neustart: ['Core/Restart', true]
  };
  route('POST', /^\/api\/amp\/instance\/([0-9a-fA-F-]{36})\/(instanz-start|instanz-stop|instanz-neustart|start|stop|neustart)$/, async (q, res, m) => {
    const x = await find(q.u.id, m[1]), [api, inner] = ACTIONS[m[2]];
    if (x.suspended) throw new AmpError(409, 'Diese Instanz ist in AMP gesperrt');
    if (inner && !x.running) throw new AmpError(409, 'Starte zuerst die Instanz');
    log('amp-aktion', q.u.name, ipOf(q.req), `${x.title} · ${m[2]}`);
    if (inner) await instance(q.u.id, x.id, api); else await call(q.u.id, api, { InstanceName: x.name });
    send(res, 200, { ok: true });
  });
  route('POST', /^\/api\/amp\/instance\/([0-9a-fA-F-]{36})\/konsole$/, async (q, res, m) => {
    const b = await json(q.req), text = String(b.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    if (!text || text.length > 500) throw new AmpError(400, 'Befehl: 1 bis 500 Zeichen');
    const x = await find(q.u.id, m[1]); if (!x.running) throw new AmpError(409, 'Starte zuerst die Instanz');
    log('amp-befehl', q.u.name, ipOf(q.req), `${x.title} · ${text.slice(0, 120)}`);
    await instance(q.u.id, x.id, 'Core/SendConsoleMessage', { message: text });
    send(res, 200, { ok: true });
  });

  return { forget };
};
