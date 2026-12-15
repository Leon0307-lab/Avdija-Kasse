import { $, esc, de, today, now, login, logout, me, db, F, watch, nextNo, create, update, audit, form } from '../js/core.js';
import { cents, eur, priced, total, split, vatSummary } from './logic.js';
import * as L from './lager.js';

const S = {}; let view = 'Kasse', cart = [], discount = 0, search = '', cat = 'Alle', actions = [], range = null, report = null;
const admin = () => me.role === 'admin';
const btn = (label, fn, cls = '') => `<button class="${cls}" data-a="${actions.push(fn) - 1}">${label}</button>`;
const table = (head, rows) => `<div class="card scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">Keine Einträge.</td></tr>`}</table></div>`;
const by = (col, id) => (S[col] || []).find(x => x.id === id);
const personName = id => { const p = by('persons', id); return p ? p.first + ' ' + p.last : id; };
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const belegUrl = id => new URL('../beleg/?id=' + id, location.href).href;
const lines = () => priced(cart, discount);
// Lagerartikel haben die ID LG-<Lager-ID>; Name und Barcode kommen live aus dem Lager.
const lagerId = id => id.startsWith('LG-') ? id.slice(3) : null;
const barcodeOf = i => i.ext_barcode || i.code;
const arts = () => (S.pos_articles || []).filter(a => a.active).map(a => {
  const i = L.items.find(i => i.id === lagerId(a.id));
  return i ? { ...a, name: i.name, barcode: barcodeOf(i) } : a;
});
const soldFromLager = list => list.filter(l => l.type === 'article' && lagerId(l.id)).map(l => ({ item_id: lagerId(l.id), qty: l.qty, name: l.name }));
const reloadLager = async () => { try { await L.load(); } catch (e) { console.error(e); } render(); };

// ---------- Kundenanzeige ----------
function push(extra = {}) {
  const l = lines();
  F.setDoc(F.doc(db, 'pos_display', 'main'), { state: cart.length ? 'cart' : 'idle', lines: l.map(({ name, qty, price, sum }) => ({ name, qty, price, sum })), discount, total: total(l), payments: [], change: 0, receipt: '', at: now(), ...extra })
    .catch(e => alert('Kundenanzeige: ' + e.message));
}
const changed = () => { push(); render(); };

// ---------- Warenkorb ----------
function add(a) {
  const l = cart.find(x => x.type === 'article' && x.id === a.id);
  if (l) l.qty++; else cart.push({ type: 'article', id: a.id, name: a.name, qty: 1, price: a.price, vat: a.vat });
  changed();
}
const openFines = () => (S.payments || []).filter(p => p.status === 'Offen').map(p => by('violations', p.id)).filter(v => v && v.amount > 0);
const objected = id => (S.objections || []).some(o => o.violationId === id && ['Offen', 'In Prüfung'].includes(o.status));
function addFine(v) {
  if (cart.some(l => l.id === v.id)) return;
  if (objected(v.id) && !confirm('Zu diesem Verstoß läuft ein Einspruch. Trotzdem kassieren?')) return;
  cart.push({ type: 'fine', id: v.id, name: 'Vertragsstrafe ' + v.id, qty: 1, price: Math.round(v.amount * 100), vat: 0 });
  view = 'Kasse'; changed();
}
function scan(code) {
  const a = arts().find(x => x.barcode === code);
  const i = !a && L.items.find(x => barcodeOf(x) === code);
  if (i) { search = ''; return admin() ? priceLager(i) : alert(i.name + ' hat noch keinen Preis.'); }
  if (a) { search = ''; return add(a); }
  const v = openFines().find(x => [x.id, x.paymentNo].includes(code.toUpperCase()));
  if (v) { search = ''; return addFine(v); }
  search = code; render();
}

// ---------- Bezahlen ----------
// Zeigt den Kauf auf iPad 2 und wartet auf die Unterschrift.
function askSignature(extra) {
  const signId = crypto.randomUUID();
  push({ ...extra, state: 'sign', signId });
  return new Promise(resolve => {
    const d = document.createElement('dialog'); let stop;
    d.innerHTML = '<h2>Warte auf Unterschrift</h2><p>Der Kunde unterschreibt jetzt auf der Anzeige.</p><button class="sec">Abbrechen</button>';
    document.body.append(d); d.showModal();
    const end = sig => { stop?.(); d.onclose = null; d.close(); d.remove(); if (!sig) push(); resolve(sig); };
    d.querySelector('button').onclick = () => end(null); d.onclose = () => end(null);
    stop = F.onSnapshot(F.doc(db, 'pos_display', 'main'), s => { const x = s.data(); if (x?.signatureFor === signId) end(x.signature); });
  });
}
async function pay() {
  const sum = total(lines()), sold = soldFromLager(cart);
  if (sold.length) await L.precheck(sold);
  const signature = cart.some(l => l.type === 'article') ? await askSignature() : '';
  if (signature === null) return;
  form('Bezahlen: ' + eur(sum), [
    { n: 'voucher', l: 'Gutscheincode (scannen, optional)' },
    { n: 'card', l: 'Betrag per Karte in € (erst am Terminal bestätigen lassen)' },
    { n: 'given', l: 'Bar erhalten in €' }
  ], async v => {
    const res = await checkout(v.voucher.toUpperCase(), v.card ? cents(v.card) : 0, v.given ? cents(v.given) : 0, signature);
    cart = []; discount = 0; render(); done(res);
  }, 'Verkauf abschließen');
}
async function checkout(code, card, given, signature) {
  const l = lines(), sum = total(l), saleRef = 'BON-' + today().slice(0, 4), receiptId = crypto.randomUUID();
  if (!l.length) throw Error('Warenkorb ist leer.');
  const sold = l.filter(x => x.type === 'voucherSale').map(x => ({ code: x.id, value: x.price }));
  const lager = soldFromLager(l).length ? { requestId: crypto.randomUUID(), status: 'offen' } : null;
  const res = await F.runTransaction(db, async t => {
    // Erst alles lesen, dann schreiben (Firestore-Vorgabe).
    const counter = await t.get(F.doc(db, 'counters', saleRef));
    const stock = [];
    for (const x of l.filter(x => x.type === 'article')) {
      const ref = F.doc(db, 'pos_articles', x.id), s = await t.get(ref);
      if (s.exists() && s.data().stock !== null) {
        if (s.data().stock < x.qty) throw Error('Bestand reicht nicht: ' + x.name);
        stock.push([ref, s.data().stock - x.qty]);
      }
    }
    const fines = l.filter(x => x.type === 'fine').map(x => F.doc(db, 'payments', x.id));
    for (const ref of fines) { const s = await t.get(ref); if (!s.exists() || s.data().status !== 'Offen') throw Error('Strafe ist nicht mehr offen: ' + ref.id); }
    let voucher = null;
    if (code) { const s = await t.get(F.doc(db, 'pos_vouchers', code)); if (!s.exists()) throw Error('Gutschein nicht gefunden.'); voucher = { code, rest: s.data().rest }; }
    const { payments, change } = split(sum, { voucher, card, given });
    const n = counter.exists() ? counter.data().n + 1 : 1, no = saleRef + '-' + String(n).padStart(6, '0');
    const base = { day: today(), createdAt: now(), discount, total: sum, change };
    t.set(F.doc(db, 'counters', saleRef), { n });
    t.set(F.doc(db, 'pos_sales', no), { ...base, lines: l, payments, receiptId, createdBy: me.no, staffName: me.name, cancelled: false, signature, lager });
    t.set(F.doc(db, 'pos_receipts', receiptId), { ...base, no, lines: l.map(({ name, qty, price, sum, vat }) => ({ name, qty, price, sum, vat })), payments: payments.map(({ method, amount }) => ({ method, amount })), cancelled: false });
    stock.forEach(([ref, s]) => t.update(ref, { stock: s }));
    fines.forEach(ref => t.update(ref, { status: 'Bezahlt', changedBy: me.no, changedAt: now() }));
    if (voucher) t.update(F.doc(db, 'pos_vouchers', code), { rest: voucher.rest - payments[0].amount });
    sold.forEach(g => t.set(F.doc(db, 'pos_vouchers', g.code), { value: g.value, rest: g.value, createdAt: now(), createdBy: me.no, sale: no }));
    return { no, payments, change, sum, lines: l, discount };
  });
  push({ state: 'done', lines: res.lines.map(({ name, qty, price, sum }) => ({ name, qty, price, sum })), total: sum, discount: res.discount, payments: res.payments.map(({ method, amount }) => ({ method, amount })), change: res.change, receipt: belegUrl(receiptId) });
  audit('Verkauf', res.no, eur(sum));
  let lagerInfo = '';
  if (lager) {
    try { lagerInfo = 'Lager gebucht: ' + await bookLager({ id: res.no, lines: l, signature, lager }); }
    catch (e) { lagerInfo = 'ACHTUNG: Lager NICHT gebucht (' + e.message + '). Unter „Berichte“ nachbuchen.'; }
  }
  return { ...res, receiptId, sold, lagerInfo };
}
function done(r) {
  const d = document.createElement('dialog');
  d.innerHTML = `<h2>Bezahlt: ${eur(r.sum)}</h2><p class="change">Rückgeld: <b>${eur(r.change)}</b></p><p>${r.no}<br>${esc(r.lagerInfo)}</p>
    <a class="btn" target="_blank" href="${belegUrl(r.receiptId)}">Beleg öffnen / drucken</a>
    ${r.sold.map(g => `<button data-g="${g.code}">Gutschein ${g.code} drucken</button>`).join('')}<button class="sec" data-x>Nächster Kunde</button>`;
  document.body.append(d); d.showModal();
  d.querySelectorAll('[data-g]').forEach(b => b.onclick = () => window.open('../beleg/?gutschein=' + b.dataset.g + '&wert=' + r.sold.find(g => g.code === b.dataset.g).value));
  d.querySelector('[data-x]').onclick = () => d.close(); d.onclose = () => { d.remove(); push(); };
}

// ---------- Lagerbuchung ----------
async function bookLager(sale) {
  const x = sale.lager, back = x.status === 'rueck-offen';
  const b = back
    ? await L.bookBack(x.backRequestId, x.id, x.backSignature, `Storno Kasse: Rückbuchung zu ${x.number} (Bon ${sale.id}), Rückgabe durch den Customer (Kunde 1).`)
    : await L.bookOut(x.requestId, soldFromLager(sale.lines), sale.signature, `Verkauf über die Kasse an den Customer (Kunde 1). Bon ${sale.id}.`);
  await F.updateDoc(F.doc(db, 'pos_sales', sale.id), { lager: back ? { ...x, status: 'zurueck', backNumber: b.number } : { ...x, status: 'gebucht', id: b.id, number: b.number } });
  reloadLager();
  return b.number;
}

// ---------- Storno ----------
async function cancel(sale) {
  if (sale.lager && sale.lager.status !== 'gebucht') throw Error('Erst das Lager nachbuchen, dann stornieren.');
  if (!confirm('Verkauf ' + sale.id + ' wirklich stornieren? Geld bitte zurückgeben.')) return;
  let lager = null;
  if (sale.lager) {
    await L.load(); if (!L.online) throw Error('Lager ist nicht verbunden (Reiter „Artikel“).');
    const backSignature = await askSignature({ title: 'Rückgabe bitte unterschreiben', lines: sale.lines.map(({ name, qty, price, sum }) => ({ name, qty, price, sum })), total: sale.total, discount: sale.discount });
    if (!backSignature) return;
    lager = { ...sale.lager, status: 'rueck-offen', backRequestId: crypto.randomUUID(), backSignature };
  }
  await F.runTransaction(db, async t => {
    const saleDoc = F.doc(db, 'pos_sales', sale.id), s = (await t.get(saleDoc)).data();
    if (s.cancelled) throw Error('Bereits storniert.');
    const stock = [], vouchers = [];
    for (const x of s.lines) {
      if (x.type === 'article') { const ref = F.doc(db, 'pos_articles', x.id), a = await t.get(ref); if (a.exists() && a.data().stock !== null) stock.push([ref, a.data().stock + x.qty]); }
      if (x.type === 'voucherSale') { const ref = F.doc(db, 'pos_vouchers', x.id), g = await t.get(ref); if (g.data().rest !== g.data().value) throw Error('Verkaufter Gutschein wurde schon benutzt.'); vouchers.push([ref, 0]); }
    }
    for (const p of s.payments.filter(p => p.voucher)) { const ref = F.doc(db, 'pos_vouchers', p.voucher), g = await t.get(ref); vouchers.push([ref, g.data().rest + p.amount]); }
    t.update(saleDoc, { cancelled: true, cancelledAt: now(), cancelledBy: me.no, ...(lager && { lager }) });
    t.update(F.doc(db, 'pos_receipts', s.receiptId), { cancelled: true });
    stock.forEach(([ref, n]) => t.update(ref, { stock: n }));
    vouchers.forEach(([ref, rest]) => t.update(ref, { rest }));
    s.lines.filter(x => x.type === 'fine').forEach(x => t.update(F.doc(db, 'payments', x.id), { status: 'Offen', changedBy: me.no, changedAt: now() }));
  });
  audit('Storno', sale.id);
  push();
  if (lager) try { await bookLager({ ...sale, lager }); } catch (e) { alert('Storniert, aber Lager noch nicht zurückgebucht: ' + e.message); }
}

// ---------- Artikel und Gutscheine ----------
function editArticle(a) {
  form(a ? 'Artikel bearbeiten' : 'Neuer Artikel', [
    { n: 'name', l: 'Name', v: a?.name, req: 1 }, { n: 'price', l: 'Bruttopreis in €', v: a ? (a.price / 100).toFixed(2) : '', req: 1 },
    { n: 'vat', l: 'Umsatzsteuer %', t: 'select', o: ['19', '7', '0'], v: String(a?.vat ?? 19) }, { n: 'category', l: 'Kategorie', v: a?.category || 'Allgemein', req: 1 },
    { n: 'barcode', l: 'Barcode (scannen)', v: a?.barcode }, { n: 'stock', l: 'Bestand (leer = nicht führen)', v: a?.stock ?? '' }, { n: 'min', l: 'Mindestbestand', v: a?.min ?? 0 },
    { n: 'fav', l: 'Schnellwahl', t: 'select', o: ['Nein', 'Ja'], v: a?.fav ? 'Ja' : 'Nein' }
  ], async v => {
    const d = { name: v.name, price: cents(v.price), vat: +v.vat, category: v.category, barcode: v.barcode, stock: v.stock === '' ? null : parseInt(v.stock, 10), min: parseInt(v.min, 10) || 0, fav: v.fav === 'Ja', active: true };
    if (!(d.price >= 0) || Number.isNaN(d.stock)) throw Error('Preis oder Bestand ist keine Zahl.');
    if (a) await update('pos_articles', a.id, d); else await create('pos_articles', await nextNo('AR'), d);
  });
}
function priceLager(i) {
  const a = (S.pos_articles || []).find(a => a.id === 'LG-' + i.id);
  form('Preis: ' + i.name, [
    { n: 'price', l: 'Bruttopreis in €', v: a ? (a.price / 100).toFixed(2) : '', req: 1 },
    { n: 'vat', l: 'Umsatzsteuer %', t: 'select', o: ['19', '7', '0'], v: String(a?.vat ?? 19) },
    { n: 'fav', l: 'Schnellwahl', t: 'select', o: ['Nein', 'Ja'], v: a?.fav ? 'Ja' : 'Nein' }
  ], async v => {
    const d = { name: i.name, price: cents(v.price), vat: +v.vat, category: i.category || 'Lager', barcode: barcodeOf(i), stock: null, min: 0, fav: v.fav === 'Ja', active: true };
    if (!(d.price >= 0)) throw Error('Preis ist keine Zahl.');
    if (a) await update('pos_articles', a.id, d); else await create('pos_articles', 'LG-' + i.id, d);
  });
}
const connectLager = () => form('Lager verbinden', [{ n: 'email', l: 'E-Mail (Anmeldung im Lagersystem)', t: 'email', req: 1 }, { n: 'password', l: 'Passwort', t: 'password', req: 1 }],
  async v => { await L.connect(v.email, v.password); render(); }, 'Verbinden');
function lagerView() {
  if (!L.online) return '<h2>Aus dem Lager</h2>' + btn('Lager verbinden', connectLager);
  return '<h2>Aus dem Lager</h2>' + btn('Neu laden', reloadLager, 'sec') + table(['Artikel', 'Barcode', 'Im Lager', 'Preis', ''], L.items.map(i => {
    const a = arts().find(a => a.id === 'LG-' + i.id);
    return [esc(i.name), esc(barcodeOf(i)), L.available(i.id), a ? eur(a.price) : '<b class="err">fehlt</b>', admin() ? btn('Preis setzen', () => priceLager(i)) : ''];
  }));
}
const sellVoucher = () => form('Gutschein verkaufen', [{ n: 'value', l: 'Wert in €', req: 1 }], async v => {
  const c = cents(v.value); if (!(c > 0)) throw Error('Wert ungültig.');
  cart.push({ type: 'voucherSale', id: 'GS-' + rnd(10), name: 'Gutschein', qty: 1, price: c, vat: 0 }); view = 'Kasse'; changed();
}, 'In den Warenkorb');

// ---------- Berichte ----------
async function loadReport(from, to) {
  range = { from, to };
  const s = await F.getDocs(F.query(F.collection(db, 'pos_sales'), F.where('day', '>=', from), F.where('day', '<=', to)));
  report = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.id.localeCompare(a.id)); render();
}
const sums = (list, key, val) => list.reduce((m, x) => (m[key(x)] = (m[key(x)] || 0) + val(x), m), {});
function csv() {
  const cell = v => '"' + String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""') + '"';
  const rows = [['Bon', 'Datum', 'Mitarbeiter', 'Position', 'Menge', 'Betrag', 'USt', 'Zahlung', 'Storniert'],
    ...report.flatMap(s => s.lines.map(l => [s.id, de(s.createdAt), s.createdBy, l.name, l.qty, (l.sum / 100).toFixed(2).replace('.', ','), l.vat, s.payments.map(p => p.method + ' ' + (p.amount / 100).toFixed(2).replace('.', ',')).join(' + '), s.cancelled ? 'ja' : 'nein']))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = `Kasse_${range.from}_${range.to}.csv`; a.click();
}
async function cashCount() {
  const s = await F.getDocs(F.query(F.collection(db, 'pos_sales'), F.where('day', '==', today())));
  const cash = s.docs.map(d => d.data()).filter(x => !x.cancelled).flatMap(x => x.payments).filter(p => p.method === 'Bar').reduce((a, p) => a + p.amount, 0);
  form('Kassensturz ' + de(today()), [{ n: 'float', l: 'Wechselgeld zu Tagesbeginn in €', req: 1 }, { n: 'ist', l: 'Gezähltes Bargeld in €', req: 1 }], async v => {
    const float = cents(v.float), ist = cents(v.ist); if (Number.isNaN(float + ist)) throw Error('Bitte Zahlen eingeben.');
    const soll = float + cash;
    await create('pos_cash', await nextNo('KS'), { day: today(), float, soll, ist, diff: ist - soll });
    alert(`Soll: ${eur(soll)}\nIst: ${eur(ist)}\nDifferenz: ${eur(ist - soll)}`);
  });
}

// ---------- Ansichten ----------
const views = {
  Kasse() {
    const all = arts(), cats = ['Favoriten', 'Alle', ...new Set(all.map(a => a.category))];
    const q = search.toLowerCase(), shown = all.filter(a => q ? (a.name + ' ' + a.barcode).toLowerCase().includes(q) : cat === 'Alle' || (cat === 'Favoriten' ? a.fav : a.category === cat));
    const l = lines();
    return `<div class="pos"><section><input id="scan" placeholder="Barcode scannen oder suchen, dann Enter" value="${esc(search)}">
      <div>${cats.map(c => btn(esc(c), () => { cat = c; search = ''; render(); }, c === cat ? '' : 'sec')).join('')}</div>
      <div class="tiles">${shown.map(a => btn(`${esc(a.name)}<small>${eur(a.price)}${lagerId(a.id) ? (L.online ? ' · Lager: ' + L.available(lagerId(a.id)) : ' · Lager nicht verbunden') : a.stock !== null && a.stock <= a.min ? ' · nur ' + a.stock : ''}</small>`, () => add(a), 'tile')).join('') || '<p>Keine Artikel. Unter „Artikel“ anlegen.</p>'}</div></section>
      <aside class="card"><h2>Warenkorb</h2>${l.map((x, i) => `<div class="line"><span>${esc(x.name)}<small>${eur(x.price)}</small></span>
        <span>${x.type === 'article' ? btn('−', () => { if (--cart[i].qty < 1) cart.splice(i, 1); changed(); }, 'sec') + ' ' + x.qty + ' ' + btn('+', () => { cart[i].qty++; changed(); }, 'sec') : btn('✕', () => { cart.splice(i, 1); changed(); }, 'sec')}</span><b>${eur(x.sum)}</b></div>`).join('') || '<p>Leer</p>'}
      <p>Rabatt: ${[0, 5, 10, 20].map(p => btn(p + ' %', () => { discount = p; changed(); }, p === discount ? '' : 'sec')).join('')}</p>
      <p class="total">${eur(total(l))}</p>${l.length ? btn('Bezahlen', pay, 'big') + btn('Warenkorb leeren', () => { cart = []; discount = 0; changed(); }, 'bad') : ''}</aside></div>`;
  },
  Strafen: () => table(['Verstoß', 'Person', 'Grund', 'Betrag', ''], openFines().map(v => [esc(v.id) + '<br>' + de(v.createdAt), esc(personName(v.personId)), esc(v.code + ' – ' + v.title) + (objected(v.id) ? '<br><b class="err">Einspruch läuft</b>' : ''), eur(Math.round(v.amount * 100)), btn('Kassieren', () => addFine(v))])),
  Artikel: () => (admin() ? btn('+ Neuer Artikel', () => editArticle()) : '') + table(['Name', 'Kategorie', 'Preis', 'Barcode', 'Bestand', ''], arts().filter(a => !lagerId(a.id)).map(a => [esc(a.name), esc(a.category), eur(a.price), esc(a.barcode), a.stock === null ? '–' : a.stock <= a.min ? `<b class="err">${a.stock}</b>` : a.stock,
    admin() ? btn('Bearbeiten', () => editArticle(a), 'sec') + btn('Löschen', async () => { if (confirm(a.name + ' löschen?')) await update('pos_articles', a.id, { active: false }); }, 'bad') : ''])) + lagerView(),
  Gutscheine: () => btn('Gutschein verkaufen', sellVoucher) + table(['Code', 'Wert', 'Restguthaben', 'Ausgestellt', ''], (S.pos_vouchers || []).map(g => [g.id, eur(g.value), eur(g.rest), de(g.createdAt), btn('Drucken', () => window.open('../beleg/?gutschein=' + g.id + '&wert=' + g.value), 'sec')])),
  Berichte() {
    const d = today(), monday = new Date(); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const head = `<div class="noprint">${[['Heute', d], ['Woche', monday.toLocaleDateString('sv-SE')], ['Monat', d.slice(0, 7) + '-01'], ['Jahr', d.slice(0, 4) + '-01-01']].map(([n, from]) => btn(n, () => loadReport(from, d))).join('')}
      ${btn('Kassensturz', cashCount, 'sec')}${report ? btn('CSV', csv, 'sec') + btn('Drucken / PDF', () => print(), 'sec') : ''}</div>`;
    if (!report) return head + '<p>Zeitraum wählen.</p>';
    const ok = report.filter(s => !s.cancelled), all = ok.flatMap(s => s.lines), money = m => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [esc(k), eur(v)]);
    return head + `<img class="printlogo" src="../img/logo.png" alt="Logo"><h2>Bericht ${de(range.from)} – ${de(range.to)}</h2>
      <div class="grid">${[['Umsatz', eur(total(all))], ['Verkäufe', ok.length], ['Stornos', report.length - ok.length]].map(([n, v]) => `<div class="card stat">${n}<b>${v}</b></div>`).join('')}</div>
      <h3>Zahlungsarten</h3>${table(['Art', 'Betrag'], money(sums(ok.flatMap(s => s.payments), p => p.method, p => p.amount)))}
      <h3>Umsatzsteuer</h3>${table(['Satz', 'Netto', 'Steuer', 'Brutto'], vatSummary(all).map(v => [v.vat + ' %', eur(v.net), eur(v.tax), eur(v.gross)]))}
      <h3>Mitarbeiter</h3>${table(['Name', 'Umsatz'], money(sums(ok, s => s.staffName, s => s.total)))}
      <h3>Artikel nach Menge</h3>${table(['Artikel', 'Menge'], Object.entries(sums(all.filter(l => l.type === 'article'), l => l.name, l => l.qty)).sort((a, b) => b[1] - a[1]).map(([k, v]) => [esc(k), v]))}
      <h3>Verkäufe</h3>${table(['Bon', 'Zeit', 'Betrag', 'Lager', ''], report.map(s => [s.id + (s.cancelled ? ' <b class="err">storniert</b>' : ''), de(s.createdAt), eur(s.total), !s.lager ? '–' : ['offen', 'rueck-offen'].includes(s.lager.status) && !(s.cancelled && s.lager.status === 'offen') ? btn('Nachbuchen', async () => { await bookLager(s); await loadReport(range.from, range.to); }, 'bad noprint') : esc(s.lager.backNumber || s.lager.number || '–'), `<a class="btn sec noprint" target="_blank" href="${belegUrl(s.receiptId)}">Beleg</a>` + (admin() && !s.cancelled ? btn('Storno', async () => { await cancel(s); await loadReport(range.from, range.to); }, 'bad noprint') : '')]))}`;
  }
};
function render() {
  actions = [];
  const typing = document.activeElement?.id === 'scan', body = views[view](), n = openFines().length;
  $('#app').innerHTML = `<header class="noprint">${Object.keys(views).map(v => btn(v + (v === 'Strafen' && n ? ` <em>${n}</em>` : ''), () => { view = v; render(); }, v === view ? 'on' : '')).join('')}<span>${esc(me.name)}</span>${btn('Abmelden', async () => { cart = []; push(); await logout(); }, 'sec')}</header><main>${body}</main>`;
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { try { await actions[b.dataset.a](); } catch (e) { alert('Fehler: ' + e.message); } });
  const s = $('#scan');
  if (s) {
    s.oninput = () => search = s.value;
    s.onkeydown = e => { if (e.key === 'Enter') { const code = s.value.trim(); if (code) scan(code); else { search = ''; render(); } $('#scan')?.focus(); } };
    if (typing) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
}

login('Kasse – Anmeldung (Ausweisnummer scannen oder tippen)', async () => {
  await watch(['pos_articles', 'pos_vouchers', 'payments', 'violations', 'persons', 'objections'], S, () => { if (S.objections) render(); });
  push(); render(); reloadLager();
  setInterval(() => { if (!document.querySelector('dialog')) reloadLager(); }, 60000);
});
