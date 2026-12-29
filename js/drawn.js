// Существо из рисунка: холст для рисования, «надувание» силуэта в 3D-модель
// (форма и цвета — ровно как на рисунке) и анимация нарисованных ног, головы и хвоста.
'use strict';

G.Drawn = { cache: {}, W: 640, H: 480, PAPER: '#f4f1ea' };
G.Drawn.key = (png, view) => G.hash(png).toString(36) + (view === 'front' ? 'f' : 's');
G.Drawn.get = (p) => (p && p.drawing && p.drawing.png ? G.Drawn.cache[G.Drawn.key(p.drawing.png, p.drawing.view)] || null : null);

// Готовит модель для паспорта с рисунком (картинку нужно сначала декодировать).
G.Drawn.prepare = function (p) {
  if (!p || !p.drawing || !p.drawing.png) return Promise.resolve(null);
  const k = G.Drawn.key(p.drawing.png, p.drawing.view);
  if (G.Drawn.cache[k]) return Promise.resolve(G.Drawn.cache[k]);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = G.Drawn.W; c.height = G.Drawn.H;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const d = G.Drawn.analyze(c, p.drawing.view);
        if (d) G.Drawn.cache[k] = d;
        resolve(d);
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('рисунок не загрузился'));
    img.src = p.drawing.png;
  });
};

// Фото -> «рисунок»: вырезаем существо из фона (фон берём по краям картинки),
// получаем PNG с прозрачным фоном, который дальше разбирается как рисунок.
G.Drawn.cutout = function (src) {
  const W = G.Drawn.W, H = G.Drawn.H, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const k = Math.min(W / src.width, H / src.height) * 0.94, w = Math.round(src.width * k), h = Math.round(src.height * k);
  const ox = (W - w) >> 1, oy = (H - h) >> 1;
  ctx.drawImage(src, ox, oy, w, h);
  const im = ctx.getImageData(0, 0, W, H), d = im.data;
  // цвета фона: самые частые цвета по краю фото
  const buckets = new Map(), edge = [];
  const add = (x, y) => { const i = (y * W + x) * 4; edge.push(i); const q = (d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5); const b = buckets.get(q) || { n: 0, r: 0, g: 0, b: 0 }; b.n++; b.r += d[i]; b.g += d[i + 1]; b.b += d[i + 2]; buckets.set(q, b); };
  for (let x = ox; x < ox + w; x += 2) { add(x, oy); add(x, oy + h - 1); }
  for (let y = oy; y < oy + h; y += 2) { add(ox, y); add(ox + w - 1, y); }
  const list = [...buckets.values()].sort((a, b) => b.n - a.n), bg = []; let acc = 0;
  for (const b of list) { bg.push([b.r / b.n, b.g / b.n, b.b / b.n]); acc += b.n; if (acc > edge.length * 0.85 || bg.length >= 8) break; }
  const far = (i) => { let m = 1e9; for (const c of bg) { const dr = d[i] - c[0], dg = d[i + 1] - c[1], db = d[i + 2] - c[2]; const s = dr * dr + dg * dg + db * db; if (s < m) m = s; } return m; };
  // клетки 4x4: насколько клетка непохожа на фон
  const C = 4, GW = W / C, GH = H / C, GN = GW * GH, score = new Float32Array(GN);
  const cc = new Float32Array(GN * 3), farc = (r, g, b) => { let m = 1e9; for (const c of bg) { const s = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (s < m) m = s; } return Math.sqrt(m); };
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const cx = gx * C + 2, cy = gy * C + 2;
    if (cx < ox || cx >= ox + w || cy < oy || cy >= oy + h) continue;
    let r = 0, g = 0, b = 0;
    for (let yy = 0; yy < C; yy++) for (let xx = 0; xx < C; xx++) { const q = ((gy * C + yy) * W + gx * C + xx) * 4; r += d[q]; g += d[q + 1]; b += d[q + 2]; }
    const i = gy * GW + gx; cc[i * 3] = r / 16; cc[i * 3 + 1] = g / 16; cc[i * 3 + 2] = b / 16;
    score[i] = farc(cc[i * 3], cc[i * 3 + 1], cc[i * 3 + 2]);
  }
  // порог: чуть выше «шума» фона
  const vals = [];
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) { const cx = gx * C + 2, cy = gy * C + 2; if (cx >= ox && cx < ox + w && cy >= oy && cy < oy + h) vals.push(score[gy * GW + gx]); }
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  const T = Math.max(40, vals[Math.floor(vals.length * 0.3)] * 1.5);
  const fgc = new Uint8Array(GN); for (let i = 0; i < GN; i++) fgc[i] = score[i] > T ? 1 : 0;
  // связные пятна; лучшее — крупное, контрастное и ближе к центру
  const cdist = (a, b) => Math.hypot(cc[a * 3] - cc[b * 3], cc[a * 3 + 1] - cc[b * 3 + 1], cc[a * 3 + 2] - cc[b * 3 + 2]);
  const lab = new Int32Array(GN).fill(-1), comps = [];
  for (let i = 0; i < GN; i++) {
    if (!fgc[i] || lab[i] >= 0) continue;
    const id = comps.length, cm = { n: 0, s: 0, sx: 0, sy: 0, r: 0, g: 0, b: 0, edge: 0, x0: GW, x1: 0, y0: GH, y1: 0 }, st = [i]; lab[i] = id;
    while (st.length) {
      const j = st.pop(), x = j % GW, y = (j / GW) | 0; cm.n++; cm.s += score[j]; cm.sx += x; cm.sy += y; cm.r += cc[j * 3]; cm.g += cc[j * 3 + 1]; cm.b += cc[j * 3 + 2];
      if (x < cm.x0) cm.x0 = x; if (x > cm.x1) cm.x1 = x; if (y < cm.y0) cm.y0 = y; if (y > cm.y1) cm.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= GW || Y >= GH) continue; const k2 = Y * GW + X; if (fgc[k2] && lab[k2] < 0 && cdist(j, k2) < 40) { lab[k2] = id; st.push(k2); } }
    }
    comps.push(cm);
  }
  if (!comps.length) return null;
  const mx = (ox + w / 2) / C, my = (oy + h / 2) / C, R = Math.max(w, h) / C / 2;
  let best = null, bs = -1;
  comps.forEach((cm, id) => {
    if (cm.n < 20) return;
    const dc = Math.hypot(cm.sx / cm.n - mx, cm.sy / cm.n - my) / R;
    const s = cm.n * (cm.s / cm.n) * Math.max(0.15, 1 - dc);
    if (s > bs) { bs = s; best = id; }
  });
  if (best == null) return null;
  const B = comps[best];
  // крылья и лапы часто отрываются: добавляем пятна, касающиеся рамки главного
  const keep = new Uint8Array(comps.length); keep[best] = 1;
  const col = (cm) => [cm.r / cm.n, cm.g / cm.n, cm.b / cm.n], bc = col(B);
  comps.forEach((cm, id) => { if (id === best || cm.n < 6 || cm.n > B.n) return; const c = col(cm); if (Math.hypot(c[0] - bc[0], c[1] - bc[1], c[2] - bc[2]) > 70) return; if (cm.x1 >= B.x0 - 2 && cm.x0 <= B.x1 + 2 && cm.y1 >= B.y0 - 2 && cm.y0 <= B.y1 + 2) keep[id] = 1; });
  // смыкание (радиус 3 клетки): светлое брюхо или тень не отрывают лапы от тела
  let m = new Uint8Array(GN); for (let i = 0; i < GN; i++) m[i] = lab[i] >= 0 && keep[lab[i]] ? 1 : 0;
  const morph = (src, grow) => { const o = new Uint8Array(GN); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { let v = grow ? 0 : 1; for (let dy = -3; dy <= 3 && v !== (grow ? 1 : 0); dy++) for (let dx = -3; dx <= 3; dx++) { if (dx * dx + dy * dy > 10) continue; const X = x + dx, Y = y + dy; const s = X < 0 || Y < 0 || X >= GW || Y >= GH ? 0 : src[Y * GW + X]; if (grow && s) { v = 1; break; } if (!grow && !s) { v = 0; break; } } o[y * GW + x] = v; } return o; };
  m = morph(morph(m, true), false);
  let fg = 0;
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const i = gy * GW + gx, on = !!m[i];
    if (on) fg++;
    for (let yy = 0; yy < C; yy++) for (let xx = 0; xx < C; xx++) d[((gy * C + yy) * W + gx * C + xx) * 4 + 3] = on ? 255 : 0;
  }
  const frac = fg / (w * h / (C * C));
  if (frac < 0.01 || frac > 0.8) return null; // существо не отделилось от фона
  ctx.putImageData(im, 0, 0);
  // в сохранении храним вдвое меньшую копию: модель строится так же, а сохранение лёгкое
  const sm = document.createElement('canvas'); sm.width = W / 2; sm.height = H / 2;
  sm.getContext('2d').drawImage(cv, 0, 0, sm.width, sm.height);
  return sm.toDataURL('image/webp', 0.9).startsWith('data:image/webp') ? sm.toDataURL('image/webp', 0.9) : sm.toDataURL('image/png');
};

// ---------- Разбор рисунка: силуэт, толщина, части тела ----------
G.Drawn.analyze = function (cv, view) {
  const front = view === 'front';
  const W = cv.width, H = cv.height, C = 4, GW = W / C, GH = H / C, N = GW * GH;
  const px = cv.getContext('2d').getImageData(0, 0, W, H).data;
  const ink = new Uint8Array(N);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    let n = 0;
    for (let yy = 0; yy < C; yy++) for (let xx = 0; xx < C; xx++) if (px[((gy * C + yy) * W + gx * C + xx) * 4 + 3] > 40) n++;
    if (n >= 2) ink[gy * GW + gx] = 1;
  }
  const at = (x, y) => y * GW + x;
  // закрываем маленькие щели в контуре, заливаем «снаружи» от краёв
  const dil = new Uint8Array(N);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (!ink[at(x, y)]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < GW && Y < GH) dil[at(X, Y)] = 1; }
  }
  const out = new Uint8Array(N), q = [];
  const push = (i) => { if (!out[i] && !dil[i]) { out[i] = 1; q.push(i); } };
  for (let x = 0; x < GW; x++) { push(at(x, 0)); push(at(x, GH - 1)); }
  for (let y = 0; y < GH; y++) { push(at(0, y)); push(at(GW - 1, y)); }
  while (q.length) { const i = q.pop(), x = i % GW, y = (i / GW) | 0; if (x > 0) push(i - 1); if (x < GW - 1) push(i + 1); if (y > 0) push(i - GW); if (y < GH - 1) push(i + GW); }
  let inside = new Uint8Array(N);
  for (let i = 0; i < N; i++) inside[i] = out[i] ? 0 : 1;
  // снимаем кольцо расширения, где нет краски
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = at(x, y); if (!inside[i] || ink[i]) continue;
    if ((x > 0 && out[i - 1]) || (x < GW - 1 && out[i + 1]) || (y > 0 && out[i - GW]) || (y < GH - 1 && out[i + GW])) inside[i] = 0;
  }
  // компоненты: оставляем самую большую (и крупные рядом)
  const lab = new Int32Array(N).fill(-1), sizes = [];
  for (let i = 0; i < N; i++) {
    if (!inside[i] || lab[i] >= 0) continue;
    const id = sizes.length; let n = 0; const st = [i]; lab[i] = id;
    while (st.length) { const j = st.pop(); n++; const x = j % GW, y = (j / GW) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x < GW - 1 ? j + 1 : -1, y > 0 ? j - GW : -1, y < GH - 1 ? j + GW : -1]) if (k >= 0 && inside[k] && lab[k] < 0) { lab[k] = id; st.push(k); } }
    sizes.push(n);
  }
  if (!sizes.length) return null;
  const big = Math.max(...sizes);
  if (big < 40) return null;
  for (let i = 0; i < N; i++) if (inside[i] && sizes[lab[i]] < big * 0.25) inside[i] = 0;
  // рамка
  let x0 = GW, x1 = -1, y0 = GH, y1 = -1;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (inside[at(x, y)]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // расстояние до края (фаска 3-4) и радиус «трубки» в каждой точке
  const dist = new Float32Array(N);
  for (let i = 0; i < N; i++) dist[i] = inside[i] ? 1e6 : 0;
  const relax = (i, j, w) => { if (dist[j] + w < dist[i]) dist[i] = dist[j] + w; };
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const i = at(x, y); if (!inside[i]) continue;
    if (x === 0 || y === 0) { dist[i] = Math.min(dist[i], 3); continue; }
    relax(i, i - 1, 3); relax(i, i - GW, 3); relax(i, i - GW - 1, 4); if (x < GW - 1) relax(i, i - GW + 1, 4); }
  for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) { const i = at(x, y); if (!inside[i]) continue;
    if (x === GW - 1 || y === GH - 1) { dist[i] = Math.min(dist[i], 3); continue; }
    relax(i, i + 1, 3); relax(i, i + GW, 3); relax(i, i + GW + 1, 4); if (x > 0) relax(i, i + GW - 1, 4); }
  for (let i = 0; i < N; i++) dist[i] /= 3;
  const rl = new Float32Array(N);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = at(x, y), r = dist[i]; if (!inside[i]) continue;
    const R = Math.ceil(r), r2 = r * r;
    for (let dy = -R; dy <= R; dy++) { const Y = y + dy; if (Y < 0 || Y >= GH) continue;
      for (let dx = -R; dx <= R; dx++) { const X = x + dx; if (X < 0 || X >= GW || dx * dx + dy * dy > r2) continue; const j = at(X, Y); if (r > rl[j]) rl[j] = r; } }
  }
  const hc = new Float32Array(N);
  for (let i = 0; i < N; i++) if (inside[i]) { const d = Math.min(dist[i], rl[i]); hc[i] = Math.sqrt(Math.max(0, 2 * d * rl[i] - d * d)); }

  // ---- ноги: ряды снизу, где силуэт распадается на несколько частей
  const runs = (y) => { const r = []; let s = -1; for (let x = x0; x <= x1 + 1; x++) { const v = x <= x1 && inside[at(x, y)]; if (v && s < 0) s = x; if (!v && s >= 0) { r.push([s, x - 1]); s = -1; } } return r; };
  let legTop = -1;
  if (bh > 8) for (let y = y1; y >= y0 + bh * 0.35; y--) { const r = runs(y); if (r.length === 1 && r[0][1] - r[0][0] + 1 >= bw * 0.4) { legTop = y; break; } }
  const legs = [], legLab = new Int32Array(N).fill(-1);
  const compsBelow = (top, allow) => {
    const lab = new Uint8Array(N), res = [];
    for (let i = 0; i < N; i++) {
      if (!inside[i] || ((i / GW) | 0) <= top || lab[i] || !allow(i)) continue;
      const cells = [], st = [i]; lab[i] = 1; let sx = 0, maxY = 0, lx0 = GW, lx1 = 0;
      while (st.length) { const j = st.pop(), x = j % GW, yy = (j / GW) | 0; cells.push(j); sx += x; if (yy > maxY) maxY = yy; if (x < lx0) lx0 = x; if (x > lx1) lx1 = x;
        for (const k of [x > 0 ? j - 1 : -1, x < GW - 1 ? j + 1 : -1, j - GW, yy < GH - 1 ? j + GW : -1]) if (k >= 0 && inside[k] && !lab[k] && ((k / GW) | 0) > top && allow(k)) { lab[k] = 1; st.push(k); } }
      res.push({ cells, n: cells.length, cx: sx / cells.length, maxY, x0: lx0, x1: lx1 });
    }
    return res;
  };
  if (legTop > 0 && legTop < y1 - 2) {
    for (const L of compsBelow(legTop, () => true).filter(L => L.n >= 4 && L.maxY >= y1 - bh * 0.15)) {
      // пара ног, нарисованных слитно сверху, делится там, где они расходятся
      const set = new Uint8Array(N); L.cells.forEach(i => { set[i] = 1; });
      const rr = (y) => { let n = 0, on = false; for (let x = L.x0; x <= L.x1 + 1; x++) { const v = x <= L.x1 && set[at(x, y)]; if (v && !on) n++; on = v; } return n; };
      let yS = -1; for (let y = L.maxY; y > legTop; y--) { if (rr(y) >= 2) yS = y; else break; }
      let parts = null;
      if (yS > 0 && L.maxY - yS >= 0.45 * (L.maxY - legTop)) { const sub = compsBelow(yS - 1, i => set[i]).filter(S => S.n >= 3); if (sub.length >= 2) parts = sub.map(S => Object.assign(S, { top: yS - 1 })); }
      (parts || [Object.assign(L, { top: legTop })]).forEach(S => legs.push(S));
    }
    legs.sort((a, b) => a.cx - b.cx);
    legs.forEach((L, k) => { L.phase = k % 2 ? Math.PI : 0; L.cells.forEach(i => { legLab[i] = k; }); });
  }
  const bodyBottom = legs.length ? legTop : y1;
  // голова — правый край (рисуем мордой вправо), хвост — левый
  const xh = x0 + bw * 0.7, xt = x0 + bw * 0.24;
  const meanY = (cond) => { let s = 0, n = 0; for (let y = y0; y <= bodyBottom; y++) for (let x = x0; x <= x1; x++) if (inside[at(x, y)] && cond(x)) { s += y; n++; } return n ? s / n : (y0 + bodyBottom) / 2; };
  const headY = meanY(x => x > xh), tailY = meanY(x => x < xt);
  const yNeck = y0 + (bodyBottom - y0) * 0.45;   // спереди: голова — верхняя часть

  // ---- сетка: вершины в углах клеток, лицевая и задняя стороны сходятся на контуре
  const CW = GW + 1, CH = GH + 1;
  const cell = (x, y) => (x >= 0 && y >= 0 && x < GW && y < GH) ? inside[at(x, y)] : 0;
  const vf = new Int32Array(CW * CH).fill(-1), vb = new Int32Array(CW * CH).fill(-1);
  const P = [], UV = [], CX = [], CY = [];
  const s = 1.3 / Math.max(bw, bh), depthK = 0.85;
  const zc = (x0 + x1 + 1) / 2, yb = y1 + 1;
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    const a = cell(cx - 1, cy - 1), b = cell(cx, cy - 1), c = cell(cx - 1, cy), d = cell(cx, cy);
    if (!(a || b || c || d)) continue;
    const edge = !(a && b && c && d);
    let h = 0;
    if (!edge) h = (hc[at(cx - 1, cy - 1)] + hc[at(cx, cy - 1)] + hc[at(cx - 1, cy)] + hc[at(cx, cy)]) / 4;
    const k = cy * CW + cx;
    const add = (hx) => { if (front) P.push((cx - zc) * s, (yb - cy) * s, hx * s * depthK); else P.push(hx * s * depthK, (yb - cy) * s, (cx - zc) * s); UV.push(cx * C / W, 1 - cy * C / H); CX.push(cx); CY.push(cy); return P.length / 3 - 1; };
    vf[k] = add(h); vb[k] = edge ? vf[k] : add(-h);
  }
  const I = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (!inside[at(x, y)]) continue;
    const a = y * CW + x, b = a + 1, c = a + CW + 1, d = a + CW;
    I.push(vf[a], vf[d], vf[c], vf[a], vf[c], vf[b]);
    I.push(vb[a], vb[c], vb[d], vb[a], vb[b], vb[c]);
  }
  const nv = P.length / 3;
  const pos = new Float32Array(P);
  // сглаживание (лапласиан), чтобы убрать «лесенку» сетки
  const nb = Array.from({ length: nv }, () => new Set());
  for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) { const u = I[i + e], v = I[i + (e + 1) % 3]; nb[u].add(v); nb[v].add(u); }
  const nbs = nb.map(st => Array.from(st));
  for (let it = 0; it < 4; it++) {
    const np = pos.slice();
    for (let v = 0; v < nv; v++) { const L = nbs[v]; if (!L.length) continue; let sx = 0, sy = 0, sz = 0; for (const u of L) { sx += pos[u * 3]; sy += pos[u * 3 + 1]; sz += pos[u * 3 + 2]; }
      const k = 0.5; np[v * 3] += (sx / L.length - pos[v * 3]) * k; np[v * 3 + 1] += (sy / L.length - pos[v * 3 + 1]) * k; np[v * 3 + 2] += (sz / L.length - pos[v * 3 + 2]) * k; }
    pos.set(np);
  }
  // ориентация граней наружу: лицевая сторона смотрит в +x (сбоку) или +z (спереди)
  { const a = I[0], b = I[1], c = I[2], u = [0, 1, 2].map(k => pos[b * 3 + k] - pos[a * 3 + k]), w = [0, 1, 2].map(k => pos[c * 3 + k] - pos[a * 3 + k]);
    const n = front ? u[0] * w[1] - u[1] * w[0] : u[1] * w[2] - u[2] * w[1];
    if (n < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
  // веса частей тела на вершинах
  const legIdx = new Int8Array(nv).fill(-1), wl = new Float32Array(nv), wh = new Float32Array(nv), wt = new Float32Array(nv);
  const sm = (t) => { t = G.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const B = Math.max(2, bh * 0.06);
  for (let v = 0; v < nv; v++) {
    const cx = CX[v], cy = CY[v];
    if (legs.length && cy > legTop - B) {
      let li = -1;
      for (const [xx, yy] of [[cx - 1, cy - 1], [cx, cy - 1], [cx - 1, cy], [cx, cy]]) if (xx >= 0 && yy >= 0 && xx < GW && yy < GH && legLab[at(xx, yy)] >= 0) { li = legLab[at(xx, yy)]; break; }
      if (li < 0) { let best = 1e9; legs.forEach((L, k) => { if (cx >= L.x0 - 1 && cx <= L.x1 + 2) { const dd = Math.abs(cx - L.cx); if (dd < best) { best = dd; li = k; } } }); }
      if (li >= 0) { legIdx[v] = li; wl[v] = sm((cy - (legs[li].top - B)) / (2 * B)); }
    }
    const free = 1 - wl[v];
    wh[v] = (front ? sm((yNeck - cy) / (bh * 0.08)) : sm((cx - xh) / (bw * 0.1))) * free;
    wt[v] = front ? 0 : sm((xt - cx) / (bw * 0.12)) * free;
  }
  const toY = (cy) => (yb - cy) * s, toZ = (cx) => (cx - zc) * s;
  // текстура: сам рисунок на «бумаге»
  const tc = document.createElement('canvas'); tc.width = W; tc.height = H;
  const tg = tc.getContext('2d'); tg.fillStyle = G.Drawn.PAPER; tg.fillRect(0, 0, W, H);
  for (const r of [8, 5, 3]) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; tg.drawImage(cv, Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)); }   // краска чуть заходит за контур
  tg.drawImage(cv, 0, 0);
  let maxH = 0; for (let v = 0; v < nv; v++) maxH = Math.max(maxH, Math.abs(pos[v * 3]));
  return {
    pos, uv: new Float32Array(UV), index: new Uint32Array(I), legIdx, wl, wh, wt, texCanvas: tc,
    legs: legs.map(L => ({ py: toY(L.top), pz: front ? 0 : toZ(L.cx + 0.5), phase: L.phase })),
    head: front ? { py: toY(yNeck), pz: 0 } : { py: toY(headY), pz: toZ(xh) }, tail: front ? { py: 0, pz: 0 } : { py: toY(tailY), pz: toZ(xt) }, front,
    height: bh * s, length: bw * s, depth: maxH * 2, legLen: legs.length ? (y1 + 1 - legTop) * s : 0,
  };
};

// ---------- Модель и анимация ----------
G.buildDrawnModel = function (p) {
  const d = G.Drawn.get(p); if (!d) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(d.pos.slice(), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  geo.setIndex(new THREE.BufferAttribute(d.index, 1));
  geo.computeVertexNormals();
  if (!d.tex) { d.tex = new THREE.CanvasTexture(d.texCanvas); d.tex.encoding = THREE.sRGBEncoding; d.tex.anisotropy = 4; }
  const m = new THREE.MeshStandardMaterial({ map: d.tex, roughness: 0.92, metalness: 0 });
  if (p.glow) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = d.tex; m.emissiveIntensity = 0.35; }
  m.userData.baseEmissive = m.emissive.clone(); m.userData.baseEmissiveIntensity = m.emissiveIntensity; m.userData.baseOpacity = 1;
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true;
  const group = new THREE.Group(), scaleG = new THREE.Group(), bodyG = new THREE.Group();
  group.add(scaleG); scaleG.add(bodyG); bodyG.add(mesh);
  scaleG.scale.setScalar(p.size);
  const headG = new THREE.Object3D(); headG.position.set(0, d.front ? d.height * 0.8 : d.head.py, d.front ? d.depth * 0.5 : d.head.pz + d.length * 0.15); bodyG.add(headG);
  return {
    group, scaleG, bodyG, headG, mesh, drawn: d, mats: [m], body: p.body,
    legs: [], arms: [], tails: [], ears: [], wings: [], segments: [], fins: [],
    height: d.height * p.size, radius: G.clamp(Math.max(d.front ? d.depth : d.length, 0.5) * 0.38, 0.3, 0.9) * p.size, eyeH: d.height * 0.85,
    st: { nod: 0, yaw: 0, n: 0 },
  };
};

G.animateDrawn = function (rig, s, dt) {
  const d = rig.drawn, st = rig.st, mv = Math.min(1, s.move || 0), t = s.time || 0, a = s.axes || {};
  const lay = G.animLayer(rig, s, dt);
  let nod = lay.pitch || 0;
  if (s.pose === 'shy') nod += 0.25; else if (s.pose === 'proud') nod -= 0.15; else if (s.pose === 'angry') nod += 0.1;
  if (s.attack > 0) nod += Math.sin(s.attack * Math.PI) * 0.35;
  if (s.sleep) nod += 0.45;
  nod += Math.sin(t * 2.1) * 0.03 + Math.sin((s.phase || 0) * 2) * 0.04 * mv;
  st.nod = G.damp(st.nod, nod, 8, dt);
  st.yaw = G.damp(st.yaw, G.clamp(s.look || 0, -0.8, 0.8), 5, dt);
  const play = Math.max(0, a.playfulness || 0);
  const tailYaw = Math.sin(t * (3 + mv * 5 + play * 5)) * (0.18 + play * 0.3 + (s.happy ? 0.3 : 0));
  const tailUp = s.pose === 'shy' ? -0.35 : s.pose === 'proud' ? 0.25 : Math.sin(t * 1.7) * 0.04;
  const flying = s.fly || s.glide;
  const ang = d.legs.map((L, i) => flying ? (i < d.legs.length / 2 ? -0.5 : 0.5) : s.air ? -0.35 : Math.sin((s.phase || 0) + L.phase) * 0.55 * mv);
  rig.bodyG.position.y = Math.abs(Math.sin(s.phase || 0)) * 0.035 * mv * d.height;
  rig.bodyG.rotation.z = Math.sin(s.phase || 0) * 0.025 * mv;
  // деформация вершин по весам частей
  const P = rig.mesh.geometry.attributes.position, A = P.array, B = d.pos, nv = B.length / 3;
  const cn = Math.cos(st.nod), sn = Math.sin(st.nod), cyw = Math.cos(st.yaw), syw = Math.sin(st.yaw);
  const ct = Math.cos(tailUp), stt = Math.sin(tailUp), cw = Math.cos(tailYaw), sw = Math.sin(tailYaw);
  const lc = ang.map(Math.cos), ls = ang.map(Math.sin);
  const hp = d.head, tp = d.tail;
  for (let v = 0; v < nv; v++) {
    let x = B[v * 3], y = B[v * 3 + 1], z = B[v * 3 + 2];
    const li = d.legIdx[v], w = d.wl[v];
    if (li >= 0 && w > 0) { const L = d.legs[li], yy = y - L.py, zz = z - L.pz, c = 1 + (lc[li] - 1) * w, s2 = ls[li] * w;
      y = L.py + yy * c - zz * s2; z = L.pz + yy * s2 + zz * c; }
    const h = d.wh[v];
    if (h > 0) { const yy = y - hp.py, zz = z - hp.pz, c = 1 + (cn - 1) * h, s2 = sn * h;
      let ny = hp.py + yy * c - zz * s2, nz = hp.pz + yy * s2 + zz * c;
      const c2 = 1 + (cyw - 1) * h, s3 = syw * h, z2 = nz - hp.pz;
      const nx = x * c2 + z2 * s3; nz = hp.pz - x * s3 + z2 * c2; x = nx; y = ny; z = nz; }
    const tw = d.wt[v];
    if (tw > 0) { const yy = y - tp.py, zz = z - tp.pz, c = 1 + (ct - 1) * tw, s2 = -stt * tw;
      let ny = tp.py + yy * c - zz * s2, nz = tp.pz + yy * s2 + zz * c;
      const c2 = 1 + (cw - 1) * tw, s3 = sw * tw, z2 = nz - tp.pz;
      const nx = x * c2 + z2 * s3; nz = tp.pz - x * s3 + z2 * c2; x = nx; y = ny; z = nz; }
    A[v * 3] = x; A[v * 3 + 1] = y; A[v * 3 + 2] = z;
  }
  P.needsUpdate = true;
  if ((st.n++ & 1) === 0) rig.mesh.geometry.computeVertexNormals();
};

// ---------- Холст для рисования ----------
G.DrawPad = function (canvas, tools) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const pad = { canvas, ctx, color: '#2a2320', size: 10, tool: 'brush', undo: [], drawn: false };
  const snap = () => { pad.undo.push(ctx.getImageData(0, 0, canvas.width, canvas.height)); if (pad.undo.length > 25) pad.undo.shift(); };
  const pt = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
  let down = false, last = null;
  const line = (a, b) => {
    ctx.save();
    ctx.globalCompositeOperation = pad.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = pad.color; ctx.lineWidth = pad.tool === 'eraser' ? pad.size * 2.2 : pad.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x + 0.01, b.y); ctx.stroke(); ctx.restore();
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    const p = pt(e); snap(); pad.drawn = true;
    if (pad.tool === 'fill') { pad.fill(p.x | 0, p.y | 0); return; }
    down = true; last = p; line(p, p);
  });
  canvas.addEventListener('pointermove', (e) => { if (!down) return; const p = pt(e); line(last, p); last = p; });
  const up = () => { down = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  pad.fill = function (x, y) {
    const W = canvas.width, H = canvas.height, img = ctx.getImageData(0, 0, W, H), D = img.data;
    const c = new THREE.Color(pad.color), R = Math.round(c.r * 255), Gc = Math.round(c.g * 255), Bc = Math.round(c.b * 255);
    const i0 = (y * W + x) * 4, empty = D[i0 + 3] < 128;
    const r0 = D[i0], g0 = D[i0 + 1], b0 = D[i0 + 2];
    const same = (i) => empty ? D[i + 3] < 128 : D[i + 3] >= 128 && Math.abs(D[i] - r0) + Math.abs(D[i + 1] - g0) + Math.abs(D[i + 2] - b0) < 90;
    const seen = new Uint8Array(W * H), stack = [y * W + x];
    const mark = [], filled = new Uint8Array(W * H);
    while (stack.length) {
      const k = stack.pop(); if (seen[k]) continue; seen[k] = 1;
      if (!same(k * 4)) continue;
      mark.push(k); filled[k] = 1;
      const xx = k % W, yy = (k / W) | 0;
      if (xx > 0) stack.push(k - 1); if (xx < W - 1) stack.push(k + 1); if (yy > 0) stack.push(k - W); if (yy < H - 1) stack.push(k + W);
    }
    if (mark.length > W * H * 0.6) { pad.undo.pop(); return false; }   // залили бы весь фон — отменяем
    const put = (k) => { const i = k * 4; D[i] = R; D[i + 1] = Gc; D[i + 2] = Bc; D[i + 3] = 255; };
    mark.forEach(put);
    // заходим на полупрозрачный край линии, чтобы не было белой каймы
    for (const k of mark) { const xx = k % W, yy = (k / W) | 0;
      for (const n of [xx > 0 ? k - 1 : -1, xx < W - 1 ? k + 1 : -1, yy > 0 ? k - W : -1, yy < H - 1 ? k + W : -1]) if (n >= 0 && !filled[n] && D[n * 4 + 3] < 250 && D[n * 4 + 3] > 0) put(n); }
    ctx.putImageData(img, 0, 0);
    return true;
  };
  pad.undoLast = () => { const s = pad.undo.pop(); if (s) ctx.putImageData(s, 0, 0); };
  pad.clear = () => { snap(); ctx.clearRect(0, 0, canvas.width, canvas.height); pad.drawn = false; };
  pad.isEmpty = () => { const D = ctx.getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < D.length; i += 16) if (D[i] > 40) return false; return true; };
  pad.toPNG = () => canvas.toDataURL('image/png');
  return pad;
};
