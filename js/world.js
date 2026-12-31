// Мир из пяти зон: Тёмный лес, Зеркальное озеро, Туманные горы, Грибная долина, Древние руины.
// Рельеф и расстановка — здесь; модели деревьев, камней, грибов и руин — из Blender (assets/map.glb).
// Без map.glb мир собирается из простых фигур.
'use strict';

G.WORLD_R = 290;
G.WATER_Y = -3.2;

G.ZONES = {
  forest:    { name: 'Тёмный лес',       x: -15,  z: 15,   ground: [0x12302a, 0x1c3f24], species: ['лиса', 'волк', 'олень', 'сова', 'ёжик', 'рысь', 'кролик', 'медведь', 'единорог', 'кошка'] },
  lake:      { name: 'Зеркальное озеро', x: 118,  z: -12,  ground: [0x1d3a32, 0x2c3e34], species: ['рыба', 'лягушка', 'черепаха', 'змея', 'осьминог', 'птица', 'ящерица'] },
  mountains: { name: 'Туманные горы',    x: 5,    z: -140, ground: [0x2a3038, 0x343a44], species: ['голем', 'дракон', 'медведь', 'птица', 'феникс', 'волк', 'ящерица'] },
  mushroom:  { name: 'Грибная долина',   x: -125, z: 80,   ground: [0x231a33, 0x2d2440], species: ['бабочка', 'паук', 'гном', 'жук', 'гусеница', 'лягушка', 'мышь'] },
  ruins:     { name: 'Древние руины',    x: 80,   z: 125,  ground: [0x2c2c24, 0x37352a], species: ['летучая мышь', 'кошка', 'ящерица', 'обезьянка', 'змея', 'голем', 'феникс'] },
  ocean:     { name: 'Глубокий океан',   x: -10,  z: 178,  ground: [0x2a3a3a, 0x30443f], species: ['рыба', 'осьминог', 'черепаха', 'птица', 'ящерица'] },
  meadow:    { name: 'Цветущий луг',     x: -140, z: -60,  ground: [0x2a4a22, 0x3a5a26], species: ['кролик', 'олень', 'единорог', 'бабочка', 'мышь', 'птица', 'ёжик', 'лиса', 'волк'] },
  desert:    { name: 'Знойная пустыня',  x: 235,  z: 40,   ground: [0x6a5434, 0x806a44], species: ['змея', 'ящерица', 'жук', 'паук', 'рысь', 'лиса', 'птица'], looks: ['золотая', 'рыжая', 'чешуйчатая'] },
  swamp:     { name: 'Туманное болото',  x: -190, z: 160,  ground: [0x1b2818, 0x283220], species: ['лягушка', 'змея', 'ящерица', 'черепаха', 'жук', 'гусеница', 'летучая мышь'], looks: ['зелёная', 'теневая', 'чешуйчатая'] },
  volcano:   { name: 'Огненный вулкан',  x: 175,  z: -175, ground: [0x1c1616, 0x2c1e1a], species: ['дракон', 'феникс', 'голем', 'ящерица', 'жук', 'змея'], looks: ['огненная', 'каменная', 'чёрная'] },
  canopy:    { name: 'Лес великанов',    x: -70,  z: -105, ground: [0x15301e, 0x21402a], species: ['обезьянка', 'сова', 'птица', 'рысь', 'кошка', 'летучая мышь', 'феникс', 'дракон', 'ящерица', 'змея', 'бабочка'], looks: ['зелёная', 'пушистая', 'золотая'] },
  tundra:    { name: 'Ледяная тундра',   x: -170, z: -185, ground: [0x7a8598, 0x93a0b4], species: ['волк', 'медведь', 'сова', 'олень', 'кролик', 'лиса', 'птица'], looks: ['белая', 'ледяная', 'пушистая', 'серебристая'] },
};
// Вулкан: конус с кратером и лавой внутри
G.VOLCANO = { x: 175, z: -175, r: 74, crater: 12, peak: 50 };
// Река с гор через лес в озеро, каменные столбы для летунов.
G.RIVER = [[-125, -52], [-90, -44], [-55, -52], [-20, -62], [15, -60], [45, -52], [75, -36], [100, -22], [112, -16]];
G.PILLARS = [[58, -150, 6, 34], [76, -127, 5, 44], [44, -172, 6.5, 52], [92, -153, 5.5, 40], [70, -178, 5, 58], [30, -128, 4.5, 30]];
G.riverDist = function (x, z) {
  let best = 1e9;
  const R = G.RIVER;
  for (let i = 0; i < R.length - 1; i++) {
    const ax = R[i][0], az = R[i][1], bx = R[i + 1][0], bz = R[i + 1][1];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = G.clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) best = d;
  }
  return best;
};
G.LAKE = { x: 118, z: -12, r: 54 };
// Океан на юге: глубокий, с рифами, у края мира — морские скалы
G.OCEAN = { x: -10, z: 168, r: 72 };
G.Ponds = [G.LAKE, { x: -40, z: 70, r: 11 }, { x: -150, z: 40, r: 9 }, { x: 30, z: 60, r: 8 }, { x: 228, z: 52, r: 11 }, { x: -160, z: -172, r: 13 }];
// водопои (родники) по всем землям, подальше от озёр и рек — считаются ниже, после уступов
G.SPRINGS = [];
// океан тянется на юг до края мира
G.oceanDist = (x, z) => Math.hypot(x - G.OCEAN.x, z - G.clamp(z, G.OCEAN.z, G.OCEAN.z + 160));

const smooth = (e0, e1, x) => { const t = G.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// Ближайшая зона (с искажением границ шумом) и веса для плавных переходов.
G.zoneWeights = function (x, z) {
  const wx = x + (G.noise2(x * 0.012 + 3, z * 0.012) - 0.5) * 50, wz = z + (G.noise2(x * 0.012, z * 0.012 + 7) - 0.5) * 50;
  const out = {}; let sum = 0;
  for (const k in G.ZONES) { const Z = G.ZONES[k]; const d = Math.hypot(wx - Z.x, wz - Z.z); const w = 1 / Math.pow(d + 8, 4); out[k] = w; sum += w; }
  for (const k in out) out[k] /= sum;
  return out;
};
G.zoneAt = function (x, z) {
  const w = G.zoneWeights(x, z); let best = 'forest', bw = -1;
  for (const k in w) if (w[k] > bw) { bw = w[k]; best = k; }
  return best;
};

G.heightAt = function (x, z) {
  const w = G.zoneWeights(x, z);
  let h = (G.noise2(x * 0.014 + 50, z * 0.014 + 50) - 0.5) * 9 + (G.noise2(x * 0.06, z * 0.06) - 0.5) * 1.8;
  // горы: хребты
  const dm = Math.hypot(x - G.ZONES.mountains.x, z - G.ZONES.mountains.z);
  const mk = smooth(110, 25, dm);
  if (mk > 0) {
    // два слоя острых хребтов, между ними долины; выше 12 м — каменные пласты с обрывами
    const r1 = 1 - Math.abs(G.noise2(x * 0.018 + 11, z * 0.018 + 5) * 2 - 1);
    const r2 = 1 - Math.abs(G.noise2(x * 0.047 + 3, z * 0.047 - 7) * 2 - 1);
    let m = 8 + r1 * r1 * 30 + r2 * r2 * r1 * 12 + (G.noise2(x * 0.09, z * 0.09) - 0.5) * 3;
    const st = 4.2, tt = m / st, fr = tt - Math.floor(tt);
    m = G.lerp(m, (Math.floor(tt) + smooth(0.55, 0.85, fr)) * st, 0.55 * smooth(10, 18, m));
    h += mk * m;
  }
  // грибная долина: широкая чаша
  const dv = Math.hypot(x - G.ZONES.mushroom.x, z - G.ZONES.mushroom.z);
  h -= smooth(70, 20, dv) * 3.5;
  // руины: выровненное плато с террасами
  const rk = w.ruins;
  if (rk > 0.3) { const target = 1.5 + Math.round((G.noise2(x * 0.03, z * 0.03) - 0.5) * 3) * 1.2; h = G.lerp(h, target, smooth(0.3, 0.7, rk)); }
  // луг: пологие холмы
  const mw = w.meadow || 0;
  if (mw > 0.3) h = G.lerp(h, 0.8 + (G.noise2(x * 0.02 + 4, z * 0.02) - 0.5) * 3, smooth(0.3, 0.75, mw));
  // пустыня: барханы
  const dsw = w.desert || 0;
  if (dsw > 0.25) { const dune = Math.pow(Math.sin(x * 0.06 + G.noise2(x * 0.01, z * 0.01) * 6) * 0.5 + 0.5, 2) * 4.5 + (G.noise2(x * 0.03 + 7, z * 0.03) - 0.5) * 3; h = G.lerp(h, 1.2 + dune, smooth(0.25, 0.7, dsw)); }
  // болото: низина у самой воды, лужи и протоки
  const sww = w.swamp || 0;
  if (sww > 0.25) { const n = G.noise2(x * 0.045 + 13, z * 0.045 - 4) - 0.5 + (G.noise2(x * 0.15, z * 0.15) - 0.5) * 0.4; h = G.lerp(h, G.WATER_Y + 0.3 + n * 2.8, smooth(0.25, 0.65, sww)); }
  // тундра: широкие пологие холмы
  const tw = w.tundra || 0;
  if (tw > 0.3) h = G.lerp(h, 2 + (G.noise2(x * 0.018 - 3, z * 0.018 + 9) - 0.5) * 7, smooth(0.3, 0.75, tw));
  // вулкан: конус, наверху кратер с лавой
  const V = G.VOLCANO, dvo = Math.hypot(x - V.x, z - V.z);
  if (dvo < V.r) {
    const cone = (d) => V.peak * Math.pow(1 - d / V.r, 1.6);
    let c = cone(dvo) + (G.noise2(x * 0.08, z * 0.08) - 0.5) * 5 * (1 - dvo / V.r);
    c = G.lerp(c, cone(V.crater + 4) - 9, smooth(V.crater + 4, V.crater, dvo));
    h += c;
  }
  // столбы-скалы для летунов
  for (const P of G.PILLARS) {
    const d = Math.hypot(x - P[0], z - P[1]);
    if (d < P[2] + 3) h = G.lerp(h, P[3] + (G.noise2(x * 0.3, z * 0.3) - 0.5) * 1.2, smooth(P[2] + 2.5, P[2], d));
  }
  // уступы на склонах гор: ровные полки с обрывом за спиной
  if (dm < 125) for (const L of G.LEDGES) {
    const d = Math.hypot(x - L.x, z - L.z);
    let k = d < L.r + 3 ? smooth(L.r + 3, L.r, d) : 0;
    if (L.cave) { const dc = Math.hypot(x - L.cx, z - L.cz); if (dc < L.cr + 1.2) k = Math.max(k, smooth(L.cr + 1.2, L.cr, dc)); }
    if (k > 0) h = G.lerp(h, L.h + (G.noise2(x * 0.4, z * 0.4) - 0.5) * 0.25, k);
  }
  // водопои: неглубокая чаша с ровным краем
  for (const S of G.SPRINGS) {
    const d = Math.hypot(x - S.x, z - S.z);
    if (d < S.r + 2.5) { const tg = d < S.r ? S.h - 1.3 * (1 - (d / S.r) * (d / S.r)) : S.h; h = G.lerp(h, tg, smooth(S.r + 2.5, S.r, d)); }
  }
  // река
  const dr = G.riverDist(x, z);
  if (dr < 11) { const k = smooth(11, 3.5, dr); const bed = G.WATER_Y - 2 + (dr / 11) * (dr / 11) * 3; h = h * (1 - k) + Math.min(h, bed) * k; }
  // поляна старта
  const d0 = Math.hypot(x, z);
  h *= smooth(4, 18, d0);
  // озёра
  for (const p of G.Ponds) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r) { const k = 1 - d / p.r; h -= k * k * (3 - 2 * k) * (p === G.LAKE ? 19 : 7); }
  }
  // океан: пологий пляж, затем глубина до 30 м, рифы из шума
  const doc = G.oceanDist(x, z);
  let ok = 0;
  if (doc < G.OCEAN.r + 14) {
    ok = smooth(G.OCEAN.r + 14, G.OCEAN.r - 6, doc);
    const t = G.clamp(1 - doc / G.OCEAN.r, 0, 1);
    const floor = G.WATER_Y - 1.5 - smooth(0, 0.6, t) * 30 + (G.noise2(x * 0.045 + 21, z * 0.045 - 8) - 0.5) * 9 * smooth(0, 0.3, t);
    h = G.lerp(h, Math.min(h, floor), ok);
  }
  // островок посреди озера
  const di = Math.hypot(x - (G.LAKE.x + 8), z - (G.LAKE.z + 6));
  if (di < 7) h += smooth(7, 2, di) * 8;
  // край мира — холмы
  if (d0 > G.WORLD_R - 22) { const k = (d0 - (G.WORLD_R - 22)) / 22; h += k * k * (20 + 34 * ok); }
  return h;
};
G.inWater = (x, z) => G.heightAt(x, z) < G.WATER_Y - 0.3;

// ---------- Библиотека моделей (instancing) ----------
// prop = { parts: [{ geo, mat, name }], collide, glow, berries, height }
// Уступы считаем один раз по исходному рельефу: высоко, на крутых склонах, не ближе 20 м друг к другу.
G.LEDGES = [];
(function () {
  const M = G.ZONES.mountains, cand = [];
  for (let gx = -100; gx <= 100; gx += 4) for (let gz = -100; gz <= 100; gz += 4) {
    const x = M.x + gx, z = M.z + gz;
    if (Math.hypot(gx, gz) > 95 || Math.hypot(x, z) > G.WORLD_R - 25 || G.zoneAt(x, z) !== 'mountains') continue;
    if (G.PILLARS.some(P => Math.hypot(P[0] - x, P[1] - z) < P[2] + 14)) continue;
    const h = G.heightAt(x, z);
    if (h < 9) continue;
    const gxh = G.heightAt(x + 2, z) - G.heightAt(x - 2, z), gzh = G.heightAt(x, z + 2) - G.heightAt(x, z - 2);
    const slope = Math.hypot(gxh, gzh) / 4;
    if (slope < 0.3 || slope > 3) continue;
    const gl = Math.hypot(gxh, gzh);
    cand.push({ x, z, h, score: h + slope * 6, out: { x: -gxh / gl, z: -gzh / gl } });
  }
  cand.sort((a, b) => b.score - a.score);
  for (const c of cand) {
    if (G.LEDGES.filter(L => !L.step).length >= 16) break;
    if (G.LEDGES.some(L => Math.hypot(L.x - c.x, L.z - c.z) < (L.step ? 6 : 16))) continue;
    const cave = G.LEDGES.filter(L => !L.step).length % 4 === 0;
    // у пещеры полка выдвинута вперёд, а сама пещера уходит в склон
    const L = { x: c.x + (cave ? c.out.x * 3 : 0), z: c.z + (cave ? c.out.z * 3 : 0), h: c.h - 0.5, r: 5.5, out: c.out, cave };
    if (cave) { L.cx = c.x - c.out.x * 2.5; L.cz = c.z - c.out.z * 2.5; L.cr = 4.5 * 1.25 + 0.3; }
    else L.nestSpot = true;
    G.LEDGES.push(L);
    // тропа-ступени вниз по склону, чтобы до гнездового уступа дошли и нелетающие
    if (!cave) {
      const sx = -c.out.z, sz = c.out.x;
      let px = L.x + c.out.x * (L.r - 1.5), pz = L.z + c.out.z * (L.r - 1.5), ph = L.h;
      for (let k = 1; k <= 6; k++) {
        const side = k % 2 ? 1 : -1;
        px += c.out.x * 3.2 + sx * side * 2.2; pz += c.out.z * 3.2 + sz * side * 2.2;
        const gh = G.heightAt(px, pz);
        if (gh > ph - 0.4) break; // дальше склон уже не ниже
        ph = Math.max(gh, ph - 1.6);
        G.LEDGES.push({ x: px, z: pz, h: ph, r: 2.6, step: true });
        if (ph - gh < 0.5) break;
      }
    }
  }
})();

// Водопои: ровные места в каждой земле, далеко от другой воды. В горах — на склонах.
(function () {
  const want = { forest: 3, meadow: 3, mountains: 4, ruins: 2, desert: 2, tundra: 2, mushroom: 2, volcano: 1, swamp: 0, lake: 0, ocean: 0 };
  const rr = G.rng(97531);
  for (const zk in want) {
    let n = 0;
    for (let t = 0; t < 1400 && n < want[zk]; t++) {
      const x = rr.range(-G.WORLD_R, G.WORLD_R), z = rr.range(-G.WORLD_R, G.WORLD_R);
      if (Math.hypot(x, z) > G.WORLD_R - 32 || Math.hypot(x, z) < 24 || G.zoneAt(x, z) !== zk) continue;
      const h = G.heightAt(x, z);
      if (h < G.WATER_Y + 1.6) continue;
      const sl = Math.max(Math.abs(G.heightAt(x + 3, z) - h), Math.abs(G.heightAt(x - 3, z) - h), Math.abs(G.heightAt(x, z + 3) - h), Math.abs(G.heightAt(x, z - 3) - h));
      if (sl > (zk === 'mountains' ? 1.6 : 0.9)) continue;
      if (G.riverDist(x, z) < 30 || G.Ponds.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 26) || G.oceanDist(x, z) < G.OCEAN.r + 30) continue;
      if (G.SPRINGS.some(S => Math.hypot(S.x - x, S.z - z) < 45) || G.LEDGES.some(L => Math.hypot(L.x - x, L.z - z) < L.r + 8)) continue;
      if (G.VOLCANO && Math.hypot(x - G.VOLCANO.x, z - G.VOLCANO.z) < G.VOLCANO.crater + 18) continue;
      G.SPRINGS.push({ x, z, h, r: 3.6 + rr() * 1.4, zone: zk });
      n++;
    }
  }
})();

G.PropLib = function () {
  this.props = {};
  const root = G.Assets && G.Assets.map;
  if (root) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = /^prop__(.+)$/.exec(o.name);
      if (!m) return;
      const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
      const byMat = {};
      o.traverse((c) => {
        if (!c.isMesh) return;
        const g = c.geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
        const key = c.material.name;
        (byMat[key] = byMat[key] || { mat: c.material, geos: [] }).geos.push(g);
      });
      const parts = Object.keys(byMat).map(k => ({ name: k, mat: this.fixMat(byMat[k].mat), geo: G.mergeGeos(byMat[k].geos) }));
      const ud = o.userData || {};
      const box = new THREE.Box3(); parts.forEach(p => { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); });
      const js = (v) => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
      this.props[m[1]] = { parts, perches: js(ud.perches), trunk: js(ud.trunk), collide: +ud.collide || 0, glow: !!ud.glow, berries: !!ud.berries, height: box.max.y, camR: box.max.y > 3 ? Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * 0.7 : 0, tris: parts.reduce((s, p) => s + (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3, 0) };
    });
  }
  this.fromBlender = Object.keys(this.props).length > 0;
};
G.PropLib.prototype.fixMat = function (m) {
  const n = m.name;
  if (n === 'cap') return new THREE.MeshBasicMaterial({ color: 0xffffff, map: m.map || null, name: 'cap' });
  if (n === 'crystal') { m.emissiveIntensity = 1.3; m.transparent = true; m.opacity = 0.85; }
  if (n === 'reed' || n === 'leaves' || n === 'berrybush') m.side = THREE.DoubleSide;
  // карточки листвы, хвои и лиан: рисунок с прозрачностью делаем здесь
  if (n === 'leafcard' || n === 'needlecard' || n === 'vineleaf') {
    m.map = G.foliageCard(n); m.alphaTest = 0.5; m.transparent = false; m.side = THREE.DoubleSide;
    m.color.multiplyScalar(n === 'needlecard' ? 1.05 : 1.0); m.roughness = 0.9; m.metalness = 0;
  }
  return m;
};
// Рисунки для карточек: веточка с листьями, еловая лапа, лист лианы (основание внизу картинки)
G.foliageCard = function (kind) {
  const C = G._fcards || (G._fcards = {});
  if (C[kind]) return C[kind];
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d');
  let seed = kind.length * 977; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tone = (k) => { const v = Math.round(120 + k * 95); const y = Math.round(r() * 24); return 'rgb(' + Math.min(255, v + y) + ',' + Math.min(255, v + y * 0.6) + ',' + Math.max(0, v - 30) + ')'; };
  const leaf = (cx, cy, len, wid, ang, k) => {
    x.save(); x.translate(cx, cy); x.rotate(ang);
    x.fillStyle = tone(k); x.beginPath(); x.moveTo(0, 0);
    x.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.75, 0, -len);
    x.bezierCurveTo(-wid * 0.8, -len * 0.75, -wid, -len * 0.25, 0, 0); x.fill();
    x.strokeStyle = 'rgba(40,50,20,0.55)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -len * 0.92); x.stroke();
    x.restore();
  };
  if (kind === 'leafcard') {
    x.strokeStyle = 'rgb(120,95,70)'; x.lineWidth = 4; x.beginPath(); x.moveTo(S / 2, S); x.quadraticCurveTo(S * 0.45, S * 0.5, S * 0.5, S * 0.12); x.stroke();
    for (let i = 0; i < 46; i++) {
      const t = r(), cy = S * (0.95 - t * 0.85), sp = (1 - t * 0.5) * S * 0.42;
      const cx = S / 2 + (r() - 0.5) * 2 * sp * (0.3 + t * 0.7);
      leaf(cx, cy, 34 + r() * 26, 13 + r() * 8, (cx - S / 2) / S * 2.2 + (r() - 0.5) * 0.9, r());
    }
  } else if (kind === 'needlecard') {
    x.strokeStyle = 'rgb(140,105,80)'; x.lineWidth = 5; x.beginPath(); x.moveTo(S / 2, S); x.lineTo(S / 2, S * 0.04); x.stroke();
    for (let i = 0; i < 260; i++) {
      const t = r(), y = S * (1 - t * 0.94), w = S * 0.46 * (1 - t * 0.7) * (0.6 + r() * 0.4), sd = r() < 0.5 ? -1 : 1;
      x.strokeStyle = tone(r() * 0.8 + 0.2); x.lineWidth = 1.6 + r();
      x.beginPath(); x.moveTo(S / 2, y); x.lineTo(S / 2 + sd * w, y - w * (0.55 + r() * 0.4)); x.stroke();
    }
  } else {
    x.fillStyle = tone(0.7); x.beginPath(); x.moveTo(S / 2, S * 0.97);
    x.bezierCurveTo(S * 0.05, S * 0.75, S * 0.1, S * 0.12, S / 2, S * 0.3);
    x.bezierCurveTo(S * 0.9, S * 0.12, S * 0.95, S * 0.75, S / 2, S * 0.97); x.fill();
    x.strokeStyle = 'rgba(40,50,20,0.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(S / 2, S * 0.97); x.lineTo(S / 2, S * 0.33); x.stroke();
  }
  const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.flipY = false; tx.anisotropy = 4;
  return (C[kind] = tx);
};
G.PropLib.prototype.has = function (n) { return !!this.props[n]; };

// Простые фигуры, если моделей из Blender нет.
G.PropLib.prototype.fallback = function (name) {
  const S = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: 0.9 }, o || {}));
  const tr = (g, y) => { g.translate(0, y, 0); return g; };
  const make = (list, extra) => Object.assign({ parts: list.map(([geo, mat, n]) => ({ geo, mat, name: n || '' })), collide: 0, height: 3 }, extra || {});
  let p;
  if (/^pine/.test(name)) p = make([[tr(new THREE.CylinderGeometry(0.2, 0.3, 2.4, 5), 1.2), S(0x3a2a26)], [tr(new THREE.ConeGeometry(1.8, 4.5, 6), 4.5), S(0x1d4a4a)], [tr(new THREE.ConeGeometry(1.2, 3, 6), 6.5), S(0x234f3a)]], { collide: 0.45, height: 8 });
  else if (/oak|deadtree/.test(name)) p = make([[tr(new THREE.CylinderGeometry(0.3, 0.45, 4, 6), 2), S(0x3a2a26)], [tr(new THREE.IcosahedronGeometry(2.5, 0), 5.5), S(0x24503a)]], { collide: 0.55, height: 8 });
  else if (/rock|cliff/.test(name)) p = make([[tr(new THREE.DodecahedronGeometry(/cliff/.test(name) ? 3.5 : 1, 0), 0.3), S(0x55607a)]], { collide: /cliff/.test(name) ? 3 : 0.85 });
  else if (/mushroom/.test(name)) { const k = /king/.test(name) ? 4 : /giant/.test(name) ? 2.5 : 0.6; p = make([[tr(new THREE.CylinderGeometry(0.15 * k, 0.2 * k, k * 1.4, 6), k * 0.7), S(0xd8e6e0)], [tr(new THREE.SphereGeometry(0.6 * k, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), k * 1.4), new THREE.MeshBasicMaterial({ color: 0xffffff }), 'cap']], { glow: true, collide: k > 1 ? 0.3 * k : 0 }); }
  else if (/crystal/.test(name)) { const k = /moon/.test(name) ? 3 : 1; p = make([[tr(new THREE.OctahedronGeometry(k, 0).scale(0.6, 2, 0.6), k * 1.8), S(0x9fd8ff, { emissive: 0x4fa8ff, emissiveIntensity: 1, transparent: true, opacity: 0.85 }), 'crystal']], { collide: 0.8 * k }); }
  else if (/column|statue|stone_ring/.test(name)) p = make([[tr(new THREE.BoxGeometry(0.9, /broken|fallen/.test(name) ? 1.8 : 4, 0.9), /broken|fallen/.test(name) ? 0.9 : 2), S(0x6a7088)]], { collide: 0.6 });
  else if (/wall|arch/.test(name)) p = make([[tr(new THREE.BoxGeometry(4, 2, 0.6), 1), S(0x5a5a60)]], { collide: 1.6 });
  else if (name === 'bush') p = make([[tr(new THREE.IcosahedronGeometry(0.7, 0).scale(1, 0.75, 1), 0.45), S(0x2a6a3a)]], { berries: true });
  else if (name === 'reeds' || name === 'fern') p = make([[tr(new THREE.ConeGeometry(0.3, 1.2, 4), 0.6), S(0x2a4a2a)]]);
  else if (name === 'lily') p = make([[new THREE.CircleGeometry(0.5, 8).rotateX(-Math.PI / 2), S(0x24503a)]]);
  else p = make([[tr(new THREE.BoxGeometry(1, 1, 1), 0.5), S(0x777777)]]);
  p.fallback = true;
  return p;
};
G.PropLib.prototype.get = function (n) { return this.props[n] || (this.props[n] = this.extra(n) || this.fallback(n)); };

// Растения и камни новых земель: пустыни, болота, вулкана и тундры.
G.PropLib.prototype.extra = function (name) {
  const M = this._xm || (this._xm = {
    cactus: new THREE.MeshStandardMaterial({ color: 0x3f6a3a, roughness: 0.85, flatShading: true, name: 'cactus' }),
    flower: new THREE.MeshStandardMaterial({ color: 0xff7ab0, emissive: 0x7a1040, emissiveIntensity: 0.5, flatShading: true, name: 'cflower' }),
    bark: new THREE.MeshStandardMaterial({ color: 0x2e2620, roughness: 1, flatShading: true, name: 'swampbark' }),
    moss: new THREE.MeshStandardMaterial({ color: 0x556b3a, roughness: 1, flatShading: true, side: THREE.DoubleSide, name: 'swampmoss' }),
    palm: new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1, flatShading: true, name: 'palmtrunk' }),
    frond: new THREE.MeshStandardMaterial({ color: 0x3a7a3a, roughness: 0.9, flatShading: true, side: THREE.DoubleSide, name: 'palmleaf' }),
    basalt: new THREE.MeshStandardMaterial({ color: 0x1d1716, roughness: 1, flatShading: true, name: 'basalt' }),
    lava: new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff4a00, emissiveIntensity: 1.6, flatShading: true, name: 'lavacrack' }),
    ice: new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x2a6a9a, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true, name: 'ice' }),
  });
  const P = (geo, x, y, z, rx, rz, ry) => { if (rx || rz || ry) geo.rotateX(rx || 0).rotateZ(rz || 0).rotateY(ry || 0); geo.translate(x, y, z); return geo; };
  const make = (groups, extra) => Object.assign({ parts: groups.map(([mat, geos]) => ({ geo: G.mergeGeos(geos), mat, name: mat.name })), collide: 0, height: 3 }, extra || {});
  if (name === 'cactus_0') {
    const g = [P(new THREE.CylinderGeometry(0.32, 0.38, 3.4, 9), 0, 1.7, 0), P(new THREE.SphereGeometry(0.32, 9, 5), 0, 3.4, 0)];
    for (const [sd, h, L] of [[1, 1.4, 0.7], [-1, 2.0, 0.55]]) {
      g.push(P(new THREE.CylinderGeometry(0.2, 0.22, L, 8), sd * (0.3 + L / 2), h, 0, 0, Math.PI / 2));
      g.push(P(new THREE.CylinderGeometry(0.2, 0.22, 1.1, 8), sd * (0.3 + L), h + 0.55, 0), P(new THREE.SphereGeometry(0.2, 8, 4), sd * (0.3 + L), h + 1.1, 0));
    }
    return make([[M.cactus, g], [M.flower, [P(new THREE.IcosahedronGeometry(0.12, 0), 0.1, 3.7, 0), P(new THREE.IcosahedronGeometry(0.1, 0), -0.9, 3.15, 0.05)]]], { collide: 0.4, height: 3.7 });
  }
  if (name === 'cactus_1') {
    const g = [P(new THREE.SphereGeometry(0.55, 10, 7).scale(1, 0.85, 1), 0, 0.45, 0)];
    for (let i = 0; i < 4; i++) g.push(P(new THREE.SphereGeometry(0.42, 8, 5).scale(1, 0.85, 0.28), Math.cos(i * 1.7) * 0.7, 0.9 + (i % 2) * 0.5, Math.sin(i * 1.7) * 0.4, 0, (i - 1.5) * 0.5, i));
    return make([[M.cactus, g], [M.flower, [P(new THREE.IcosahedronGeometry(0.11, 0), 0, 0.95, 0), P(new THREE.IcosahedronGeometry(0.09, 0), 0.7, 1.5, 0.3)]]], { collide: 0.5, height: 1.6 });
  }
  if (name === 'palm') {
    const t = [];
    for (let i = 0; i < 6; i++) t.push(P(new THREE.CylinderGeometry(0.2 - i * 0.015, 0.24 - i * 0.015, 1.1, 7), i * i * 0.04, 0.55 + i * 1.02, 0, 0, -i * 0.06));
    const f = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; f.push(P(new THREE.ConeGeometry(0.45, 3.2, 3, 1, true).scale(1, 1, 0.15), 1.0 + Math.cos(a) * 1.4, 6.0, Math.sin(a) * 1.4, 0, Math.PI / 2 + 0.35, -a)); }
    return make([[M.palm, t], [M.frond, f]], { collide: 0.4, height: 7 });
  }
  if (name === 'swamp_tree') {
    const t = [P(new THREE.CylinderGeometry(0.35, 0.75, 4.5, 7), 0, 2.25, 0)];
    for (let i = 0; i < 5; i++) { const a = i * 1.26; t.push(P(new THREE.ConeGeometry(0.28, 1.6, 5), Math.cos(a) * 0.75, 0.35, Math.sin(a) * 0.75, Math.sin(a) * 1.1, -Math.cos(a) * 1.1)); }
    for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.4; t.push(P(new THREE.CylinderGeometry(0.08, 0.2, 2.6, 5), Math.cos(a) * 1.0, 4.6, Math.sin(a) * 1.0, Math.sin(a) * 0.9, -Math.cos(a) * 0.9)); }
    const m = [];
    for (let i = 0; i < 9; i++) { const a = i * 0.7; m.push(P(new THREE.ConeGeometry(0.22, 1.8 + (i % 3) * 0.6, 4, 1, true), Math.cos(a) * (1.2 + (i % 2) * 0.5), 4.4 - (i % 3) * 0.3, Math.sin(a) * (1.2 + (i % 2) * 0.5), Math.PI)); }
    return make([[M.bark, t], [M.moss, m]], { collide: 0.7, height: 6 });
  }
  if (name === 'log') {
    // упавшее бревно с мхом и обломком сука
    const t = [P(new THREE.CylinderGeometry(0.32, 0.4, 4.2, 9), 0, 0.33, 0, 0, Math.PI / 2), P(new THREE.CylinderGeometry(0.08, 0.13, 0.9, 6), 0.6, 0.7, 0.1, 0.3, -0.5)];
    const m = [P(new THREE.SphereGeometry(0.36, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(2.6, 0.5, 1.05), -0.3, 0.56, 0)];
    return make([[M.bark, t], [M.moss, m]], { collide: 0.45, height: 0.8 });
  }
  if (name === 'lava_rock') {
    const r = [P(new THREE.DodecahedronGeometry(1, 0).scale(1.2, 0.8, 1), 0, 0.5, 0), P(new THREE.DodecahedronGeometry(0.6, 0), 0.9, 0.3, 0.4)];
    const c = [P(new THREE.BoxGeometry(0.08, 0.5, 1.4), 0.2, 0.75, 0, 0.3, 0.2), P(new THREE.BoxGeometry(0.9, 0.06, 0.08), -0.2, 1.0, 0.5, 0, 0.4)];
    return make([[M.basalt, r], [M.lava, c]], { collide: 0.9, height: 1.4 });
  }
  if (name === 'ice_spike') {
    const g = [];
    for (let i = 0; i < 5; i++) { const a = i * 1.3, d = i ? 0.7 : 0, h = i ? 1.6 + (i % 3) * 0.7 : 3.4; g.push(P(new THREE.ConeGeometry(i ? 0.3 : 0.5, h, 5), Math.cos(a) * d, h / 2, Math.sin(a) * d, Math.sin(a) * 0.25 * (i ? 1 : 0), -Math.cos(a) * 0.25 * (i ? 1 : 0))); }
    return make([[M.ice, g]], { collide: 0.6, height: 3.4 });
  }
  return null;
};

// ---------- Мир ----------
G.World = function (scene, quality) {
  this.scene = scene;
  this.quality = quality;
  const r = G.rng(424242);
  this.colliders = [];
  this.grid = new Map();
  this.time = 0;
  this.lib = new G.PropLib();
  this.chunks = [];
  this.halos = [];

  // ---------- Небо, туман, свет ----------
  scene.background = new THREE.Color(0x070d22);
  scene.fog = new THREE.FogExp2(0x0b1733, quality === 'low' ? 0.024 : 0.019);
  this.hemi = new THREE.HemisphereLight(0x5a6cb8, 0x14201c, 0.5);
  scene.add(this.hemi);
  this.moon = new THREE.DirectionalLight(0xaabfff, 0.55);
  this.moon.position.set(-30, 60, -20);
  if (quality === 'high') {
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024);
    const sc = this.moon.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 10; sc.far = 160;
  }
  scene.add(this.moon); scene.add(this.moon.target);

  const starGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 900; i++) {
    const th = r() * Math.PI * 2, ph = r() * 0.45 * Math.PI;
    sp.push(Math.cos(th) * Math.cos(ph) * 450, Math.sin(ph) * 450 + 20, Math.sin(th) * Math.cos(ph) * 450);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, fog: false }));
  scene.add(this.stars);
  const moonSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTexture(), color: 0xdfe8ff, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true }));
  moonSpr.scale.set(70, 70, 1); moonSpr.position.set(-150, 160, -100);
  scene.add(moonSpr);
  this.moonSpr = moonSpr;
  this.sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTexture(), color: 0xffd8a0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true }));
  this.sunSpr.scale.set(110, 110, 1); scene.add(this.sunSpr);
  this.dayTime = 0.8; // 0..1: 0.25 — полдень, 0.75 — полночь
  this.daylight = 0;

  // ---------- Рельеф ----------
  const SIZE = G.WORLD_R * 2 + 40, SEG = quality === 'low' ? 200 : quality === 'high' ? 330 : 270;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = [];
  const cT = new THREE.Color(), cZ = new THREE.Color(), cA = new THREE.Color(), cB = new THREE.Color();
  const cSand = new THREE.Color(0x3d3c30), cRock = new THREE.Color(0x3c4250), cSnow = new THREE.Color(0x8a93a8), cLava = new THREE.Color(0x5a2410);
  const season = [];
  const uvs = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = G.heightAt(x, z);
    pos.setY(i, h);
    uvs.setXY(i, x / 6, z / 6);
    const w = G.zoneWeights(x, z);
    const n = G.noise2(x * 0.05 + 9, z * 0.05 + 3);
    cT.setRGB(0, 0, 0);
    for (const k in w) { const Z = G.ZONES[k]; cA.set(Z.ground[0]); cB.set(Z.ground[1]); cZ.copy(cA).lerp(cB, n); cT.r += cZ.r * w[k]; cT.g += cZ.g * w[k]; cT.b += cZ.b * w[k]; }
    if (h < G.WATER_Y + 0.8 && !(w.swamp > 0.4)) cT.lerp(cSand, 0.75);
    if (h > 9 && !(w.desert > 0.5)) cT.lerp(cRock, G.clamp((h - 9) / 6, 0, 0.85));
    if (h > 22 && !(w.volcano > 0.35)) cT.lerp(cSnow, G.clamp((h - 22) / 5, 0, 0.9));
    // у лавы земля тлеет
    const dvo = Math.hypot(x - G.VOLCANO.x, z - G.VOLCANO.z);
    if (dvo < G.VOLCANO.crater + 6) cT.lerp(cLava, smooth(G.VOLCANO.crater + 6, G.VOLCANO.crater - 2, dvo) * 0.7);
    cols.push(cT.r, cT.g, cT.b);
    // для времён года: трава (осенью желтеет), вечный снег (тундра, вершины)
    const grassy = G.clamp((w.forest || 0) + (w.meadow || 0) + (w.lake || 0) + (w.mushroom || 0) * 0.5 + (w.ruins || 0) * 0.6 + (w.swamp || 0) * 0.5, 0, 1) * (h > G.WATER_Y + 0.5 ? 1 : 0);
    const perma = Math.max(smooth(0.35, 0.7, w.tundra || 0), G.clamp((h - 24) / 6, 0, 1) * (w.volcano > 0.35 ? 0 : 1));
    season.push(0, grassy, perma);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  { const N = geo.attributes.normal; for (let i = 0; i < N.count; i++) season[i * 3] = smooth(0.72, 0.95, N.getY(i)); }
  geo.setAttribute('aSeason', new THREE.Float32BufferAttribute(season, 3));
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: G.groundTexture() }));
  if (G.Seasons) G.Seasons.patchGround(this, ground.material);
  ground.receiveShadow = quality === 'high';
  scene.add(ground);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, 1, 1), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0x123f5c, transparent: true, opacity: 0.8, roughness: 0.08, metalness: 0.5, emissive: 0x06203a, emissiveIntensity: 0.6 }));
  water.rotation.x = -Math.PI / 2; water.position.y = G.WATER_Y;
  scene.add(water);
  this.water = water;

  // ---------- Расстановка ----------
  const placed = {}; // prop -> [{x,y,z,s,rot,col}]
  const put = (name, x, z, s, extra) => {
    const y = G.heightAt(x, z) + ((extra && extra.dy) || 0);
    (placed[name] = placed[name] || []).push(Object.assign({ x, y, z, s, rot: r() * Math.PI * 2 }, extra || {}));
    const P = this.lib.get(name);
    // на камни, стены, колонны, брёвна и шляпки грибов можно запрыгнуть и встать
    const top = G.STANDABLE.test(name) && P.height ? y + P.height * s * (/mushroom/.test(name) ? 1 : 0.92) : null;
    const capR = /mushroom/.test(name) ? 2.2 : 1;
    if (P.collide && !(extra && extra.noCollide)) {
      this.addCollider(x, z, P.collide * s, (P.camR || 0) * s, top, capR);
      // обычные деревья: по стволу могут влезть древолазы (до кроны)
      if (/oak|pine|palm|swamp_tree|deadtree|fruit_tree/.test(name)) this.colliders[this.colliders.length - 1].tree = { y, h: (P.height || 8) * s };
    }
  };
  const free = (x, z, rad) => { const cx = Math.floor(x / 8), cz = Math.floor(z / 8); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.grid.get((cx + i) + ',' + (cz + j)); if (a) for (const c of a) if (Math.hypot(c.x - x, c.z - z) < c.r + rad) return false; } return true; };
  const dry = (x, z, m) => G.heightAt(x, z) > G.WATER_Y + (m == null ? 0.4 : m);
  const inside = (x, z, m) => Math.hypot(x, z) < G.WORLD_R - (m || 6);
  const rnd = () => { const x = r.range(-G.WORLD_R, G.WORLD_R), z = r.range(-G.WORLD_R, G.WORLD_R); return { x, z, zone: G.zoneAt(x, z) }; };

  this.landmarks = [];
  this.clusters = []; // светлые места
  this.fires = [];
  this.bushes = [];
  const haloMat = (col, op) => new THREE.SpriteMaterial({ map: G.glowTexture(), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op || 0.35 });
  const halo = (x, y, z, col, sx, sy, op) => { const h = new THREE.Sprite(haloMat(col, op)); h.scale.set(sx, sy, 1); h.position.set(x, y, z); scene.add(h); this.halos.push(h); return h; };

  // Достопримечательности — сначала, чтобы вокруг было свободно.
  const lm = (name, zone, x, z, build) => { this.landmarks.push({ name, zone, x, z, r: 10 }); build(x, z); };
  lm('Древний дуб', 'forest', -48, 38, (x, z) => { put('ancient_oak', x, z, 1.4); this.clusters.push({ x, z, color: 0xbfff7f, r: 12 }); for (let i = 0; i < 14; i++) { const a = i * 0.45; halo(x + Math.cos(a) * 7, G.heightAt(x, z) + 9 + Math.sin(i) * 3, z + Math.sin(a) * 7, 0xbfff7f, 1.4, 1.4, 0.8); } });
  lm('Каменный круг', 'forest', 38, 42, (x, z) => { for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; put('stone_ring_stone', x + Math.cos(a) * 6, z + Math.sin(a) * 6, r.range(0.9, 1.3), { rot: -a }); } halo(x, G.heightAt(x, z) + 0.6, z, 0x9a7bff, 8, 8, 0.5); this.clusters.push({ x, z, color: 0x9a7bff, r: 9 }); });
  lm('Поляна колокольчиков', 'forest', -35, -42, (x, z) => { this.bellGlade = { x, z }; this.clusters.push({ x, z, color: 0x7fb8ff, r: 10 }); });
  lm('Звёздное озеро', 'lake', G.LAKE.x - 10, G.LAKE.z - 8, (x, z) => { for (let i = 0; i < 30; i++) halo(x + r.range(-25, 25), G.WATER_Y + 0.4 + r.range(0, 2), z + r.range(-25, 25), 0xfff7c0, 0.7, 0.7, 0.8); put('oak_1', G.LAKE.x + 8, G.LAKE.z + 6, 1.2); });
  lm('Лунный кристалл', 'mountains', 12, -150, (x, z) => { put('moon_crystal', x, z, 1.3); halo(x, G.heightAt(x, z) + 5, z, 0x7fc8ff, 22, 22, 0.6); this.clusters.push({ x, z, color: 0x7fc8ff, r: 14 }); });
  lm('Туманный перевал', 'mountains', -62, -118, (x, z) => { for (let i = 0; i < 5; i++) put(i % 2 ? 'cliff_1' : 'cliff_0', x + Math.cos(i * 1.3) * 10, z + Math.sin(i * 1.3) * 10, r.range(1, 1.6)); });
  lm('Грибной король', 'mushroom', -128, 82, (x, z) => { put('mushroom_king', x, z, 1.2, { col: 0xff5ae0 }); halo(x, G.heightAt(x, z) + 9, z, 0xff5ae0, 26, 18, 0.5); this.clusters.push({ x, z, color: 0xff5ae0, r: 16 }); });
  lm('Храм луны', 'ruins', 82, 128, (x, z) => {
    put('statue', x, z, 1.3, { rot: Math.PI });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; put(i % 3 === 2 ? 'column_broken' : 'column', x + Math.cos(a) * 9, z + Math.sin(a) * 9, 1.1); }
    put('arch', x, z - 14, 1.2, { rot: 0 });
    halo(x, G.heightAt(x, z) + 2.5, z + 1.2, 0x9fd8ff, 8, 8, 0.6); this.clusters.push({ x, z, color: 0x9fd8ff, r: 12 });
  });
  lm('Упавшие колонны', 'ruins', 125, 92, (x, z) => { for (let i = 0; i < 6; i++) put(i % 2 ? 'column_fallen' : 'column_broken', x + r.range(-8, 8), z + r.range(-8, 8), r.range(0.9, 1.3)); put('wall', x + 6, z - 6, 1.2); });
  // новые земли
  lm('Оазис', 'desert', 228, 52, (x, z) => { for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + r() * 0.3, d = 13 + r() * 3; put('palm', x + Math.cos(a) * d, z + Math.sin(a) * d, r.range(0.9, 1.3)); } this.clusters.push({ x, z, color: 0x9fe8ff, r: 12 }); });
  lm('Песчаные арки', 'desert', 255, 5, (x, z) => { for (let i = 0; i < 3; i++) put('arch', x + i * 7 - 7, z + r.range(-3, 3), r.range(1.3, 1.7), { rot: 0.4 + i * 0.3 }); put('cliff_0', x + 12, z + 8, 1.6); put('cliff_1', x - 13, z - 6, 1.4); });
  lm('Старая ива', 'swamp', -205, 150, (x, z) => { put('swamp_tree', x, z, 2.3); for (let i = 0; i < 10; i++) { const a = i * 0.63; halo(x + Math.cos(a) * 6, G.WATER_Y + 1.2 + (i % 3), z + Math.sin(a) * 6, 0x9dff4a, 1.2, 1.2, 0.8); } this.clusters.push({ x, z, color: 0x9dff4a, r: 12 }); });
  lm('Гнилая топь', 'swamp', -168, 188, (x, z) => { for (let k = 0; k < 12; k++) put('mushroom_' + (k % 3), x + r.range(-6, 6), z + r.range(-6, 6), r.range(0.8, 1.6), { col: 0x9dff4a }); halo(x, G.heightAt(x, z) + 1.5, z, 0x9dff4a, 12, 6); this.clusters.push({ x, z, color: 0x9dff4a, r: 10 }); });
  lm('Жерло вулкана', 'volcano', G.VOLCANO.x, G.VOLCANO.z, () => {});
  lm('Застывшая лава', 'volcano', 132, -142, (x, z) => { for (let k = 0; k < 14; k++) put('lava_rock', x + r.range(-9, 9), z + r.range(-9, 9), r.range(0.8, 1.8)); halo(x, G.heightAt(x, z) + 1, z, 0xff5a1a, 14, 6, 0.5); this.clusters.push({ x, z, color: 0xff6a2a, r: 10 }); });
  lm('Ледяные шпили', 'tundra', -198, -160, (x, z) => { for (let k = 0; k < 12; k++) put('ice_spike', x + r.range(-9, 9), z + r.range(-9, 9), r.range(1, 2.4)); halo(x, G.heightAt(x, z) + 3, z, 0x7fc8ff, 18, 12, 0.5); this.clusters.push({ x, z, color: 0x7fc8ff, r: 12 }); });
  lm('Озеро вечной стужи', 'tundra', -160, -172, () => {});
  // лава в кратере
  {
    const V = G.VOLCANO; let s = 0, n = 0;
    for (let i = 0; i < 24; i++) { const a = i * 2.4, d = (i % 4) * (V.crater - 4) / 4; s += G.heightAt(V.x + Math.cos(a) * d, V.z + Math.sin(a) * d); n++; }
    V.lavaY = s / n + 0.5;
    const lava = new THREE.Mesh(new THREE.CircleGeometry(V.crater + 1.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a14 }));
    lava.position.set(V.x, V.lavaY, V.z); scene.add(lava);
    this.lava = { x: V.x, z: V.z, r: V.crater + 1, y: V.lavaY, mesh: lava };
    halo(V.x, V.lavaY + 3, V.z, 0xff5a1a, 40, 22, 0.7); halo(V.x, V.lavaY + 14, V.z, 0xff3a00, 60, 40, 0.35);
    if (quality !== 'low') { const L = new THREE.PointLight(0xff5a1a, 3, 45, 1.5); L.position.set(V.x, V.lavaY + 4, V.z); scene.add(L); }
    this.clusters.push({ x: V.x, z: V.z, color: 0xff6a2a, r: 16 });
  }

  // Костры (по одному на зону)
  const flameMat = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff6a10, emissiveIntensity: 1.6, flatShading: true, transparent: true, opacity: 0.9 });
  for (const [fx, fz] of [[-22, -18], [70, 25], [8, -100], [-95, 55], [55, 100], [212, 28], [-176, -140], [-150, 140], [128, -128]]) {
    if (!dry(fx, fz)) continue;
    const g = new THREE.Group();
    g.position.set(fx, G.heightAt(fx, fz), fz);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25, 0), new THREE.MeshStandardMaterial({ color: 0x555566, flatShading: true })); st.position.set(Math.cos(a) * 0.8, 0.1, Math.sin(a) * 0.8); g.add(st); }
    const flames = [];
    for (let i = 0; i < 3; i++) { const fl = new THREE.Mesh(new THREE.ConeGeometry(0.35 - i * 0.08, 1.2 - i * 0.2, 5), flameMat); fl.position.set((i - 1) * 0.15, 0.55, (i % 2) * 0.1); g.add(fl); flames.push(fl); }
    const L = quality === 'low' ? null : new THREE.PointLight(0xff8a3a, 2.2, 14, 1.5);
    if (L) { L.position.set(0, 1.4, 0); g.add(L); }
    const hs = new THREE.Sprite(haloMat(0xff8a3a, 0.6)); hs.scale.set(6, 6, 1); hs.position.y = 1; g.add(hs);
    scene.add(g);
    this.fires.push({ x: fx, z: fz, flames, light: L });
    this.addCollider(fx, fz, 0.9);
  }

  // Грибные поляны (свет)
  const glowCols = { forest: [0x3ff7ff, 0x9dff4a, 0x8a7bff], mushroom: [0xff5ae0, 0xffb43a, 0x3ff7ff, 0xb070ff], lake: [0x3ff7ff], ruins: [0x9dff4a, 0xffb43a], mountains: [0x8a7bff], meadow: [0xffd27f, 0xff7ae0], swamp: [0x9dff4a, 0x3ff7ff, 0xc6ff5a], tundra: [0x7fc8ff], desert: [0xffb43a] };
  const clusterN = { forest: 20, mushroom: 34, lake: 6, ruins: 7, mountains: 5, meadow: 5, swamp: 12, tundra: 3, desert: 2 };
  for (const zk in clusterN) {
    let n = 0, tries = 0;
    while (n < clusterN[zk] && tries++ < 3000) {
      const p = rnd();
      if (p.zone !== zk || !dry(p.x, p.z) || !inside(p.x, p.z, 12) || Math.hypot(p.x, p.z) < 10) continue;
      if (this.clusters.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 16)) continue;
      const col = r.pick(glowCols[zk]);
      this.clusters.push({ x: p.x, z: p.z, color: col, r: 9 });
      for (let k = 0; k < 7; k++) { const x = p.x + r.range(-4, 4), z = p.z + r.range(-4, 4); put('mushroom_' + r.int(0, 2), x, z, r.range(0.8, 1.8), { col: new THREE.Color(col).offsetHSL(r.range(-0.04, 0.04), 0, r.range(-0.1, 0.05)).getHex() }); }
      if (zk === 'mushroom') put('giant_mushroom_' + r.int(0, 1), p.x + r.range(-3, 3), p.z + r.range(-3, 3), r.range(0.8, 1.4), { col });
      halo(p.x, G.heightAt(p.x, p.z) + 1.5, p.z, col, 10, 6);
      n++;
    }
  }
  this.clusters.push({ x: 5, z: 6, color: 0x3ff7ff, r: 9 });
  for (let k = 0; k < 7; k++) put('mushroom_' + (k % 3), 5 + r.range(-4, 4), 6 + r.range(-4, 4), r.range(0.8, 1.6), { col: 0x3ff7ff });
  halo(5, 1.5, 6, 0x3ff7ff, 10, 6);
  // гигантские грибы по долине
  for (let i = 0, t = 0; i < 40 && t < 3000; t++) { const p = rnd(); if (p.zone !== 'mushroom' || !dry(p.x, p.z) || !inside(p.x, p.z, 10) || !free(p.x, p.z, 3)) continue; put('giant_mushroom_' + r.int(0, 1), p.x, p.z, r.range(0.7, 1.5), { col: r.pick(glowCols.mushroom) }); i++; }

  // пещеры (для норных) — до деревьев, чтобы вход был свободен
  this.caves = [];
  const caveSpots = [[-38, -128, 0.4], [-88, -96, 1.1], [26, -100, -0.3], [-70, 20, 2.6], [-104, 118, 2.2], [140, 60, -2], [262, 60, 1.6], [-205, -205, 0.8], [130, -195, -1.2]];
  for (const [x, z, rot] of caveSpots) {
    if (!dry(x, z, 1)) continue;
    const kind = this.caves.length % 2, s = 1.7;
    put('cave_' + kind, x, z, s, { rot, dy: -0.4 });
    const R = (4.5 + kind * 1.2) * s;
    for (let k = 0; k < 10; k++) {
      const a = Math.PI * 0.62 + k / 9 * Math.PI * 0.76; // задняя половина
      const lx = Math.sin(a) * R, lz = Math.cos(a) * R;
      this.addCollider(x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot), 1.2);
    }
    for (const sd of [-1, 1]) { const lx = sd * R * 0.98, lz = R * 0.05; this.addCollider(x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot), 1.3); }
    this.caves.push({ x, z, r: R * 0.8 });
    this.landmarks.push({ name: 'Пещера', zone: G.zoneAt(x, z), x, z, r: 6, cave: true });
  }
  this.nests = [];
  // уступы в горах: гнёзда и пещеры внутри склона, вход смотрит наружу
  for (const L of G.LEDGES) {
    if (L.step) continue;
    if (L.cave) {
      const s = 1.25, rot = Math.atan2(L.out.x, L.out.z), R = 4.5 * s;
      const cx = L.cx, cz = L.cz;
      put('cave_0', cx, cz, s, { rot, y: L.h - 0.3, noCollide: true });
      for (let k = 0; k < 10; k++) {
        const a = Math.PI * 0.62 + k / 9 * Math.PI * 0.76;
        const lx = Math.sin(a) * R, lz = Math.cos(a) * R;
        this.addCollider(cx + lx * Math.cos(rot) + lz * Math.sin(rot), cz - lx * Math.sin(rot) + lz * Math.cos(rot), 1);
      }
      // тёмный ход вглубь горы
      const hole = new THREE.Mesh(new THREE.CircleGeometry(R * 0.62, 14, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x050607, fog: true }));
      hole.position.set(cx - L.out.x * R * 0.55, L.h - 0.3, cz - L.out.z * R * 0.55); hole.rotation.y = rot; hole.scale.y = 0.85;
      scene.add(hole);
      this.caves.push({ x: cx, z: cz, r: R * 0.8, ledge: true });
      this.landmarks.push({ name: 'Пещера в скале', zone: 'mountains', x: cx, z: cz, r: 6, cave: true });
    } else if (this.nests.length % 3 === 1) {
      // часть уступов уже заняли дикие птицы
      L.egg = { x: L.x + L.out.x * 1.5, z: L.z + L.out.z * 1.5, y: L.h, s: r.range(1, 1.3) };
      put('nest', L.egg.x, L.egg.z, L.egg.s, { y: L.h });
      this.landmarks.push({ name: 'Уступ с гнездом', zone: 'mountains', x: L.x, z: L.z, r: 6 });
    } else {
      // свободный гнездовой уступ: мох и ветки, мягкий свет — видно издалека
      for (let k = 0; k < 5; k++) { const a = k * 1.25 + r(); put('fern', L.x + Math.cos(a) * L.r * 0.7, L.z + Math.sin(a) * L.r * 0.7, r.range(0.7, 1), { y: L.h, noCollide: true }); }
      halo(L.x, L.h + 1.2, L.z, 0xffe6a0, 9, 5, 0.45);
      this.landmarks.push({ name: 'Гнездовой уступ', zone: 'mountains', x: L.x, z: L.z, r: 6, nestSpot: true });
      this.nestLedges = this.nestLedges || []; this.nestLedges.push(L);
    }
    this.nests.push({ x: L.x, z: L.z, y: L.h, egg: L.egg || null });
    for (let k = 0; k < 2; k++) { const a = Math.atan2(-L.out.z, -L.out.x) + (k - 0.5) * 1.4; put('rock_' + (k * 2), L.x + Math.cos(a) * L.r * 0.9, L.z + Math.sin(a) * L.r * 0.9, r.range(0.8, 1.2), { noCollide: true }); }
  }
  // Лес великанов: огромные деревья с ветвями-площадками
  if (G.Canopy) G.Canopy.place(this, put, free, r);
  // Деревья и всё остальное по зонам: [prop, плотность на 1000 м², масштаб]
  const flora = {
    canopy: [['oak_2', 2.2, 0.9, 1.5], ['oak_0', 1.5, 0.9, 1.4], ['pine_1', 2, 0.9, 1.5], ['mossy_log_0', 1.4, 0.9, 1.4], ['mossy_log_1', 1.4, 0.9, 1.4], ['fern', 18, 0.8, 1.6], ['rock_1', 0.8, 0.5, 1.3], ['mushroom_1', 0.8, 0.8, 1.3]],
    forest: [['pine_0', 13, 0.75, 1.6], ['pine_1', 9, 0.75, 1.5], ['pine_2', 9, 0.75, 1.6], ['oak_0', 3.5, 0.8, 1.5], ['oak_1', 2.8, 0.8, 1.5], ['oak_2', 1.6, 0.85, 1.4], ['mossy_log_0', 0.9, 0.8, 1.3], ['mossy_log_1', 0.9, 0.8, 1.3], ['rock_0', 1.2, 0.5, 1.4], ['rock_1', 1.2, 0.5, 1.4], ['fern', 14, 0.7, 1.4], ['crystal_0', 0.05, 0.6, 1]],
    lake: [['oak_0', 3.5, 0.8, 1.4], ['oak_1', 3, 0.8, 1.4], ['oak_2', 1.4, 0.85, 1.3], ['pine_2', 3, 0.8, 1.4], ['mossy_log_0', 0.6, 0.8, 1.2], ['rock_2', 2, 0.5, 1.6], ['rock_3', 1.5, 0.5, 1.4], ['fern', 6, 0.7, 1.3]],
    mountains: [['pine_snow', 8, 0.7, 1.5], ['pine_2', 4, 0.7, 1.3], ['log', 0.4, 0.8, 1.2], ['cliff_0', 0.45, 0.7, 1.4], ['cliff_1', 0.45, 0.7, 1.4], ['rock_0', 3, 0.6, 1.8], ['rock_2', 3, 0.6, 1.8], ['crystal_0', 0.6, 0.6, 1.4], ['crystal_1', 0.4, 0.6, 1.3]],
    mushroom: [['deadtree_0', 1.5, 0.8, 1.3], ['deadtree_1', 1.5, 0.8, 1.3], ['mossy_log_0', 0.8, 0.8, 1.2], ['mossy_log_1', 0.8, 0.8, 1.2], ['fern', 10, 0.7, 1.5], ['rock_1', 1, 0.5, 1.2], ['rock_3', 1, 0.5, 1.2], ['pine_2', 1, 0.8, 1.1]],
    meadow: [['grass_0', 30, 0.8, 1.3], ['grass_1', 22, 0.8, 1.2], ['oak_0', 0.8, 0.8, 1.3], ['oak_1', 0.6, 0.8, 1.2], ['rock_1', 0.6, 0.5, 1.2], ['rock_3', 0.5, 0.5, 1.1], ['fern', 3, 0.6, 1.1]],
    ocean: [['rock_2', 1.2, 0.6, 1.5], ['rock_3', 1, 0.5, 1.4], ['oak_1', 0.4, 0.8, 1.2], ['fern', 3, 0.6, 1.1]],
    desert: [['cactus_0', 1.6, 0.8, 1.4], ['cactus_1', 1.4, 0.8, 1.3], ['rock_0', 0.8, 0.5, 1.4], ['rock_2', 0.6, 0.6, 1.5], ['cliff_0', 0.18, 1, 1.8], ['cliff_1', 0.18, 1, 1.8], ['deadtree_1', 0.25, 0.7, 1.1], ['palm', 0.15, 0.9, 1.2]],
    swamp: [['swamp_tree', 4.5, 0.8, 1.6], ['oak_2', 1.2, 0.8, 1.3], ['mossy_log_1', 1.2, 0.8, 1.3], ['deadtree_0', 1.6, 0.8, 1.3], ['fern', 10, 0.7, 1.5], ['reeds', 9, 0.8, 1.5], ['rock_3', 0.5, 0.5, 1.2], ['mushroom_1', 1.2, 0.8, 1.4]],
    volcano: [['lava_rock', 2.6, 0.7, 1.7], ['rock_0', 1.8, 0.6, 1.8], ['rock_2', 1.2, 0.6, 1.6], ['cliff_0', 0.3, 0.8, 1.5], ['cliff_1', 0.3, 0.8, 1.5], ['deadtree_1', 0.6, 0.7, 1.1]],
    tundra: [['pine_snow', 3.2, 0.8, 1.3], ['ice_spike', 1.2, 0.7, 1.6], ['rock_2', 1.6, 0.6, 1.6], ['rock_0', 1, 0.5, 1.4], ['cliff_1', 0.15, 0.8, 1.3]],
    ruins: [['column', 0.6, 0.9, 1.2], ['column_broken', 1.2, 0.8, 1.3], ['column_fallen', 0.8, 0.8, 1.2], ['wall', 0.6, 0.9, 1.3], ['arch', 0.15, 1, 1.2], ['deadtree_0', 1, 0.8, 1.2], ['oak_0', 1, 0.8, 1.1], ['rock_1', 1.5, 0.5, 1.3], ['fern', 4, 0.6, 1.2]],
  };
  const qk = quality === 'low' ? 0.6 : quality === 'high' ? 1.15 : 1;
  const area = Math.PI * G.WORLD_R * G.WORLD_R / 1000;
  const zoneShare = { forest: 0.115, lake: 0.067, mountains: 0.081, mushroom: 0.062, ruins: 0.062, meadow: 0.062, ocean: 0.03, desert: 0.11, swamp: 0.09, volcano: 0.08, tundra: 0.1, canopy: 0.06 };
  for (const zk in flora) {
    for (const [name, dens, s0, s1] of flora[zk]) {
      const want = Math.round(dens * area * zoneShare[zk] * qk);
      const big = this.lib.get(name).collide || 0;
      for (let i = 0, t = 0; i < want && t < want * 24; t++) {
        const p = rnd();
        if (p.zone !== zk || !inside(p.x, p.z, big > 2 ? -4 : 2) || Math.hypot(p.x, p.z) < 11) continue;
        if (!dry(p.x, p.z, 0.6)) continue;
        if (big && !free(p.x, p.z, big * 0.8)) continue;
        if (this.landmarks.some(l => Math.hypot(l.x - p.x, l.z - p.z) < (l.cave ? 13 : 9))) continue;
        if (G.SPRINGS.some(S => Math.hypot(S.x - p.x, S.z - p.z) < S.r + 3)) continue;
        // деревья растут рощами: густая чаща сменяется полянами
        if (/pine|oak_|swamp_tree|deadtree|palm/.test(name) && r() > 0.12 + 0.88 * smooth(0.32, 0.62, G.noise2(p.x * 0.022 + 31, p.z * 0.022 - 17))) continue;
        put(name, p.x, p.z, r.range(s0, s1));
        i++;
      }
    }
  }
  // камыш и кувшинки у воды
  for (let i = 0, t = 0; i < 260 * qk && t < 20000; t++) {
    const p = rnd(); const h = G.heightAt(p.x, p.z);
    if (h > G.WATER_Y - 0.6 && h < G.WATER_Y + 0.7 && inside(p.x, p.z) && free(p.x, p.z, 0.3)) { put('reeds', p.x, p.z, r.range(0.8, 1.4)); i++; }
  }
  for (let i = 0, t = 0; i < 120 * qk && t < 20000; t++) {
    const p = rnd(); const h = G.heightAt(p.x, p.z);
    if (h < G.WATER_Y - 0.8 && h > G.WATER_Y - 5 && inside(p.x, p.z)) { put('lily', p.x, p.z, r.range(0.6, 1.3), { y: G.WATER_Y + 0.02, noCollide: true }); i++; }
  }
  placed.lily && placed.lily.forEach(l => { l.y = G.WATER_Y + 0.03; });

  // Ягодные кусты (еда)
  const bushZones = { forest: 26, lake: 12, mushroom: 12, ruins: 8, mountains: 6, meadow: 14, swamp: 8, tundra: 5 };
  const berryGeo = new THREE.IcosahedronGeometry(0.12, 0);
  const berryMat = new THREE.MeshStandardMaterial({ color: 0xff3a6a, emissive: 0xff2a5a, emissiveIntensity: 0.6, flatShading: true });
  const addBush = (x, z) => {
    put('bush', x, z, 1, { rot: 0 });
    const y = G.heightAt(x, z), berries = [];
    for (let k = 0; k < 3; k++) { const a = k * 2.1; berries.push(new THREE.Vector3(x + Math.cos(a) * 0.6, y + 0.65 + (k % 2) * 0.2, z + Math.sin(a) * 0.6)); }
    this.bushes.push({ x, z, berries, count: 3, timer: 0 });
  };
  for (const zk in bushZones) for (let i = 0, t = 0; i < bushZones[zk] && t < 3000; t++) { const p = rnd(); if (p.zone !== zk || !dry(p.x, p.z) || !inside(p.x, p.z, 10) || !free(p.x, p.z, 1)) continue; addBush(p.x, p.z); i++; }
  addBush(4, -5); addBush(-6, 3);
  this.berryIM = new THREE.InstancedMesh(berryGeo, berryMat, this.bushes.length * 3);
  this.berryIM.frustumCulled = false;
  this.bushes.forEach((bu, i) => { bu.index = i; this.setBerries(bu); });
  scene.add(this.berryIM);

  // ---------- Корм под каждую диету ----------
  const im = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.frustumCulled = false; scene.add(m); return m; };
  // фруктовые деревья
  this.fruitTrees = [];
  const fruitZones = { forest: 14, lake: 10, meadow: 16, ruins: 4 };
  for (const zk in fruitZones) for (let i = 0, t = 0; i < fruitZones[zk] && t < 4000; t++) {
    const p = rnd(); if (p.zone !== zk || !dry(p.x, p.z, 1) || !inside(p.x, p.z, 12) || !free(p.x, p.z, 3) || Math.hypot(p.x, p.z) < 14) continue;
    const s = r.range(0.9, 1.25), y = G.heightAt(p.x, p.z);
    put('fruit_tree_' + r.int(0, 1), p.x, p.z, s);
    const fruit = [];
    for (let k = 0; k < 5; k++) { const a = k * 1.26 + r(); fruit.push(new THREE.Vector3(p.x + Math.cos(a) * 1.9 * s, y + (3.6 + r() * 1.6) * s, p.z + Math.sin(a) * 1.9 * s)); }
    this.fruitTrees.push({ x: p.x, z: p.z, fruit, count: 5, timer: 0 }); i++;
  }
  this.fruitIM = im(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshStandardMaterial({ color: 0xffa23a, emissive: 0xff6a10, emissiveIntensity: 0.45 }), this.fruitTrees.length * 5);
  this.fruitTrees.forEach((t, i) => { t.index = i; this.setFruit(t); });
  // муравейники
  this.mounds = [];
  const moundZones = { meadow: 12, ruins: 8, forest: 8, mushroom: 4, desert: 9, swamp: 5 };
  for (const zk in moundZones) for (let i = 0, t = 0; i < moundZones[zk] && t < 3000; t++) {
    const p = rnd(); if (p.zone !== zk || !dry(p.x, p.z, 1) || !inside(p.x, p.z, 10) || !free(p.x, p.z, 2) || Math.hypot(p.x, p.z) < 12) continue;
    put('insect_mound', p.x, p.z, r.range(0.8, 1.3)); this.mounds.push({ x: p.x, z: p.z, bites: 4, timer: 0 }); i++;
  }
  // цветы с нектаром
  this.nectar = [];
  const nectarZones = { meadow: 40, mushroom: 14, forest: 10, lake: 6, swamp: 8, desert: 5 };
  const nectarCols = [0xff7ae0, 0xffd27f, 0x7fd8ff, 0xc68cff, 0xff8a8a];
  for (const zk in nectarZones) for (let i = 0, t = 0; i < nectarZones[zk] && t < 4000; t++) {
    const p = rnd(); if (p.zone !== zk || !dry(p.x, p.z, 0.8) || !inside(p.x, p.z, 8) || !free(p.x, p.z, 0.5) || Math.hypot(p.x, p.z) < 9) continue;
    const col = r.pick(nectarCols);
    put('nectar_flower', p.x, p.z, r.range(0.9, 1.4), { col });
    this.nectar.push({ x: p.x, z: p.z, bites: 3, timer: 0 }); i++;
  }
  // рыбные места: в озере и реке
  this.fishSpots = [];
  for (let i = 0, t = 0; i < 26 && t < 20000; t++) {
    const p = rnd(); const h = G.heightAt(p.x, p.z);
    if (h > G.WATER_Y - 1.2 || h < G.WATER_Y - 9 || !inside(p.x, p.z)) continue;
    if (this.fishSpots.some(f => Math.hypot(f.x - p.x, f.z - p.z) < 14)) continue;
    this.fishSpots.push({ x: p.x, z: p.z, fish: 3, timer: 0, splash: r() * 3 }); i++;
  }
  // берег: точки, куда звери ходят пить
  this.shore = [];
  for (let i = 0, t = 0; i < 160 && t < 30000; t++) {
    const p = rnd(); const h = G.heightAt(p.x, p.z);
    if (h < G.WATER_Y + 0.05 || h > G.WATER_Y + 0.6 || !inside(p.x, p.z)) continue;
    if (!G.Survival.waterNear(p.x, p.z, 2.2)) continue;
    this.shore.push({ x: p.x, z: p.z }); i++;
  }
  this.puddles = [];
  // водопои: вода в чаше, камни по краю, камыш и мягкий свет
  this.springs = [];
  const springMat = new THREE.MeshStandardMaterial({ color: 0x16506a, transparent: true, opacity: 0.85, roughness: 0.05, metalness: 0.5, emissive: 0x06243a, emissiveIntensity: 0.5 });
  for (const S of G.SPRINGS) {
    const wy = S.h - 0.35, wr = S.r * 0.86;
    const disk = new THREE.Mesh(new THREE.CircleGeometry(wr, 24).rotateX(-Math.PI / 2), springMat);
    disk.position.set(S.x, wy, S.z); scene.add(disk);
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + r() * 0.3; put('rock_' + (k % 4), S.x + Math.cos(a) * (S.r + 0.6), S.z + Math.sin(a) * (S.r + 0.6), r.range(0.35, 0.6), { noCollide: true }); }
    for (let k = 0; k < 5; k++) { const a = r() * Math.PI * 2; put('reeds', S.x + Math.cos(a) * (S.r - 0.2), S.z + Math.sin(a) * (S.r - 0.2), r.range(0.7, 1.1), { noCollide: true }); }
    halo(S.x, wy + 0.6, S.z, 0x7fd8ff, S.r * 2.4, 2.5, 0.35);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; this.shore.push({ x: S.x + Math.cos(a) * (S.r + 0.3), z: S.z + Math.sin(a) * (S.r + 0.3), spring: S }); }
    this.springs.push({ x: S.x, z: S.z, r: wr, y: wy });
    this.landmarks.push({ name: 'Водопой', zone: S.zone, x: S.x, z: S.z, r: 6, spring: true });
  }
  // водоросли на глубине
  for (let i = 0, t = 0; i < 260 * qk && t < 30000; t++) {
    const p = rnd(); const h = G.heightAt(p.x, p.z);
    if (h > G.WATER_Y - 3 || !inside(p.x, p.z)) continue;
    put('kelp', p.x, p.z, r.range(0.8, 1.6) * Math.min(1.6, (G.WATER_Y - h) / 5), { noCollide: true }); i++;
  }
  // океан: кораллы и подводные места
  const coralCols = [0xff6a8a, 0xffa03a, 0xc06aff, 0x3ff7ff, 0xff5ae0];
  const corals = [];
  const coral = (x, z, s, col) => { const h = G.heightAt(x, z); if (h > G.WATER_Y - 2) return; corals.push({ x, y: h, z, s, col, kind: r() < 0.3 ? 1 : 0, rot: r() * 6.3 }); };
  for (let i = 0, t = 0; i < 160 * qk && t < 20000; t++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * G.OCEAN.r, x = G.OCEAN.x + Math.cos(a) * d, z = G.OCEAN.z + Math.sin(a) * d;
    if (G.heightAt(x, z) > G.WATER_Y - 2.5 || !inside(x, z)) continue;
    const col = r.pick(coralCols); coral(x, z, r.range(0.6, 1.5), col);
    if (i % 6 === 0) halo(x, G.heightAt(x, z) + 1.2, z, col, 4, 4, 0.45);
    i++;
  }
  const lmW = (name, x, z, build) => { this.landmarks.push({ name, zone: 'ocean', x, z, r: 12 }); build(x, z); };
  lmW('Коралловый риф', -58, 138, (x, z) => { for (let k = 0; k < 40; k++) coral(x + r.range(-11, 11), z + r.range(-11, 11), r.range(0.9, 2), coralCols[k % coralCols.length]); for (let k = 0; k < 4; k++) put('rock_' + k, x + r.range(-8, 8), z + r.range(-8, 8), r.range(1, 1.6)); halo(x, G.heightAt(x, z) + 2, z, 0xff8ab0, 16, 10, 0.5); });
  lmW('Затонувший храм', 18, 178, (x, z) => { put('statue', x, z, 1.2, { rot: 2.4 }); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; put(k % 2 ? 'column_broken' : 'column_fallen', x + Math.cos(a) * 8, z + Math.sin(a) * 8, 1.1); } put('arch', x - 10, z + 4, 1.1, { rot: 1.2 }); halo(x, G.heightAt(x, z) + 2.5, z, 0x7fe0ff, 10, 10, 0.6); });
  lmW('Пляж', -10, 98, () => {});
  // кораллы: ветвистые и круглые, одним набором инстансов
  {
    const br = new THREE.CylinderGeometry(0.05, 0.11, 1, 6); br.translate(0, 0.5, 0);
    const ball = new THREE.SphereGeometry(0.5, 10, 7); ball.scale(1, 0.7, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: 0x220a18, emissiveIntensity: 1 });
    const nB = corals.filter(c => !c.kind).length * 6, nS = corals.filter(c => c.kind).length;
    const bM = new THREE.InstancedMesh(br, mat, Math.max(1, nB)), sM = new THREE.InstancedMesh(ball, mat, Math.max(1, nS));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color();
    let ib = 0, is = 0;
    for (const c of corals) {
      cc.set(c.col);
      if (c.kind) { m4.compose(new THREE.Vector3(c.x, c.y + 0.15 * c.s, c.z), q.identity(), new THREE.Vector3(c.s, c.s, c.s)); sM.setMatrixAt(is, m4); sM.setColorAt(is++, cc); continue; }
      for (let k = 0; k < 6; k++) {
        const a = c.rot + k * 1.05, tilt = k === 0 ? 0 : 0.35 + (k % 3) * 0.2;
        q.setFromEuler(e.set(Math.cos(a) * tilt, 0, Math.sin(a) * tilt));
        const L = c.s * (k === 0 ? 1.3 : 0.7 + (k % 2) * 0.4);
        m4.compose(new THREE.Vector3(c.x + Math.cos(a) * 0.12 * c.s, c.y - 0.1, c.z + Math.sin(a) * 0.12 * c.s), q, new THREE.Vector3(c.s, L, c.s));
        bM.setMatrixAt(ib, m4); bM.setColorAt(ib++, cc.clone().offsetHSL(0, 0, (k % 2) * 0.08));
      }
    }
    bM.count = ib; sM.count = is; bM.frustumCulled = sM.frustumCulled = false;
    if (bM.instanceColor) bM.instanceColor.needsUpdate = true; if (sM.instanceColor) sM.instanceColor.needsUpdate = true;
    scene.add(bM, sM);
  }
  // пещеры (для норных) и гнёзда на столбах (для летунов)
  for (const P of G.PILLARS) {
    const top = G.heightAt(P[0], P[1]);
    const nx = P[0] + r.range(-1, 1), nz = P[1] + r.range(-1, 1), ns = r.range(1, 1.4);
    put('nest', nx, nz, ns, { y: top });
    for (let k = 0; k < 4; k++) { const a = k * 1.57 + r(); put(k % 2 ? 'cliff_0' : 'cliff_1', P[0] + Math.cos(a) * P[2] * 0.85, P[1] + Math.sin(a) * P[2] * 0.85, r.range(0.9, 1.3), { y: G.heightAt(P[0] + Math.cos(a) * (P[2] + 2), P[1] + Math.sin(a) * (P[2] + 2)) - 1, noCollide: true }); }
    this.nests.push({ x: P[0], z: P[1], y: top, egg: { x: nx, z: nz, y: top, s: ns } });
  }
  // большие обычные деревья: развилка под кроной — площадка, где можно стоять и вить гнездо
  if (G.Canopy) G.Canopy.addForks(this, put, r);
  this.landmarks.push({ name: 'Небесные столбы', zone: 'mountains', x: 64, z: -152, r: 22 });
  this.landmarks.push({ name: 'Река', zone: 'forest', x: 15, z: -60, r: 10 });
  // дождь
  this.weather = { rain: 0, next: 150 + r() * 120, left: 0 };
  const rainN = quality === 'low' ? 500 : 1100;
  const rg = new THREE.BufferGeometry(); this.rainPos = new Float32Array(rainN * 3);
  for (let i = 0; i < rainN; i++) { this.rainPos[i * 3] = r.range(-30, 30); this.rainPos[i * 3 + 1] = r.range(0, 30); this.rainPos[i * 3 + 2] = r.range(-30, 30); }
  rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos.slice(), 3));
  this.rain = new THREE.Points(rg, new THREE.PointsMaterial({ color: 0x9fc8ff, size: 0.12, transparent: true, opacity: 0, depthWrite: false }));
  this.rain.frustumCulled = false; scene.add(this.rain);
  this.puddleMat = new THREE.MeshStandardMaterial({ color: 0x1a3550, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  this.puddleGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  this.rnd = r;

  // Светящиеся цветы (без моделей, мелочь)
  const flowers = [];
  for (let i = 0; i < 1400 * qk; i++) {
    const p = rnd();
    if (!dry(p.x, p.z) || !inside(p.x, p.z) || ['mountains', 'ruins', 'desert', 'volcano', 'tundra'].indexOf(p.zone) >= 0) continue;
    flowers.push(p);
  }
  if (this.bellGlade) for (let i = 0; i < 90; i++) { const a = r() * 6.28, d = r() * 8; flowers.push({ x: this.bellGlade.x + Math.cos(a) * d, z: this.bellGlade.z + Math.sin(a) * d, bell: true }); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  const flM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.3, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }), flowers.length);
  flowers.forEach((f, i) => {
    m4.compose(v.set(f.x, G.heightAt(f.x, f.z) + 0.25, f.z), q.identity(), s3.setScalar(f.bell ? 1.6 : 1));
    flM.setMatrixAt(i, m4);
    flM.setColorAt(i, new THREE.Color(f.bell ? 0x7fb8ff : r.pick(f.zone === 'mushroom' ? [0xff7ae0, 0xc68cff, 0xffd27f] : [0x7fb8ff, 0xc68cff, 0x7fffd4, 0xffd27f])));
  });
  flM.instanceColor.needsUpdate = true;
  flM.frustumCulled = false;
  scene.add(flM);

  // Собираем всё расставленное в чанки по 100 м (отсечение по камере и дальности).
  this.buildChunks(placed);
  this.placedCount = Object.keys(placed).reduce((s, k) => s + placed[k].length, 0);

  // Пул точечных огней — двигается к ближайшим полянам.
  this.lightPool = [];
  const nL = quality === 'low' ? 2 : quality === 'high' ? 6 : 4;
  for (let i = 0; i < nL; i++) { const L = new THREE.PointLight(0xffffff, 1.1, 14, 1.8); scene.add(L); this.lightPool.push(L); }

  // Светлячки
  const ffN = quality === 'low' ? 300 : 700;
  const ffGeo = new THREE.BufferGeometry();
  this.ffBase = new Float32Array(ffN * 3);
  const ffPos = new Float32Array(ffN * 3);
  for (let i = 0; i < ffN; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * G.WORLD_R;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    this.ffBase[i * 3] = x; this.ffBase[i * 3 + 1] = Math.max(G.heightAt(x, z), G.WATER_Y) + r.range(0.6, 3.5); this.ffBase[i * 3 + 2] = z;
  }
  ffPos.set(this.ffBase);
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  this.fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ map: G.glowTexture(), color: 0xfff27a, size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  this.fireflies.frustumCulled = false;
  scene.add(this.fireflies);

  this.spawn = { x: 0, z: 0 };
};

// Текстура-деталь для земли (шум), умножается на цвета зон.
G.groundTexture = function () {
  if (G._groundTex) return G._groundTex;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N);
  const rr = G.rng(77);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = G.noise2(x / 16, y / 16) * 0.5 + G.noise2(x / 5 + 40, y / 5) * 0.3 + rr() * 0.2;
    const v = 150 + n * 105, i = (y * N + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.encoding = THREE.sRGBEncoding;
  return (G._groundTex = t);
};

// Всё расставленное склеиваем в статичные меши: один меш на материал в каждом чанке 100×100 м.
G.World.prototype.buildChunks = function (placed) {
  const CH = 100;
  const cells = new Map();
  for (const name in placed) for (const it of placed[name]) {
    const k = Math.floor(it.x / CH) + ',' + Math.floor(it.z / CH);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push([name, it]);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), e = new THREE.Euler();
  const nm = new THREE.Matrix3(), tmp = new THREE.Vector3(), col = new THREE.Color();
  const shadows = this.quality === 'high';
  cells.forEach((list, key) => {
    const [cx, cz] = key.split(',').map(Number);
    // сначала считаем размеры
    const byMat = new Map();
    for (const [name, it] of list) for (const part of this.lib.get(name).parts) {
      // в пустыне и на вулкане камни без мха и снега
      if ((part.name === 'moss' || part.name === 'snow') && (it.hot != null ? it.hot : (it.hot = ['desert', 'volcano'].indexOf(G.zoneAt(it.x, it.z)) >= 0))) continue;
      let b = byMat.get(part.mat);
      if (!b) { b = { mat: part.mat, name: part.name, nV: 0, nI: 0, items: [] }; byMat.set(part.mat, b); }
      b.nV += part.geo.attributes.position.count; b.nI += part.geo.index ? part.geo.index.count : part.geo.attributes.position.count;
      b.items.push([part.geo, it]);
    }
    const group = new THREE.Group();
    byMat.forEach((b) => {
      const isCap = b.name === 'cap';
      const pos = new Float32Array(b.nV * 3), nor = new Float32Array(b.nV * 3), uv = new Float32Array(b.nV * 2), idx = new Uint32Array(b.nI);
      const cols = isCap ? new Float32Array(b.nV * 3) : null;
      let vo = 0, io = 0;
      for (const [g, it] of b.items) {
        q.setFromEuler(e.set(0, it.rot, 0));
        m4.compose(v.set(it.x, it.y, it.z), q, s3.setScalar(it.s));
        nm.getNormalMatrix(m4);
        const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, c = P.count;
        if (isCap) col.set(it.col || 0x3ff7ff);
        for (let i = 0; i < c; i++) {
          tmp.fromBufferAttribute(P, i).applyMatrix4(m4); pos[(vo + i) * 3] = tmp.x; pos[(vo + i) * 3 + 1] = tmp.y; pos[(vo + i) * 3 + 2] = tmp.z;
          if (N) { tmp.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[(vo + i) * 3] = tmp.x; nor[(vo + i) * 3 + 1] = tmp.y; nor[(vo + i) * 3 + 2] = tmp.z; }
          if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
          if (cols) { cols[(vo + i) * 3] = col.r; cols[(vo + i) * 3 + 1] = col.g; cols[(vo + i) * 3 + 2] = col.b; }
        }
        if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo; io += a.length; }
        else { for (let i = 0; i < c; i++) idx[io + i] = vo + i; io += c; }
        vo += c;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (cols) geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere();
      let mat = b.mat;
      if (isCap) { mat = this._capMat || (this._capMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: b.mat.map || null, vertexColors: true, name: 'cap' })); }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false;
      if (shadows && !isCap) mesh.castShadow = true;
      mesh.receiveShadow = shadows;
      group.add(mesh);
    });
    this.scene.add(group);
    this.chunks.push({ group, x: (cx + 0.5) * CH, z: (cz + 0.5) * CH });
  });
};
G.STANDABLE = /rock|cliff|wall|arch|column|statue|stone|log|stump|basalt|boulder|brick|crate|ice|altar|block|ruin|mushroom_(giant|king)|crystal/;
G.World.prototype.addCollider = function (x, z, rad, camR, top, capR) {
  const c = { x, z, r: rad, cam: Math.max(rad, camR || 0) };
  if (top != null) { c.top = top; c.topR = rad * (capR || 1); }
  this.colliders.push(c);
  const k = Math.floor(x / 8) + ',' + Math.floor(z / 8);
  if (!this.grid.has(k)) this.grid.set(k, []);
  this.grid.get(k).push(c);
};

// Выталкивает позицию из деревьев и камней, держит в пределах мира.
G.stepH = (size) => 0.3 + 0.3 * Math.min(2, size || 1);
// верх предмета под точкой, если на него можно встать (или шагнуть)
G.World.prototype.surfaceAt = function (x, z, y, size) {
  let g = -1e9; const cx = Math.floor(x / 8), cz = Math.floor(z / 8), st = G.stepH(size);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const arr = this.grid.get((cx + i) + ',' + (cz + j)); if (!arr) continue;
    for (const c of arr) {
      if (c.top == null || c.top <= g || y < c.top - st) continue;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.topR * c.topR) g = c.top;
    }
  }
  return g;
};
G.World.prototype.collide = function (pos, rad, size) {
  const cx = Math.floor(pos.x / 8), cz = Math.floor(pos.z / 8);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const arr = this.grid.get((cx + i) + ',' + (cz + j));
    if (!arr) continue;
    for (const c of arr) {
      if (c.canopy || (c.top != null && pos.y > c.top - G.stepH(size))) continue;    // стоит сверху — не выталкивает
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const d = Math.hypot(dx, dz), min = c.r + rad;
      if (d < min && d > 0.0001) { pos.x = c.x + dx / d * min; pos.z = c.z + dz / d * min; }
    }
  }
  const d0 = Math.hypot(pos.x, pos.z);
  if (d0 > G.WORLD_R && !(G.Tutorial && G.Tutorial.active)) { pos.x *= G.WORLD_R / d0; pos.z *= G.WORLD_R / d0; }
};

// Насколько светло в точке (0 — темнота, 1 — у светящейся поляны или днём).
G.World.prototype.lightAt = function (x, z) {
  let best = this.daylight > 0.35 ? 1 : 0;
  if (best >= 1) return 1;
  for (const c of this.clusters) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < c.r * 1.6) best = Math.max(best, 1 - d / (c.r * 1.6));
  }
  for (const f of this.fires) { const d = Math.hypot(f.x - x, f.z - z); if (d < 12) best = Math.max(best, 1 - d / 12); }
  return best;
};
G.World.prototype.nearestLight = function (x, z) {
  let best = null, bd = 1e9;
  for (const c of this.clusters) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
  return best;
};
G.World.prototype.nearestFire = function (x, z) {
  let best = null, bd = 1e9;
  for (const f of this.fires) { const d = Math.hypot(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
  return best ? { f: best, d: bd } : null;
};
G.World.prototype.zoneAt = function (x, z) { return G.zoneAt(x, z); };

G.World.prototype.update = function (dt, px, pz) {
  this.time += dt;
  const t = this.time;
  const arr = this.fireflies.geometry.attributes.position.array, b = this.ffBase;
  for (let i = 0; i < arr.length; i += 3) {
    arr[i] = b[i] + Math.sin(t * 0.7 + i) * 0.8;
    arr[i + 1] = b[i + 1] + Math.sin(t * 1.3 + i * 0.5) * 0.4;
    arr[i + 2] = b[i + 2] + Math.cos(t * 0.6 + i * 0.3) * 0.8;
  }
  this.fireflies.geometry.attributes.position.needsUpdate = true;
  for (const f of this.fires) {
    f.flames.forEach((fl, i) => { fl.scale.y = 1 + Math.sin(t * 9 + i * 2) * 0.2; fl.rotation.y = t * (1 + i); });
    if (f.light) f.light.intensity = 2 + Math.sin(t * 13) * 0.3 + Math.sin(t * 7.3) * 0.3;
  }
  if (!this._lt || t - this._lt > 0.5) {
    this._lt = t;
    const sorted = this.clusters.slice().sort((a, c) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(c.x - px, c.z - pz));
    this.lightPool.forEach((L, i) => {
      const c = sorted[i];
      if (!c) return;
      L.color.set(c.color);
      L.position.set(c.x, G.heightAt(c.x, c.z) + 2, c.z);
    });
    // дальние чанки скрываем (их всё равно съедает туман)
    const far = this.quality === 'low' ? 150 : 185;
    for (const c of this.chunks) c.group.visible = Math.hypot(c.x - px, c.z - pz) < far;
  }
  this.updateSky(dt, px, pz);
  this.moon.position.set(px + this.lightDir.x * 60, Math.max(15, this.lightDir.y * 60), pz + this.lightDir.z * 60);
  this.moon.target.position.set(px, 0, pz);
  for (const bu of this.bushes) {
    if (bu.count < 3) {
      bu.timer += dt;
      if (bu.timer > 45) { bu.timer = 0; bu.count++; this.setBerries(bu); }
    }
  }
  const regrow = (list, key, max, sec, cb) => { for (const o of list) if (o[key] < max) { o.timer += dt; if (o.timer > sec) { o.timer = 0; o[key]++; if (cb) cb(o); } } };
  regrow(this.fruitTrees, 'count', 5, 50, (o) => this.setFruit(o));
  regrow(this.mounds, 'bites', 4, 50);
  regrow(this.nectar, 'bites', 3, 40);
  regrow(this.fishSpots, 'fish', 3, 45);
  // всплески рыбы рядом с игроком
  const game = G.game;
  if (game && game.fx) for (const f of this.fishSpots) {
    if (f.fish <= 0 || Math.hypot(f.x - px, f.z - pz) > 45) continue;
    f.splash -= dt;
    if (f.splash <= 0) { f.splash = 2 + Math.random() * 4; game.fx.burst(new THREE.Vector3(f.x + (Math.random() - 0.5) * 3, G.WATER_Y + 0.1, f.z + (Math.random() - 0.5) * 3), 0xbfe8ff, 6, 2.5); }
  }
  this.updateWeather(dt, px, pz);
};

G.World.prototype.setFruit = function (t) {
  const m = new THREE.Matrix4();
  t.fruit.forEach((p, k) => { const s = k < t.count ? 1 : 0; m.makeScale(s, s, s); m.setPosition(p); this.fruitIM.setMatrixAt(t.index * 5 + k, m); });
  this.fruitIM.instanceMatrix.needsUpdate = true;
};

// Дождь раз в несколько минут; после него остаются лужи, из которых можно пить.
G.World.prototype.updateWeather = function (dt, px, pz) {
  const W = this.weather, game = G.game;
  if (W.left > 0) {
    W.left -= dt;
    W.rain = Math.min(1, W.rain + dt * 0.3);
    if (W.left <= 0) W.next = 180 + Math.random() * 120;
    // лужи появляются вокруг игрока
    W.pT = (W.pT || 0) - dt;
    if (W.pT <= 0 && this.puddles.length < 14) {
      W.pT = 3;
      for (let t = 0; t < 12; t++) {
        const a = Math.random() * 6.28, d = 6 + Math.random() * 30, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
        const h = G.heightAt(x, z);
        if (h < G.WATER_Y + 0.5 || Math.abs(G.heightAt(x + 1.5, z) - h) > 0.35 || Math.abs(G.heightAt(x, z + 1.5) - h) > 0.35) continue;
        if (this.puddles.some(p => Math.hypot(p.x - x, p.z - z) < 6)) continue;
        const mesh = new THREE.Mesh(this.puddleGeo, this.puddleMat); mesh.position.set(x, h + 0.04, z); mesh.scale.setScalar(0.01); this.scene.add(mesh);
        const pd = { x, z, r: 0.01, max: 1.2 + Math.random() * 1.4, mesh }; this.puddles.push(pd); this.shore.push(pd); break;
      }
    }
  } else {
    W.rain = Math.max(0, W.rain - dt * 0.25);
    W.next -= dt;
    if (W.next <= 0) { W.left = 60 + Math.random() * 30; if (game && game.ui) game.ui.toast('Начинается дождь. После него останутся лужи — из них можно пить.', 'info', 4); }
  }
  for (let i = this.puddles.length - 1; i >= 0; i--) {
    const p = this.puddles[i];
    p.r = W.left > 0 ? Math.min(p.max, p.r + dt * 0.3) : p.r - dt * 0.012;
    p.mesh.scale.set(Math.max(0.01, p.r), 1, Math.max(0.01, p.r * 0.8));
    if (p.r <= 0.05 && W.left <= 0) { this.scene.remove(p.mesh); this.puddles.splice(i, 1); const k = this.shore.indexOf(p); if (k >= 0) this.shore.splice(k, 1); }
  }
  this.rain.visible = W.rain > 0.01;
  if (this.rain.visible) {
    this.rain.material.opacity = W.rain * 0.6;
    const a = this.rain.geometry.attributes.position.array, b = this.rainPos, y0 = Math.max(G.heightAt(px, pz), G.WATER_Y);
    for (let i = 0; i < a.length; i += 3) {
      b[i + 1] -= dt * 22; if (b[i + 1] < 0) b[i + 1] += 30;
      a[i] = px + b[i]; a[i + 1] = y0 + b[i + 1]; a[i + 2] = pz + b[i + 2];
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }
};

G.World.prototype.setBerries = function (bu) {
  const m = new THREE.Matrix4();
  bu.berries.forEach((p, k) => { m.makeScale(k < bu.count ? 1 : 0, k < bu.count ? 1 : 0, k < bu.count ? 1 : 0); m.setPosition(p); this.berryIM.setMatrixAt(bu.index * 3 + k, m); });
  this.berryIM.instanceMatrix.needsUpdate = true;
};

G.World.prototype.takeBerry = function (x, z) {
  for (const bu of this.bushes) {
    if (bu.count > 0 && Math.hypot(bu.x - x, bu.z - z) < 1.9) {
      bu.count--; this.setBerries(bu);
      return true;
    }
  }
  return false;
};

// Смена дня и ночи. Полный круг — G.DAY_LENGTH секунд. Цвета тёмные и таинственные даже днём.
G.DAY_LENGTH = 480;
G.World.prototype.updateSky = function (dt, px, pz) {
  this.dayTime = (this.dayTime + dt / G.DAY_LENGTH) % 1;
  const ang = (this.dayTime - 0.25) * Math.PI * 2;
  const sunY = Math.cos(ang), sunX = Math.sin(ang);
  const day = G.clamp(sunY * 2.2 + 0.25, 0, 1);
  this.daylight = day;
  const lerpC = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
  const dusk = G.clamp(1 - Math.abs(sunY) * 3, 0, 1);
  this.scene.background = lerpC(0x070d22, 0x34445c, day).lerp(new THREE.Color(0x6a3a5a), dusk * 0.45);
  this.scene.fog.color.copy(lerpC(0x0b1733, 0x344052, day).lerp(new THREE.Color(0x5a3450), dusk * 0.35));
  if (this.baseFog == null) this.baseFog = this.scene.fog.density;
  // в горах туман гуще
  const mist = G.zoneWeights(px, pz).mountains;
  this.scene.fog.density = this.baseFog * (1 - day * 0.3) * (1 + mist * 0.5);
  this.hemi.intensity = 0.45 + day * 0.25;
  this.hemi.color.copy(lerpC(0x5a6cb8, 0xb8c8e0, day));
  const sunUp = sunY > -0.05;
  this.lightDir = sunUp ? new THREE.Vector3(sunX, Math.max(0.15, sunY), 0.35).normalize() : new THREE.Vector3(-sunX, Math.max(0.2, -sunY), -0.35).normalize();
  this.moon.color.copy(sunUp ? lerpC(0xffb27a, 0xfff0d8, G.clamp(sunY * 3, 0, 1)) : new THREE.Color(0xaabfff));
  this.moon.intensity = sunUp ? 0.35 + day * 0.6 : 0.5;
  this.sunSpr.position.set(px + sunX * 400, sunY * 400, pz + 140);
  this.sunSpr.material.opacity = G.clamp(sunY * 4 + 0.4, 0, 1);
  this.moonSpr.position.set(px - sunX * 400, -sunY * 400, pz - 140);
  this.moonSpr.material.opacity = G.clamp(-sunY * 4 + 0.4, 0, 1);
  this.stars.material.transparent = true;
  this.stars.material.opacity = 1 - day;
  for (const h of this.halos) h.material.opacity = (h.userData.op || (h.userData.op = h.material.opacity)) * (1 - day * 0.8);
  if (this.fireflies) this.fireflies.material.opacity = 1 - day * 0.9;
};
G.World.prototype.isNight = function () { return this.daylight < 0.35; };
