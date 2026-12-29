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
    if (onStatus) onStatus('Загружаю модели существ…');
    const npcs = await get('assets/npcs.glb');
    if (npcs) this.indexNpcs(npcs.scene);
    if (onStatus) onStatus('Загружаю карту…');
    const map = await get('assets/map.glb');
    if (map) { this.map = map.scene; this.mapReady = true; }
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
      (this.bySlot[m[1]] = this.bySlot[m[1]] || []).push(part);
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
        let s = r() * 0.8;
        if (x.species.indexOf(p.species) >= 0) s += 5;
        x.tags.forEach(t => { if (tags.has(t)) s += 1; });
        if (s > bs) { bs = s; best = x.id; }
      }
      return best;
    };
    const P = p.parts;
    return {
      npc: this.npcReady ? pick('npc', true) : null,
      body: pick('body_' + p.body),
      head: pick('head', true),
      ears: P.ears !== 'none' ? pick('ears', true) : null,
      horns: P.horns !== 'none' ? pick('horns', true) : null,
      tail: P.tail !== 'none' ? pick('tail', true) : null,
      wings: P.wings ? pick('wings', true) : null,
      leg: pick('leg', true), arm: pick('arm', true), fin: pick('fin', true),
    };
  },
};

// Перекраска материалов модели под паспорт (цвета, текстура кожи, свечение).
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
      m.map = sk.map; m.normalMap = sk.normalMap; if (sk.normalScale) m.normalScale = sk.normalScale.clone();
      if (role === 'primary') { m.roughness = sk.roughness; m.metalness = sk.metalness; }
    }
    if (role === 'primary' && m.color) { m.color.multiply(new THREE.Color(p.colors.primary).convertSRGBToLinear()); G.applyPattern(m, p); }
    if (role === 'secondary' && m.color) {
      // перепонка крыла: темнее и ближе к основному цвету, а не яркая пластина
      const sc = new THREE.Color(p.colors.secondary);
      if (n.indexOf('membrane') >= 0) { sc.lerp(new THREE.Color(p.colors.primary), 0.55).multiplyScalar(0.6); m.side = THREE.DoubleSide; }
      m.color.multiply(sc.convertSRGBToLinear());
    }
    if (m.emissive) {
      if (role === 'eye' && p.glow) { m.emissive = new THREE.Color(p.colors.secondary); m.emissiveIntensity = 1.5; }
      else if (p.glow && role === 'secondary') { m.emissive = new THREE.Color(p.colors.secondary); m.emissiveIntensity = 0.6; }
      else if (p.element === 'fire' && role !== 'eye') { m.emissive = new THREE.Color(0xff5a10); m.emissiveIntensity = role === 'secondary' ? 0.7 : 0.05; }
      else if (p.element === 'shadow') { m.emissive = new THREE.Color(0x2a1050); m.emissiveIntensity = 0.5; }
    }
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
    const hs = socks(h);
    const ears = get('ears', sel.ears);
    if (ears && hs.ears) { const piv = at(h, hs.ears); piv.add(cloneOf(ears)); piv.userData.side = 1; piv.userData.type = p.parts.ears; rig.ears.push(piv); }
    const horns = get('horns', sel.horns);
    if (horns && hs.horns) { const hj = at(h, hs.horns); hj.add(cloneOf(horns)); rig.hornJ = [hj]; }
    const fangs = get('fangs', sel.fangs);
    if (fangs && hs.mouth) { const fj = at(h, hs.mouth); fj.add(cloneOf(fangs)); rig.fangJ = [fj]; }
  }
  // ноги, руки, плавники
  const leg = get('leg', sel.leg), arm = get('arm', sel.arm), fin = get('fin', sel.fin);
  Object.keys(bs).filter(k => /^leg_\d+$/.test(k)).sort().forEach((k) => {
    if (!leg) return;
    const piv = at(body, bs[k]); piv.add(cloneOf(leg));
    const n = +k.split('_')[1];
    if (p.body === 'insect') rig.legs.push({ pivot: piv, phase: ((n % 2) ^ (Math.floor(n / 2) % 2)) ? Math.PI : 0, insect: true });
    else if (p.body === 'fish') rig.legs.push({ pivot: piv, phase: n, tentacle: true });
    else rig.legs.push({ pivot: piv, phase: [0, Math.PI, Math.PI, 0][n] || 0 });
  });
  ['arm_0', 'arm_1'].forEach((k, i) => { if (arm && bs[k]) { const piv = at(body, bs[k]); piv.add(cloneOf(arm)); if (i) piv.scale.x = -1; rig.arms.push({ pivot: piv, phase: i ? 0 : Math.PI, side: i ? 1 : -1 }); } });
  ['fin_0', 'fin_1'].forEach((k, i) => { if (fin && bs[k]) { const piv = at(body, bs[k]); piv.add(cloneOf(fin)); if (i) piv.scale.x = -1; piv.userData.side = i ? 1 : -1; rig.fins.push(piv); } });
  const mane = get('mane', sel.mane);
  if (mane && bs.neck) { const mj = at(body, bs.neck); mj.add(cloneOf(mane)); rig.maneJ = [mj]; }
  const backP = get('back', sel.back);
  if (backP && bs.back) { const bj = at(body, bs.back); bj.add(cloneOf(backP)); rig.backJ = [bj]; }
  // эти части прорастают с возрастом
  rig.growFeatures = [].concat((rig.hornJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.horns, name: 'рога' })), (rig.fangJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.fangs, name: 'клыки' })),
    (rig.maneJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.mane, name: 'грива' })), (rig.backJ || []).map(o => ({ obj: o, at: G.FEATURE_AT.back, name: 'шипы на спине' })));
  const tail = get('tail', sel.tail);
  if (tail && bs.tail) { const piv = at(body, bs.tail); piv.add(cloneOf(tail)); rig.tails.push(piv); }
  const wings = get('wings', sel.wings);
  if (wings && bs.wings) {
    [-1, 1].forEach(s => { const piv = at(body, bs.wings); const w = cloneOf(wings); if (s < 0) w.scale.x = -1; piv.add(w); piv.userData.side = s; rig.wings.push(piv); });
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
  const ownWings = !!bones.wing_l_0 || src.id === 'butterfly';
  if (p.parts.wings && !ownWings && socks.wings && sel.wings) {
    // размах крыльев ≈ 2.2 длины тела (как у летающих животных)
    group.updateMatrixWorld(true);
    const bb = new THREE.Box3(); inst.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const bodyLen = Math.max(0.2, bb.getSize(new THREE.Vector3()).z);
    [-1, 1].forEach(sd => { const w = partClone('wings', sel.wings); if (!w) return; const wx = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3()).x || 1; w.scale.setScalar(G.clamp(1.1 * bodyLen / wx, 0.4, 4)); const m = mount(socks.wings); const piv = new THREE.Group(); m.add(piv); if (sd < 0) w.scale.x *= -1; piv.add(w); piv.userData.side = sd; rig.wings.push(piv); });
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
// Приставные крылья (детали): в покое сложены вдоль тела, в полёте — взмахи с быстрым ударом вниз.
G.animBoltWing = function (w, s, t, dt, body) {
  const sd = w.userData.side, st = w.userData.ws || (w.userData.ws = { fo: 1, fp: Math.random(), bs: w.scale.x });
  w.rotation.order = 'YZX';
  const flying = s.air || s.glide || s.fly;
  const open = flying || s.act === 'cast' || s.act === 'roar' || s.act === 'takeoff';
  st.fo = G.damp(st.fo, open ? 0 : 1, 5, dt);
  const fo = st.fo;
  let flap = 0, sweep = 0;
  if (body === 'insect') {
    flap = flying ? Math.sin(t * 38) * 0.6 : Math.sin(t * 1.1) * 0.08;
    w.rotation.z = sd * flap * (1 - fo * 0.5); w.rotation.y = sd * 1.25 * fo; w.scale.x = st.bs;
    return;
  }
  if (flying && !s.glide) {
    st.fp = (st.fp + dt * (s.fly && (s.vy || 0) < 1 ? 2.6 : 3.8)) % 1;
    const u = st.fp, down = 0.42;
    flap = (u < down ? 1 - 2 * G.smooth01(u / down) : -1 + 2 * G.smooth01((u - down) / (1 - down))) * 0.85;
    sweep = u >= down ? Math.sin((u - down) / (1 - down) * Math.PI) * 0.35 : 0;
  } else if (s.glide) flap = 0.05 + Math.sin(t * 2.2) * 0.04;
  else if (open) flap = 0.35 + Math.sin(t * 9) * 0.12;
  const breathe = Math.sin(t * 1.6) * 0.02;
  w.rotation.z = sd * (flap * (1 - fo) + (-0.22 + breathe) * fo);
  w.rotation.y = sd * (1.4 * fo + sweep * (1 - fo));
  w.scale.x = st.bs * (1 - 0.42 * fo);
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
  st.jaw = G.damp(st.jaw || 0, jaw, 18, dt);
  pose(B.jaw, st.jaw, 0, 0);
  // ---------- уши: настроение, инерция, подёргивание
  if (B.ear_l) {
    const back = s.pose === 'shy' ? -0.6 : s.pose === 'angry' || s.act === 'roar' ? -0.45 : s.sleep ? -0.4 : 0.05;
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
  if (B.wing_l_0) {
    const flying = s.air || s.glide || s.fly;
    const open = flying || s.act === 'cast' || s.act === 'roar' || s.act === 'takeoff';
    st.fold = G.damp(st.fold === undefined ? 1 : st.fold, open ? 0 : 1, 6, dt);
    const fo = st.fold;
    let w0 = 0, w1 = 0, w2 = 0, fold1 = 0;
    if (flying && !s.glide) {
      const fq = s.fly && (s.vy || 0) < 1 ? 3.2 : 4.6;
      st.fp = ((st.fp || 0) + dt * fq) % 1;
      const u = st.fp, down = 0.42;
      const ang = u < down ? 1 - 2 * G.smooth01(u / down) : -1 + 2 * G.smooth01((u - down) / (1 - down));
      const lag = (o) => { const uu = (u - o + 1) % 1; return uu < down ? 1 - 2 * G.smooth01(uu / down) : -1 + 2 * G.smooth01((uu - down) / (1 - down)); };
      w0 = ang * 0.75; w1 = lag(0.07) * 0.35; w2 = lag(0.14) * 0.3;
      fold1 = u >= down ? Math.sin((u - down) / (1 - down) * Math.PI) * 0.55 : 0;
      rig.bodyG.position.y += -ang * legL * 0.06;
    } else if (s.glide) { w0 = 0.08 + Math.sin(t * 2.2) * 0.05; w1 = -0.05; w2 = -0.12; }
    else if (open) { w0 = 0.3 + Math.sin(t * 9) * 0.15 * ae; }
    const shake = s.idle === 'shake' ? Math.sin(t * 40) * 0.2 * ie : 0;
    ['l', 'r'].forEach(sd => {
      const sg = sd === 'r' ? 1 : -1;
      pose(B['wing_' + sd + '_0'], 0, sg * 1.25 * fo, sg * ((w0 + shake) * (1 - fo) - 0.35 * fo));
      pose(B['wing_' + sd + '_1'], 0, sg * (0.9 * fo + fold1 * (1 - fo)), sg * w1 * (1 - fo));
      pose(B['wing_' + sd + '_2'], 0, sg * (0.7 * fo + fold1 * 0.6 * (1 - fo)), sg * w2 * (1 - fo));
    });
  }
  // ---------- насекомые, водные, змеи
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