// Zusatz für die installierte App (PC und Handy). Die Website im Browser bleibt, wie sie ist.
// Nur in der App: Nachrichten-Benachrichtigungen über Web-Push, auch bei geschlossener App.
(() => {
  'use strict';
  const head = (tag, attr) => document.head.appendChild(Object.assign(document.createElement(tag), attr));
  head('link', { rel: 'manifest', href: '/manifest.webmanifest' });
  head('link', { rel: 'apple-touch-icon', href: '/assets/app/icon-192.png' });
  if (!document.querySelector('meta[name="theme-color"]')) head('meta', { name: 'theme-color', content: '#14110f' });

  const desktop = /WerkbankDesktop/.test(navigator.userAgent) && window.werkbankDesktop; // das eigene Windows-Programm
  const android = /WerkbankAndroid/.test(navigator.userAgent) && window.WerkbankAndroid; // die eigene Android-App
  const isApp = !desktop && !android && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true);
  // Die eigenen Programme haben ihre eigene Offline-Seite und brauchen den Dienst des Browsers nicht
  const own = /Werkbank(Desktop|Android)\//.test(navigator.userAgent);
  const sw = !own && 'serviceWorker' in navigator && window.isSecureContext ? navigator.serviceWorker.register('/sw.js').catch(() => null) : Promise.resolve(null);
  const canPush = () => 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator;
  const OFF = 'wb-push-aus', LATER = 'wb-push-spaeter';
  const flag = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v ? localStorage.setItem(k, '1') : localStorage.removeItem(k); } catch { return null; } };
  const t = s => window.WBI18N?.t(s) ?? s;
  let install = null, active = false;
  const call = async (url, body) => { const r = await fetch(url, body ? { method: 'POST', headers: { 'X-WB': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; };
  const keyBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const registration = async () => { await sw; return navigator.serviceWorker.ready; };

  // Gerät beim Server anmelden (bei jedem Start, damit die Meldungen an der aktuellen Anmeldung hängen)
  async function enable() {
    const reg = await registration(), { key } = await call('/api/push/key'), want = keyBytes(key);
    let sub = await reg.pushManager.getSubscription();
    if (sub && String(new Uint8Array(sub.options.applicationServerKey || [])) !== String(want)) { await sub.unsubscribe(); sub = null; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
    await call('/api/push/subscribe', { ...sub.toJSON(), title: t('Neue Nachricht'), body: t('Inhalt verschlüsselt') });
    active = true; flag(OFF, false);
  }
  async function disable() {
    const sub = await (await registration()).pushManager.getSubscription();
    if (sub) { await call('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    active = false; flag(OFF, true);
  }
  async function ask() { // braucht einen Klick, sonst fragt der Browser nicht
    if (await Notification.requestPermission() !== 'granted') throw new Error('Benachrichtigungen sind für die App blockiert. Erlaube sie in den Einstellungen des Geräts.');
    await enable();
  }
  const say = m => window.WB?.toast?.(t(m));

  function button(label, fn, cls = '') { const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: label }); b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { say(e.message); alertLine(b, e.message); } finally { b.disabled = false; } }; return b; }
  function alertLine(near, text) { const box = near.closest('[data-appbox]'); const p = box?.querySelector('.app-msg'); if (p) p.textContent = t(text); }

  // Einmalige Frage in der App
  function banner() {
    const box = document.createElement('div'); box.className = 'panel stack'; box.dataset.appbox = '1';
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;max-width:430px;margin:auto;z-index:80;box-shadow:0 18px 50px -12px rgba(0,0,0,.7)';
    box.innerHTML = '<b>Benachrichtigungen einschalten?</b><p class="mute" style="font-size:13px">Du erfährst von neuen Nachrichten, auch wenn die App im Hintergrund oder geschlossen ist.</p><p class="app-msg bad" style="font-size:12px"></p><div class="row end"></div>';
    box.querySelector('.row').append(button('Später', () => { flag(LATER, true); box.remove(); }, 'ghost'), button('Einschalten', async () => { await ask(); box.remove(); say('Benachrichtigungen sind an'); }, 'primary'));
    document.body.append(box);
  }
  // Kasten unter „Mein Konto“: im Browser „installieren“, in der App die Benachrichtigungen
  function card(user) {
    const box = document.getElementById('appBox'); if (!box) return;
    const messenger = user.owner || (user.apps || []).includes('messenger');
    box.dataset.appbox = '1'; box.classList.remove('hide'); box.innerHTML = '<div class="label">App</div><p class="mute app-text" style="font-size:13px"></p><p class="app-msg bad" style="font-size:12px"></p><div class="row"></div>';
    const text = s => { box.querySelector('.app-text').textContent = s; }, row = box.querySelector('.row');
    if (desktop) {
      if (!messenger) return text('Du nutzt die Werkbank als Programm.');
      text(active ? 'Benachrichtigungen für neue Nachrichten sind an.' : 'Benachrichtigungen für neue Nachrichten sind aus.');
      if (active) row.append(button('Test senden', async () => { new Notification(t('Neue Nachricht'), { body: 'Werkbank' }); }), button('Ausschalten', async () => { unlisten(); flag(OFF, true); card(user); }, 'ghost'));
      else row.append(button('Einschalten', async () => { flag(OFF, false); listen(); card(user); }, 'primary'));
      return;
    }
    if (android) {
      androidExtras(box, user);
      if (!messenger) return text('Du nutzt die Werkbank als App.');
      text(active ? 'Benachrichtigungen für neue Nachrichten sind an.' : 'Benachrichtigungen für neue Nachrichten sind aus.');
      if (active) row.append(button('Test senden', async () => { if (!android.test()) throw new Error('Benachrichtigungen sind für die App blockiert. Erlaube sie in den Einstellungen des Geräts.'); }), button('Ausschalten', async () => { flag(OFF, true); native(false); card(user); }, 'ghost'));
      else row.append(button('Einschalten', async () => { flag(OFF, false); native(true); card(user); }, 'primary'));
      const hint = Object.assign(document.createElement('p'), { className: 'faint', textContent: 'Benachrichtigungen kommen nur, solange du angemeldet bist. Damit die Anmeldung nicht abläuft, wähle oben „Angemeldet bleiben“.' }); hint.style.fontSize = '12px'; box.append(hint);
      return;
    }
    if (!isApp) {
      downloadLinks(box, row);
      if (install) { text('Die Werkbank lässt sich als App installieren. Die Website bleibt wie bisher.'); row.append(button('App installieren', async () => { const p = install; install = null; await p.prompt(); card(user); }, 'primary')); }
      else if (/iPhone|iPad/.test(navigator.userAgent)) text('Als App installieren: in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.');
      else text('Als App installieren: im Browsermenü „App installieren“ wählen (Chrome oder Edge, über die https-Adresse).');
      return;
    }
    if (!messenger) return text('Du nutzt die Werkbank als App.');
    if (!canPush()) return text('Dieses Gerät unterstützt keine Benachrichtigungen für Apps.');
    if (active) { text('Benachrichtigungen für neue Nachrichten sind an.');
      row.append(button('Test senden', async () => { const r = await call('/api/push/test', {}); say(r.sent ? 'Test gesendet' : 'Der Test ließ sich nicht senden'); }), button('Ausschalten', async () => { await disable(); card(user); }, 'ghost')); }
    else { text('Benachrichtigungen für neue Nachrichten sind aus.'); row.append(button('Einschalten', async () => { await ask(); card(user); }, 'primary')); }
  }

  // Windows-Programm: kein Push-Dienst nötig. Es läuft im Hintergrund weiter und hört selbst beim Server mit.
  let stream = null;
  function listen() {
    if (stream) return; active = true;
    const SINCE = 'wb-app-stand-' + me.id; let since = 0; try { since = +localStorage.getItem(SINCE) || 0; } catch {}
    stream = new EventSource('/api/msg/stream?hintergrund=1' + (since ? '&seit=' + since : ''));
    stream.onmessage = e => {
      const ev = JSON.parse(e.data), m = ev.msg, at = ev.type === 'stand' ? ev.at : m?.at;
      if (at > since) { since = at; try { localStorage.setItem(SINCE, at); } catch {} }
      if (ev.type !== 'msg' || m.to !== me.id || m.quiet) return;
      if (document.hasFocus() && location.pathname.startsWith('/apps/messenger')) return;
      const n = new Notification(t('Neue Nachricht'), { body: [ev.von, t('Inhalt verschlüsselt')].filter(Boolean).join(' · '), tag: 'msg-' + m.from, icon: '/assets/app/icon-192.png' });
      n.onclick = () => { desktop.show(); if (!location.pathname.startsWith('/apps/messenger')) location.href = '/apps/messenger'; };
    };
    // Nach einem Neustart des Servers gibt der Browser sonst auf
    stream.onerror = async () => {
      if (stream?.readyState !== 2) return;
      unlisten(); const r = await fetch('/api/auth/me').catch(() => null);
      if (r?.status === 401) { new Notification('Werkbank', { body: t('Anmeldung abgelaufen. Bitte neu anmelden, sonst kommen keine Meldungen mehr.') }).onclick = () => { desktop.show(); location.href = '/login'; }; return; }
      setTimeout(() => { if (!flag(OFF)) listen(); }, 30000);
    };
  }
  function unlisten() { stream?.close(); stream = null; active = false; }

  // Android-App: Das Mithören übernimmt ein Dienst der App; die Seite schaltet ihn nur ein und aus
  function native(on) { android.setNotify(on, t('Neue Nachricht'), t('Inhalt verschlüsselt')); active = on; }
  // Entschlüsselte Anhänge liegen nur im Speicher der Seite (blob:). Die App bekommt sie stückweise zum Speichern.
  if (android) {
    const blobs = new Map(), make = URL.createObjectURL.bind(URL), drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = o => { const u = make(o); if (o instanceof Blob) blobs.set(u, o); return u; };
    URL.revokeObjectURL = u => { blobs.delete(u); drop(u); };
    let queue = Promise.resolve();
    async function save(blob, name) {
      if (!android.saveBegin(name, blob.type || '')) throw new Error('Speichern nicht möglich');
      for (let i = 0; i < blob.size; i += 786432) {
        const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(i, i + 786432)); });
        if (!android.saveChunk(url.slice(url.indexOf(',') + 1))) throw new Error('Speichern nicht möglich');
      }
      if (!android.saveEnd()) throw new Error('Speichern nicht möglich');
    }
    const take = a => { const blob = a.hasAttribute('download') && blobs.get(a.href); if (!blob) return false; const name = a.download || 'datei'; queue = queue.then(() => save(blob, name)).catch(e => say(e.message)); return true; };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (!take(this)) click.call(this); };
    document.addEventListener('click', e => { const a = e.target.closest?.('a[download]'); if (a && take(a)) e.preventDefault(); }, true);
  }

  // Programme zum Herunterladen: Knopf in der oberen Leiste und im Kasten unter „Mein Konto“
  let files = [];
  const here = () => files.find(f => f.os === (/Android/.test(navigator.userAgent) ? 'android' : /Windows/.test(navigator.userAgent) ? 'windows' : ''));
  const LABEL = { windows: 'Windows-Programm herunterladen', android: 'Android-App herunterladen' };
  function topButton() {
    const bar = document.querySelector('header.top .in, header.topbar .in > .row'), before = bar?.querySelector('#wb-theme, #theme');
    if (!bar || !before || !files.length || bar.querySelector('.wb-dl')) return;
    const f = here(), a = Object.assign(document.createElement('a'), { className: 'btn ghost sm wb-dl', href: f ? '/download/' + f.name : '/apps/konto#appBox', title: 'App herunterladen' });
    a.setAttribute('aria-label', 'App herunterladen'); if (f) a.setAttribute('download', f.name);
    a.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m-5-4 5 5 5-5M5 20h14"/></svg><span>App</span>';
    before.before(a);
  }
  function downloadLinks(box, row) {
    for (const f of files) row.append(Object.assign(document.createElement('a'), { className: 'btn', href: '/download/' + f.name, download: f.name, textContent: LABEL[f.os] }));
    if (files.some(f => f.os === 'windows')) { const p = Object.assign(document.createElement('p'), { className: 'faint', textContent: 'Windows: Vor dem Entpacken Rechtsklick auf die ZIP, „Eigenschaften“, „Zulassen“ anhaken. Dann entpacken und Werkbank.exe starten. Bei der Warnung auf „Weitere Informationen“ und „Trotzdem ausführen“ klicken.' }); p.style.fontSize = '12px'; box.append(p); }
  }

  // Windows-Programm: Fokus-Timer und Zeiterfassung als kleines Fenster, das im Vordergrund bleibt
  function miniSetup() {
    const kind = /^\/apps\/(fokus|arbeitszeit)(\.html)?$/.exec(location.pathname)?.[1], head2 = document.querySelector('.page-head');
    if (!kind || !head2 || typeof desktop.mini !== 'function' || head2.querySelector('.wb-mini-on')) return;
    head('style', { textContent: `body.wb-mini { overflow: auto; } body.wb-mini :is(header.top, .page-head, footer) { display: none !important; }
      body.wb-mini main.wrap { padding: 34px 10px 10px; margin: 0; max-width: none; }
      body.wb-mini .side { display: block; } body.wb-mini .side > .stack:not(.panel), body.wb-mini main.wrap > .panel, body.wb-mini #stats { display: none !important; }
      body.wb-mini .side > .panel { border: 0; background: none; padding: 0; box-shadow: none; }
      body.wb-mini .dial { width: min(190px, 64vw, calc(100vh - 160px)); margin: 4px auto; } body.wb-mini .dial .t { font-size: 40px; }
      body.wb-mini #task { font-size: 13px !important; } body.wb-mini #go { min-width: 0 !important; } body.wb-mini :is(#go .kbd, #rst, .dots) { display: none; }
      body.wb-mini .side .row button { padding: 6px 10px; font-size: 13px; }
      body.wb-mini main.wrap > .g2 { display: block; margin: 0 !important; } body.wb-mini .clockbox { padding: 12px; text-align: center; } body.wb-mini .clockbox .big { font-size: 44px; } body.wb-mini .clockbox .row { justify-content: center; }
      .wb-mini-off { position: fixed; top: 6px; right: 6px; z-index: 90; display: none; } body.wb-mini .wb-mini-off { display: inline-flex; }` });
    const set = on => { document.body.classList.toggle('wb-mini', on); desktop.mini(on, kind); if (on) document.activeElement?.blur(); };
    const open = button('Mini-Fenster', async () => set(true), 'wb-mini-on'), close = button('Groß', async () => set(false), 'sm wb-mini-off');
    open.title = t('Klein machen und immer im Vordergrund halten');
    head2.append(open); document.body.append(close);
    const fromHash = () => { if (location.hash !== '#mini') return; history.replaceState(null, '', location.pathname); set(true); };
    addEventListener('hashchange', fromHash); fromHash();
  }

  // Android-App: Widget („Heute“ und Wetter) mit dem Stand der Startseite versorgen
  async function pushWidget() {
    const now = window.wbToday; if (!android || typeof android.widget !== 'function' || !now || !window.WB) return;
    const city = (await window.WB.Store.get('hub', {}))?.city || null;
    android.widget(JSON.stringify({ day: now.day, unit: window.WB.getPrefs().tempUnit === 'f' ? 'fahrenheit' : 'celsius',
      city: city && { name: city.name, lat: city.lat, lon: city.lon }, count: now.items.length, items: now.items.slice(0, 4).map(i => ({ text: String(i.text), val: String(i.val ?? ''), bad: !!i.bad })) }));
  }
  if (android) addEventListener('wb-today', () => pushWidget().catch(() => {}));
  function androidExtras(box, user) {
    if (typeof android.isLock !== 'function') return;
    const on = android.isLock(), p = Object.assign(document.createElement('p'), { className: 'mute', textContent: t(on ? 'Fingerabdruck-Sperre ist an.' : 'Fingerabdruck-Sperre ist aus.') }), row = Object.assign(document.createElement('div'), { className: 'row' });
    p.style.fontSize = '13px';
    row.append(button(t(on ? 'Sperre ausschalten' : 'Sperre einschalten'), async () => {
      android.setLock(!on); // die App fragt erst nach Fingerabdruck oder Geräte-PIN
      for (let i = 0; i < 120 && android.isLock() === on; i++) await new Promise(r => setTimeout(r, 500));
      card(user);
    }, on ? 'ghost' : 'primary'), button(t('Widget zum Startbildschirm hinzufügen'), async () => { if (!android.pinWidget()) throw new Error('Füge das Widget über den Startbildschirm hinzu: lange auf eine freie Stelle drücken, „Widgets“, Werkbank.'); }));
    box.append(p, row);
    if (typeof android.noteHidden !== 'function') return;
    const hidden = android.noteHidden(), q = Object.assign(document.createElement('p'), { className: 'faint', textContent: t(hidden ? 'Der Dauerhinweis ist ausgeblendet. Gemeldet werden nur Nachrichten und neue Versionen.' : 'Android zeigt dauerhaft „Wartet auf neue Nachrichten“. Du kannst diesen Hinweis ausschalten, Nachrichten kommen weiter.') });
    q.style.fontSize = '12px'; box.append(q);
    if (!hidden) { const r = Object.assign(document.createElement('div'), { className: 'row' }); r.append(button(t('Dauerhinweis ausblenden'), async () => { android.hideNote();
      addEventListener('focus', () => card(user), { once: true }); document.addEventListener('visibilitychange', () => { if (!document.hidden) card(user); }, { once: true }); }, 'ghost')); box.append(r); }
  }

  // Windows-Programm und Android-App: Gibt es eine neuere Version, erscheint oben „Update“
  const myBuild = +(/WerkbankBuild\/(\d+)/.exec(navigator.userAgent)?.[1] || 0);
  async function checkUpdate() {
    const bar = document.querySelector('header.top .in, header.topbar .in > .row'), before = bar?.querySelector('#wb-theme, #theme');
    if (!before || bar.querySelector('.wb-up')) return;
    const os = desktop ? 'windows' : 'android', f = (await call('/api/apps/downloads').catch(() => [])).find(x => x.os === os);
    if (!f?.build || f.build <= myBuild || bar.querySelector('.wb-up')) return;
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'primary sm wb-up', title: t('Neue Version installieren') });
    const label = s => { b.textContent = s; };
    label('Update');
    const fail = m => { b.disabled = false; label('Update'); window.alert(t('Aktualisieren hat nicht geklappt:') + ' ' + m); };
    b.onclick = async () => {
      const self = desktop ? typeof desktop.update === 'function' : typeof android.update === 'function';
      if (!self) { // ältere Version ohne eingebautes Aktualisieren: einmal von Hand
        window.alert(t(desktop ? 'Diese Version kann sich noch nicht selbst aktualisieren. Die neue ZIP wird jetzt geladen: Programm beenden, ZIP über den alten Ordner entpacken und neu starten.' : 'Diese Version kann sich noch nicht selbst aktualisieren. Die neue App wird jetzt geladen: danach öffnen und „Aktualisieren“ wählen.'));
        location.href = '/download/' + f.name; return;
      }
      if (!window.confirm(t(desktop ? 'Jetzt aktualisieren? Das Programm startet danach neu.' : 'Jetzt aktualisieren? Android fragt noch einmal nach.'))) return;
      b.disabled = true; label('…');
      const show = s => { const pct = /^lädt (\d+)/.exec(s)?.[1]; label(pct !== undefined ? pct + ' %' : '…'); };
      if (desktop) { const r = await desktop.update(show).catch(e => ({ error: e.message })); if (r?.error) fail(r.error); return; }
      android.update();
      const timer = setInterval(() => {
        const s = android.updateState();
        if (s.startsWith('lädt')) return show(s);
        clearInterval(timer);
        if (s.startsWith('fehler:')) return fail(s.slice(7).trim());
        b.disabled = false; label('Update'); // Android fragt jetzt nach, oder die Erlaubnis fehlt noch
      }, 400);
    };
    before.before(b);
  }
  function watchUpdate() { checkUpdate(); setInterval(checkUpdate, 30 * 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); }); }

  let me = null;
  addEventListener('beforeinstallprompt', e => { install = e; if (me) card(me); });
  async function start() {
    const r = await fetch('/api/auth/me').catch(() => null); if (!r?.ok) return; me = (await r.json()).user; if (!me) return;
    const messenger = me.owner || (me.apps || []).includes('messenger');
    if (desktop) { miniSetup(); watchUpdate(); if (messenger && !me.mustChange && !me.setup2fa && !flag(OFF)) listen(); return card(me); }
    if (android) { pushWidget().catch(() => {}); watchUpdate(); const may = messenger && !me.mustChange && !me.setup2fa; if (may || !messenger) native(may && !flag(OFF)); return card(me); }
    files = await call('/api/apps/downloads').catch(() => []); topButton();
    if (isApp && messenger && !me.mustChange && !me.setup2fa && canPush() && !flag(OFF)) {
      if (Notification.permission === 'granted') await enable().catch(() => {});
      else if (Notification.permission === 'default' && !flag(LATER)) banner();
    }
    card(me);
  }
  // Diese Datei wird nachgeladen: Das „load“-Ereignis kann dann schon vorbei sein
  const go = () => start().catch(() => {});
  if (!/^\/login/.test(location.pathname)) document.readyState === 'complete' ? go() : addEventListener('load', go);
  window.WBApp = {
    isApp, get push() { return active; },
    // Nachrichten gelesen: Meldung und Punkt am App-Symbol wegräumen
    async seen(from) { android?.seen(from); if (own || !('serviceWorker' in navigator)) return; const reg = await navigator.serviceWorker.getRegistration(); (await reg?.getNotifications({ tag: 'msg-' + from }))?.forEach(n => n.close()); navigator.clearAppBadge?.().catch(() => {}); }
  };
})();
