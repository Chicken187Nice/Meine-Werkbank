'use strict';
// Übersetzt die Oberfläche beim Anzeigen (siehe sprachen.js). Wird nur geladen, wenn die Sprache nicht Deutsch ist.
// Geändert wird allein, was zu sehen ist: Eingabefelder, gespeicherte Daten und alles mit translate="no"
// (eigene Einträge, Nachrichten, Antworten der KI) bleiben, wie sie sind.
(() => {
  const T = window.WB_I18N; if (!T) return;
  const lang = T.lang, LOCALE = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES', ja: 'ja-JP', zh: 'zh-CN' }[lang], CJK = lang === 'ja' || lang === 'zh';
  const norm = s => s.replace(/\s+/g, ' ').trim();
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // ---------- Wörterliste ----------
  const exact = new Map(), patterns = [];
  for (const [raw, tr] of T.t) {
    const de = norm(raw);
    if (!/\{\d\}/.test(de)) { exact.set(de, tr); continue; }
    const parts = de.split(/\{(\d)\}/), lits = parts.filter((_, i) => !(i % 2)), weight = lits.join('').replace(/[^\p{L}]/gu, '').length;
    if (!weight) continue;
    patterns.push({ re: new RegExp('^' + parts.map((p, i) => i % 2 ? '(.*?)' : reEsc(p)).join('') + '$', 's'), order: parts.filter((_, i) => i % 2).map(Number),
      key: lits.reduce((a, b) => b.length > a.length ? b : a, '').trim(), weight, len: lits.join('').length, tr });
  }
  patterns.sort((a, b) => b.len - a.len);

  // Zahlen, Zeiten, Beträge: dürfen in kurze Muster eingesetzt werden, beliebiger Text nicht (sonst würden eigene Einträge verändert)
  const isData = s => /^[\d\s.,:;'+\-–—%€$£/()×°|#~<>=!?]*$/.test(s) || /^\d{4}-W\d\d$/.test(s) || /^[\d\s.,:+\-–]+ ?(?:[kmgt]?b|ms|s|min|h|kg|g|l|ml|px|km)$/i.test(s);
  const cache = new Map();
  // Eigene Einträge bleiben, wie sie sind, auch wenn sie zufällig wie ein Text der Oberfläche lauten.
  // core.js meldet hier, was aus den gespeicherten Daten kommt; gemerkt werden nur frei eingetippte Felder.
  const own = new Set(), FREE = new Set('t title titel name display b body txt text note notiz desc dest task thema inhalt q a fach raum n s u g vendor label progress series overview tagline role host tag tags extra content wheel von passiert erwartet schritte browser game endpoint players lines'.split(' '));
  function keep(data, key = '', depth = 0) {
    if (typeof data === 'string') { if (FREE.has(key)) for (const line of [data, ...(data.includes('\n') ? data.split('\n').flatMap(l => [l, l.replace(/^[\s>#*-]+(\[.\]\s*)?/, '')]) : [])]) { const n = norm(line); if (n && !own.has(n)) { own.add(n); cache.clear(); } } }
    else if (data && typeof data === 'object' && depth < 9) for (const [k, v] of Object.entries(data)) keep(v, Array.isArray(data) ? key : k, depth + 1);
  }
  function find(n, depth) {
    const hit = exact.get(n); if (hit !== undefined) return hit;
    if (depth > 3 || n.length > 600) return null;
    for (const p of patterns) {
      if (p.key && !n.includes(p.key)) continue;
      const m = p.re.exec(n); if (!m || m.slice(1).some(c => /<\/?\d>/.test(c || ''))) continue; // „Platte {0}“ darf keine Hervorhebung verschlucken
      const values = []; let known = true;
      m.slice(1).forEach((c, i) => { const t = c && inner(c, depth + 1); if (c && t === null && !isData(c) && !own.has(norm(c))) known = false; values[p.order[i]] = t ?? c; });
      if (p.weight < 6 && !known) continue;
      return p.tr.replace(/\{(\d)\}/g, (_, i) => values[i] ?? '');
    }
    return null;
  }
  // Ein Teil eines Textes: auch mit Rand-Leerzeichen, Satzzeichen oder als Aufzählung
  function inner(s, depth) {
    const n = norm(s); if (!n || !/\p{L}/u.test(n) || own.has(n)) return null;
    let r = find(n, depth);
    if (r === null && depth <= 3) r = pieces(n, depth);
    if (r === null) return null;
    return (CJK ? '' : /^\s/.test(s) ? ' ' : '') + r + (CJK ? '' : /\s$/.test(s) ? ' ' : '');
  }
  function pieces(n, depth) {
    for (const [sep, out] of [[' · ', ' · '], [', ', CJK ? '、' : ', '], [' | ', ' | ']]) {
      if (!n.includes(sep)) continue;
      const list = n.split(sep), done = list.map(x => inner(x, depth + 1));
      if (sep === ', ' ? done.every((x, i) => x !== null || isData(list[i])) && done.some(x => x !== null) : done.some(x => x !== null)) return done.map((x, i) => x ?? list[i]).join(out);
    }
    let m = /^([^:]{2,40}): (.+)$/.exec(n); // „Sperren: keine“
    if (m) { const l = find(m[1], depth + 1); if (l !== null) return l + (CJK ? '：' : lang === 'fr' ? ' : ' : ': ') + (inner(m[2], depth + 1) ?? m[2]); }
    m = /^([^\p{L}\p{N}„“"(]+\s*|\d{1,3}\.\s+)(.+)$/u.exec(n); // „● hoch“, „← Zurück“, „1. Ansaugen“
    if (m) { const r = find(norm(m[2]), depth + 1); if (r !== null) return m[1] + r; }
    m = /^([^()]{2,40}?) (\([^()\s]*[\d:][^()\s]*\))$/.exec(n); // „Genauer (qwen3.5:4b)“
    if (m) { const r = find(m[1], depth + 1); if (r !== null) return r + (CJK ? '' : ' ') + m[2]; }
    m = /^(.*?\p{L}.*?)(\s*(?:[:…*!?.,]+|\s[→✓›»▸▾]))$/u.exec(n);
    if (m) { const r = find(norm(m[1]), depth + 1); if (r !== null) return r + (CJK ? m[2].trim().replace(':', '：').replace(',', lang === 'ja' ? '、' : '，') : m[2]); }
    return null;
  }
  function translate(s) {
    let r = cache.get(s);
    if (r === undefined) { r = inner(s, 0); if (r !== null) { const lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0]; r = lead + r.trim() + tail; } if (cache.size > 4000) cache.clear(); cache.set(s, r); }
    return r;
  }
  const t = s => translate(String(s)) ?? String(s);
  const lines = s => translate(String(s)) ?? String(s).split('\n').map(t).join('\n');

  // ---------- Seite ----------
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tip', 'label'];
  const OFF = '[translate="no"], .notranslate';
  const SKIP = 'script, style, textarea, pre, code, [contenteditable]:not([contenteditable="false"]), ' + OFF;
  const INLINE = new Set(['B', 'I', 'EM', 'STRONG', 'CODE', 'KBD', 'A', 'SPAN', 'BR', 'SMALL', 'U', 'MARK', 'SUP', 'SUB']);
  const seen = new WeakMap(); // was zuletzt geschrieben wurde, damit nichts doppelt übersetzt wird
  // Eine Auswahl ohne value liefert ihren Text als Wert: den deutschen Wert vorher festhalten
  const keepValue = el => { if (el?.tagName === 'OPTION' && !el.hasAttribute('value')) el.setAttribute('value', el.text); };
  function text(node) {
    const p = node.parentElement; if (!p || seen.get(node) === node.nodeValue || p.closest(SKIP)) return;
    const r = translate(node.nodeValue);
    if (r !== null && r !== node.nodeValue) { keepValue(p); node.nodeValue = r; }
    seen.set(node, node.nodeValue);
  }
  function attributes(el) {
    if (el.closest(OFF)) return;
    const names = el.tagName === 'INPUT' && /^(button|submit|reset)$/.test(el.type) ? [...ATTRS, 'value'] : ATTRS;
    for (const a of names) { const v = el.getAttribute(a); if (!v) continue; const r = translate(v); if (r !== null && r !== v && exactOrMarked(el, a, v)) el.setAttribute(a, r); }
  }
  const attrSeen = new WeakMap();
  function exactOrMarked(el, a, v) { const m = attrSeen.get(el) || attrSeen.set(el, {}).get(el); if (m[a] === v) return false; m[a] = translate(v); return true; }
  // Ein Satz mit fetten Wörtern oder Links wird als Ganzes übersetzt, damit die Wortstellung stimmen kann
  const written = new WeakMap(); // so sah ein übersetzter Satz zuletzt aus: ihn nicht noch einmal anfassen
  function sentence(el) {
    const kids = el.childNodes; if (kids.length < 2 || !el.children.length || el.closest(SKIP)) return false;
    if (written.get(el) === el.textContent) return true;
    let key = '', plain = false; const parts = [];
    for (const k of kids) {
      if (k.nodeType === 3) { key += k.nodeValue; if (k.nodeValue.trim()) plain = true; }
      else if (k.nodeType === 8) continue;
      else { if (!INLINE.has(k.tagName) || k.children.length) return false; key += `<${parts.length}>${k.textContent}</${parts.length}>`; parts.push(k); }
    }
    if (!plain) return false;
    const r = find(norm(key), 0); if (r === null) return false;
    // Gleicht die Übersetzung dem Text, darf nichts neu gesetzt werden, sonst meldet sich der Beobachter endlos
    if (norm(r) === norm(key)) { written.set(el, el.textContent); return true; }
    const frag = document.createDocumentFragment(), used = new Set();
    for (const piece of r.split(/(<\d>[\s\S]*?<\/\d>)/)) {
      const m = /^<(\d)>([\s\S]*?)<\/\d>$/.exec(piece), part = m && parts[m[1]];
      if (!part) { if (piece) { const node = document.createTextNode(piece); seen.set(node, piece); frag.appendChild(node); } continue; }
      if (part.tagName !== 'BR' && part.textContent !== m[2] && !part.matches(OFF)) part.textContent = m[2];
      if (part.firstChild) seen.set(part.firstChild, part.firstChild.nodeValue);
      used.add(part); frag.appendChild(part);
    }
    for (const part of parts) if (!used.has(part)) frag.appendChild(part);
    el.replaceChildren(frag); written.set(el, el.textContent); for (const part of parts) attributes(part);
    return true;
  }
  function walk(node) {
    if (node.nodeType === 3) return text(node);
    if (node.nodeType !== 1) return;
    attributes(node);
    if (node.matches(SKIP)) { if (node.tagName === 'TEXTAREA') return; if (!node.matches(OFF)) for (const el of node.querySelectorAll('*')) attributes(el); return; }
    if (sentence(node)) return;
    for (let k = node.firstChild; k; k = k.nextSibling) walk(k);
  }
  new MutationObserver(records => {
    const whole = new Set();
    for (const r of records) {
      if (r.type === 'characterData') text(r.target);
      else if (r.type === 'attributes') attributes(r.target);
      else if (r.addedNodes.length) {
        if (r.target.nodeType === 1 && !whole.has(r.target) && sentence(r.target)) { whole.add(r.target); continue; }
        for (const n of r.addedNodes) if (n.isConnected) walk(n);
      }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'value'] });
  walk(document.documentElement);
  document.addEventListener('DOMContentLoaded', () => walk(document.documentElement));

  // ---------- Rückfragen, Zeichenflächen, Datum ----------
  for (const name of ['alert', 'confirm', 'prompt']) { const orig = window[name].bind(window); window[name] = (msg, ...rest) => orig(msg === undefined ? msg : lines(msg), ...rest); }
  const canvas = window.CanvasRenderingContext2D?.prototype;
  if (canvas) for (const name of ['fillText', 'strokeText', 'measureText']) { const orig = canvas[name]; canvas[name] = function (s, ...rest) { return orig.call(this, t(s), ...rest); }; }
  const local = l => l === undefined || (typeof l === 'string' && /^de(-|$)/.test(l)) ? LOCALE : l;
  for (const name of ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString']) { const orig = Date.prototype[name]; Date.prototype[name] = function (l, o) { return orig.call(this, local(l), o); }; }
  const Format = Intl.DateTimeFormat;
  Intl.DateTimeFormat = function (l, o) { return new Format(local(l), o); };
  Intl.DateTimeFormat.prototype = Format.prototype; Intl.DateTimeFormat.supportedLocalesOf = Format.supportedLocalesOf;

  window.WBI18N = { lang, t, keep };
})();
