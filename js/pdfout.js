// PDF auf dem iPad zuverlässig ausgeben: erst ein Dialog mit echten Links (frischer Fingertipp), damit nichts vom Popup-Blocker verschluckt wird.
export function showPdf(bytes, name = 'Dokument.pdf') {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), d = document.createElement('dialog');
  d.innerHTML = `<h2>PDF ist fertig</h2><p class="muted">${name.replace(/[<>&"]/g, '')}</p>
    <a class="btn" href="${url}" target="_blank" rel="noopener">Öffnen und drucken</a>
    <a class="btn sec" href="${url}" download="${name.replace(/[^\w.\- ]/g, '_')}">Speichern</a><button class="sec" data-x>Schließen</button>`;
  document.body.append(d); d.showModal();
  const close = () => { d.close(); }; d.querySelector('[data-x]').onclick = close; d.onclose = () => { d.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  return url;
}
let logoP = null;
export const logoJpeg = () => logoP ||= fetch(new URL('../img/logo.jpg', import.meta.url)).then(r => { if (!r.ok) throw Error('Logo nicht ladbar'); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
