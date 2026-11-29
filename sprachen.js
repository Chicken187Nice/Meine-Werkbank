// Mehrsprachigkeit: Die Seiten sind auf Deutsch geschrieben. Für andere Sprachen bekommt der Browser eine
// Wörterliste und public/assets/i18n.js übersetzt beim Anzeigen. Deutsch läuft ganz ohne diese Schicht.
//
// Die Übersetzungen stehen in i18n/*.txt, eine Zeile je Text, Spalten mit ¦ getrennt:
//   Deutsch¦English¦Français¦Español¦日本語¦中文
// {0}, {1} stehen für eingesetzte Werte, <0>…</0> für fett, Links und Ähnliches, \n für einen Zeilenumbruch.
// Eine leere Spalte heißt: Dieser Text bleibt in der Sprache wie auf Deutsch. Zeilen mit # sind Kommentare.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CODES = ['de', 'en', 'fr', 'es', 'ja', 'zh'];
const NAMES = { de: 'Deutsch', en: 'English', fr: 'Français', es: 'Español', ja: '日本語', zh: '中文（简体）' };
const HTML = { de: 'de', en: 'en', fr: 'fr', es: 'es', ja: 'ja', zh: 'zh-CN' };
// So heißt die Sprache für das Sprachmodell
const FOR_MODEL = { de: 'Deutsch', en: 'Englisch', fr: 'Französisch', es: 'Spanisch', ja: 'Japanisch', zh: 'vereinfachtem Chinesisch' };

module.exports = dir => {
  const tables = Object.fromEntries(CODES.slice(1).map(c => [c, new Map()]));
  let files = []; try { files = fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort(); } catch {}
  for (const f of files) for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
    if (!line || (line.startsWith('#') && !line.includes('¦'))) continue;
    const [de, ...rest] = line.split('¦').map(s => s.replace(/\\n/g, '\n').trim());
    if (de) CODES.slice(1).forEach((c, i) => { if (rest[i]) tables[c].set(de, rest[i]); });
  }
  const scripts = Object.fromEntries(Object.entries(tables).map(([c, m]) => [c, `window.WB_I18N=${JSON.stringify({ lang: c, t: [...m] })};`]));
  const version = crypto.createHash('sha256').update(Object.values(scripts).join('')).digest('hex').slice(0, 10);

  const valid = c => CODES.includes(c) ? c : '';
  return {
    CODES, NAMES, FOR_MODEL, valid, version,
    // Feste Meldungen, die der Server selbst übersetzt (z. B. Antworten im KI-Chat)
    t: (c, key, ...values) => (tables[c]?.get(key) || key).replace(/\{(\d)\}/g, (_, i) => values[i] ?? ''),
    script: c => Object.hasOwn(scripts, c) ? scripts[c] : null,
    // Sprache in die Seite eintragen; die Wörterliste lädt vor allen anderen Skripten
    inject: (html, c) => !valid(c) || c === 'de' ? html : html.replace('<html lang="de"', `<html lang="${HTML[c]}"`)
      .replace('<meta charset="utf-8">', `<meta charset="utf-8"><script src="/assets/i18n/${c}.js?v=${version}"></script><script src="/assets/i18n.js"></script>`)
  };
};
