// Etikettenbogen: Code 128, Layout, SVG-Vorschau und PDF ohne externe Bibliotheken.
// Alle Maße in Millimetern, y läuft nach unten (wie in der Vorschau).
import { PATTERNS, WIDTHS } from './etiketten-data.js';

export const FIRM = 'Avdija IT & Digitalservice';
export const A4 = { w: 210, h: 297 };
export const PRESETS = {
  rand0: { name: '70 × 36 mm, 3 × 8 (randlos)', cols: 3, rows: 8, w: 70, h: 36, left: 0, top: 4.5, gx: 0, gy: 0 },
  l7159: { name: '63,5 × 33,9 mm, 3 × 8 (mit Rand)', cols: 3, rows: 8, w: 63.5, h: 33.9, left: 7.2, top: 15.15, gx: 2.5, gy: 0 }
};
const NAVY = [16, 35, 63], BLUE = [47, 111, 189], INK = [20, 24, 32], GREY = [90, 98, 110];

// Prüft die Maße. Gibt einen Fehlertext zurück oder ''.
export function geoError(g) {
  const n = ['cols', 'rows', 'w', 'h', 'left', 'top', 'gx', 'gy'];
  if (n.some(k => !Number.isFinite(g[k]) || g[k] < 0)) return 'Alle Maße müssen Zahlen ≥ 0 sein.';
  if (!Number.isInteger(g.cols) || !Number.isInteger(g.rows) || g.cols < 1 || g.rows < 1) return 'Spalten und Zeilen müssen ganze Zahlen ≥ 1 sein.';
  if (g.w < 30 || g.h < 20) return 'Etikett mindestens 30 × 20 mm.';
  if (g.left + g.cols * g.w + (g.cols - 1) * g.gx > A4.w + 0.01) return 'Die Spalten passen nicht auf die Breite von 210 mm.';
  if (g.top + g.rows * g.h + (g.rows - 1) * g.gy > A4.h + 0.01) return 'Die Zeilen passen nicht auf die Höhe von 297 mm.';
  return '';
}

// ---------- Code 128 ----------
// Nur Ziffern (≥ 4): Code C, bei ungerader Länge B + Wechsel. Sonst Code B.
export function code128(value) {
  const s = (String(value ?? '').replace(/[^\x20-\x7e]/g, '?')) || '?', codes = [];
  if (/^\d{4,}$/.test(s)) {
    let i = 0;
    if (s.length % 2) { codes.push(104, s.charCodeAt(0) - 32, 99); i = 1; } else codes.push(105);
    for (; i < s.length; i += 2) codes.push(+s.slice(i, i + 2));
  } else { codes.push(104); for (const c of s) codes.push(c.charCodeAt(0) - 32); }
  let sum = codes[0]; for (let i = 1; i < codes.length; i++) sum += codes[i] * i;
  codes.push(sum % 103, 106);
  const widths = codes.flatMap(c => [...PATTERNS[c]].map(Number));
  return { codes, widths, modules: widths.reduce((a, b) => a + b, 0), text: s };
}

// ---------- Text ----------
const SPECIAL = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };
export const win = ch => { const c = ch.codePointAt(0); return SPECIAL[ch] ?? (c >= 32 && c < 127 || c >= 160 && c <= 255 ? c : 63); };
const PT = 25.4 / 72;
export const textW = (s, size, bold) => { const t = bold ? WIDTHS.b : WIDTHS.h; let w = 0; for (const ch of s) w += t[win(ch) - 32] || 556; return w * size / 1000 * PT; };
const clip = (s, size, bold, max) => { if (textW(s, size, bold) <= max) return s; while (s.length > 1 && textW(s + '...', size, bold) > max) s = s.slice(0, -1); return s.trimEnd() + '...'; };
function wrap(s, size, bold, max) {
  const lines = []; let cur = '';
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const t = cur ? cur + ' ' + w : w;
    if (textW(t, size, bold) <= max || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
export const money = c => { const [i, d] = (Math.abs(c) / 100).toFixed(2).split('.'); return (c < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + d + ' €'; };

// ---------- Layout eines Etiketts ----------
// a: { name, price (Cent), code }. Gibt Zeichenbefehle in Etiketten-Koordinaten zurück.
export function labelPrims(a, g, logoRatio = 1.5) {
  const W = g.w, H = g.h, k = H / 36, f = Math.min(k, W / 70), pad = 3 * f, inner = W - 2 * pad, P = [];
  // Kopf: Logo und Firmenname
  const lh = 7.5 * f, lw = lh * logoRatio, ly = 2.6 * k;
  P.push({ t: 'img', x: pad, y: ly, w: lw, h: lh });
  let ts = 9 * f; const tw = inner - lw - 2 * f;
  while (ts > 5 && textW(FIRM, ts, true) > tw) ts -= 0.25;
  P.push({ t: 'text', x: pad + lw + 2 * f, y: ly + lh / 2 + ts * PT * 0.35, s: FIRM, size: ts, bold: true, c: NAVY });
  const ry = ly + lh + 1.1 * k;
  P.push({ t: 'rect', x: pad, y: ry, w: inner, h: 0.3, c: NAVY }, { t: 'rect', x: pad, y: ry - 0.2, w: 14 * f, h: 0.7, c: BLUE });
  // Preis rechts, Name links
  const cy = ry + 1.9 * k, ch = 10 * k;
  const price = money(a.price || 0);
  let ps = 17 * f; const maxP = inner * 0.5 - 5 * f;
  while (ps > 8 && textW(price, ps, true) > maxP) ps -= 0.5;
  const bw = Math.max(textW(price, ps, true) + 5 * f, 19 * f), bx = W - pad - bw;
  P.push({ t: 'rrect', x: bx, y: cy, w: bw, h: ch, r: 1.8 * f, c: NAVY },
    { t: 'text', x: bx + (bw - textW(price, ps, true)) / 2, y: cy + ch / 2 + ps * PT * 0.36, s: price, size: ps, bold: true, c: [255, 255, 255] });
  const nw = bx - pad - 2.5 * f, name = String(a.name || '').trim() || '(ohne Name)';
  let ns = 11 * f, lines = wrap(name, ns, true, nw);
  while (lines.length > 2 || lines.some(l => textW(l, ns, true) > nw)) {
    if (ns <= 7 * f) { lines = wrap(name, ns, true, nw).slice(0, 2); lines = lines.map(l => clip(l, ns, true, nw)); if (wrap(name, ns, true, nw).length > 2) lines[1] = clip(lines[1] + ' …', ns, true, nw); break; }
    ns -= 0.5 * f; lines = wrap(name, ns, true, nw);
  }
  const lead = ns * PT * 1.18, top = cy + ch / 2 - (lines.length - 1) * lead / 2 + ns * PT * 0.35;
  lines.forEach((l, i) => P.push({ t: 'text', x: pad, y: top + i * lead, s: l, size: ns, bold: true, c: INK }));
  // Barcode und Klartext
  const bc = code128(a.code), m = Math.min(0.55 * f + 0.05, inner / (bc.modules + 20)), bwid = bc.modules * m;
  P.push({ t: 'bars', x: (W - bwid) / 2, y: cy + ch + 1.4 * k, h: 6.4 * k, m, widths: bc.widths, c: [0, 0, 0] });
  // Klartext: die letzten 5 Zeichen groß und fett, falls der Barcode beschädigt ist
  const txt = bc.text, tail = txt.slice(-5), head = txt.slice(0, -5), hs = 6.5 * f, ts2 = 9.5 * f, base = H - 1.6 * k;
  const hc = clip(head, hs, false, Math.max(0, inner - textW(tail, ts2, true) - 1 * f)), gap = hc ? 0.8 * f : 0;
  const total = (hc ? textW(hc, hs, false) + gap : 0) + textW(tail, ts2, true), x0 = (W - total) / 2;
  if (hc) P.push({ t: 'text', x: x0, y: base, s: hc, size: hs, bold: false, c: GREY });
  P.push({ t: 'text', x: x0 + (hc ? textW(hc, hs, false) + gap : 0), y: base, s: tail, size: ts2, bold: true, c: [0, 0, 0] });
  return P;
}

// ---------- Bogen ----------
// items: [{ a, qty }]. start: 0-basiert. Gibt Seiten mit { cell, a } zurück.
export function plan(items, start, g) {
  const per = g.cols * g.rows, flat = items.flatMap(i => Array(Math.max(0, i.qty | 0)).fill(i.a));
  if (!flat.length) return { pages: [], count: 0, per };
  const pages = Array.from({ length: Math.ceil((start + flat.length) / per) }, () => []);
  flat.forEach((a, i) => { const n = start + i; pages[Math.floor(n / per)].push({ cell: n % per, a }); });
  return { pages, count: flat.length, per };
}
export const cellPos = (cell, g) => ({ x: g.left + (cell % g.cols) * (g.w + g.gx), y: g.top + Math.floor(cell / g.cols) * (g.h + g.gy) });

// ---------- SVG-Vorschau ----------
const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
function primSvg(p, logoUrl) {
  if (p.t === 'rect') return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${rgb(p.c)}"/>`;
  if (p.t === 'rrect') return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.r}" fill="${rgb(p.c)}"/>`;
  if (p.t === 'img') return `<image href="${x(logoUrl)}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" preserveAspectRatio="xMidYMid meet"/>`;
  if (p.t === 'text') return `<text x="${p.x}" y="${p.y}" font-size="${p.size * PT}" font-weight="${p.bold ? 700 : 400}" fill="${rgb(p.c)}" font-family="Helvetica,Arial,sans-serif">${x(p.s)}</text>`;
  let d = '', cx = p.x; p.widths.forEach((w, i) => { if (i % 2 === 0) d += `M${cx.toFixed(3)} ${p.y}h${(w * p.m).toFixed(3)}v${p.h}h-${(w * p.m).toFixed(3)}z`; cx += w * p.m; });
  return `<path d="${d}" fill="#000"/>`;
}
export const labelSvg = (a, g, logoUrl, ratio) => `<g>${labelPrims(a, g, ratio).map(p => primSvg(p, logoUrl)).join('')}</g>`;
// Gesamte Seite. page: Liste { cell, a } oder undefined. Seite 0 zeigt die übersprungenen Felder grau.
export function sheetSvg(page, g, { logoUrl, ratio, skip = 0, frame = false }) {
  const per = g.cols * g.rows, used = new Map((page || []).map(e => [e.cell, e.a]));
  let o = `<svg class="sheet" viewBox="0 0 ${A4.w} ${A4.h}" xmlns="http://www.w3.org/2000/svg"><rect width="${A4.w}" height="${A4.h}" fill="#fff"/>`;
  for (let c = 0; c < per; c++) {
    const { x: px, y: py } = cellPos(c, g), a = used.get(c);
    o += `<g data-cell="${c}" transform="translate(${px} ${py})"><rect width="${g.w}" height="${g.h}" rx="1.5" fill="${c < skip ? '#d9dde3' : a ? '#fff' : '#f4f6f9'}" stroke="${a ? '#7b8aa0' : '#b9c1cc'}" stroke-width="0.25"${a ? '' : ' stroke-dasharray="1.2 1"'}/>`;
    if (c < skip) o += `<text x="${g.w / 2}" y="${g.h / 2 + 2}" font-size="7" text-anchor="middle" fill="#7b8696" font-family="Helvetica,Arial,sans-serif">${c + 1} · leer</text>`;
    else if (a) o += labelSvg(a, g, logoUrl, ratio);
    else o += `<text x="${g.w / 2}" y="${g.h / 2 + 2}" font-size="6" text-anchor="middle" fill="#9aa4b2" font-family="Helvetica,Arial,sans-serif">${c + 1}</text>`;
    o += '</g>';
  }
  return o + '</svg>';
}

// ---------- PDF ----------
export function jpegSize(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b[i + 5] << 8 | b[i + 6], w: b[i + 7] << 8 | b[i + 8], comps: b[i + 9] };
    i += 2 + (b[i + 2] << 8 | b[i + 3]);
  }
  throw Error('Logo ist kein lesbares JPEG.');
}
const mm = v => (v * 72 / 25.4).toFixed(3), py = v => ((A4.h - v) * 72 / 25.4).toFixed(3);
const col = c => c.map(v => (v / 255).toFixed(3)).join(' ');
const hex = s => [...s].map(ch => win(ch).toString(16).padStart(2, '0')).join('');
function primPdf(p, ox, oy) {
  const X = p.x + ox, Y = p.y + oy;
  if (p.t === 'rect') return `${col(p.c)} rg ${mm(X)} ${py(Y + p.h)} ${mm(p.w)} ${mm(p.h)} re f\n`;
  if (p.t === 'rrect') {
    const r = p.r * 72 / 25.4, k = 0.5523 * r, x0 = +mm(X), x1 = +mm(X + p.w), y0 = +py(Y + p.h), y1 = +py(Y), f = n => n.toFixed(3);
    return `${col(p.c)} rg ${f(x0 + r)} ${f(y0)} m ${f(x1 - r)} ${f(y0)} l ${f(x1 - r + k)} ${f(y0)} ${f(x1)} ${f(y0 + r - k)} ${f(x1)} ${f(y0 + r)} c ${f(x1)} ${f(y1 - r)} l ${f(x1)} ${f(y1 - r + k)} ${f(x1 - r + k)} ${f(y1)} ${f(x1 - r)} ${f(y1)} c ${f(x0 + r)} ${f(y1)} l ${f(x0 + r - k)} ${f(y1)} ${f(x0)} ${f(y1 - r + k)} ${f(x0)} ${f(y1 - r)} c ${f(x0)} ${f(y0 + r)} l ${f(x0)} ${f(y0 + r - k)} ${f(x0 + r - k)} ${f(y0)} ${f(x0 + r)} ${f(y0)} c f\n`;
  }
  if (p.t === 'img') return `q ${mm(p.w)} 0 0 ${mm(p.h)} ${mm(X)} ${py(Y + p.h)} cm /Im1 Do Q\n`;
  if (p.t === 'text') return `${col(p.c)} rg BT /${p.bold ? 'F2' : 'F1'} ${p.size.toFixed(2)} Tf ${mm(X)} ${py(Y)} Td <${hex(p.s)}> Tj ET\n`;
  let o = '0 0 0 rg\n', cx = X; p.widths.forEach((w, i) => { if (i % 2 === 0) o += `${mm(cx)} ${py(Y + p.h)} ${mm(w * p.m)} ${mm(p.h)} re\n`; cx += w * p.m; });
  return o + 'f\n';
}
// pages: Ergebnis von plan().pages. jpeg: Uint8Array des Logos. Gibt Uint8Array zurück.
export function buildPdf(pages, g, { jpeg, frame = false }) {
  const enc = new TextEncoder(), sz = jpegSize(jpeg), ratio = sz.w / sz.h, objs = [];
  const add = body => objs.push(body) && objs.length;
  add('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
  add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add({ dict: `<< /Type /XObject /Subtype /Image /Width ${sz.w} /Height ${sz.h} /ColorSpace ${sz.comps === 1 ? '/DeviceGray' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`, data: jpeg });
  for (const page of pages) {
    let s = '';
    for (const { cell, a } of page) {
      const { x: ox, y: oy } = cellPos(cell, g);
      if (frame) s += `0.1 w 0.6 G ${mm(ox)} ${py(oy + g.h)} ${mm(g.w)} ${mm(g.h)} re S\n`;
      s += labelPrims(a, g, ratio).map(p => primPdf(p, ox, oy)).join('');
    }
    const n = objs.length + 1;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.890] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents ${n + 1} 0 R >>`);
    add({ dict: '<<', data: enc.encode(s) });
  }
  const out = [], offs = []; let len = 0;
  const put = b => { const u = typeof b === 'string' ? enc.encode(b) : b; out.push(u); len += u.length; };
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  objs.forEach((o, i) => {
    offs.push(len); put(`${i + 1} 0 obj\n`);
    if (typeof o === 'string') put(o); else { put(`${o.dict}${o.dict === '<<' ? '' : ' '}/Length ${o.data.length} >>\nstream\n`); put(o.data); put('\nendstream'); }
    put('\nendobj\n');
  });
  const xr = len;
  put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (Etiketten) /Producer (Avdija Kasse) >> >>\nstartxref\n${xr}\n%%EOF\n`);
  const all = new Uint8Array(len); let p = 0; for (const u of out) { all.set(u, p); p += u.length; }
  return all;
}
