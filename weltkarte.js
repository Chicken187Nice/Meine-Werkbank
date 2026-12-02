// Weltkarte (nur Admins): wo stehen Server und Dienste, und von wo melden sich Konten an?
// Die Orte der Anmeldungen kommen aus einer lokalen IP-Ortsdatenbank (DB-IP Lite). Keine IP verlässt den Server,
// und zum Browser gehen nur Orte und Zahlen, nie IP-Adressen.
'use strict';
const path = require('path');

module.exports = ({ on, send, readLog, loginFile, loginOk, hostData, monTargets, monState }) => {
  const geo = (() => { try { return require('./geoip.js')(process.env.WB_GEOIP || '/geo/dbip-city-lite.mmdb'); } catch { return null; } })();
  // „Name|Breite|Länge“, z. B. WB_MAP_HOME=Berlin|52.5200|13.4050
  const spot = v => { const [name, lat, lon] = String(v || '').split('|'); const a = +lat, o = +lon; return name && Number.isFinite(a) && Number.isFinite(o) && Math.abs(a) <= 90 && Math.abs(o) <= 180 ? { name: name.trim().slice(0, 40), lat: a, lon: o } : null; };
  const home = spot(process.env.WB_MAP_HOME), hub = spot(process.env.WB_MAP_HUB);
  const DAYS = 30, round = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;

  function services() {
    const d = hostData('docker', 5), net = hostData('netz', 30), list = [];
    for (const c of d.containers || []) {
      const bad = c.state === 'restarting' || c.state === 'dead' || (c.health === 'unhealthy' && c.state === 'running');
      list.push({ name: String(c.name).slice(0, 40), state: c.state === 'running' ? (bad ? 'warn' : 'ok') : 'down' });
    }
    for (const t of monTargets()) { const st = monState()[t.id]; list.push({ name: String(t.name || t.target).slice(0, 40), state: !st || st.up === null ? 'warn' : st.up ? (st.warn ? 'warn' : 'ok') : 'down', kind: 'dienst' }); }
    return { list: list.slice(0, 80), devices: Array.isArray(net.devices) ? net.devices.length : 0, stale: !!d.stale };
  }

  function logins() {
    const since = Date.now() - DAYS * 864e5, groups = new Map(), unplaced = new Map();
    for (const e of readLog(loginFile)) {
      if (e.t < since || !loginOk.includes(e.r)) continue;
      const name = String(e.name || '').trim(); if (!name) continue;
      let key, spotInfo;
      if (e.s === 'heimnetz' || e.s === 'tailscale') { spotInfo = { place: e.s === 'heimnetz' ? 'Heimnetz' : 'Tailscale', lat: home?.lat, lon: home?.lon, local: e.s }; key = e.s; }
      else {
        const g = geo && e.ip ? geo.lookup(e.ip) : null, loc = g && g.location;
        if (!loc || !Number.isFinite(loc.latitude)) { unplaced.set(name.toLowerCase(), (unplaced.get(name.toLowerCase()) || 0) + 1); continue; }
        const city = (g.city && g.city.names && (g.city.names.de || g.city.names.en)) || '', country = (g.country && g.country.iso_code) || '';
        spotInfo = { place: [city, country].filter(Boolean).join(', ') || 'Unbekannt', lat: round(loc.latitude, 2), lon: round(loc.longitude, 2) }; key = spotInfo.lat + '/' + spotInfo.lon;
      }
      const id = name.toLowerCase() + '|' + key, cur = groups.get(id) || { name, ...spotInfo, source: e.s || 'internet', n: 0, last: 0 };
      cur.n++; cur.last = Math.max(cur.last, e.t); groups.set(id, cur);
    }
    return { users: [...groups.values()].sort((a, b) => b.last - a.last).slice(0, 60), unplaced: [...unplaced.entries()].map(([name, n]) => ({ name, n })) };
  }

  on('GET', /^\/api\/weltkarte$/, (q, res) => {
    const s = services(), l = logins();
    send(res, 200, { days: DAYS, geo: !!geo, home, hub, services: s.list, devices: s.devices, users: l.users, unplaced: l.unplaced,
      attribution: geo ? 'IP-Ortsdaten: DB-IP.com (CC BY 4.0), Karte: Natural Earth' : 'Karte: Natural Earth' });
  }, { app: 'karte', admin: true });
};
