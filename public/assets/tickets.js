// Tickets: dieselbe Oberfläche für „Bug melden“ (eigene Tickets) und die Ticket-Verwaltung (alle, nur Admins).
// Adresse: #/ Liste, #/neu Formular, #/t/<Kennung> Ticket mit Chat
(() => {
  'use strict';
  window.WBTickets = ({ admin }) => {
    const { $, $$, esc, api, toast, icon, APPS } = WB;
    const base = admin ? '/api/ticketadmin' : '/api/tickets', view = $('#view');
    const STATUS = { offen: 'Offen', arbeit: 'In Arbeit', erledigt: 'Erledigt' };
    const SCHWERE = { blockiert: 'Geht gar nicht', 'stört': 'Stört', kleinigkeit: 'Kleinigkeit' };
    const ART = { bug: 'Bug / Fehler', vorschlag: 'Verbesserungsvorschlag', wunsch: 'Neue Funktion wünschen', frage: 'Frage / Hilfe', sonstiges: 'Sonstiges' };
    const GERAET = { pc: 'PC oder Laptop', handy: 'Handy', tablet: 'Tablet' };
    let filter = 'aktiv', timer = 0, shown = '', shownNotes = null, run = 0; // run: veraltete Antworten nach einem Seitenwechsel verwerfen
    const when = t => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const chip = s => `<span class="chip tk-s ${s}">${STATUS[s]}</span>`;
    // Neu zeichnen nur bei Änderungen, sonst springt beim Nachladen die Auswahl weg
    const draw = (el, html) => { if (html === shown) return false; el.innerHTML = shown = html; return true; };
    function every(ms, fn) { clearInterval(timer); timer = setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) fn().catch(() => {}); }, ms); }
    const fail = e => { view.innerHTML = `<div class="notice">${esc(e.message)}</div><p style="margin-top:14px"><a class="btn" href="#/">Zur Übersicht</a></p>`; clearInterval(timer); };

    // ---------- Liste ----------
    async function list() {
      const my = ++run; shown = '';
      view.innerHTML = `${admin ? '<div class="tk-bar"><div class="tabs" id="filter"></div><span class="faint" id="count" style="font-size:12px"></span></div>' : '<div class="tk-bar"><a class="btn primary" href="#/neu">+ Neue Meldung</a></div>'}<div id="list"><div class="faint">Lädt …</div></div>`;
      let all = [];
      const paint = () => {
        const open = all.filter(t => t.status !== 'erledigt'), done = all.filter(t => t.status === 'erledigt');
        if (admin) $('#filter').innerHTML = [['aktiv', 'Offen', open.length], ['erledigt', 'Erledigt', done.length], ['alle', 'Alle', all.length]].map(([k, l, n]) => `<button type="button" class="${filter === k ? 'on' : ''}" data-f="${k}"><span>${l}</span> <span class="mono">${n}</span></button>`).join('');
        const l = !admin || filter === 'alle' ? all : filter === 'erledigt' ? done : open;
        draw($('#list'), l.length ? `<div class="tk-list">${l.map(t => `<a class="tk${t.status === 'erledigt' ? ' done' : ''}" href="#/t/${t.id}"><span class="tk-nr mono">#${t.nr}</span><span class="tk-main"><b translate="no">${esc(t.titel)}</b><small>${admin ? `<span translate="no">${esc(t.von)}</span> · ` : ''}<span>${ART[t.art] || ART.bug}</span> · <span>${esc(t.bereich)}</span>${SCHWERE[t.schwere] ? ` · <span class="${t.schwere === 'blockiert' ? 'bad' : ''}">${SCHWERE[t.schwere]}</span>` : ''} · <span>${when(t.updated)}</span></small></span>${t.neu ? `<span class="chip on">${t.neu} neu</span>` : ''}${chip(t.status)}</a>`).join('')}</div>`
          : `<div class="empty">${admin ? (all.length ? 'Hier ist gerade nichts.' : 'Noch keine Tickets. Sobald jemand einen Bug meldet, steht er hier.') : 'Du hast noch nichts gemeldet. Wenn etwas nicht funktioniert, sag hier Bescheid.'}</div>`);
      };
      const load = async () => { const r = await api(base); if (my !== run) return; all = r.tickets; paint(); };
      if (admin) $('#filter').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; paint(); } };
      try { await load(); every(10000, load); } catch (e) { if (my === run) fail(e); }
    }

    // ---------- Neues Ticket: festes Formular ----------
    async function form() {
      ++run; clearInterval(timer);
      const me = await WB.me(), areas = ['Startseite', 'Anmeldung / Konto', ...APPS.filter(a => me.apps.includes(a.id) && !/^ticket/.test(a.id)).map(a => a.t), 'Sonstiges'];
      const opts = l => '<option value="">Bitte wählen</option>' + l.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
      const area = (k, label, hint, max, min, rows) => `<label class="field${k === 'passiert' ? '' : ' bugonly'}"><span>${label}${min ? '' : ' <span class="faint">(optional)</span>'}</span><textarea name="${k}"${min ? ` required minlength="${min}"` : ''} maxlength="${max}" rows="${rows}" placeholder="${hint}"></textarea></label>`;
      view.innerHTML = `<form class="panel stack tk-form" id="nf"><h2>Neue Meldung</h2><p class="mute" style="font-size:13px">Bitte fülle alle Felder aus. Danach kannst du im Ticket jederzeit noch etwas nachtragen.</p>
        <label class="field"><span>Kategorie</span><select name="art" id="art" required>${Object.entries(ART).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
        <label class="field"><span>Titel: Worum geht es in einem Satz?</span><input name="titel" required minlength="4" maxlength="100" autocomplete="off"></label>
        <div class="fields"><label class="field"><span id="wo">Wo tritt es auf?</span><select name="bereich" required>${opts(areas.map(a => [a, a]))}</select></label>
          <label class="field bugonly"><span>Wie schlimm ist es?</span><select name="schwere" required>${opts(Object.entries(SCHWERE))}</select></label>
          <label class="field bugonly"><span>An welchem Gerät?</span><select name="geraet" required>${opts(Object.entries(GERAET))}</select></label></div>
        ${area('passiert', '<span id="pl">Was ist passiert?</span>', 'Zum Beispiel: Nach dem Speichern ist mein Eintrag verschwunden.', 4000, 10, 4)}
        ${area('erwartet', 'Was hättest du erwartet?', 'Zum Beispiel: Der Eintrag steht in der Liste.', 2000, 0, 2)}
        ${area('schritte', 'So kann man es nachstellen', '1. Kachel öffnen  2. Auf … klicken  3. …', 4000, 3, 4)}
        <p class="faint" style="font-size:12px">Dein Browser wird mitgeschickt. Bitte keine Passwörter eintragen.</p>
        <div class="notice hide" id="ferr"></div>
        <div class="row end"><a class="btn ghost" href="#/">Abbrechen</a><button class="primary" id="send">Ticket absenden</button></div></form>`;
      // Nur beim Bug braucht es Schwere, Gerät, Erwartung und Schritte; sonst werden sie ausgeblendet und nicht mitgeschickt
      const TXT = { bug: ['Wo tritt es auf?', 'Was ist passiert?', 'Zum Beispiel: Nach dem Speichern ist mein Eintrag verschwunden.'], vorschlag: ['Worum geht es?', 'Beschreibung', 'Zum Beispiel: Die Liste könnte nach Datum sortiert werden.'],
        wunsch: ['Worum geht es?', 'Beschreibung', 'Zum Beispiel: Eine Kachel für meine Hausaufgaben.'], frage: ['Worum geht es?', 'Beschreibung', 'Zum Beispiel: Wie kann ich mein Passwort ändern?'], sonstiges: ['Worum geht es?', 'Beschreibung', 'Schreib, was du loswerden möchtest.'] };
      const kind = () => {
        const a = $('#art').value, bug = a === 'bug';
        $$('#nf .bugonly').forEach(el => { el.classList.toggle('hide', !bug); el.querySelectorAll('select,textarea').forEach(x => x.disabled = !bug); });
        $('#wo').textContent = TXT[a][0]; $('#pl').textContent = TXT[a][1]; $('#nf [name=passiert]').placeholder = TXT[a][2];
      };
      $('#art').onchange = kind; kind();
      $('#nf').onsubmit = async e => {
        e.preventDefault(); const f = e.target, body = Object.fromEntries(new FormData(f)); $('#send').disabled = true;
        try { const r = await api('/api/tickets', { method: 'POST', body }); toast('Danke, dein Ticket ist angekommen'); location.hash = '#/t/' + r.id; }
        catch (err) { $('#ferr').textContent = err.message; $('#ferr').classList.remove('hide'); $('#send').disabled = false; }
      };
    }

    // ---------- Ein Ticket mit Chat ----------
    async function ticket(id) {
      const my = ++run; shown = ''; shownNotes = null; view.innerHTML = '<div class="faint">Lädt …</div>';
      let t; try { t = await api(`${base}/${id}`); } catch (e) { if (my === run) fail(e); return; }
      if (my !== run) return;
      const bug = (t.art || 'bug') === 'bug', qa = (l, v) => !v ? '' : `<div><div class="label">${l}</div><p translate="no">${esc(v)}</p></div>`;
      view.innerHTML = `<p style="margin-bottom:12px"><a class="btn ghost sm" href="#/">‹ Zur Übersicht</a></p>
        <div class="tk-detail"><section class="panel stack"><div class="row between"><span class="mono faint">#${t.nr}</span><span id="state"></span></div>
          <h2 translate="no">${esc(t.titel)}</h2>
          <p class="faint" style="font-size:12px">${admin ? `<span translate="no">${esc(t.von)}</span> · ` : ''}<span>${when(t.created)}</span> · <span>${ART[t.art] || ART.bug}</span> · <span>${esc(t.bereich)}</span>${SCHWERE[t.schwere] ? ` · <span>${SCHWERE[t.schwere]}</span>` : ''}${GERAET[t.geraet] ? ` · <span>${GERAET[t.geraet]}</span>` : ''}</p>
          ${qa(bug ? 'Was ist passiert?' : 'Beschreibung', t.passiert)}${qa('Was hättest du erwartet?', t.erwartet)}${qa('So kann man es nachstellen', t.schritte)}
          ${admin ? `<div><div class="label">Browser</div><p class="faint mono" style="font-size:11px" translate="no">${esc(t.browser)}</p></div>
            <div><div class="label">Status</div><div class="tabs" id="setState">${Object.entries(STATUS).map(([k, l]) => `<button type="button" data-st="${k}">${l}</button>`).join('')}</div></div>
            <div class="stack hide" id="notebox"><div class="label">Interne Notizen (nur für Admins)</div><div class="tk-notes" id="notes"></div>
              <form id="nof" class="tk-write"><textarea id="not" rows="2" maxlength="2000" required placeholder="Notiz für die Admins …"></textarea><button id="nos">Notiz speichern</button></form></div>
            <div class="row end"><button type="button" class="ghost sm danger" id="del">Ticket löschen</button></div>
            <dialog id="doneDlg"><form class="stack" id="df"><h3>Als erledigt markieren</h3><label class="field"><span>Interne Notiz (optional, nur für Admins)</span><textarea id="dn" rows="4" maxlength="2000" placeholder="Zum Beispiel: Woran lag es, was wurde geändert?"></textarea></label>
              <div class="row end"><button type="button" id="dc">Abbrechen</button><button class="primary" id="dok">Erledigt</button></div></form></dialog>` : ''}</section>
        <section class="panel tk-chat"><div class="label">Nachrichten</div><div class="tk-msgs" id="msgs"></div>
          <form id="mf" class="tk-write"><textarea id="mt" rows="2" maxlength="4000" required placeholder="${admin ? 'Antwort schreiben …' : 'Etwas vergessen? Schreib es hier dazu …'}"></textarea><button class="primary" id="ms">Senden</button></form>
          <p class="faint" style="font-size:12px" id="reopen"></p></section></div>`;
      const paint = x => {
        t = x; $('#state').innerHTML = chip(t.status);
        if (admin) {
          $$('#setState [data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === t.status));
          const notes = t.notizen || [];
          $('#notebox').classList.toggle('hide', t.status === 'offen' && !notes.length);
          const nh = notes.length ? notes.map(n => `<div class="tk-note"><small><b translate="no">${esc(n.von)}</b> <span>${when(n.t)}</span>${n.fertig ? ' <span class="chip">beim Erledigen</span>' : ''}</small><p translate="no">${esc(n.text)}</p></div>`).join('') : '<div class="faint" style="font-size:13px">Noch keine Notizen.</div>';
          if (nh !== shownNotes) $('#notes').innerHTML = shownNotes = nh;
        }
        $('#reopen').textContent = !admin && t.status === 'erledigt' ? 'Dieses Ticket ist erledigt. Eine neue Nachricht öffnet es wieder.' : '';
        const box = $('#msgs'), low = box.scrollHeight - box.scrollTop - box.clientHeight < 60, first = !shown;
        const html = t.msgs.length ? t.msgs.map(m => m.status ? `<div class="tk-sys"><span translate="no">${esc(m.von)}</span> · <span>Status: ${STATUS[m.status]}</span> · <span>${when(m.t)}</span></div>`
          : `<div class="tk-msg${m.ich ? ' me' : ''}"><small><b translate="no">${esc(m.von)}</b>${m.admin ? ' <span class="chip">Admin</span>' : ''} <span>${when(m.t)}</span></small><p translate="no">${esc(m.text)}</p></div>`).join('')
          : `<div class="faint" style="font-size:13px">${admin ? 'Noch keine Antwort.' : 'Noch keine Antwort. Ein Admin meldet sich hier.'}</div>`;
        if (draw(box, html) && (low || first)) box.scrollTop = box.scrollHeight;
      };
      paint(t);
      $('#mf').onsubmit = async e => {
        e.preventDefault(); const text = $('#mt').value.trim(); if (!text) return; $('#ms').disabled = true;
        try { const x = await api(`${base}/${id}/msg`, { method: 'POST', body: { text } }); if (my === run) { $('#mt').value = ''; paint(x); $('#msgs').scrollTop = $('#msgs').scrollHeight; } }
        catch (err) { toast('Nicht gesendet: ' + err.message); }
        finally { if (my === run) $('#ms').disabled = false; }
      };
      $('#mt').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#mf').requestSubmit(); } };
      if (admin) {
        const setStatus = async body => { try { const x = await api(`${base}/${id}/status`, { method: 'POST', body }); if (my === run) paint(x); return true; } catch (err) { toast(err.message); return false; } };
        // Vor „Erledigt“ kommt die Frage nach einer Notiz; Abbrechen ändert nichts
        $('#setState').onclick = e => { const b = e.target.closest('[data-st]'); if (!b || b.dataset.st === t.status) return; if (b.dataset.st !== 'erledigt') return setStatus({ status: b.dataset.st }); $('#dn').value = ''; $('#doneDlg').showModal(); };
        $('#dc').onclick = () => $('#doneDlg').close();
        $('#df').onsubmit = async e => { e.preventDefault(); $('#dok').disabled = true; const ok = await setStatus({ status: 'erledigt', notiz: $('#dn').value.trim() }); if (my !== run) return; $('#dok').disabled = false; if (ok) $('#doneDlg').close(); };
        $('#nof').onsubmit = async e => {
          e.preventDefault(); const text = $('#not').value.trim(); if (!text) return; $('#nos').disabled = true;
          try { const x = await api(`${base}/${id}/notiz`, { method: 'POST', body: { text } }); if (my === run) { $('#not').value = ''; paint(x); } }
          catch (err) { toast('Nicht gespeichert: ' + err.message); }
          finally { if (my === run) $('#nos').disabled = false; }
        };
        $('#del').onclick = async () => { if (!confirm('Dieses Ticket mit allen Nachrichten löschen?')) return; try { await api(`${base}/${id}`, { method: 'DELETE' }); location.hash = '#/'; } catch (err) { toast(err.message); } };
      }
      every(5000, async () => { try { const x = await api(`${base}/${id}`); if (my === run) paint(x); } catch (e) { if (my === run && e.status === 404) fail(e); } });
    }

    function route() {
      const h = location.hash, m = h.match(/^#\/t\/([a-f0-9]{16})$/);
      if (m) ticket(m[1]); else if (h === '#/neu' && !admin) form(); else list();
    }
    window.addEventListener('hashchange', route);
    document.head.appendChild(document.createElement('style')).textContent = `
      .tk-bar { display:flex; gap: 12px; align-items:center; flex-wrap: wrap; margin-bottom: 16px; }
      .tk-list { display:flex; flex-direction: column; gap: 8px; }
      .tk { display:flex; gap: 14px; align-items:center; padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--bg2); text-decoration:none; color: inherit; }
      .tk:hover { border-color: var(--acc); } .tk.done { opacity: .65; }
      .tk-nr { color: var(--faint); font-size: 12px; min-width: 34px; } .tk-main { flex: 1; min-width: 0; } .tk-main b { display:block; font-size: 15px; overflow-wrap: anywhere; } .tk-main small { color: var(--mute); font-size: 12px; }
      .tk-s.offen { color: var(--warn); border-color: var(--warn); } .tk-s.arbeit { color: var(--acc); border-color: var(--acc); } .tk-s.erledigt { color: var(--good); border-color: var(--good); }
      .tk-form { max-width: 760px; }
      .tk-detail { display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1.15fr); gap: 14px; align-items: start; }
      .tk-detail h2 { font-size: 20px; } .tk-detail section p[translate] { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 5px; font-size: 14px; }
      .tk-chat { display:flex; flex-direction: column; gap: 12px; } .tk-detail .label + .tabs { margin-top: 7px; display: inline-flex; }
      .tk-msgs { display:flex; flex-direction: column; gap: 10px; max-height: 55vh; overflow: auto; min-height: 120px; padding-right: 2px; }
      .tk-msg { align-self: flex-start; max-width: 88%; padding: 8px 12px; border-radius: var(--r-sm); background: var(--bg); border: 1px solid var(--line); }
      .tk-msg.me { align-self: flex-end; background: color-mix(in srgb, var(--acc) 16%, var(--bg2)); border-color: color-mix(in srgb, var(--acc) 40%, transparent); }
      .tk-msg small { color: var(--mute); font-size: 11.5px; } .tk-msg small .chip { font-size: 10px; padding: 0 6px; } .tk-msg p { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 3px; font-size: 14px; }
      .tk-sys { align-self: center; color: var(--faint); font-size: 12px; text-align:center; }
      .tk-notes { display:flex; flex-direction: column; gap: 8px; max-height: 40vh; overflow: auto; }
      .tk-note { padding: 8px 12px; border-radius: var(--r-sm); border: 1px dashed var(--warn); } .tk-note small { color: var(--mute); font-size: 11.5px; } .tk-note small .chip { font-size: 10px; padding: 0 6px; }
      #doneDlg { width: min(480px, 94vw); } #doneDlg textarea { width: 100%; }
      .tk-write { display:flex; gap: 8px; align-items: flex-end; } .tk-write textarea { flex: 1; min-height: 56px; }
      @media (max-width: 800px) { .tk-detail { grid-template-columns: minmax(0,1fr); } .tk { flex-wrap: wrap; gap: 8px 12px; } .tk-main { flex-basis: calc(100% - 50px); } }`;
    route();
  };
})();
