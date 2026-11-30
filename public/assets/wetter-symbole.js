'use strict';
// Selbst gezeichnete Wettersymbole (48×48) und Wetterbeschreibungen, genutzt von Startseite und Wetter-Seite.
// Farben nur aus dem Design (var(--…)) plus feste Sonne/Regen, damit alle Designs und Vorlagen passen.
(() => {
  const WMO = { 0: 'Klar', 1: 'Überwiegend klar', 2: 'Teils bewölkt', 3: 'Bedeckt', 45: 'Nebel', 48: 'Nebel', 51: 'Nieselregen', 53: 'Nieselregen', 55: 'Nieselregen', 61: 'Leichter Regen', 63: 'Regen', 65: 'Starker Regen', 71: 'Leichter Schnee', 73: 'Schnee', 75: 'Starker Schnee', 80: 'Schauer', 81: 'Schauer', 82: 'Heftige Schauer', 95: 'Gewitter', 96: 'Gewitter mit Hagel', 99: 'Gewitter mit Hagel' };
  const sky = c => WMO[c] || (c >= 56 && c <= 57 ? 'Gefrierender Niesel' : c >= 66 && c <= 67 ? 'Gefrierender Regen' : c === 77 ? 'Schneegriesel' : c >= 85 && c <= 86 ? 'Schneeschauer' : '–');

  const CLOUD = (x = 0, y = 0, cls = 'c1', s = 1) => `<path class="${cls}" transform="translate(${x} ${y}) scale(${s})" d="M14 38h22a8 8 0 0 0 1-15.9A11 11 0 0 0 16 19a9 9 0 0 0-2 19z"/>`;
  const SUN = (x = 24, y = 24, r = 8) => `<g class="ray">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return `<line x1="${x + c * (r + 4)}" y1="${y + s * (r + 4)}" x2="${x + c * (r + 8)}" y2="${y + s * (r + 8)}"/>`; }).join('')}</g><circle class="s" cx="${x}" cy="${y}" r="${r}"/>`;
  const MOON = (x = 24, y = 22, r = 10) => `<path class="m" d="M${x + r * .35} ${y - r} a${r} ${r} 0 1 0 ${r * .65} ${r * 1.55} a${r * .8} ${r * .8} 0 0 1 -${r * .65} -${r * 1.55}z"/>`;
  function icon(code, day = true) {
    const k = code === 0 ? 'klar' : code <= 2 ? 'teils' : code === 3 ? 'wolke' : code <= 48 ? 'nebel' : code <= 57 ? 'niesel' : code <= 67 || (code >= 80 && code <= 82) ? 'regen' : code <= 77 || code === 85 || code === 86 ? 'schnee' : 'gewitter';
    const drops = n => [...Array(n)].map((_, i) => `<line class="dr" x1="${17 + i * 7}" y1="40" x2="${15 + i * 7}" y2="45"/>`).join('');
    const inner = {
      klar: day ? SUN() : MOON(24, 24, 12),
      teils: (day ? SUN(17, 16, 7) : MOON(17, 15, 8)) + CLOUD(3, 4, 'c1', .95),
      wolke: CLOUD(-4, -6, 'c2', .85) + CLOUD(2, 2, 'c1'),
      nebel: CLOUD(0, -6, 'c2') + '<line class="fg" x1="9" y1="38" x2="39" y2="38"/><line class="fg" x1="13" y1="44" x2="35" y2="44"/>',
      niesel: CLOUD(0, -6) + drops(2),
      regen: CLOUD(0, -6) + drops(4),
      schnee: CLOUD(0, -6) + [16, 24, 32].map((x, i) => `<circle class="sn" cx="${x}" cy="${41 + (i % 2) * 3}" r="2.2"/>`).join(''),
      gewitter: CLOUD(0, -7, 'c2') + '<path class="bl" d="M25 30l-6 10h5l-3 8 9-12h-5l3-6z"/>'
    }[k];
    return `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;
  }
  // Farbe für einen weichen Schein hinter dem Symbol
  const glow = (code, day) => !day ? 'var(--acc)' : code <= 2 ? 'var(--sun)' : code >= 51 ? 'var(--rain)' : 'var(--cloud)';

  const css = document.createElement('style');
  css.textContent = `:root { --sun: #f6c343; --rain: color-mix(in srgb, #4ea4f6 80%, var(--text)); --cloud: color-mix(in srgb, var(--text) 62%, var(--bg2)); --cloud2: color-mix(in srgb, var(--text) 38%, var(--bg2)); }
  .ico .s { fill: var(--sun); } .ico .ray { stroke: var(--sun); stroke-width: 2.2; stroke-linecap: round; }
  .ico .m { fill: color-mix(in srgb, var(--text) 80%, var(--bg2)); }
  .ico .c1 { fill: var(--cloud); } .ico .c2 { fill: var(--cloud2); }
  .ico .dr { stroke: var(--rain); stroke-width: 2.4; stroke-linecap: round; }
  .ico .sn { fill: color-mix(in srgb, var(--text) 85%, #9fd8ff); }
  .ico .fg { stroke: var(--cloud); stroke-width: 2.6; stroke-linecap: round; }
  .ico .bl { fill: var(--sun); }
  @media (prefers-reduced-motion: no-preference) {
    .ico.lebt .ray { animation: wb-spin 40s linear infinite; transform-origin: 24px 24px; transform-box: view-box; }
    .ico.lebt .dr { animation: wb-fall 1.2s linear infinite; } .ico.lebt .dr:nth-of-type(2n) { animation-delay: -.6s; }
    .ico.lebt .c1 { animation: wb-drift 6s ease-in-out infinite alternate; }
  }
  @keyframes wb-spin { to { transform: rotate(360deg); } }
  @keyframes wb-fall { 0% { transform: translateY(-2px); opacity: 0; } 30% { opacity: 1; } 100% { transform: translateY(5px); opacity: 0; } }
  @keyframes wb-drift { to { transform: translateX(1.5px); } }`;
  document.head.appendChild(css);

  window.WBWetter = { WMO, sky, icon, glow, lebt: (code, day) => icon(code, day).replace('class="ico"', 'class="ico lebt"') };
})();
