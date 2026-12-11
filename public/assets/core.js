// Werkbank – gemeinsame Helfer für alle Seiten
// Windows-Programm und Android-App laufen im Hintergrund weiter. Ohne Eingabe in den letzten 5 Minuten (oder verdeckt)
// werden Anfragen markiert, damit der Server die Anmeldung dadurch nicht verlängert.
if (/ Werkbank(Desktop|Android)\//.test(navigator.userAgent)) (() => {
  const KEY = 'wb-eingabe', real = window.fetch.bind(window); // sessionStorage: gilt auch nach dem Seitenwechsel
  let last = 0; try { last = +sessionStorage.getItem(KEY) || 0; } catch {}
  const seen = e => { if (!e.isTrusted || Date.now() - last < 5000) return; last = Date.now(); try { sessionStorage.setItem(KEY, last); } catch {} };
  for (const t of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(t, seen, { capture: true, passive: true });
  window.fetch = (input, init = {}) => {
    if (!document.hidden && Date.now() - last < 3e5) return real(input, init);
    const req = input instanceof Request;
    if (new URL(req ? input.url : input, location.href).origin !== location.origin) return real(input, init);
    const headers = new Headers(init.headers || (req ? input.headers : undefined)); headers.set('X-WB-Ruhe', '1');
    return real(input, { ...init, headers });
  };
})();
(function () {
  'use strict';

  // ---------- App-Verzeichnis ----------
  const I = {
    finanzen: '<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/>',
    abos: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/>',
    kueche: '<path d="M6 3v8a3 3 0 0 0 3 3v7M9 3v5M12 3v8a3 3 0 0 1-3 3"/><path d="M18 21V3c-2 1-3 4-3 8h3"/>',
    gewohnheiten: '<path d="M4 12l4 4L20 5"/><path d="M4 19h16"/>',
    lernen: '<rect x="3" y="6" width="14" height="12" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v10"/>',
    erklaert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/>',
    tippen: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    spiele: '<path d="M6 12h4M8 10v4"/><circle cx="16" cy="11" r=".6"/><circle cx="18" cy="13" r=".6"/><path d="M7 6h10a5 5 0 0 1 4.9 6l-.6 3a3 3 0 0 1-5.3 1.2L14.5 14h-5L8 16.2A3 3 0 0 1 2.7 15l-.6-3A5 5 0 0 1 7 6z"/>',
    entscheiden: '<path d="M12 3v18M5 7h14M5 7l-3 7a4 4 0 0 0 6 0zM19 7l-3 7a4 4 0 0 0 6 0z"/>',
    rechner: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15v3"/>',
    reisen: '<path d="M3 11l18-8-8 18-2-8z"/>',
    bewerbung: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="9" r="2.5"/><path d="M8.5 16a3.5 3.5 0 0 1 7 0"/>',
    wochenbericht: '<path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    fokus: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
    notizen: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>',
    passwort: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    kalender: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
    arbeitszeit: '<path d="M4 12V8h15v3M4 8v11h8M9 8V5h5v3"/><circle cx="17" cy="17" r="4.5"/><path d="M17 15v2l1.5 1"/>',
    merkliste: '<path d="M11 6h9M11 12h9M11 18h9M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17"/>',
    ablage: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M8 12h8M8 16h5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.600 12 3z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
    ki: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM5.5 15.5l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z"/>',
    devtools: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
    flatpack: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L20 3M16.5 6.5l3 3M13.5 9.5l2 2"/>',
    countdown: '<path d="M6 2h12M6 22h12M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10"/>',
    outfits: '<path d="M8 3l4 3 4-3 5 4-3 4-2-1v11H8V10l-2 1-3-4z"/>',
    messenger: '<path d="M4 5h16v11H9l-5 4z"/><path d="M9 10h6"/>',
    admin: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    konto: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    home: '<path d="M4 11l8-7 8 7v9H4z"/>',
    aufgaben: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
    berichtsheft: '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h3"/><path d="M14 17l1.5 1.5L19 15"/>',
    schule: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5"/>',
    lesezeichen: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    pihole: '<path d="M12 3c4 3 7 3 8 3 0 8-3 13-8 15C7 19 4 14 4 6c1 0 4 0 8-3z"/><path d="M9 12l2 2 4-4"/>',
    monitor: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    protokoll: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    docker: '<path d="M3 13h18c0 4-3.5 7-9 7s-9-3-9-7z"/><path d="M6 13V9h4v4M10 13V9h4v4M10 9V5h4v4M14 13V9h4v4"/>',
    wartung: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    geraete: '<rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 17h.01M11 17h.01M8 10a6 6 0 0 1 8 0M5 7a10 10 0 0 1 14 0"/>',
    haushalt: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M9 14.5l2 2 4-4"/>',
    fahrzeug: '<path d="M4 16v-4l2-5h12l2 5v4z"/><path d="M4 12h16"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
    wetter: '<circle cx="8" cy="8" r="3.5"/><path d="M8 1.5v1.5M1.5 8H3M3.4 3.4l1 1M12.6 3.4l-1 1"/><path d="M10 20h8a3.5 3.5 0 0 0 .3-7A5 5 0 0 0 9 14a3 3 0 0 0 1 6z"/>',
    pakete: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10M7.5 5l9 4"/>',
    amp: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M13 7.5h4M13 16.5h4"/>',
    serverdb: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12v6c0 1.700 3.600 3 8 3s8-1.300 8-3v-6"/>',
    aktivdb: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/>',
    karte: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.500 3 14.500 0 18M12 3c-3 3.500-3 14.500 0 18"/>',
    probleme: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 .900-1 1.700M12 17h.01"/>',
    tickets: '<path d="M8 9a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0z"/><path d="M12 11v8M9 5L7.5 3.5M15 5l1.5-1.5M8 12H4M20 12h-4M8 16l-3.500 3M16 16l3.5 3"/>',
    ticketadmin: '<path d="M3 8V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a3 3 0 0 0 0 6v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4a3 3 0 0 0 0-6z"/><path d="M8 10h8M8 14h5"/>',
    jellyfin: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5.5 3-5.5 3z"/>',
    cockpit: '<path d="M3 17a9 9 0 1 1 18 0"/><path d="M12 17l4-5"/><circle cx="12" cy="17" r="1.4"/><path d="M5.5 17h1M17.5 17h1M12 9.5v1"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21a2 2 0 0 0 4 0"/>',
    belloff: '<path d="M6 8a6 6 0 0 1 9.5-4.9M18 8c0 7 3 8 3 8H8"/><path d="M10 21a2 2 0 0 0 4 0M3 3l18 18"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    pin: '<path d="M12 17v5M8 3h8l-1 6 3 3H6l3-3z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    moon: '<path d="M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z"/>',
    auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>'
  };
  // Eigenes Symbol (Emoji) aus den Einstellungen geht vor
  const icon = (name, size = 18) => { const e = D.emoji(name); return e ? `<span class="emo" style="font-size:${Math.round(size * .95)}px" aria-hidden="true">${e}</span>` : drawn(name, size); };
  const drawn = (name, size) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ''}</svg>`;

  // Bereiche mit eigener Farbe: [dunkles Design, helles Design]. Reihenfolge = Wichtigkeit auf der Startseite.
  const GROUPS = {
    'Täglich':        { c: ['#a78bfa', '#6a46d6'], d: 'Termine, Aufgaben, Nachrichten', subs: ['Organisieren', 'Austausch & Auskunft'] },
    'Ausbildung':     { c: ['#5aa9ff', '#1b66c9'], d: 'Berichtsheft, Schule, Bewerbung', subs: ['Nachweise', 'Schule & Bewerbung'] },
    'Lernen & Wissen':{ c: ['#fb923c', '#c2410c'], d: 'Üben, Nachschlagen, Lesen', subs: ['Üben', 'Nachschlagen'] },
    'Server':         { c: ['#a3e635', '#4d7c0f'], d: 'System, Pflege, Netz (nur Admins)', subs: ['Überwachung', 'Pflege', 'Netzwerk'] },
    'Zuhause & Geld': { c: ['#3ddc97', '#0b8a58'], d: 'Finanzen, Küche, Fahrzeug', subs: ['Geld & Post', 'Haus & Fahrzeug'] },
    'Freizeit':       { c: ['#ffbd4a', '#a86a00'], d: 'Filme, Spiele, Reisen', subs: ['Schauen & Spielen', 'Unterwegs & Stil'] },
    'Planen':         { c: ['#ff5a6e', '#d02840'], d: 'Gewohnheiten, Fokus, Fristen', subs: [] },
    'Werkzeuge':      { c: ['#3cc8d8', '#0a8494'], d: 'Kleine Helfer', subs: ['Alltag', 'Entwickeln'] },
    'Hilfe':          { c: ['#fda4af', '#be123c'], d: 'Fehler melden', subs: [] }
  };
  // Reihenfolge = Reihenfolge im Bereich. k: Wörter, unter denen die Suche die Kachel auch findet
  const APPS = [
    { id: 'kalender', s: 'Organisieren', t: 'Kalender', g: 'Täglich', d: 'Termine, Feiertage, Fristen', k: 'datum urlaub geburtstag' },
    { id: 'aufgaben', s: 'Organisieren', t: 'Aufgaben', g: 'Täglich', d: 'Kanban mit Fälligkeiten', k: 'todo to-do liste' },
    { id: 'notizen', s: 'Organisieren', t: 'Notizen', g: 'Täglich', d: 'Markdown und Checklisten', k: 'merken zettel text' },
    { id: 'messenger', s: 'Austausch & Auskunft', t: 'Messenger', g: 'Täglich', d: 'Ende-zu-Ende-verschlüsselt', k: 'chat nachrichten schreiben' },
    { id: 'ki', s: 'Austausch & Auskunft', t: 'KI-Assistent', g: 'Täglich', d: 'Lokale KI auf deinem Server', k: 'chatbot fragen ai' },
    { id: 'wetter', s: 'Austausch & Auskunft', t: 'Wetter', g: 'Täglich', d: '48 Stunden und 7 Tage', k: 'regen temperatur vorhersage' },
    { id: 'berichtsheft', s: 'Nachweise', t: 'Berichtsheft', g: 'Ausbildung', d: 'Ausbildungsnachweis pro Woche', k: 'azubi ihk nachweis' },
    { id: 'arbeitszeit', s: 'Nachweise', t: 'Arbeitszeit', g: 'Ausbildung', d: 'Stempeluhr und Stundenkonto', k: 'stempeln überstunden zeiterfassung' },
    { id: 'schule', s: 'Schule & Bewerbung', t: 'Schule', g: 'Ausbildung', d: 'Stundenplan und Notenschnitt', k: 'noten klausur prüfung berufsschule' },
    { id: 'lernen', s: 'Üben', t: 'C#-Trainer', g: 'Lernen & Wissen', d: 'Karteikarten, Quiz, Java → C#', k: 'programmieren csharp lernkarten' },
    { id: 'tippen', s: 'Üben', t: 'Tipp-Trainer', g: 'Lernen & Wissen', d: 'Tempo und Genauigkeit, mit Code', k: 'tastatur schreiben zehnfinger' },
    { id: 'erklaert', s: 'Üben', t: 'Erklärt', g: 'Lernen & Wissen', d: 'Netz, Krypto, Motor interaktiv', k: 'lernen erklärung' },
    { id: 'bewerbung', s: 'Schule & Bewerbung', t: 'Bewerbungs-Kit', g: 'Ausbildung', d: 'Lebenslauf, Anschreiben, Interview', k: 'job cv' },
    { id: 'system', s: 'Überwachung', t: 'System', g: 'Server', d: 'CPU, RAM, Speicher, Laufzeit', k: 'auslastung platte strom' },
    { id: 'docker', s: 'Überwachung', t: 'Docker', g: 'Server', d: 'Container, Auslastung, Neustarts', k: 'container' },
    { id: 'wartung', s: 'Pflege', t: 'Updates & Backups', g: 'Server', d: 'Updates, Sicherung, Speicherplatz', k: 'sicherung backup aktualisieren wartung' },
    { id: 'monitor', s: 'Überwachung', t: 'Dienste-Monitor', g: 'Server', d: 'Erreichbarkeit und Zertifikate', k: 'online offline uptime' },
    { id: 'pihole', s: 'Netzwerk', t: 'Pi-hole', g: 'Server', d: 'Warnungen, Blockrate, Schalter', k: 'werbung blocker dns' },
    { id: 'geraete', s: 'Netzwerk', t: 'Heimnetz-Geräte', g: 'Server', d: 'Wer ist im Netz, was ist neu', k: 'netzwerk wlan ip' },
    { id: 'karte', s: 'Netzwerk', t: 'Weltkarte', g: 'Server', d: 'Server, Dienste und Anmeldeorte weltweit', k: 'karte standort anmeldung herkunft playit tunnel frankfurt münchen geoip verbindungen' },
    { id: 'serverdb', s: 'Überwachung', t: 'Server-Tabellen', g: 'Server', d: 'Container, Geräte, Dienste und Platten als Tabellen', k: 'datenbank tabelle liste container docker geräte dienste platten backups csv export' },
    { id: 'aktivdb', s: 'Pflege', t: 'Aktivitäts-Tabellen', g: 'Server', d: 'Anmeldungen, Zugriffe, Konten, Änderungen, Tickets', k: 'datenbank tabelle liste anmeldungen zugriffe konten protokoll tickets csv export' },
    { id: 'protokoll', s: 'Pflege', t: 'Protokoll', g: 'Server', d: 'Zugriffe, Anmeldungen, Sperren', k: 'log sicherheit login' },
    { id: 'finanzen', s: 'Geld & Post', t: 'Finanzen', g: 'Zuhause & Geld', d: 'Einnahmen, Ausgaben, Sparziele', k: 'geld budget konto sparen' },
    { id: 'abos', s: 'Geld & Post', t: 'Abo-Killer', g: 'Zuhause & Geld', d: 'Abos und Kündigungsfristen', k: 'vertrag kündigen' },
    { id: 'pakete', s: 'Geld & Post', t: 'Pakete', g: 'Zuhause & Geld', d: 'Sendungen verfolgen', k: 'dhl lieferung sendung' },
    { id: 'kueche', s: 'Haus & Fahrzeug', t: 'Küche', g: 'Zuhause & Geld', d: 'Vorrat, Wochenplan, Einkaufsliste', k: 'rezepte kochen essen einkaufen' },
    { id: 'haushalt', s: 'Haus & Fahrzeug', t: 'Haushalt', g: 'Zuhause & Geld', d: 'Putzplan mit Fälligkeiten', k: 'putzen' },
    { id: 'fahrzeug', s: 'Haus & Fahrzeug', t: 'Fahrzeug', g: 'Zuhause & Geld', d: 'Tankbuch, Verbrauch, TÜV', k: 'auto tanken motorrad' },
    { id: 'jellyfin', s: 'Schauen & Spielen', t: 'Jellyfin', g: 'Freizeit', d: 'Filme und Serien vom Server', k: 'video stream mediathek' },
    { id: 'spiele', s: 'Schauen & Spielen', t: 'Spielhalle', g: 'Freizeit', d: 'Snake mit Twist, Reaktionstest', k: 'spiele games' },
    { id: 'merkliste', s: 'Schauen & Spielen', t: 'Merkliste', g: 'Freizeit', d: 'Filme, Serien, Bücher, Spiele', k: 'watchlist' },
    { id: 'amp', s: 'Schauen & Spielen', t: 'AMP', g: 'Freizeit', d: 'Spielserver starten und stoppen', k: 'minecraft ark spielserver gameserver konsole cubecoders' },
    { id: 'reisen', s: 'Unterwegs & Stil', t: 'Reiseplaner', g: 'Freizeit', d: 'Route, Packliste, Budget', k: 'urlaub koffer' },
    { id: 'outfits', s: 'Unterwegs & Stil', t: 'Outfits', g: 'Freizeit', d: '6 neue Looks jeden Montag', k: 'kleidung mode style' },
    { id: 'entscheiden', s: 'Unterwegs & Stil', t: 'Entscheider', g: 'Freizeit', d: 'Matrix oder Glücksrad', k: 'zufall' },
    { id: 'gewohnheiten', s: '', t: 'Gewohnheiten', g: 'Planen', d: 'Streaks, Heatmap, Level', k: 'habit routine' },
    { id: 'fokus', s: '', t: 'Fokus-Timer', g: 'Planen', d: 'Pomodoro mit Statistik', k: 'timer wecker konzentration' },
    { id: 'countdown', s: '', t: 'Countdowns', g: 'Planen', d: 'Urlaub, Geburtstage, Deadlines', k: 'tage bis' },
    { id: 'wochenbericht', s: 'Nachschlagen', t: 'Wochenbericht', g: 'Lernen & Wissen', d: 'Die Ereignisse der Woche', k: 'nachrichten news rss' },
    { id: 'lesezeichen', s: 'Nachschlagen', t: 'Lesezeichen', g: 'Lernen & Wissen', d: 'Deine wichtigsten Links', k: 'bookmarks webseiten' },
    { id: 'ablage', s: 'Alltag', t: 'Ablage', g: 'Werkzeuge', d: 'Texte zwischen Handy und PC', k: 'zwischenablage kopieren' },
    { id: 'passwort', s: 'Alltag', t: 'Passwort-Schmiede', g: 'Werkzeuge', d: 'Starke Passwörter, lokal', k: 'generator kennwort' },
    { id: 'rechner', s: 'Alltag', t: 'Rechner', g: 'Werkzeuge', d: 'Kredit, Strom, Sparplan, Miete', k: 'taschenrechner zinsen' },
    { id: 'devtools', s: 'Entwickeln', t: 'Dev-Werkzeuge', g: 'Werkzeuge', d: 'JSON, Regex, Base64, Hashes', k: 'entwickler programmieren' },
    { id: 'flatpack', s: 'Entwickeln', t: 'Flatpack Codes', g: 'Werkzeuge', d: 'Zugangs-Codes für mein Spiel', k: 'flatpack empire code zugang sperren freigeben creator spiel server unity discord' },
    { id: 'probleme', s: 'Hilfe', t: 'Häufige Probleme', g: 'Hilfe', d: 'Fehler selbst beheben, Einstellungen', k: 'faq hilfe lösung problem einstellungen anleitung passwort' },
    { id: 'tickets', s: 'Hilfe', t: 'Bug melden', g: 'Hilfe', d: 'Fehler melden und Antworten lesen', k: 'ticket problem hilfe support fehler' },
    { id: 'ticketadmin', s: 'Hilfe', t: 'Ticket-Verwaltung', g: 'Hilfe', d: 'Alle Meldungen bearbeiten', k: 'bug support fehler admin' }
  ].map((a, i) => ({ ...a, nr: String(i + 1).padStart(2, '0') }));
  // ---------- Persönliche Einstellungen (Motor in design.js) ----------
  const D = window.WBDesign({ APPS, GROUPS, toast: m => toast(m), save: (k, v) => Store.set(k, v), logout: () => logout(true) });
  const { applyTheme, paintApp, groupColor, appColor, groupLabel, isLight, themeMode, themeIcon, cycleTheme, setPrefs, getPrefs, normalizePrefs, THEMES, PHASE_NAME, phaseFor } = D;
  let settingsP = null;
  const loadScript = src => new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => { el.remove(); no(new Error(src)); }; document.head.appendChild(el); });
  async function openSettings(tab) {
    try { if (!window.WB.Settings) await (settingsP || (settingsP = loadScript('/assets/einstellungen.js'))); window.WB.Settings.open(tab); }
    catch { settingsP = null; toast('Einstellungen konnten nicht geladen werden'); }
  }

  // ---------- Server-API (Login-Session per Cookie, CSRF-Header) ----------
  // Antworten mit selbst Eingetragenem oder Namen (für die Übersetzung wichtig, siehe i18n.js)
  const OWN_DATA = /^\/api\/(?:data\/(?!ki\b)|auth\/me|msg\/(?:users|conv)|admin\/users|jf\/(?!status)|amp\/(?!status)|flatpack|tickets|ticketadmin|docker|geraete|monitor|news\/(?:reports\/|build)|outfits|rezepte)/;
  async function api(url, opt = {}) {
    const o = { method: opt.method || 'GET', headers: { 'X-WB': '1' }, cache: 'no-store' };
    if (opt.body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
    let r; try { r = await fetch(url, o); }
    catch { throw Object.assign(new Error('Server nicht erreichbar'), { hint: 'Prüfe deine Verbindung und versuch es gleich noch einmal. Es wurde vermutlich nichts gespeichert.' }); }
    if (r.status === 401) { location.href = '/login?grund=abgemeldet&next=' + encodeURIComponent(location.pathname); throw new Error('Nicht angemeldet'); }
    if (opt.stand) opt.stand(r.headers.get('X-WB-Stand'));
    const txt = await r.text(); let data; try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
    if (r.status === 403 && data && data.setup2fa && location.pathname !== '/apps/konto') location.href = '/apps/konto';
    if (!r.ok) throw Object.assign(new Error((data && data.error) || ('Fehler ' + r.status)), { status: r.status, hint: data && data.hint, retryMin: data && data.retryMin });
    if (OWN_DATA.test(url)) window.WBI18N?.keep(data); // Eigenes wird nicht übersetzt
    return data;
  }
  let meP = null;
  const me = () => meP || (meP = api('/api/auth/me').then(r => r.user));

  // ---------- Speicher: pro Nutzer auf dem Server (Docker-Volume) ----------
  const Store = {
    _t: {}, _p: {}, _s: {}, // _s: Stand der geladenen Daten, damit eine veraltete Seite nichts überschreibt
    async get(key, def) {
      try { const v = await api('/api/data/' + key, { stand: s => { if (s !== null) this._s[key] = s; } }); return v === null ? clone(def) : v; } // null = noch nichts gespeichert
      catch (e) { toast('Laden fehlgeschlagen: ' + e.message); return clone(def); }
    },
    set(key, val) {
      if (key !== 'ki') window.WBI18N?.keep(val);
      clearTimeout(this._t[key]);
      const body = JSON.stringify(val);
      this._p[key] = body;
      this._t[key] = setTimeout(() => this._send(key), 300);
    },
    _send(key) {
      const body = this._p[key]; if (body === undefined) return Promise.resolve(); delete this._p[key];
      // keepalive rettet das Speichern beim Seitenwechsel, der Browser erlaubt dafür aber nur 64 kB gleichzeitig:
      // Antwort immer lesen (gibt das Kontingent frei) und bei Ablehnung normal senden
      const headers = { 'Content-Type': 'application/json', 'X-WB': '1', ...(key in this._s ? { 'X-WB-Stand': this._s[key] } : {}) };
      const send = keepalive => fetch('/api/data/' + key, { method: 'PUT', headers, body, keepalive })
        .then(r => r.text().then(() => {
          if (r.status === 409) { toast('Inzwischen kam ein neuer Eintrag dazu. Die Seite lädt neu, deine letzte Änderung bitte wiederholen.'); setTimeout(() => location.reload(), 2500); }
          else if (!r.ok) toast('Speichern fehlgeschlagen'); }));
      const small = body.length < 60000;
      return send(small).catch(e => { if (small) return send(false); throw e; }).catch(() => toast('Server nicht erreichbar, nicht gespeichert'));
    },
    flush() { return Promise.all(Object.keys(this._p).map(k => { clearTimeout(this._t[k]); return this._send(k); })); }
  };
  window.addEventListener('pagehide', () => Store.flush());
  const clone = v => v === undefined ? v : JSON.parse(JSON.stringify(v));

  D.load();

  // ---------- kleine Helfer ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const eur = (n, d = 2) => (isFinite(n) ? n : 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d });
  const num = (n, d = 0) => (isFinite(n) ? n : 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const today = () => ymd(new Date());
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtDate = (s, o = { day: '2-digit', month: '2-digit', year: 'numeric' }) => s ? (typeof s === 'string' && s.length === 10 ? parseYmd(s) : new Date(s)).toLocaleDateString('de-DE', o) : '';
  const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
  const pf = v => parseFloat(String(v).replace(/\./g, '').replace(',', '.')) || 0; // deutsche Zahleneingabe
  const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  let toastEl;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
    // Offene Fenster liegen über allem: Der Hinweis muss hinein, sonst sieht man ihn nicht
    const host = [...document.querySelectorAll('dialog[open]')].filter(d => d.matches(':modal')).pop() || document.body;
    if (toastEl.parentNode !== host) { host.appendChild(toastEl); if (host !== document.body) host.addEventListener('close', () => document.body.appendChild(toastEl), { once: true }); }
    toastEl.textContent = msg; toastEl.classList.add('show');
    // Längere Meldungen bleiben länger stehen
    clearTimeout(toastEl._t); toastEl._t = setTimeout(() => toastEl.classList.remove('show'), Math.min(9000, Math.max(2600, String(msg).length * 70)) * ({ kurz: .6, lang: 1.8, sehrlang: 3 }[getPrefs().toastTime] || 1));
  }
  function download(name, content, type = 'text/plain') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- Gemeinsamer Bearbeiten-Dialog ----------
  // fields: [{ k, l, type: 'text'|'number'|'date'|'time'|'textarea'|'select'|'color', v, opts: [[wert, text]], req }]
  function editForm(title, fields, { danger } = {}) {
    return new Promise(done => {
      const d = document.createElement('dialog');
      d.innerHTML = `<form method="dialog" class="stack"><h3>${esc(title)}</h3>${fields.map((f, i) => `<label class="field"><span>${esc(f.l)}</span>${
        f.type === 'textarea' ? `<textarea data-i="${i}">${esc(f.v ?? '')}</textarea>` :
        f.type === 'select' ? `<select data-i="${i}">${f.opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(f.v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` :
        `<input data-i="${i}" type="${f.type || 'text'}" value="${esc(f.v ?? '')}" ${f.req ? 'required' : ''} ${f.type === 'number' ? 'step="any"' : ''}>`}</label>`).join('')}
        <div class="row">${danger ? `<button value="delete" class="ghost danger" formnovalidate>${esc(danger)}</button>` : ''}<span class="grow"></span><button value="cancel" class="ghost" formnovalidate>Abbrechen</button><button value="ok" class="primary">Speichern</button></div></form>`;
      document.body.appendChild(d); d.showModal();
      d.addEventListener('close', () => { const rv = d.returnValue;
        if (rv === 'ok') { const out = {}; fields.forEach((f, i) => { const el = d.querySelector(`[data-i="${i}"]`); out[f.k] = f.type === 'number' ? (parseFloat(el.value) || 0) : el.value.trim(); }); done(out); }
        else done(rv === 'delete' ? 'delete' : null);
        d.remove(); });
    });
  }

  // Eingabetaste in Fenstern: Der Browser drückt sonst den ersten Knopf, also „Löschen“ oder „Abbrechen“
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || e.target.tagName !== 'INPUT' || /^(button|submit|reset|checkbox|radio|file)$/.test(e.target.type)) return;
    const ok = [...(e.target.closest('dialog form[method=dialog]')?.querySelectorAll('button') || [])].find(b => b.type === 'submit' && !b.formNoValidate && !['cancel', 'delete'].includes(b.value));
    if (ok) { e.preventDefault(); ok.click(); }
  });

  // ---------- Kopfzeile für Unterseiten ----------
  // Knopf „KI fragen“: nur mit Freigabe sichtbar; der Chat wird erst beim ersten Öffnen geladen
  function kiButton(btn, u, page) {
    if (!btn || !u.apps.includes('ki')) return;
    btn.classList.remove('hide');
    let loading = null;
    btn.onclick = async () => {
      loading = loading || new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/assets/ki-chat.js'; s.onload = ok; s.onerror = () => { loading = null; s.remove(); no(new Error()); }; document.head.appendChild(s); });
      try { await loading; window.WBKI.drawer(page); } catch { toast('Der KI-Chat ließ sich nicht laden'); }
    };
    // Nach dem Eintragen lädt die Seite neu; die Seitenleiste soll dann wieder offen sein
    try { if (sessionStorage.getItem('wb-ki-offen') === location.pathname) { sessionStorage.removeItem('wb-ki-offen'); btn.click(); } } catch {}
  }
  function header(id) {
    const app = APPS.find(a => a.id === id);
    document.title = (app ? app.t + ' · ' : '') + 'Werkbank';
    paintApp(id);
    const el = document.createElement('header');
    el.className = 'top no-print';
    el.innerHTML = `<div class="in">
      <a class="crumb" href="/" title="Zur Werkbank (Esc)"><span class="home">${icon('home', 15)}</span>Werkbank <span>/</span>
      ${app ? `<span class="idx">${esc(groupLabel(app.g))}</span> <span>/</span> <b>${esc(app.t)}</b>` : ''}</a>
      <span class="clock mono" id="wb-clock"></span>
      <button class="ghost icon hide" id="wb-ki" title="KI fragen" aria-label="KI fragen">${icon('ki', 17)}</button>
      <button class="ghost icon" id="wb-theme" title="Design umschalten"></button>
      <button class="ghost icon" id="wb-set" title="Einstellungen" aria-label="Einstellungen">${icon('gear', 17)}</button>
      <a class="btn ghost sm" href="/apps/konto" id="wb-user" title="Mein Konto">${icon('konto', 15)}<span></span></a>
      <button class="ghost icon" id="wb-out" title="Abmelden (überall in der Werkbank)">${icon('logout', 17)}</button>
    </div>`;
    document.body.prepend(el);
    const lbl = document.querySelector('.page-head .label'); if (lbl && app) { lbl.innerHTML = `<span class="dot"></span>${esc(groupLabel(app.g))}`; lbl.classList.add('glabel'); }
    if (app) { const ic = document.createElement('span'); ic.className = 'app-ico'; ic.innerHTML = icon(app.id, 22); const h1 = document.querySelector('.page-head h1'); if (h1) h1.prepend(ic); }
    const tb = el.querySelector('#wb-theme');
    const setIcon = () => { tb.innerHTML = icon(themeIcon(), 17); };
    tb.onclick = cycleTheme; setIcon(); document.addEventListener('wb-theme', setIcon); document.addEventListener('wb-prefs', setIcon);
    el.querySelector('#wb-set').onclick = () => openSettings();
    me().then(u => { rememberLang(); el.querySelector('#wb-user span').textContent = u.shown; if (id !== 'ki') kiButton(el.querySelector('#wb-ki'), u, app ? app.id : ''); }).catch(() => {});
    // Eigene Namen und Symbole nachziehen, sobald die Einstellungen da sind oder sich ändern
    document.addEventListener('wb-prefs', () => { if (!app) return; const q = s => document.querySelector(s); document.title = app.t + ' · Werkbank';
      el.querySelector('.crumb b').textContent = app.t; el.querySelector('.crumb .idx').textContent = groupLabel(app.g); const ic = q('.page-head .app-ico'); if (ic) ic.innerHTML = icon(app.id, 22); });
    el.querySelector('#wb-out').onclick = logout;
    // Wird der Zugriff auf diese Seite entzogen, während man darauf ist, geht es zurück zur Startseite
    if (app) { let kicked = false;
      const guard = async () => { if (kicked || document.hidden) return;
        try { const u = (await api('/api/auth/me')).user; if (u && Array.isArray(u.apps) && !u.apps.includes(app.id) && !u.owner) { kicked = true; toast('Dir wurde der Zugriff auf diese Seite entzogen'); setTimeout(() => { location.href = '/'; }, 1800); } } catch {} };
      setInterval(guard, 8000); document.addEventListener('visibilitychange', guard); }
    const c = el.querySelector('#wb-clock');
    const tick = () => { c.textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
    tick(); setInterval(tick, 10000);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && getPrefs().hotkeys && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) location.href = '/';
    });
  }

  async function logout(forced) { if (forced !== true && getPrefs().confirmLogout && !window.confirm('Wirklich überall abmelden?')) return; await Store.flush(); D.forget(); try { await api('/api/auth/logout', { method: 'POST' }); } catch {} location.href = '/login?bye=1'; }

  // ---------- Bedienhilfen aus „Allgemein“ ----------
  document.addEventListener('click', e => { if (getPrefs().haptik && e.isTrusted && e.target.closest?.('a, button, label, summary')) navigator.vibrate?.(12); }, true);
  let upBtn = null;
  function toTop() {
    const show = getPrefs().toTop && scrollY > 500;
    if (show && !upBtn) { upBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'wb-top', textContent: '↑' }); upBtn.setAttribute('aria-label', 'Nach oben'); upBtn.onclick = () => scrollTo({ top: 0, behavior: getPrefs().motion ? 'smooth' : 'auto' }); document.body.appendChild(upBtn); }
    if (upBtn) upBtn.hidden = !show;
  }
  addEventListener('scroll', toTop, { passive: true }); document.addEventListener('wb-prefs', toTop);

  // ---------- Sprache ----------
  const LANGS = { de: 'Deutsch', en: 'English', fr: 'Français', es: 'Español', ja: '日本語', zh: '中文（简体）' };
  const LANG = document.documentElement.lang.slice(0, 2) || 'de';
  // Der Browser merkt sich die Sprache, damit auch die Anmeldeseite sie zeigt
  const rememberLang = (code = LANG) => { document.cookie = `wb_lang=${code}; Path=/; Max-Age=31536000; SameSite=Lax`; };
  async function setLang(code) { const r = await api('/api/auth/lang', { method: 'POST', body: { lang: code } }); rememberLang(code || r.siteLang); await Store.flush(); location.reload(); }
  // Nach einem Sprachwechsel in den Einstellungen dort weitermachen
  try { if (sessionStorage.getItem('wb-set-offen') === location.pathname) { sessionStorage.removeItem('wb-set-offen'); addEventListener('load', () => openSettings()); } } catch {}

  window.WB = { LANGS, LANG, setLang, rememberLang, editForm, api, me, logout, APPS, GROUPS, groupColor, isLight, icon, themeIcon, THEMES, normalizePrefs, setPrefs, openSettings, loadScript, getPrefs, appColor, groupLabel, design: D, Store, $, $$, esc, uid, eur, num, today, ymd, parseYmd, fmtDate, daysBetween, pf, debounce, toast, download, header, kiButton, applyTheme, cycleTheme, themeMode, phaseFor, PHASE_NAME };
})();
// Zusatz für die installierte App (eigene Datei, die Website selbst ändert sich dadurch nicht)
document.head.appendChild(Object.assign(document.createElement('script'), { src: '/assets/app.js' }));
