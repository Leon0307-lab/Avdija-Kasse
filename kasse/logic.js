// Reine Rechenlogik. Alle Beträge in Cent (ganze Zahlen).
export const cents = s => Math.round(parseFloat(String(s).trim().replace(',', '.')) * 100);
export const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
// Rabatt gilt für Artikel und Strafen (Strafen nur mit Freigabe), nie für Gutscheinverkauf.
export const priced = (lines, discount = 0) => lines.map(l => ({ ...l, sum: ['article', 'fine'].includes(l.type) ? Math.round(l.price * l.qty * (100 - discount) / 100) : l.price * l.qty }));
export const total = lines => lines.reduce((s, l) => s + l.sum, 0);
// Reihenfolge: Gutschein, Karte, Rest bar.
export function split(sum, { voucher = null, card = 0, given = 0 }) {
  const payments = []; let rest = sum;
  if (voucher) { const a = Math.min(voucher.rest, rest); if (a <= 0) throw Error('Gutschein ist leer.'); payments.push({ method: 'Gutschein', amount: a, voucher: voucher.code }); rest -= a; }
  if (!Number.isInteger(card) || card < 0 || card > rest) throw Error('Kartenbetrag ist ungültig oder höher als der Restbetrag.');
  if (card) { payments.push({ method: 'Karte', amount: card }); rest -= card; }
  if (!Number.isInteger(given) || given < rest) throw Error('Es fehlen ' + eur(rest - (given || 0)) + ' in bar.');
  if (rest) payments.push({ method: 'Bar', amount: rest });
  return { payments, change: given - rest };
}
export function vatSummary(lines) {
  const m = {};
  for (const l of lines) m[l.vat] = (m[l.vat] || 0) + l.sum;
  return Object.entries(m).map(([vat, gross]) => { const net = Math.round(gross * 100 / (100 + +vat)); return { vat: +vat, gross, net, tax: gross - net }; });
}
// Verteilt verkaufte Mengen auf Lagerorte (größter Bestand zuerst).
export function allocate(sold, stock) {
  return sold.flatMap(({ item_id, qty, name }) => {
    const lines = [];
    for (const s of stock.filter(s => s.item_id === item_id).sort((a, b) => b.quantity - a.quantity)) {
      const n = Math.min(qty, s.quantity); if (n > 0) { lines.push({ item_id, qty: n, from: s.location_id }); qty -= n; }
    }
    if (qty > 0) throw Error('Nicht genug im Lager: ' + name);
    return lines;
  });
}
// Geldscheine und Münzen zum Antippen: [Cent, Beschriftung, Art]
export const DENOMS = [[20000, '200 €', 'note'], [10000, '100 €', 'note'], [5000, '50 €', 'note'], [2000, '20 €', 'note'], [1000, '10 €', 'note'], [500, '5 €', 'note'],
  [200, '2 €', 'coin'], [100, '1 €', 'coin'], [50, '50 Cent', 'coin'], [20, '20 Cent', 'coin'], [10, '10 Cent', 'coin'], [5, '5 Cent', 'coin'], [2, '2 Cent', 'coin'], [1, '1 Cent', 'coin']];
// Aufteilung einer Zahlung: erst Gutschein, dann Karte, Rest bar. Alles in Cent.
export function cashState(sum, voucherRest, method, cardInput, given) {
  const voucher = Math.min(voucherRest || 0, sum), rest = sum - voucher;
  const card = method === 'Karte' ? rest : method === 'Gemischt' ? Math.max(0, Math.min(rest, Number.isFinite(cardInput) ? cardInput : 0)) : 0;
  const cashDue = rest - card, received = method === 'Karte' ? 0 : given;
  return { voucher, rest, card, cashDue, received, change: Math.max(0, received - cashDue), missing: Math.max(0, cashDue - received) };
}
// Artikel, deren Barcode auf die eingegebenen Ziffern endet (ab 2 Ziffern).
export const lastDigits = (list, digits) => digits.length < 2 ? [] : list.filter(a => String(a.barcode || '').endsWith(digits));

// Bon-Code (9 Ziffern, beginnt mit 2) aus Jahr und Zähler. Daraus lässt sich der Code auch für ältere Belege ohne gespeicherten Code berechnen und umgekehrt.
export const bonCodeOf = (yy, n) => '2' + String((((+yy) * 1e6 + n) * 48271 + 3923489) % 1e8).padStart(8, '0');
export const codeOfNo = no => { const m = /^BON-(\d{4})-(\d+)$/.exec(no || ''); return m ? bonCodeOf(m[1].slice(2), +m[2]) : ''; };
export const noOfCode = c => {
  const M = 100000000n; let inv = 1n, b = 48271n, e = 39999999n;
  for (; e > 0n; e >>= 1n, b = b * b % M) if (e & 1n) inv = inv * b % M;
  const x = Number(((BigInt(c.slice(1)) - 3923489n % M + M) % M) * inv % M);
  return `BON-20${String(Math.floor(x / 1e6)).padStart(2, '0')}-${String(x % 1e6).padStart(6, '0')}`;
};
