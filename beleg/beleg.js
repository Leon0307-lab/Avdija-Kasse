// Öffentliche Belegseite (per QR vom Kundendisplay): Beleg oder Gutschein ansehen, als PDF laden. Enthält keine Mitarbeiterdaten.
import { $, esc, de, db, F } from '../js/core.js';
import { eur, vatSummary, codeOfNo } from '../kasse/logic.js';
import { code128 } from '../kasse/etiketten.js';
import { belegPdf, gutscheinPdf } from '../js/belegpdf.js';
import { showPdf, logoJpeg } from '../js/pdfout.js';

const el = $('#app'), q = new URLSearchParams(location.search);
const spaced = c => String(c).replace(/^(\d)(\d{4})(\d{4})$/, '$1 $2 $3');
const barSvg = value => {
  const b = code128(value), W = b.modules + 20; let x = 10, r = '';
  b.widths.forEach((w, i) => { if (i % 2 === 0) r += `<rect x="${x}" y="0" width="${w}" height="60"/>`; x += w; });
  return `<svg class="bc" viewBox="0 0 ${W} 60" preserveAspectRatio="none" role="img" aria-label="Barcode ${esc(value)}">${r}</svg><div class="bcn">${esc(spaced(value))}</div>`;
};
const page = (html, pdf) => {
  el.innerHTML = `<main class="rcp"><img class="lg" src="../img/logo.png" alt="Avdija IT & Digitalservice">${html}
    <p class="noprint"><button id="pdf">Als PDF laden</button> <button class="sec" onclick="print()">Drucken</button></p></main>`;
  $('#pdf').onclick = async () => { try { const [bytes, name] = await pdf(); showPdf(bytes, name); } catch (e) { alert('PDF konnte nicht erstellt werden: ' + e.message); } };
};
async function run() {
  const code = q.get('gutschein');
  if (code) {
    const value = +q.get('wert') || 0;
    return page(`<div class="gs"><h1>GUTSCHEIN</h1><div class="gv">${eur(value)}</div>${barSvg(code)}<p class="muted">Code an der Kasse scannen oder eingeben. Das Guthaben gilt laut Kassensystem.</p></div>`,
      async () => [gutscheinPdf({ code, value, createdAt: new Date().toISOString() }, await logoJpeg().catch(() => null)), `Gutschein ${code}.pdf`]);
  }
  const s = await F.getDoc(F.doc(db, 'pos_receipts', q.get('id') || '-'));
  if (!s.exists()) return page('<p>Beleg nicht gefunden.</p>', async () => { throw Error('Kein Beleg geladen.'); });
  const r = s.data();
  page(`<h2>${r.aborted ? 'Verkauf abgebrochen <b class="err">ABGEBROCHEN</b>' : 'Kassenbeleg'}${r.cancelled ? ' <b class="err">STORNIERT</b>' : ''}</h2>${r.aborted ? `<p class="err"><b>${esc(r.abortReason || '')}</b><br>Nicht verkauft, nicht bezahlt, es wurde kein Betrag gebucht.</p>` : ''}<p class="muted">${esc(r.no)} · ${de(r.createdAt)}</p>${barSvg(r.code || codeOfNo(r.no))}
    <table class="rt">${r.lines.map(l => `<tr><td>${l.qty} × ${esc(l.name)}${l.sum !== l.price * l.qty ? `<br><small>statt ${eur(l.price * l.qty)} (${r.discount} % Ermäßigung)</small>` : ''}</td><td class="r">${eur(l.sum)}</td></tr>`).join('')}</table>
    <p class="total">Total ${eur(r.total)}</p>${r.payments.map(p => `<p class="pl"><span>${esc(p.method)}</span><span>${eur(p.amount)}</span></p>`).join('')}${r.total === 0 ? '<p>Kein Zahlbetrag.</p>' : r.change ? `<p class="pl"><span>Rückgeld</span><span>${eur(r.change)}</span></p>` : ''}
    <p class="muted">Enthaltene Umsatzsteuer: ${vatSummary(r.lines).filter(v => v.gross).map(v => `${v.vat} % auf ${eur(v.net)} = ${eur(v.tax)}`).join(' · ')}</p>
    <p class="muted"><small>Vielen Dank für Ihren Einkauf. Interner Beleg ohne TSE-Signatur.</small></p>`,
    async () => [belegPdf({ ...r, code: r.code || codeOfNo(r.no), lines: r.lines.map(l => ({ ...l, art: l.art || '' })) }, await logoJpeg().catch(() => null)), `Beleg ${r.no}.pdf`]);
}
run().catch(e => el.textContent = 'Beleg kann nicht geladen werden: ' + e.message);
