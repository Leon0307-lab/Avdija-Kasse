// Kassenbeleg und Gutschein als A4-PDF mit DIN-5008-Falz- und Lochmarken und Code-128-Barcode.
import { Pdf, COL } from './pdfkit.js';
import { FIRM } from './config.js';
import { eur, vatSummary } from '../kasse/logic.js';

const dt = iso => { const d = new Date(iso); return isNaN(d) ? ['', ''] : [d.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }), d.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin' })]; };
const pct = v => String(v).replace('.', ',') + ' %';
const spaced = c => String(c).replace(/^(\d)(\d{4})(\d{4})$/, '$1 $2 $3');
function head(p) {
  p.din(); p.text(25, 22, FIRM.name, 14, { bold: true, c: COL.navy });
  FIRM.lines.forEach((l, i) => p.text(25, 28 + i * 4.6, l, 9, { c: COL.grey }));
  if (p.jpeg) { const w = 40, h = w * p.size.h / p.size.w; p.image(190 - w, 10, w, h); }
  p.rect(25, 46, 165, 0.5, COL.navy);
}

// r: { no, code, createdAt, lines[{name,qty,price,sum,vat,art}], discount, total, payments[{method,amount}], change, cancelled }
export function belegPdf(r, jpeg) {
  const p = new Pdf(jpeg), [date, time] = dt(r.createdAt), L = r.lines || [], gross = L.reduce((s, l) => s + l.price * l.qty, 0);
  head(p);
  p.text(25, 64, 'Beleg für', 8, { c: COL.grey }); p.text(25, 70, 'Kunde 1', 11, { bold: true });
  [['Beleg-Nr', r.no], ['Datum', date], ['Uhrzeit', time]].forEach(([k, v], i) => { p.text(135, 62 + i * 5, k, 9, { c: COL.grey }); p.text(190, 62 + i * 5, v, 9, { align: 'r', bold: i === 0 }); });
  if (r.code) { const m = 0.38, w = p.barsWidth(r.code, m); p.bars(190 - w, 79, 11, r.code, m); p.text(190, 95, spaced(r.code), 10, { bold: true, align: 'r' }); }
  p.text(25, 102, r.aborted ? 'Verkauf abgebrochen' : 'Kassenbeleg', 20, { bold: true }); if (r.cancelled || r.aborted) p.text(190, 102, r.aborted ? 'ABGEBROCHEN' : 'STORNIERT', 18, { bold: true, c: COL.red, align: 'r' });
  const header = y => {
    p.text(25, y, 'Menge', 9, { bold: true }); p.text(40, y, 'Art.-Nr', 9, { bold: true }); p.text(66, y, 'Bezeichnung', 9, { bold: true });
    p.text(146, y, 'E-Preis', 9, { bold: true, align: 'r' }); p.text(162, y, 'USt', 9, { bold: true, align: 'r' }); p.text(190, y, 'G-Preis', 9, { bold: true, align: 'r' });
    p.rect(25, y + 2, 165, 0.35, COL.ink);
  };
  let y = 112; header(y); y += 8;
  for (const l of L) {
    const sub = l.sum !== l.price * l.qty && r.discount ? `${r.discount} % Ermäßigung auf ${eur(l.price * l.qty)}` : '', n = Math.max(1, Math.ceil(String(l.name).length / 34)), h = n * 4.2 + (sub ? 4 : 0) + 2.5;
    if (y + h > 268) { p.add(); head(p); y = 56; header(y); y += 8; }
    p.text(25, y, `${l.qty} Stück`, 9); p.text(40, y, String(l.art || '–').slice(0, 14), 8, { c: COL.grey });
    const k = p.wrap(66, y, l.name, 56, 9, {}, 4.2); if (sub) p.text(66, y + k * 4.2, sub, 8, { c: COL.grey });
    p.text(146, y, eur(l.price), 9, { align: 'r' }); p.text(162, y, pct(l.vat), 9, { align: 'r' }); p.text(190, y, eur(l.sum), 9, { align: 'r' });
    y += h - 2.5 + (sub ? 0 : 0); p.rect(25, y - 1.3, 165, 0.15, COL.line); y += 2.5;
  }
  if (y > 215) { p.add(); head(p); y = 56; }
  y += 4;
  if (r.discount) { p.text(168, y, 'Zwischensumme', 10, { align: 'r' }); p.text(190, y, eur(gross), 10, { align: 'r' }); y += 5.5; p.text(168, y, `Rabatt ${r.discount} %`, 10, { align: 'r' }); p.text(190, y, '-' + eur(gross - r.total), 10, { align: 'r' }); y += 7; }
  p.rect(120, y - 6, 70, 0.4, COL.ink); p.text(168, y + 1, 'Total', 14, { bold: true, align: 'r' }); p.text(190, y + 1, eur(r.total), 14, { bold: true, align: 'r' }); y += 9;
  for (const pm of r.payments || []) { p.text(168, y, String(pm.method).toUpperCase(), 10, { align: 'r' }); p.text(190, y, eur(pm.amount), 10, { align: 'r' }); y += 5.5; }
  if (r.aborted) { p.rect(25, y - 4, 165, 0.6, COL.red); p.text(25, y + 3, 'VERKAUF ABGEBROCHEN – NICHT VERKAUFT, NICHT BEZAHLT', 10, { bold: true, c: COL.red }); p.text(25, y + 9, String(r.abortReason || 'Verkauf wurde abgebrochen.'), 9.5, {}); p.text(25, y + 14.5, 'Es wurde kein Betrag gebucht, es wurde keine Ware ausgegeben.', 9, { c: COL.grey }); y += 18; }
  else if (r.total === 0) { p.text(190, y, 'Kein Zahlbetrag', 10, { align: 'r' }); y += 5.5; } else if (r.change > 0) { p.text(168, y, 'Rückgeld', 10, { align: 'r' }); p.text(190, y, eur(r.change), 10, { align: 'r' }); y += 5.5; }
  y += 7; if (y > 250) { p.add(); head(p); y = 56; }
  if (!r.aborted) {
  p.text(25, y, 'Enthaltene Umsatzsteuer', 9, { bold: true }); p.text(150, y, 'Netto', 9, { bold: true, align: 'r' }); p.text(190, y, 'USt', 9, { bold: true, align: 'r' }); p.rect(25, y + 2, 165, 0.35, COL.ink); y += 7;
  for (const v of vatSummary(L).filter(v => v.gross)) { p.text(25, y, `${pct(v.vat)} auf`, 9); p.text(150, y, eur(v.net), 9, { align: 'r' }); p.text(190, y, eur(v.tax), 9, { align: 'r' }); y += 5; }
  }
  y += 8; if (!r.aborted) p.text(107.5, y, 'Vielen Dank für Ihren Einkauf', 10.5, { align: 'c', bold: true, c: COL.navy });
  if (!r.aborted) p.text(107.5, y + 6, 'Für Storno oder Rückgabe bitte diesen Beleg mit dem Barcode vorlegen.', 8, { align: 'c', c: COL.grey });
  p.text(107.5, y + 10.5, 'Interner Beleg ohne TSE-Signatur.', 8, { align: 'c', c: COL.grey });
  const n = p.pages.length; if (n > 1) for (let i = 0; i < n; i++) p.on(i, q => q.text(190, 291, `Seite ${i + 1} von ${n}`, 8, { align: 'r', c: COL.grey }));
  return p.build();
}

// g: { code, value (Cent), createdAt }
export function gutscheinPdf(g, jpeg) {
  const p = new Pdf(jpeg), [date] = dt(g.createdAt || new Date().toISOString()); head(p);
  p.rrect(25, 60, 165, 95, 5, COL.soft); p.rrect(25, 60, 165, 95, 5, COL.navy, 0.9);
  p.rrect(25, 60, 165, 22, 5, COL.navy); p.rect(25, 72, 165, 10, COL.navy);
  p.text(107.5, 76, 'GUTSCHEIN', 24, { bold: true, c: COL.white, align: 'c' });
  p.text(107.5, 100, eur(g.value), 44, { bold: true, c: COL.navy, align: 'c' });
  p.text(107.5, 109, `einlösbar bei ${FIRM.name}`, 10, { c: COL.grey, align: 'c' });
  const m = 0.6, w = p.barsWidth(g.code, m); p.rect(107.5 - w / 2 - 6, 114, w + 12, 28, COL.white); p.bars(107.5 - w / 2, 117, 16, g.code, m);
  p.text(107.5, 138, spaced(g.code), 13, { bold: true, align: 'c' });
  p.text(30, 151, 'Gutscheincode zum Scannen an der Kasse', 8, { c: COL.grey }); p.text(185, 151, `Ausgestellt am ${date}`, 8, { c: COL.grey, align: 'r' });
  p.line(25, 166, 190, 166, 0.3, COL.grey, [2, 1.5]); p.text(107.5, 170, 'Hier abtrennen', 7.5, { c: COL.grey, align: 'c' });
  ['Der Gutschein wird an der Kasse eingelöst: Code scannen oder eingeben.', 'Ein Restguthaben bleibt auf dem Gutschein gespeichert.', 'Keine Barauszahlung. Bitte sorgsam aufbewahren, bei Verlust gibt es keinen Ersatz.'].forEach((t, i) => p.text(30, 182 + i * 5.5, '•  ' + t, 9, { c: COL.ink }));
  return p.build();
}
