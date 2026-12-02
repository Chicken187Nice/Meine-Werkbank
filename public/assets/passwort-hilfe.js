'use strict';
// Rückmeldung beim Passwort: anzeigen/verbergen, Feststelltaste, Leerzeichen und Regeln, die sich beim Tippen abhaken.
// Die Regeln spiegeln pwPolicy in server.js. Maßgeblich bleibt die Prüfung auf dem Server.
(() => {
  const COMMON = ['passwort', 'password', '123456', '12345678', '123456789', 'qwertz', 'qwerty', 'hallo', 'letmein', 'iloveyou', 'admin', 'welcome', 'werkbank', 'sommer', 'winter', 'fussball', 'schatz', 'abc123', 'baller'];
  // --- weakPw: Muster- und Wörterprüfung (Server und passwort-hilfe.js enthalten diesen Block wortgleich) ---
  const PW_WORDS = ['passwort', 'password', 'passwd', 'kennwort', 'geheim', 'secret', 'qwertz', 'qwerty', 'asdfgh', 'yxcvbn', 'zxcvbn', 'hallo', 'hello', 'welt', 'world', 'letmein', 'iloveyou', 'ichliebedich', 'admin', 'administrator', 'root', 'user', 'login', 'guest', 'test', 'testen', 'welcome', 'willkommen', 'werkbank', 'master', 'monkey', 'dragon', 'shadow', 'sunshine', 'princess', 'football', 'baseball', 'soccer', 'superman', 'batman', 'starwars', 'pokemon', 'minecraft', 'fortnite', 'google', 'facebook', 'instagram', 'whatsapp', 'apple', 'samsung', 'iphone', 'computer', 'internet', 'fussball', 'bayern', 'dortmund', 'schalke', 'werder', 'muenchen', 'berlin', 'hamburg', 'deutschland', 'germany', 'schatz', 'liebe', 'mama', 'papa', 'mutti', 'vati', 'baby', 'engel', 'hase', 'maus', 'hund', 'katze', 'blume', 'sonne', 'mond', 'sterne', 'himmel', 'sommer', 'winter', 'fruehling', 'herbst', 'januar', 'februar', 'maerz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag', 'abc', 'abcd', 'abcdef', 'abc123', 'baller', 'zuhause', 'freunde', 'familie', 'schule', 'ausbildung', 'michael', 'thomas', 'andreas', 'daniel', 'christian', 'alexander', 'sebastian', 'maximilian', 'lukas', 'jonas', 'leon', 'felix', 'julia', 'sarah', 'laura', 'lisa', 'anna', 'maria', 'sophie', 'lena', 'changeme', 'default', 'temp', 'temporary', 'newpass', 'neu', 'asdf', 'qaywsx', 'trustno', 'abgabe'];
  const PW_SEQ = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertzuiop', 'qwertyuiop', 'asdfghjkl', 'yxcvbnm', 'zxcvbnm'];
  function weakPw(p) {
    const l = p.toLowerCase();
    // 1. Wiederholt sich (z. B. „Ab1!Ab1!Ab1!“ oder „aaaaaaaaaaaa“)
    for (let k = 1; k <= l.length / 2; k++) { let same = true; for (let i = 0; i + k < l.length; i++) if (l[i] !== l[i + k]) { same = false; break; } if (same) return 'Das Passwort wiederholt sich. Nimm etwas, das sich nicht wiederholt';
    }
    if (new Set(l).size < 6) return 'Das Passwort hat zu wenige verschiedene Zeichen';
    // 2. Zeichenfolgen (abc, 321, qwertz) und gleiche Zeichen in Reihe zählen nur einmal
    let cut = 0, i = 0;
    while (i < l.length - 1) {
      let best = 1, j = i; while (j + 1 < l.length && l[j + 1] === l[i]) j++; best = j - i + 1;
      for (const sq of PW_SEQ) { const a = sq.indexOf(l[i]); if (a < 0) continue; for (const d of [1, -1]) { let n = 1; while (i + n < l.length && sq[a + d * n] === l[i + n]) n++; best = Math.max(best, n); } }
      if (best >= 3) { cut += best - 1; i += best; } else i++;
    }
    if (l.length - cut < 8) return 'Das Passwort besteht zu sehr aus einfachen Mustern wie Wiederholungen, Zeichenfolgen (abc, 123) oder Tastaturreihen';
    // 3. Besteht es (fast) nur aus häufigen Wörtern, Zahlen und Zeichen? Auch ab 16 Zeichen
    const base = l.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
    const words = [...PW_WORDS].sort((a, b) => b.length - a.length);
    // Einmal mit den Zeichen wie getippt, einmal mit Ersatzschreibweisen (P@ssw0rt, 5ommer): Ziffern und Sonderzeichen zählen nicht als eigener Inhalt
    const leet = one => base.replace(/0/g, 'o').replace(/1/g, one).replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's');
    for (const text of [base, leet('i'), leet('l')]) {
      let s = text.replace(/[^a-z0-9]/g, ''), found = false;
      for (const w of words) { const w2 = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'); if (s.includes(w2)) { found = true; s = s.split(w2).join('.'); } }
      if (found && s.replace(/[^a-z]/g, '').length <= 3) return 'Das Passwort besteht fast nur aus häufigen Wörtern und Zahlen. Nimm etwas Eigenes oder eine Passphrase aus mehreren ungewöhnlichen Wörtern';
    }
    return null;
  }
  // --- Ende weakPw ---
  // Wie pwVariants in server.js: Beim erzeugten Einmalpasswort (16 Zeichen) sind Bindestriche und Leerzeichen egal
  function variants(p) {
    const bare = p.replace(/[\s\-\u2010-\u2015\u2212]/g, '');
    return /^[A-HJ-NP-Za-km-np-z2-9]{16}$/.test(bare) ? [...new Set([p, bare.match(/.{4}/g).join('-'), bare])] : [p];
  }
  // Einheitliche Schreibweise, aus der ein neuer Messenger-Tresor seinen Schlüssel ableitet
  const canon = p => { const v = variants(p); return v[1] || v[0]; };
  function rules(p, name) {
    const weak = p.length >= 10 ? weakPw(p) : null, l = p.toLowerCase(), kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(p)).length;
    const list = [
      [p.length >= 10 && p.length <= 200, p.length > 200 ? 'Höchstens 200 Zeichen' : `Mindestens 10 Zeichen (${p.length} eingegeben)`],
      [p.length >= 16 || kinds >= 3, p.length >= 16 ? 'Ab 16 Zeichen reicht jede Mischung' : `Drei Zeichenarten oder 16 Zeichen: Klein, Groß, Ziffer, Sonderzeichen (${kinds} von 3)`],
      [p.length > 0 && !(p.length < 16 && COMMON.some(c => l.includes(c))) && !/^(.)\1+$/.test(p), 'Kein sehr häufiges Wort wie „passwort“ oder „sommer“ (außer ab 16 Zeichen)']
    ];
    list.push([p.length > 0 && !(weak && !/fast nur/.test(weak)), 'Keine Wiederholungen, Zeichenfolgen (abc, 123) oder Tastaturreihen']);
    list.push([p.length > 0 && !(weak && /fast nur/.test(weak)), 'Nicht (fast) nur häufige Wörter mit Zahlen, auch nicht ab 16 Zeichen']);
    if (name) list.push([p.length > 0 && !l.includes(name.toLowerCase()), `Dein Name „${name}“ kommt nicht darin vor`]);
    return list;
  }
  // input: Passwortfeld. opts: show (Knopf „Anzeigen“), neu (Regeln prüfen), name() , repeat (zweites Feld), active() (ob gerade geprüft wird)
  function attach(input, opts = {}) {
    const field = input.closest('label') || input.parentNode;
    const box = document.createElement('div'); box.className = 'pwhelp'; box.setAttribute('aria-live', 'polite');
    if (opts.after) opts.after.after(box); else field.after(box);
    if (opts.show !== false) {
      const row = document.createElement('div'); row.className = 'pwrow'; input.before(row); row.appendChild(input);
      const eye = document.createElement('button'); eye.type = 'button'; eye.className = 'sm ghost pweye'; eye.textContent = 'Anzeigen'; row.appendChild(eye);
      eye.onclick = () => { const hide = input.type === 'text'; input.type = hide ? 'password' : 'text'; eye.textContent = hide ? 'Anzeigen' : 'Verbergen'; };
    }
    let caps = false;
    const draw = () => {
      const p = input.value, lines = [];
      if (caps) lines.push(['warn', 'Die Feststelltaste ist an.']);
      if (p && p !== p.trim() && variants(p).length === 1) lines.push(['warn', 'Am Anfang oder Ende steht ein Leerzeichen. Das zählt als Teil des Passworts.']);
      if (opts.neu && (!opts.active || opts.active()) && (p || opts.always)) {
        for (const [ok, text] of rules(p, opts.name && opts.name())) lines.push([ok ? 'ok' : 'no', text]);
        if (opts.repeat) lines.push([p && opts.repeat.value === p ? 'ok' : 'no', opts.repeat.value && opts.repeat.value !== p ? 'Die Wiederholung weicht noch ab' : 'Beide Eingaben sind gleich']);
      }
      box.replaceChildren(...lines.map(([kind, text]) => { const d = document.createElement('div'); d.className = kind; d.textContent = text; return d; }));
    };
    const key = e => { if (e.getModifierState) { const c = e.getModifierState('CapsLock'); if (c !== caps) { caps = c; draw(); } } };
    input.addEventListener('input', draw); input.addEventListener('keydown', key); input.addEventListener('keyup', key); input.addEventListener('blur', () => { caps = false; draw(); });
    if (opts.repeat) opts.repeat.addEventListener('input', draw);
    input.form?.addEventListener('reset', () => setTimeout(draw));
    draw(); return { draw };
  }
  // Uhrzeit, ab der es wieder geht („23:49 Uhr“)
  const bis = min => new Date(Date.now() + min * 60000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr';
  // Meldung mit Überschrift und Erklärung in ein Element schreiben
  function fill(el, title, hint, retryMin) {
    const b = document.createElement('b'); b.textContent = title; el.replaceChildren(b);
    for (const t of [retryMin ? `Wieder möglich ab etwa ${bis(retryMin)}.` : '', hint || '']) if (t) { const d = document.createElement('div'); d.textContent = t; el.appendChild(d); }
  }
  window.WBPass = { attach, rules, fill, variants, canon, weakPw };
})();
