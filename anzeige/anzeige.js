import QR from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm';
import * as A from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { $, esc, auth, db, F, sigPad } from '../js/core.js';
import { eur } from '../kasse/logic.js';
import { logoBg } from '../js/logobg.js';

// Eigenes Konto ohne Mitarbeiterrechte: darf laut Regeln nur die Anzeige lesen.
const el = $('#app'); let stop, signing = '';
function loginForm(msg = '') {
  el.innerHTML = `<div class="login"><img src="../img/logo.png" alt="Logo" width="260"><h2>Kundenanzeige</h2><input id="u" type="email" placeholder="E-Mail des Anzeige-Kontos"><input id="p" type="password" placeholder="Passwort"><button class="big" id="go">Anmelden</button><p class="err">${esc(msg)}</p></div>`;
  $('#go').onclick = () => A.signInWithEmailAndPassword(auth, $('#u').value.trim(), $('#p').value).catch(() => loginForm('Anmeldung fehlgeschlagen.'));
}
const n = c => c === 1 ? '1 Artikel' : c + ' Artikel';
let prevCount = 0;
const bon = (d, title) => {
  const gross = d.gross ?? d.lines.reduce((s, l) => s + l.price * l.qty, 0), saving = d.saving ?? gross - d.total, count = d.lines.reduce((s, l) => s + l.qty, 0);
  return `<section class="bon"><header><h1>${esc(title)}</h1><span class="cnt">${n(count)}</span></header>
    <ul class="items">${d.lines.map((l, i) => `<li class="${i === d.lines.length - 1 && d.lines.length > prevCount ? 'new' : ''}${/^Vertragsstrafe/.test(l.name) ? ' fine' : ''}"><span class="nm">${esc(l.name)}<small>${l.qty} × ${eur(l.price)}</small></span><span class="am">${eur(l.sum)}</span></li>`).join('')}</ul>
    <footer>${d.discount ? `<div><span>Zwischensumme</span><span>${eur(gross)}</span></div><div class="save"><span>Rabatt ${d.discount} %</span><span>−${eur(saving)}</span></div>` : ''}<div class="sum"><span>Summe</span><span>${eur(d.total)}</span></div></footer></section>`;
};
const brand = '<div class="brand"><img src="../img/logo.png" alt="Avdija IT & Digitalservice"></div>';
function sign(d) {
  if (d.signatureFor === d.signId) return el.innerHTML = '<div class="thankssign"><div class="check">✓</div><h1>Danke für die Unterschrift</h1></div>';
  if (signing === d.signId) return; // Zeichnung nicht durch Aktualisierungen löschen
  signing = d.signId;
  el.innerHTML = `<div class="stage"><div class="logobg"></div><main class="shell">${bon(d, d.title || 'Bitte unterschreiben')}<aside class="side">${brand}<div class="signbox glow">
    <p class="shimmer">Bitte hier unterschreiben</p>${d.statement ? `<p class="stmt">${esc(d.statement)}</p>` : ''}<label>Unterschrift ${esc(d.who || 'Kunde 1')}</label>
    <div class="padwrap"><canvas class="sig"></canvas><svg class="penhint" viewBox="0 0 300 80" preserveAspectRatio="xMidYMid meet"><path d="M10 55 C 40 5, 60 5, 70 40 S 100 75, 120 35 S 150 10, 170 45 S 210 70, 235 30 L 290 28"/></svg></div><p class="err"></p>
    <div class="row"><button class="sec" id="clear">Leeren</button><button id="ok">Bestätigen</button></div></div></aside></main></div>`;
  logoBg(el.querySelector('.logobg'), '../img/logo.png');
  const cv = $('canvas'), pad = sigPad(cv), ref = F.doc(db, 'pos_display', 'main'); let t = null;
  const live = () => { clearTimeout(t); t = null; const g = pad.data(); F.updateDoc(ref, { signature: g }).catch(() => {}); };
  cv.addEventListener('pointerdown', () => el.querySelector('.penhint')?.classList.add('gone'));
  cv.addEventListener('pointermove', () => { if (!t) t = setTimeout(live, 450); });
  cv.addEventListener('pointerup', live);
  $('#clear').onclick = () => { pad.clear(); live(); };
  $('#ok').onclick = async () => {
    const signature = pad.data(); if (!signature) return $('.err').textContent = 'Bitte zuerst unterschreiben.';
    clearTimeout(t);
    try { await F.updateDoc(ref, { signature, signatureFor: d.signId }); }
    catch (e) { $('.err').textContent = 'Senden fehlgeschlagen: ' + e.message; }
  };
}
const payBlock = p => `<div class="pay"><h2>Zahlung: ${esc(p.method)}</h2>${p.voucher ? `<div class="r"><span>Gutschein</span><span>−${eur(p.voucher)}</span></div>` : ''}${p.card ? `<div class="r"><span>Karte</span><span>${eur(p.card)}</span></div>` : ''}${p.cashDue ? `<div class="r"><span>Bar zu zahlen</span><span>${eur(p.cashDue)}</span></div>` : ''}${p.received ? `<div class="r"><span>Erhalten</span><span>${eur(p.received)}</span></div>` : ''}${p.cashDue && p.received ? (p.missing ? `<div class="miss"><span>Es fehlen noch</span><span>${eur(p.missing)}</span></div>` : `<div class="chg"><span>Rückgeld</span><span>${eur(p.change)}</span></div>`) : ''}</div>`;
async function show(d) {
  if (d?.state === 'sign') return sign(d);
  signing = '';
  if (!d || d.state === 'idle') { prevCount = 0; return el.innerHTML = `<main class="idle"><div><img src="../img/logo.png" alt="Avdija IT & Digitalservice"><h1>Herzlich willkommen</h1><div class="bar"></div><p>Avdija IT &amp; Digitalservice</p></div></main>`; }
  const done = d.state === 'done', qr = d.receipt ? await QR.toDataURL(d.receipt, { width: 360, margin: 1 }) : '';
  el.innerHTML = `<main class="shell">${bon(d, done ? 'Ihr Beleg' : 'Ihr Einkauf')}<aside class="side">${brand}
    ${done ? `<div class="thanks"><h1>Vielen Dank!</h1><p>Wir wünschen Ihnen einen schönen Tag.</p></div>
      ${d.payments.length || d.change ? `<div class="pay">${d.payments.map(p => `<div class="r"><span>${esc(p.method)}</span><span>${eur(p.amount)}</span></div>`).join('')}${d.change ? `<div class="chg"><span>Rückgeld</span><span>${eur(d.change)}</span></div>` : ''}</div>` : ''}
      ${qr ? `<div class="qr"><img src="${qr}" alt="QR-Code zum digitalen Beleg"><p>Digitaler Beleg: QR-Code scannen</p></div>` : ''}`
    : `<div class="total"><small>Zu zahlen</small><b>${eur(d.total)}</b></div>${d.pay ? payBlock(d.pay) : ''}`}</aside></main>`;
  prevCount = d.lines.length;
  const ul = el.querySelector('.items'); if (ul) ul.scrollTop = ul.scrollHeight;
}
A.setPersistence(auth, A.browserLocalPersistence);
A.onAuthStateChanged(auth, u => {
  stop?.();
  if (!u) return loginForm();
  stop = F.onSnapshot(F.doc(db, 'pos_display', 'main'), s => show(s.data()), () => loginForm('Dieses Konto ist nicht als Anzeige freigeschaltet.'));
});
