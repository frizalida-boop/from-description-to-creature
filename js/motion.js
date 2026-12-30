// Живые движения модели игрока (сборной из частей): в полёте лапы поджаты, при зависании — машет на месте,
// перед посадкой вытягивает лапы вперёд, хвост гнётся волной и отстаёт на поворотах.
// NPC со скелетом это не трогает.
'use strict';

G.Motion = {
  BUCKETS: 24,
  _q: new THREE.Quaternion(), _q2: new THREE.Quaternion(), _m: new THREE.Matrix4(), _v: new THREE.Vector3(),

  post(rig, s, dt) {
    if (rig.skinned || rig.drawn || !rig.bodyG) return;
    const st = rig.mo || (rig.mo = { air: 0, lnd: 0, hov: 0, legS: null, tails: null });
    const fly = !!s.fly, hover = fly && !!s.hover, landing = fly ? (s.landing || 0) : 0;
    const k = (to, v, r) => v + (to - v) * (1 - Math.exp(-r * dt));
    st.air = k(fly ? 1 : 0, st.air, fly ? 7 : 9);
    st.hov = k(hover ? 1 : 0, st.hov, 4);
    st.lnd = k(landing > 0.2 ? 1 : 0, st.lnd, 5);
    const t = s.time || 0, A = st.air, hov = st.hov, lnd = st.lnd;
    // зависание по типу крыльев: птицы — как ястреб (тело приподнято, мощные взмахи, хвост веером),
    // перепончатые — как дракон (тяжёлые медленные удары, тело ходит вверх-вниз)
    const wk = rig.wings[0] && rig.wings[0].userData.wb ? rig.wings[0].userData.wb.kind : 'bird';
    const heavy = wk !== 'bird'; st.heavy = heavy;
    const ws = G.wingState(rig);
    const beat = ws && ws.fp != null ? Math.cos(ws.fp * Math.PI * 2) : Math.sin(t * 6);
    // ---------- лапы
    if (!st.legS) {
      st.legS = rig.legs.map(L => L.pivot.scale.y);
      const zs = rig.legs.map(L => L.pivot.parent.position.z);
      st.zMid = zs.length ? (Math.max(...zs) + Math.min(...zs)) / 2 : 0;
      st.wingLimb = new Set(rig.wings.map(w => w.parent));
    }
    if (A > 0.002) {
      rig.legs.forEach((L, i) => {
        if (L.insect || L.tentacle || st.wingLimb.has(L.pivot)) return;
        const front = L.pivot.parent.position.z > st.zMid && rig.body !== 'biped';
        // быстрый полёт: лапы прижаты назад вдоль тела; зависание: свисают и покачиваются; посадка: тянутся вперёд
        const tuck = front ? 1.15 : 1.35;
        // зависание: передние подобраны к груди, задние под брюхом, чуть вздрагивают от взмаха
        // тело почти вертикально: передние прижаты к груди, задние свисают вниз
        const dangle = (front ? 1.25 : 0.95) + beat * 0.05 + Math.sin(t * 1.3 + L.phase) * 0.04;
        const reach = front ? -0.8 : -0.4;
        let tg = tuck * (1 - hov) + dangle * hov;
        tg = tg * (1 - lnd) + reach * lnd;
        L.pivot.rotation.x = L.pivot.rotation.x * (1 - A) + tg * A;
        const sq = 1 - 0.2 * A * (1 - hov) * (1 - lnd);
        L.pivot.scale.y = st.legS[i] * sq;
      });
      for (const a of rig.arms) if (!st.wingLimb.has(a.pivot)) a.pivot.rotation.x = a.pivot.rotation.x * (1 - A) + (0.9 * (1 - lnd) - 0.5 * lnd) * A;
    } else if (st.legS) rig.legs.forEach((L, i) => { L.pivot.scale.y = st.legS[i]; });
    // ---------- суставы ног: колено и голеностоп
    this.joints(rig, s, dt, st, A, hov, lnd);
    // ---------- тело: при зависании и посадке почти вертикально, покачивается в такт взмахам
    const g = rig.scaleG;
    g.rotation.x += (-0.95 * hov * (1 - lnd) - 0.55 * lnd) * A + beat * 0.03 * hov * A;
    g.position.y += beat * (heavy ? 0.08 : 0.03) * (rig.height || 1) * hov * A;
    // ---------- хвост
    if (rig.body !== 'fish') this.tail(rig, s, dt, st);
  },

  tail(rig, s, dt, st) {
    if (!rig.tails.length) return;
    if (!st.tails) st.tails = rig.tails.map(tg => this.prepTail(rig, tg));
    const t = s.time || 0, mv = s.move || 0, fly = !!s.fly, turn = G.clamp(s.turn || 0, -3, 3);
    const a = s.axes || {}, play = Math.max(0, a.playfulness || 0);
    rig.tails.forEach((tg, i) => {
      const T = st.tails[i];
      // целевой изгиб: отстаёт при повороте (наружу), в шаге ходит в такт, в полёте — руль и плавная волна
      let yaw = -turn * (fly ? 0.32 : 0.22);
      let pitch = 0;
      let wave = fly ? 0.07 : 0.06 + mv * 0.14 + play * 0.08 + (s.happy ? 0.1 : 0);
      const wf = fly ? (s.hover ? 1.1 : 2.2) : 1.6 + mv * 5 + play * 3;
      if (fly) pitch += (s.hover ? -0.9 : -0.05) + G.clamp(-(s.vy || 0) * 0.02, -0.15, 0.15);
      if (fly && s.hover) wave = 0.12;   // хвост свисает и медленно закручивается
      else {
        // на земле хвост свисает вниз дугой, как у кошки или собаки; в радости и на бегу приподнимается
        const up = Math.min(0.5, (s.happy ? 0.35 : 0) + play * 0.15 + mv * 0.25);
        pitch += -0.6 + up + G.clamp((s.vy || 0) * -0.01, -0.2, 0.2);
      }
      // пружина: хвост догоняет цель с запаздыванием и лёгким перехлёстом
      const kk = 38, cc = 7.5;
      T.vy += (kk * (yaw - T.y) - cc * T.vy) * dt; T.y += T.vy * dt;
      T.vp += (kk * (pitch - T.p) - cc * T.vp) * dt; T.p += T.vp * dt;
      T.ph += dt * wf;
      // основание поворачивает шарнир (поверх стиля виляния), остальное — изгиб по длине
      tg.rotation.y = tg.rotation.y * (fly ? 0.25 : 0.55) + T.y * 0.4;
      tg.rotation.x += T.p * 0.5;
      // птица в зависании раскрывает хвост веером
      if (T.sx == null) T.sx = tg.scale.x;
      T.fan = (T.fan || 0) + ((fly && s.hover && !st.heavy ? 1 : 0) - (T.fan || 0)) * Math.min(1, dt * 5);
      tg.scale.x = T.sx * (1 + 0.3 * T.fan);
      if (T.ok && this.near(rig)) this.bend(T, T.y * 0.9, T.p * (fly ? 0.6 : 0.9), wave, T.ph);
    });
  },
  // Нога из одной детали гнётся в двух местах: колено (~45% длины) и голеностоп (~80%).
  // Положительный угол уводит нижнюю часть назад, как поворот всей ноги.
  joints(rig, s, dt, st, A, hov, lnd) {
    if (!rig.legs.length || rig.body === 'fish' || rig.body === 'insect') return;
    if (!st.jl) st.jl = rig.legs.map(L => (L.insect || L.tentacle || st.wingLimb.has(L.pivot)) ? null : this.prepLeg(rig, L));
    const SM = G.STYLE_MOD[s.style] || {}, ph = (s.phase || 0) * (SM.freq || 1), mv = G.clamp(s.move || 0, 0, 1.5);
    const biped = rig.body === 'biped', t = s.time || 0, near = this.near(rig);
    const crouch = (s.crouch ? 1 : 0) + (s.sleep ? 1.2 : 0) + (s.pose === 'shy' ? 0.4 : 0);
    const jump = !s.fly && s.air ? 1 : 0;
    rig.legs.forEach((L, i) => {
      const J = st.jl[i]; if (!J || !J.ok) return;
      const front = !biped && L.pivot.parent.position.z > st.zMid;
      // шаг: на выносе вперёд колено сгибается и лапа поднимается, на опоре нога почти прямая
      const c = Math.cos(ph + L.phase), lift = Math.max(0, -c) * Math.min(1, mv * 1.4), plant = Math.max(0, c) * Math.min(1, mv);
      let k, a;
      if (biped) { k = 0.06 + 1.0 * lift + 0.12 * plant; a = -0.06 - 0.45 * lift; }
      else if (front) { k = 0.04 + 1.05 * lift + 0.08 * plant; a = 0.55 * lift; }
      else { k = 0.22 + 0.75 * lift + 0.1 * plant; a = -0.34 - 0.55 * lift; }
      k += Math.sin(t * 1.7 + i) * 0.015 * (1 - Math.min(1, mv));          // переминается на месте
      // присел, лёг, прыжок
      k += crouch * (front ? 0.45 : 0.6); a -= crouch * (front ? 0.3 : 0.55);
      k += jump * (front ? 0.9 : 0.6); a += jump * (front ? 0.4 : -0.2);
      // полёт: передние подогнуты под грудь, задние вытянуты назад; зависание — свисают с мягким сгибом; посадка — выпрямлены
      if (A > 0.002) {
        const fk = front ? 1.6 : biped ? 0.5 : 0.35, fa = front ? 0.65 : 0.55;
        const hk = front ? 1.35 : 0.5, ha = front ? 0.4 : -0.25;
        const rk = 0.25, ra = -0.3;
        const ak = (fk * (1 - hov) + hk * hov) * (1 - lnd) + rk * lnd, aa = (fa * (1 - hov) + ha * hov) * (1 - lnd) + ra * lnd;
        k = k * (1 - A) + ak * A; a = a * (1 - A) + aa * A;
      }
      const r = 1 - Math.exp(-14 * dt);
      J.k += (k - J.k) * r; J.a += (a - J.a) * r;
      if (near) this.bendLeg(J);
    });
  },
  prepLeg(rig, L) {
    const J = { k: 0, a: 0, ok: false, meshes: [] }, lg = L.pivot;
    rig.group.updateMatrixWorld(true);
    const Pinv = new THREE.Matrix4().copy(lg.matrixWorld).invert(), v = new THREE.Vector3();
    const meshes = [];
    lg.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.coat && o.visible && o.geometry && o.geometry.attributes.position) meshes.push(o); });
    if (!meshes.length) return J;
    // нога идёт вниз от шарнира: длина по оси −y пространства шарнира
    let top = -1e9, bot = 1e9;
    const data = meshes.map(m => { const M = new THREE.Matrix4().multiplyMatrices(Pinv, m.matrixWorld), P = m.geometry.attributes.position;
      for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i).applyMatrix4(M); top = Math.max(top, v.y); bot = Math.min(bot, v.y); }
      return { m, M }; });
    const len = top - bot; if (len < 1e-3) return J;
    const B = this.BUCKETS, uOf = (y) => G.clamp((top - y) / len, 0, 1);
    // центры сечений у колена и голеностопа
    const ctr = (u0) => { const c = new THREE.Vector3(); let n = 0; for (const d of data) { const P = d.m.geometry.attributes.position; for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i).applyMatrix4(d.M); if (Math.abs(uOf(v.y) - u0) < 0.06) { c.add(v); n++; } } } return n ? c.divideScalar(n) : new THREE.Vector3(0, top - u0 * len, 0); };
    J.knee = ctr(0.45); J.ankle = ctr(0.8); J.knee.x = J.ankle.x = 0;
    J.ax = new THREE.Vector3(1, 0, 0);
    for (const d of data) {
      const m = d.m, g0 = m.geometry, g = g0.clone();
      rig.group.traverse(o => { if (o.geometry === g0) o.geometry = g; });
      const P = g.attributes.position, N = g.attributes.normal;
      const p0 = Float32Array.from(P.array), n0 = N ? Float32Array.from(N.array) : null, bk = new Uint8Array(P.count);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(d.M); bk[i] = Math.round(uOf(v.y) * (B - 1)); }
      const ims = [];
      m.children.forEach(c => {
        if (!c.isInstancedMesh || c.geometry === g) return;
        const base = [], b = new Uint8Array(c.count), tmp = new THREE.Matrix4();
        for (let i = 0; i < c.count; i++) { c.getMatrixAt(i, tmp); base.push(tmp.clone()); v.setFromMatrixPosition(tmp).applyMatrix4(d.M); b[i] = Math.round(uOf(v.y) * (B - 1)); }
        ims.push({ im: c, base, b });
      });
      J.meshes.push({ m, g, M: d.M, Mi: new THREE.Matrix4().copy(d.M).invert(), p0, n0, bk, ims, mats: Array.from({ length: B }, () => new THREE.Matrix4()) });
    }
    J.ok = true; J.pk = J.pa = 1e9;
    return J;
  },
  bendLeg(J) {
    if (Math.abs(J.k - J.pk) < 0.004 && Math.abs(J.a - J.pa) < 0.004) return;
    J.pk = J.k; J.pa = J.a;
    const B = this.BUCKETS, R = this._m, K = this._K || (this._K = new THREE.Matrix4()), Aq = this._A || (this._A = new THREE.Matrix4()), T1 = this._T1 || (this._T1 = new THREE.Matrix4());
    const sm = (x, a, b) => { const q = G.clamp((x - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
    const rotAbout = (out, p, ang) => { out.makeTranslation(-p.x, -p.y, -p.z); T1.makeRotationX(ang).multiply(out); out.makeTranslation(p.x, p.y, p.z).multiply(T1); return out; };
    const mats = this._lm || (this._lm = Array.from({ length: B }, () => new THREE.Matrix4()));
    for (let b = 0; b < B; b++) {
      const u = b / (B - 1);
      rotAbout(K, J.knee, J.k * sm(u, 0.38, 0.52)); rotAbout(Aq, J.ankle, J.a * sm(u, 0.74, 0.86));
      mats[b].multiplyMatrices(K, Aq);
    }
    for (const D of J.meshes) {
      for (let b = 0; b < B; b++) D.mats[b].multiplyMatrices(D.Mi, mats[b]).multiply(D.M);
      const P = D.g.attributes.position, Ar = P.array, N = D.g.attributes.normal, NA = N && N.array, p0 = D.p0, n0 = D.n0;
      for (let i = 0, j = 0; i < P.count; i++, j += 3) {
        const e = D.mats[D.bk[i]].elements, x = p0[j], y = p0[j + 1], z = p0[j + 2];
        Ar[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; Ar[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; Ar[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (NA) { const nx = n0[j], ny = n0[j + 1], nz = n0[j + 2]; NA[j] = e[0] * nx + e[4] * ny + e[8] * nz; NA[j + 1] = e[1] * nx + e[5] * ny + e[9] * nz; NA[j + 2] = e[2] * nx + e[6] * ny + e[10] * nz; }
      }
      P.needsUpdate = true; if (N) N.needsUpdate = true;
      D.g.computeBoundingSphere();
      for (const I of D.ims) { for (let i = 0; i < I.base.length; i++) { R.multiplyMatrices(D.mats[I.b[i]], I.base[i]); I.im.setMatrixAt(i, R); } I.im.instanceMatrix.needsUpdate = true; }
    }
  },

  near(rig) {
    const cam = G.game && G.game.camera; if (!cam) return true;
    rig.group.getWorldPosition(this._v);
    return this._v.distanceToSquared(cam.position) < 45 * 45;
  },

  prepTail(rig, tg) {
    const T = { y: 0, vy: 0, p: 0, vp: 0, ph: Math.random() * 6, ok: false, meshes: [] };
    rig.group.updateMatrixWorld(true);
    const Pinv = new THREE.Matrix4().copy(tg.matrixWorld).invert();
    const meshes = [];
    tg.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.coat && o.geometry && o.geometry.attributes.position) meshes.push(o); });
    if (!meshes.length) return T;
    // ось хвоста — от шарнира к дальнему концу
    const axis = new THREE.Vector3(), v = new THREE.Vector3();
    let total = 0;
    const data = meshes.map(m => {
      const M = new THREE.Matrix4().multiplyMatrices(Pinv, m.matrixWorld);
      const P = m.geometry.attributes.position;
      for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(M); const l = v.length(); axis.addScaledVector(v, l); total += l; }
      return { m, M };
    });
    if (axis.lengthSq() < 1e-8) return T;
    axis.normalize();
    // «вверх» хвоста — вверх тела, переведённый в пространство шарнира
    const qb = new THREE.Quaternion(), qp = new THREE.Quaternion();
    rig.scaleG.getWorldQuaternion(qb); tg.getWorldQuaternion(qp);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(qb).applyQuaternion(qp.invert());
    const side = new THREE.Vector3().crossVectors(axis, up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up2 = new THREE.Vector3().crossVectors(side, axis).normalize();
    let L = 0.01;
    for (const d of data) { const P = d.m.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(d.M); L = Math.max(L, v.dot(axis)); } }
    for (const d of data) {
      const m = d.m, g0 = m.geometry, g = g0.clone();
      // своя копия формы: части общие для всех существ; мех-оболочки переводим на копию
      rig.group.traverse(o => { if (o.geometry === g0) o.geometry = g; });
      const P = g.attributes.position, N = g.attributes.normal;
      const p0 = Float32Array.from(P.array), n0 = N ? Float32Array.from(N.array) : null;
      const bk = new Uint8Array(P.count);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(d.M); bk[i] = Math.round(G.clamp(v.dot(axis) / L, 0, 1) * (this.BUCKETS - 1)); }
      // перья на хвосте гнутся вместе с ним
      const ims = [];
      m.children.forEach(c => {
        if (!c.isInstancedMesh || c.geometry === g) return;
        const base = [], b = new Uint8Array(c.count), tmp = new THREE.Matrix4();
        for (let i = 0; i < c.count; i++) { c.getMatrixAt(i, tmp); base.push(tmp.clone()); v.setFromMatrixPosition(tmp).applyMatrix4(d.M); b[i] = Math.round(G.clamp(v.dot(axis) / L, 0, 1) * (this.BUCKETS - 1)); }
        ims.push({ im: c, base, b });
      });
      T.meshes.push({ m, g, M: d.M, Mi: new THREE.Matrix4().copy(d.M).invert(), p0, n0, bk, ims, mats: Array.from({ length: this.BUCKETS }, () => new THREE.Matrix4()) });
    }
    T.axis = axis; T.side = side; T.up = up2; T.ok = true;
    return T;
  },

  bend(T, yaw, pitch, wave, ph) {
    const B = this.BUCKETS, q = this._q, q2 = this._q2, R = this._m;
    for (const D of T.meshes) {
      for (let b = 0; b < B; b++) {
        const u = b / (B - 1), uu = u * u;
        const yA = yaw * uu + Math.sin(ph - u * 2.6) * wave * u;
        const pA = pitch * uu + Math.sin(ph * 0.7 - u * 2.2 + 1.3) * wave * 0.35 * u;
        q.setFromAxisAngle(T.up, yA); q2.setFromAxisAngle(T.side, pA); q.multiply(q2);
        R.makeRotationFromQuaternion(q);
        D.mats[b].multiplyMatrices(D.Mi, R).multiply(D.M);
      }
      const P = D.g.attributes.position, A = P.array, N = D.g.attributes.normal, NA = N && N.array, p0 = D.p0, n0 = D.n0;
      for (let i = 0, j = 0; i < P.count; i++, j += 3) {
        const e = D.mats[D.bk[i]].elements, x = p0[j], y = p0[j + 1], z = p0[j + 2];
        A[j] = e[0] * x + e[4] * y + e[8] * z + e[12];
        A[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        A[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (NA) {
          const nx = n0[j], ny = n0[j + 1], nz = n0[j + 2];
          NA[j] = e[0] * nx + e[4] * ny + e[8] * nz; NA[j + 1] = e[1] * nx + e[5] * ny + e[9] * nz; NA[j + 2] = e[2] * nx + e[6] * ny + e[10] * nz;
        }
      }
      P.needsUpdate = true; if (N) N.needsUpdate = true;
      for (const I of D.ims) {
        for (let i = 0; i < I.base.length; i++) { R.multiplyMatrices(D.mats[I.b[i]], I.base[i]); I.im.setMatrixAt(i, R); }
        I.im.instanceMatrix.needsUpdate = true;
      }
    }
  },
};

(function () {
  const orig = G.animateRig;
  G.animateRig = function (rig, s, dt) {
    const r = orig.call(this, rig, s, dt);
    try { G.Motion.post(rig, s, dt); } catch (e) { if (!G.Motion._err) { G.Motion._err = true; console.warn('motion', e); } }
    return r;
  };
})();
