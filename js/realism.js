// Живые покровы и глаза поверх любой модели:
//  • шкура «перья» — настоящие 3D-перья по всему телу, лежат по телу назад и вниз, на брюхе светлее;
//  • шкура «мех» — мех из нескольких слоёв-волосков;
//  • глаза — радужка с волокнами, зрачок (круглый, щель или козий) и блик.
// Вдалеке перья и мех прячутся, чтобы игра не тормозила.
'use strict';

G.Realism = {
  list: [],
  LOD: 30,

  dress(rig, p) {
    if (!rig || !rig.group || !p || rig.drawn) return;
    rig.group.updateMatrixWorld(true);
    const L = (p.coat && p.coat.len != null) ? p.coat.len : 1;
    try { this.eyes(rig, p); } catch (e) { console.warn('eyes', e); }
    if (L <= 0) return;
    try {
      if (p.skin === 'feathers') this.feathers(rig, p, L);
      else if (p.skin === 'fur') this.fur(rig, p, L);
    } catch (e) { console.warn('coat', e); }
  },

  // ---------- общие помощники ----------
  skip(rig) {
    const s = new Set();
    rig.wings.forEach(w => w.traverse(o => s.add(o)));
    rig.fins.forEach(f => f.traverse(o => s.add(o)));
    return s;
  },
  coatMat(m) {
    const n = ((m && m.name) || '').toLowerCase();
    return !!m && !/eye|horn|dark|membrane|feather|claw|hoof|talon|tooth|teeth|fang|nail|beak|crystal|flame|glow|tongue|mouth|gum|lip|nose/.test(n) && !m.transparent;
  },
  // треугольники тела в пространстве модели: позиции, нормали, площадь, кость
  tris(rig, mesh) {
    const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, idx = g.index;
    const count = idx ? idx.count : P.count;
    const inv = new THREE.Matrix4().copy(rig.group.matrixWorld).invert();
    const M = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld), NM = new THREE.Matrix3().getNormalMatrix(M);
    const mats = Array.isArray(mesh.material) ? mesh.material : null;
    const okTri = (i) => {
      if (!mats) return this.coatMat(mesh.material);
      const gr = g.groups.find(q => i >= q.start && i < q.start + q.count);
      return gr ? this.coatMat(mats[gr.materialIndex]) : false;
    };
    const skinned = mesh.isSkinnedMesh, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const bt = skinned && (mesh.boneTransform ? (i, t) => { t.fromBufferAttribute(P, i); return mesh.boneTransform(i, t); } : mesh.applyBoneTransform ? (i, t) => { t.fromBufferAttribute(P, i); return mesh.applyBoneTransform(i, t); } : null);
    // площади считаем по позе покоя (быстро); выбранные треугольники модели со скелетом потом пересчитываем по костям
    const vtx = (i, out) => out.fromBufferAttribute(P, i).applyMatrix4(M);
    const skinVtx = (i, out) => { if (bt) bt(i, out); else out.fromBufferAttribute(P, i); return out.applyMatrix4(M); };
    const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (let t = 0; t + 2 < count; t += 3) {
      if (!okTri(t)) continue;
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      vtx(i0, a); vtx(i1, b); vtx(i2, c);
      e1.subVectors(b, a); e2.subVectors(c, a);
      const cr = new THREE.Vector3().crossVectors(e1, e2), area = cr.length() * 0.5;
      if (area < 1e-7) continue;
      let n0, n1, n2;
      if (N && !skinned) {
        n0 = new THREE.Vector3().fromBufferAttribute(N, i0).applyMatrix3(NM).normalize();
        n1 = new THREE.Vector3().fromBufferAttribute(N, i1).applyMatrix3(NM).normalize();
        n2 = new THREE.Vector3().fromBufferAttribute(N, i2).applyMatrix3(NM).normalize();
      } else { const fn = cr.clone().normalize(); if (M.determinant() < 0) fn.negate(); n0 = n1 = n2 = fn; }
      let bone = -1;
      if (skinned && SI && SW) { const gw = [SW.getX(i0), SW.getY(i0), SW.getZ(i0), SW.getW(i0)], gb = [SI.getX(i0), SI.getY(i0), SI.getZ(i0), SI.getW(i0)]; let best = -1; for (let k = 0; k < 4; k++) if (gw[k] > best) { best = gw[k]; bone = gb[k]; } }
      // крылья и плавники у моделей со скелетом уже в своих перьях
      if (bone >= 0 && mesh.skeleton && /wing|fin/.test(mesh.skeleton.bones[bone].name)) continue;
      out.push({ a: a.clone(), b: b.clone(), c: c.clone(), n0, n1, n2, area, bone, i0, i1, i2 });
    }
    // нормаль у модели со скелетом: поворачиваем исходную нормаль вершины так же, как её главная кость
    const BN = new THREE.Matrix4(), BN3 = new THREE.Matrix3();
    const skinN = (i, bone) => {
      const n = N ? new THREE.Vector3().fromBufferAttribute(N, i) : new THREE.Vector3(0, 1, 0);
      if (bone >= 0 && mesh.skeleton) {
        BN.multiplyMatrices(mesh.skeleton.bones[bone].matrixWorld, mesh.skeleton.boneInverses[bone]).multiply(mesh.bindMatrix).premultiply(inv);
        BN3.getNormalMatrix(BN); n.applyMatrix3(BN3);
      } else n.applyMatrix3(NM);
      return n.normalize();
    };
    const pose = bt ? (t) => {
      if (t.posed) return t;
      skinVtx(t.i0, t.a); skinVtx(t.i1, t.b); skinVtx(t.i2, t.c);
      t.n0 = skinN(t.i0, t.bone); t.n1 = skinN(t.i1, t.bone); t.n2 = skinN(t.i2, t.bone); t.posed = true; return t;
    } : (t) => t;
    return { list: out, M, pose };
  },
  pick(list, total, r) {
    let x = r() * total;
    for (const t of list) { x -= t.area; if (x <= 0) return t; }
    return list[list.length - 1];
  },
  sample(t, r) {
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    const p = new THREE.Vector3().addScaledVector(t.a, w).addScaledVector(t.b, u).addScaledVector(t.c, v);
    const n = new THREE.Vector3().addScaledVector(t.n0, w).addScaledVector(t.n1, u).addScaledVector(t.n2, v).normalize();
    return { p, n, u, v, w };
  },
  bodyMeshes(rig) {
    const skip = this.skip(rig), list = [];
    rig.bodyG.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || skip.has(o) || o.userData.coat) return;
      let vis = true; for (let q = o; q; q = q.parent) if (q.visible === false) vis = false;
      if (!vis) return;
      const mm = Array.isArray(o.material) ? o.material : [o.material];
      if (mm.some(m => this.coatMat(m))) list.push(o);
    });
    return list;
  },
  track(obj, rig) { obj.userData.coat = true; obj.frustumCulled = false; obj.castShadow = false; this.list.push({ obj, rig }); },

  // ---------- 3D-перья ----------
  featherGeo() {
    if (this._fg) return this._fg;
    const S = 4, W = 0.56, pos = [], uv = [], ind = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S;
      for (let c = -1; c <= 1; c++) {
        const y = -0.1 * t * t + (c === 0 ? 0.035 : -0.02 * t);
        pos.push(c * W * 0.5, y, t);
        uv.push((c + 1) / 2, 1 - t);
      }
    }
    for (let i = 0; i < S; i++) for (let c = 0; c < 2; c++) {
      const a = i * 3 + c, b = a + 1, d = a + 3, e = d + 1;
      ind.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(ind); g.computeVertexNormals();
    return (this._fg = g);
  },
  // покровное перо: округлое, со стержнем, светлой каймой на кончике и пухом у основания
  contourCard() {
    if (this._cc) return this._cc;
    const W = 128, H = 192, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), hgt = new Float32Array(W * H);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rag = []; for (let i = 0; i < 64; i++) rag.push(rnd());
    for (let y = 0; y < H; y++) {
      const v = 1 - y / H;                          // строка 0 — кончик (v = 1), низ — основание
      for (let x = 0; x < W; x++) {
        const u = (x + 0.5) / W * 2 - 1, s = Math.abs(u);
        // силуэт: узкое основание, широкая середина, круглый кончик
        const half = Math.sin(Math.min(1, v * 1.05) * Math.PI * 0.92) * (0.55 + 0.45 * Math.sqrt(Math.max(0, v)));
        const barb = v - s * 0.18, bi = Math.floor(barb * 46), bf = barb * 46 - bi;
        const edge = half * (0.94 + 0.06 * rag[(bi + (u < 0 ? 32 : 0)) & 63]);
        let a = s < edge ? 1 : 0;
        if (v > 0.985) a = 0;
        const shaft = Math.max(0, 1 - s * W / (2.4 + 1.2 * (1 - v)));
        const groove = 0.5 + 0.5 * Math.cos(bf * Math.PI * 2);
        const rim = Math.max(0, (Math.max(v, s / Math.max(0.01, edge) * v) - 0.78) / 0.22);   // светлая кайма у кончика
        const down = v < 0.22 ? (0.22 - v) / 0.22 : 0;                                     // пушистое основание
        let tone = 0.8 + 0.1 * groove - 0.12 * s * s + 0.18 * shaft + 0.22 * rim - 0.25 * down;
        if (down > 0 && rnd() < down * 0.55) a = 0;
        const c = Math.max(0, Math.min(255, tone * 235)), i4 = (y * W + x) * 4;
        img.data[i4] = img.data[i4 + 1] = img.data[i4 + 2] = c; img.data[i4 + 3] = a * 255;
        hgt[y * W + x] = groove * 0.4 + shaft * 1.2 + (1 - s) * 0.6;
      }
    }
    ctx.putImageData(img, 0, 0);
    const nc = document.createElement('canvas'); nc.width = W; nc.height = H; const nx = nc.getContext('2d'), ni = nx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const hx = hgt[y * W + Math.min(W - 1, x + 1)] - hgt[y * W + Math.max(0, x - 1)], hy = hgt[Math.min(H - 1, y + 1) * W + x] - hgt[Math.max(0, y - 1) * W + x];
      const ax = -hx * 1.4, ay = hy * 1.4, l = Math.hypot(ax, ay, 1), i4 = (y * W + x) * 4;
      ni.data[i4] = (ax / l * 0.5 + 0.5) * 255; ni.data[i4 + 1] = (ay / l * 0.5 + 0.5) * 255; ni.data[i4 + 2] = (1 / l * 0.5 + 0.5) * 255; ni.data[i4 + 3] = 255;
    }
    nx.putImageData(ni, 0, 0);
    const map = new THREE.CanvasTexture(cv), normal = new THREE.CanvasTexture(nc);
    map.encoding = THREE.sRGBEncoding; map.flipY = false; normal.flipY = false; map.anisotropy = normal.anisotropy = 4;
    return (this._cc = { map, normal });
  },
  featherMat(rig) {
    const card = this.contourCard();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: card ? card.map : null, normalMap: card ? card.normal : null, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.72, metalness: 0, name: 'coat__feather' });
    m.normalScale = new THREE.Vector2(0.6, 0.6);
    m.userData.baseEmissive = new THREE.Color(0); m.userData.baseEmissiveIntensity = 0; m.userData.baseOpacity = 1;
    rig.mats.push(m);
    return m;
  },
  feathers(rig, p, L) {
    const meshes = this.bodyMeshes(rig);
    if (!meshes.length) return;
    const r = G.rng((p.seed || 1) * 31 + 7);
    const H = rig.height || 1, len0 = G.clamp(H * 0.04, 0.022, 0.16) * G.clamp(L, 0.4, 2);   // smaller feathers, packed closer
    // глаза и ноздри не закрываем перьями
    const eyesAt = [], gi0 = new THREE.Matrix4().copy(rig.group.matrixWorld).invert();
    rig.group.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && /eye/i.test(o.material.name || '')) { o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(gi0, o.matrixWorld)); eyesAt.push(c); } });
    if (rig.bones && rig.bones.eye_l) [rig.bones.eye_l, rig.bones.eye_r].forEach(b => b && eyesAt.push(new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(gi0, b.matrixWorld))));
    const eyeR = Math.max(0.03, H * 0.045);
    const prim = new THREE.Color(p.colors.primary), sec = new THREE.Color(p.colors.secondary), pat = p.pattern && p.pattern.type !== 'none' && p.pattern.color != null ? new THREE.Color(p.pattern.color) : null;
    const flow = new THREE.Vector3(0, -0.35, -1).normalize();
    const geo = this.featherGeo(), mat = this.featherMat(rig);
    const all = meshes.map(m => ({ m, T: this.tris(rig, m) }));
    const totalArea = all.reduce((s, x) => s + x.T.list.reduce((q, t) => q + t.area, 0), 0);
    const cap = 11000, want = Math.min(cap, Math.ceil(totalArea / (len0 * len0 * 0.1)));
    const inv = new THREE.Matrix4(), F = new THREE.Matrix4(), col = new THREE.Color();
    const rx = new THREE.Vector3(), ux = new THREE.Vector3(), fx = new THREE.Vector3();
    for (const { m, T } of all) {
      const area = T.list.reduce((s, t) => s + t.area, 0);
      if (!area) continue;
      const n = Math.max(8, Math.round(want * area / totalArea));
      m.geometry.computeBoundingSphere();
      const mr = m.geometry.boundingSphere.radius * new THREE.Vector3().setFromMatrixScale(T.M).length() / Math.sqrt(3);
      const lenM = G.clamp(mr * 0.3, len0 * 0.4, len0);
      // перья группируем по костям (у модели со скелетом), иначе — одна стайка на деталь
      const groups = new Map();
      for (let i = 0; i < n; i++) {
        const t = T.pose(this.pick(T.list, area, r)), s = this.sample(t, r);
        if (eyesAt.some(e => e.distanceTo(s.p) < eyeR)) continue;
        let f = flow.clone().addScaledVector(s.n, -flow.dot(s.n));
        if (f.lengthSq() < 0.01) f.set(1, 0, 0).addScaledVector(s.n, -s.n.x);
        f.normalize().applyAxisAngle(s.n, (r() - 0.5) * 0.22);
        const tilt = 0.14 + r() * 0.12;
        fx.copy(f).multiplyScalar(Math.cos(tilt)).addScaledVector(s.n, Math.sin(tilt)).normalize();
        ux.copy(s.n).addScaledVector(fx, -s.n.dot(fx)).normalize();
        rx.crossVectors(ux, fx).normalize();
        const k = lenM * (0.85 + r() * 0.3);
        F.makeBasis(rx.multiplyScalar(k), ux.multiplyScalar(k), fx.multiplyScalar(k));
        F.setPosition(s.p.x + s.n.x * k * 0.04, s.p.y + s.n.y * k * 0.04, s.p.z + s.n.z * k * 0.04);
        // окрас: снизу и спереди светлее, на спине — узор, у каждого пера свой оттенок
        const belly = G.clamp((-s.n.y * 0.9 + s.n.z * 0.35 - 0.1) * 1.4, 0, 1);
        col.copy(prim).lerp(sec, belly * belly * (3 - 2 * belly) * 0.85);
        // узор пятнами по телу (не по случайным перьям), на спине заметнее
        if (pat) { const nz = G.noise2 ? G.noise2(s.p.x * 9 + s.p.y * 4, s.p.z * 9 - s.p.y * 3) : r(); if (nz > 0.58) col.lerp(pat, G.clamp((nz - 0.58) * 5, 0, 0.7) * (0.4 + 0.6 * Math.max(0, s.n.y))); }
        col.multiplyScalar(0.93 + r() * 0.12);
        const key = m.isSkinnedMesh ? t.bone : -1;
        (groups.get(key) || groups.set(key, []).get(key)).push({ F: F.clone(), c: col.clone() });
      }
      for (const [bi, items] of groups) {
        let host = m;
        if (m.isSkinnedMesh && bi >= 0 && m.skeleton) {
          host = m.skeleton.bones[bi];
          // на крошечных костях — к родителю, чтобы было меньше вызовов отрисовки
          while (items.length < 14 && host.parent && host.parent.isBone) host = host.parent;
        }
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        const gi = new THREE.Matrix4().copy(rig.group.matrixWorld).invert();
        const HM = new THREE.Matrix4().multiplyMatrices(gi, host.matrixWorld);
        inv.copy(HM).invert();
        items.forEach((it, i) => { im.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(inv, it.F)); im.setColorAt(i, it.c); });
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        host.add(im); this.track(im, rig);
      }
    }
  },

  // ---------- мех из слоёв ----------
  furMat(base, rig, L, scale, shell, total) {
    const m = new THREE.MeshStandardMaterial({ color: base.color ? base.color.clone() : new THREE.Color(1, 1, 1), map: base.map || null, roughness: 0.95, metalness: 0, name: 'coat__fur' });
    m.userData.baseEmissive = new THREE.Color(0); m.userData.baseEmissiveIntensity = 0; m.userData.baseOpacity = 1;
    m.userData.fur = { L: { value: L }, S: { value: scale }, sh: { value: shell == null ? -1 : (shell + 1) / total }, n: { value: total } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uFurL: m.userData.fur.L, uFurS: m.userData.fur.S, uSh: m.userData.fur.sh, uShN: m.userData.fur.n });
      sh.vertexShader = 'uniform float uFurL; uniform float uSh; uniform float uShN; varying vec3 vFurP; varying float vShell;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n  float shk = uSh >= 0.0 ? uSh : (float(gl_InstanceID) + 1.0) / uShN;\n  vShell = shk; vFurP = position;\n  transformed += objectNormal * uFurL * shk;');
      sh.fragmentShader = 'uniform float uFurS; varying vec3 vFurP; varying float vShell;\nfloat furH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' + sh.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\n  { vec3 q = vFurP * uFurS; vec3 c = floor(q); vec3 f = fract(q) - 0.5; float h = furH(c);\n    vec3 o = vec3(furH(c + 1.3), furH(c + 2.7), furH(c + 4.1)) - 0.5;\n    if (h < vShell * 0.9 || length(f - o * 0.4) > 0.55 * (1.0 - vShell * 0.85)) discard;\n    diffuseColor.rgb *= 0.55 + 0.5 * vShell; }');
    };
    m.customProgramCacheKey = () => 'fur' + (shell == null ? 'I' : 'S');
    rig.mats.push(m);
    return m;
  },
  fur(rig, p, L) {
    const meshes = this.bodyMeshes(rig);
    if (!meshes.length) return;
    const H = rig.height || 1, len = G.clamp(H * 0.028, 0.012, 0.09) * G.clamp(L, 0.3, 2.5), SH = 6;
    for (const m of meshes) {
      if (Array.isArray(m.material)) continue;
      const base = m.material;
      const gi = new THREE.Matrix4().copy(rig.group.matrixWorld).invert();
      const M = new THREE.Matrix4().multiplyMatrices(gi, m.matrixWorld), s = new THREE.Vector3().setFromMatrixScale(M);
      const avg = (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3 || 1;
      const Lloc = len / avg, dens = 260 * avg;          // длина и густота в координатах детали
      if (m.isSkinnedMesh) {
        for (let k = 0; k < SH; k++) {
          const sm = new THREE.SkinnedMesh(m.geometry, this.furMat(base, rig, Lloc, dens, k, SH));
          sm.bind(m.skeleton, m.bindMatrix); sm.bindMode = m.bindMode;
          m.parent.add(sm); sm.position.copy(m.position); sm.quaternion.copy(m.quaternion); sm.scale.copy(m.scale);
          this.track(sm, rig);
        }
      } else {
        const im = new THREE.InstancedMesh(m.geometry, this.furMat(base, rig, Lloc, dens, null, SH), SH);
        const I = new THREE.Matrix4(); for (let k = 0; k < SH; k++) im.setMatrixAt(k, I);
        m.add(im); this.track(im, rig);
      }
    }
  },

  // ---------- глаза ----------
  pupilFor(p) {
    const h = (p.parts3d && p.parts3d.head) || '';
    if (/feline|vulpine|leonine|saurian|serpent|crocodilian|wyvern|basilisk|bladehorn|horncrown|frilled|crested|plumecrest/.test(h)) return 'slit';
    if (/equine|cervine|kirin|porcine|sylvan/.test(h)) return 'goat';
    return 'round';
  },
  irisFor(p) {
    if (p.eye && p.eye.color != null) return new THREE.Color(p.eye.color);
    if (p.glow) return new THREE.Color(p.colors.secondary);
    if (p.element === 'fire') return new THREE.Color(0xff8a20);
    if (p.diet === 'carnivore') return new THREE.Color(0xd89a2a);
    return new THREE.Color(0x7a5230);
  },
  eyes(rig, p) {
    const PUP = { round: 0, slit: 1, goat: 2, none: 3 };
    const pupil = PUP[(p.eye && p.eye.pupil && p.eye.pupil !== 'auto') ? p.eye.pupil : this.pupilFor(p)] || 0;
    const iris = this.irisFor(p);
    const gi = new THREE.Matrix4().copy(rig.group.matrixWorld).invert();
    rig.group.traverse(o => {
      if (!o.isMesh || o.userData.coat) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      const ei = list.findIndex(m => m && /eye/i.test(m.name || ''));
      if (ei < 0) return;
      const g = o.geometry, P = g.attributes.position, idx = g.index;
      const M = new THREE.Matrix4().multiplyMatrices(gi, o.matrixWorld), Mi = new THREE.Matrix4().copy(M).invert();
      // вершины глаз, разбитые на левый и правый по стороне модели
      const verts = new Set();
      if (Array.isArray(o.material)) g.groups.filter(q => q.materialIndex === ei).forEach(q => { for (let i = q.start; i < q.start + q.count; i++) verts.add(idx ? idx.getX(i) : i); });
      else for (let i = 0; i < P.count; i++) verts.add(i);
      const sum = [new THREE.Vector3(), new THREE.Vector3()], cnt = [0, 0], v = new THREE.Vector3(), w = new THREE.Vector3();
      verts.forEach(i => { v.fromBufferAttribute(P, i); w.copy(v).applyMatrix4(M); const k = w.x < 0 ? 0 : 1; sum[k].add(v); cnt[k]++; });
      const C = sum.map((s, k) => cnt[k] ? s.multiplyScalar(1 / cnt[k]) : null);
      if (!C[0]) C[0] = C[1].clone(); if (!C[1]) C[1] = C[0].clone();
      const fwd = C.map((c, k) => {
        const wc = c.clone().applyMatrix4(M), side = cnt[k] ? (k ? 1 : -1) : (wc.x < 0 ? -1 : 1);
        const d = new THREE.Vector3(side * 0.62, 0.12, 0.78).normalize();
        return wc.clone().add(d).applyMatrix4(Mi).sub(c).normalize();
      });
      const up = C.map((c) => { const wc = c.clone().applyMatrix4(M); return wc.clone().add(new THREE.Vector3(0, 1, 0)).applyMatrix4(Mi).sub(c).normalize(); });
      const base = list[ei], m = base.clone();
      const U = { uEC0: { value: C[0] }, uEC1: { value: C[1] }, uEF0: { value: fwd[0] }, uEF1: { value: fwd[1] }, uEU0: { value: up[0] }, uEU1: { value: up[1] }, uIris: { value: iris }, uPup: { value: pupil }, uGlowE: { value: p.glow ? 1 : 0 } };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = 'varying vec3 vEyeP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEyeP = position;');
        sh.fragmentShader = 'varying vec3 vEyeP; uniform vec3 uEC0, uEC1, uEF0, uEF1, uEU0, uEU1, uIris; uniform int uPup; uniform float uGlowE;\nfloat eyeH(float x){ return fract(sin(x * 91.3) * 47453.1); }\n' +
          sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  float eyeCatch = 0.0;
  { bool L = distance(vEyeP, uEC0) < distance(vEyeP, uEC1);
    vec3 C = L ? uEC0 : uEC1, F = L ? uEF0 : uEF1, Up = L ? uEU0 : uEU1;
    vec3 d = normalize(vEyeP - C); vec3 R = normalize(cross(Up, F)); vec3 Uq = cross(F, R);
    float ang = acos(clamp(dot(d, F), -1.0, 1.0)) / 1.5708;   // 0 в центре, 1 на краю видимой части
    float x = dot(d, R), y = dot(d, Uq), th = atan(y, x);
    float rI = 0.78;
    vec3 col = vec3(0.04, 0.035, 0.03);
    if (ang < rI) {
      float rr = ang / rI;
      float fib = 0.75 + 0.35 * eyeH(floor(th * 9.0)) * (0.6 + 0.4 * sin(th * 60.0 + rr * 8.0));
      col = uIris * fib * mix(1.15, 0.55, smoothstep(0.65, 1.0, rr));
      col = mix(col, uIris * 1.4, 0.25 * (1.0 - smoothstep(0.0, 0.5, rr)));
      float px = x / max(0.001, sin(ang * 1.5708)) * rr, py = y / max(0.001, sin(ang * 1.5708)) * rr;
      bool pup = uPup == 0 ? rr < 0.36 : uPup == 1 ? (px * px) / 0.012 + (py * py) / 0.5 < 1.0 : uPup == 2 ? pow(abs(px) / 0.5, 4.0) + pow(abs(py) / 0.16, 4.0) < 1.0 : false;
      if (pup) col = vec3(0.01);
    }
    vec3 cd = normalize(F + Up * 0.32 - R * 0.22);
    eyeCatch = smoothstep(0.985, 0.996, dot(d, cd));
    diffuseColor.rgb = col; }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(eyeCatch) * 1.6 + (uGlowE > 0.5 ? diffuseColor.rgb * 1.2 : vec3(0.0));')
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = 0.12;');
      };
      m.customProgramCacheKey = () => 'eyeR';
      m.color = new THREE.Color(1, 1, 1);
      m.userData.baseEmissive = m.emissive ? m.emissive.clone() : new THREE.Color(0);
      m.userData.baseEmissiveIntensity = m.emissiveIntensity || 0;
      m.userData.baseOpacity = m.opacity;
      rig.mats.push(m);
      if (Array.isArray(o.material)) { const arr = o.material.slice(); arr[ei] = m; o.material = arr; } else o.material = m;
    });
  },

  // каждый кадр: перья и мех видны только рядом с камерой
  update(cam) {
    if (!cam || !this.list.length) return;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, R2 = this.LOD * this.LOD;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i], g = e.rig.group;
      if (!g.parent) { if ((e.gone = (e.gone || 0) + 1) > 120) this.list.splice(i, 1); continue; }
      e.gone = 0;
      const m = g.matrixWorld.elements, dx = m[12] - cx, dy = m[13] - cy, dz = m[14] - cz;
      e.obj.visible = dx * dx + dy * dy + dz * dz < R2 * Math.max(1, (e.rig.height || 1) * 0.7);
    }
  },
};

// любая собранная модель получает покров и глаза
(function () {
  const orig = G.buildModel;
  G.buildModel = function (p) {
    const rig = orig.apply(this, arguments);
    if (rig && !rig.drawn && p && !(p.drawing)) G.Realism.dress(rig, p);
    return rig;
  };
})();
