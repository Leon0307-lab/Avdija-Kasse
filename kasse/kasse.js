import { sigPad, $, esc, de, today, now, login, logout, me, db, F, watch, nextNo, create, update, audit, form, confirmPin, confirmFields } from '../js/core.js';
import { cents, eur, priced, total, split, vatSummary, DENOMS, cashState, lastDigits, bonCodeOf, codeOfNo, noOfCode } from './logic.js';
import * as L from './lager.js';
import * as E from './etiketten.js';
import { logoBg } from '../js/logobg.js';
import { belegPdf, gutscheinPdf } from '../js/belegpdf.js';
import { showPdf, logoJpeg } from '../js/pdfout.js';
import { noteSvg, checklist, MARKER_NAMES } from './geldschein.js';

const FINE_TEXT = 'Ich bestätige die Angaben und versuche, den Fehler in Zukunft zu vermeiden. Ich akzeptiere, dass bei Wiederholungen die Strafe höher ausfallen kann als im Katalog.';
const S = {}; let view = 'Kasse', cart = [], discount = 0, discountBy = null, fineApproval = null, pad = '', search = '', cat = 'Alle', actions = [], range = null, report = null;
const admin = () => me.role === 'admin';
const btn = (label, fn, cls = '') => `<button class="${cls}" data-a="${actions.push(fn) - 1}">${label}</button>`;
const table = (head, rows) => `<div class="card scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">Keine Einträge.</td></tr>`}</table></div>`;
const diag = () => S._err?.length ? `<p class="err"><b>Kein Zugriff auf:</b> ${esc(S._err.join(', '))}. Die Firestore-Regeln im Projekt visitor-control-26b9d prüfen und neu veröffentlichen.</p>` : '';
const by = (col, id) => (S[col] || []).find(x => x.id === id);
const personName = id => { const p = by('persons', id); return p ? p.first + ' ' + p.last : id; };
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const belegUrl = id => new URL('../beleg/?id=' + id, location.href).href;
const lines = () => priced(cart, discount);
// Bon-Barcode: 9 Ziffern, beginnt mit 2, aus dem Jahreszähler abgeleitet (eindeutig, aber nicht fortlaufend ablesbar). Gutschein: beginnt mit 7, zufällig.
const bonCode = n => bonCodeOf(today().slice(2, 4), n);
const newVoucher = () => '7' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b % 10).join('');
let presetVoucher = '';
const receiptData = s => ({ no: s.no || s.id, code: s.code || codeOfNo(s.no || s.id), createdAt: s.createdAt, discount: s.discount, total: s.total, payments: s.payments || [], change: s.change || 0, cancelled: !!s.cancelled, aborted: !!s.aborted, abortReason: s.abortReason || '',
  lines: (s.lines || []).map(l => ({ name: l.name, qty: l.qty, price: l.price, sum: l.sum, vat: l.vat, art: l.type === 'voucherSale' ? '' : l.id })) });
async function belegAsPdf(s) {
  try { const r = receiptData(s); showPdf(belegPdf(r, await logoJpeg().catch(() => null)), 'Beleg ' + r.no + '.pdf'); } catch (e) { alert('PDF konnte nicht erstellt werden: ' + e.message); }
}
async function gutscheinAsPdf(g) {
  try { showPdf(gutscheinPdf(g, await logoJpeg().catch(() => null)), 'Gutschein ' + g.code + '.pdf'); } catch (e) { alert('PDF konnte nicht erstellt werden: ' + e.message); }
}
// Ermäßigung auf Strafen: nur Admin, mit Ursache, Begründung, Unterschrift und PIN. Gilt 10 Minuten und nur für genau diesen Warenkorb.
const fineKey = () => discount + '|' + cart.filter(l => l.type === 'fine').map(l => l.id).sort().join(',');
const needsFineApproval = () => discount > 0 && cart.some(l => l.type === 'fine');
const approvalOk = () => !!fineApproval && fineApproval.key === fineKey() && Date.now() - new Date(fineApproval.at) < 10 * 60e3;
const CAUSES = ['Kulanz', 'Einspruch stattgegeben', 'Irrtum bei der Erfassung', 'Härtefall', 'Sonstiges'];
function fineDialog() {
  const ids = cart.filter(l => l.type === 'fine').map(l => l.id), pct = discount;
  form(`Strafen-Ermäßigung ${pct} % freigeben (${ids.join(', ')})`, [
    { n: 'cause', l: 'Ursache', t: 'select', o: CAUSES, v: CAUSES[0] },
    { n: 'text', l: 'Begründung (mindestens 10 Zeichen)', t: 'area', req: 1 },
    ...confirmFields()
  ], async v => {
    if (!admin()) throw Error('Ermäßigung auf Strafen darf nur ein Admin freigeben.');
    if (v.text.length < 10) throw Error('Die Begründung ist zu kurz.');
    if (discount !== pct) throw Error('Der Rabatt wurde währenddessen geändert. Bitte neu starten.');
    const c = await confirmPin(v);
    fineApproval = { key: fineKey(), percent: pct, fines: ids, cause: v.cause, text: v.text, by: me.no, byName: me.name, sig: c.staffSig, at: now() };
    audit('Strafen-Ermäßigung freigegeben', ids.join(','), pct + ' % · ' + v.cause);
    render();
  }, 'Freigeben');
}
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
  const l = lines(), gross = l.reduce((s, x) => s + x.price * x.qty, 0);
  F.setDoc(F.doc(db, 'pos_display', 'main'), { state: cart.length ? 'cart' : 'idle', lines: l.map(({ name, qty, price, sum }) => ({ name, qty, price, sum })), discount, gross, saving: gross - total(l), total: total(l), payments: [], change: 0, receipt: '', at: now(), ...extra })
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
  const a = arts().find(x => x.barcode === code || x.id === code.toUpperCase());
  const i = !a && L.items.find(x => barcodeOf(x) === code);
  if (i) { search = ''; return admin() ? priceLager(i) : alert(i.name + ' hat noch keinen Preis.'); }
  if (a) { search = ''; return add(a); }
  const v = openFines().find(x => [x.id, x.paymentNo].includes(code.toUpperCase()));
  if (v) { search = ''; return addFine(v); }
  if (/^2\d{8}$/.test(code)) { search = ''; pad = ''; return stornoByCode(code).catch(e => alert(e.message)); }
  if (/^7\d{8}$/.test(code)) { search = ''; pad = ''; return voucherByCode(code); }
  search = code; render();
}
function voucherByCode(c) {
  const g = by('pos_vouchers', c); if (!g) return alert('Gutschein ' + c + ' nicht gefunden.');
  if (!cart.length) return alert(`Gutschein ${c}: Guthaben ${eur(g.rest)}. Zum Einlösen zuerst Artikel in den Warenkorb legen, dann den Code nochmal scannen.`);
  presetVoucher = c; document.activeElement?.blur(); // Der Scanner sendet Enter: erst danach das Fenster öffnen, sonst drückt der Enter-Rest auf „Abbrechen“.
  setTimeout(() => pay().catch(e => alert(e.message)), 400);
}
async function stornoByCode(c) {
  if (!admin()) throw Error('Beleg erkannt, aber Storno darf nur ein Admin.');
  const q = await F.getDocs(F.query(F.collection(db, 'pos_sales'), F.where('code', '==', c)));
  let sale = q.empty ? null : { id: q.docs[0].id, ...q.docs[0].data() };
  if (!sale) { // ältere Belege ohne gespeicherten Code: Belegnummer aus dem Code zurückrechnen
    const d = await F.getDoc(F.doc(db, 'pos_sales', noOfCode(c)));
    if (d.exists() && codeOfNo(d.id) === c) sale = { id: d.id, ...d.data() };
  }
  if (!sale) throw Error('Kein Verkauf mit dem Code ' + c + ' gefunden.');
  if (sale.aborted) throw Error(`${sale.id} war ein abgebrochener Verkauf (${sale.abortReason}), da gibt es nichts zu stornieren.`);
  if (sale.cancelled) throw Error(`Verkauf ${sale.id} wurde schon storniert (${de(sale.cancelledAt)}).`);
  await cancel(sale); if (report) await loadReport(range.from, range.to);
}

// ---------- Bezahlen ----------
// Zeigt den Kauf auf iPad 2 und wartet auf die Unterschrift. Bei Strafen (check) steht die Unterschriftsprobe daneben,
// und erst nach „Stimmt überein“ geht es weiter.
let sigCheck = null;
function askSignature(extra, check = null) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'signwait'; let stop, signId;
    const fig = (cap, body, cls = '') => `<figure class="${cls}"><figcaption>${cap}</figcaption>${body}</figure>`;
    d.innerHTML = `<div class="logobg"></div><div class="swin"><h2>Unterschrift läuft<span class="dots"><i>.</i><i>.</i><i>.</i></span></h2>
      <p class="muted">Die Person unterschreibt jetzt auf der Anzeige.${check ? ' Vergleiche die Unterschrift mit der Probe.' : ''}</p>
      <div class="swgrid">${(check?.people || []).map(p => fig(`Unterschriftsprobe: ${esc(p.name)}${p.source ? ' <small>(' + esc(p.source) + ')</small>' : ''}`, p.imgs.length ? p.imgs.map(i => `<img class="sample" src="${esc(i)}" alt="Unterschriftsprobe">`).join('') : '<div class="none">Keine Probe gefunden</div>')).join('')}
        ${fig('Neue Unterschrift (live)', '<img class="sample live" alt="" hidden><div class="none wait">Warte auf Unterschrift …</div>', 'liveFig')}</div>
      ${extra?.statement ? `<p class="muted stm">${esc(extra.statement)}</p>` : ''}<p class="err"></p>
      <div class="swbtns"><button class="ok" data-ok hidden>✔ Stimmt überein, freigeben</button><button class="sec" data-again hidden>Neu unterschreiben lassen</button><button class="bad" data-x>Abbrechen</button></div></div>`;
    document.body.append(d); d.showModal(); logoBg(d.querySelector('.logobg'), '../img/logo.png');
    const q = s => d.querySelector(s), end = sig => { stop?.(); d.onclose = null; d.close(); d.remove(); if (!sig) push(); resolve(sig); };
    const show = g => { const im = q('.live'), w = q('.wait'); im.hidden = !g; w.hidden = !!g; if (g) im.src = g; };
    const start = () => {
      signId = crypto.randomUUID(); stop?.(); push({ ...extra, state: 'sign', signId });
      q('[data-ok]').hidden = q('[data-again]').hidden = true; show(null); q('h2').classList.remove('fin');
      stop = F.onSnapshot(F.doc(db, 'pos_display', 'main'), s => {
        const x = s.data(); if (!x) return;
        if (x.signatureFor === signId) {
          show(x.signature); stop?.();
          if (!check) return end(x.signature);
          q('h2').classList.add('fin'); q('[data-ok]').hidden = q('[data-again]').hidden = false;
          q('[data-ok]').onclick = () => {
            sigCheck = { ok: true, by: me.no, byName: me.name || '', at: now(), persons: check.people.map(p => ({ id: p.id, sample: p.imgs.length > 0 })) };
            audit('Unterschrift geprüft', check.people.map(p => p.id).join(','), check.people.every(p => p.imgs.length) ? 'Probe stimmt überein' : 'ohne Probe freigegeben'); end(x.signature);
          };
        } else if (x.signature) show(x.signature);
      });
    };
    q('[data-x]').onclick = () => end(null); d.onclose = () => end(null);
    q('[data-again]').onclick = () => { audit('Unterschrift abgelehnt', check?.people.map(p => p.id).join(',') || '', 'neu unterschreiben lassen'); start(); };
    start();
  });
}
// Unterschriftsproben der Personen zu den Strafen: erst Proben (nur Admin), sonst Unterschrift aus dem Ausweisantrag.
async function loadSamples(ids) {
  const out = [];
  for (const id of ids) {
    const p = by('persons', id), name = p ? `${p.first || ''} ${p.last || ''}`.trim() : id, get = async col => {
      try { const s = await F.getDocs(F.query(F.collection(db, col), F.where('personId', '==', id))); return s.docs.map(d => d.data()).filter(x => x.sig).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 2).map(x => x.sig); } catch { return []; }
    };
    let imgs = await get('signatureSamples'), source = 'Unterschriftenprobe';
    if (!imgs.length) { imgs = await get('applications'); source = 'aus dem Ausweisantrag'; }
    out.push({ id, name, imgs, source: imgs.length ? source : '' });
  }
  return out;
}
function payDialog(sum, signature) {
  return new Promise(resolve => {
    let method = 'Bar', given = 0, taps = [], busy = false;
    const d = document.createElement('dialog'); d.className = 'pay';
    d.innerHTML = `<h2>Bezahlen: ${eur(sum)}</h2>
      <label>Gutscheincode (scannen oder tippen, optional)</label><input id="pv" autocomplete="off" autocapitalize="characters"><p id="pvi" class="muted"></p>
      <div class="seg">${[['Bar', 'Bar'], ['Karte', 'Karte'], ['Gemischt', 'Bar + Karte']].map(([m, t]) => `<button type="button" data-m="${m}">${t}</button>`).join('')}</div>
      <div id="pcard" hidden><label>Betrag per Karte in € (erst am Terminal bestätigen lassen)</label><input id="pc" inputmode="decimal" autocomplete="off"></div>
      <div id="pdyn"></div><p class="err"></p><button class="big" id="pok">Verkauf abschließen</button><button class="sec" id="px">Abbrechen</button>`;
    document.body.append(d); d.showModal();
    const q = s => d.querySelector(s); if (presetVoucher) { q('#pv').value = presetVoucher; presetVoucher = ''; }
    const voucher = () => { const code = q('#pv').value.trim().toUpperCase(); return { code, doc: code ? by('pos_vouchers', code) : null }; };
    const calc = () => { const v = voucher(); return { v, ...cashState(sum, v.doc ? v.doc.rest : 0, method, cents(q('#pc').value || '0'), given) }; };
    const refresh = () => {
      const s = calc(), cash = method !== 'Karte' && s.cashDue > 0;
      d.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('sec', b.dataset.m !== method));
      q('#pcard').hidden = method !== 'Gemischt';
      q('#pvi').textContent = !s.v.code ? '' : s.v.doc ? `Guthaben ${eur(s.v.doc.rest)}, eingelöst: ${eur(s.voucher)}` : 'Gutschein nicht gefunden.';
      q('#pdyn').innerHTML = `<table class="sum">${s.voucher ? `<tr><td>Gutschein</td><td>−${eur(s.voucher)}</td></tr>` : ''}${s.card ? `<tr><td>Karte</td><td>${eur(s.card)}</td></tr>` : ''}
        <tr><td>Bar zu zahlen</td><td><b>${eur(s.cashDue)}</b></td></tr>${cash ? `<tr><td>Erhalten</td><td><b>${eur(s.received)}</b></td></tr>` : ''}</table>
        ${cash ? `<div class="${s.missing ? 'missing' : 'change'}">${s.missing ? 'Es fehlen ' + eur(s.missing) : 'Rückgeld ' + eur(s.change)}</div>
        <div class="notes">${DENOMS.filter(x => x[2] === 'note').map(([c, t]) => `<button type="button" class="notebtn" data-d="${c}">${noteSvg(c)}<span>${t}</span></button>`).join('')}</div>
        <div class="money">${DENOMS.filter(x => x[2] === 'coin').map(([c, t]) => `<button type="button" class="coin" data-d="${c}">${t}</button>`).join('')}</div>
        ${taps.length ? `<p class="muted taps">Erhalten: ${taps.map(c => c >= 100 ? c / 100 + ' €' : c + ' ct').join(' + ')}</p>` : ''}
        <div><button type="button" class="sec" data-fit>Passend</button><button type="button" class="sec" data-undo>Letzte zurück</button><button type="button" class="bad" data-zero>Zurücksetzen</button></div>` : ''}`;
      push({ pay: { method: method === 'Gemischt' ? 'Bar + Karte' : method, voucher: s.voucher, card: s.card, cashDue: s.cashDue, received: cash ? s.received : 0, change: cash ? s.change : 0, missing: cash ? s.missing : 0 } });
    };
    d.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.m) method = b.dataset.m;
      else if (b.dataset.d) taps.push(+b.dataset.d);
      else if (b.hasAttribute('data-fit')) taps = greedy(calc().cashDue);
      else if (b.hasAttribute('data-undo')) taps.pop();
      else if (b.hasAttribute('data-zero')) taps = [];
      else return;
      given = taps.reduce((x, c) => x + c, 0); refresh();
    });
    q('#pv').oninput = q('#pc').oninput = refresh;
    const end = r => { d.onclose = null; d.close(); d.remove(); resolve(r); };
    q('#px').onclick = () => end(null); d.onclose = () => end(null);
    q('#pok').onclick = async () => {
      if (busy) return; busy = true; q('#pok').disabled = true; q('.err').textContent = '';
      try {
        const s = calc(); if (s.v.code && !s.v.doc) throw Error('Gutschein nicht gefunden.');
        // Jeder erhaltene Geldschein wird mit der Checkliste geprüft. Falschgeld: Verkauf wird abgebrochen und vermerkt.
        const checks = [], notes = method !== 'Karte' && s.cashDue > 0 ? taps.filter(c => c >= 500) : [];
        for (let i = 0; i < notes.length; i++) {
          const r = await checkNote(notes[i], i + 1, notes.length);
          if (!r) { busy = false; q('#pok').disabled = false; return; }
          if (r.fake) return end(await abortSale({ denom: notes[i], checked: checks.length + '/' + notes.length, checks }));
          checks.push(r);
        }
        end(await checkout(s.v.code, s.card, s.received, signature, checks));
      } catch (e) { q('.err').textContent = e.message; busy = false; q('#pok').disabled = false; }
    };
    refresh();
  });
}
async function pay() {
  if (needsFineApproval()) {
    if (!admin()) throw Error('Rabatt auf Strafen darf nur ein Admin freigeben. Rabatt auf 0 % setzen oder als Admin anmelden.');
    const open = cart.find(l => l.type === 'fine' && objected(l.id));
    if (open) throw Error(`Zu ${open.id} läuft ein Einspruch. Erst in Visitor Control entscheiden, dann ermäßigen.`);
    if (!approvalOk()) return fineDialog();
  }
  const sold = soldFromLager(cart);
  if (sold.length) await L.precheck(sold);
  const hasFine = cart.some(l => l.type === 'fine');
  sigCheck = null;
  const people = hasFine ? await loadSamples([...new Set(cart.filter(l => l.type === 'fine').map(l => by('violations', l.id)?.personId).filter(Boolean))]) : null;
  const signature = hasFine ? await askSignature({ title: 'Bitte lesen und unterschreiben', statement: FINE_TEXT, who: 'der Person' }, { people })
    : cart.some(l => l.type === 'article') ? await askSignature() : '';
  if (signature === null) return;
  const res = await payDialog(total(lines()), signature);
  if (!res) return push();
  cart = []; discount = 0; discountBy = null; fineApproval = null; render(); res.aborted ? abortedDialog(res) : done(res);
}

// Rabatt: bis 20 % frei, darüber nur mit Admin-PIN.
const keysHtml = ks => ks.map(k => `<button type="button" class="${k === 'C' || k === '⌫' ? 'bad' : 'sec'}" data-k="${k}">${k}</button>`).join('');
function discountDialog() {
  let v = '';
  const d = document.createElement('dialog');
  d.innerHTML = `<h2>Rabatt in Prozent</h2><div class="npval" id="dv">0 %</div><div class="np">${keysHtml([1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, '⌫'])}</div>
    <div id="dpin" hidden><label>PIN zur Freigabe (über 20 %, nur Admin)</label><input id="dp" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></div>
    <p class="err"></p><button class="big" id="dok">Übernehmen</button><button class="sec" id="dx">Abbrechen</button>`;
  document.body.append(d); d.showModal();
  const q = s => d.querySelector(s), upd = () => { q('#dv').textContent = (v || '0') + ' %'; q('#dpin').hidden = !(+v > 20); };
  d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; v = (k === 'C' ? '' : k === '⌫' ? v.slice(0, -1) : String(+(v + k))).slice(0, 3); upd(); });
  q('#dx').onclick = () => d.close(); d.onclose = () => d.remove();
  q('#dok').onclick = async () => {
    try {
      const n = +(v || 0); if (!(n >= 0 && n <= 100)) throw Error('Rabatt muss zwischen 0 und 100 % liegen.');
      if (n > 20) {
        if (!admin()) throw Error('Rabatt über 20 % darf nur ein Admin freigeben.');
        await confirmPin({ pin: q('#dp').value, staffSig: null });
        discountBy = me.no; audit('Rabatt über 20 % freigegeben', me.no, n + ' %');
      } else discountBy = null;
      discount = n; d.close(); changed();
    } catch (e) { q('.err').textContent = e.message; }
  };
}

// Ziffernblock: letzte Ziffern des Barcodes eingeben, Treffer antippen.
function padHtml(hits) {
  const key = n => btn(n, () => { pad = (pad + n).slice(0, 9); render(); }, 'sec');
  const code9 = /^[27]\d{8}$/.test(pad) ? pad : '', tail = a => esc(a.barcode.slice(0, -pad.length)) + '<b>' + esc(pad) + '</b>';
  return `<div class="card npbox"><div><div class="npval">${pad ? '… ' + esc(pad) : 'Letzte Ziffern'}</div><div class="np">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(key).join('')}${btn('C', () => { pad = ''; render(); }, 'bad')}${key(0)}${btn('⌫', () => { pad = pad.slice(0, -1); render(); }, 'bad')}</div></div>
    <div class="hits">${code9 ? btn(code9[0] === '2' ? `Beleg ${code9}<small>Storno prüfen (Admin)</small>` : `Gutschein ${code9}<small>einlösen</small>`, () => { pad = ''; scan(code9); }, 'tile big') : ''}${code9 && !hits.length ? '' : pad.length < 2 ? '<p class="muted">Mindestens 2 Ziffern eingeben, zum Beispiel die letzten 3 oder 4.</p>' : hits.length ? hits.map(a => btn(`${esc(a.name)}<small>${tail(a)} · ${eur(a.price)}</small>`, () => { pad = ''; add(a); }, hits.length === 1 ? 'tile big' : 'tile')).join('') : '<p>Kein Artikel mit diesen Endziffern.</p>'}</div></div>`;
}
const greedy = c => { const out = []; for (const [v] of DENOMS) while (c >= v) { out.push(v); c -= v; } return out; };
// Checkliste für einen Geldschein: Rückgabe { denom, items } bei „echt“, { fake: true } bei Verdacht, null bei „Zurück“.
function checkNote(c, i, n) {
  return new Promise(resolve => {
    const groups = checklist(c), req = groups.flatMap(g => g.items).filter(x => x.req !== false), ticked = new Set();
    const d = document.createElement('dialog'); d.className = 'notecheck';
    d.innerHTML = `<h2>Geldschein prüfen: ${c / 100} € <small>Schein ${i} von ${n}</small></h2>
      <div class="ncwrap"><div class="ncnote">${noteSvg(c, { markers: true })}<div class="nclegend">${Object.entries(MARKER_NAMES).map(([k, v]) => `<span><i>${k}</i>${v}</span>`).join('')}</div><p class="muted">Schematische Darstellung. Maßgeblich ist der echte Schein. Checkliste nach Vorlage 50 €, bei anderen Scheinen sinngemäß.</p></div>
      <div class="nclist">${groups.map(g => `<h3>${g.title}</h3>${g.items.map(x => `<button type="button" class="ck" data-i="${x.id}" data-m="${x.m}"><span class="box"></span><span>${x.text}</span></button>`).join('')}`).join('')}</div></div>
      <p class="ncwarn">Bei Auffälligkeiten bitte eine zweite Person hinzuziehen und den Geldschein anhand weiterer Sicherheitsmerkmale überprüfen.</p>
      <div class="ncbtns"><button class="big" id="ncok" disabled>Echt – weiter</button><button class="bad" id="ncfake">Falschgeld / Verdacht: Verkauf abbrechen</button><button class="sec" id="ncx">Zurück</button></div>`;
    document.body.append(d); d.showModal();
    const end = r => { d.onclose = null; d.close(); d.remove(); resolve(r); };
    d.querySelectorAll('.ck').forEach(b => b.onclick = () => {
      const on = !ticked.has(b.dataset.i); on ? ticked.add(b.dataset.i) : ticked.delete(b.dataset.i); b.classList.toggle('on', on);
      d.querySelectorAll('.mk').forEach(g => g.classList.toggle('hot', on && g.dataset.m === b.dataset.m));
      d.querySelector('#ncok').disabled = !req.every(x => ticked.has(x.id));
    });
    d.querySelector('#ncok').onclick = () => end({ denom: c, items: ticked.size });
    d.querySelector('#ncfake').onclick = () => { if (confirm(`Verdacht auf Falschgeld (${c / 100} €)? Der Verkauf wird abgebrochen und mit Beleg vermerkt.`)) end({ fake: true }); };
    d.querySelector('#ncx').onclick = () => end(null); d.onclose = () => end(null);
  });
}
// Abgebrochener Verkauf (Falschgeld-Verdacht): bekommt eine Belegnummer und einen Beleg, zählt aber nicht als Umsatz, bucht nichts ab.
async function abortSale(info) {
  const l = lines(), sum = total(l), saleRef = 'BON-' + today().slice(0, 4), receiptId = crypto.randomUUID(), reason = `Verdacht auf Falschgeld (${info.denom / 100}-€-Schein)`;
  const res = await F.runTransaction(db, async t => {
    const counter = await t.get(F.doc(db, 'counters', saleRef));
    const n = counter.exists() ? counter.data().n + 1 : 1, no = saleRef + '-' + String(n).padStart(6, '0'), base = { day: today(), createdAt: now(), discount, total: sum, change: 0, code: bonCode(n) };
    t.set(F.doc(db, 'counters', saleRef), { n });
    t.set(F.doc(db, 'pos_sales', no), { ...base, lines: l, payments: [], receiptId, createdBy: me.no, staffName: me.name, cancelled: false, aborted: true, abortReason: reason, counterfeit: { denom: info.denom, checked: info.checked } });
    t.set(F.doc(db, 'pos_receipts', receiptId), { ...base, no, lines: l.map(({ name, qty, price, sum, vat, type, id }) => ({ name, qty, price, sum, vat, art: type === 'voucherSale' ? null : id })), payments: [], cancelled: false, aborted: true, abortReason: reason });
    return { no, code: base.code, createdAt: base.createdAt };
  });
  audit('Verkauf abgebrochen', res.no, reason);
  return { ...res, aborted: true, reason, abortReason: reason, total: sum, discount, lines: l, payments: [], change: 0, receiptId };
}
function abortedDialog(r) {
  const d = document.createElement('dialog');
  d.innerHTML = `<h2 class="err">Verkauf abgebrochen</h2><p><b>${esc(r.reason)}</b><br>${esc(r.no)}</p>
    <p>Es wurde nichts verbucht: kein Umsatz, kein Lagerabgang, Strafen bleiben offen. Der Beleg trägt den Vermerk „Verkauf abgebrochen“.</p>
    <p class="muted">Verdächtigen Schein nicht wieder ausgeben, Polizei oder Bundesbank-Filiale informieren.</p>
    <button data-pdf>Beleg als PDF</button><button class="sec" data-x>Schließen</button>`;
  document.body.append(d); d.showModal();
  d.querySelector('[data-pdf]').onclick = () => belegAsPdf(r);
  d.querySelector('[data-x]').onclick = () => d.close(); d.onclose = () => { d.remove(); push(); };
}
async function checkout(code, card, given, signature, cashCheck = []) {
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
    for (const g of sold) if ((await t.get(F.doc(db, 'pos_vouchers', g.code))).exists()) throw Error('Gutscheincode doppelt vergeben, bitte den Gutschein neu in den Warenkorb legen.');
    const { payments, change } = split(sum, { voucher, card, given });
    const n = counter.exists() ? counter.data().n + 1 : 1, no = saleRef + '-' + String(n).padStart(6, '0'), code9 = bonCode(n);
    const base = { day: today(), createdAt: now(), discount, total: sum, change, code: code9 };
    t.set(F.doc(db, 'counters', saleRef), { n });
    t.set(F.doc(db, 'pos_sales', no), { ...base, lines: l, payments, receiptId, createdBy: me.no, staffName: me.name, cancelled: false, cashCheck, signature, statement: l.some(x => x.type === 'fine') ? FINE_TEXT : null, signatureCheck: sigCheck, lager, discountBy: discount > 20 ? discountBy : null, fineApproval: needsFineApproval() ? fineApproval : null });
    t.set(F.doc(db, 'pos_receipts', receiptId), { ...base, no, lines: l.map(({ name, qty, price, sum, vat, type, id }) => ({ name, qty, price, sum, vat, art: type === 'voucherSale' ? null : id })), payments: payments.map(({ method, amount }) => ({ method, amount })), cancelled: false });
    stock.forEach(([ref, s]) => t.update(ref, { stock: s }));
    l.filter(x => x.type === 'fine').forEach(x => t.update(F.doc(db, 'payments', x.id), { status: x.sum === 0 ? 'Erledigt' : 'Bezahlt', changedBy: me.no, changedAt: now(), paidAt: now(), paidAmount: x.sum, discountPercent: discount, discountReason: discount && fineApproval ? fineApproval.cause + ': ' + fineApproval.text : null, discountBy: discount && fineApproval ? fineApproval.by : null, saleNo: no, receiptUrl: belegUrl(receiptId) }));
    if (voucher) t.update(F.doc(db, 'pos_vouchers', code), { rest: voucher.rest - payments[0].amount });
    sold.forEach(g => t.set(F.doc(db, 'pos_vouchers', g.code), { value: g.value, rest: g.value, createdAt: now(), createdBy: me.no, sale: no }));
    return { no, payments, change, sum, lines: l, discount, code: code9, createdAt: base.createdAt };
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
    <p class="muted">Beleg-Code zum Storno: <b>${esc(r.code)}</b></p><button data-pdf>Beleg als PDF</button><a class="btn sec" target="_blank" href="${belegUrl(r.receiptId)}">Beleg-Seite</a>
    ${r.sold.map(g => `<button data-g="${g.code}">Gutschein ${g.code} als PDF</button>`).join('')}<button class="sec" data-x>Nächster Kunde</button>`;
  document.body.append(d); d.showModal();
  d.querySelector('[data-pdf]').onclick = () => belegAsPdf({ ...r, total: r.sum });
  d.querySelectorAll('[data-g]').forEach(b => b.onclick = () => gutscheinAsPdf({ code: b.dataset.g, value: r.sold.find(g => g.code === b.dataset.g).value, createdAt: r.createdAt }));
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
  if (!confirm(`Verkauf ${sale.id} über ${eur(sale.total)} (${sale.lines.length} Position${sale.lines.length === 1 ? '' : 'en'}: ${sale.lines.map(l => l.qty + '× ' + l.name).join(', ')}) wirklich stornieren? Geld bitte zurückgeben.`)) return;
  if (sale.lager) { await L.load(); if (!L.online) throw Error('Lager ist nicht verbunden (Reiter „Artikel“).'); }
  const backSignature = await askSignature({ title: 'Storno bitte bestätigen', statement: 'Ich bestätige die Stornierung dieses Einkaufs und gebe die Ware zurück.', lines: sale.lines.map(({ name, qty, price, sum }) => ({ name, qty, price, sum })), total: sale.total, discount: sale.discount });
  if (!backSignature) return;
  const lager = sale.lager ? { ...sale.lager, status: 'rueck-offen', backRequestId: crypto.randomUUID(), backSignature } : null;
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
    s.lines.filter(x => x.type === 'fine').forEach(x => t.update(F.doc(db, 'payments', x.id), { status: 'Offen', changedBy: me.no, changedAt: now(), paidAt: null, paidAmount: null, discountPercent: null, discountReason: null, discountBy: null, saleNo: null, receiptUrl: null }));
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
  cart.push({ type: 'voucherSale', id: newVoucher(), name: 'Gutschein', qty: 1, price: c, vat: 0 }); view = 'Kasse'; changed();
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


// ---------- Etiketten (A4-Bogen) ----------
const labStore = (() => { try { return JSON.parse(localStorage.getItem('avdija-etiketten') || '{}'); } catch { return {}; } })();
const lab = { qty: {}, start: 0, page: 0, q: '', geo: labStore.geo && !E.geoError(labStore.geo) ? labStore.geo : { ...E.PRESETS.rand0 }, frame: !!labStore.frame, logo: null, ratio: 1.5, logoErr: false };
const labSave = () => { try { localStorage.setItem('avdija-etiketten', JSON.stringify({ geo: lab.geo, frame: lab.frame })); } catch { /* ohne Speicher weiter */ } };
async function loadLogo() {
  if (lab.logo || lab.logoLoading) return; lab.logoLoading = true;
  try {
    const r = await fetch('../img/logo.jpg'); if (!r.ok) throw Error(r.status);
    const b = new Uint8Array(await r.arrayBuffer()), z = E.jpegSize(b); lab.logo = b; lab.ratio = z.w / z.h;
  } catch { lab.logoErr = true; }
  lab.logoLoading = false; if (view === 'Etiketten') render();
}
function labPlan() {
  const per = lab.geo.cols * lab.geo.rows; lab.start = Math.max(0, Math.min(per - 1, lab.start));
  const items = arts().filter(a => lab.qty[a.id] > 0).map(a => ({ a: { name: a.name, price: a.price, code: a.barcode || a.id }, qty: lab.qty[a.id] }));
  return { items, pl: E.plan(items, lab.start, lab.geo), per };
}
function labPdf() {
  const { pl } = labPlan(), bytes = E.buildPdf(pl.pages, lab.geo, { jpeg: lab.logo, frame: lab.frame });
  showPdf(bytes, 'Etiketten.pdf');
}
const polybags = () => L.online ? L.items.filter(i => /poly\s*-?bag/i.test(i.name)) : [];
// Vor dem Drucken: Polybags für die Verpackung aus dem Lager entnehmen (wie die normale Entnahme im Lagersystem).
function labPrint() {
  const bags = polybags(), n = labPlan().pl.count;
  if (!n || !bags.length) return labPdf();
  const d = document.createElement('dialog'), requestId = crypto.randomUUID(); let sig, booked = null;
  const close = () => { d.close(); d.remove(); };
  const err = t => { d.querySelector('.err').textContent = t || ''; };
  const step1 = () => {
    d.innerHTML = `<h2>Polybags entnehmen?</h2><p>Du druckst <b>${n}</b> Etikett${n === 1 ? '' : 'en'}. Für die Verpackung Polybags aus dem Lager entnehmen?</p>
      ${bags.length > 1 ? `<div><label>Artikel</label><select name="bag">${bags.map(b => `<option value="${esc(b.id)}">${esc(b.name)} (Bestand ${L.available(b.id)})</option>`).join('')}</select></div>` : `<p class="muted">${esc(bags[0].name)}, Bestand ${L.available(bags[0].id)}</p>`}
      <div><label>Anzahl Polybags</label><input name="qty" type="number" min="1" step="1" value="${n}"></div><p class="err"></p>
      <button data-yes>Ja, entnehmen</button><button class="sec" data-no>Nein, nur drucken</button><button class="bad" data-x>Abbrechen</button>`;
    d.querySelector('[data-x]').onclick = close;
    d.querySelector('[data-no]').onclick = () => { close(); labPdf(); };
    d.querySelector('[data-yes]').onclick = async () => {
      const bag = bags.find(b => b.id === (d.querySelector('[name=bag]')?.value || bags[0].id)), qty = parseInt(d.querySelector('[name=qty]').value, 10);
      if (!(qty >= 1)) return err('Bitte eine Anzahl ab 1 eingeben.');
      try { const lines = L.planIssue(bag.id, qty, bag.name), names = await L.locationNames(), people = await L.persons(); step2(bag, qty, lines.map(l => `${l.qty} × ${names[l.from] || 'Lagerort'}`).join(', '), people); }
      catch (e) { err(e.message); }
    };
  };
  const step2 = (bag, qty, from, people) => {
    d.innerHTML = `<h2>Entnahme ${qty} × ${esc(bag.name)}</h2><p class="muted">Von: ${esc(from)}</p>
      <div><label>Person *</label><select name="person"><option value="">– wählen –</option>${people.map(p => `<option value="${esc(p.id)}">${esc(p.first_name + ' ' + p.last_name)} (${esc(p.code)})</option>`).join('')}</select></div>
      <div><label>Bemerkung</label><textarea name="note" rows="2" maxlength="1000">Verpackung der Artikel nach Etikettendruck</textarea></div>
      <div><label>Unterschrift der Person *</label><canvas class="sig"></canvas><button type="button" class="sec" data-clear>Unterschrift löschen</button></div>
      <label><input type="checkbox" name="ok"> Die Angaben sind richtig.</label><p class="err"></p>
      <button data-book>Unterschreiben und buchen</button><button class="sec" data-back>Zurück</button>`;
    sig = sigPad(d.querySelector('canvas')); const q = s => d.querySelector(s);
    q('[data-clear]').onclick = () => sig.clear(); q('[data-back]').onclick = step1;
    q('[name=note]').oninput = () => sig.clear(); q('[name=person]').onchange = () => sig.clear();
    q('[data-book]').onclick = async () => {
      const person = q('[name=person]').value, signature = sig.data();
      if (!person) return err('Bitte eine Person wählen.'); if (!signature) return err('Bitte zuerst unterschreiben.'); if (!q('[name=ok]').checked) return err('Bitte „Die Angaben sind richtig“ bestätigen.');
      q('[data-book]').disabled = true; err('');
      try { booked = await L.bookIssue(requestId, bag.id, qty, bag.name, person, signature, q('[name=note]').value.trim()); reloadLager(); step3(); }
      catch (e) { err(e.message); q('[data-book]').disabled = false; }
    };
  };
  const step3 = () => {
    d.innerHTML = `<h2>✓ Entnahme gebucht</h2><p>${esc(booked.number)} steht im Lagersystem wie eine normale Entnahme.</p><button data-pdf>PDF öffnen und drucken</button><button class="sec" data-x>Schließen</button>`;
    d.querySelector('[data-pdf]').onclick = () => { close(); labPdf(); }; d.querySelector('[data-x]').onclick = close;
  };
  document.body.append(d); step1(); d.showModal(); d.onclose = () => d.remove();
}
function labGeoDialog() {
  const g = lab.geo, n = v => String(v).replace('.', ',');
  form('Maße des Etikettenbogens (mm)', [
    { n: 'cols', l: 'Spalten', v: g.cols }, { n: 'rows', l: 'Zeilen', v: g.rows },
    { n: 'w', l: 'Etikett Breite', v: n(g.w) }, { n: 'h', l: 'Etikett Höhe', v: n(g.h) },
    { n: 'left', l: 'Abstand links vom Blattrand', v: n(g.left) }, { n: 'top', l: 'Abstand oben vom Blattrand', v: n(g.top) },
    { n: 'gx', l: 'Lücke zwischen Spalten', v: n(g.gx) }, { n: 'gy', l: 'Lücke zwischen Zeilen', v: n(g.gy) }
  ], async v => {
    const f = k => parseFloat(String(v[k]).trim().replace(',', '.')), ng = { cols: f('cols'), rows: f('rows'), w: f('w'), h: f('h'), left: f('left'), top: f('top'), gx: f('gx'), gy: f('gy') };
    const e = E.geoError(ng); if (e) throw Error(e);
    lab.geo = ng; lab.page = 0; labSave(); render();
  });
}
function labView() {
  if (!lab.logo && !lab.logoErr) loadLogo();
  const g = lab.geo, q = lab.q.toLowerCase(), err = E.geoError(g), { items, pl, per } = labPlan();
  const all = arts().sort((a, b) => a.name.localeCompare(b.name, 'de')), shown = all.filter(a => !q || (a.name + ' ' + (a.barcode || '') + ' ' + a.id).toLowerCase().includes(q));
  const pg = Math.min(lab.page, Math.max(0, pl.pages.length - 1)), same = p => p.w === g.w && p.h === g.h && p.left === g.left && p.top === g.top && p.gx === g.gx && p.gy === g.gy;
  const setQ = (id, v) => { lab.qty[id] = Math.max(0, Math.min(999, v | 0)); lab.page = 0; render(); };
  const rows = shown.map(a => `<div class="line labrow"><span>${esc(a.name)}<small>${esc(a.barcode || a.id + ' (ohne Barcode)')} · ${eur(a.price)}</small></span>
    <span class="stepper">${btn('−', () => setQ(a.id, (lab.qty[a.id] || 0) - 1), 'sec')}${btn(String(lab.qty[a.id] || 0), () => { const v = prompt('Anzahl Etiketten für ' + a.name, lab.qty[a.id] || 0); if (v !== null) setQ(a.id, parseInt(v, 10) || 0); }, lab.qty[a.id] ? 'num' : 'num sec')}${btn('+', () => setQ(a.id, (lab.qty[a.id] || 0) + 1), 'sec')}</span></div>`).join('');
  const pages = pl.pages.length;
  return `<div class="lab"><section class="card"><h2>Artikel und Anzahl</h2>
    <input id="labq" placeholder="Artikel suchen" value="${esc(lab.q)}">
    <p>${btn('Alle × 1', () => { all.forEach(a => lab.qty[a.id] = 1); render(); }, 'sec')}${btn('Auswahl leeren', () => { lab.qty = {}; render(); }, 'sec')}</p>
    ${rows || '<p>Keine Artikel. Unter „Artikel“ anlegen.</p>'}</section>
    <section class="card"><h2>Bogen</h2>
    <p>${Object.entries(E.PRESETS).map(([k, p]) => btn(esc(p.name), () => { lab.geo = { ...p }; lab.page = 0; labSave(); render(); }, same(p) ? '' : 'sec')).join('')}${btn('Maße …', labGeoDialog, 'sec')}</p>
    <p class="muted">${g.cols * g.rows} Etiketten je Blatt, ${String(g.w).replace('.', ',')} × ${String(g.h).replace('.', ',')} mm, Rand links ${String(g.left).replace('.', ',')} mm, oben ${String(g.top).replace('.', ',')} mm. Bitte am echten Bogen nachmessen.</p>
    ${err ? `<p class="err">${esc(err)}</p>` : ''}
    <p class="startrow">Erstes bedrucktes Etikett: ${btn('−', () => { lab.start--; lab.page = 0; render(); }, 'sec')} <b>${lab.start + 1}</b> ${btn('+', () => { lab.start++; lab.page = 0; render(); }, 'sec')} ${btn(lab.start ? 'Ab Anfang' : 'Ab Anfang ✓', () => { lab.start = 0; lab.page = 0; render(); }, 'sec')}</p>
    <p class="muted">${lab.start ? `Etikett 1–${lab.start} bleiben leer (schon benutzt). ` : ''}Tippe in der Vorschau auf das Feld, ab dem gedruckt werden soll.</p>
    ${err ? '' : E.sheetSvg(pl.pages[pg], g, { logoUrl: '../img/logo.png', ratio: lab.ratio, skip: pg === 0 ? lab.start : 0, frame: lab.frame })}
    ${pages > 1 ? `<p class="pager">${btn('‹', () => { lab.page = Math.max(0, pg - 1); render(); }, 'sec')} Seite ${pg + 1} von ${pages} ${btn('›', () => { lab.page = Math.min(pages - 1, pg + 1); render(); }, 'sec')}</p>` : ''}
    <p><b>${pl.count}</b> Etikett${pl.count === 1 ? '' : 'en'} auf <b>${pages}</b> Blatt${pages === 1 ? '' : 'ern'}${items.length ? ` (${items.length} Artikel)` : ''}</p>
    <p>${btn(lab.frame ? 'Rahmen: an (Probedruck)' : 'Rahmen: aus', () => { lab.frame = !lab.frame; labSave(); render(); }, 'sec')}</p>
    <p class="muted">${L.online ? (polybags().length ? 'Beim Drucken wirst du gefragt, ob Polybags aus dem Lager entnommen werden.' : 'Im Lager wurde kein Artikel „Polybag“ gefunden, deshalb keine Entnahme-Frage.') : 'Lager nicht verbunden (Reiter „Artikel“), deshalb keine Entnahme-Frage.'}</p>
    ${lab.logoErr ? '<p class="err">Logo konnte nicht geladen werden.</p>' : ''}
    ${pl.count && !err && lab.logo ? btn('PDF öffnen und drucken', labPrint, 'big') : `<button class="big" disabled>${pl.count ? 'Bitte warten …' : 'Erst Anzahl wählen'}</button>`}
    <p class="muted">Beim Drucken „Tatsächliche Größe“ / 100 % wählen, nicht „An Seite anpassen“. Erst auf normales Papier testen.</p></section></div>`;
}

// ---------- Inventur ----------
const INV_KEY = 'avdija-inventur';
let inv = (() => { try { return JSON.parse(localStorage.getItem(INV_KEY) || 'null'); } catch { return null; } })(), invList = null, invOpen = null, invErr = '', invMsg = '', invFilter = 'Alle', invLast = '';
const invSave = () => { try { inv ? localStorage.setItem(INV_KEY, JSON.stringify(inv)) : localStorage.removeItem(INV_KEY); } catch { /* ohne Speicher weiter */ } };
const invSoll = a => lagerId(a.id) ? (L.online ? L.available(lagerId(a.id)) : null) : (a.stock ?? null);
const invRows = () => arts().map(a => ({ a, soll: invSoll(a) })).filter(r => r.soll !== null).sort((x, y) => x.a.name.localeCompare(y.a.name, 'de'));
async function loadInv() {
  invList = [];
  try { const s = await F.getDocs(F.collection(db, 'pos_inventories')); invList = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.id.localeCompare(a.id)); invErr = ''; }
  catch (e) { invErr = 'Berichte konnten nicht geladen werden (' + e.message + '). Sind die neuen Firestore-Regeln veröffentlicht?'; }
  render();
}
function invScan(code) {
  invMsg = ''; if (!code) return;
  const rows = invRows(), up = code.toUpperCase();
  let hit = rows.filter(r => r.a.barcode === code || r.a.id === up);
  if (!hit.length && /^\d{3,}$/.test(code)) hit = rows.filter(r => (r.a.barcode || '').endsWith(code));
  if (hit.length !== 1) invMsg = hit.length ? 'Mehrere Treffer, bitte genauer eingeben.' : 'Kein Artikel mit Bestand gefunden: ' + code;
  else { inv.counts[hit[0].a.id] = (inv.counts[hit[0].a.id] || 0) + 1; invLast = `${hit[0].a.name}, jetzt ${inv.counts[hit[0].a.id]} (Soll ${hit[0].soll})`; }
  invSave(); render(); $('#invscan')?.focus();
}
const setCount = (id, v) => { inv.counts[id] = Math.max(0, Math.min(99999, v | 0)); invSave(); render(); };
function invCountView() {
  const rows = invRows(), st = r => { const c = inv.counts[r.a.id]; return c === undefined ? 'open' : c === r.soll ? 'ok' : 'diff'; };
  const n = { open: 0, ok: 0, diff: 0 }; rows.forEach(r => n[st(r)]++);
  const counted = n.ok + n.diff, pct = rows.length ? Math.round(counted * 100 / rows.length) : 0;
  const worth = rows.reduce((t, r) => { const c = inv.counts[r.a.id]; return c === undefined ? t : t + (c - r.soll) * r.a.price; }, 0), nLager = rows.filter(r => lagerId(r.a.id)).length;
  const F_ = { Alle: null, Abweichungen: 'diff', Offen: 'open', 'In Ordnung': 'ok' }, cnt = { Alle: rows.length, Abweichungen: n.diff, Offen: n.open, 'In Ordnung': n.ok };
  const shown = F_[invFilter] ? rows.filter(r => st(r) === F_[invFilter]) : rows;
  const item = r => { const c = inv.counts[r.a.id], d = c === undefined ? null : c - r.soll, k = st(r);
    return `<div class="invrow ${k}"><span class="invname"><b>${esc(r.a.name)}</b><small>${esc(r.a.barcode || r.a.id)}${lagerId(r.a.id) ? ' · Lager (nur Vergleich)' : ''}</small></span>
      <span class="invsoll"><small>Soll</small><b>${r.soll}</b></span>
      <span class="stepper">${btn('−', () => setCount(r.a.id, (c || 0) - 1), 'sec')}${btn(c === undefined ? '–' : String(c), () => { const v = prompt('Gezählt: ' + r.a.name, c ?? ''); if (v !== null && v !== '') setCount(r.a.id, parseInt(v, 10) || 0); }, 'num sec')}${btn('+', () => setCount(r.a.id, (c || 0) + 1), 'sec')}</span>
      <span class="badge ${k}">${k === 'open' ? 'offen' : k === 'ok' ? 'stimmt' : (d > 0 ? '+' : '') + d}</span></div>`; };
  return `<div class="inv">
    <section class="card invhead"><h2>Inventur läuft</h2>
      <ol class="steps"><li class="on">1 Zählen</li><li>2 Bericht freigeben</li><li>3 Bestand anpassen</li></ol>
      <p class="muted">Gestartet ${esc(de(inv.startedAt))} von ${esc(inv.by || me.no)} ${esc(inv.byName || '')}. Angemeldet: ${esc(me.no)} ${esc(me.name || '')}. Die Mitarbeiternummer wird bei der Freigabe automatisch übernommen.</p>
      <div class="invstats"><div><small>Gezählt</small><b>${counted} / ${rows.length}</b><div class="bar"><i style="width:${pct}%"></i></div></div>
        <div class="${n.diff ? 'warn' : ''}"><small>Abweichungen</small><b>${n.diff}</b></div><div><small>Noch offen</small><b>${n.open}</b></div>
        <div class="${worth ? 'warn' : ''}"><small>Wert der Differenz</small><b>${eur(worth)}</b></div></div>
      <ul class="hints"><li>Barcode scannen zählt 1 hoch. Die letzten 3–4 Ziffern gehen auch.</li>
        <li>${L.online ? `Lager verbunden: ${nLager} Lager-Artikel werden nur verglichen, im Lagersystem wird nichts gebucht.` : 'Lager nicht verbunden: Lager-Artikel fehlen in dieser Zählung (Reiter „Artikel“ → Lager verbinden).'}</li>
        <li>Es erscheinen nur Artikel mit Bestand. Artikel ohne Bestandsführung sind ausgeblendet.</li>
        <li>Nach dem Bericht ändert sich noch nichts. Der Bestand wird erst im zweiten Schritt angepasst.</li></ul>
      <input id="invscan" placeholder="Barcode scannen oder letzte Ziffern eingeben" autocomplete="off">
      ${invMsg ? `<p class="err">${esc(invMsg)}</p>` : invLast ? `<p class="ok">Zuletzt gezählt: ${esc(invLast)}</p>` : ''}</section>
    <section class="card"><div class="tabs">${Object.keys(F_).map(t => btn(`${t} (${cnt[t]})`, () => { invFilter = t; render(); }, t === invFilter ? '' : 'sec')).join('')}</div>
      ${shown.map(item).join('') || '<p class="muted">Nichts in dieser Ansicht.</p>'}
      <p>${btn('Bericht erstellen', invCreateDialog, 'big')}${btn('Zählung verwerfen', () => { if (confirm('Zählung wirklich verwerfen?')) { inv = null; invSave(); render(); } }, 'bad')}</p></section></div>`;
}
function invCreateDialog() {
  const rows = invRows(), counted = rows.filter(r => inv.counts[r.a.id] !== undefined);
  if (!counted.length) return alert('Noch nichts gezählt.');
  const diffs = counted.filter(r => inv.counts[r.a.id] !== r.soll).length;
  form(`Inventurbericht freigeben: ${me.no} ${me.name || ''}`.trim(), [
    { n: 'info', l: `${counted.length} Artikel gezählt, ${diffs} Abweichung(en), ${rows.length - counted.length} nicht gezählt. Freigabe mit deiner Mitarbeiternummer (${me.no}), Unterschrift und PIN.`, t: 'hidden' },
    { n: 'note', l: 'Bemerkung (optional)', t: 'area' }, ...confirmFields()
  ], async v => {
    const c = await confirmPin(v), no = await nextNo('INV');
    const doc = { no, day: today(), createdAt: now(), status: 'Berichtet', applied: false, by: me.no, byName: me.name || '', sig: c.staffSig, note: v.note || '', lagerOnline: L.online, uncounted: rows.length - counted.length,
      lines: counted.map(r => ({ id: r.a.id, name: r.a.name, barcode: r.a.barcode || '', src: lagerId(r.a.id) ? 'Lager' : 'Kasse', soll: r.soll, ist: inv.counts[r.a.id], price: r.a.price })) };
    await F.setDoc(F.doc(db, 'pos_inventories', no), doc);
    audit('Inventurbericht freigegeben', no, `${counted.length} gezählt, ${diffs} Abweichungen`);
    inv = null; invSave(); invList = null; invOpen = { id: no, ...doc }; render();
  }, 'Bericht freigeben');
}
function invReportView(r) {
  const diff = r.lines.filter(l => l.ist !== l.soll), worth = diff.reduce((s, l) => s + (l.ist - l.soll) * l.price, 0), canApply = !r.applied && diff.some(l => l.src === 'Kasse');
  return `<section class="card"><img class="printlogo" src="../img/logo.png" alt="" hidden><h2>Inventurbericht ${esc(r.no)}</h2>
    <p>${esc(r.day)} · Freigegeben von ${esc(r.by)} ${esc(r.byName)}${r.note ? '<br>Bemerkung: ' + esc(r.note) : ''}<br>Status: <b>${esc(r.status)}</b></p>
    <table class="sum"><tr><th>Artikel</th><th>Quelle</th><th>Soll</th><th>Ist</th><th>Diff</th></tr>${r.lines.map(l => `<tr><td>${esc(l.name)}<br><small>${esc(l.barcode)}</small></td><td>${esc(l.src)}</td><td>${l.soll}</td><td>${l.ist}</td><td><b class="${l.ist === l.soll ? '' : 'bad-t'}">${l.ist - l.soll > 0 ? '+' : ''}${l.ist - l.soll}</b></td></tr>`).join('')}</table>
    <p>${diff.length} Abweichung(en), Wert der Differenz ${eur(worth)}${r.uncounted ? `, ${r.uncounted} Artikel nicht gezählt` : ''}.<br>Lager-Artikel werden nur berichtet, im Lagersystem wird nichts geändert.</p>
    <p>Unterschrift Mitarbeiter:<br><img src="${esc(r.sig)}" alt="Unterschrift" style="max-width:300px;border-bottom:1px solid #999"></p>
    ${r.applied ? `<p class="ok">Bestand angepasst am ${esc(de(r.appliedAt))} von ${esc(r.appliedBy)} ${esc(r.appliedByName || '')}: ${(r.appliedLines || []).map(x => `${esc(x.name)} ${x.von} → ${x.nach}`).join('; ') || 'keine Änderung nötig'}.<br><img src="${esc(r.appliedSig)}" alt="Unterschrift" style="max-width:300px;border-bottom:1px solid #999"></p>` : ''}
    <p class="noprint">${btn('Drucken', () => window.print(), 'sec')}${canApply ? btn('Bestand anpassen (zweite Freigabe)', () => invApplyDialog(r), '') : ''}${btn('Zurück', () => { invOpen = null; invList = null; render(); }, 'sec')}</p></section>`;
}
function invApplyDialog(r) {
  const targets = r.lines.filter(l => l.src === 'Kasse' && l.ist !== l.soll);
  form(`Bestand anpassen: ${me.no} ${me.name || ''}`.trim(), [
    { n: 'info', l: `${targets.length} Kasse-Artikel werden auf den gezählten Wert gesetzt (Verkäufe seit der Zählung werden berücksichtigt). Freigabe mit Mitarbeiternummer ${me.no}, Unterschrift und PIN.`, t: 'hidden' }, ...confirmFields()
  ], async v => {
    const c = await confirmPin(v), ref = F.doc(db, 'pos_inventories', r.id);
    const out = await F.runTransaction(db, async t => {
      const cur = await t.get(ref); if (!cur.exists() || cur.data().applied) throw Error('Dieser Bericht wurde schon angewendet.');
      const reads = []; for (const l of targets) reads.push([l, await t.get(F.doc(db, 'pos_articles', l.id))]);
      const res = [];
      for (const [l, s] of reads) { if (!s.exists() || s.data().stock === null) continue; const von = s.data().stock, nach = Math.max(0, l.ist + (von - l.soll)); t.update(F.doc(db, 'pos_articles', l.id), { stock: nach }); res.push({ id: l.id, name: l.name, von, nach }); }
      t.update(ref, { applied: true, status: 'Bestand angepasst', appliedBy: me.no, appliedByName: me.name || '', appliedAt: now(), appliedSig: c.staffSig, appliedLines: res });
      return res;
    });
    audit('Inventur: Bestand angepasst', r.id, out.map(x => `${x.id} ${x.von}→${x.nach}`).join(', '));
    invOpen = { ...r, applied: true, status: 'Bestand angepasst', appliedBy: me.no, appliedByName: me.name || '', appliedAt: now(), appliedSig: c.staffSig, appliedLines: out }; invList = null; render();
  }, 'Bestand anpassen');
}
function invView() {
  if (invOpen) return invReportView(invOpen);
  if (invList === null) loadInv();
  const past = (invList || []).map(r => `<div class="line"><span>${esc(r.no)}<small>${esc(r.day)} · ${esc(r.by)} · ${esc(r.status)}</small></span><span></span>${btn('Öffnen', () => { invOpen = r; render(); }, 'sec')}</div>`).join('');
  return (inv ? invCountView() : `<section class="card"><h2>Inventur</h2><p>Ablauf: zählen, Bericht mit Mitarbeiternummer, Unterschrift und PIN freigeben, danach in einem zweiten Schritt (wieder mit Unterschrift und PIN) den Bestand anpassen.</p>${btn('Inventur starten', () => { inv = { startedAt: now(), counts: {}, by: me.no, byName: me.name || '' }; invLast = ''; invFilter = 'Alle'; invSave(); render(); }, 'big')}</section>`)
    + `<section class="card"><h2>Frühere Berichte</h2>${invErr ? `<p class="err">${esc(invErr)}</p>` : ''}${past || '<p class="muted">Noch keine.</p>'}</section>`;
}

// ---------- Ansichten ----------
const views = {
  Kasse() {
    const all = arts(), cats = ['Favoriten', 'Alle', ...new Set(all.map(a => a.category))];
    const q = search.toLowerCase(), shown = all.filter(a => q ? (a.name + ' ' + a.barcode).toLowerCase().includes(q) : cat === 'Alle' || (cat === 'Favoriten' ? a.fav : a.category === cat));
    const l = lines(), gross = l.reduce((x, i) => x + i.price * i.qty, 0), numpad = padHtml(lastDigits(all, pad).slice(0, 8));
    return `<div class="pos"><section><input id="scan" placeholder="Barcode scannen oder suchen, dann Enter" value="${esc(search)}">
      <div>${cats.map(c => btn(esc(c), () => { cat = c; search = ''; render(); }, c === cat ? '' : 'sec')).join('')}</div>
      <div class="tiles">${shown.map(a => btn(`${esc(a.name)}<small>${eur(a.price)}${lagerId(a.id) ? (L.online ? ' · Lager: ' + L.available(lagerId(a.id)) : ' · Lager nicht verbunden') : a.stock !== null && a.stock <= a.min ? ' · nur ' + a.stock : ''}</small>`, () => add(a), 'tile')).join('') || '<p>Keine Artikel. Unter „Artikel“ anlegen.</p>'}</div>${numpad}</section>
      <aside class="card bon"><h2>Bon <small>Kunde 1</small></h2>${l.map((x, i) => `<div class="line"><span>${esc(x.name)}<small>${eur(x.price)}</small></span>
        <span>${x.type === 'article' ? btn('−', () => { if (--cart[i].qty < 1) cart.splice(i, 1); changed(); }, 'sec') + ' ' + x.qty + ' ' + btn('+', () => { cart[i].qty++; changed(); }, 'sec') : btn('✕', () => { cart.splice(i, 1); changed(); }, 'sec')}</span><b>${eur(x.sum)}</b></div>`).join('') || '<p>Leer</p>'}
      <p>Rabatt: ${[0, 5, 10, 20].map(p => btn(p + ' %', () => { discount = p; discountBy = null; changed(); }, p === discount ? '' : 'sec')).join('')}${btn(discount > 20 ? discount + ' % ✓' : 'Anderer …', discountDialog, discount > 20 ? '' : 'sec')}</p>
      ${discount ? `<p class="muted">Zwischensumme ${eur(gross)}</p><p class="ok">Rabatt ${discount} %: −${eur(gross - total(l))}</p>` : ''}${needsFineApproval() ? (approvalOk() ? `<p class="ok">Strafen-Ermäßigung freigegeben: ${esc(fineApproval.cause)}</p>` : '<p class="err">Ermäßigung auf Strafen braucht Freigabe (Admin, PIN, Ursache, Unterschrift). Sie wird beim Bezahlen abgefragt.</p>') : ''}
      <p class="total">${eur(total(l))}</p>${l.length ? btn('Bezahlen', pay, 'big pay') + btn('Warenkorb leeren', () => { cart = []; discount = 0; discountBy = null; fineApproval = null; changed(); }, 'bad') : ''}</aside></div>`;
  },
  Strafen: () => `<p class="muted">Geladen: ${(S.payments || []).length} Zahlungen (${(S.payments || []).filter(p => p.status === 'Offen').length} offen), ${(S.violations || []).length} Verstöße, ${(S.persons || []).length} Personen.</p>` + diag() + table(['Verstoß', 'Person', 'Grund', 'Betrag', ''], openFines().map(v => [esc(v.id) + '<br>' + de(v.createdAt), esc(personName(v.personId)), esc(v.code + ' – ' + v.title) + (objected(v.id) ? '<br><b class="err">Einspruch läuft</b>' : ''), eur(Math.round(v.amount * 100)), btn('Kassieren', () => addFine(v))])),
  Artikel: () => (admin() ? btn('+ Neuer Artikel', () => editArticle()) : '') + table(['Name', 'Kategorie', 'Preis', 'Barcode', 'Bestand', ''], arts().filter(a => !lagerId(a.id)).map(a => [esc(a.name), esc(a.category), eur(a.price), esc(a.barcode), a.stock === null ? '–' : a.stock <= a.min ? `<b class="err">${a.stock}</b>` : a.stock,
    admin() ? btn('Bearbeiten', () => editArticle(a), 'sec') + btn('Löschen', async () => { if (confirm(a.name + ' löschen?')) await update('pos_articles', a.id, { active: false }); }, 'bad') : ''])) + lagerView(),
  Etiketten: labView,
  Inventur: invView,
  Gutscheine: () => btn('Gutschein verkaufen', sellVoucher) + table(['Code', 'Wert', 'Restguthaben', 'Ausgestellt', ''], (S.pos_vouchers || []).map(g => [g.id, eur(g.value), eur(g.rest), de(g.createdAt), btn('PDF', () => gutscheinAsPdf({ code: g.id, value: g.value, createdAt: g.createdAt }), 'sec')])),
  Berichte() {
    const d = today(), monday = new Date(); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const head = `<div class="noprint">${[['Heute', d], ['Woche', monday.toLocaleDateString('sv-SE')], ['Monat', d.slice(0, 7) + '-01'], ['Jahr', d.slice(0, 4) + '-01-01']].map(([n, from]) => btn(n, () => loadReport(from, d))).join('')}
      ${btn('Kassensturz', cashCount, 'sec')}${report ? btn('CSV', csv, 'sec') + btn('Drucken / PDF', () => print(), 'sec') : ''}</div>`;
    if (!report) return head + '<p>Zeitraum wählen.</p>';
    const ok = report.filter(s => !s.cancelled && !s.aborted), abortedN = report.filter(s => s.aborted).length, all = ok.flatMap(s => s.lines), money = m => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [esc(k), eur(v)]);
    return head + `<img class="printlogo" src="../img/logo.png" alt="Logo"><h2>Bericht ${de(range.from)} – ${de(range.to)}</h2>
      <div class="grid">${[['Umsatz', eur(total(all))], ['Verkäufe', ok.length], ['Stornos', report.length - ok.length - abortedN], ['Abgebrochen', abortedN]].map(([n, v]) => `<div class="card stat">${n}<b>${v}</b></div>`).join('')}</div>
      <h3>Zahlungsarten</h3>${table(['Art', 'Betrag'], money(sums(ok.flatMap(s => s.payments), p => p.method, p => p.amount)))}
      <h3>Umsatzsteuer</h3>${table(['Satz', 'Netto', 'Steuer', 'Brutto'], vatSummary(all).map(v => [v.vat + ' %', eur(v.net), eur(v.tax), eur(v.gross)]))}
      <h3>Mitarbeiter</h3>${table(['Name', 'Umsatz'], money(sums(ok, s => s.staffName, s => s.total)))}
      <h3>Artikel nach Menge</h3>${table(['Artikel', 'Menge'], Object.entries(sums(all.filter(l => l.type === 'article'), l => l.name, l => l.qty)).sort((a, b) => b[1] - a[1]).map(([k, v]) => [esc(k), v]))}
      <h3>Verkäufe</h3>${table(['Bon', 'Zeit', 'Betrag', 'Lager', ''], report.map(s => [s.id + (s.cancelled ? ' <b class="err">storniert</b>' : '') + (s.aborted ? ' <b class="err">abgebrochen</b>' : ''), de(s.createdAt), eur(s.total), !s.lager ? '–' : ['offen', 'rueck-offen'].includes(s.lager.status) && !(s.cancelled && s.lager.status === 'offen') ? btn('Nachbuchen', async () => { await bookLager(s); await loadReport(range.from, range.to); }, 'bad noprint') : esc(s.lager.backNumber || s.lager.number || '–'), btn('PDF', () => belegAsPdf(s), 'sec noprint') + `<a class="btn sec noprint" target="_blank" href="${belegUrl(s.receiptId)}">Beleg</a>` + (admin() && !s.cancelled && !s.aborted ? btn('Storno', async () => { await cancel(s); await loadReport(range.from, range.to); }, 'bad noprint') : '')]))}`;
  }
};
const clockText = () => new Date().toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
setInterval(() => { const c = document.getElementById('clock'); if (c) c.textContent = clockText(); }, 15000);
function render() {
  actions = [];
  const typing = document.activeElement?.id === 'scan', typingLab = document.activeElement?.id === 'labq', typingInv = document.activeElement?.id === 'invscan', body = views[view](), n = openFines().length;
  $('#app').innerHTML = `<header class="noprint"><img class="hlogo" src="../img/logo.png" alt=""><div class="htabs">${Object.keys(views).map(v => btn(v + (v === 'Strafen' && n ? ` <em>${n}</em>` : ''), () => { view = v; render(); }, v === view ? 'on' : '')).join('')}</div><span class="clock" id="clock">${clockText()}</span><span class="who">${esc(me.name)}</span>${btn('Abmelden', async () => { cart = []; push(); await logout(); }, 'sec')}</header><main>${body}</main>`;
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { try { await actions[b.dataset.a](); } catch (e) { alert('Fehler: ' + e.message); } });
  const iv = $('#invscan');
  if (iv) { iv.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); invScan(iv.value.trim()); } }; if (typingInv) iv.focus(); }
  const lq = $('#labq');
  if (lq) { lq.oninput = () => { lab.q = lq.value; render(); }; if (typingLab) { lq.focus(); lq.setSelectionRange(lq.value.length, lq.value.length); } }
  document.querySelectorAll('.sheet [data-cell]').forEach(el => el.onclick = () => { lab.start = +el.dataset.cell; lab.page = 0; render(); });
  const s = $('#scan');
  if (s) {
    s.oninput = () => search = s.value;
    s.onkeydown = e => { if (e.key === 'Enter') { const code = s.value.trim(); if (code) scan(code); else { search = ''; render(); } $('#scan')?.focus(); } };
    if (typing) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
}

login('Anmeldung mit Mitarbeiternummer und PIN', async () => {
  // Jede Sammlung einzeln laden: fehlt eine Berechtigung, zeigt die Kasse genau welche, statt still leer zu bleiben.
  S._err = [];
  await Promise.all(['pos_articles', 'pos_vouchers', 'payments', 'violations', 'persons', 'objections'].map(c => watch([c], S, () => render()).catch(e => { S._err.push(`${c} (${e.code || e.message})`); S[c] = S[c] || []; })));
  push(); render(); reloadLager();
  setInterval(() => { if (!document.querySelector('dialog')) reloadLager(); }, 60000);
}, { camera: true });
