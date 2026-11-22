// Opponent logos for next-game-splash.html and next-game-ig.html (Clark, Nov 22: no white circle, the logo
// sits straight on the page). Most league logos come on a solid white square, so cut away the white that
// touches the edges (white inside the logo stays), soften the cut so no white rim is left, and crop to the logo.
// Reading the pixels needs Chrome started with --disable-web-security --user-data-dir=<folder> (the render
// commands do this); in a normal browser the logo is shown as it comes.
window.cutLogo = img => new Promise(done => {
  const go = () => {
    try {
      const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const im = x.getImageData(0, 0, w, h), d = im.data;      // throws if the pixels can't be read
      const bg = i => d[i + 3] < 40 || Math.min(d[i], d[i + 1], d[i + 2]) >= 232;
      const gone = new Uint8Array(w * h), q = [];
      const push = p => { if (!gone[p] && bg(p * 4)) { gone[p] = 1; q.push(p); } };
      for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); }
      for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
      while (q.length) {
        const p = q.pop(), px = p % w, py = (p - px) / w;
        if (px > 0) push(p - 1); if (px < w - 1) push(p + 1); if (py > 0) push(p - w); if (py < h - 1) push(p + w);
      }
      // edge: within 2 px of the cut, turn leftover white into see-through ("white to alpha")
      const near = p => { const px = p % w, py = (p - px) / w;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const nx = px + dx, ny = py + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && gone[ny * w + nx]) return true; }
        return false; };
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let p = 0; p < w * h; p++) {
        const i = p * 4;
        if (gone[p]) { d[i + 3] = 0; continue; }
        if (near(p)) {
          const a = Math.max(255 - d[i], 255 - d[i + 1], 255 - d[i + 2]) / 255;
          if (a < 1) { for (let k = 0; k < 3; k++) d[i + k] = a ? 255 - (255 - d[i + k]) / a : 0; d[i + 3] = Math.round(d[i + 3] * a); }
        }
        if (d[i + 3] > 16) { const px = p % w, py = (p - px) / w; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
      }
      if (x1 < 0) return done();
      x.putImageData(im, 0, 0);
      const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
      o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
      img.onload = () => done(); img.src = o.toDataURL('image/png');
    } catch (e) { done(); }
  };
  if (img.complete && img.naturalWidth) go(); else { img.onload = go; img.onerror = () => done(); }
});
document.querySelectorAll('img.opp').forEach(i => window.cutLogo(i));
