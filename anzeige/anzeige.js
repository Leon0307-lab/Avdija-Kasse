import QR from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm';
import * as A from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { $, esc, auth, db, F, sigPad } from '../js/core.js';
import { eur } from '../kasse/logic.js';

// Eigenes Konto ohne Mitarbeiterrechte: darf laut Regeln nur die Anzeige lesen.
const el = $('#app'); let stop, signing = '';
function loginForm(msg = '') {
  el.innerHTML = `<div class="login"><img src="../img/logo.png" alt="Logo" width="260"><h2>Kundenanzeige</h2><input id="u" type="email" placeholder="E-Mail des Anzeige-Kontos"><input id="p" type="password" placeholder="Passwort"><button class="big" id="go">Anmelden</button><p class="err">${esc(msg)}</p></div>`;
  $('#go').onclick = () => A.signInWithEmailAndPassword(auth, $('#u').value.trim(), $('#p').value).catch(() => loginForm('Anmeldung fehlgeschlagen.'));
}
function sign(d) {
  if (d.signatureFor === d.signId) return el.innerHTML = '<main style="text-align:center;padding-top:20vh"><h1>Danke für die Unterschrift</h1></main>';
  if (signing === d.signId) return; // Zeichnung nicht durch Aktualisierungen löschen
  signing = d.signId;
  el.innerHTML = `<main style="max-width:800px;margin:auto"><h1>${esc(d.title || 'Bitte unterschreiben')}</h1>
    <div class="card">${d.lines.map(l => `<div class="line"><span>${l.qty} × ${esc(l.name)}</span><span></span><b>${eur(l.sum)}</b></div>`).join('')}<p class="total">${eur(d.total)}</p></div>
    ${d.statement ? `<div class="card"><p style="font-size:20px">${esc(d.statement)}</p></div>` : ''}
    <p>Unterschrift ${esc(d.who || 'Kunde 1')}</p><canvas class="sig"></canvas><p class="err"></p><button class="big" id="ok">Bestätigen</button><button class="sec" id="clear">Feld leeren</button></main>`;
  const pad = sigPad($('canvas'));
  $('#clear').onclick = pad.clear;
  $('#ok').onclick = async () => {
    const signature = pad.data(); if (!signature) return $('.err').textContent = 'Bitte zuerst unterschreiben.';
    try { await F.updateDoc(F.doc(db, 'pos_display', 'main'), { signature, signatureFor: d.signId }); }
    catch (e) { $('.err').textContent = 'Senden fehlgeschlagen: ' + e.message; }
  };
}
const payBlock = p => `<div class="card" style="text-align:center"><h2>Zahlung: ${esc(p.method)}</h2>${p.voucher ? `<p>Gutschein: −${eur(p.voucher)}</p>` : ''}${p.card ? `<p>Karte: ${eur(p.card)}</p>` : ''}${p.cashDue ? `<p>Bar zu zahlen: ${eur(p.cashDue)}</p>` : ''}${p.received ? `<p>Erhalten: ${eur(p.received)}</p>` : ''}${p.cashDue && p.received ? (p.missing ? `<p class="err">Es fehlen noch ${eur(p.missing)}</p>` : `<p class="change">Rückgeld: <b>${eur(p.change)}</b></p>`) : ''}</div>`;
async function show(d) {
  if (d?.state === 'sign') return sign(d);
  const logo = '<img src="../img/logo.png" alt="Avdija IT & Digitalservice" style="max-width:min(420px,80vw)">';
  if (!d || d.state === 'idle') return el.innerHTML = `<main style="text-align:center;padding-top:15vh;background:#fff;color:#10233f;min-height:100vh">${logo}<h1 style="color:#10233f">Herzlich willkommen</h1></main>`;
  const gross = d.gross ?? d.lines.reduce((s, l) => s + l.price * l.qty, 0), saving = d.saving ?? gross - d.total;
  const qr = d.receipt ? await QR.toDataURL(d.receipt, { width: 320 }) : '';
  el.innerHTML = `<main style="max-width:800px;margin:auto"><h1>${d.state === 'done' ? 'Vielen Dank!' : 'Ihr Einkauf'}</h1>
    <div class="card">${d.lines.map(l => `<div class="line"><span>${esc(l.name)}<small>${l.qty} × ${eur(l.price)}</small></span><span></span><b>${eur(l.sum)}</b></div>`).join('')}
    ${d.discount ? `<p>Zwischensumme: ${eur(gross)}</p><p class="ok" style="font-size:22px">Rabatt ${d.discount} %: −${eur(saving)}</p>` : ''}<p class="total">${eur(d.total)}</p></div>
    ${d.pay && d.state !== 'done' ? payBlock(d.pay) : ''}
    ${d.state === 'done' ? `<div class="card" style="text-align:center">${d.payments.map(p => `<p>${p.method}: ${eur(p.amount)}</p>`).join('')}<p>Rückgeld: <b>${eur(d.change)}</b></p>${qr ? `<img src="${qr}" alt="QR-Code zum digitalen Beleg" width="240"><p>Digitaler Beleg</p>` : ''}</div>` : ''}</main>`;
}
A.setPersistence(auth, A.browserLocalPersistence);
A.onAuthStateChanged(auth, u => {
  stop?.();
  if (!u) return loginForm();
  stop = F.onSnapshot(F.doc(db, 'pos_display', 'main'), s => show(s.data()), () => loginForm('Dieses Konto ist nicht als Anzeige freigeschaltet.'));
});
