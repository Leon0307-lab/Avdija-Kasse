// Anbindung an das Lagersystem (Supabase). Gebucht wird nur über dessen Funktion lg_book.
import { allocate } from './logic.js';

const URL_ = 'https://eubjomakquluqkiuuivp.supabase.co', KEY = 'sb_publishable_g2yUGIXHcANsyPuz4m5Wgw__ZNk1taP';
let db;
export let items = [], stock = [], online = false;
const check = r => { if (r.error) throw Error('Lager: ' + r.error.message); return r.data; };
async function client() {
  if (!db) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
    // Eigener Speicherschlüssel: stört die Anmeldung im Lagersystem nicht.
    db = createClient(URL_, KEY, { auth: { storageKey: 'avdija-kasse-lager' } });
  }
  return db;
}
export async function connect(email, password) { check(await (await client()).auth.signInWithPassword({ email, password })); await load(); }
export async function load() {
  online = !!(await (await client()).auth.getSession()).data.session;
  if (!online) return;
  items = check(await db.from('lg_items').select('id,code,name,category,ext_barcode').eq('archived', false).order('name'));
  stock = check(await db.from('lg_stock').select('item_id,location_id,quantity').gt('quantity', 0));
}
export const available = id => stock.filter(s => s.item_id === id).reduce((a, s) => a + s.quantity, 0);
async function customer() {
  const r = check(await db.from('lg_persons').select('id').eq('first_name', 'Kunde').eq('last_name', '1').eq('archived', false).limit(1));
  if (!r.length) throw Error('Im Lagersystem fehlt die Person mit Vorname „Kunde“ und Nachname „1“.');
  return r[0].id;
}
// Vor dem Kassieren prüfen, damit kein Geld für fehlende Ware angenommen wird.
export async function precheck(sold) {
  await load();
  if (!online) throw Error('Lager ist nicht verbunden (Reiter „Artikel“).');
  await customer(); allocate(sold, stock);
}
const byRequest = async id => check(await db.from('lg_bookings').select('id,number').eq('request_id', id).limit(1))[0];
// Gleiche request_id bucht nie doppelt; Nachbuchen ist deshalb gefahrlos.
async function book(requestId, type, lines, signature, note, person) {
  const done = await byRequest(requestId); if (done) return done;
  check(await db.rpc('lg_book', { p_request_id: requestId, p_type: type, p_person: person || await customer(), p_signature: signature, p_lines: await lines(), p_note: note, p_due: null }));
  return byRequest(requestId);
}
export async function bookOut(requestId, sold, signature, note) {
  await load(); if (!online) throw Error('Lager ist nicht verbunden.');
  return book(requestId, 'entnahme', async () => allocate(sold, stock), signature, note);
}
export async function bookBack(requestId, bookingId, signature, note) {
  await load(); if (!online) throw Error('Lager ist nicht verbunden.');
  return book(requestId, 'zugang', async () => check(await db.from('lg_booking_lines').select('item_id,quantity,from_location_id').eq('booking_id', bookingId))
    .map(l => ({ item_id: l.item_id, qty: l.quantity, to: l.from_location_id })), signature, note);
}

// Entnahme einer Person im Lagersystem (wie die normale Buchung dort): Artikel und Lagerort vorgegeben.
export const planIssue = (itemId, qty, name) => allocate([{ item_id: itemId, qty, name }], stock);
export async function persons() {
  await client(); return check(await db.from('lg_persons').select('id,code,first_name,last_name').eq('archived', false).order('code'));
}
export async function locationNames() {
  try { await client(); return Object.fromEntries(check(await db.from('lg_locations').select('id,name')).map(l => [l.id, l.name])); } catch { return {}; }
}
export async function bookIssue(requestId, itemId, qty, name, personId, signature, note) {
  await load(); if (!online) throw Error('Lager ist nicht verbunden.');
  return book(requestId, 'entnahme', async () => planIssue(itemId, qty, name), signature, note, personId);
}
