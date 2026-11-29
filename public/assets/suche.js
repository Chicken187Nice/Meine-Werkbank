// Suche über die eigenen Einträge: Das Suchfeld der Startseite zeigt unter den Kacheln auch Treffer aus
// dem, was man selbst gespeichert hat. Gelesen wird nur über /api/data/, also nur eigene Daten aus
// freigegebenen Kacheln. Der Messenger bleibt außen vor (verschlüsselt).
(() => {
  const arr = v => Array.isArray(v) ? v : [];
  const day = s => /^\d{4}-\d\d-\d\d/.test(s || '') ? new Date(s.slice(0, 10) + 'T12:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  // Je Kachel: aus den gespeicherten Daten Einträge als [Titel, weiterer Text, Datum]
  const READ = {
    notizen: d => arr(d.notes).map(n => [n.t, n.b]),
    aufgaben: d => arr(d.tasks).map(t => [t.t, t.tag, t.due]),
    kalender: d => arr(d.events).map(e => [e.t, e.note, e.date]),
    countdown: d => arr(d.items).map(i => [i.name, '', i.date]),
    merkliste: d => arr(d.items).map(i => [i.t, i.note]),
    ablage: d => arr(d.items).map(i => [i.t, i.body]),
    lesezeichen: d => arr(d.links).map(l => [l.n, `${l.g || ''} ${l.u || ''}`]),
    kueche: d => [...arr(d.inv).map(x => [x, '']), ...arr(d.extra).map(x => [x, '']), ...arr(d.custom).map(r => [r.name, arr(r.ing).join(', ')])],
    abos: d => arr(d.abos).map(a => [a.name, a.cat, a.renew]),
    finanzen: d => [...arr(d.tx).map(t => [t.note || t.cat, `${t.cat || ''} ${String(t.amount ?? '').replace('.', ',')} €`, t.date]), ...arr(d.goals).map(g => [g.name, ''])],
    pakete: d => arr(d.pakete).map(p => [p.inhalt || p.nr, `${p.dienst || ''} ${p.nr || ''}`, p.added]),
    schule: d => [...arr(d.exams).map(x => [x.t || x.s, x.s, x.date]), ...arr(d.grades).map(g => [g.n || g.s, g.s, g.d])],
    reisen: d => arr(d.trips).flatMap(t => [[t.dest, '', t.from], ...arr(t.pack).map(p => [p.n, t.dest])]),
    gewohnheiten: d => arr(d.habits).map(h => [h.name, '']),
    berichtsheft: d => Object.entries(d.weeks || {}).flatMap(([k, w]) => arr(w.days).filter(x => x.txt).map(x => [x.txt, k])),
    haushalt: d => arr(d.tasks).map(t => [t.n, t.who]),
    fahrzeug: d => arr(d.cars).flatMap(c => [[c.n, ''], ...arr(c.costs).map(x => [x.t, c.n, x.d])])
  };
  const norm = s => String(s ?? '').normalize('NFKC').toLowerCase();

  function create({ input, apps, api, esc, icon, color, open }) {
    const box = document.createElement('div'); box.className = 'hits hide'; box.id = 'hits'; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'Treffer in deinen Einträgen');
    input.closest('.search').after(box);
    let cache = null, at = 0, found = [], sel = -1, run = 0;
    const load = () => {
      if (cache && Date.now() - at < 30000) return cache;
      at = Date.now();
      return cache = Promise.all(apps().filter(a => READ[a.id]).map(async a => {
        try { const d = await api('/api/data/' + a.id); return d ? READ[a.id](d).filter(x => x[0]).map(([t, more, when]) => ({ app: a, t: String(t), more: String(more || ''), when, hay: norm(`${t} ${more || ''} ${day(when)}`) })) : []; }
        catch { return []; }
      })).then(l => l.flat());
    };
    // Ausschnitt rund um die erste Fundstelle
    const cut = (s, word) => { const flat = s.replace(/\s+/g, ' ').trim(), i = norm(flat).indexOf(word); return flat.length <= 90 ? flat : (i > 30 ? '… ' : '') + flat.slice(Math.max(0, i - 30), Math.max(0, i - 30) + 90) + ' …'; };
    function hide() { box.classList.add('hide'); sel = -1; found = []; }
    function mark() { box.querySelectorAll('[role=option]').forEach((el, i) => { el.classList.toggle('on', i === sel); el.setAttribute('aria-selected', i === sel); if (i === sel) el.scrollIntoView({ block: 'nearest' }); }); }
    async function update() {
      const words = norm(input.value).split(/\s+/).filter(Boolean), mine = ++run;
      if (words.join('').length < 2) return hide();
      const all = await load(); if (mine !== run) return;
      const hits = all.filter(x => words.every(w => x.hay.includes(w)))
        .sort((a, b) => (norm(b.t).startsWith(words[0]) - norm(a.t).startsWith(words[0])) || String(b.when || '').localeCompare(String(a.when || '')));
      found = hits.slice(0, 12); sel = -1;
      box.innerHTML = `<div class="hits-h"><span>In deinen Einträgen</span><span>${hits.length > found.length ? `${found.length} von ${hits.length}` : ''}</span></div>` + (found.length
        ? found.map((x, i) => { const sub = x.more && words.some(w => !norm(x.t).includes(w)) ? cut(x.more, words.find(w => !norm(x.t).includes(w))) : '';
            return `<a role="option" aria-selected="false" data-hit="${i}" href="/apps/${x.app.id}" style="--g:${color(x.app)}"><span class="hi">${icon(x.app.id, 16)}</span><span class="ht"><b translate="no">${esc(cut(x.t, words[0]))}</b>${sub ? `<small translate="no">${esc(sub)}</small>` : ''}</span><span class="ha"><span>${esc(x.app.t)}</span>${day(x.when) ? `<small>${day(x.when)}</small>` : ''}</span></a>`; }).join('')
        : '<div class="hits-0">Nichts in deinen Einträgen gefunden.</div>');
      box.classList.remove('hide');
    }
    function key(e) {
      if (box.classList.contains('hide')) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : sel < 0 ? 0 : -1) + found.length) % found.length; mark(); } return true; }
      if (e.key === 'Escape') { hide(); return false; }
      if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); open(found[sel].app); return true; }
      return false;
    }
    input.addEventListener('focus', () => { if (input.value) update(); });
    document.addEventListener('click', e => { if (!box.contains(e.target) && e.target !== input) hide(); });
    return { update, key, hide, first: () => found[0]?.app };
  }
  window.WBSuche = { create, READ };
})();
