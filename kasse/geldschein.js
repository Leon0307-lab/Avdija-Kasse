// Geldschein-Darstellung (eigene, schematische Zeichnung, keine Abbildung echter Scheine) und Prüf-Checkliste.
const COLORS = { 500: ['#dfe7f3', '#7f93b3'], 1000: ['#f8d6de', '#d4667f'], 2000: ['#d3e0f8', '#4f78cc'], 5000: ['#fbd5c0', '#e5834f'], 10000: ['#d5f0c4', '#5fb243'], 20000: ['#fbf1a8', '#cfae25'] };
const stars = (cx, cy, r, n, size, fill) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return `<text x="${(cx + Math.cos(a) * r).toFixed(1)}" y="${(cy + Math.sin(a) * r + size * .35).toFixed(1)}" font-size="${size}" text-anchor="middle" fill="${fill}">★</text>`; }).join('');
export const MARKERS = { 1: [10, 66], 2: [54, 106], 3: [38, 62], 4: [80, 26], 5: [239, 34], 6: [239, 104] };
// opts.markers: Nummern 1–6 einblenden; opts.hot: Nummer hervorheben
export function noteSvg(c, opts = {}) {
  const [bg, mn] = COLORS[c] || COLORS[5000], txt = c / 100, patch = c >= 10000, dark = 'rgba(0,0,0,.34)';
  const id = 'n' + c + Math.random().toString(36).slice(2, 6);
  const mk = !opts.markers ? '' : Object.entries(MARKERS).map(([n, [x, y]]) => `<g class="mk${opts.hot == n ? ' hot' : ''}" data-m="${n}"><circle cx="${x}" cy="${y}" r="8" fill="#fff" stroke="#1b3a8a" stroke-width="2"/><text x="${x}" y="${y + 4}" font-size="11" font-weight="800" text-anchor="middle" fill="#1b3a8a">${n}</text></g>`).join('');
  return `<svg class="note-svg" viewBox="0 0 260 130" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${txt} Euro">
  <defs><linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9d4e6"/><stop offset=".35" stop-color="#f4f7fc"/><stop offset=".7" stop-color="#a9bbd8"/><stop offset="1" stop-color="#e6ecf6"/></linearGradient></defs>
  <rect x="1" y="1" width="258" height="128" rx="7" fill="${bg}" stroke="${mn}" stroke-width="2"/>
  <rect x="68" y="1" width="164" height="128" fill="${mn}" opacity=".5"/>
  <g stroke="${mn}" stroke-width="1.5" opacity=".8"><path d="M5 56h10M5 61h10M5 66h10M5 71h10"/></g>
  <ellipse cx="38" cy="66" rx="22" ry="30" fill="#fff" opacity=".35"/>
  <rect x="9" y="9" width="30" height="20" rx="2" fill="#2b57c0"/>${stars(24, 19, 7, 12, 4.2, '#ffd84d')}
  <g fill="#fff" opacity=".45" font-size="9">${stars(120, 60, 34, 7, 9, '#fff')}</g>
  <rect x="140" y="52" width="68" height="70" rx="3" fill="${dark}"/><path d="M148 122V74a26 26 0 0 1 52 0v48z" fill="rgba(0,0,0,.25)"/>
  <rect x="77" y="1" width="3" height="128" fill="#2a2a2a" opacity=".75"/>
  <text x="212" y="62" font-size="${txt >= 100 ? 40 : 48}" font-weight="800" text-anchor="end" fill="${mn}" stroke="rgba(0,0,0,.35)" stroke-width=".8" style="paint-order:stroke">${txt}</text>
  <text x="9" y="121" font-size="${txt >= 100 ? 20 : 24}" font-weight="800" fill="#3a3a3a" opacity=".85">${txt}</text>
  ${patch ? `<rect x="219" y="86" width="30" height="34" rx="3" fill="url(#${id}h)" stroke="#6f86ad"/><text x="234" y="108" font-size="14" font-weight="800" text-anchor="middle" fill="#27408b">${txt}</text><ellipse cx="236" cy="34" rx="9" ry="13" fill="#fff" opacity=".5"/>`
    : `<rect x="226" y="1" width="26" height="128" fill="url(#${id}h)" stroke="#6f86ad" stroke-width=".8"/><ellipse cx="239" cy="34" rx="9" ry="13" fill="#fff" opacity=".65" stroke="#6f86ad" stroke-width=".8"/><text x="239" y="108" font-size="14" font-weight="800" text-anchor="middle" fill="#27408b">${txt}</text>`}
  ${mk}</svg>`;
}
export const MARKER_NAMES = { 1: 'Erhabene Linien', 2: 'Smaragdzahl', 3: 'Wasserzeichen', 4: 'Sicherheitsfaden', 5: 'Porträtfenster', 6: 'Hologramm' };
// Checkliste nach der Vorlage (50 € Europa-Serie). req=false: nur Zusatzprüfung
export const checklist = c => { const t = c / 100, holo = c >= 10000 ? 'Hologramm' : 'Hologrammstreifen'; return [
  { title: '1. Sichtprüfung (Durchsehen)', items: [
    { id: 's1', m: 3, text: `<b>Wasserzeichen (3):</b> Gegen das Licht halten – Porträt, Wertzahl und Torbogen sichtbar.` },
    { id: 's2', m: 4, text: `<b>Sicherheitsfaden (4):</b> Durchgehender dunkler Faden mit „${t}“ und „€“.` },
    { id: 's3', m: 6, text: `<b>${holo} (6):</b> Klar erkennbare Wertzahl, Torbogen und €-Symbol.` },
    { id: 's4', m: 2, text: `<b>Smaragdzahl ${t} (2):</b> Unten links auf der Vorderseite.` },
    { id: 's5', m: 5, text: '<b>Porträtfenster (5):</b> Durchsichtiges Fenster im Hologramm (Europa-Porträt von beiden Seiten sichtbar).' }] },
  { title: '2. Fühlprüfung (Tasten)', items: [
    { id: 'f1', m: 0, text: '<b>Griffiges Banknotenpapier:</b> Festes, leicht knisterndes Papier aus Baumwolle.' },
    { id: 'f2', m: 0, text: '<b>Erhabener Reliefdruck:</b> Hauptmotiv, Schriftzug „BCE/ECB/EZB“ und große Wertzahl deutlich fühlbar.' },
    { id: 'f3', m: 1, text: '<b>Erhabene Linien am Rand (1):</b> Kurze, fühlbare Linien am linken und rechten Rand.' }] },
  { title: '3. Kippprüfung (Bewegen)', items: [
    { id: 'k1', m: 2, text: '<b>Farbwechsel der Smaragdzahl (2):</b> Farbe wechselt beim Kippen von Smaragdgrün zu Tiefblau.' },
    { id: 'k2', m: 2, text: '<b>Beweglicher Lichtbalken:</b> Ein heller Lichtbalken wandert auf der Smaragdzahl auf und ab.' },
    { id: 'k3', m: 6, text: `<b>Hologrammveränderungen (6):</b> Beim Kippen zeigen sich Regenbogenfarben, Wertzahl „${t}“ und Porträt-Fenster mit „€“-Symbolen.` }] },
  { title: '4. Prüfstift (Zusatzcheck)', items: [
    { id: 'p1', m: 0, req: false, text: '<b>Geldscheinprüfstift:</b> Banknote zusätzlich mit einem geprüften Geldscheinprüfstift kontrollieren. <i>Der Prüfstrich allein ist keine zuverlässige Echtheitsbestätigung.</i>' }] }]; };
export const NOTE_CENTS = [500, 1000, 2000, 5000, 10000, 20000];
