// KI trägt ein, in den anderen Sprachen der Website.
//
// Datum, Uhrzeit und Beträge liest weiterhin der Server selbst: norm() schreibt die Angaben aus der
// jeweiligen Sprache in die deutsche Form um („tomorrow at 3 pm“ → „morgen um 15:00 uhr“), danach rechnet
// derselbe geprüfte Teil wie auf Deutsch (ki-eintragen.js). Dazu je Sprache: Woran erkennt man einen
// Auftrag, in welche Kachel soll er, und zielt er auf die Einträge einer anderen Person?
'use strict';

const WD = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'];
const MON = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const pad = n => String(n).padStart(2, '0');
// Eine Uhrzeit in der Form, die der deutsche Teil liest
const clock = (h, m = 0, part = '') => { h = +h; m = +m || 0; if (part === 'pm' && h < 12) h += 12; if (part === 'am' && h === 12) h = 0; return h < 24 && m < 60 ? ` ${pad(h)}:${pad(m)} uhr ` : ' '; };
const run = (s, steps) => steps.reduce((t, [re, to]) => t.replace(re, to), s);
const base = text => String(text).normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
const pick = (list, word) => list.findIndex(x => new RegExp(`^(?:${x})$`, 'u').test(word));
const date = (d, m, y) => ` ${+d}. ${MON[m]}${y ? ' ' + y : ''} `;
const numericDate = (d, m, y) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? ` ${+d}.${+m}.${y || ''} ` : `${d}/${m}${y ? '/' + y : ''}`;
const NEXT = w => ` nächsten ${WD[w]} `, LAST = w => ` letzten ${WD[w]} `, THIS = w => ` diesen ${WD[w]} `, NEXTWEEK = w => w === undefined ? ' nächste woche ' : ` nächste woche am ${WD[w]} `;
const IN = (n, unit) => ` in ${n} ${['tagen', 'wochen', 'monaten', 'jahren'][unit]} `;

// ---------- Englisch ----------
const EN_WD = ['mondays?', 'tuesdays?', 'wednesdays?', 'thursdays?', 'fridays?', 'saturdays?', 'sundays?'];
const EN_MON = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?', 'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const EN_NUM = ['a|an|one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const enWd = `(${EN_WD.join('|')})`, enMon = `(${EN_MON.join('|')})`, enN = `(\\d{1,3}|${EN_NUM.join('|')})`;
const enNum = x => /^\d/.test(x) ? +x : pick(EN_NUM, x) + 1;
const R = (s, f = 'gu') => new RegExp(s, f);
function normEn(text) {
  let s = base(text);
  const evening = /\b(?:tonight|evening|afternoon|at night)\b/.test(s);
  const part = p => p ? (p.startsWith('p') ? 'pm' : 'am') : evening ? 'pm' : '';
  return run(s, [
    [/(\d),(?=\d{3}(?!\d))/g, '$1'], [/\b([ap])\.m\.?/g, '$1m'],
    [/€\s?(\d+(?:\.\d{1,2})?)/g, ' $1 € '], [/(\d+(?:\.\d{1,2})?)\s*(?:euros?|eur)\b/g, '$1 € '], [/(\d+)\.(\d{1,2})\s*€/g, '$1,$2 €'],
    [/\b(?:the )?day after tomorrow\b/g, ' übermorgen '], [/\b(?:the )?day before yesterday\b/g, ' vorgestern '],
    [/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/g, ' heute '], [/\btomorrow(?: (?:morning|afternoon|evening|night))?\b/g, ' morgen '], [/\byesterday\b/g, ' gestern '],
    [R(`\\bnext week(?:'s)?(?: on)? ${enWd}\\b`), (m, w) => NEXTWEEK(pick(EN_WD, w))], [R(`\\b${enWd}(?: of)? next week\\b`), (m, w) => NEXTWEEK(pick(EN_WD, w))],
    [R(`\\bnext ${enWd}\\b`), (m, w) => NEXT(pick(EN_WD, w))], [R(`\\b(?:last|past) ${enWd}\\b`), (m, w) => LAST(pick(EN_WD, w))], [R(`\\bthis ${enWd}\\b`), (m, w) => THIS(pick(EN_WD, w))],
    [R(`\\b(?:every|each) ${enWd}\\b`), (m, w) => ` jeden ${WD[pick(EN_WD, w)]} `], [/\b(mon|tues|wednes|thurs|fri|satur|sun)days\b/g, (m, w) => ` ${WD[['mon', 'tues', 'wednes', 'thurs', 'fri', 'satur', 'sun'].indexOf(w)]}s `],
    [R(`\\b${enWd}\\b`), (m, w) => ` ${WD[pick(EN_WD, w)]} `],
    [/\bnext week\b/g, NEXTWEEK()], [/\b(?:the |this )?week-?end\b/g, ' wochenende '],
    [R(`\\bin ${enN} (day|week|month|year)s?\\b`), (m, n, u) => IN(enNum(n), ['day', 'week', 'month', 'year'].indexOf(u))],
    [R(`\\b${enN} (day|week|month|year)s? from (?:now|today|heute)\\b`), (m, n, u) => IN(enNum(n), ['day', 'week', 'month', 'year'].indexOf(u))],
    [/\b(?:every week|weekly)\b/g, ' jede woche '], [/\b(?:every month|monthly)\b/g, ' monatlich '], [/\b(?:every year|yearly|annually)\b/g, ' jährlich '], [/\bbirthday\b/g, ' geburtstag '],
    // Zeiträume über mehrere Tage: „March 3 to 5“, „from 3 to 5 March“
    [R(`\\b${enMon} (\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to|until|till|through)\\s*(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:]|\\s*(?:am|pm)\\b)`), (m, mo, a, b) => `${date(a, pick(EN_MON, mo))}bis${date(b, pick(EN_MON, mo))}`],
    [R(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to|until|till|through)\\s*(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${enMon}\\b`), (m, a, b, mo) => `${date(a, pick(EN_MON, mo))}bis${date(b, pick(EN_MON, mo))}`],
    [R(`\\b${enMon}\\.? (\\d{1,2})(?:st|nd|rd|th)?(?![\\d:]|\\s*(?:am|pm)\\b)(?:,? (\\d{4}))?`), (m, mo, d, y) => date(d, pick(EN_MON, mo), y)],
    [R(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${enMon}\\b\\.?(?:,? (\\d{4}))?`), (m, d, mo, y) => date(d, pick(EN_MON, mo), y)],
    [/\b(?:on |by )?the (\d{1,2})(?:st|nd|rd|th)\b/g, ' am $1. '],
    [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g, (m, d, mo, y) => numericDate(d, mo, y)],
    // Uhrzeiten
    [/\bnoon\b|\bmidday\b/g, clock(12)], [/\bmidnight\b/g, clock(0)],
    [/\bhalf past (\d{1,2})\s*([ap]m\b)?/g, (m, h, p) => clock(h, 30, part(p))], [/\bquarter past (\d{1,2})\s*([ap]m\b)?/g, (m, h, p) => clock(h, 15, part(p))], [/\bquarter to (\d{1,2})\s*([ap]m\b)?/g, (m, h, p) => clock(+h - 1, 45, part(p))],
    [/\b(?:from |between )?(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)?\s*(?:-|–|to|until|till|and)\s*(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)\b/g, (m, a, am, ap, b, bm, bp) => { const first = ap || (+a % 12 > +b % 12 ? (bp === 'pm' ? 'am' : 'pm') : bp); return clock(a, am, first) + 'bis' + clock(b, bm, bp); }],
    [/\b(?:from|between) (\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|to|until|till|and)\s*(\d{1,2})(?:[:.](\d{2}))?(?![\d.]|\s*(?:€|uhr|%))/g, (m, a, am, b, bm) => clock(a, am, part()) + 'bis' + clock(b, bm, part())],
    [/(?<![\d.,])(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)\b/g, (m, h, min, p) => clock(h, min, p)],
    [/\b(\d{1,2})\s*o'?clock\b/g, (m, h) => clock(h, 0, part())], [/\bat (\d{1,2})(?:[:.](\d{2}))?(?![\d.,:]|\s*(?:€|uhr|%|percent))/g, (m, h, min) => clock(h, min, part())],
    [R(`\\bat (${EN_NUM.slice(1).join('|')})\\b`), (m, n) => clock(enNum(n), 0, part())],
    [/\b(?:until|till|through)\b/g, ' bis '], [/\bfrom\b/g, ' von '],
    [R(`\\bto(?=\\s+(?:\\d|(?:nächsten |am )?(?:${WD.join('|')})|morgen|übermorgen))`), ' bis ']
  ]);
}

// ---------- Französisch ----------
const FR_WD = ['lundis?', 'mardis?', 'mercredis?', 'jeudis?', 'vendredis?', 'samedis?', 'dimanches?'];
const FR_MON = ['janvier', 'f[ée]vrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'ao[uû]t', 'septembre', 'octobre', 'novembre', 'd[ée]cembre'];
const FR_NUM = ['un|une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'];
const frWd = `(${FR_WD.join('|')})`, frMon = `(${FR_MON.join('|')})`, frN = `(\\d{1,3}|${FR_NUM.join('|')})`;
const B0 = '(?<![\\p{L}\\d])', B1 = '(?![\\p{L}])';
const w = (s, f = 'gu') => new RegExp(B0 + '(?:' + s + ')' + B1, f); // Wortgrenzen auch bei Buchstaben mit Akzent
function normFr(text) {
  let s = base(text);
  const evening = /du soir|de l'apr[èe]s-midi|ce soir|cet apr[èe]s-midi|dans la soir[ée]e/.test(s);
  const part = () => evening ? 'pm' : '';
  return run(s, [
    [/(\d)[\s  ](?=\d{3}(?!\d))/g, '$1'], [/€\s?(\d+(?:[.,]\d{1,2})?)/g, ' $1 € '], [/(\d+(?:[.,]\d{1,2})?)\s*(?:euros?|eur)(?![\p{L}])/gu, '$1 € '],
    [w('apr[èe]s-demain'), ' übermorgen '], [w('avant-hier'), ' vorgestern '], [w("aujourd'hui|ce matin|ce soir|cet apr[èe]s-midi"), ' heute '],
    [w('demain(?: matin| soir| apr[èe]s-midi)?'), ' morgen '], [w('hier(?: soir| matin)?'), ' gestern '],
    [w(`(?:la )?semaine prochaine,?(?: le)? ${frWd}`), (m, d) => NEXTWEEK(pick(FR_WD, d))], [w(`${frWd} de la semaine prochaine`), (m, d) => NEXTWEEK(pick(FR_WD, d))],
    [w(`${frWd} prochain`), (m, d) => NEXT(pick(FR_WD, d))], [w(`${frWd} (?:dernier|pass[ée])`), (m, d) => LAST(pick(FR_WD, d))], [w(`ce ${frWd}`), (m, d) => THIS(pick(FR_WD, d))],
    [w(`(?:tous les|chaque) ${frWd}`), (m, d) => ` jeden ${WD[pick(FR_WD, d)]} `], [w('les (lundis|mardis|mercredis|jeudis|vendredis|samedis|dimanches)'), (m, d) => ` ${WD[pick(FR_WD, d)]}s `],
    [w(frWd), (m, d) => ` ${WD[pick(FR_WD, d)]} `],
    [w('(?:la )?semaine prochaine'), NEXTWEEK()], [w('(?:ce |le )?week-?end'), ' wochenende '],
    [w(`dans ${frN} (jours?|semaines?|mois|ans?|ann[ée]es?)`), (m, n, u) => IN(/^\d/.test(n) ? n : pick(FR_NUM, n) + 1, u.startsWith('j') ? 0 : u.startsWith('s') ? 1 : u === 'mois' ? 2 : 3)],
    [w('chaque semaine|toutes les semaines|hebdomadaire(?:ment)?'), ' jede woche '], [w('chaque mois|tous les mois|mensuel(?:le|lement)?'), ' monatlich '], [w('chaque ann[ée]e|tous les ans|annuel(?:le|lement)?'), ' jährlich '], [w('anniversaire'), ' geburtstag '],
    [w(`(?:du )?(\\d{1,2})(?:er)? (?:au|-|jusqu'au) (\\d{1,2}) ${frMon}`), (m, a, b, mo) => `${date(a, pick(FR_MON, mo))}bis${date(b, pick(FR_MON, mo))}`],
    [w(`(\\d{1,2})(?:er)? ${frMon}(?: (\\d{4}))?`), (m, d, mo, y) => date(d, pick(FR_MON, mo), y)],
    [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g, (m, d, mo, y) => numericDate(d, mo, y)],
    [w('minuit'), clock(0)], [/(?<![\p{L}-])midi(?: et demie?)?(?![\p{L}])/gu, m => clock(12, / et /.test(m) ? 30 : 0)],
    [/(?<![\d.,])(\d{1,2})\s*(?:h|heures?)(?![\p{L}])(?:\s*(et demie?|et quart|moins le quart|\d{2}(?!\d)))?(?:\s*(?:du soir|de l'apr[èe]s-midi|du matin))?/gu,
      (m, h, x) => { const p = /du matin/.test(m) ? 'am' : /soir|apr/.test(m) ? 'pm' : part(); return !x ? clock(h, 0, p) : x.startsWith('et d') ? clock(h, 30, p) : x === 'et quart' ? clock(h, 15, p) : x.startsWith('moins') ? clock(+h - 1, 45, p) : clock(h, x, p); }],
    [/(?<![\p{L}])à (\d{1,2}):(\d{2})/gu, (m, h, min) => clock(h, min, part())],
    [/(?<![\p{L}])(?:le|au) (\d{1,2})(?:er)?(?![\d.:,/]|\s*(?:€|uhr|h(?![\p{L}])|heures|[\p{L}]*(?:januar|februar|märz)))/gu, ' am $1. '],
    [w("jusqu'(?:au|à|a)"), ' bis '], [/(?<![\p{L}])jusqu'(?:au|à)/gu, ' bis '], [/uhr\s+(?:à|jusqu'à)\s+/g, 'uhr bis ']
  ]);
}

// ---------- Spanisch ----------
const ES_WD = ['lunes', 'martes', 'mi[ée]rcoles', 'jueves', 'viernes', 's[áa]bados?', 'domingos?'];
const ES_MON = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'se(?:p)?tiembre', 'octubre', 'noviembre', 'diciembre'];
const ES_NUM = ['un|una|uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
const esWd = `(${ES_WD.join('|')})`, esMon = `(${ES_MON.join('|')})`, esN = `(\\d{1,3}|${ES_NUM.join('|')})`;
function normEs(text) {
  let s = base(text);
  const evening = /de la (?:tarde|noche)|(?:por|en) la (?:tarde|noche)|esta (?:tarde|noche)/.test(s);
  const part = () => evening ? 'pm' : '';
  const hour = (h, x, p) => !x ? clock(h, 0, p) : /y media/.test(x) ? clock(h, 30, p) : /y cuarto/.test(x) ? clock(h, 15, p) : /menos cuarto/.test(x) ? clock(+h - 1, 45, p) : clock(h, x.replace(':', ''), p);
  return run(s, [
    [/€\s?(\d+(?:[.,]\d{1,2})?)/g, ' $1 € '], [/(\d+(?:[.,]\d{1,2})?)\s*(?:euros?|eur)(?![\p{L}])/gu, '$1 € '],
    [w('pasado mañana'), ' übermorgen '], [w('anteayer|antes de ayer'), ' vorgestern '], [w('ayer(?: por la (?:mañana|tarde|noche))?'), ' gestern '],
    [w('hoy|esta (?:mañana|tarde|noche)'), ' heute '], [w('(?:por|en|de) la mañana'), ' frühzeit '], [w('mañana(?: (?:por|en) la (?:tarde|noche))?'), ' morgen '],
    [w(`(?:la semana que viene|la pr[óo]xima semana|la semana pr[óo]xima),?(?: el)? ${esWd}`), (m, d) => NEXTWEEK(pick(ES_WD, d))], [w(`${esWd} de la (?:semana que viene|pr[óo]xima semana)`), (m, d) => NEXTWEEK(pick(ES_WD, d))],
    [w(`(?:pr[óo]ximo|siguiente) ${esWd}`), (m, d) => NEXT(pick(ES_WD, d))], [w(`${esWd} (?:que viene|pr[óo]ximo)`), (m, d) => NEXT(pick(ES_WD, d))],
    [w(`(?:pasado|[úu]ltimo) ${esWd}`), (m, d) => LAST(pick(ES_WD, d))], [w(`${esWd} pasado`), (m, d) => LAST(pick(ES_WD, d))], [w(`este ${esWd}`), (m, d) => THIS(pick(ES_WD, d))],
    [w(`(?:cada|todos los) ${esWd}`), (m, d) => ` jeden ${WD[pick(ES_WD, d)]} `], [w(`los ${esWd}`), (m, d) => ` ${WD[pick(ES_WD, d)]}s `],
    [w(esWd), (m, d) => ` ${WD[pick(ES_WD, d)]} `],
    [w('la semana que viene|la pr[óo]xima semana|la semana pr[óo]xima'), NEXTWEEK()], [w('(?:el |este )?fin de semana'), ' wochenende '],
    [w(`(?:en|dentro de) ${esN} (d[íi]as?|semanas?|mes(?:es)?|años?)`), (m, n, u) => IN(/^\d/.test(n) ? n : pick(ES_NUM, n) + 1, u.startsWith('d') ? 0 : u.startsWith('s') ? 1 : u.startsWith('m') ? 2 : 3)],
    [w('cada semana|semanalmente|todas las semanas'), ' jede woche '], [w('cada mes|mensualmente|todos los meses'), ' monatlich '], [w('cada año|anualmente|todos los años'), ' jährlich '], [w('cumpleaños'), ' geburtstag '],
    [w(`(?:del )?(\\d{1,2}) (?:al|-|hasta el) (\\d{1,2}) de ${esMon}`), (m, a, b, mo) => `${date(a, pick(ES_MON, mo))}bis${date(b, pick(ES_MON, mo))}`],
    [w(`(\\d{1,2}) de ${esMon}(?: (?:de|del) (\\d{4}))?`), (m, d, mo, y) => date(d, pick(ES_MON, mo), y)],
    [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/g, (m, d, mo, y) => numericDate(d, mo, y)],
    [/(?<![\p{L}])hasta las? (?=\d)/gu, ' bis a las '],
    [w('mediod[íi]a'), clock(12)], [w('medianoche'), clock(0)],
    [/(?<![\p{L}])de (\d{1,2})(?::(\d{2}))? a (\d{1,2})(?::(\d{2}))?(?![\d.]|\s*(?:€|de [a-z]))(?:\s*(?:horas|h(?![\p{L}])))?/gu, (m, a, am, b, bm) => clock(a, am, part()) + 'bis' + clock(b, bm, part())],
    [/(?<![\p{L}])a las? (\d{1,2})(?:\s*(:\d{2}|y media|y cuarto|menos cuarto))?(?:\s*(?:horas|h(?![\p{L}])))?(?:\s*(?:de la (?:tarde|noche)|frühzeit))?/gu,
      (m, h, x) => hour(h, x, /frühzeit/.test(m) ? 'am' : /tarde|noche/.test(m) ? 'pm' : part())],
    [/(?<![\d.,])(\d{1,2})(?::(\d{2}))?\s*(?:horas|h(?![\p{L}]))/gu, (m, h, min) => clock(h, min, part())],
    [/(?<![\p{L}])(?:el|d[íi]a) (?:d[íi]a )?(\d{1,2})(?![\d.:,/]|\s*(?:€|uhr))/gu, ' am $1. '],
    [w('hasta(?: el| las?)?'), ' bis '], [/frühzeit/g, ' ']
  ]);
}

// ---------- Japanisch und Chinesisch ----------
const DIGIT = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cjkNumber(x) { if (x.includes('十')) { const [a, b] = x.split('十'); return (a ? DIGIT[a] : 1) * 10 + (b ? DIGIT[b] : 0); } return +[...x].map(c => DIGIT[c]).join(''); }
const numbers = (s, units) => s.replace(new RegExp(`[〇零一二两兩三四五六七八九十]{1,3}(?=(?:${units}))`, 'g'), x => String(cjkNumber(x)));
const jaWd = c => '月火水木金土日'.indexOf(c);
function normJa(text) {
  let s = run(base(text), [[/誕生日/g, ' geburtstag ']]);
  s = numbers(s, '時|分|日|月|週|年|か月|ヶ月|カ月|ケ月|個月|ユーロ');
  const evening = /午後|今夜|今晩|夕方|の夜|夜の/.test(s);
  const part = p => /午後|夜|夕|晩/.test(p || '') ? 'pm' : /午前|朝/.test(p || '') ? 'am' : evening ? 'pm' : '';
  return run(s, [
    [/(\d),(?=\d{3}(?!\d))/g, '$1'], [/(\d+(?:\.\d{1,2})?)\s*ユーロ/g, ' $1 € '], [/€\s?(\d+(?:\.\d{1,2})?)/g, ' $1 € '],
    [/明後日|あさって/g, ' übermorgen '], [/一昨日|おととい/g, ' vorgestern '], [/明日|あした|あす(?!か)/g, ' morgen '], [/昨日|きのう|昨夜|昨晩/g, ' gestern '], [/今日|本日|今朝|今夜|今晩/g, ' heute '],
    [/来週の?([月火水木金土日])曜日?/g, (m, d) => NEXTWEEK(jaWd(d))], [/次の([月火水木金土日])曜日?/g, (m, d) => NEXT(jaWd(d))], [/先週の?([月火水木金土日])曜日?/g, (m, d) => LAST(jaWd(d))], [/今週の?([月火水木金土日])曜日?/g, (m, d) => THIS(jaWd(d))],
    [/毎週の?([月火水木金土日])曜日?/g, (m, d) => ` jede woche am ${WD[jaWd(d)]} `], [/([月火水木金土日])曜日?/g, (m, d) => ` ${WD[jaWd(d)]} `],
    [/毎週/g, ' jede woche '], [/毎月/g, ' monatlich '], [/毎年/g, ' jährlich '], [/来週/g, NEXTWEEK()], [/週末/g, ' wochenende '],
    [/(\d{1,3})日(?:後|ご)/g, (m, n) => IN(n, 0)], [/(\d{1,3})週間?後/g, (m, n) => IN(n, 1)], [/(\d{1,3})(?:か|ヶ|カ|ケ|箇|個)月後/g, (m, n) => IN(n, 2)], [/(\d{1,3})年後/g, (m, n) => IN(n, 3)],
    [/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/g, (m, y, mo, d) => ` ${+d}.${+mo}.${y || ''} `], [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (m, mo, d) => numericDate(d, mo)],
    [/(?<![\d.])(\d{1,2})日(?!間)/g, ' am $1. '],
    [/正午/g, clock(12)],
    [/(午前|午後|今朝|朝|夜の|夜|夕方|晩)?の?\s*(\d{1,2})時(?!間)(半|(\d{1,2})分)?/g, (m, p, h, x, min) => clock(h, x === '半' ? 30 : min, part(p))],
    [/(午前|午後|朝|夜|夕方|晩)の?\s*(\d{1,2}):(\d{2})/g, (m, p, h, min) => clock(h, min, part(p))],
    [/から(?=\s*(?:\d|(?:nächste woche am )?(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|morgen))/g, ' bis ']
  ]);
}
const zhWd = c => '一二三四五六日天'.indexOf(c) > 5 ? 6 : '一二三四五六日天'.indexOf(c);
function normZh(text) {
  const W7 = '(?:星期|周|週|礼拜|禮拜)';
  let s = run(base(text), [
    [/生日/g, ' geburtstag '], [/大后天/g, ' in 3 tagen '],
    [new RegExp(`下(?:个|個)?${W7}([一二三四五六日天])`, 'g'), (m, d) => NEXTWEEK(zhWd(d))], [new RegExp(`上(?:个|個)?${W7}([一二三四五六日天])`, 'g'), (m, d) => LAST(zhWd(d))],
    [new RegExp(`(?:这|這|本)(?:个|個)?${W7}([一二三四五六日天])`, 'g'), (m, d) => THIS(zhWd(d))], [new RegExp(`每(?:个|個)?${W7}([一二三四五六日天])`, 'g'), (m, d) => ` jede woche am ${WD[zhWd(d)]} `],
    [new RegExp(`${W7}([一二三四五六日天])(?![一二三四五六七八九十\\d]*[个個次天])`, 'g'), (m, d) => ` ${WD[zhWd(d)]} `],
    [new RegExp(`下(?:个|個)?${W7}(?!末)`, 'g'), NEXTWEEK()], [new RegExp(`${W7}末`, 'g'), ' wochenende '], [new RegExp(`每(?:个|個)?${W7}`, 'g'), ' jede woche '], [/每(?:个|個)?月/g, ' monatlich '], [/每年/g, ' jährlich ']
  ]);
  s = numbers(s, '点|點|时|時|分|日|号|號|月|天|周|週|个|個|年|欧|歐');
  const evening = /下午|晚上|傍晚|今晚|明晚|昨晚/.test(s);
  const part = (p, h) => /下午|晚|傍/.test(p || '') || (p === '中午' && +h < 3) ? 'pm' : /早|上午|凌晨/.test(p || '') ? 'am' : evening ? 'pm' : '';
  return run(s, [
    [/(\d),(?=\d{3}(?!\d))/g, '$1'], [/(\d+(?:\.\d{1,2})?)\s*(?:欧元|歐元|欧(?!洲))/g, ' $1 € '], [/€\s?(\d+(?:\.\d{1,2})?)/g, ' $1 € '],
    [/后天|後天/g, ' übermorgen '], [/前天/g, ' vorgestern '], [/明天|明日|明早|明晚/g, ' morgen '], [/昨天|昨日|昨晚/g, ' gestern '], [/今天|今日|今早|今晚/g, ' heute '],
    [/(\d{1,3})天(?:以)?[后後]/g, (m, n) => IN(n, 0)], [/(\d{1,3})(?:个|個)?(?:星期|周|週|礼拜)(?:以)?[后後]/g, (m, n) => IN(n, 1)], [/(\d{1,3})(?:个|個)月(?:以)?[后後]/g, (m, n) => IN(n, 2)], [/(\d{1,3})年(?:以)?[后後]/g, (m, n) => IN(n, 3)],
    [/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号號]/g, (m, y, mo, d) => ` ${+d}.${+mo}.${y || ''} `], [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (m, mo, d) => numericDate(d, mo)],
    [/(?<![\d.])(\d{1,2})[日号號]/g, ' am $1. '],
    [/(早上|上午|中午|下午|晚上|傍晚|凌晨)?\s*(\d{1,2})\s*[点點时時](?!间|間)(半|一刻|三刻|(\d{1,2})分?)?/g, (m, p, h, x, min) => clock(h, x === '半' ? 30 : x === '一刻' ? 15 : x === '三刻' ? 45 : min, part(p, h))],
    [/(早上|上午|中午|下午|晚上|傍晚|凌晨)\s*(\d{1,2}):(\d{2})/g, (m, p, h, min) => clock(h, min, part(p, h))],
    [/中午(?!\s*\d)/g, clock(12)],
    [/(?:到|至)(?=\s*(?:\d|(?:nächste woche am )?(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|morgen|übermorgen))/g, ' bis ']
  ]);
}

// ---------- Erkennen ----------
const rx = (s, f = 'u') => new RegExp(s, f);
const words = (list, f = 'u') => rx(`(?<![\\p{L}])(?:${list})(?![\\p{L}])`, f);
const TARGET_EN = {
  kalender: words('calendar|appointments?|alarm(?: clock)?'), aufgaben: words('tasks?(?: list| board)?|to-?dos?(?: list)?|kanban'), notizen: words('notes?'),
  einkauf: words('shopping(?: list)?|grocery(?: list)?|groceries'), vorrat: words('pantry|fridge|supplies'), finanzen: words('finances?|expenses?|income|budget|transactions?'),
  sparziel: words('savings (?:goal|target)s?'), abos: words('subscriptions?(?: killer)?'), countdown: words('countdowns?'), gewohnheiten: words('habits?'),
  merkliste: words('watch ?list|reading list|wish ?list'), ablage: words('clipboard|drop ?box|snippets?'), pakete: words('parcels?|package(?! list)|tracking(?: number)?|shipments?'),
  schule: words('(?:school )?grades?|school marks?'), arbeitszeit: words('working (?:hours|time)|work(?:ing)? hours|time ?sheet|time clock'),
  berichtsheft: words('training log|report book|log ?book'), lernen: words('flash ?cards?|learning cards?|c# trainer'), reisen: words('packing list|luggage list')
};
const TARGET_FR = {
  kalender: words("calendrier|agenda|rendez-vous|rdv|r[ée]veil|alarme"), aufgaben: words('t[âa]ches?|to-?do(?: list)?|kanban'), notizen: words("bloc-notes|notes?(?! (?:(?:de )?\\d|sur \\d|en |de (?:maths|math[ée]matiques|fran[çc]ais|anglais|allemand)))"),
  einkauf: words('liste (?:de |des )?courses|courses'), vorrat: words('r[ée]serves?|garde-manger|frigo|placard'), finanzen: words('finances?|d[ée]penses?|revenus?|budget|comptes'),
  sparziel: words("objectif d'[ée]pargne"), abos: words('abonnements?'), countdown: words('(?:compte|comptes) [àa] rebours|d[ée]compte'), gewohnheiten: words('habitudes?'),
  merkliste: words('liste [àa] voir|liste de lecture|liste d\'envies'), ablage: words('presse-papiers(?: partag[ée])?'), pakete: words('colis|num[ée]ro de suivi'),
  schule: words("note (?:de )?\\d(?:[.,]\\d)?|notes? (?:scolaires?|d'[ée]cole|[àa] l'[ée]cole)|note (?:en|de) (?:maths|math[ée]matiques|fran[çc]ais|anglais|allemand)"), arbeitszeit: words('temps de travail|heures de travail|pointeuse'),
  berichtsheft: words('carnet(?: de formation)?'), lernen: words("cartes? m[ée]mo|cartes? d'apprentissage|flashcards?"), reisen: words('liste (?:des |de )?bagages|liste [àa] emporter|valise')
};
const TARGET_ES = {
  kalender: words('calendario|agenda|citas?|alarma|despertador'), aufgaben: words('tareas?|kanban|pendientes de hoy'), notizen: words('(?:bloc de )?notas?(?! (?:(?:de |en )?(?:un |una )?\\d|(?:de|en) (?:clase|escuela|matem[áa]ticas|ingl[ée]s|alem[áa]n)))'),
  einkauf: words('lista de (?:la )?compra|compra'), vorrat: words('despensa|nevera|frigor[íi]fico'), finanzen: words('finanzas|gastos?|ingresos?|presupuesto|movimientos?'),
  sparziel: words('meta de ahorro|objetivo de ahorro'), abos: words('suscripci[óo]n(?:es)?'), countdown: words('cuentas? atr[áa]s'), gewohnheiten: words('h[áa]bitos?'),
  merkliste: words('lista de (?:pendientes|seguimiento|lectura|deseos)'), ablage: words('portapapeles'), pakete: words('paquetes?|n[úu]mero de seguimiento|env[íi]os?'),
  schule: words('nota (?:de )?(?:un |una )?\\d(?:[.,]\\d)?|calificaci[óo]n(?:es)?|notas? (?:de|en) (?:clase|escuela|matem[áa]ticas|ingl[ée]s|alem[áa]n)'), arbeitszeit: words('jornada(?: laboral)?|horas de trabajo|fichaje'),
  berichtsheft: words('cuaderno(?: de pr[áa]cticas)?'), lernen: words('tarjetas? (?:de estudio|didácticas?)|flashcards?'), reisen: words('lista de (?:equipaje|maleta)|maleta')
};
const TARGET_JA = {
  kalender: /カレンダー|アラーム|目覚まし/, aufgaben: /タスク|やること|ToDo|todo/i, notizen: /メモ(?!して|っといて)|ノート/, einkauf: /買い物リスト|買い物/, vorrat: /在庫|冷蔵庫|食料庫|ストック/,
  finanzen: /家計|支出|収入|出費|収支/, sparziel: /貯金目標|貯蓄目標/, abos: /サブスク/, countdown: /カウントダウン/, gewohnheiten: /習慣/, merkliste: /気になるリスト|ウォッチリスト|読書リスト|見たいリスト/,
  ablage: /テキスト置き場|クリップボード/, pakete: /荷物|追跡番号|宅配/, schule: /成績|点数/, arbeitszeit: /勤務時間|勤怠|タイムカード/, berichtsheft: /研修日誌|研修記録/, lernen: /単語カード|暗記カード|フラッシュカード/, reisen: /持ち物リスト|持ち物/
};
const TARGET_ZH = {
  kalender: /日历|日程|行事历|闹钟/, aufgaben: /任务|待办/, notizen: /笔记|便签|备忘/, einkauf: /购物清单|购物单|采购清单/, vorrat: /库存|冰箱|食材柜/, finanzen: /财务|支出|收入|账本|记账|账目/,
  sparziel: /储蓄目标|存钱目标/, abos: /订阅/, countdown: /倒计时|倒数/, gewohnheiten: /习惯/, merkliste: /想看清单|片单|书单|愿望清单/, ablage: /暂存区|剪贴板/, pakete: /包裹|快递|运单/,
  schule: /成绩|分数/, arbeitszeit: /工时|考勤|打卡/, berichtsheft: /实习记录|培训日志|实习日志/, lernen: /闪卡|学习卡/, reisen: /行李清单|打包清单/
};

// Vor einem Zielwort muss „in den …“ / „a new …“ stehen, damit es wirklich das Ziel ist und kein Wort im Titel
const before = re => (text, at) => re.test(text.slice(0, at));
const LANGS = {
  en: {
    norm: normEn, lead: /^(?:(?:please|can you)\s+)*(?:add|put|enter|create|schedule|set(?: up)?|note down|write down|remind me (?:to|about))\s+(?:an? |the )?/i, targets: TARGET_EN, until: t => `until ${t}`,
    strong: /(?<![\p{L}])(?:add|put|enter|remind me|note down|write down|jot down|make a note|set (?:an? |my |the )?(?:alarm|reminder)|wake me)(?![\p{L}])/u,
    weak: /(?<![\p{L}])(?:create|make|save|set|schedule|book|log|record|insert|new|store|include|note)(?![\p{L}])/u,
    question: /^\s*(?:(?:and|so|also)\s+)?(?:what|which|when|how|where|why|who|do i|did i|have i|am i|is there|are there|is|are|does|show|list|explain|tell me|can i|may i|should i|must i)(?![\p{L}])/u,
    prefix: /^\s*(?:please\s+)?(?:new\s+(appointment|task|to-?do|note|countdown|subscription|habit|transaction|expense|income|savings goal|flash ?card)(?![\p{L}])|(appointment|task|to-?do|note|countdown|subscription|habit|expense|income|savings goal|shopping list|flash ?card)\s*:)/u,
    named: before(/(?:(?<![\p{L}])(?:to|in|into|on|onto|as)\s+(?:(?:my|the|a|an|our)\s+)?(?:new\s+)?|(?<![\p{L}])(?:a|an|new)\s+(?:new\s+)?)$/u),
    split: /(?:\s*;|\.\s|,?\s+and\s|,?\s+also\s|,?\s+then\s)\s*(?=(?:please\s+)?(?:add|put|enter|remind|set|create|note|write|make|save|log)(?![\p{L}]))/u,
    follow: /^(?:and|also|same|as well|plus)(?![\p{L}])/u, refers: /(?<![\p{L}])(?:that|this one|it|them|those|these|both|all of (?:it|them))(?![\p{L}])/u,
    money: /€|(?<![\p{L}])(?:euros?|spent|paid)(?![\p{L}])/u, worked: /(?<![\p{L}])worked(?![\p{L}])/u, media: words('film|movie|series|book|tv show'),
    event: /geburtstag|birthday|alarm|wake me/u, remind: /remind/u, note: /note down|write down|jot down|make a note/u,
    others: (N, C) => [`(?<![\\p{L}])${N}(?:'s|s')\\s+(?:\\p{L}+\\s+){0,2}?${C}`, `(?<![\\p{L}])(?:to|in|into|on)\\s+(?:the\\s+)?${C}\\s+(?:of|for|from|belonging to)\\s+${N}(?![\\p{L}])`],
    containers: '(?:calendar|list|tasks?|to-?dos?|notes?|schedule|clipboard|finances|log)'
  },
  fr: {
    norm: normFr, lead: /^(?:ajoute[rz]?|mets|cr[ée]e[rz]?|inscris|enregistre|note[rz]?|rappelle[- ]moi(?: de| d['’])?)\s+(?:(?:un|une|le|la)\s+)?/i, targets: TARGET_FR, until: t => `jusqu'à ${t}`,
    strong: /(?<![\p{L}])(?:ajoute[rz]?|ajoutes|inscri[st]|inscrire|rappelle[- ]moi|rappelez[- ]moi|rappeler|enregistre[rz]?|note(?:r|z)?(?:[- ]moi)?(?= (?:que|:|d'|de ))|r[ée]veille[- ]moi|(?:mets|programme|r[èe]gle)(?:[- ]moi)? (?:un |une |le |l')(?:rappel|r[ée]veil|alarme))(?![\p{L}])/u,
    weak: /(?<![\p{L}])(?:cr[ée]e[rz]?|mets|mettre|mettez|planifie[rz]?|programme[rz]?|saisi[st]?|saisir|marque[rz]?|note[rz]?|nouveau|nouvelle|nouvel)(?![\p{L}])/u,
    question: /^\s*(?:(?:et|alors|aussi)\s+)?(?:que|qu'|quoi|quels?|quelles?|quand|comment|o[ùu]|pourquoi|qui|combien|est-ce que(?!\s+tu (?:peux|pourrais))|ai-je|suis-je|y a-t-il|montre|liste|explique|dis-moi|puis-je|dois-je)(?![\p{L}])/u,
    prefix: /^\s*(?:(?:nouveau|nouvelle|nouvel)\s+(rendez-vous|t[âa]che|note|compte [àa] rebours|abonnement|habitude|d[ée]pense|revenu|objectif d'[ée]pargne|carte m[ée]mo)(?![\p{L}])|(rendez-vous|t[âa]che|note|compte [àa] rebours|abonnement|habitude|d[ée]pense|revenu|liste de courses)\s*:)/u,
    named: before(/(?:(?<![\p{L}])(?:à|a|au|aux|dans|sur|en|comme|pour)\s+(?:(?:mon|ma|mes|le|la|les|un|une)\s+|l')?(?:nouveau\s+|nouvelle\s+)?|(?<![\p{L}])(?:un|une|nouveau|nouvelle|nouvel)\s+(?:nouveau\s+|nouvelle\s+)?)$/u),
    split: /(?:\s*;|\.\s|,?\s+et\s|,?\s+puis\s|,?\s+aussi\s)\s*(?=(?:ajoute|mets|rappelle|cr[ée]e|note|inscris|enregistre))/u,
    follow: /^(?:et|aussi|pareil|de m[êe]me|encore)(?![\p{L}])/u, refers: /(?<![\p{L}])(?:ça|cela|celui-ci|celle-ci|ceux-ci|les deux|tout [çc]a)(?![\p{L}])/u,
    money: /€|(?<![\p{L}])(?:euros?|d[ée]pens[ée]|pay[ée])(?![\p{L}])/u, worked: /(?<![\p{L}])travaill[ée](?![\p{L}])/u, media: words('film|s[ée]rie|livre'),
    event: /geburtstag|anniversaire|r[ée]veil|alarme/u, remind: /rappel/u, note: /note[rz]?(?:[- ]moi)? (?:que|:)/u,
    others: (N, C) => [`(?<![\\p{L}])${C}\\s+(?:de\\s+|d'|à\\s+)${N}(?![\\p{L}])`],
    containers: '(?:calendrier|agenda|liste(?:\\s+de\\s+courses)?|t[âa]ches|notes|carnet|finances|presse-papiers)'
  },
  es: {
    norm: normEs, lead: /^(?:añade|agrega|apunta|anota|pon(?:me)?|crea|guarda|registra|recu[ée]rdame)\s+(?:(?:un|una|el|la)\s+)?/i, targets: TARGET_ES, until: t => `hasta las ${t}`,
    strong: /(?<![\p{L}])(?:añade|añadir|añádeme|añádelo|agrega[r]?|agrégame|ap[úu]nta(?:me|r|lo)?|anota(?:me|r|lo)?|recu[ée]rdame|recordarme|mete(?:r|me)?|registra[r]?|despi[ée]rtame|(?:pon(?:me)?|programa) (?:una |un |el |la )?(?:alarma|recordatorio|despertador))(?![\p{L}])/u,
    weak: /(?<![\p{L}])(?:crea[r]?|pon(?:me|er)?|guarda[r]?|escribe|escribir|programa[r]?|reserva[r]?|marca[r]?|nuevo|nueva)(?![\p{L}])/u,
    question: /^\s*¿?\s*(?:(?:y|también)\s+)?(?:qu[ée]|cu[áa]l(?:es)?|cu[áa]ndo|c[óo]mo|d[óo]nde|por qu[ée]|qui[ée]n|cu[áa]nt[oa]s?|tengo|hay|mu[ée]strame|muestra|lista|explica|dime|puedo(?! a[ñn]adir)|debo)(?![\p{L}])/u,
    prefix: /^\s*(?:(?:nuevo|nueva)\s+(cita|tarea|nota|cuenta atr[áa]s|suscripci[óo]n|h[áa]bito|gasto|ingreso|meta de ahorro|tarjeta)(?![\p{L}])|(cita|tarea|nota|cuenta atr[áa]s|suscripci[óo]n|h[áa]bito|gasto|ingreso|lista de la compra)\s*:)/u,
    named: before(/(?:(?<![\p{L}])(?:a|al|en|como|para)\s+(?:(?:mi|mis|el|la|los|las|un|una)\s+)?(?:nuevo\s+|nueva\s+)?|(?<![\p{L}])(?:un|una|nuevo|nueva)\s+(?:nuevo\s+|nueva\s+)?)$/u),
    split: /(?:\s*;|\.\s|,?\s+y\s|,?\s+tambi[ée]n\s|,?\s+luego\s)\s*(?=(?:añade|agrega|apunta|anota|recu[ée]rdame|pon|crea|guarda|registra))/u,
    follow: /^(?:y|tambi[ée]n|igual|lo mismo|adem[áa]s)(?![\p{L}])/u, refers: /(?<![\p{L}])(?:eso|esto|ese|esa|ambos|todo eso)(?![\p{L}])/u,
    money: /€|(?<![\p{L}])(?:euros?|gast[ée]|gastado|pagu[ée]|pagado)(?![\p{L}])/u, worked: /(?<![\p{L}])(?:trabaj[ée]|trabajado)(?![\p{L}])/u, media: words('pel[íi]cula|serie|libro'),
    event: /geburtstag|cumpleaños|alarma|despert/u, remind: /recu[ée]rda|recordar/u, note: /ap[úu]nta|anota/u,
    others: (N, C) => [`(?<![\\p{L}])${C}\\s+de\\s+${N}(?![\\p{L}])`],
    containers: '(?:calendario|agenda|lista(?:\\s+de\\s+la\\s+compra)?|tareas|notas|cuaderno|finanzas|portapapeles)'
  },
  ja: {
    norm: normJa, lead: /^(?:追加|登録)(?:して)?[:：、\s]*/, targets: TARGET_JA, until: t => `${t}まで`,
    strong: /追加|入れて|いれて|登録|予約して|メモして|メモっ|記録して|記録しと|リマインド|思い出させ|覚えて|セットして|設定して|起こして/,
    weak: /作成|作って|書いて|保存して|入力して|お願い/,
    question: /何(?!か)|誰|いつ(?!も)|どこ|なぜ|どうやって|どのよう|どれ|どの|教えて|見せて|ありますか|ですか|でしたか|[?？]\s*$(?<!(?:くれる|もらえる|ください|できる)[?？]\s*)/,
    prefix: /^\s*(?:新しい|新規の?)?(予定|タスク|メモ|カウントダウン|サブスク|習慣|支出|収入)\s*[:：]/,
    named: (text, at, len) => /^\s*(?:に|へ|として|の中に)/.test(text.slice(at + len)),
    split: /[。;；]\s*|(?<=して)(?:、|それと|あと)/,
    follow: /^(?:あと|それと|また|それも|これも|ついでに)/, refers: /それ|これ|あれ|上の|さっきの|両方/,
    money: /€|ユーロ|使った|払った|支払|買った/, worked: /働いた|勤務した/, media: /映画|ドラマ|アニメ|本を/,
    event: /geburtstag|アラーム|目覚まし|起こして/, remind: /リマインド|思い出させ/, note: /メモして|メモっ|覚えて/,
    others: (N, C) => [`${N}\\s*(?:さん|くん|ちゃん|君)?の[^。]{0,6}?${C}`],
    containers: '(?:カレンダー|予定|タスク|リスト|メモ|日誌|家計|置き場)'
  },
  zh: {
    norm: normZh, lead: /^(?:请|帮我)*(?:添加|记下|记录|提醒我)[:：，\s]*/, targets: TARGET_ZH, until: t => `到${t}`,
    strong: /添加|加到|加入|加进|加個|加个|加一[个條条]|记到|记一下|记下|记录一下|帮我记|提醒我|设置|设个|设一个|定个|定一个|安排|录入|写进|放到|放进|存到|叫我起床/,
    weak: /新建|创建|写|保存|记录|记/,
    question: /什么|什麼|哪|怎么|怎麼|为什么|为何|谁|多少|几点[?？]|有几个|^\s*(?:请)?(?:告诉|显示|列出|解释)|吗[?？]?\s*$(?<!(?:帮|请|能不能|可以)[\s\S]*)/,
    prefix: /^\s*(?:新(?:的|建)?)?(日程|约会|任务|待办|笔记|倒计时|订阅|习惯|支出|收入)\s*[:：]/,
    named: (text, at, len) => /(?:到|在|进|為|为|个|個|条|新建|创建)\s*(?:我的)?$/.test(text.slice(0, at)),
    split: /[。;；]\s*|[，,](?=(?:并|再|然后|也)?(?:添加|提醒|记|把))/,
    follow: /^(?:还有|另外|也|再|顺便)/, refers: /这个|那个|它|这些|上面|刚才|两个/,
    money: /€|欧元|花了|付了|买了/, worked: /上班|工作了/, media: /电影|剧集|电视剧|一本书/,
    event: /geburtstag|闹钟|叫我起床/, remind: /提醒/, note: /记一下|记下|帮我记/,
    others: (N, C) => [`${N}\\s*的[^。]{0,6}?${C}`],
    containers: '(?:日历|日程|清单|任务|待办|笔记|记录|账本|暂存区)'
  }
};
// Wörter nach „neu:“ → Ziel
const PREFIX_TARGET = [['kalender', /appointment|rendez|cita|予定|日程|约会/], ['aufgaben', /task|to-?do|t[âa]che|tarea|タスク|任务|待办/], ['countdown', /countdown|rebours|atr[áa]s|カウントダウン|倒计时/],
  ['abos', /subscription|abonnement|suscrip|サブスク|订阅/], ['gewohnheiten', /habit|h[áa]bito|習慣|习惯/], ['sparziel', /savings|[ée]pargne|ahorro/], ['finanzen', /transaction|expense|income|d[ée]pense|revenu|gasto|ingreso|支出|収入|收入/],
  ['einkauf', /shopping|courses|compra/], ['lernen', /flash|carte|tarjeta/], ['notizen', /note|nota|メモ|笔记/]];

function detect(lang, message, previous, ids, dates, times) {
  const L = LANGS[lang]; if (!L) return null;
  const q = String(message).normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").trim(), parts = q.split(L.split).filter(x => x && x.trim());
  if (parts.length > 1 && !L.question.test(q)) { const found = parts.map(x => detect(lang, x, null, ids, dates, times)).filter(Boolean); if (found.length) return { targets: [...new Set(found.flatMap(x => x.targets))].slice(0, 3) }; }
  const match = text => ids.filter(id => L.targets[id]?.test(text));
  const follow = L.follow.test(q) && q.length < 120 && !L.question.test(q);
  if (previous && follow && !L.strong.test(q) && !match(q).length) { const b = detect(lang, previous, null, ids, dates, times); return b ? { ...b, follow: true } : null; }
  if (L.question.test(q)) return null;
  const named = ids.filter(id => { const re = L.targets[id]; if (!re) return false; for (const m of q.matchAll(new RegExp(re.source, re.flags.replace('g', '') + 'g'))) if (L.named(q, m.index, m[0].length)) return true; return false; });
  const prefix = L.prefix.exec(q), strong = L.strong.test(q);
  if (!prefix && !strong && !(L.weak.test(q) && named.length)) return null;
  let targets = [];
  if (prefix) { const word = prefix[1] || prefix[2]; targets = PREFIX_TARGET.filter(([id, re]) => ids.includes(id) && re.test(word)).slice(0, 1).map(x => x[0]); }
  if (!targets.length) targets = named.length ? named : match(q);
  if (!targets.length) {
    const n = L.norm(q), timed = times(n).length;
    if (L.money.test(q)) targets = ['finanzen'];
    else if (L.worked.test(q)) targets = ['arbeitszeit'];
    else if (L.media.test(q) && !timed) targets = ['merkliste'];
    else if (dates(n).length || timed || L.event.test(n)) targets = ['kalender'];
    else if (L.remind.test(q)) targets = ['aufgaben'];
    else if (L.note.test(q)) targets = ['notizen'];
    // Ohne Ziel, Datum und Betrag ist es eher eine normale Bitte („Add error handling …“): dann antwortet die KI wie gewohnt
    else return null;
  }
  return { targets: targets.slice(0, 3) };
}

// Zielt ein Auftrag auf die Einträge eines anderen Kontos? N: Namensmuster der anderen
const intoOthers = (lang, N, text) => { const L = LANGS[lang]; if (!L) return false; const t = String(text).normalize('NFKC'); return L.others(N, L.containers).some(s => new RegExp(s, 'iu').test(t)); };

module.exports = { LANGS, detect, intoOthers };
