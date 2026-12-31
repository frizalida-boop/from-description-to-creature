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
        const tuck = front ? 0.55 : rig.body === 'biped' || rig.body === 'bird' ? 0.9 : 0.85;
        // зависание: передние подобраны к груди, задние под брюхом, чуть вздрагивают от взмаха
        // тело почти вертикально: передние прижаты к груди, задние свисают вниз
        const dangle = (front ? 0.75 : 0.7) + beat * 0.05 + Math.sin(t * 1.3 + L.phase) * 0.04;
        const reach = front ? -0.8 : -0.4;
        let tg = tuck * (1 - hov) + dangle * hov;
        tg = tg * (1 - lnd) + reach * lnd;
        L.pivot.rotation.x = L.pivot.rotation.x * (1 - A) + tg * A;
        const sq = 1 - 0.2 * A * (1 - hov) * (1 - lnd);
        L.pivot.scale.y = st.legS[i] * sq;
      });
      for (const a of rig.arms) if (!st.wingLimb.has(a.pivot)) a.pivot.rotation.x = a.pivot.rotation.x * (1 - A) + (0.9 * (1 - lnd) - 0.5 * lnd) * A;
    } else if (st.legS) rig.legs.forEach((L, i) => { L.pivot.scale.y = st.legS[i]; });
    // ---------- лазание: лапы по очереди перехватывают ствол или скалу
    this.climb(rig, s, dt, st, A);
    // ---------- бег (Shift): галоп у четвероногих, наклон вперёд у двуногих
    this.run(rig, s, dt, st, A);
    // ---------- отдых (T) и сидение (Y)
    this.posture(rig, s, dt, st, A);
    // ---------- хромота: больная лапа почти не встаёт на землю
    this.limp(rig, s, dt, st, A);
    // ---------- суставы ног: колено и голеностоп
    this.joints(rig, s, dt, st, A, hov, lnd);
    // ---------- тело: при зависании и посадке почти вертикально, покачивается в такт взмахам
    const g = rig.scaleG;
    // перепончатые: подъём на ударе вниз (выше всего в конце удара), проседание на взмахе вверх; грудь чуть вскидывается
    const lift = heavy && ws && ws.fp != null ? Math.sin((ws.fp - 0.06) * Math.PI * 2) : beat;
    const tilt = (-0.95 * hov * (1 - lnd) - 0.55 * lnd) * A;
    g.rotation.x += tilt + (heavy ? -lift * 0.07 : beat * 0.03) * hov * A;
    // тело стоит почти вертикально, а голова смотрит вперёд, а не в небо
    if (rig.headG) rig.headG.rotation.x -= tilt * 0.92;
    g.position.y += lift * (heavy ? 0.12 : 0.03) * (rig.height || 1) * hov * A;
    // ---------- хвост
    if (rig.body !== 'fish') this.tail(rig, s, dt, st);
  },

  // Хромота как у живых: больная лапа делает короткий осторожный шаг и почти не касается земли, в покое поджата;
  // когда на неё всё же приходится вес — голова вскидывается (передняя лапа) или таз подскакивает (задняя),
  // тело кренится на здоровую сторону.
  // Лазание когтями: тело прижато к стволу или склону, передние лапы тянутся вверх и цепляются,
  // задние толкают; по диагонали, как у кошки на дереве. Голова приподнята — смотрит, куда лезть.
  climb(rig, s, dt, st, A) {
    const tree = s.climb === 2;
    st.clm = (st.clm || 0) + ((s.climb ? 1 : 0) - (st.clm || 0)) * (1 - Math.exp(-6 * dt));
    st.clmT = tree ? 1 : s.climb ? 0 : st.clmT || 0;
    const K = st.clm * (1 - A); st.climbK = K;
    if (K < 0.01) return;
    const SM = G.STYLE_MOD[s.style] || {}, ph = (s.phase || 0) * (SM.freq || 1), mv = G.clamp(s.move || 0, 0, 1), T = st.clmT;
    const biped = rig.body === 'biped' || rig.body === 'bird';
    rig.legs.forEach(L => {
      if (L.insect || L.tentacle || st.wingLimb.has(L.pivot)) return;
      const front = !biped && L.pivot.parent.position.z > st.zMid;
      const sw = Math.sin(ph + L.phase) * (0.2 + 0.5 * mv);
      const tg = biped ? -0.7 * T - 0.2 + sw : front ? -(0.5 + 0.75 * T) + sw : -(0.15 + 0.3 * T) + sw * 0.8;
      L.pivot.rotation.x = L.pivot.rotation.x * (1 - K) + tg * K;
      L.pivot.rotation.z = L.pivot.rotation.z * (1 - K) + (L.pivot.parent.position.x < 0 ? -1 : 1) * 0.22 * T * K;   // лапы в обхват ствола
    });
    for (const a of rig.arms || []) if (!st.wingLimb.has(a.pivot)) a.pivot.rotation.x = a.pivot.rotation.x * (1 - K) + (-1.9 * T - 0.6 + Math.sin(ph + (a.pivot.parent.position.x < 0 ? 0 : Math.PI)) * 0.45 * (0.3 + mv)) * K;
    const b = rig.bodyG, h = rig.headG;
    b.rotation.z += Math.sin(ph) * 0.07 * K * (0.3 + mv);
    b.rotation.y += Math.sin(ph + 0.8) * 0.05 * K * mv;
    if (h) h.rotation.x += 0.5 * T * K - 0.15 * (1 - T) * K;   // по стволу тело вертикально — голова отогнута назад, смотрит вверх
  },

  // Галоп: передние лапы в паре, задние в паре со сдвигом — тело раскачивается нос-хвост,
  // в фазе полёта все четыре подобраны, спина то сжимается, то вытягивается. Голова ниже, уши назад.
  run(rig, s, dt, st, A) {
    const want = s.sprint && !s.fly && !s.air && !s.swim && !s.climb && (s.move || 0) > 0.5 ? 1 : 0;
    st.runK = (st.runK || 0) + (want - (st.runK || 0)) * (1 - Math.exp(-5 * dt));
    const K = st.runK * (1 - A);
    if (K < 0.01) { st.gp = null; return; }
    const SM = G.STYLE_MOD[s.style] || {}, ph = (s.phase || 0) * (SM.freq || 1) * 0.85, H = rig.height || 1, g = rig.scaleG;
    const biped = rig.body === 'biped' || rig.body === 'bird';
    if (!st.gp) st.gp = new Map();
    rig.legs.forEach(L => {
      if (L.insect || L.tentacle || st.wingLimb.has(L.pivot)) return;
      const front = !biped && L.pivot.parent.position.z > st.zMid, left = L.pivot.parent.position.x < 0;
      const gp = biped ? (left ? 0 : Math.PI) : front ? (left ? 0 : 0.35) : (left ? Math.PI * 0.95 : Math.PI * 1.2);
      st.gp.set(L, gp);
      const sw = Math.sin(ph + gp) * (biped ? 0.9 : 0.9) + (front ? -0.1 : 0.1);
      L.pivot.rotation.x = L.pivot.rotation.x * (1 - K) + sw * K;
    });
    for (const a of rig.arms || []) if (!st.wingLimb.has(a.pivot)) a.pivot.rotation.x = a.pivot.rotation.x * (1 - K) + Math.sin(ph + (a.pivot.parent.position.x < 0 ? Math.PI : 0)) * 1.1 * K;
    if (biped) { g.rotation.x += 0.22 * K; g.position.y += Math.abs(Math.sin(ph)) * 0.04 * H * K; }
    else {
      g.rotation.x += Math.sin(ph + 0.6) * 0.09 * K;                                   // качка нос-хвост
      g.position.y += Math.max(0, Math.sin(ph + 1.9)) * 0.07 * H * K;                    // фаза полёта
      g.scale.z *= 1 + Math.sin(ph + 2.4) * 0.05 * K;                                    // спина сжимается и вытягивается
    }
    if (rig.headG) rig.headG.rotation.x += (0.18 - Math.sin(ph + 0.6) * 0.1) * K;
    for (const e of rig.ears || []) if (e.userData.type !== 'floppy') e.rotation.x -= 0.45 * K;
    for (const tg of rig.tails || []) { tg.rotation.x = tg.rotation.x * (1 - K) + (-0.15 + Math.sin(ph) * 0.12) * K; tg.rotation.y *= 1 - 0.7 * K; }
  },

  // Отдых: ложится на живот, передние лапы вытянуты вперёд, задние подобраны, голова поднята, дышит медленно.
  // Сидение: таз на земле, передние лапы прямые, грудь поднята, хвост лежит.
  posture(rig, s, dt, st, A) {
    const rest = s.posture === 'rest' && !s.fly && !s.air ? 1 : 0, sit = s.posture === 'sit' && !s.fly && !s.air ? 1 : 0;
    st.restK = (st.restK || 0) + (rest - (st.restK || 0)) * (1 - Math.exp(-3.5 * dt));
    st.sitK = (st.sitK || 0) + (sit - (st.sitK || 0)) * (1 - Math.exp(-3.5 * dt));
    const R = st.restK * (1 - A), S = st.sitK * (1 - A);
    if (R < 0.01 && S < 0.01) return;
    const g = rig.scaleG, H = rig.height || 1, t = s.time || 0, biped = rig.body === 'biped' || rig.body === 'bird';
    if (st.zHind == null) { const zs = rig.legs.map(L => L.pivot.parent.position.z); st.zHind = zs.length ? Math.min(...zs) : 0; st.legY = rig.legs.length ? Math.abs(rig.legs[0].pivot.parent.position.y) : 0.5; }
    const sc = g.scale.y, br = Math.sin(t * 1.3) * 0.012;
    rig.legs.forEach(L => {
      if (L.insect || L.tentacle || st.wingLimb.has(L.pivot)) return;
      const front = !biped && L.pivot.parent.position.z > st.zMid;
      const tr = front ? -1.35 : biped ? -1.2 : -0.35;          // лёжа
      const ts = front ? 0.5 : biped ? -1.0 : -0.45;           // сидя (с учётом наклона тела)
      L.pivot.rotation.x = L.pivot.rotation.x * (1 - R - S) + tr * R + ts * S;
    });
    // лёжа: тело опускается почти до земли
    g.position.y -= st.legY * sc * 0.62 * R;
    g.rotation.x += -0.04 * R;
    g.scale.y *= 1 + br * R;
    // сидя: поворот вокруг таза — грудь вверх, таз остаётся у земли
    if (S > 0.01 && !biped) {
      const a = 0.5 * S, zH = st.zHind * g.scale.z;
      g.rotation.x -= a;
      g.position.y += -zH * Math.sin(a) * 0.7 - st.legY * sc * 0.45 * S;
      g.position.z += zH - zH * Math.cos(a);
    } else if (S > 0.01) g.position.y -= st.legY * sc * 0.55 * S;
    if (rig.headG) rig.headG.rotation.x += -0.1 * R + 0.35 * S * (biped ? 0 : 1) + Math.sin(t * 0.4) * 0.03 * R;
    for (const tg of rig.tails || []) { tg.rotation.x = tg.rotation.x * (1 - 0.8 * (R + S)) + 0.35 * (R + S) * 0.8; tg.rotation.y = tg.rotation.y * (1 - 0.6 * (R + S)) + 0.5 * R * 0.6; }
    st.poseFlex = { R, S };
  },

  limp(rig, s, dt, st, A) {
    const legs = rig.legs.filter(L => !L.insect && !L.tentacle && !st.wingLimb.has(L.pivot));
    const want = s.legHurt >= 0 && legs.length && !s.fly && !s.swim ? legs[s.legHurt % legs.length] : null;
    st.limpK = (st.limpK || 0) + ((want ? 1 : 0) - (st.limpK || 0)) * (1 - Math.exp(-4 * dt));
    if (want) st.limpL = want;
    const L = st.limpL, K = st.limpK * (1 - A);
    if (!L || K < 0.01) return;
    const SM = G.STYLE_MOD[s.style] || {}, ph = (s.phase || 0) * (SM.freq || 1), mv = G.clamp(s.move || 0, 0, 1);
    const front = rig.body !== 'biped' && L.pivot.parent.position.z > st.zMid, side = L.pivot.parent.position.x < 0 ? -1 : 1;
    const c = Math.cos(ph + L.phase), load = Math.max(0, c) * mv;       // насколько больная лапа сейчас на земле
    // короткий шаг и лапа вынесена чуть вперёд (бережёт её); стоя — приподнята
    L.pivot.rotation.x = L.pivot.rotation.x * (1 - K * 0.6) + (front ? -0.25 : -0.1) * K * (1 - mv * 0.5);
    st.limpLift = K * (0.55 + 0.45 * (1 - mv));
    const h = rig.headG, b = rig.bodyG, H = rig.height || 1;
    if (front) { h.rotation.x -= 0.35 * load * K; h.position.y += 0.03 * H * load * K; }
    else { b.rotation.x += 0.06 * load * K; b.position.y += 0.02 * H * load * K; }
    b.rotation.z += -side * (0.05 + 0.04 * load) * K;
    b.position.y -= 0.012 * H * K * (1 - load);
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
  // Суставы ног берутся из формы самой детали (как она построена в Blender): точка, где нога выгибается вперёд
  // (колено/скакательный сустав сверху), и где выгибается назад. dir +1 — сустав смотрит вперёд, −1 — назад.
  // Сгиб сустава на угол f поворачивает всё ниже него на dir·f (положительное — назад).
  LEG_JOINTS: {"animalcat_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animalcat_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"animalbear_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animalbear_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"animaldeer_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animaldeer_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"animaldragon_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animaldragon_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"animalgoat_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animalgoat_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"animalpaw_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animalpaw_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"animalhoof_f":[[-0.36,-0.1,-1],[-0.82,0,1]],"animalhoof_h":[[-0.36,0.12,1],[-0.66,-0.12,-1]],"slender":[[-0.42,0.05,1],[-0.72,-0.06,-1]],"pillar":[[-0.45,0.02,1]],"hoof":[[-0.4,0.03,1],[-0.72,-0.04,-1]],"clawed":[[-0.4,0.08,1],[-0.85,0,-1]],"avian":[[-0.45,-0.06,-1]],"humanoid":[[-0.48,0.03,1]],"webbed":[[-0.45,0.05,1]],"talon":[[-0.35,-0.06,-1],[-0.7,0.06,1]],"shaggy":[[-0.45,0.03,1]],"spiked":[[-0.42,0.06,1]],"stilt":[[-0.5,-0.04,-1]],"clawfoot":[[-0.45,0.06,1],[-0.85,-0.04,-1]],"bigcat":[[-0.3,0.07,1],[-0.74,-0.06,-1]],"canid":[[-0.36,0.06,1],[-0.74,-0.06,-1]],"horse":[[-0.16,0.02,1],[-0.46,-0.01,-1]],"dragonleg":[[-0.4,0.09,1],[-0.78,-0.04,-1]],"frog":[[-0.34,0.2,1],[-0.9,-0.06,-1]],"raptorleg":[[-0.36,0.03,1],[-0.66,-0.04,-1]],"bear":[[-0.45,0.04,1],[-0.7,0,-1]],"moonleg":[[-0.36,0.08,1],[-0.66,-0.04,-1]]},
  joints(rig, s, dt, st, A, hov, lnd) {
    if (!rig.legs.length || rig.body === 'fish' || rig.body === 'insect') return;
    if (!st.jl) st.jl = rig.legs.map(L => (L.insect || L.tentacle || st.wingLimb.has(L.pivot)) ? null : this.prepLeg(rig, L));
    const SM = G.STYLE_MOD[s.style] || {}, ph = (s.phase || 0) * (SM.freq || 1), mv = G.clamp(s.move || 0, 0, 1.5);
    const biped = rig.body === 'biped' || rig.body === 'bird', near = this.near(rig);
    const crouch = (s.crouch ? 1 : 0) + (s.sleep ? 1.2 : 0) + (s.pose === 'shy' ? 0.4 : 0);
    const jump = !s.fly && s.air ? 1 : 0;
    rig.legs.forEach((L, i) => {
      const J = st.jl[i]; if (!J || !J.ok) return;
      const front = !biped && L.pivot.parent.position.z > st.zMid;
      // вынос ноги вперёд: суставы сгибаются и лапа поднимается; на опоре нога в своей обычной форме
      const lp = st.gp && st.runK > 0.01 && st.gp.has(L) ? L.phase + (st.gp.get(L) - L.phase) * st.runK : L.phase;
      const c = Math.cos(ph * (st.runK > 0.01 ? 1 - 0.15 * st.runK : 1) + lp), lift = Math.max(0, -c) * Math.min(1, mv * 1.4);
      J.js.forEach((j, n) => {
        const lower = n === J.js.length - 1 && n > 0;
        let ang;
        if (front && J.real) {
          // звериная передняя: локоть чуть сгибается, запястье подгибает лапу назад
          ang = j.d * ((lower ? 1.0 : 0.3) * lift + 0.4 * crouch + 0.4 * jump);
        } else if (front) {
          // передняя: запястье подгибает лапу назад, локоть чуть помогает
          ang = lower ? 1.0 * lift + 0.35 * jump - 0.3 * crouch : 0.3 * lift + 0.35 * crouch + 0.2 * jump;
        } else {
          // задняя и у двуногих: колено и скакательный сустав сгибаются вместе
          ang = j.d * ((biped ? 0.9 : lower ? 0.7 : 0.5) * lift + 0.55 * crouch + 0.5 * jump);
        }
        if (A > 0.002) {
          // полёт: передние подобраны под грудь, задние согнуты в колене и подтянуты к брюху, как у прыгающей кошки;
          // зависание — свисают с чуть согнутыми коленями; посадка — выпрямлены и тянутся к земле
          const dd = front && !J.real ? 1 : (j.d || 1);
          const fl = dd * (front ? (lower ? 1.7 : 0.7) : biped ? (lower ? 1.1 : 0.9) : (lower ? 1.0 : 0.75));
          const hv = dd * (front ? (lower ? 1.4 : 0.6) : (lower ? 0.6 : 0.5));
          const ld = front && lower ? -0.15 : 0;
          const air = (fl * (1 - hov) + hv * hov) * (1 - lnd) + ld * lnd;
          ang = ang * (1 - A) + air * A;
        }
        if (st.limpL === L && st.limpLift) ang += (j.d || 1) * (lower ? 0.9 : 0.45) * st.limpLift;   // больная лапа поджата
        if (st.poseFlex && (st.poseFlex.R > 0.01 || st.poseFlex.S > 0.01)) {
          const { R, S } = st.poseFlex, d = j.d || 1;
          // лёжа: задние сложены полностью, передние почти прямые; сидя: задние сложены, передние прямые
          const fr = front ? (lower ? 0.15 : 0.05) : (lower ? 1.7 : 1.35), fs = front ? 0 : (lower ? 1.05 : 1.25);
          ang = ang * (1 - R - S) + d * (fr * R + fs * S);
        }
        if (st.climbK > 0.01) ang = ang * (1 - st.climbK) + (j.d || 1) * (lower ? 0.85 : 0.55) * (0.5 + 0.5 * lift + 0.3 * (1 - mv)) * st.climbK;   // согнуты, цепляются
        j.a += (ang - j.a) * (1 - Math.exp(-14 * dt));
      });
      if (near) this.bendLeg(J);
    });
  },
  prepLeg(rig, L) {
    const J = { ok: false, meshes: [], js: [] }, lg = L.pivot;
    rig.group.updateMatrixWorld(true);
    const Pinv = new THREE.Matrix4().copy(lg.matrixWorld).invert(), v = new THREE.Vector3();
    const meshes = [];
    lg.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.coat && o.visible && o.geometry && o.geometry.attributes.position) meshes.push(o); });
    if (!meshes.length) return J;
    let top = -1e9, bot = 1e9;
    const data = meshes.map(m => { const M = new THREE.Matrix4().multiplyMatrices(Pinv, m.matrixWorld), P = m.geometry.attributes.position;
      for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i).applyMatrix4(M); top = Math.max(top, v.y); bot = Math.min(bot, v.y); }
      return { m, M }; });
    const len = top - bot; if (len < 1e-3) return J;
    // суставы детали в её пространстве → в пространство шарнира ноги (деталь лежит внутри с тем же масштабом)
    const id = L.id, real = L.front != null, tbl = (real && this.LEG_JOINTS[id + (L.front ? '_f' : '_h')]) || this.LEG_JOINTS[id] || [[-0.45, 0.03, 1], [-0.75, -0.03, -1]];
    const lgM = new THREE.Matrix4().multiplyMatrices(Pinv, (lg.children[0] || lg).matrixWorld);
    for (const [y, z, d] of tbl) { const p = new THREE.Vector3(0, y, z).applyMatrix4(lgM); J.js.push({ p, d, a: 0, u: G.clamp((top - p.y) / len, 0, 1) }); }
    const B = this.BUCKETS, uOf = (y) => G.clamp((top - y) / len, 0, 1);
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
    J.ok = true; J.prev = ''; J.real = real;
    return J;
  },
  bendLeg(J) {
    const key = J.js.map(j => Math.round(j.a * 250)).join(',');
    if (key === J.prev) return;
    J.prev = key;
    const B = this.BUCKETS, R = this._m, Q = this._K || (this._K = new THREE.Matrix4()), T1 = this._T1 || (this._T1 = new THREE.Matrix4()), Acc = this._A || (this._A = new THREE.Matrix4());
    const sm = (x, a, b) => { const q = G.clamp((x - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
    const rotAbout = (out, p, ang) => { out.makeTranslation(-p.x, -p.y, -p.z); T1.makeRotationX(ang).multiply(out); out.makeTranslation(p.x, p.y, p.z).multiply(T1); return out; };
    const mats = this._lm || (this._lm = Array.from({ length: B }, () => new THREE.Matrix4()));
    for (let b = 0; b < B; b++) {
      const u = b / (B - 1);
      Acc.identity();
      for (const j of J.js) { if (!j.a) continue; Acc.multiply(rotAbout(Q, j.p, j.a * sm(u, j.u - 0.05, j.u + 0.05))); }
      mats[b].copy(Acc);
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
