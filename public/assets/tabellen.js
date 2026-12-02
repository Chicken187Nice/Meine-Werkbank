// Datenbank-Ansicht für Admin-Kacheln: Reiter mit Tabellen, Suche, Sortierung, Filter, Seiten, Einzelansicht und CSV.
// Benutzung: WBTabellen(host, { sets: [{ id, label, load: async () => rows, cols: [{ k, l, t }], ... }] })
// Spaltentypen t: text (Standard), num, bytes, pct, date, ago, badge (mit b: wert => 'ok'|'warn'|'bad'|''), bool
(function () {
  const { esc } = WB, T = s => (window.WBI18N ? WBI18N.t(s) : s);
  const PAGE = 50;
  const css = `
  .tbx { display:flex; flex-direction:column; gap:12px; }
  .tbx .tabs-row { display:flex; gap:6px; flex-wrap:wrap; }
  .tbx .tabs-row button { display:flex; gap:8px; align-items:center; }
  .tbx .tabs-row .n { font: 600 11px var(--f-mono, monospace); opacity:.7; }
  .tbx .tbar { display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
  .tbx .tbar input[type=search] { flex:1 1 220px; min-width: 0; }
  .tbx .tbar select { max-width: 200px; }
  .tbx .sum { display:flex; gap:8px; flex-wrap:wrap; }
  .tbx .sum .chip { cursor:pointer; } .tbx .sum .chip.on { outline: 2px solid var(--acc); }
  .tbx .wrap-t { overflow:auto; border:1px solid var(--line, #8883); border-radius: 10px; max-height: 66vh; }
  .tbx table { border-collapse: collapse; width:100%; font-size: 13px; }
  .tbx th, .tbx td { text-align:left; padding: 8px 12px; white-space: nowrap; border-bottom: 1px solid var(--line, #8882); }
  .tbx th { position: sticky; top:0; background: var(--panel, #222); z-index:1; font: 600 11px var(--f-mono, monospace); letter-spacing:.06em; text-transform: uppercase; color: var(--mute); cursor:pointer; user-select:none; }
  .tbx th.sorted { color: var(--acc); }
  .tbx th .ar { opacity:.9; margin-left:4px; }
  .tbx td.num, .tbx th.num { text-align:right; font-variant-numeric: tabular-nums; }
  .tbx tbody tr { cursor:pointer; } .tbx tbody tr:hover { background: color-mix(in srgb, var(--acc) 8%, transparent); }
  .tbx td .b { display:inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; background: color-mix(in srgb, currentColor 14%, transparent); }
  .tbx td .b.ok { color: var(--good); } .tbx td .b.warn { color: var(--warn); } .tbx td .b.bad { color: var(--bad); }
  .tbx td .bar2 { display:inline-block; width: 70px; height: 6px; background: color-mix(in srgb, currentColor 18%, transparent); border-radius: 3px; vertical-align: middle; margin-right: 8px; overflow:hidden; }
  .tbx td .bar2 i { display:block; height:100%; background: var(--acc); } .tbx td .bar2 i.warn { background: var(--warn); } .tbx td .bar2 i.bad { background: var(--bad); }
  .tbx td.long { white-space: normal; min-width: 220px; max-width: 420px; overflow-wrap: anywhere; }
  .tbx .foot { display:flex; gap:10px; align-items:center; justify-content:space-between; flex-wrap:wrap; font-size:13px; color: var(--mute); }
  .tbx .empty { padding: 28px; text-align:center; color: var(--mute); }
  .tbx dl { display:grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin:0; font-size:14px; } .tbx dt { color: var(--mute); } .tbx dd { margin:0; overflow-wrap:anywhere; }
  @media (max-width: 700px) { .tbx th, .tbx td { padding: 7px 9px; } }`;

  const bytes = n => n == null || isNaN(n) ? '–' : n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' kB' : n + ' B';
  const dt = v => { const d = new Date(v); return isNaN(d) ? '–' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const ago = v => { const s = (Date.now() - new Date(v)) / 1000; if (isNaN(s)) return '–'; if (s < 90) return T('gerade eben'); if (s < 5400) return Math.round(s / 60) + ' min'; if (s < 129600) return Math.round(s / 3600) + ' h'; return Math.round(s / 86400) + ' ' + T('Tage'); };
  const raw = (r, c) => c.v ? c.v(r) : r[c.k];
  const text = (r, c) => { const v = raw(r, c); if (v == null || v === '') return ''; switch (c.t) { case 'bytes': return bytes(v); case 'pct': return Math.round(v * (c.scale || 1)) + ' %'; case 'date': return dt(v); case 'ago': return ago(v); case 'bool': return v ? T('ja') : T('nein'); default: return String(v); } };
  const cell = (r, c) => { const v = raw(r, c), s = text(r, c);
    if (v == null || v === '') return '<td class="' + (c.t === 'num' || c.t === 'bytes' || c.t === 'pct' ? 'num' : '') + '">–</td>';
    if (c.t === 'badge') return `<td><span class="b ${esc(c.b ? c.b(v, r) : '')}" translate="no">${esc(c.map ? c.map(v) : s)}</span></td>`;
    if (c.t === 'pct') { const p = Math.max(0, Math.min(100, v * (c.scale || 1))); return `<td class="num"><span class="bar2"><i class="${c.warn && p >= c.warn ? (c.bad && p >= c.bad ? 'bad' : 'warn') : ''}" style="width:${p}%"></i></span>${esc(s)}</td>`; }
    return `<td class="${c.t === 'num' || c.t === 'bytes' ? 'num' : ''} ${c.long ? 'long' : ''}" ${c.t === 'date' || c.t === 'ago' ? `title="${esc(dt(v))}"` : ''}><span ${c.i18n ? '' : 'translate="no"'}>${esc(s)}</span></td>`; };
  const sortVal = (r, c) => { const v = raw(r, c); if (v == null || v === '') return null; return ['num', 'bytes', 'pct', 'date', 'ago'].includes(c.t) ? (c.t === 'date' || c.t === 'ago' ? +new Date(v) : +v) : c.t === 'bool' ? (v ? 1 : 0) : String(c.map ? c.map(v) : v).toLowerCase(); };
  const csv = (rows, cols) => '﻿' + [cols.map(c => c.l), ...rows.map(r => cols.map(c => { const s = c.t === 'date' && raw(r, c) ? new Date(raw(r, c)).toISOString() : text(r, c); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }))].map(l => l.join(';')).join('\n');

  window.WBTabellen = function (host, { sets, refreshMs = 30000 }) {
    if (!document.getElementById('tbx-css')) { const s = document.createElement('style'); s.id = 'tbx-css'; s.textContent = css; document.head.appendChild(s); }
    host.classList.add('tbx');
    const S = { cur: sets[0].id, data: {}, err: {}, sort: {}, q: '', page: 0, filter: {}, chip: {} };
    host.innerHTML = '<div class="tabs-row tabs" id="tbTabs"></div><div id="tbBody"></div>';
    const set = () => sets.find(x => x.id === S.cur), rowsOf = s => S.data[s.id] || [];
    function tabs() { host.querySelector('#tbTabs').innerHTML = sets.map(s => `<button type="button" class="${s.id === S.cur ? 'on' : ''}" data-tab="${esc(s.id)}">${esc(T(s.label))}<span class="n">${S.data[s.id] ? S.data[s.id].length : s.id in S.err ? '!' : '…'}</span></button>`).join(''); }
    function view() {
      const s = set(), body = host.querySelector('#tbBody'), all = rowsOf(s);
      if (S.err[s.id]) { body.innerHTML = `<div class="notice">${esc(S.err[s.id])}</div>`; return; }
      if (!S.data[s.id]) { body.innerHTML = `<div class="empty">${esc(T('Lädt …'))}</div>`; return; }
      const flt = S.filter[s.id] || {}, q = S.q.trim().toLowerCase();
      let rows = all.filter(r => (!q || s.cols.some(c => text(r, c).toLowerCase().includes(q))) && Object.entries(flt).every(([k, v]) => !v || text(r, s.cols.find(c => c.k === k)) === v) && (!S.chip[s.id] || s.chips.find(c => c.id === S.chip[s.id]).f(r)));
      const so = S.sort[s.id] || s.sort || null;
      if (so) { const c = s.cols.find(x => x.k === so.k); rows = rows.map((r, i) => [r, i]).sort((a, b) => { const x = sortVal(a[0], c), y = sortVal(b[0], c); if (x === y) return a[1] - b[1]; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * (so.d === 'desc' ? -1 : 1); }).map(x => x[0]); }
      const pages = Math.max(1, Math.ceil(rows.length / PAGE)); if (S.page >= pages) S.page = pages - 1;
      const show = rows.slice(S.page * PAGE, S.page * PAGE + PAGE);
      const filters = (s.filters || []).map(k => { const c = s.cols.find(x => x.k === k), vals = [...new Set(all.map(r => text(r, c)).filter(Boolean))].sort(); return `<select data-filter="${esc(k)}" aria-label="${esc(T(c.l))}"><option value="">${esc(T(c.l))}: ${esc(T('alle'))}</option>${vals.map(v => `<option ${flt[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`; }).join('');
      body.innerHTML = `<div class="tbar"><input type="search" id="tbQ" placeholder="${esc(T('Suchen …'))}" value="${esc(S.q)}" aria-label="${esc(T('Suchen'))}">${filters}<button type="button" class="ghost" id="tbCsv">${esc(T('CSV'))}</button><button type="button" class="ghost" id="tbRef">${esc(T('Aktualisieren'))}</button></div>
      ${s.chips ? `<div class="sum">${s.chips.map(c => `<span class="chip ${S.chip[s.id] === c.id ? 'on' : ''}" data-chip="${esc(c.id)}" role="button" tabindex="0">${esc(T(c.l))}: <b>${all.filter(c.f).length}</b></span>`).join('')}</div>` : ''}
      <div class="wrap-t"><table><thead><tr>${s.cols.map(c => `<th class="${c.t === 'num' || c.t === 'bytes' || c.t === 'pct' ? 'num' : ''} ${so && so.k === c.k ? 'sorted' : ''}" data-sort="${esc(c.k)}" scope="col">${esc(T(c.l))}${so && so.k === c.k ? `<span class="ar">${so.d === 'desc' ? '▼' : '▲'}</span>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${show.map((r, i) => `<tr data-row="${S.page * PAGE + i}" tabindex="0">${s.cols.map(c => cell(r, c)).join('')}</tr>`).join('') || `<tr><td colspan="${s.cols.length}" class="empty">${esc(T('Keine Einträge'))}</td></tr>`}</tbody></table></div>
      <div class="foot"><span>${rows.length === all.length ? rows.length + ' ' + esc(T('Einträge')) : rows.length + ' ' + esc(T('von')) + ' ' + all.length}${s.note ? ' · ' + esc(T(s.note)) : ''}</span><span class="row"><button type="button" class="ghost sm" data-pg="-1" ${S.page ? '' : 'disabled'} aria-label="${esc(T('Zurück'))}">‹</button> ${S.page + 1} / ${pages} <button type="button" class="ghost sm" data-pg="1" ${S.page < pages - 1 ? '' : 'disabled'} aria-label="${esc(T('Weiter'))}">›</button></span></div>`;
      body._rows = rows;
    }
    async function loadSet(s) { try { S.data[s.id] = await s.load(); delete S.err[s.id]; } catch (e) { delete S.data[s.id]; S.err[s.id] = /403|Kein Zugriff/.test(e.message || '') ? T('Für diese Tabelle fehlt dir die Freigabe der passenden Kachel.') : (e.message || T('Laden fehlgeschlagen')); } tabs(); if (s.id === S.cur && !document.activeElement?.matches?.('#tbQ')) view(); }
    host.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]'); if (t) { S.cur = t.dataset.tab; S.page = 0; S.q = ''; tabs(); view(); if (!S.data[S.cur] && !S.err[S.cur]) loadSet(set()); return; }
      const so = e.target.closest('[data-sort]'); if (so) { const s = set(), cur = S.sort[s.id] || s.sort; S.sort[s.id] = { k: so.dataset.sort, d: cur && cur.k === so.dataset.sort && cur.d !== 'desc' ? 'desc' : cur && cur.k === so.dataset.sort ? 'asc' : (s.cols.find(c => c.k === so.dataset.sort).t === 'text' || !s.cols.find(c => c.k === so.dataset.sort).t ? 'asc' : 'desc') }; view(); return; }
      const pg = e.target.closest('[data-pg]'); if (pg) { S.page = Math.max(0, S.page + +pg.dataset.pg); view(); return; }
      const ch = e.target.closest('[data-chip]'); if (ch) { const s = set(); S.chip[s.id] = S.chip[s.id] === ch.dataset.chip ? '' : ch.dataset.chip; S.page = 0; view(); return; }
      if (e.target.closest('#tbRef')) { loadSet(set()); return; }
      if (e.target.closest('#tbCsv')) { const s = set(), rows = host.querySelector('#tbBody')._rows || []; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(rows, s.cols)], { type: 'text/csv' })); a.download = s.id + '-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return; }
      const tr = e.target.closest('[data-row]'); if (tr) detail((host.querySelector('#tbBody')._rows || [])[+tr.dataset.row]);
    });
    host.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-row],[data-chip]')) e.target.click(); });
    host.addEventListener('input', e => { if (e.target.id === 'tbQ') { S.q = e.target.value; S.page = 0; clearTimeout(S.t); S.t = setTimeout(() => { view(); const i = host.querySelector('#tbQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 150); } });
    host.addEventListener('change', e => { const f = e.target.dataset.filter; if (f) { const s = set(); (S.filter[s.id] ||= {})[f] = e.target.value; S.page = 0; view(); } });
    function detail(r) { if (!r) return; const s = set(); let d = document.getElementById('tbDlg');
      if (!d) { d = document.createElement('dialog'); d.id = 'tbDlg'; d.innerHTML = '<form method="dialog" class="stack"><h3 id="tbT"></h3><div id="tbD"></div><div class="row end"><button class="primary" value="ok">OK</button></div></form>'; document.body.appendChild(d); }
      d.querySelector('#tbT').textContent = T(s.label);
      d.querySelector('#tbD').innerHTML = '<dl>' + [...s.cols, ...(s.more || [])].map(c => { const t = text(r, c); return t ? `<dt>${esc(T(c.l))}</dt><dd translate="no">${esc(t)}</dd>` : ''; }).join('') + '</dl>'; d.showModal(); }
    tabs(); view(); Promise.all(sets.map(loadSet));
    setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) loadSet(set()); }, refreshMs);
  };
})();
