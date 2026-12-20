// Animierter Hintergrund: das Logo "explodiert" aus der Mitte und verteilt sich über den ganzen Bildschirm.
export function logoBg(host, src) {
  const r = host.getBoundingClientRect(), W = Math.max(300, r.width), H = Math.max(300, r.height);
  const cw = Math.max(150, Math.round(W / 6)), ch = Math.round(cw / 1.5), cols = Math.ceil(W / cw) + 2, rows = Math.ceil(H / ch) + 3;
  const cx = (cols * cw) / 2, cy = (rows * ch) / 2;
  let h = `<div class="lb-grid" style="--cw:${cw}px;--ch:${ch}px;grid-template-columns:repeat(${cols},${cw}px);grid-auto-rows:${ch}px;left:${-cw}px;top:${-ch}px">`;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const dx = cx - (x * cw + cw / 2), dy = cy - (y * ch + ch / 2), dist = Math.hypot(dx, dy) / Math.hypot(cx, cy);
    h += `<i style="--dx:${Math.round(dx)}px;--dy:${Math.round(dy)}px;--dl:${Math.round(dist * 900)}ms"><img src="${src}" alt=""></i>`;
  }
  host.innerHTML = h + '</div><b class="lb-ring"></b><b class="lb-ring r2"></b><b class="lb-ring r3"></b>';
}
