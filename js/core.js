import { firebaseConfig } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import * as A from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import * as F from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { logoBg } from './logobg.js';

const app = initializeApp(firebaseConfig);
export const auth = A.getAuth(app), db = F.initializeFirestore(app, { ignoreUndefinedProperties: true });
export let me = null;
export const $ = (s, r = document) => r.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const today = () => new Date().toLocaleDateString('sv-SE');
export const now = () => new Date().toISOString();
export const localDay = v => new Date(v).toLocaleDateString('sv-SE');
export const de = v => !v ? '–' : v.length > 10 ? new Date(v).toLocaleString('de-DE') : v.split('-').reverse().join('.');
export const mail = no => no.trim().toLowerCase() + '@visitor-control.local';

export async function nextNo(prefix) {
  const d = today(), isId = prefix === 'ID';
  const key = isId ? 'ID' : prefix + '-' + (prefix === 'MP' ? d.slice(0, 7) : d.slice(0, 4));
  const ref = F.doc(db, 'counters', key);
  const n = await F.runTransaction(db, async t => { const s = await t.get(ref), n = s.exists() ? s.data().n + 1 : 1; t.set(ref, { n }); return n; });
  return isId ? d.replaceAll('-', '') + String(n).padStart(5, '0') : key + '-' + String(n).padStart(6, '0');
}
const meta = () => ({ createdAt: now(), createdBy: me.no });
export async function audit(action, ref = '', details = '') {
  const no = await nextNo('AE');
  await F.setDoc(F.doc(db, 'audit', no), { ...meta(), uid: auth.currentUser.uid, action, ref, details });
}
export async function create(col, id, data) { const o = { ...data, ...meta() }; await F.setDoc(F.doc(db, col, id), o); await audit('Angelegt: ' + col, id); return { id, ...o }; }
export async function update(col, id, data, details = '') { await F.updateDoc(F.doc(db, col, id), data); await audit('Geändert: ' + col, id, details || JSON.stringify(data).slice(0, 400)); }
export async function fresh(col, id) { const s = await F.getDocFromServer(F.doc(db, col, id)); return s.exists() ? { id, ...s.data() } : null; }

export function watch(cols, state, onChange) {
  return Promise.all(cols.map(c => new Promise((ok, fail) => F.onSnapshot(F.collection(db, c), s => {
    state[c] = s.docs.map(d => ({ id: d.id, ...d.data() })); ok(); onChange(c);
  }, fail))));
}
export const activeSusp = (list, pid) => list.filter(s => s.personId === pid && !s.liftedAt && s.from <= today() && (!s.until || s.until >= today()));
export function cardStatus(card, person, susp) {
  if (!card || !person) return ['gray', 'NICHT GEFUNDEN'];
  const a = activeSusp(susp, person.id);
  if (a.some(s => s.type !== 'Vorläufige Prüfung')) return ['red', 'GESPERRT'];
  if (!card.active || person.archived) return ['red', 'UNGÜLTIG'];
  if (a.length) return ['orange', 'VORLÄUFIGE PRÜFUNG'];
  if (card.to < today()) return ['orange', 'ABGELAUFEN'];
  if (card.from > today()) return ['orange', 'NOCH NICHT GÜLTIG'];
  return ['green', 'GÜLTIG'];
}

export function login(title, onReady, opts = {}) {
  A.setPersistence(auth, A.browserSessionPersistence);
  const el = $('#app'); let pin = '', cam = null;
  const stopCam = async () => { const c = cam; cam = null; try { await c?.stop(); c?.clear(); } catch {} document.querySelector('.camview')?.classList.remove('live'); };
  const startCam = async () => {
    const msg = $('#camMsg'); msg.className = 'muted'; msg.textContent = 'Kamera wird gestartet …';
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats: Fm } = await import('https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/+esm');
      cam = new Html5Qrcode('lgreader', { formatsToSupport: [Fm.CODE_128, Fm.CODE_39, Fm.QR_CODE], useBarCodeDetectorIfSupported: true, verbose: false });
      const cfg = { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * .86), height: Math.floor(Math.min(h * .6, 190)) }) };
      const onCode = async text => {
        const m = /EMP-[A-Z]{2}-[A-Z0-9]{3,8}/i.exec(text || '');
        if (!m) { msg.className = 'err'; msg.textContent = 'Das ist keine Mitarbeiternummer (EMP-DE-…).'; return; }
        $('#no').value = m[0].toUpperCase(); navigator.vibrate?.(60); await stopCam();
        document.querySelector('.camview')?.classList.add('hit'); msg.className = 'ok'; msg.textContent = 'Erkannt: ' + m[0].toUpperCase() + ' – jetzt PIN eingeben.';
      };
      try { await cam.start({ facingMode: 'environment' }, cfg, onCode, () => {}); } catch { await cam.start({ facingMode: 'user' }, cfg, onCode, () => {}); }
      document.querySelector('.camview').classList.remove('hit'); document.querySelector('.camview').classList.add('live'); msg.textContent = 'Barcode des Ausweises in den Rahmen halten.';
    } catch (e) { cam = null; msg.className = 'err'; msg.textContent = 'Kamera nicht verfügbar: ' + (e.message || e) + ' (Safari: Kamerazugriff für diese Seite erlauben).'; }
  };
  const show = (msg = '') => {
    pin = ''; stopCam();
    el.innerHTML = `<div class="lgwrap"><div class="logobg"></div><div class="lgcard${opts.camera ? ' two' : ''}">
      <section class="lgleft"><img class="lglogo" src="../img/logo.png" alt="Avdija IT & Digitalservice"><h1>Avdija Kasse</h1><p class="muted">${title}</p>
        <label for="no">Mitarbeiternummer</label><input id="no" placeholder="EMP-DE-XXXX" autocapitalize="characters" autocomplete="off">
        <label>PIN</label><div class="dots" id="dots"></div>
        <div class="pad">${[1,2,3,4,5,6,7,8,9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<button class="sec" data-k="C">Löschen</button><button data-k="0">0</button><button class="sec" data-k="B">⌫</button></div>
        <button class="big" id="go">Anmelden</button><p id="msg" class="err">${esc(msg)}</p></section>
      ${opts.camera ? `<section class="lgcam"><h2>Ausweis scannen</h2><div class="camview"><div id="lgreader"></div><div class="camidle"><svg viewBox="0 0 24 24" width="54" height="54" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span>Kamera aus</span></div><i class="scanline"></i></div>
        <button class="big" id="cam">Kamera starten</button><p class="muted" id="camMsg">Mitarbeiter-Barcode scannen statt tippen.</p></section>` : ''}
    </div></div>`;
    logoBg(el.querySelector('.logobg'), '../img/logo.png');
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; pin = k === 'C' ? '' : k === 'B' ? pin.slice(0, -1) : (pin + k).slice(0, 6); $('#dots').textContent = '•'.repeat(pin.length); });
    if (opts.camera) $('#cam').onclick = () => cam ? stopCam().then(() => { $('#cam').textContent = 'Kamera starten'; }) : startCam().then(() => { if (cam) $('#cam').textContent = 'Kamera stoppen'; });
    $('#go').onclick = async () => {
      if (pin.length !== 6) return $('#msg').textContent = 'PIN muss 6 Ziffern haben.';
      try { await A.signInWithEmailAndPassword(auth, mail($('#no').value), pin); }
      catch (e) { show(e.code === 'auth/too-many-requests' ? 'Zu viele Versuche. Bitte später erneut.' : 'Anmeldung fehlgeschlagen.'); }
    };
  };
  A.onAuthStateChanged(auth, async u => {
    if (!u) return me ? location.reload() : show();
    await stopCam();
    try {
      const e = await fresh('employees', u.uid);
      if (!e || !e.active) { await A.signOut(auth); return show('Konto nicht freigeschaltet.'); }
      me = { ...e, uid: u.uid }; await audit('Anmeldung'); idle(); await onReady();
    } catch (e) { el.textContent = 'Fehler: ' + e.message; }
  });
}
let timer;
function idle() { const r = () => { clearTimeout(timer); timer = setTimeout(logout, 600000); }; ['pointerdown', 'keydown'].forEach(v => addEventListener(v, r)); r(); }
export const logout = () => A.signOut(auth);

export async function createEmployee(no, name, role, pin) {
  const second = initializeApp(firebaseConfig, 'second' + Date.now()), a = A.getAuth(second);
  await A.setPersistence(a, A.inMemoryPersistence);
  const c = await A.createUserWithEmailAndPassword(a, mail(no), pin); await A.signOut(a);
  await create('employees', c.user.uid, { no, name, role, active: true });
}

export function sigPad(canvas) {
  canvas.width = 600; canvas.height = 200; const c = canvas.getContext('2d'); c.lineWidth = 3; c.lineCap = 'round'; let down = false, used = 0;
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * 600 / r.width, (e.clientY - r.top) * 200 / r.height]; };
  canvas.onpointerdown = e => { down = true; canvas.setPointerCapture(e.pointerId); c.beginPath(); c.moveTo(...pos(e)); };
  canvas.onpointermove = e => { if (down) { c.lineTo(...pos(e)); c.stroke(); used++; } };
  canvas.onpointerup = () => down = false;
  return { data: () => used > 5 ? canvas.toDataURL('image/png') : null, clear: () => { c.clearRect(0, 0, 600, 200); used = 0; } };
}

// Formular-Dialog. Feld: {n: Name, l: Beschriftung, t: Typ, o: Optionen, v: Vorgabe, req: Pflicht}
export function form(title, fields, onSave, okText = 'Speichern') {
  const d = document.createElement('dialog');
  d.innerHTML = `<h2>${esc(title)}</h2>` + fields.map(f => {
    const v = esc(f.v ?? ''), a = `name="${f.n}"`;
    if (f.t === 'hidden') return `<p class="muted">${esc(f.l)}</p><input type="hidden" name="${f.n}" value="">`;
    const input = f.t === 'select' ? `<select ${a}>${f.o.map(o => { const [val, txt] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${val === f.v ? 'selected' : ''}>${esc(txt)}</option>`; }).join('')}</select>`
      : f.t === 'area' ? `<textarea ${a}>${v}</textarea>` : f.t === 'sig' ? `<canvas class="sig" data-sig="${f.n}"></canvas><button type="button" class="sec" data-clear="${f.n}">Feld leeren</button>`
      : `<input ${a} type="${f.t || 'text'}" ${f.t === 'file' ? 'accept="image/*"' : `value="${v}"`}>`;
    return `<div><label>${esc(f.l)}${f.req ? ' *' : ''}</label>${input}</div>`;
  }).join('') + `<p class="err"></p><button data-ok>${okText}</button><button class="sec" data-x>Abbrechen</button>`;
  document.body.append(d); d.showModal();
  const pads = {}; d.querySelectorAll('[data-sig]').forEach(c => pads[c.dataset.sig] = sigPad(c));
  d.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => pads[b.dataset.clear].clear());
  d.querySelector('[data-x]').onclick = () => d.close(); d.onclose = () => d.remove();
  const ok = d.querySelector('[data-ok]');
  ok.onclick = async () => {
    ok.disabled = true;
    try {
      const v = {};
      for (const f of fields) {
        const i = d.querySelector(`[name="${f.n}"]`);
        v[f.n] = f.t === 'sig' ? pads[f.n].data() : f.t === 'file' ? (i.files[0] ? await shrink(i.files[0]) : null) : i.value.trim();
        if (f.req && !v[f.n]) throw Error('Bitte ausfüllen: ' + f.l);
      }
      await onSave(v); d.close();
    } catch (e) { d.querySelector('p.err').textContent = e.message; ok.disabled = false; }
  };
}
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8);
}
// Erneute PIN-Prüfung plus Mitarbeiterunterschrift
export const confirmFields = () => [{ n: 'staffSig', l: 'Unterschrift Mitarbeiter', t: 'sig', req: 1 }, { n: 'pin', l: 'Deine PIN zur Bestätigung', t: 'password', req: 1 }];
export async function confirmPin(v) {
  try { await A.reauthenticateWithCredential(auth.currentUser, A.EmailAuthProvider.credential(mail(me.no), v.pin)); }
  catch { throw Error('PIN falsch oder Prüfung nicht möglich.'); }
  delete v.pin; return { staffSig: v.staffSig, staffNo: me.no, staffName: me.name, pinVerified: true };
}

export function addViolation(state, person, card, done) {
  const cat = state.catalog.filter(c => c.active);
  if (!cat.length) return alert('Zuerst in der Verwaltung unter „Katalog“ einen Verstoß anlegen.');
  form('Verstoß: ' + person.first + ' ' + person.last, [
    { n: 'code', l: 'Verstoß', t: 'select', o: cat.map(c => [c.id, c.id + ' – ' + c.title]) },
    { n: 'text', l: 'Sachverhalt', t: 'area', req: 1 }, { n: 'place', l: 'Ort' }, { n: 'photo', l: 'Foto (optional)', t: 'file' },
    { n: 'measure', l: 'Maßnahme', t: 'select', o: ['Mündliche Verwarnung', 'Schriftliche Verwarnung', 'Zahlungsaufforderung', 'Keine Maßnahme'] },
    { n: 'basis', l: 'Rechtsgrundlage (Pflicht bei Zahlungsaufforderung)' },
    { n: 'signed', l: 'Unterschrift der Person', t: 'select', o: ['Geleistet', 'Verweigert'] },
    { n: 'personSig', l: 'Unterschrift Person (nur wenn geleistet)', t: 'sig' },
    { n: 'refusal', l: 'Bei Verweigerung: Begründung / Zeugen' }, ...confirmFields()
  ], async v => {
    if (v.signed === 'Geleistet' && !v.personSig) throw Error('Unterschrift fehlt oder „Verweigert“ wählen.');
    const entry = cat.find(c => c.id === v.code), pay = v.measure === 'Zahlungsaufforderung';
    if (pay && (!v.basis || !(+entry.amount > 0))) throw Error('Betrag im Katalog und Rechtsgrundlage erforderlich.');
    const sign = await confirmPin(v); if (v.signed === 'Verweigert') v.personSig = null;
    const no = await nextNo('VS');
    const o = await create('violations', no, { ...v, ...sign, title: entry.title, personId: person.id, cardNo: card?.id || '',
      warningNo: v.measure.includes('Verwarnung') ? await nextNo('VW') : '', paymentNo: pay ? await nextNo('ZA') : '', amount: pay ? +entry.amount : 0 });
    if (pay) await create('payments', no, { personId: person.id, status: 'Offen' });
    done?.(o);
  }, 'Verbindlich bestätigen');
}
export { F };
