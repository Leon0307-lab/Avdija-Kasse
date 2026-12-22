// Kleiner PDF-Baukasten (A4, Helvetica, JPEG-Logo, Code 128) ohne Fremdbibliothek. Maße in mm, y läuft nach unten.
import { textW, win, code128, jpegSize } from '../kasse/etiketten.js';
const PT = 72 / 25.4, H = 297, f3 = n => (+n).toFixed(3), X = v => f3(v * PT), Y = v => f3((H - v) * PT), col = c => c.map(v => (v / 255).toFixed(3)).join(' ');
const hex = s => [...s].map(ch => win(ch).toString(16).padStart(2, '0')).join('');
export const COL = { navy: [16, 35, 63], blue: [47, 111, 189], ink: [20, 24, 32], grey: [110, 118, 130], line: [200, 207, 218], red: [192, 57, 43], white: [255, 255, 255], soft: [241, 244, 249] };

export class Pdf {
  constructor(jpeg) { this.pages = []; this.cur = 0; this.jpeg = jpeg; this.size = jpeg ? jpegSize(jpeg) : null; this.add(); }
  add() { this.pages.push(''); this.cur = this.pages.length - 1; return this; }
  get o() { return this.cur; }
  on(i, fn) { const k = this.cur; this.cur = i; fn(this); this.cur = k; return this; }
  op(s) { this.pages[this.o] += s; return this; }
  rect(x, y, w, h, c, stroke = 0) { return this.op(stroke ? `${stroke * PT} w ${col(c)} RG ${X(x)} ${Y(y + h)} ${f3(w * PT)} ${f3(h * PT)} re S\n` : `${col(c)} rg ${X(x)} ${Y(y + h)} ${f3(w * PT)} ${f3(h * PT)} re f\n`); }
  rrect(x, y, w, h, r, c, stroke = 0) {
    const R = r * PT, k = 0.5523 * R, x0 = x * PT, x1 = (x + w) * PT, y0 = (H - y - h) * PT, y1 = (H - y) * PT, f = f3;
    const path = `${f(x0 + R)} ${f(y0)} m ${f(x1 - R)} ${f(y0)} l ${f(x1 - R + k)} ${f(y0)} ${f(x1)} ${f(y0 + R - k)} ${f(x1)} ${f(y0 + R)} c ${f(x1)} ${f(y1 - R)} l ${f(x1)} ${f(y1 - R + k)} ${f(x1 - R + k)} ${f(y1)} ${f(x1 - R)} ${f(y1)} c ${f(x0 + R)} ${f(y1)} l ${f(x0 + R - k)} ${f(y1)} ${f(x0)} ${f(y1 - R + k)} ${f(x0)} ${f(y1 - R)} c ${f(x0)} ${f(y0 + R)} l ${f(x0)} ${f(y0 + R - k)} ${f(x0 + R - k)} ${f(y0)} ${f(x0 + R)} ${f(y0)} c`;
    return this.op(stroke ? `${stroke * PT} w ${col(c)} RG ${path} S\n` : `${col(c)} rg ${path} f\n`);
  }
  line(x1, y1, x2, y2, w = 0.2, c = COL.ink, dash = null) { return this.op(`${dash ? `[${dash.map(d => d * PT).join(' ')}] 0 d ` : ''}${w * PT} w ${col(c)} RG ${X(x1)} ${Y(y1)} m ${X(x2)} ${Y(y2)} l S${dash ? ' [] 0 d' : ''}\n`); }
  // Text: y ist die Grundlinie. align: l, r, c (x = linke, rechte Kante oder Mitte).
  text(x, y, s, size = 10, { bold = false, c = COL.ink, align = 'l' } = {}) {
    s = String(s ?? ''); const w = textW(s, size, bold), px = align === 'r' ? x - w : align === 'c' ? x - w / 2 : x;
    return this.op(`${col(c)} rg BT /${bold ? 'F2' : 'F1'} ${size.toFixed(2)} Tf ${X(px)} ${Y(y)} Td <${hex(s)}> Tj ET\n`);
  }
  // Zeilenumbruch auf Breite w, gibt die Zahl der Zeilen zurück.
  wrap(x, y, s, w, size, o = {}, lead = size * 0.4) {
    const words = String(s ?? '').split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (textW(t, size, !!o.bold) <= w || !cur) cur = t; else { lines.push(cur); cur = wd; } }
    if (cur) lines.push(cur); lines.forEach((l, i) => this.text(x, y + i * lead, l, size, o)); return lines.length;
  }
  image(x, y, w, h) { return this.jpeg ? this.op(`q ${f3(w * PT)} 0 0 ${f3(h * PT)} ${X(x)} ${Y(y + h)} cm /Im1 Do Q\n`) : this; }
  // Code 128: m = Modulbreite in mm. Gibt die Gesamtbreite zurück.
  bars(x, y, h, value, m, c = [0, 0, 0]) {
    const b = code128(value); let cx = x, o = `${col(c)} rg\n`;
    b.widths.forEach((w, i) => { if (i % 2 === 0) o += `${X(cx)} ${Y(y + h)} ${f3(w * m * PT)} ${f3(h * PT)} re\n`; cx += w * m; });
    this.op(o + 'f\n'); return b.modules * m;
  }
  barsWidth(value, m) { return code128(value).modules * m; }
  // DIN 5008: Falzmarken bei 105 und 210 mm, Lochmarke bei 148,5 mm
  din() { this.line(5, 105, 11, 105, 0.3, COL.grey); this.line(5, 210, 11, 210, 0.3, COL.grey); return this.line(5, 148.5, 13, 148.5, 0.3, COL.grey); }
  build() {
    const enc = new TextEncoder(), objs = [], n = this.pages.length;
    const add = b => objs.push(b) && objs.length;
    add('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
    add(`<< /Type /Pages /Kids [${this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`);
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    add(this.jpeg ? { dict: `<< /Type /XObject /Subtype /Image /Width ${this.size.w} /Height ${this.size.h} /ColorSpace ${this.size.comps === 1 ? '/DeviceGray' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`, data: this.jpeg } : '<< >>');
    for (const s of this.pages) {
      const k = objs.length + 1;
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.890] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents ${k + 1} 0 R >>`);
      add({ dict: '<<', data: enc.encode(s) });
    }
    const out = [], offs = []; let len = 0;
    const put = b => { const u = typeof b === 'string' ? enc.encode(b) : b; out.push(u); len += u.length; };
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    objs.forEach((o, i) => {
      offs.push(len); put(`${i + 1} 0 obj\n`);
      if (typeof o === 'string') put(o); else { put(`${o.dict}${o.dict === '<<' ? '' : ' '}/Length ${o.data.length} >>\nstream\n`); put(o.data); put('\nendstream'); }
      put('\nendobj\n');
    });
    const xr = len;
    put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`);
    const all = new Uint8Array(len); let p = 0; for (const u of out) { all.set(u, p); p += u.length; } return all;
  }
}
