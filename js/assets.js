// Библиотека деталей из Blender (assets/creature_parts.glb) и карта (assets/map.glb).
// Если файлов нет, игра собирает существ и мир процедурно, как раньше.
//
// Договорённость об именах в Blender (генератор: tools/make_parts.py):
//   part__<slot>__<id> — деталь. slot: body_quadruped, body_biped, body_bird, body_serpent, body_insect, body_fish,
//                        head, ears, horns, tail, wings, leg, arm, fin
//   sock__<name>__uN   — пустышка-разъём: head, tail, wings, leg_0…leg_7, arm_0/1, fin_0/1, ears, horns
//   seg__<n>__uN       — сегменты тела змеи (для волны)
//   part__skins__lib   — образцы материалов skin__fur, skin__scales… (текстуры кожи)
//   свойства детали (Custom Properties): tags="forest,predator", species="wolf,fox", bodies="quadruped"
//   материалы: mat.primary / mat.secondary / mat.eye / mat.horn / mat.dark (+ любые текстуры)
'use strict';

// Склейка нескольких геометрий (position/normal/uv) в одну.
G.mergeGeos = function (geos) {
  if (geos.length === 1) return geos[0];
  let nV = 0, nI = 0; const hasUV = geos.every(g => g.attributes.uv);
  geos.forEach(g => { nV += g.attributes.position.count; nI += g.index ? g.index.count : g.attributes.position.count; });
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = hasUV ? new Float32Array(nV * 2) : null;
  const idx = new Uint32Array(nI);
  let vo = 0, io = 0;
  geos.forEach(g => {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, vo * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, vo * 3);
    if (uv) uv.set(g.attributes.uv.array, vo * 2);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo; io += a.length; }
    else { for (let i = 0; i < c; i++) idx[io + i] = vo + i; io += c; }
    vo += c;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
};

G.Assets = {
  ready: false, parts: {}, bySlot: {}, skins: {}, map: null, mapReady: false,

  load(onStatus) {
    this.promise = this._load(onStatus).finally(() => { this.done = true; });
    return this.promise;
  },
  async _load(onStatus) {
    if (!THREE.GLTFLoader) return;
    if (location.protocol === 'file:') { console.info('Детали Blender загружаются только через start.bat (локальный сервер).'); return; }
    const loader = new THREE.GLTFLoader();
    const get = (url) => new Promise((res) => loader.load(url, res, undefined, () => res(null)));
    if (onStatus) onStatus('Загружаю детали существ…');
    const parts = await get('assets/creature_parts.glb');
    if (parts) this.indexParts(parts.scene);
    await this.loadSurfaceMaps();
    if (onStatus) onStatus('Загружаю модели существ…');
    const npcs = await get('assets/npcs.glb');
    if (npcs) this.indexNpcs(npcs.scene);
    if (onStatus) onStatus('Загружаю карту…');
    const map = await get('assets/map.glb');
    if (map) { this.map = map.scene; this.mapReady = true; }
  },

  // Настоящие карты поверхности (CC0, assets/textures/SOURCES.txt): чешуя, кожа перепонки, рог.
  async loadSurfaceMaps() {
    const tl = new THREE.TextureLoader(), get = (n, srgb, rep) => new Promise(res => tl.load('assets/textures/' + n, tx => { tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(rep, rep); if (srgb) tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 4; res(tx); }, undefined, () => res(null)));
    const [sn, sr, sa, mn, mr, hn] = await Promise.all([get('scales_normal.jpg', false, 3), get('scales_rough.jpg', false, 3), get('scales_ao.jpg', true, 3), get('membrane_normal.jpg', false, 2), get('membrane_rough.jpg', false, 2), get('horn_normal.jpg', false, 2)]);
    const sc = this.skins.scales;
    if (sc && sn) { sc.normalMap = sn; sc.normalScale = new THREE.Vector2(1.2, 1.2); if (sr) { sc.roughnessMap = sr; sc.roughness = 0.9; } if (sa) sc.map = sa; sc.needsUpdate = true; }
    this.surf = { membraneN: mn, membraneR: mr, hornN: hn, feather: G.featherCard(), veins: G.membraneVeins() };
  },

  indexParts(root) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = /^part__([a-z_]+?)__(.+)$/.exec(o.name);
      if (!m) return;
      if (m[1] === 'skins') { o.traverse(s => { if (s.isMesh && /^skin__/.test(s.material.name)) this.skins[s.material.name.slice(6)] = s.material; }); return; }
      const ud = o.userData || {};
      const split = (s) => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
      this.mergePart(o);
      const part = { id: m[2], slot: m[1], obj: o, tags: split(ud.tags), species: split(ud.species), bodies: split(ud.bodies) };
      this.parts[m[1] + '.' + m[2]] = part;
      if (!/_h$/.test(m[2])) (this.bySlot[m[1]] = this.bySlot[m[1]] || []).push(part);   // задние пары звериных ног выбираются сами
    });
    this.ready = Object.keys(this.bySlot).some(s => s.startsWith('body_'));
  },

  // Цельные модели со скелетом: npc__<id>. Идут в каталог как слот «npc».
  indexNpcs(root) {
    const split = (s) => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
    root.children.slice().forEach((o) => {
      const m = /^npc__(.+)$/.exec(o.name);
      if (!m) return;
      const ud = o.userData || {};
      const part = { id: m[1], slot: 'npc', obj: o, tags: split(ud.tags), species: split(ud.species), bodies: [ud.body] };
      this.parts['npc.' + m[1]] = part;
      (this.bySlot.npc = this.bySlot.npc || []).push(part);
    });
    this.npcReady = !!this.bySlot.npc;
  },

  // Склеивает меши детали с одинаковым материалом (меньше вызовов отрисовки). Сегменты змеи не трогаем.
  mergePart(o) {
    const groups = {};
    o.children.slice().forEach(c => {
      if (!c.isMesh || /^seg__/.test(c.name)) return;
      const k = c.material.uuid;
      (groups[k] = groups[k] || []).push(c);
    });
    for (const k in groups) {
      const list = groups[k];
      if (list.length < 2) continue;
      const geos = list.map(c => { c.updateMatrix(); const g = c.geometry.clone(); g.applyMatrix4(c.matrix); return g; });
      const mesh = new THREE.Mesh(G.mergeGeos(geos), list[0].material);
      mesh.name = list[0].name;
      list.forEach(c => o.remove(c));
      o.add(mesh);
    }
  },

  // Список деталей для Claude: slot -> [id…]
  catalog() {
    const out = {};
    for (const s in this.bySlot) out[s] = this.bySlot[s].map(p => ({ id: p.id, tags: p.tags, species: p.species }));
    return out;
  },

  // Подбор деталей под паспорт: сначала выбор ИИ, затем совпадение вида и тегов, затем сид.
  choose(p, wish, r) {
    if (!this.ready && !this.npcReady) return null;
    const tags = new Set(p.tags.concat(p.materials, [p.pose, p.element || '', p.skin]));
    const pick = (slot, need) => {
      const list = (this.bySlot[slot] || []).filter(x => !need || !x.bodies.length || x.bodies.indexOf(p.body) >= 0);
      if (!list.length) return null;
      if (wish && wish[slot] && list.some(x => x.id === wish[slot])) return wish[slot];
      let best = null, bs = -1;
      for (const x of list) {
        if (slot === 'wings' && G.ARM_WINGS[x.id]) continue;
        let s = r() * 0.8;
        if (x.species.indexOf(p.species) >= 0) s += 5;
        x.tags.forEach(t => { if (tags.has(t)) s += 1; });
        if (s > bs) { bs = s; best = x.id; }
      }
      return best;
    };
    const P = p.parts, body = pick('body_' + p.body), plume = body === 'plumewyrm', wyv = body === 'wyvernbody' || body === 'wyvernplume';
    return {
      npc: this.npcReady ? pick('npc', true) : null,
      body,
      head: plume && !(wish && wish.head) ? 'plumecrest' : pick('head', true),
      ears: P.ears !== 'none' ? pick('ears', true) : null,
      horns: P.horns !== 'none' ? pick('horns', true) : null,
      tail: P.tail !== 'none' ? (plume && !(wish && wish.tail) ? 'plumewyrm' : pick('tail', true)) : null,
      wings: P.wings || wyv ? (plume && !(wish && wish.wings) ? 'armfeather' : wyv && !(wish && G.WING_JOINTS[wish.wings]) ? (body === 'wyvernplume' ? 'eagle' : 'wyvern') : pick('wings', true)) : null,
      leg: pick('leg', true), arm: pick('arm', true), fin: pick('fin', true),
    };
  },
};

// Перекраска материалов модели под паспорт (цвета, текстура кожи, свечение).
// Дыры в перепонке при травме: шум по координатам детали, управляется m.userData.tear.value.
G.patchWingTear = function (m) {
  // дыры только на больном крыле: сторона считается по миру (центр тела и направление вправо задаются каждый кадр)
  const tear = m.userData.tear = { value: 0 }, side = m.userData.tearSide = { value: 0 };
  const C = m.userData.tearC = { value: new THREE.Vector3() }, R = m.userData.tearR = { value: new THREE.Vector3(1, 0, 0) }, prev = m.onBeforeCompile;
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    Object.assign(sh.uniforms, { uTear: tear, uTearSide: side, uTearC: C, uTearR: R });
    sh.vertexShader = 'varying vec3 vTearP; varying vec3 vTearW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTearP = position; vTearW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uTear; uniform float uTearSide; uniform vec3 uTearC; uniform vec3 uTearR;\nvarying vec3 vTearP; varying vec3 vTearW;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (uTear > 0.0 && (uTearSide == 0.0 || sign(dot(vTearW - uTearC, uTearR)) == uTearSide)) { vec3 q = floor(vTearP * 9.0); float h = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); if (h < uTear * 0.45) discard; }');
  };
  m.customProgramCacheKey = function () { return 'wingtear'; };
};
// Лицо из конструктора: длина морды, размер челюсти и глаз (сдвигает вершины головы).
G.applyFace = function (h, F) {
  const sn = F.snout || 1, jw = F.jaw || 1, ey = F.eyes || 1;
  if (sn === 1 && jw === 1 && ey === 1) return;
  const z0 = 0.12, yJ = -0.01;
  const fz = (z) => z > z0 ? z0 + (z - z0) * sn : z;
  h.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(h.matrixWorld).invert(), M = new THREE.Matrix4(), Mi = new THREE.Matrix4(), v = new THREE.Vector3();
  h.traverse(o => {
    if (!o.isMesh) { if (/^sock__mouth/.test(o.name)) o.position.z = fz(o.position.z); return; }
    M.multiplyMatrices(inv, o.matrixWorld); Mi.copy(M).invert();
    const g = o.geometry = o.geometry.clone(), P = g.attributes.position;
    const eye = /eye/i.test((o.material && o.material.name) || '');
    if (eye) {
      const c = [new THREE.Vector3(), new THREE.Vector3()], cn = [0, 0];
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); const k = v.x < 0 ? 0 : 1; c[k].add(v); cn[k]++; }
      c.forEach((q, k) => q.multiplyScalar(1 / Math.max(1, cn[k])));
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); const q = c[v.x < 0 ? 0 : 1]; v.sub(q).multiplyScalar(ey); v.x += q.x; v.y += q.y; v.z += fz(q.z); v.applyMatrix4(Mi); P.setXYZ(i, v.x, v.y, v.z); }
    } else {
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M);
        if (v.y < yJ && v.z > 0.05) v.y = yJ + (v.y - yJ) * jw;
        v.z = fz(v.z);
        v.applyMatrix4(Mi); P.setXYZ(i, v.x, v.y, v.z);
      }
    }
    P.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
  });
};
// Притягивает прикреплённую часть к поверхности: если разъём висит в воздухе, сдвигает его на ближайшую точку тела и чуть внутрь.
G.snapToSurface = function (g, root, meshes, inset) {
  if (!g || !meshes.length) return;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const S = g.position.clone(); let best = Infinity; const bp = new THREE.Vector3(), bn = new THREE.Vector3();
  for (const m of meshes) {
    M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M);
    const P = m.geometry.attributes.position, NA = m.geometry.attributes.normal;
    for (let i = 0; i < P.count; i += 1) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); const d = v.distanceToSquared(S);
      if (d < best) { best = d; bp.copy(v); if (NA) bn.fromBufferAttribute(NA, i).applyMatrix3(N).normalize(); else bn.copy(v).sub(S).negate().normalize(); }
    }
  }
  if (!isFinite(best)) return;
  n.copy(S).sub(bp);
  if (n.dot(bn) <= 0) return; // разъём уже внутри тела
  g.position.copy(bp).addScaledVector(bn, -inset);
};
// Карточка пера, нарисованная в коде: стержень, бородки под углом, рваный край (прозрачность) и карта рельефа.
// UV пера: v от основания (0) к кончику (1), u поперёк (0.5 — стержень).
G.featherCard = function () {
  const W = 128, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), hgt = new Float32Array(W * H);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rag = []; for (let i = 0; i < 160; i++) rag.push(rnd());             // неровность края по бородкам
  const splits = []; for (let i = 0; i < 2; i++) splits.push([rnd() * 0.75 + 0.15, rnd() < 0.5 ? -1 : 1, 0.012 + rnd() * 0.02]);
  for (let y = 0; y < H; y++) {
    const v = 1 - y / H;                                                      // строка 0 картинки — кончик пера
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, a = u - 0.5, side = a < 0 ? -1 : 1, s = Math.abs(a) * 2;
      const barbPos = v - s * 0.22;                                           // бородки идут от стержня к кончику
      const bi = Math.floor(barbPos * 150), bf = barbPos * 150 - bi;
      const groove = 0.5 + 0.5 * Math.cos(bf * Math.PI * 2);
      const shaft = Math.max(0, 1 - Math.abs(a) * W / (2.2 - 1.6 * v));
      let alpha = 1;
      const edge = 0.95 + 0.05 * rag[(bi + (side > 0 ? 80 : 0)) & 159] - (v > 0.9 ? (v - 0.9) * 2.5 : 0);
      if (s > edge) alpha = 0;
      for (const [sv, ss, sw] of splits) if (ss === side && s > 0.35 && Math.abs(barbPos - sv) < sw * s) alpha = 0; // разошедшиеся бородки
      if (v < 0.08) alpha *= s < 0.5 + v * 6 ? 1 : 0;                          // пух у основания уже
      const tone = 0.78 + 0.16 * groove + 0.08 * (rag[bi & 159] - 0.5) - 0.12 * s * s + 0.25 * shaft - (v < 0.12 ? 0.1 : 0);
      const c = Math.max(0, Math.min(255, tone * 255)), i4 = (y * W + x) * 4;
      img.data[i4] = img.data[i4 + 1] = img.data[i4 + 2] = c; img.data[i4 + 3] = alpha * 255;
      hgt[y * W + x] = groove * 0.6 + shaft * 1.4;
    }
  }
  ctx.putImageData(img, 0, 0);
  const nc = document.createElement('canvas'); nc.width = W; nc.height = H; const nctx = nc.getContext('2d'), nimg = nctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hx = hgt[y * W + Math.min(W - 1, x + 1)] - hgt[y * W + Math.max(0, x - 1)], hy = hgt[Math.min(H - 1, y + 1) * W + x] - hgt[Math.max(0, y - 1) * W + x];
    const nx = -hx * 1.5, ny = hy * 1.5, l = Math.hypot(nx, ny, 1), i4 = (y * W + x) * 4;
    nimg.data[i4] = (nx / l * 0.5 + 0.5) * 255; nimg.data[i4 + 1] = (ny / l * 0.5 + 0.5) * 255; nimg.data[i4 + 2] = (1 / l * 0.5 + 0.5) * 255; nimg.data[i4 + 3] = 255;
  }
  nctx.putImageData(nimg, 0, 0);
  const map = new THREE.CanvasTexture(cv), normal = new THREE.CanvasTexture(nc);
  map.encoding = THREE.sRGBEncoding; map.flipY = false; normal.flipY = false; map.anisotropy = normal.anisotropy = 4;
  return { map, normal };
};
// Сосуды и морщинки перепонки (идея из прогона бесплатных моделей, переписано под игру): ветвящиеся жилки
// на светлой коже, бесшовно по краям, чтобы текстура повторялась по крылу.
G.membraneVeins = function () {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
  const seg = (ax, ay, bx, by, w, a) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { x.beginPath(); x.moveTo(ax + ox, ay + oy); x.lineTo(bx + ox, by + oy); x.lineWidth = w; x.strokeStyle = 'rgba(70,40,40,' + a + ')'; x.stroke(); } };
  x.lineCap = 'round';
  const vein = (px, py, ang, w, len, depth) => {
    for (let i = 0; i < len && w > 0.4; i++) {
      const nx = px + Math.cos(ang) * 6, ny = py + Math.sin(ang) * 6;
      seg(px, py, nx, ny, w, 0.5); px = nx; py = ny; ang += (rnd() - 0.5) * 0.35; w *= 0.985;
      if (depth < 3 && rnd() < 0.07) vein(px, py, ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), w * 0.6, len * 0.6, depth + 1);
    }
  };
  for (let i = 0; i < 7; i++) vein(rnd() * S, rnd() * S, rnd() * Math.PI * 2, 2.6 + rnd() * 1.4, 60 + rnd() * 50, 0);
  for (let i = 0; i < 140; i++) { const px = rnd() * S, py = rnd() * S, a = rnd() * Math.PI; seg(px, py, px + Math.cos(a) * 14, py + Math.sin(a) * 14, 0.8, 0.12); } // мелкие складки кожи
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
};
G.makeTinter = function (p) {
  const A = G.Assets;
  const mats = [];
  const matCache = {};
  const tint = (src) => {
    const key = src.uuid;
    if (matCache[key]) return matCache[key];
    const m = src.clone();
    const n = (src.name || '').toLowerCase();
    const role = n.indexOf('secondary') >= 0 || n.indexOf('accent') >= 0 ? 'secondary' : n.indexOf('eye') >= 0 ? 'eye' : n.indexOf('horn') >= 0 || n.indexOf('dark') >= 0 ? 'keep' : 'primary';
    const sk = A.skins[p.skin] || A.skins.fur;
    if ((role === 'primary' || (role === 'secondary' && n.indexOf('membrane') < 0)) && sk) {
      m.map = sk.map; m.normalMap = sk.normalMap; if (sk.normalScale) m.normalScale = sk.normalScale.clone(); if (sk.roughnessMap) m.roughnessMap = sk.roughnessMap;
      if (role === 'primary') { m.roughness = sk.roughness; m.metalness = sk.metalness; }
    }
    if (n.indexOf('__feather') >= 0 && A.surf && A.surf.feather) {
      // перо: своя карточка с бородками и рваным краем вместо общей текстуры кожи
      m.map = A.surf.feather.map; m.normalMap = A.surf.feather.normal; m.normalScale = new THREE.Vector2(0.7, 0.7); m.roughnessMap = null;
      m.alphaTest = 0.5; m.transparent = false; m.roughness = 0.65; m.metalness = 0;
    }
    if (role === 'primary' && m.color) { m.side = THREE.FrontSide; m.color.multiply(new THREE.Color(p.colors.primary).convertSRGBToLinear()); G.applyPattern(m, p); }
    if (role === 'secondary' && m.color) {
      // перепонка крыла: темнее и ближе к основному цвету, а не яркая пластина
      const sc = new THREE.Color(p.colors.secondary);
      if (n.indexOf('membrane') < 0) m.side = THREE.FrontSide; // двусторонние перья в зеркальном крыле давали чёрные пятна
      if (n.indexOf('membrane') >= 0) {
        sc.lerp(new THREE.Color(p.colors.primary), 0.55).multiplyScalar(0.6); m.side = THREE.DoubleSide;
        // тонкая перепонка просвечивает и рвётся при травме крыла
        m.transparent = true; m.opacity = n.indexOf('ghost') >= 0 ? 0.45 : n.indexOf('crystal') >= 0 ? 0.65 : 0.8; m.depthWrite = false;
        if (m.emissive) m.emissive = sc.clone().multiplyScalar(n.indexOf('ghost') >= 0 || n.indexOf('crystal') >= 0 ? 0.6 : 0.2);
        const sf = A.surf || {}; if (sf.membraneN) { m.normalMap = sf.membraneN; m.normalScale = new THREE.Vector2(0.8, 0.8); } if (sf.membraneR) { m.roughnessMap = sf.membraneR; m.roughness = 0.85; } if (sf.veins && n.indexOf('crystal') < 0 && n.indexOf('ghost') < 0) m.map = sf.veins;
        G.patchWingTear(m);
      }
      m.color.multiply(sc.convertSRGBToLinear());
      if (n.indexOf('flame') >= 0 && m.emissive) { m.color.multiply(new THREE.Color(0xffa040)); m.emissive = new THREE.Color(0xff5a10).lerp(new THREE.Color(p.colors.secondary), 0.2); m.emissiveIntensity = 0.85; }
    }
    if (m.emissive) {
      if (role === 'eye' && p.glow) { m.emissive = new THREE.Color(p.colors.secondary); m.emissiveIntensity = 1.5; }
      else if (p.glow && role === 'secondary') { m.emissive = new THREE.Color(p.colors.secondary); m.emissiveIntensity = 0.6; }
      else if (p.element === 'fire' && role !== 'eye') { m.emissive = new THREE.Color(0xff5a10); m.emissiveIntensity = role === 'secondary' ? 0.7 : 0.05; }
      else if (p.element === 'shadow') { m.emissive = new THREE.Color(0x2a1050); m.emissiveIntensity = 0.5; }
    }
    if (role === 'keep' && n.indexOf('horn') >= 0 && A.surf && A.surf.hornN) { m.normalMap = A.surf.hornN; m.normalScale = new THREE.Vector2(0.5, 0.5); }
    if (p.skin === 'crystal' || p.skin === 'slime') { m.transparent = true; m.opacity = 0.85; }
    m.userData.baseEmissive = m.emissive ? m.emissive.clone() : new THREE.Color(0);
    m.userData.baseEmissiveIntensity = m.emissiveIntensity || 0;
    m.userData.baseOpacity = m.opacity;
    if (!m.emissive) m.emissive = new THREE.Color(0);
    mats.push(m);
    matCache[key] = m;
    return m;
  };
  return { tint, mats };
};

// Сборка существа из деталей Blender. Возвращает тот же «риг», что и процедурный строитель.
G.buildModelFromParts = function (p) {
  const A = G.Assets, sel = p.parts3d;
  const get = (slot, id) => id && A.parts[slot + '.' + id];
  const bodyPart = get('body_' + p.body, sel && sel.body);
  if (!bodyPart) return null;
  const T = G.makeTinter(p), mats = T.mats, tint = T.tint;
  const cloneOf = (part) => {
    const c = part.obj.clone(true);
    c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1);
    c.traverse(o => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material); o.castShadow = true; } });
    return c;
  };
  const socks = (obj) => { const s = {}; obj.traverse(o => { const m = /^sock__(.+?)__u\d+$/.exec(o.name); if (m && !s[m[1]]) s[m[1]] = o; }); return s; };
  // внешняя группа повторяет разъём, внутренняя — шарнир для анимации
  const at = (parent, sock) => { const g = new THREE.Group(); g.position.copy(sock.position); g.quaternion.copy(sock.quaternion); g.scale.copy(sock.scale); parent.add(g); const j = new THREE.Group(); g.add(j); return j; };

  const group = new THREE.Group();
  const scaleG = new THREE.Group(); group.add(scaleG);
  scaleG.scale.setScalar(p.size);
  const bodyG = new THREE.Group(); scaleG.add(bodyG);
  const body = cloneOf(bodyPart);
  bodyG.add(body);
  const bodyMeshes = []; body.traverse(o => { if (o.isMesh) bodyMeshes.push(o); });
  const rig = { group, scaleG, bodyG, headG: null, legs: [], arms: [], tails: [], ears: [], wings: [], segments: [], fins: [], mats, body: p.body, fromParts: true };
  const bs = socks(body);

  // голова
  const headG = new THREE.Group();
  if (bs.head) { headG.position.copy(bs.head.position); headG.quaternion.copy(bs.head.quaternion); }
  body.add(headG);
  rig.headG = headG;
  const headPart = get('head', sel.head);
  if (headPart) {
    const h = cloneOf(headPart); headG.add(h);
    if (p.face) G.applyFace(h, p.face);
    const hs = socks(h), headMeshes = []; h.traverse(o => { if (o.isMesh) headMeshes.push(o); });
    G.snapToSurface(headG, body, bodyMeshes, 0.05);
    const atH = (sock, inset) => { const j = at(h, sock); G.snapToSurface(j.parent, h, headMeshes, inset); return j; };
    const ears = get('ears', sel.ears);
    if (ears && hs.ears) { const piv = atH(hs.ears, 0.012); piv.add(cloneOf(ears)); piv.userData.side = 1; piv.userData.type = p.parts.ears; rig.ears.push(piv); }
    const horns = get('horns', sel.horns);
    if (horns && hs.horns) { const hj = atH(hs.horns, 0.015); hj.add(cloneOf(horns)); rig.hornJ = [hj]; }
    const fangs = get('fangs', sel.fangs);
    if (fangs && hs.mouth) { const fj = at(h, hs.mouth); fj.add(cloneOf(fangs)); rig.fangJ = [fj]; }
  }
  // ноги, руки, плавники
  const leg = get('leg', sel.leg), arm = get('arm', sel.arm), fin = get('fin', sel.fin);
  // звериные ноги (как у NPC): у передних локоть и запястье, у задних колено и скакательный сустав — разные детали
  const legKeys = Object.keys(bs).filter(k => /^leg_\d+$/.test(k)), lzs = legKeys.map(k => bs[k].position.z), lzMid = lzs.length ? (Math.max(...lzs) + Math.min(...lzs)) / 2 : 0;
  const hindLeg = get('leg', sel.leg && sel.leg + '_h');
  // тело виверны: передних ног нет — на земле она опирается на сложенные крылья; задние ноги мощные
  const wyv = !!(sel && /^wyvern(body|plume)$/.test(sel.body));
  rig.wyvern = wyv;
  legKeys.sort().forEach((k) => {
    if (!leg) return;
    const isFront = p.body !== 'biped' && bs[k].position.z > lzMid;
    if (wyv && isFront) return;
    const piv = at(body, bs[k]), lg = cloneOf(hindLeg && !isFront ? hindLeg : leg); piv.add(lg);
    if (wyv) { lg.scale.x *= 1.6; lg.scale.z *= 1.45; }
    // ступня: выбранная в конструкторе или своя для этого типа ног; у старых ног прячем их собственную
    const fid = sel.feet || G.LEG_FOOT[sel.leg], feet = fid && get('feet', fid), fs = feet && socks(lg).foot;
    if (fs) {
      if (sel.feet && !G.LEG_FOOT[sel.leg]) lg.traverse(o => { if (o.isMesh && /^(paw|hoof|foot|claw|toe|talon|web)/.test(o.name)) o.visible = false; });
      const fj = at(lg, fs), ft = cloneOf(feet); fj.add(ft);
      const S = bs[k].scale; fj.parent.scale.y *= S.x / Math.max(0.01, S.y); // ступня не растягивается вместе с длиной ноги
      const ck = p.custom && p.custom.legs && p.custom.legs.c;
      if (ck && ck !== 1) ft.traverse(o => { if (o.isMesh && /^claw/.test(o.name)) o.scale.multiplyScalar(ck); });
    }
    const n = +k.split('_')[1];
    if (p.body === 'insect') rig.legs.push({ pivot: piv, phase: ((n % 2) ^ (Math.floor(n / 2) % 2)) ? Math.PI : 0, insect: true });
    else if (p.body === 'fish') rig.legs.push({ pivot: piv, phase: n, tentacle: true });
    else rig.legs.push({ pivot: piv, phase: [0, Math.PI, Math.PI, 0][n] || 0, id: sel.leg, front: hindLeg ? isFront : undefined });
  });
  ['arm_0', 'arm_1'].forEach((k, i) => { if (arm && bs[k]) { const piv = at(body, bs[k]); piv.add(cloneOf(arm)); if (i) piv.scale.x = -1; rig.arms.push({ pivot: piv, phase: i ? 0 : Math.PI, side: i ? 1 : -1 }); } });
  ['fin_0', 'fin_1'].forEach((k, i) => { if (fin && bs[k]) { const piv = at(body, bs[k]); piv.add(cloneOf(fin)); if (i) piv.scale.x = -1; piv.userData.side = i ? 1 : -1; rig.fins.push(piv); } });
  const mane = get('mane', sel.mane);
  if (mane && bs.neck) { const mj = at(body, bs.neck); G.snapToSurface(mj.parent, body, bodyMeshes, 0.02); mj.add(cloneOf(mane)); rig.maneJ = [mj]; }
  const backP = get('back', sel.back);
  if (backP && bs.back) { const bj = at(body, bs.back); G.snapToSurface(bj.parent, body, bodyMeshes, 0.015); bj.add(cloneOf(backP)); rig.backJ = [bj]; }
  // эти части прорастают с возрастом
  rig.growFeatures = [].concat((rig.hornJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.horns, name: 'рога' })), (rig.fangJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.fangs, name: 'клыки' })),
    (rig.maneJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.mane, name: 'грива' })), (rig.backJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.back, name: 'шипы на спине' })));
  const tail = get('tail', sel.tail);
  if (tail && bs.tail) { const piv = at(body, bs.tail); G.snapToSurface(piv.parent, body, bodyMeshes, 0.05); piv.add(cloneOf(tail)); rig.tails.push(piv); rig.rudder = !!G.RUDDER_TAILS[sel.tail]; }
  // хвост-руль: лезвие на конце хвоста помогает поворачивать и держать равновесие в полёте
  const wings = get('wings', sel.wings);
  if (wings && wyv && bs.wings) {
    // крылья виверны растут из плеч на месте передних лап
    const fk = legKeys.filter(k => bs[k].position.z > lzMid)[0], fs = fk ? bs[fk].position : bs.wings.position;
    [-1, 1].forEach(s => { const piv = at(body, bs.wings); piv.parent.position.set(s * Math.abs(fs.x) * 0.55, bs.wings.position.y - 0.04, fs.z + 0.02); const w = cloneOf(wings); w.scale.multiplyScalar(G.WING_JOINTS[sel.wings] && G.WING_JOINTS[sel.wings].kind === 'bird' ? 1 : 1.5); if (s < 0) w.scale.x *= -1; piv.add(w); piv.userData.side = s; piv.userData.sizeK = p.size; piv.userData.wid = sel.wings; piv.userData.wyv = true; G.skinBoltWing(piv, sel.wings); rig.wings.push(piv); });
  } else if (wings && G.ARM_WINGS[sel.wings]) {
    // крылья на руках: растут вдоль рук (или передних лап) и двигаются вместе с ними
    const limbs = rig.arms.length ? rig.arms.map(a => a.pivot) : rig.legs.filter(l => !l.insect && !l.tentacle).map(l => l.pivot).sort((a, b) => b.parent.position.z - a.parent.position.z).slice(0, 2);
    const zs = rig.legs.map(l => l.pivot.parent.position.z), flankLen = zs.length > 1 ? Math.max(0.4, Math.max(...zs) - Math.min(...zs)) * 0.8 : 0.6;
    // у тела виверны передние лапы и есть крылья — перепонка на них большая, как у настоящих крыльев
    const wk = sel.body === 'wyvernbody' ? 1.9 : 1;
    limbs.forEach(limb => { const g = new THREE.Group(); const wc = cloneOf(wings); wc.scale.multiplyScalar(wk); g.add(wc); limb.add(g); g.userData.wk = wk; g.userData.flankLen = flankLen; g.userData.side = limb.parent.position.x < 0 ? -1 : 1; g.userData.arm = G.ARM_WINGS[sel.wings]; g.userData.wid = sel.wings; g.userData.sizeK = p.size; rig.wings.push(g); });
  } else if (wings && bs.wings) {
    [-1, 1].forEach(s => { const piv = at(body, bs.wings); const w = cloneOf(wings); if (s < 0) w.scale.x = -1; piv.add(w); piv.userData.side = s; piv.userData.sizeK = p.size; piv.userData.wid = sel.wings; G.skinBoltWing(piv, sel.wings); rig.wings.push(piv); });
  }
  if (G.applyCustomPlace) G.applyCustomPlace(p, rig, { tails: rig.tails, wings: rig.wings, horns: rig.hornJ || [], ears: rig.ears, legs: rig.legs.map(l => l.pivot), mane: rig.maneJ || [], back: rig.backJ || [], fangs: rig.fangJ || [] });
  body.traverse(o => { if (/^seg__\d+__u\d+$/.test(o.name)) rig.segments.push(o); });
  rig.segments.sort((a, b) => +a.name.split('__')[1] - +b.name.split('__')[1]);

  // светящийся ореол
  if (p.glow || p.element === 'fire') {
    const sm = new THREE.SpriteMaterial({ map: G.glowTexture(), color: p.element === 'fire' ? 0xff8a3a : p.colors.secondary, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 });
    rig.halo = new THREE.Sprite(sm); rig.halo.scale.setScalar(3); bodyG.add(rig.halo);
  }

  group.updateMatrixWorld(true);
  G.fitPattern(group);
  const box = new THREE.Box3().setFromObject(scaleG);
  const size = box.getSize(new THREE.Vector3());
  rig.height = size.y;
  rig.radius = Math.max(size.x, size.z) * 0.42;
  rig.eyeH = size.y / p.size * 0.85;
  G.bodyHitK(rig, scaleG, group);
  rig.baseBodyY = bodyG.position.y;
  rig.baseHead = headG.position.clone();
  return rig;
};

// ---------- Цельная модель со скелетом (NPC) ----------
G.buildNpcModel = function (p) {
  const A = G.Assets, sel = p.parts3d || {};
  const src = A.parts['npc.' + sel.npc];
  if (!src || !THREE.SkeletonUtils) return null;
  const T = G.makeTinter(p);
  const inst = THREE.SkeletonUtils.clone(src.obj);
  inst.position.set(0, 0, 0); inst.rotation.set(0, 0, 0); inst.scale.set(1, 1, 1);
  const bones = {}, socks = {};
  inst.traverse(o => {
    const k = o.name.split('__')[1];
    if (o.isBone && k) bones[k] = o;
    else if (k && /^sock_/.test(k)) socks[k.slice(5)] = o;
    if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map(T.tint) : T.tint(o.material); o.castShadow = true; o.frustumCulled = false; }
  });
  if (!bones.head) return null;
  const group = new THREE.Group();
  const scaleG = new THREE.Group(); group.add(scaleG);
  const bodyG = new THREE.Group(); scaleG.add(bodyG);
  bodyG.add(inst);
  const rig = { group, scaleG, bodyG, headG: bones.head, legs: [], arms: [], tails: [], ears: [], wings: [], segments: [], fins: [], mats: T.mats, body: src.bodies[0] || p.body, skinned: true, fromParts: true, npcId: src.id, bones, st: { pitch: 0, look: 0 } };
  // разнообразие: пропорции зависят от статов и сида
  const r = G.rng(p.seed * 7 + 3);
  const bulk = G.clamp(0.9 + ((p.stats.health || 5) - (p.stats.speed || 5)) * 0.025, 0.82, 1.18);
  if (bones.head) bones.head.scale.multiplyScalar(0.92 + r() * 0.18);
  if (bones.tail_0) bones.tail_0.scale.multiplyScalar(p.parts.tail === 'long' || p.parts.tail === 'bushy' ? 1.2 : p.parts.tail === 'stub' || p.parts.tail === 'short' ? 0.7 : 0.95 + r() * 0.15);
  inst.updateMatrixWorld(true);
  // запоминаем позу покоя и оси мира в локальных координатах каждой кости
  const wq = new THREE.Quaternion();
  for (const k in bones) {
    const b = bones[k];
    b.getWorldQuaternion(wq); const inv = wq.clone().invert();
    b.userData.rest = b.quaternion.clone();
    b.userData.ax = { x: new THREE.Vector3(1, 0, 0).applyQuaternion(inv), y: new THREE.Vector3(0, 1, 0).applyQuaternion(inv), z: new THREE.Vector3(0, 0, 1).applyQuaternion(inv) };
  }
  G.npcSetupIK(rig, inst);
  // крепление деталей (рога, крылья) в осях модели
  const mount = (sock) => { const h = new THREE.Group(); sock.add(h); sock.getWorldQuaternion(wq); h.quaternion.copy(wq).invert(); const ws = new THREE.Vector3(); sock.getWorldScale(ws); h.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z); return h; };
  const partClone = (slot, id) => { const P = id && A.parts[slot + '.' + id]; if (!P) return null; const c = P.obj.clone(true); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); c.traverse(o => { if (o.isMesh) { o.material = T.tint(o.material); o.castShadow = true; } }); return c; };
  if (p.parts.horns && p.parts.horns !== 'none' && socks.horns && sel.horns) { const h = partClone('horns', sel.horns); if (h) { const m = mount(socks.horns); h.scale.setScalar(bones.head.scale.x); m.add(h); rig.growFeatures = [{ obj: m, at: G.FEATURE_AT.horns, name: 'рога' }]; } }
  // перепончатые крылья дракона и летучей мыши заменяем деталью со скелетом пальцев: так они складываются как настоящие
  const swapW = bones.wing_l_0 && bones.wing_r_0 && (src.id === 'dragon' || src.id === 'bat')
    ? (sel.wings && G.WING_JOINTS[sel.wings] && G.WING_JOINTS[sel.wings].kind === 'membrane' ? sel.wings : src.id === 'bat' ? 'leather' : 'drake') : null;
  if (swapW && A.parts['wings.' + swapW]) {
    group.updateMatrixWorld(true);
    const bb = new THREE.Box3(); inst.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const bodyLen = Math.max(0.2, bb.getSize(new THREE.Vector3()).z);
    const par = bones.wing_r_0.parent, mid = bones.wing_l_0.position.clone().add(bones.wing_r_0.position).multiplyScalar(0.5);
    bones.wing_l_0.scale.setScalar(0.001); bones.wing_r_0.scale.setScalar(0.001);
    [-1, 1].forEach(sd => {
      const w = partClone('wings', swapW); if (!w) return;
      const wx = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3()).x || 1;
      w.scale.setScalar(G.clamp((src.id === 'dragon' ? 0.62 : 1.15) * bodyLen / wx, 0.4, 5));
      const m = mount(par); m.position.copy(mid); const piv = new THREE.Group(); m.add(piv);
      if (sd < 0) w.scale.x *= -1; piv.add(w); piv.userData.side = sd; piv.userData.sizeK = p.size; piv.userData.wid = swapW; G.skinBoltWing(piv, swapW); rig.wings.push(piv);
    });
  }
  const ownWings = !!bones.wing_l_0 || src.id === 'butterfly';
  if (p.parts.wings && !ownWings && socks.wings && sel.wings && !G.ARM_WINGS[sel.wings]) {
    // размах крыльев ≈ 2.2 длины тела (как у летающих животных)
    group.updateMatrixWorld(true);
    const bb = new THREE.Box3(); inst.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const bodyLen = Math.max(0.2, bb.getSize(new THREE.Vector3()).z);
    [-1, 1].forEach(sd => { const w = partClone('wings', sel.wings); if (!w) return; const wx = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3()).x || 1; w.scale.setScalar(G.clamp(1.1 * bodyLen / wx, 0.4, 4)); const m = mount(socks.wings); const piv = new THREE.Group(); m.add(piv); if (sd < 0) w.scale.x *= -1; piv.add(w); piv.userData.side = sd; piv.userData.sizeK = p.size; piv.userData.wid = sel.wings; G.skinBoltWing(piv, sel.wings); rig.wings.push(piv); });
  }
  if (p.glow || p.element === 'fire') {
    const sm = new THREE.SpriteMaterial({ map: G.glowTexture(), color: p.element === 'fire' ? 0xff8a3a : p.colors.secondary, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 });
    rig.halo = new THREE.Sprite(sm); rig.halo.scale.setScalar(3); bodyG.add(rig.halo);
  }
  scaleG.scale.setScalar(p.size);
  group.updateMatrixWorld(true);
  G.fitPattern(inst);
  const box = new THREE.Box3();
  inst.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); box.union(bb); } });
  const size = box.getSize(new THREE.Vector3());
  rig.height = size.y; rig.radius = Math.max(size.x, size.z) * 0.38; rig.eyeH = size.y / p.size * 0.85;
  if (rig.halo) rig.halo.position.y = size.y / p.size * 0.5;
  rig.baseBodyY = 0; rig.baseHead = bones.head.position.clone();
  return rig;
};

G.smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// ---------- Подготовка ног к IK: длины, сгиб колена, высота стопы ----------
G.npcSetupIK = function (rig, inst) {
  const B = rig.bones;
  inst.updateMatrixWorld(true);
  const loc = (b) => inst.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
  const keys = rig.body === 'quadruped' ? ['fl', 'fr', 'bl', 'br'] : (rig.body === 'biped' || rig.body === 'bird') ? ['l', 'r'] : [];
  const legs = [];
  const wq = new THREE.Quaternion(), iq = inst.getWorldQuaternion(new THREE.Quaternion()).invert();
  for (const k of keys) {
    const n = 'leg_' + k, b0 = B[n + '_0'], b1 = B[n + '_1'], b2 = B[n + '_2'], b3 = B[n + '_3'];
    if (!b0 || !b1 || !b2) continue;
    const hip = loc(b0), knee = loc(b1), foot = loc(b3 || b2);
    const u = foot.clone().sub(hip), kr = knee.clone().sub(hip);
    const cr = u.z * kr.y - u.y * kr.z;
    const L = { k, b0, b1, b2, b3, front: k[0] === 'f', foot, a: kr.length(), b: foot.distanceTo(knee), bend: cr > 0 ? -1 : 1, off: 0 };
    if (b3) { b3.getWorldQuaternion(wq); L.toe = new THREE.Vector3(0, 1, 0).applyQuaternion(wq.premultiply(iq)).normalize(); }
    legs.push(L);
  }
  rig.ik = legs;
  rig.legLen = legs.length ? legs.reduce((s, L) => s + L.a + L.b, 0) / legs.length : 0.4;
  rig.inst = inst;
};

const _iv = Array.from({ length: 12 }, () => new THREE.Vector3());
const _iq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
// повернуть кость так, чтобы направление dFrom (мир) стало dTo
G._aimDir = function (b, dFrom, dTo) {
  _iq[0].setFromUnitVectors(dFrom, dTo);
  b.getWorldQuaternion(_iq[1]); b.parent.getWorldQuaternion(_iq[2]);
  b.quaternion.copy(_iq[2].invert().multiply(_iq[0]).multiply(_iq[1]));
  b.updateMatrixWorld(true);
};
G._aimPoint = function (b, pFrom, pTo) {
  const h = b.getWorldPosition(_iv[9]);
  G._aimDir(b, _iv[10].copy(pFrom).sub(h).normalize(), _iv[11].copy(pTo).sub(h).normalize());
};
G._rotWorld = function (b, axis, ang) {
  _iq[0].setFromAxisAngle(axis, ang);
  b.getWorldQuaternion(_iq[1]); b.parent.getWorldQuaternion(_iq[2]);
  b.quaternion.copy(_iq[2].invert().multiply(_iq[0]).multiply(_iq[1]));
  b.updateMatrixWorld(true);
};
// двухзвенный IK: бедро → колено → стопа, колено гнётся как в позе покоя
G._solveLeg = function (L, T, right, k) {
  const H = L.b0.getWorldPosition(_iv[0]);
  const a = L.a * k, bl = L.b * k;
  const D = _iv[1].copy(T).sub(H);
  let d = D.length(); if (d < 1e-6) return;
  D.divideScalar(d);
  d = G.clamp(d, Math.abs(a - bl) + 1e-4, (a + bl) * 0.999);
  const ca = G.clamp((a * a + d * d - bl * bl) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const perp = _iv[2].crossVectors(right, D).multiplyScalar(L.bend);
  const knee = _iv[3].copy(H).addScaledVector(D, ca * a).addScaledVector(perp, sa * a);
  const foot = _iv[4].copy(H).addScaledVector(D, d);
  G._aimPoint(L.b0, L.b1.getWorldPosition(_iv[5]), knee);
  G._aimPoint(L.b1, (L.b3 || L.b2).getWorldPosition(_iv[6]), foot);
};

// Процедурная анимация костей: ноги ставятся на землю (IK), настоящие аллюры (шаг, рысь, галоп),
// вес тела, инерция хвоста и ушей, челюсть, моргание, взмахи крыльев с запаздыванием кончиков.
// ---------- Походка и хвост у каждого вида свои ----------
G.STYLE_MOD = {
  walk: {}, trot: { trotAt: 0.3 }, stalk: { crouch: 0.12, freq: 0.8, head: 0.18, gallopAt: 1.05 },
  lumber: { freq: 0.75, roll: 3, sway: 0.18 }, scurry: { freq: 1.8, stride: 0.6 }, sprawl: { und: 5, freq: 1.2, stride: 0.8, roll: 0.5, crouch: 0.06 },
  crawl: { und: 3, freq: 0.55, bob: 0.3, crouch: 0.1 }, bound: { gallopAt: 0.6, bob: 2.2, lift: 1.7 }, prowl: { freq: 0.85, und: 2.5, crouch: 0.05, head: 0.1, sway: 0.08 },
  hop: { hop: 1, hopF: 2.4, hopH: 0.75 }, leap: { hop: 1, hopF: 1.3, hopH: 1.5 }, birdhop: { hop: 1, hopF: 3.0, hopH: 0.3 },
  waddle: { roll: 4.5, freq: 1.25 }, stomp: { freq: 0.7, bob: 2.5, roll: 2 }, strut: { headBob: 1 }, skitter: { freq: 1.8 }, flutter: {},
};
G.MOVE_STYLE_NAMES = { auto: 'как у вида', walk: 'спокойный шаг', trot: 'лёгкая рысь (лиса)', stalk: 'крадётся (кошка)', lumber: 'вперевалку тяжело (медведь)', scurry: 'семенит (мышь)', sprawl: 'извивается (ящерица)', crawl: 'ползёт медленно (черепаха)', bound: 'скачет галопом (олень)', prowl: 'тяжёлая поступь (дракон)', hop: 'прыжками (кролик)', leap: 'большими прыжками (лягушка)', birdhop: 'подпрыгивает (птица)', waddle: 'переваливается (гном)', stomp: 'топает (голем)', strut: 'важно вышагивает', skitter: 'быстро перебирает лапками' };
G.SPECIES_STYLE = { fox: 'trot', wolf: 'trot', dog: 'trot', cat: 'stalk', lynx: 'stalk', bear: 'lumber', rabbit: 'hop', deer: 'bound', unicorn: 'bound', dragon: 'prowl', lizard: 'sprawl', turtle: 'crawl', hedgehog: 'scurry', mouse: 'scurry', frog: 'leap', owl: 'birdhop', bird: 'birdhop', phoenix: 'strut', bat: 'birdhop', beetle: 'skitter', spider: 'skitter', butterfly: 'flutter', monkey: 'bound', golem: 'stomp', gnome: 'waddle' };
G.SPECIES_TAIL = { dog: 'wag', fox: 'level', wolf: 'level', cat: 'swish', lynx: 'flick', bear: 'stub', rabbit: 'flick', deer: 'flick', unicorn: 'swish', dragon: 'drag', lizard: 'drag', turtle: 'drag', hedgehog: 'stub', mouse: 'swish', frog: 'stub', monkey: 'curl', golem: 'stub' };
G.PART_TAIL = { plume: 'wag', whip: 'swish', reptile: 'drag', spade: 'drag', stub: 'flick', puff: 'flick', fan: 'level', club: 'drag', scorpion: 'raised', feather: 'level', double: 'wag' };
G.moveStyle = function (p) {
  if (p.moveStyle && p.moveStyle !== 'auto') return p.moveStyle;
  if (!p.builder && G.SPECIES_STYLE[p.species]) return G.SPECIES_STYLE[p.species];
  return { bird: 'birdhop', insect: 'skitter' }[p.body] || 'walk';
};
G.tailStyle = function (p) {
  const pt = p.parts3d && p.parts3d.tail;
  if (p.builder && G.PART_TAIL[pt]) return G.PART_TAIL[pt];
  return G.SPECIES_TAIL[p.species] || G.PART_TAIL[pt] || 'wag';
};
// Прыжковая походка: дуга тела и поджатые лапы. Возвращает {arc, air, crouch, pitch}.
G.hopCycle = function (st, SM, A, air, dt) {
  if (!SM.hop || air || A < 0.05) { st.hp = 0; return { arc: 0, air: false, crouch: 0, pitch: 0 }; }
  st.hp = ((st.hp || 0) + dt * SM.hopF * (0.6 + 0.6 * A)) % 1;
  const u = st.hp, fa = 0.55;
  if (u < fa) { const arc = Math.sin(u / fa * Math.PI); return { arc: arc * A, air: arc > 0.08, crouch: 0, pitch: -Math.cos(u / fa * Math.PI) * 0.18 * A }; }
  return { arc: 0, air: false, crouch: Math.sin((u - fa) / (1 - fa) * Math.PI) * 0.22 * A, pitch: 0 };
};
// ---------- Крыло с суставами: плечо, локоть, кисть ----------
// Размах и суставы деталей крыльев (как в tools/make_parts.py).
G.WING_JOINTS = {
  feathered: { kind: 'bird', span: 0.9 }, angel: { kind: 'bird', span: 1.35 },
  leather: { kind: 'membrane', span: 0.75 }, drake: { kind: 'membrane', span: 1.15 }, tattered: { kind: 'membrane', span: 1.05, n: 5 },
  eagle: { kind: 'bird', span: 1.25, freq: 0.8 }, hawk: { kind: 'bird', span: 1.0 }, owl: { kind: 'bird', span: 0.95, freq: 0.85 }, swallow: { kind: 'bird', span: 0.95, freq: 1.3 },
  hummingbird: { kind: 'bird', span: 0.55, freq: 7 }, peacock: { kind: 'bird', span: 1.0 }, phoenix: { kind: 'bird', span: 1.15 },
  pterosaur: { kind: 'membrane', span: 1.3, freq: 0.8, n: 1, a0: 1.5 }, flyingfox: { kind: 'membrane', span: 0.95, n: 5, a0: 1.8, sp: 1.35 }, wyvern: { kind: 'membrane', span: 1.3, sp: 1.1 },
  fourwing: { kind: 'membrane', span: 1.1 }, moonwing: { kind: 'membrane', span: 1.4, a0: 1.62, sp: 1.3 }, bone: { kind: 'membrane', span: 1.1, n: 5 }, ghost: { kind: 'membrane', span: 1.1, freq: 0.8 },
};
// Крылья насекомых: жужжат в полёте и лежат на спине в покое.
G.INSECT_WINGS = { gossamer: 1, dragonfly: 1, butterfly: 1, bee: 1, moth: 1, beetle: 1, fly: 1, lacewing: 1, crystal: 1 };
G._wingSkinCache = {};
// Крылья на руках: тип взмаха для звуков.
G.ARM_WINGS = { armfeather: 'bird', armweb: 'membrane' };
// Новые ноги без своей ступни: какая ступня у них по умолчанию.
// Лазать по скалам умеют существа с когтями-крючьями (и насекомые).
// Размер тела без крыльев и хвоста — по нему хитбокс и столкновения существ.
G.bodyHitK = function (rig, root, group) {
  const skip = new Set();
  (rig.wings || []).concat(rig.tails || []).forEach(o => o && o.traverse && o.traverse(x => skip.add(x)));
  const b = new THREE.Box3(), t = new THREE.Box3();
  root.traverse(o => { if (!o.isMesh || skip.has(o) || !o.visible) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); t.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b.union(t); });
  if (b.isEmpty() || !rig.radius) return;
  const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
  rig.hitK = { w: Math.max(s.x * 0.5, s.y * 0.32) / rig.radius, l: s.z * 0.5 * 0.85 / rig.radius, z: (c.z - group.position.z) / rig.radius };
};
G.canClimb = function (c) { if (c.canTreeClimb) return true; const s = c.p.parts3d; if (!s) return false; const f = s.feet || G.LEG_FOOT[s.leg]; return f === 'climbclaws' || f === 'hook'; };
G.RUDDER_TAILS = { crescent: 1, spade: 1 };
G.LEG_FOOT = { animalpaw: 'paws', animalhoof: 'hooves', animalcat: 'paws', animalbear: 'paws', animaldeer: 'hooves', animaldragon: 'dragonclaw', animalgoat: 'hooves', bigcat: 'paws', canid: 'paws', horse: 'hooves', dragonleg: 'dragonclaw', frog: 'pads', raptorleg: 'talons', insectleg: 'hook', bear: 'paws', moonleg: 'moonfoot' };
// Складка кожи между рукой с крылом и боком тела: держит крыло соединённым с телом и на земле, и в полёте.
G.ARM_FLANK_EDGE = { bird: [[0, 0.02, -0.04], [0, -0.04, -0.3], [0, -0.22, -0.42], [0, -0.42, -0.48]], membrane: [[0, 0.02, -0.04], [0, 0, -0.44], [0, -0.2, -0.56], [0, -0.42, -0.6]] };
G.updateArmFlank = function (w) {
  const limb = w.parent, root = limb && limb.parent && limb.parent.parent; if (!root) return;
  const bird = w.userData.arm === 'bird', E = G.ARM_FLANK_EDGE[w.userData.arm], K = E.length, R = 3;
  let m = w.userData.flank;
  if (!m) {
    let mat = null; w.traverse(o => { if (o.isMesh && !mat && (w.userData.arm === 'membrane' ? /membrane/.test(o.name) : /remex/.test(o.name))) mat = o.material; });
    if (!mat) w.traverse(o => { if (o.isMesh && !mat) mat = o.material; });
    mat = mat.clone(); mat.side = THREE.DoubleSide;
    const smat = mat.clone(); smat.map = null; smat.normalMap = null; smat.roughnessMap = null; smat.alphaTest = 0; // у полосы кожи нет UV
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(K * R * 3), 3));
    const idx = []; for (let r = 0; r < R - 1; r++) for (let k = 0; k < K - 1; k++) { const a = r * K + k, b = a + 1, c = a + K, d = c + 1; idx.push(a, c, b, b, c, d); }
    geo.setIndex(idx); m = new THREE.Mesh(geo, smat); m.frustumCulled = false; m.castShadow = true; m.name = 'arm_flank';
    root.add(m); w.userData.flank = m;
    if (bird) { // третьестепенные маховые перья закрывают край складки
      const fg = new THREE.BufferGeometry(), pr = [[0, 0.3], [0.3, 1], [0.75, 0.85], [1, 0]], vs = [];
      for (let i = 0; i < pr.length - 1; i++) { const [a, wa] = pr[i], [b, wb] = pr[i + 1]; vs.push(-wa / 2, 0, a, wa / 2, 0, a, wb / 2, 0, b, -wa / 2, 0, a, wb / 2, 0, b, -wb / 2, 0, b); }
      fg.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3));
      const uvs = []; for (let i = 0; i < vs.length; i += 3) { const z = vs[i + 2], hw = (pr.find(q => q[0] >= z - 1e-6) || [1, 0.3])[1] / 2 || 0.15; uvs.push(0.5 + 0.5 * vs[i] / Math.max(0.05, hw), 1 - z); }
      fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); fg.computeVertexNormals();
      w.userData.tert = []; for (let j = 0; j < 7; j++) { const fm = new THREE.Mesh(fg, mat); fm.matrixAutoUpdate = false; fm.frustumCulled = false; fm.castShadow = true; root.add(fm); w.userData.tert.push(fm); }
    }
    const S = limb.parent.position, L = w.userData.flankLen || 0.6;
    w.userData.flankB = E.map((e, k) => new THREE.Vector3(S.x * (1 - 0.12 * k / (K - 1)), S.y + 0.06 - 0.03 * k / (K - 1), S.z - 0.04 - L * k / (K - 1)));
  }
  limb.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4().multiplyMatrices(inv, w.matrixWorld);
  const P = m.geometry.attributes.position, B = w.userData.flankB, v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < K; k++) {
    const wk = w.userData.wk || 1; v.set(E[k][0] * wk, E[k][1] * wk, E[k][2] * wk).applyMatrix4(M);
    const d = v.distanceTo(B[k]);
    for (let r = 0; r < R; r++) {
      const u = r / (R - 1); q.copy(v).lerp(B[k], u); q.y -= 0.12 * d * u * (1 - u);
      P.setXYZ(r * K + k, q.x, q.y, q.z);
    }
  }
  P.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
  const T = w.userData.tert;
  if (T) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), lat = new THREE.Vector3(), nrm = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
    const col = (k, u, out) => out.set(P.getX(k), P.getY(k), P.getZ(k)).lerp(B[k], u);
    X.set(P.getX(K - 1), P.getY(K - 1), P.getZ(K - 1)); lat.copy(X).sub(B[K - 1]); const span = lat.length(); lat.normalize();
    T.forEach((fm, j) => {
      const u = 0.05 + 0.9 * j / (T.length - 1);
      col(K - 2, u, a); col(K - 1, u, b); dir.copy(b).sub(a); const L = dir.length() * 1.7 + 0.08; dir.normalize();
      nrm.crossVectors(dir, lat).normalize(); Y.crossVectors(nrm, dir);
      const wd = Math.max(0.07, span / T.length * 1.6);
      fm.matrix.makeBasis(Y.multiplyScalar(wd), nrm, dir.multiplyScalar(L)).setPosition(a.x, a.y + 0.004 * j, a.z);
    });
  }
};
// Превращает жёсткую деталь крыла в крыло со скелетом: кости root → плечо → локоть → кисть → (передние и задние пальцы).
G.skinBoltWing = function (piv, id) {
  const J = G.WING_JOINTS[id], w = piv.children[0];
  if (!J || !w) return false;
  const s = J.span, bird = J.kind === 'bird';
  const wy = (x) => 0.07 * Math.sin(Math.min(1, x / s) * Math.PI * 0.85);
  const sh = bird ? [0.06, 0, 0] : [0.05, 0, 0];
  const el = bird ? [s * 0.3, wy(s * 0.3), 0.03] : [s * 0.3, 0.1, 0.05];
  const wr = bird ? [s * 0.58, wy(s * 0.58), 0.06] : [s * 0.5, 0.15, 0.07];
  const NF = bird ? 0 : (J.n == null ? 4 : J.n), A0 = J.a0 || 1.75, SP = J.sp || 1.2;
  const FA = []; for (let k = 0; k < NF; k++) FA.push(A0 - k * (SP / Math.max(1, NF - 1)));
  let cache = G._wingSkinCache[id];
  const meshes = []; w.traverse(o => { if (o.isMesh) meshes.push(o); });
  if (!cache) {
    w.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(w.matrixWorld).invert(), m4 = new THREE.Matrix4();
    const sm = (a, b, x) => { const k = G.clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    cache = meshes.map((m) => {
      const g = m.geometry.clone();
      g.applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld));
      const P = g.attributes.position, n = P.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      const bz = 0.07 * s;
      for (let i = 0; i < n; i++) {
        const x = P.getX(i), z = P.getZ(i);
        // 0 root, 1 плечо, 2 локоть, 3 кисть, 4 передние пальцы, 5 задние пальцы
        const W = [0, 0, 0, 0, 0, 0, 0, 0, 0];
        const kE = sm(el[0] - bz, el[0] + bz, x), kW = sm(wr[0] - bz, wr[0] + bz * 0.7, x);
        let wS = 1 - kE, wE = kE * (1 - kW), wH = kW;
        // перепонка у бока держится за тело
        if (!bird) { const kb = (1 - sm(0.04, 0.3 * s, x)) * sm(0.05 * s, 0.3 * s, -z); W[0] = kb; wS *= 1 - kb; wE *= 1 - kb; wH *= 1 - kb; }
        W[1] = wS; W[2] = wE;
        if (bird) { const ft = sm(wr[0] + (s - wr[0]) * 0.5, s * 0.97, x); W[3] = wH * (1 - ft); W[4] = wH * ft; const fb = sm(0.02 * s, 0.1 * s, el[2] - z); W[5] = wE * fb; W[2] = wE * (1 - fb);
          // концы маховых предплечья тянутся за кистью: при складывании они ложатся вдоль спины, а не торчат вбок
          const ks = sm(0.06 * s, 0.4 * s, el[2] - z) * 0.75 * (1 - kW); W[3] += (W[2] + W[5]) * ks; W[2] *= 1 - ks; W[5] *= 1 - ks;
          // внутренние маховые у плеча — за кость B, которая в сложенном крыле разворачивает их вдоль спины
          const kb = sm(0.04 * s, 0.25 * s, el[2] - z) * 0.85; W[5] += W[1] * kb; W[1] *= 1 - kb; }
        else {
          // каждый палец — своя кость; перепонка между пальцами делится между соседями по углу
          const dx = x - wr[0], dz = z - wr[2], a = Math.atan2(dx, -dz), near = sm(0.02, 0.1 * s, Math.hypot(dx, dz));
          W[3] = wH * (1 - near);
          let i0 = 0, u = 0;
          if (a >= FA[0]) { i0 = 0; u = 0; } else if (a <= FA[FA.length - 1]) { i0 = FA.length - 1; u = 0; }
          else for (let k = 0; k < FA.length - 1; k++) if (a <= FA[k] && a >= FA[k + 1]) { i0 = k; u = (FA[k] - a) / (FA[k] - FA[k + 1]); break; }
          W[4 + i0] += wH * near * (1 - u); if (u > 0) W[5 + i0] += wH * near * u;
          // задняя перепонка к боку тоже тянется за последним пальцем
          if (x < wr[0] && z < wr[2] - 0.05 * s && W[0] < 0.5) { const kt = sm(0.15 * s, wr[0], x) * 0.5; W[4 + FA.length - 1] += W[2] * kt; W[2] *= 1 - kt; }
        }
        const idx = W.map((_, k) => k).sort((a, b) => W[b] - W[a]).slice(0, 4);
        let sum = 0; idx.forEach(k => { sum += W[k]; });
        idx.forEach((k, j) => { si[i * 4 + j] = k; sw[i * 4 + j] = sum > 0 ? W[k] / sum : (j ? 0 : 1); });
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      g.computeBoundingSphere();
      return g;
    });
    G._wingSkinCache[id] = cache;
  }
  const bone = (parent, pos) => { const b = new THREE.Bone(); b.position.set(pos[0], pos[1], pos[2]); if (parent) parent.add(b); return b; };
  const root = bone(null, [0, 0, 0]);
  const bS = bone(root, sh), bE = bone(bS, [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]]), bW = bone(bE, [wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]]);
  // у птиц кость B держит маховые предплечья: при складывании они лежат вдоль тела, а не торчат вбок
  const bA = bone(bW, [0, 0, 0]), bB = bird ? bone(bS, [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]]) : bone(bW, [0, 0, 0]);
  const bones = [root, bS, bE, bW, bA, bB];
  const fingers = [bA, bB]; for (let k = 2; k < NF; k++) { const b = bone(bW, [0, 0, 0]); bones.push(b); fingers.push(b); }
  if (!bird && NF === 1) fingers.length = 1;
  meshes.forEach((m, i) => { m.parent.remove(m); });
  w.add(root);
  w.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  meshes.forEach((m, i) => {
    const sk = new THREE.SkinnedMesh(cache[i], m.material);
    sk.castShadow = m.castShadow; sk.frustumCulled = false; sk.name = m.name;
    w.add(sk); sk.updateMatrixWorld(true); sk.bind(skel, sk.matrixWorld.clone());
  });
  piv.userData.wb = { S: bS, E: bE, W: bW, A: bA, B: bB, kind: J.kind, freq: J.freq || 1, fingers: bird ? null : fingers.slice(0, Math.max(1, NF)), FA };
  return true;
};

// Поза крыла (правое крыло): [x, y, z] для плеча, локтя, кисти и двух веток пальцев.
// y > 0 — назад (складывание), z > 0 — вверх, x — поворот кромки (угол атаки).
G.WING_FOLD = {
  bird: { S: [0.08, 1.4, -0.25], E: [0, -2.55, 0], W: [0, 2.6, 0], A: [0, 0, 0], B: [0, -1.25, 0.06] }, // B: маховые предплечья ложатся вдоль спины
  birdNpc: { S: [0.08, 1.4, -0.25], E: [0, -2.55, 0], W: [0, 2.6, 0], A: [0, 0, 0], B: [0, -1.25, 0.06] },
  membrane: { S: [-0.6, 1.5, -0.2], E: [0, -2.4, 0], W: [0, 2.7, 0], A: [0, 0.4, 0], B: [0, 0.12, 0] },
  membraneNpc: { S: [0.3, 1.3, -0.15], E: [0, -2.4, 0], W: [0, 2.3, 0], A: [0, 0.4, 0], B: [0, 0.12, 0] },
};
// Крылья, которые складываются не до конца (свободно, видна форма крыла).
G.LOOSE_WINGS = new Set(['angel', 'peacock', 'tattered', 'ghost', 'moonwing', 'pterosaur']);
// виверна стоит на сгибах крыльев: перепонка — кисть с пальцами вверх-назад, перья — сложенное крыло лежит на запястье
// sw — на сколько шаг выносит крыло вперёд-назад (через плечо), lf — на сколько локоть поднимает его над землёй
G.WYV_STANCE = { membrane: { S: [1.65, 1.22, -0.93], E: [0, -1.57, 0], W: [0, 2.87, -0.19], sw: [0, 0, 0.25], lf: -0.5 }, bird: { S: [1.43, 1.45, -0.77], E: [0, -1.2, 0], W: [0, 1.8, -0.06], sw: [0, 0, 0.28], lf: -0.6 } };
G.wingPose = function (st, s, t, dt, kind, sd, sizeK) {
  const WYV = G.WYV_STANCE[kind === 'bird' || kind === 'birdNpc' ? 'bird' : 'membrane'];
  const bird = kind === 'bird' || kind === 'birdNpc', F = G.WING_FOLD[kind];
  const flying = s.fly, airborne = s.air || s.fly;
  const T = { S: [0, 0, 0], E: [0, 0, 0], W: [0, 0, 0], A: [0, 0, 0], B: [0, 0, 0] };
  const set = (k, x, y, z) => { T[k][0] = x; T[k][1] = y; T[k][2] = z; };
  const lerpF = (k, kk, x, y, z) => set(kk, F[kk][0] * (1 - k) + x * k, F[kk][1] * (1 - k) + y * k, F[kk][2] * (1 - k) + z * k);
  let rate = 7, restFold = false;
  st.kind = bird ? 'bird' : 'membrane';
  const freq = (bird ? 3.4 : 2.4) / Math.sqrt(Math.max(0.5, sizeK || 1));
  const diving = flying && (s.vy || 0) < -6;
  if (flying && diving) {
    // пикирование: крылья прижаты, кисти назад, кончики дрожат от ветра
    const tr = Math.sin(t * 31) * 0.04;
    set('S', 0.05, 1.05, 0.12 + tr); set('E', 0, -1.35, 0); set('W', 0, 1.45, tr); set('A', 0, bird ? 0 : 0.6, 0); set('B', 0, 0, 0);
    st.bob = 0; rate = 6;
  } else if (flying && !s.glide) {
    // взмах: вниз — крыло прямое, кромка опущена; вверх — локоть и кисть сгибаются, перья/пальцы тянутся следом
    const takeoff = !!s.takeoff, climb = takeoff || (s.vy || 0) > 1;
    const hov = !!s.hover, flare = (s.landing || 0) > 0.5;
    const fq = freq * (takeoff ? 1.7 : climb ? 1.35 : 1) * (s.sprint ? 1.3 : 1) * (flare ? 0.85 : hov ? (bird ? 0.9 : takeoff ? 0.7 : 0.42) : 1);
    const prev = st.fp || 0;
    st.fp = (prev + dt * fq) % 1;
    if (st.fp < prev) st.beats = (st.beats || 0) + 1;
    const u = st.fp, down = 0.45, amp = takeoff ? 1.4 : flare ? 1.35 : hov ? 0.8 : climb ? 1.15 : s.sprint ? 1.05 : 0.9;
    const d = u < down ? u / down : 0, up = u >= down ? (u - down) / (1 - down) : 0;
    const ease = (k) => k * k * (3 - 2 * k);
    const ang = u < down ? 1 - 2 * ease(d) : -1 + 2 * ease(up);             // 1 вверху, −1 внизу
    const bend = u >= down ? Math.sin(up * Math.PI) : 0;                    // сгиб на подъёме
    const lagA = Math.sin((u - 0.12) * Math.PI * 2);                        // кончик отстаёт
    const hurt = s.wingHurt === sd ? 0.35 : 1;   // больное крыло машет слабо
    // зависание: крыло гребёт вперёд-назад «восьмёркой»; посадка: тормозит, загребая вперёд
    const fig = hov ? ang * (flare ? 0.38 : bird ? 0.3 : 0.16) : 0;
    if (hov && !flare && !bird && !takeoff) {
      // зависание дракона: медленные тяжёлые удары. Вниз — крыло раскрыто во всю ширь и загребает вперёд,
      // внизу кончики заворачиваются «чашей» вокруг тела; вверх — локоть ведёт, кисть и перепонка сложены,
      // наверху крыло снова распахивается высоко над спиной.
      const fwd = (1 - ang) / 2;                                   // 0 наверху, 1 внизу
      const cup = u < down ? ease(d) * ease(d) : (1 - ease(Math.min(1, up * 2.2)));
      set('S', (u < down ? 0.32 * Math.sin(d * Math.PI) : -0.28 * bend), 0.65 * fwd + 0.4 * bend, (0.2 + ang * 1.0) * hurt);
      set('E', 0, -1.05 * bend - 0.12 * cup, -0.12 * bend);
      set('W', 0, 1.0 * bend, -0.55 * cup - lagA * 0.12);
      set('A', 0, 0.45 * bend, -0.15 * cup); set('B', 0, 0.25 * bend, -0.1 * cup);
      st.bob = -ang; rate = 22;
    } else {
    set('S', u < down ? 0.28 * Math.sin(d * Math.PI) : -0.22 * bend, -0.12 * (1 - bend) + 0.35 * bend + fig, (ang * amp + (hov && !flare ? 0.6 : 0.1)) * hurt);   // зависание: крылья подняты высоко над спиной
    set('E', 0, -(bird ? 0.75 : 0.55) * bend, -0.1 * bend);
    set('W', 0, (bird ? 0.95 : 0.6) * bend, -lagA * (bird ? 0.3 : 0.18));
    // маховые раскрываются «пальцами» на взмахе вниз и сходятся на подъёме
    set('A', bird ? 0.2 * (1 - bend) : 0, bird ? -0.1 * (1 - bend) : 0.35 * bend, bird ? 0.12 * (1 - bend) - lagA * 0.15 : 0); set('B', 0, bird ? 0 : 0.15 * bend, 0);
    st.bob = -ang;
    rate = 22;
    }
  } else if (flying && s.glide) {
    // парение: крылья раскрыты, кончики изогнуты и дрожат, крен в повороте
    const gust = Math.sin(t * 2.3) * 0.04 + Math.sin(t * 5.1 + sd) * 0.025;
    const bank = G.clamp(-(s.turn || 0) * 0.35, -0.5, 0.5) * sd;
    set('S', 0.04, -0.06, 0.14 + bank + gust); set('E', 0, 0.04, -0.04); set('W', 0, 0.1, -0.06 + gust * 1.5);
    set('A', bird ? 0.25 : 0, bird ? -0.12 : 0, bird ? 0.2 + gust * 2 : 0); set('B', 0, 0, 0);
    st.bob = 0; rate = 5;
  } else if (airborne && s.spread && (s.vy || 0) < -2) {
    // планирование вниз на раскрытых крыльях
    const gust = Math.sin(t * 2.6) * 0.05;
    set('S', 0.06, -0.05, 0.2 + gust); set('E', 0, 0.04, -0.04); set('W', 0, 0.1, -0.05 + gust); set('A', bird ? 0.25 : 0, bird ? -0.12 : 0, bird ? 0.2 : 0); set('B', 0, 0, 0);
    rate = 8;
  } else if (airborne) {
    // прыжок без полёта: крылья приоткрыты для равновесия
    set('S', 0.05, 0.45, 0.45 + Math.sin(t * 16) * 0.35); set('E', 0, -0.6, 0); set('W', 0, 0.7, 0); rate = 12;
  } else {
    const display = s.act === 'cast' || s.act === 'roar' || s.act === 'takeoff' || s.act === 'call';
    const shakeOn = s.idle === 'shake';
    const shake = shakeOn ? Math.sin(t * 38) * 0.25 : 0;
    const stretch = s.idle === 'stretch' ? Math.sin(Math.min(1, (s.idleK || 0) * 1.4) * Math.PI) : 0;
    const brake = Math.min(1, (s.land || 0) * 2);
    const breathe = Math.sin(t * 1.6) * 0.03;
    if (display || brake > 0.05) {
      // раскрыть крылья: показ при зове и рыке, торможение при посадке
      const k = Math.max(display ? 1 : 0, brake);
      lerpF(k, 'S', 0.1, -0.25, 0.75 + Math.sin(t * 7) * 0.08); lerpF(k, 'E', 0, -0.05, 0); lerpF(k, 'W', 0, 0.1, 0);
      lerpF(k, 'A', 0, 0, 0); lerpF(k, 'B', 0, 0, 0);
      rate = 9;
    } else if (s.shield) {
      // накрыть детёнышей: крылья опущены шатром вокруг тела
      lerpF(0.7, 'S', 0.35, 0.35, -0.75 + breathe); lerpF(0.7, 'E', 0, -0.6, 0); lerpF(0.7, 'W', 0, 0.5, 0); lerpF(0.7, 'A', 0, 0, 0); lerpF(0.7, 'B', 0, 0, 0);
      rate = 4;
    } else if (s.wingStretch) {
      // долгое нажатие Z: потянуться, крылья вверх и в стороны
      set('S', 0.15, -0.35, 1.0 + Math.sin(t * 3) * 0.08); set('E', 0, 0.1, 0.05); set('W', 0, 0.05, 0.1); set('A', bird ? 0.3 : 0, bird ? -0.2 : 0, bird ? 0.25 : 0); set('B', 0, 0, 0);
      rate = 5;
    } else if (s.spread && !shakeOn && !s.wyvern) {
      // раскрытые крылья на земле: держит их приподнятыми, чуть покачивая
      set('S', 0.08, 0.05, 0.3 + breathe * 1.5 + (s.alert ? 0.15 : 0)); set('E', 0, 0.02, -0.03); set('W', 0, 0.08, -0.04 + breathe);
      set('A', bird ? 0.12 : 0, 0, bird ? 0.08 : 0); set('B', 0, 0, 0);
      rate = 5;
    } else if ((s.alert || shakeOn) && !s.wyvern) {
      // насторожен, зол или отряхивается: крылья приоткрыты
      const k = shakeOn ? 0.45 : 0.35;
      lerpF(k, 'S', 0.1, -0.1, 0.55 + shake + breathe); lerpF(k, 'E', 0, -0.2, 0); lerpF(k, 'W', 0, 0.3, 0); lerpF(k, 'A', 0, 0, 0); lerpF(k, 'B', 0, 0, 0);
      rate = shakeOn ? 25 : 8;
    } else if (s.wyvern) {
      // виверна: стоит на сгибах сложенных крыльев, как на передних лапах. Предплечье упирается в землю
      // перед грудью, а сложенная перепонка или маховые лежат вдоль бока назад, как плащ.
      // Шаг: крыло отрывается, выносится вперёд и опирается снова, в противофазе с задней ногой той же стороны.
      const mv = Math.min(1, s.move || 0), ph = (s.phase || 0) + (sd > 0 ? 0 : Math.PI);
      const lift = Math.max(0, Math.sin(ph)) * mv, swing = Math.cos(ph) * mv;
      const shift = Math.sin(t * 0.45 + sd) * 0.04 * (1 - mv);         // в покое переносит вес с крыла на крыло
      set('S', WYV.S[0] + WYV.sw[0] * swing, WYV.S[1] + WYV.sw[1] * swing, WYV.S[2] + WYV.sw[2] * swing + (WYV.lz || 0) * lift + breathe + shift);
      set('E', WYV.E[0], WYV.E[1] + WYV.lf * lift, WYV.E[2]); set('W', WYV.W[0], WYV.W[1], WYV.W[2]);
      set('A', F.A[0], F.A[1], F.A[2]); set('B', F.B[0], F.B[1], F.B[2]);
      rate = mv > 0.1 ? 14 : 6;
    } else {
      restFold = true;
      set('S', F.S[0], F.S[1] - stretch * 1.1, F.S[2] + breathe + stretch * 0.9);
      set('E', F.E[0], F.E[1] + stretch * 2.2, F.E[2]); set('W', F.W[0], F.W[1] - stretch * 2.3, F.W[2]);
      set('A', F.A[0], F.A[1] * (1 - stretch), 0); set('B', F.B[0], F.B[1] * (1 - stretch), 0);
      const mv = s.move || 0, ph = Math.sin((s.phase || 0) + (sd > 0 ? 0 : Math.PI));
      if (st.loose) {
        // свободно сложены: видно форму крыла; на поворотах приоткрываются для равновесия
        const bal = G.clamp(Math.abs(s.turn || 0) * 0.25 * mv, 0, 0.35);
        T.S[2] += bal; T.S[1] -= bal * 0.6; T.E[1] += bal; T.W[1] -= bal;
      } else if (!bird && mv > 0.15 && !s.wingWalk) {
        // перепончатые чуть сдвигаются с каждым шагом и вдохом
        T.S[2] += 0.05 * ph * mv + breathe; T.S[1] += 0.04 * ph * mv;
      }
      // перепончатые на земле опираются на сложенные крылья, как летучие мыши
      if (!bird && s.wingWalk && (s.move || 0) > 0.15) {
        const ph = Math.sin((s.phase || 0) + (sd > 0 ? 0 : Math.PI));
        T.S[1] -= 0.45; T.S[2] -= 0.35 + 0.3 * Math.max(0, ph); T.E[1] += 0.35; T.W[1] -= 0.2;
        rate = 14;
      } else rate = 6;
    }
    // повреждённое крыло висит и не складывается до конца
    if (s.wingHurt === sd) {
      // больное крыло не складывается: висит приоткрытым, кончик почти волочится по земле,
      // качается от шагов и иногда вздрагивает; здоровое сложено как обычно
      const tw = Math.pow(Math.max(0, Math.sin(t * 0.7 + sd * 1.3)), 24);
      const step = Math.sin((s.phase || 0) * 2) * Math.min(1, s.move || 0);
      T.S[2] -= 0.75 - 0.3 * tw - 0.06 * step; T.S[1] *= 0.45; T.S[0] += 0.35;
      T.E[1] *= 0.4; T.W[1] *= 0.35; T.E[2] = (T.E[2] || 0) - 0.15;
      rate = Math.max(rate || 6, 8);
    }
    st.bob = 0;
  }
  if (bird) { const folded = !s.fly && !s.air && T.E[1] < -1.5; if (!folded) T.B = T.E.slice(); }
  // Складывание одним параметром fk (0 — раскрыто, 1 — сложено) по порядку, как у живых: сначала сходятся пальцы,
  // потом кисть ложится вдоль предплечья, предплечье к плечу, и последним плечо уводит крыло назад вдоль боков.
  // Каждая кость поворачивается по кратчайшей дуге (кватернионы), поэтому крыло не перекручивается.
  if (!st.cur) { st.cur = JSON.parse(JSON.stringify(F)); st.open = JSON.parse(JSON.stringify(T)); st.fk = restFold ? 1 : 0; }
  const k = 1 - Math.exp(-rate * dt);
  if (!restFold) for (const key in T) for (let i = 0; i < 3; i++) st.open[key][i] += (T[key][i] - st.open[key][i]) * k;
  st.fk += ((restFold ? 1 : 0) - st.fk) * (1 - Math.exp(-(restFold ? 2.6 : 7) * dt));
  const fk = st.fk < 0.002 ? 0 : st.fk > 0.998 ? 1 : st.fk;
  const stage = (a, b) => { const x = G.clamp((fk - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const win = { A: [0, 0.5], B: bird ? [0.4, 1] : [0, 0.5], W: [0.2, 0.8], E: [0.3, 0.9], S: [0.4, 1] };
  const qa = G._wq || (G._wq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Euler()]);
  for (const key in T) {
    const ks = stage(win[key][0], win[key][1]), o = st.open[key], c = st.cur[key];
    const fo = restFold ? T[key] : F[key];                              // сложенная поза с дыханием и потягиванием
    if (ks <= 0) { c[0] = o[0]; c[1] = o[1]; c[2] = o[2]; continue; }
    if (ks >= 1) { c[0] = fo[0]; c[1] = fo[1]; c[2] = fo[2]; continue; }
    qa[0].setFromEuler(qa[2].set(o[0], o[1], o[2], 'YZX')); qa[1].setFromEuler(qa[2].set(fo[0], fo[1], fo[2], 'YZX'));
    qa[0].slerp(qa[1], ks); qa[2].setFromQuaternion(qa[0], 'YZX'); c[0] = qa[2].x; c[1] = qa[2].y; c[2] = qa[2].z;
  }
  st.cur.Fk = stage(0, 0.5);
  return st.cur;
};
G.applyWingBones = function (wb, P) {
  const r = (b, v) => b.rotation.set(v[0], v[1], v[2], 'YZX');
  r(wb.S, P.S); r(wb.E, P.E); r(wb.W, P.W);
  if (!wb.fingers || !wb.FA.length) { r(wb.A, P.A); r(wb.B, P.B); return; }
  // пальцы перепонки сходятся в пучок, как у летучей мыши: насколько сложена кисть, настолько сведены пальцы
  const k = Math.max(G.clamp(P.W[1] / 2.2, 0, 1), P.Fk || 0), n = wb.FA.length, c0 = wb.FA[0] - 0.1;
  wb.fingers.forEach((b, i) => {
    const u = n > 1 ? i / (n - 1) : 0, extra = P.A[1] * (1 - u) + P.B[1] * u;
    b.rotation.set(P.A[0] * (1 - u) + P.B[0] * u - 0.12 * k * u, k * (wb.FA[i] - (c0 - 0.05 * i)) + extra * (1 - k), (P.A[2] * (1 - u) + P.B[2] * u) - 0.05 * k * i, 'YZX');
  });
};
// Состояние крыльев существа (для звуков и пыли).
G.hasWings = function (c) { return !!(c && c.rig && (c.rig.wings.length || (c.rig.bones && c.rig.bones.wing_l_0))); };
G.wingState = function (rig) { return rig.wings && rig.wings[0] ? rig.wings[0].userData.ws : rig.st && rig.st.wings ? rig.st.wings.r : null; };
// Пыль и листья от взмахов у земли.
G.wingDust = function (c, n) {
  if (!c.game || !c.game.fx || !G.wingState(c.rig) && !(c.rig.bones && c.rig.bones.wing_l_0) && !c.rig.wings.length) return;
  const gy = G.heightAt(c.pos.x, c.pos.z);
  if (c.pos.y - gy > 3.5 || c.diving) return;
  const p = new THREE.Vector3(c.pos.x, gy + 0.15, c.pos.z), k = Math.sqrt(c.p.size || 1);
  c.game.fx.burst(p, 0xc2a77e, Math.round(n * k), 3 * k);
  if (Math.random() < 0.6) c.game.fx.burst(p, 0x6f9a42, Math.round(n * 0.4), 2.5 * k);
};
// Звуки взмахов (свои у перьев, перепонок и насекомых), свист в пике, пыль у земли.
G.wingFx = function (c) {
  const hurt = !!(c.injury && c.injury.type === 'wing'), hs = hurt ? (c.injury.side || 1) : 0;
  if (c._wTear !== hs) { c._wTear = hs; (c.rig.mats || []).forEach(m => { if (m.userData && m.userData.tear) { m.userData.tear.value = hurt ? 1 : 0; m.userData.tearSide.value = hs; } }); }
  if (hurt) {   // где у модели «право»: по нему шейдер находит больное крыло
    const g = c.rig.group;
    (c.rig.mats || []).forEach(m => { if (m.userData && m.userData.tearC) { m.userData.tearC.value.copy(g.position); m.userData.tearR.value.set(1, 0, 0).applyQuaternion(g.quaternion); } });
  }
  const ws = G.wingState(c.rig); if (!ws || !c.game) return;
  const pl = c.game.player, d = pl && pl !== c ? c.pos.distanceTo(pl.pos) : 0;
  const beats = ws.beats || 0;
  if (beats === ws.seen) { /* без нового взмаха */ }
  else {
    ws.seen = beats;
    if (d < 20 && G.Audio && G.Audio.wing) G.Audio.wing(ws.kind || 'bird', (c.isPlayer ? 1 : 0.5 * (1 - d / 20)) * G.clamp(Math.sqrt(c.p.size), 0.5, 1.6), c.p.size);
    if (c.takeoffT > 0 || Math.random() < 0.5) G.wingDust(c, 5);
  }
  const dive = c.buff && c.buff.fly > 0 && c.vel.y < -6;
  if (dive && !c._whoosh && d < 25 && G.Audio && G.Audio.wing) G.Audio.wing('whoosh', c.isPlayer ? 1 : 0.5 * (1 - d / 25));
  c._whoosh = dive;
};

// Приставные крылья (детали): с суставами — складываются как настоящие, без — поворотом целиком.
G.animBoltWing = function (w, s, t, dt, body) {
  const sd = w.userData.side, st = w.userData.ws || (w.userData.ws = { fo: 1, fp: 0, bs: w.scale.x });
  if (w.userData.wb) {
    s.wingWalk = body === 'quadruped'; s.wyvern = !!w.userData.wyv; st.loose = G.LOOSE_WINGS.has(w.userData.wid) && !s.wyvern;
    const P = G.wingPose(st, s, t, dt, w.userData.wb.kind, sd, (w.userData.sizeK || 1) / (w.userData.wb.freq * w.userData.wb.freq));
    G.applyWingBones(w.userData.wb, P);
    w.userData.wb.A.scale.setScalar(s.wingHurt === sd && w.userData.wb.kind === 'bird' ? 0.55 : 1);
    w.rotation.set(0, 0, 0);
    return;
  }
  w.rotation.order = 'YZX';
  const flying = s.air || s.glide || s.fly;
  const open = flying || s.act === 'cast' || s.act === 'roar' || s.act === 'takeoff' || s.spread || s.wingStretch;
  st.fo = G.damp(st.fo, open ? 0 : 1, 5, dt);
  const fo = st.fo;
  let flap = 0, sweep = 0;
  if (w.userData.arm) {
    // крыло на руке: в полёте рука поднята в сторону и машет, на земле перья и кожа прижаты к руке, а рука ходит как обычно
    const limb = w.parent, fly = s.fly || (s.air && (s.glide || s.spread)), up = fly || s.wingStretch || s.act === 'takeoff' || s.act === 'cast';
    st.fo = G.damp(st.fo, up ? 0 : 1, 6, dt); const out = 1 - st.fo;
    let flap = 0; st.kind = w.userData.arm;
    if (s.fly && !s.glide) { const f0 = st.fp; st.fp = (st.fp + dt * (s.takeoff ? 4.2 : s.hover ? 3.6 : 2.8)) % 1; if (st.fp < f0) st.beats = (st.beats || 0) + 1; flap = Math.sin(st.fp * Math.PI * 2) * (s.takeoff ? 0.75 : s.hover ? 0.75 : 0.55); }
    else if (s.glide) flap = Math.sin(t * 2.2) * 0.04;
    else if (s.wingStretch) flap = Math.sin(t * 2) * 0.2;
    limb.rotation.z = limb.rotation.z * (1 - out) + sd * (1.35 + flap) * out;
    limb.rotation.x *= 1 - out; limb.rotation.y = limb.rotation.y * (1 - out) + sd * 0.12 * out;
    // на земле крыло приоткрыто и чуть раскрывается с каждым шагом
    const stepOpen = Math.min(1, Math.abs(limb.rotation.x) * 1.6) * st.fo;
    w.scale.set(1, 1 - 0.5 * st.fo, 1 - 0.08 * st.fo + 0.15 * stepOpen); // сложено: прижато вверх к боку, длинные перья тянутся назад вдоль тела
    w.rotation.x = 0;
    G.updateArmFlank(w);
    return;
  }
  if (w.userData.wid === 'glider') {
    // перепонка белки-летяги: растянута между лапами, когда крылья раскрыты, и собрана у бока, когда сложены
    st.fo = G.damp(st.fo, open ? 0 : 1, 6, dt); w.rotation.set(0, 0, sd * Math.sin(t * 3) * 0.04 * (1 - st.fo)); w.scale.set(st.bs * (1 - 0.7 * st.fo), 1, 1 - 0.3 * st.fo); st.kind = 'membrane';
    return;
  }
  if (body === 'insect' || G.INSECT_WINGS[w.userData.wid]) {
    // Крылья насекомых: в покое лежат вдоль спины, раскрываются в стороны; у жука сначала поднимаются надкрылья.
    const id = w.userData.wid || '', slow = id === 'butterfly' || id === 'moth';
    if (!w.userData.ely) { w.userData.ely = []; w.traverse(o => { if (o !== w && /elytr/i.test(o.name)) w.userData.ely.push(o); }); }
    const ely = w.userData.ely;
    st.e = G.damp(st.e || 0, open || (st.h || 0) > 0.3 ? 1 : 0, 7, dt);
    st.h = G.damp(st.h || 0, open && (!ely.length || st.e > 0.7) ? 1 : 0, ely.length ? 6 : 5, dt);
    const h = st.h;
    if (flying) flap = slow ? Math.sin(t * 9) * 0.75 + 0.2 : Math.sin(t * 38) * 0.6;
    else if (slow) flap = 0.35 + Math.sin(t * 1.4) * 0.3;
    else flap = Math.sin(t * 1.1) * 0.05;
    st.kind = 'insect'; if (flying && (st.bt = (st.bt || 0) + dt) > (slow ? 0.7 : 0.32)) { st.bt = 0; st.beats = (st.beats || 0) + 1; }
    w.rotation.x = 0;
    w.rotation.z = sd * (flap * h + 0.3 * (1 - h));
    w.rotation.y = sd * 1.4 * (1 - h);
    w.scale.x = st.bs * (1 - 0.15 * (1 - h));
    if (ely.length) {
      // надкрылья держатся вдоль спины (гасим поворот крыла) и поднимаются в стороны: E = W⁻¹·R⁻¹·L·W·E0
      const M = G._em || (G._em = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Euler()]);
      w.updateMatrix();
      const Ri = M[0].makeRotationFromQuaternion(w.quaternion).invert(), L = M[1].makeRotationFromEuler(M[3].set(-0.5 * st.e, 0, sd * 1.25 * st.e, 'YZX'));
      for (const o of ely) {
        if (!o.userData.e0) { o.updateMatrix(); o.userData.e0 = o.matrix.clone(); }
        const Wm = M[2].identity(); for (let q = o.parent; q && q !== w; q = q.parent) { q.updateMatrix(); Wm.premultiply(q.matrix); }
        const Wi = Wm.clone().invert();
        const E = Wi.multiply(Ri).multiply(L).multiply(Wm).multiply(o.userData.e0);
        E.decompose(o.position, o.quaternion, o.scale);
      }
    }
    return;
  }
  if (flying && !s.glide) {
    const fp0 = st.fp; st.kind = 'bird';
    st.fp = (st.fp + dt * (s.fly && (s.vy || 0) < 1 ? 2.6 : 3.8) * (s.takeoff ? 1.6 : 1) * (s.hover ? 1.3 : 1)) % 1;
    if (st.fp < fp0) st.beats = (st.beats || 0) + 1;
    const u = st.fp, down = 0.42;
    flap = (u < down ? 1 - 2 * G.smooth01(u / down) : -1 + 2 * G.smooth01((u - down) / (1 - down))) * (s.hover ? 1.05 : 0.85);
    sweep = u >= down ? Math.sin((u - down) / (1 - down) * Math.PI) * 0.35 : 0;
  } else if (s.glide) flap = 0.05 + Math.sin(t * 2.2) * 0.04;
  else if (open) flap = 0.35 + Math.sin(t * 9) * 0.12;
  const breathe = Math.sin(t * 1.6) * 0.02;
  w.rotation.z = sd * (flap * (1 - fo) + (-0.22 + breathe) * fo);
  w.rotation.y = sd * (1.4 * fo + sweep * (1 - fo));
  w.scale.x = st.bs * (1 - 0.2 * fo);
};

G.animateSkinned = function (rig, s, dt) {  const B = rig.bones, a = s.axes || {}, mv = s.move || 0, t = s.time || 0, st = rig.st;
  dt = Math.min(dt || 0.016, 0.05);
  const q = G._aq || (G._aq = new THREE.Quaternion());
  const pose = (b, x, y, z) => {
    if (!b) return;
    b.quaternion.copy(b.userData.rest);
    if (x) b.quaternion.multiply(q.setFromAxisAngle(b.userData.ax.x, x));
    if (y) b.quaternion.multiply(q.setFromAxisAngle(b.userData.ax.y, y));
    if (z) b.quaternion.multiply(q.setFromAxisAngle(b.userData.ax.z, z));
  };
  const sp = st.sp || (st.sp = {});
  const spring = (key, target, K, C) => {
    const o = sp[key] || (sp[key] = { x: target, v: 0 });
    o.v += (K * (target - o.x) - C * o.v) * dt; o.x += o.v * dt; return o.x;
  };
  const LY = G.animLayer(rig, s, dt);
  const ae = LY.e, ie = LY.ie, body = rig.body;
  const legL = rig.legLen || 0.4;
  const kW = rig.scaleG.scale.y;                     // мир на единицу модели
  const legW = legL * kW;
  const turn = s.turn || 0;
  const air = !!(s.air || s.fly) && !s.sleep;
  // ---------- аллюр
  const spd = s.spd !== undefined ? s.spd : mv * 3;
  const vEff = Math.max(spd, Math.min(Math.abs(turn), 4) * legW * 0.25);
  const quad = body === 'quadruped';
  const sty = s.style || 'walk', SM = G.STYLE_MOD[sty] || {}, tst = s.tailStyle || 'wag';
  const mode = quad ? (mv > (SM.gallopAt || 1.0) ? 'gallop' : mv > (SM.trotAt || 0.55) ? 'trot' : 'walk') : (mv > 0.9 ? 'run' : 'walk');
  const S0 = legW * { walk: 0.75, trot: 1.0, gallop: 1.6, run: 1.25 }[mode] * (SM.stride || 1);
  const duty = { walk: 0.64, trot: 0.48, gallop: 0.36, run: 0.4 }[mode];
  const vRef = S0 * 1.25;
  const Aw = air ? 0 : G.clamp(vEff / vRef, 0, 1);
  st.A = G.damp(st.A || 0, Aw, 7, dt);
  const A = st.A;
  const S = SM.hop ? 0.0001 : S0 * Math.max(A, 0.001);
  const freq = (vEff < vRef ? 1.25 : vEff / S0) * (SM.freq || 1);
  const HP = G.hopCycle(st, SM, A, air, dt);
  st.gp = ((st.gp || 0) + dt * freq * (A > 0.01 ? 1 : 0)) % 1;
  st.duty = G.damp(st.duty || duty, duty, 4, dt);
  const gp = st.gp, TAU = Math.PI * 2;
  const OFF = quad ? { walk: { bl: 0, fl: 0.25, br: 0.5, fr: 0.75 }, trot: { fl: 0, br: 0, fr: 0.5, bl: 0.5 }, gallop: { bl: 0, br: 0.1, fl: 0.5, fr: 0.6 } }[mode] : { l: 0, r: 0.5 };
  const gait = {};
  for (const L of rig.ik || []) {
    const tgt = OFF[L.k] || 0; let d = tgt - L.off; d -= Math.round(d);
    L.off = (L.off + d * Math.min(1, dt * 5) + 1) % 1;
    const u = (gp + L.off) % 1, du = st.duty;
    let gz, lift = 0, sw = 0;
    if (u < du) gz = S * (0.5 - u / du);
    else { const s1 = (u - du) / (1 - du), sm = s1 * s1 * (3 - 2 * s1); gz = S * (-0.5 + sm); sw = Math.sin(Math.PI * s1); lift = sw * legW * (mode === 'walk' ? 0.12 : mode === 'gallop' ? 0.26 : 0.18) * A * (SM.lift || 1) * (SM.hop ? 0 : 1); }
    gait[L.k] = { gz, lift, sw, n: S > 1e-4 ? gz / S : 0 };
  }
  // ---------- вес тела: покачивание, крен, приседание
  let bob = 0, roll = 0, pitchB = 0;
  if (mode === 'gallop') { bob = Math.sin(TAU * gp) * legL * 0.07 * A; pitchB = Math.sin(TAU * gp + 1.2) * 0.07 * A; }
  else { bob = -(0.5 + 0.5 * Math.cos(TAU * 2 * gp)) * legL * (mode === 'trot' || mode === 'run' ? 0.045 : 0.025) * A; roll = Math.sin(TAU * gp) * 0.035 * A * (SM.roll || 1); }
  bob *= SM.bob || 1;
  if (SM.hop) { bob = HP.arc * legL * SM.hopH; roll = 0; pitchB = HP.pitch; }
  const sitK = s.idle === 'sit' ? Math.min(1, ie * 3) : 0;
  const crouch = (s.crouch ? 0.2 : 0) + (s.pose === 'shy' ? 0.05 : 0) + (s.sleep ? 0.42 : 0) + (s.land || 0) * 0.3 + (s.act === 'brace' ? 0.15 * ae : 0) + (s.act === 'jump' && LY.k < 0.3 ? 0.25 * Math.sin(LY.k / 0.3 * Math.PI) : 0) + (s.act === 'takeoff' && LY.k < 0.35 ? 0.25 * Math.sin(LY.k / 0.35 * Math.PI) : 0) + (SM.crouch || 0) * (0.3 + A) + HP.crouch;
  st.crouch = G.damp(st.crouch || 0, crouch, 10, dt);
  const breathe = Math.sin(t * (1.5 + mv * 2.5)) * legL * (0.008 + mv * 0.006);
  const still = A < 0.05 && !air;
  const shift = still ? Math.sin(t * 0.45) * legL * 0.035 : 0;
  const prevBob = st.bobY || 0;
  rig.bodyG.position.set(shift, (body === 'fish' ? Math.sin(t * 2) * 0.08 : bob - st.crouch * legL + breathe), 0);
  const bobVel = (rig.bodyG.position.y - prevBob) / dt; st.bobY = rig.bodyG.position.y;
  rig.bodyG.rotation.x = G.damp(rig.bodyG.rotation.x, pitchB + (s.attack > 0 ? Math.sin(s.attack * Math.PI) * 0.1 : 0) + (s.glide ? -0.12 : 0), 10, dt);
  rig.bodyG.rotation.z = roll + (still ? Math.sin(t * 0.45) * 0.015 : 0);
  // ---------- голова и шея: взгляд, кивок в шаге, стабилизация
  let pitch = 0;
  if (s.pose === 'shy') pitch = 0.35; else if (s.pose === 'angry') pitch = 0.18; else if (s.pose === 'proud') pitch = -0.25;
  if (s.attack > 0) pitch += Math.sin(s.attack * Math.PI) * 0.35;
  if (s.sleep) pitch = 0.5;
  pitch += LY.pitch - pitchB - (mode === 'walk' ? Math.sin(TAU * 2 * gp) * 0.05 * A : 0) + (SM.head || 0) * A + (SM.headBob || body === 'bird' && !SM.hop ? Math.sin(TAU * 2 * gp) * 0.16 * A : 0);
  st.pitch = spring('pitch', pitch + Math.sin(t * 2.1) * 0.02, 70, 13);
  st.look = spring('look', G.clamp((s.look || 0) + turn * 0.12 + Math.sin(TAU * gp) * (SM.sway || 0) * A, -1.2, 1.2), 45, 11);
  // ---------- позвоночник: изгиб в галопе, волна в шаге, поворот в сторону движения
  const yawT = G.clamp(turn * 0.07, -0.25, 0.25);
  if (body !== 'serpent' && body !== 'fish') {
    const fl = mode === 'gallop' ? Math.sin(TAU * gp) * 0.16 * A : 0;
    const und = Math.sin(TAU * gp) * 0.05 * A * (SM.und || 1);
    pose(B.spine_0, fl + (s.idle === 'stretch' ? -0.1 * ie : 0), und - yawT * 0.5, roll * 0.5);
    pose(B.spine_1, -fl * 0.7 + (s.idle === 'stretch' ? 0.22 * ie : 0) + Math.sin(t * (1.5 + mv * 2.5)) * 0.01, -und + yawT, 0);
    pose(B.neck, st.pitch * 0.45, st.look * 0.45, 0);
    pose(B.head, st.pitch * 0.55, st.look * 0.55, -roll * 0.6);
  }
  // ---------- челюсть
  let jaw = 0;
  if (s.act === 'roar') jaw = 0.55 * ae; else if (s.act === 'breath') jaw = LY.k < 0.3 ? 0.12 : 0.5 * Math.sin((LY.k - 0.3) / 0.7 * Math.PI);
  else if (s.act === 'shoot' || s.act === 'cast') jaw = 0.22 * ae; else if (s.act === 'lunge' || s.act === 'drain') jaw = 0.4 * ae;
  if (s.attack > 0) jaw = Math.max(jaw, s.attack < 0.45 ? 0.45 * s.attack / 0.45 : 0.45 * Math.max(0, 1 - (s.attack - 0.45) * 4));
  if (quad && mv > 0.85 && !s.act) jaw = Math.max(jaw, 0.1 + Math.sin(t * 13) * 0.04);
  if (s.idle === 'stretch') jaw = Math.max(jaw, 0.4 * Math.max(0, ie * 2 - 1));
  if (s.mood === 'angry') jaw = Math.max(jaw, 0.1 + Math.sin(t * 5) * 0.02);
  st.jaw = G.damp(st.jaw || 0, jaw, 18, dt);
  pose(B.jaw, st.jaw, 0, 0);
  // ---------- уши: настроение, инерция, подёргивание
  if (B.ear_l) {
    const back = s.mood === 'scared' ? -0.85 : s.mood === 'angry' ? -0.55 : s.pose === 'shy' ? -0.6 : s.pose === 'angry' || s.act === 'roar' ? -0.45 : s.sleep ? -0.4 : 0.05;
    st.flick = (st.flick || 0) - dt;
    if (st.flick < -3 - (rig.npcId.length % 3)) st.flick = 0.18, st.flickSide = Math.random() < 0.5 ? 'l' : 'r';
    ['l', 'r'].forEach(sd => {
      const fk = st.flick > 0 && st.flickSide === sd ? Math.sin(st.flick / 0.18 * Math.PI) * 0.5 : 0;
      const e = spring('ear' + sd, back - bobVel * 0.6 / Math.max(0.2, legL) * 0.1, 90, 9);
      pose(B['ear_' + sd], e - fk, (sd === 'l' ? -1 : 1) * (fk * 0.4 + (s.pose === 'shy' ? 0.3 : 0)), 0);
    });
  }
  // ---------- моргание
  st.blink = (st.blink === undefined ? 2 + Math.random() * 4 : st.blink) - dt;
  if (st.blink < -0.14) st.blink = 1.5 + Math.random() * 4.5;
  const lid = s.sleep ? 0.1 : st.blink < 0 ? 0.12 : 1;
  ['eye_l', 'eye_r'].forEach(n => { const b = B[n]; if (!b) return; const ay = b.userData.ax.y; const sx = 1 - (1 - lid) * Math.abs(ay.x), sy = 1 - (1 - lid) * Math.abs(ay.y), sz = 1 - (1 - lid) * Math.abs(ay.z); b.scale.set(sx, sy, sz); });
  // ---------- хвост: виляние + пружины с запаздыванием по звеньям
  if (body !== 'fish' && body !== 'serpent') {
    let wag = (0.12 + Math.max(0, a.playfulness || 0) * 0.3 + (s.happy ? 0.35 : 0)) * (1 - 0.6 * A);
    let wf = 2.2 + Math.max(0, a.playfulness || 0) * 5 + (s.happy ? 4 : 0);
    let tl = 0;
    if (tst === 'swish') { wag = 0.28 + 0.1 * A; wf = 1.4; } else if (tst === 'level') { wag *= 0.5; tl = 0.12; } else if (tst === 'drag') { wag = 0.08; tl = -0.25; }
    else if (tst === 'curl') tl = 0.45; else if (tst === 'raised') { tl = 0.9; wag = 0.05; } else if (tst === 'stub' || tst === 'flick') wag *= 0.25;
    if (tst === 'flick') { st.tf = (st.tf === undefined ? 1 : st.tf) - dt; if (st.tf < -1.5 - (rig.npcId || '').length % 3) st.tf = 0.25; if (st.tf > 0) tl += Math.sin(st.tf / 0.25 * Math.PI) * 0.7; }
    const lift = tl + (s.pose === 'shy' ? -0.5 : s.pose === 'proud' ? 0.3 : 0) + (s.act === 'roar' || s.act === 'spin' ? 0.45 * ae : 0) + (s.fly ? 0.15 : 0) - 0.3 * sitK + (mode === 'gallop' ? 0.25 * A : 0) - (s.sleep ? 0.3 : 0);
    let px = 0, py = 0;
    for (let i = 0; i < 4; i++) {
      const b = B['tail_' + i]; if (!b) break;
      const K = 85 - i * 15, Cd = 9 - i;
      const tp = (i === 0 ? lift : 0.06 + (tst === 'curl' ? 0.35 : tst === 'raised' ? 0.45 : tst === 'swish' && i >= 2 ? 0.15 : 0)) - bobVel * 0.4 + px * 0.35;
      const ty = Math.sin(t * wf - i * 0.75) * wag * (body === 'insect' ? 0.2 : 0.55) * (tst === 'swish' ? 0.5 + i * 0.4 : 1) + (tst === 'drag' ? Math.sin(TAU * gp - i * 0.9) * 0.22 * A : 0) - G.clamp(turn, -3, 3) * 0.06 * (i + 1) + py * 0.35;
      px = spring('tp' + i, tp, K, Cd); py = spring('ty' + i, ty, K, Cd);
      pose(b, px, py, 0);
    }
  }
  // ---------- двуногие: руки в противофазе ногам, разворот таза и плеч
  if (body === 'biped') {
    const gl = gait.l || { n: 0 }, gr = gait.r || { n: 0 };
    pose(B.spine_0, 0, gl.n * 0.3 * A - yawT * 0.4, roll * 0.5);
    pose(B.spine_1, Math.sin(t * 1.6) * 0.01, -gl.n * 0.4 * A + yawT, 0);
    const atk = s.attack > 0 ? -Math.sin(s.attack * Math.PI) * 1.6 : 0;
    const castUp = (s.act === 'cast' || s.act === 'roar' ? -2.4 * ae : s.act === 'shoot' || s.act === 'breath' ? -1.4 * ae : 0) + (s.idle === 'stretch' ? -2.6 * ie : 0);
    const swL = spring('arml', castUp || -gr.n * 1.1 * A + Math.sin(t * 1.3) * 0.03, 60, 10);
    const swR = spring('armr', castUp || atk || -gl.n * 1.1 * A + Math.sin(t * 1.3 + 1) * 0.03, 60, 10);
    pose(B.arm_l_0, swL, 0, castUp ? -0.3 * (ae + ie) : -0.08);
    pose(B.arm_r_0, swR, 0, castUp ? 0.3 * (ae + ie) : 0.08);
    pose(B.arm_l_1, -(0.25 + 0.45 * A) + Math.max(0, -gr.n) * 0.3 * A, 0, 0);
    pose(B.arm_r_1, -(0.25 + 0.45 * A) + Math.max(0, -gl.n) * 0.3 * A, 0, 0);
  }
  // ---------- птицы и крылатые: цикл взмаха (вниз быстро, вверх со складыванием кисти)
  if (B.wing_l_0 && body !== 'insect') {
    const kind = /bat|dragon/.test(rig.npcId || '') ? 'membraneNpc' : 'birdNpc';
    const ws = st.wings || (st.wings = { l: { fp: 0.5 }, r: { fp: 0.5 } });
    s.wingWalk = rig.npcId === 'bat' || rig.npcId === 'dragon';
    const poseW = (b, v) => { if (!b) return; b.quaternion.copy(b.userData.rest); if (v[1]) b.quaternion.multiply(q.setFromAxisAngle(b.userData.ax.y, v[1])); if (v[2]) b.quaternion.multiply(q.setFromAxisAngle(b.userData.ax.z, v[2])); if (v[0]) b.quaternion.multiply(q.setFromAxisAngle(b.userData.ax.x, v[0])); };
    ['l', 'r'].forEach(sd => {
      const sg = sd === 'r' ? 1 : -1;
      const P = G.wingPose(ws[sd], s, t, dt, kind, sg, s.sizeK);
      const m = (v) => [v[0], sg * v[1], sg * v[2]];
      poseW(B['wing_' + sd + '_0'], m(P.S)); poseW(B['wing_' + sd + '_1'], m(P.E)); poseW(B['wing_' + sd + '_2'], m([P.W[0], P.W[1] + P.A[1] * 0.5, P.W[2]]));
    });
    if (ws.r.bob) rig.bodyG.position.y += ws.r.bob * legL * 0.06;
  }  // ---------- насекомые, водные, змеи
  if (body === 'insect') {
    const ph = st.gp * TAU * 1.5;
    for (let i = 0; i < 4; i++) ['l', 'r'].forEach((sd, j) => {
      const o = ((i % 2) ^ j) ? Math.PI : 0, sw = Math.sin(ph + o);
      pose(B['leg_' + i + sd + '_0'], 0, sw * 0.35 * Math.max(A, mv), (j ? 1 : -1) * Math.max(0, Math.cos(ph + o)) * 0.3 * Math.max(A, mv));
      pose(B['leg_' + i + sd + '_1'], 0, 0, (j ? 1 : -1) * Math.max(0, Math.cos(ph + o)) * 0.2 * Math.max(A, mv));
    });
    const fl = s.air || s.fly ? Math.sin(t * 22) * 0.7 : sty === 'flutter' ? (0.5 + 0.5 * Math.sin(t * 1.3)) * 0.9 : Math.sin(t * 1.2) * 0.1;
    pose(B.wing_l_0, 0, 0, -fl); pose(B.wing_r_0, 0, 0, fl);
    pose(B.tail_0, Math.sin(t * 1.7) * 0.04, 0, 0);
  } else if (body === 'fish') {
    for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) pose(B['leg_' + i + '_' + k], Math.sin(t * 2.6 - k * 0.9 + i) * (0.18 + k * 0.08), 0, Math.cos(t * 2.2 - k * 0.8 + i * 1.3) * (0.12 + k * 0.06));
    const sw = Math.sin(t * (4 + mv * 8));
    pose(B.spine_1, 0, sw * 0.22, 0); pose(B.tail_0, 0, spring('ft', sw * 0.5, 60, 6), 0);
    pose(B.head, st.pitch * 0.3, -sw * 0.08, 0);
  } else if (body === 'serpent') {
    st.sw = (st.sw || 0) + dt * (1.2 + spd * 2.2 / Math.max(0.3, kW));
    for (let i = 0; i < 14; i++) if (B['spine_' + i]) pose(B['spine_' + i], s.pose === 'shy' ? 0.02 : 0, Math.sin(st.sw - i * 0.75) * 0.2 * (0.35 + Math.min(1, mv)) * (0.5 + i * 0.06), 0);
    pose(B.neck, -0.25 + st.pitch * 0.4, st.look * 0.4 - Math.sin(st.sw) * 0.18 * (0.35 + Math.min(1, mv)), 0);
    pose(B.head, st.pitch * 0.4, st.look * 0.3 + Math.sin(st.sw + 0.5) * 0.08, 0);
  }
  // приставные крылья
  for (const w of rig.wings) G.animBoltWing(w, s, t, dt, body);
  if (rig.halo) { const kk = 1 + Math.sin(t * 2.3) * 0.08; rig.halo.material.opacity = 0.45 * kk; }
  // ---------- ноги: IK к земле, в воздухе поджаты
  if (rig.ik && rig.ik.length) {
    for (const L of rig.ik) { [L.b0, L.b1, L.b2, L.b3].forEach(b => b && b.quaternion.copy(b.userData.rest)); }
    rig.group.updateWorldMatrix(true, true);
    const gq = rig.group.getWorldQuaternion(_iq[0]).clone();
    const right = _iv[7].set(1, 0, 0).applyQuaternion(rig.inst.getWorldQuaternion(_iq[1]));
    const frontUp = s.act === 'roar' || s.act === 'stomp' ? ae * (s.act === 'stomp' && LY.k > 0.55 ? Math.max(0, 1 - (LY.k - 0.55) * 4) : 1) : 0;
    let airK = spring('airK', air ? 1 : 0, 60, 14);
    if (SM.hop && !air) airK = G.clamp(HP.arc * 1.6, 0, 1);
    for (const L of rig.ik) {
      const g = gait[L.k] || { gz: 0, lift: 0, sw: 0 };
      const rest = rig.inst.localToWorld(_iv[8].copy(L.foot));
      const rl = rig.group.worldToLocal(rest.clone());
      const ground = new THREE.Vector3(rl.x, L.foot.y * kW + g.lift, rl.z + g.gz);
      const fu = L.front ? frontUp : 0;
      const wG = G.clamp(1 - Math.max(airK, fu), 0, 1);
      const tuck = new THREE.Vector3(0, legW * (0.28 * airK + 0.3 * fu), legW * ((L.front ? -0.12 : 0.18) * airK + 0.3 * fu));
      const bodyRel = rl.clone().add(tuck);
      const T = rig.group.localToWorld(bodyRel.lerp(ground, wG));
      G._solveLeg(L, T, right, kW);
      // запястье/скакательный сустав подгибаются в переносе
      if (g.sw > 0 || airK > 0.01 || fu > 0.01) G._rotWorld(L.b2, right, (L.front ? 1 : -0.6) * (g.sw * 0.9 * A + airK * 0.7 + fu * 0.9));
      // пальцы ровно на земле, в переносе свисают
      if (L.b3 && L.toe) {
        const cur = _iv[5].copy(L.toe).applyQuaternion(rig.inst.getWorldQuaternion(_iq[1]));
        cur.set(0, 1, 0).applyQuaternion(L.b3.getWorldQuaternion(_iq[2]));
        const des = _iv[6].copy(L.toe).applyQuaternion(gq);
        des.applyAxisAngle(right, (g.sw * 0.8 * A + airK * 0.6) * (L.front ? 1 : 0.8));
        G._aimDir(L.b3, cur.normalize(), des.normalize());
      }
    }
  }
};
// ---------- Слой поз: полёт, крен, действия способностей, бездействие, дыхание ----------
// Двигает scaleG (его больше никто не трогает) и возвращает добавку к наклону головы.
G.animLayer = function (rig, s, dt) {
  const g = rig.scaleG, L = rig.layer || (rig.layer = { base: g.scale.x, rx: 0, rz: 0, ry: 0, y: 0, z: 0, sq: 0 });
  const legs = rig.body === 'quadruped' || rig.body === 'biped';
  const H = rig.height || 1;
  let rx = 0, rz = 0, ry = 0, y = 0, z = 0, sq = 0, pitch = 0, sc = 1;
  const turn = s.turn || 0, vy = s.vy || 0;
  s = Object.assign({}, s, { turn, vy, land: s.land || 0, move: s.move || 0, time: s.time || 0 });
  // полёт: нос вверх при наборе высоты, вниз при пике, крен в повороте
  if (s.fly) {
    rx += G.clamp(-s.vy * 0.05, -0.4, 0.7) + 0.08 * s.move;
    rz += G.clamp(-s.turn * 0.25, -0.6, 0.6);
    pitch += G.clamp(s.vy * 0.03, -0.3, 0.3);
  } else {
    rz += G.clamp(-s.turn * 0.04, -0.12, 0.12) * Math.min(1, s.move * 1.5);
    rx += s.air ? G.clamp(-s.vy * 0.03, -0.25, 0.25) : 0;
  }
  // приземление: короткое приседание
  if (s.land > 0 && !rig.skinned) sq -= s.land * 0.18;
  // действия способностей
  const k = s.actK || 0, e = Math.sin(k * Math.PI);
  switch (s.act) {
    case 'breath': if (k < 0.3) { rx -= 0.18 * k / 0.3; pitch -= 0.35 * k / 0.3; } else { const q = Math.sin((k - 0.3) / 0.7 * Math.PI); rx += 0.12 * q; z += 0.12 * q; pitch += 0.3 * q - 0.05; } break;
    case 'shoot': rx -= 0.12 * e; pitch -= 0.3 * e; z -= 0.06 * e; break;
    case 'roar': rx -= (legs ? 0.38 : 0.15) * e; pitch -= 0.55 * e; rz += Math.sin(k * 50) * 0.03 * e; break;
    case 'stomp': if (k < 0.55) { rx -= 0.42 * Math.sin(k / 0.55 * Math.PI / 2); } else { const q = (k - 0.55) / 0.45; rx -= 0.42 * Math.max(0, 1 - q * 3); sq -= 0.15 * Math.sin(q * Math.PI); } pitch -= 0.25 * e; break;
    case 'cast': y += 0.12 * H * e; rx -= 0.1 * e; pitch -= 0.45 * e; sc *= 1 + 0.06 * Math.sin(k * Math.PI * 4) * e; break;
    case 'brace': sq -= 0.14 * e; pitch += 0.25 * e; rz += Math.sin(k * 40) * 0.02 * e; break;
    case 'blink': sc *= 1 - 0.85 * e; y += 0.2 * H * e; break;
    case 'lunge': rx += 0.18 * e; z += 0.35 * e; pitch += 0.35 * e; break;
    case 'spin': ry += (k < 1 ? (1 - Math.pow(1 - k, 2)) : 1) * Math.PI * 2; y += 0.12 * e; break;
    case 'dig': rx += 0.45 * e; pitch += 0.5 * e; y -= 0.15 * H * e; break;
    case 'jump': if (k < 0.3) sq -= 0.2 * Math.sin(k / 0.3 * Math.PI); break;
    case 'takeoff': if (k < 0.35) sq -= 0.22 * Math.sin(k / 0.35 * Math.PI); break;
    case 'dive': rx += 0.7 * Math.min(1, k * 4); pitch += 0.2; break;
  }
  // бездействие
  const ik = s.idleK || 0, ie = Math.sin(ik * Math.PI);
  switch (s.idle) {
    case 'sniff': pitch += 0.55 * Math.min(1, ie * 2) + Math.sin(ik * 60) * 0.04 * ie; rx += 0.06 * ie; break;
    case 'shake': rz += Math.sin(ik * 45) * 0.14 * ie; break;
    case 'stretch': rx += 0.22 * ie; sq -= 0.08 * ie; pitch -= 0.3 * ie; break;
    case 'sit': { const q = Math.min(1, ie * 3); rx -= 0.3 * q; y -= 0.04 * H * q; pitch -= 0.1 * q; break; }
    case 'hop': y += 0.25 * H * Math.max(0, Math.sin(ik * Math.PI * 2)); sq += 0.05 * Math.sin(ik * Math.PI * 2); break;
  }
  if (s.sleep) { sq -= 0.1; rz += 0.0; }
  // дыхание: чаще после бега и в бою
  const br = rig.skinned ? 0 : Math.sin(s.time * (1.6 + s.move * 2.5)) * (0.012 + s.move * 0.01);
  const blend = 1 - Math.exp(-12 * dt);
  L.rx += (rx - L.rx) * blend; L.rz += (rz - L.rz) * blend; L.y += (y - L.y) * blend; L.z += (z - L.z) * blend; L.sq += (sq - L.sq) * blend;
  L.ry = ry; // вращение — без сглаживания, чтобы вернуться ровно
  const b = L.base * sc;
  g.scale.set(b * (1 - L.sq * 0.4), b * (1 + L.sq + br), b * (1 - L.sq * 0.4));
  g.rotation.set(L.rx, L.ry, L.rz);
  g.position.set(0, L.y, L.z * (rig.radius || 0.5) * 2);
  return { pitch, k, e, ik, ie };
};