// Liest eine MaxMind-DB-Datei (.mmdb, z. B. DB-IP Lite City) ohne Fremdpakete. Nur lesend, alles bleibt auf dem Server.
// Die Datei wird nicht komplett geladen: Je Abfrage werden nur wenige Seiten à 4 KB gelesen.
'use strict';
const fs = require('fs');
const net = require('net');

module.exports = file => {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  const size = fs.fstatSync(fd).size, PAGE = 4096, pages = new Map();
  const page = i => { let p = pages.get(i); if (!p) { const b = Buffer.alloc(PAGE), n = fs.readSync(fd, b, 0, PAGE, i * PAGE); p = n < PAGE ? b.subarray(0, n) : b; if (pages.size > 4000) pages.clear(); pages.set(i, p); } return p; };
  const byte = pos => page(Math.floor(pos / PAGE))[pos % PAGE];
  const bytes = (pos, n) => { const o = Buffer.alloc(n); for (let i = 0; i < n; i++) o[i] = byte(pos + i); return o; };
  const uint = (pos, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + byte(pos + i); return v; };
  const close = () => { try { fs.closeSync(fd); } catch {} };

  // Datenbereich lesen: base = Beginn des Bereichs (Zeiger sind relativ dazu)
  const decode = (base, p) => {
    const ctrl = byte(p++); let type = ctrl >> 5;
    if (type === 1) { // Zeiger
      const ss = (ctrl >> 3) & 3, vvv = ctrl & 7; let v;
      if (ss === 0) { v = vvv * 256 + byte(p); p += 1; } else if (ss === 1) { v = vvv * 65536 + uint(p, 2) + 2048; p += 2; } else if (ss === 2) { v = vvv * 16777216 + uint(p, 3) + 526336; p += 3; } else { v = uint(p, 4); p += 4; }
      return [decode(base, base + v)[0], p];
    }
    if (type === 0) type = 7 + byte(p++);
    let n = ctrl & 31;
    if (n === 29) n = 29 + byte(p++); else if (n === 30) { n = 285 + uint(p, 2); p += 2; } else if (n === 31) { n = 65821 + uint(p, 3); p += 3; }
    switch (type) {
      case 2: return [bytes(p, n).toString('utf8'), p + n];
      case 3: return [bytes(p, 8).readDoubleBE(0), p + 8];
      case 4: return [bytes(p, n), p + n];
      case 5: case 6: case 9: return [uint(p, n), p + n];
      case 8: return [n ? bytes(p, n).readInt32BE(0) : 0, p + n];
      case 7: { const o = {}; for (let i = 0; i < n; i++) { let k, v; [k, p] = decode(base, p); [v, p] = decode(base, p); o[k] = v; } return [o, p]; }
      case 11: { const a = []; for (let i = 0; i < n; i++) { let v; [v, p] = decode(base, p); a.push(v); } return [a, p]; }
      case 14: return [n === 1, p];
      case 15: return [bytes(p, 4).readFloatBE(0), p + 4];
      default: return [null, p + n];
    }
  };

  // Metadaten: stehen am Ende hinter einer festen Kennung
  const want = Buffer.from('\xab\xcd\xefMaxMind.com', 'latin1'), tailLen = Math.min(size, 131072), tail = bytes(size - tailLen, tailLen), mark = tail.lastIndexOf(want);
  if (mark < 0) { close(); return null; }
  let meta;
  try { meta = decode(size - tailLen + mark + want.length, size - tailLen + mark + want.length)[0]; } catch { close(); return null; }
  const nodes = meta.node_count, bits = meta.record_size, ip6 = meta.ip_version === 6;
  if (![24, 28, 32].includes(bits) || !nodes) { close(); return null; }
  const nodeBytes = bits / 4, dataBase = nodes * nodeBytes + 16;
  const record = (node, bit) => {
    const o = node * nodeBytes;
    if (bits === 24) return uint(o + (bit ? 3 : 0), 3);
    if (bits === 32) return uint(o + (bit ? 4 : 0), 4);
    return bit ? (byte(o + 3) & 15) * 16777216 + uint(o + 4, 3) : (byte(o + 3) >> 4) * 16777216 + uint(o, 3);
  };
  let v4Start = null;
  const startNode = () => { if (!ip6) return 0; if (v4Start === null) { let n = 0; for (let i = 0; i < 96 && n < nodes; i++) n = record(n, 0); v4Start = n; } return v4Start; };
  function toBytes(ip) {
    const v = net.isIP(ip);
    if (v === 4) return { b: ip.split('.').map(Number), v4: true };
    if (v !== 6) return null;
    const [head, rest] = ip.split('::'), part = s => (s ? s.split(':') : []).flatMap(x => { if (x.includes('.')) { const q = x.split('.').map(Number); return [q[0] * 256 + q[1], q[2] * 256 + q[3]]; } return [parseInt(x || '0', 16)]; });
    const a = part(head), z = part(rest), all = ip.includes('::') ? [...a, ...new Array(8 - a.length - z.length).fill(0), ...z] : a;
    return all.length === 8 ? { b: all.flatMap(w => [w >> 8, w & 255]), v4: false } : null;
  }
  const cache = new Map();
  function lookup(ip) {
    ip = String(ip).replace(/^::ffff:/i, '');
    if (cache.has(ip)) return cache.get(ip);
    let out = null;
    try {
      const p = toBytes(ip);
      if (p) {
        let node = p.v4 ? startNode() : 0;
        if (p.v4 && !ip6) node = 0;
        const total = p.b.length * 8;
        for (let i = 0; i < total && node < nodes; i++) node = record(node, (p.b[i >> 3] >> (7 - (i & 7))) & 1);
        if (node > nodes) out = decode(dataBase, dataBase + node - nodes - 16)[0];
      }
    } catch { out = null; }
    if (cache.size > 2000) cache.clear();
    cache.set(ip, out); return out;
  }
  return { lookup, meta, close };
};
