import QR from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm';
import JsBarcode from 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/+esm';
import { $, esc, de, db, F } from '../js/core.js';
import { eur, vatSummary } from '../kasse/logic.js';

const el = $('#app'), q = new URLSearchParams(location.search), logo = '<img src="../img/logo.png" alt="Avdija IT & Digitalservice" width="220">';
const wrap = html => el.innerHTML = `<main style="max-width:700px;margin:auto">${logo}${html}<p class="noprint"><button onclick="print()">Drucken / als PDF sichern</button></p></main>`;
async function run() {
  const code = q.get('gutschein');
  if (code) {
    wrap(`<h1>Gutschein über ${eur(+q.get('wert') || 0)}</h1><p><img id="qr" alt="QR-Code"></p><svg id="bar"></svg><p>Das Guthaben gilt laut Kassensystem.</p>`);
    $('#qr').src = await QR.toDataURL(code, { width: 260 }); JsBarcode('#bar', code, { format: 'CODE128' }); return;
  }
  const s = await F.getDoc(F.doc(db, 'pos_receipts', q.get('id') || '-'));
  if (!s.exists()) return wrap('<p>Beleg nicht gefunden.</p>');
  const r = s.data();
  wrap(`<h2>Beleg ${esc(r.no)}${r.cancelled ? ' – STORNIERT' : ''}</h2><p>${de(r.createdAt)}</p>
    <table>${r.lines.map(l => `<tr><td>${l.qty} × ${esc(l.name)}${l.sum !== l.price * l.qty ? `<br><small>statt ${eur(l.price * l.qty)} (${r.discount} % Ermäßigung)</small>` : ''}</td><td style="text-align:right">${eur(l.sum)}</td></tr>`).join('')}</table><p class="total">${eur(r.total)}</p>
    ${vatSummary(r.lines).map(v => `<p>USt ${v.vat} %: netto ${eur(v.net)}, Steuer ${eur(v.tax)}</p>`).join('')}
    ${r.payments.map(p => `<p>${esc(p.method)}: ${eur(p.amount)}</p>`).join('')}${r.total === 0 ? '<p>Kein Zahlbetrag.</p>' : `<p>Rückgeld: ${eur(r.change)}</p>`}<p><small>Interner Beleg ohne TSE-Signatur.</small></p>`);
}
run().catch(e => el.textContent = 'Beleg kann nicht geladen werden: ' + e.message);
