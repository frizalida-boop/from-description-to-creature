// Обучение для нового игрока — один раз. Пещера из залов: в каждом задание, выполнил — открывается следующая дверь.
// За последней дверью — выход в мир и заставка: существо выходит из пещеры, камера показывает стада, охоту,
// водопой, древолазов, летунов и красоту земель. После заставки игрок подключается к общему серверу.
'use strict';

G.TUT_KEY = 'wtc_tutorial_done';

G.Tutorial = {
  active: false, cine: null,
  OX: 2600, OZ: 0, Y: 30, W: 9, H: 7,

  done() { try { return !!localStorage.getItem(G.TUT_KEY); } catch (e) { return false; } },
  // отметка хранится и в облаке, чтобы обучение не повторялось на другом устройстве и после обновлений
  markDone() { const v = JSON.stringify({ savedAt: Date.now(), done: 1 }); try { localStorage.setItem(G.TUT_KEY, v); } catch (e) { /* нет хранилища */ } if (G.Cloud) G.Cloud.put(G.TUT_KEY, v); },
  // новичок: не проходил обучение и никогда не сохранял игру (у старых игроков сохранение уже есть)
  shouldRun(game) { return this.practice || (!this.done() && !game.hasSave()); },

  steps(pl) {
    const K = id => G.keyName(G.Input.bindings[id]);
    const S = [
      { id: 'move', text: 'Ты проснулся в тёмной пещере. Ходи клавишами ' + [K('forward'), K('left'), K('back'), K('right')].join(' ') + '. Дойди до светящегося круга.', len: 16 },
      { id: 'look', text: 'Двигай мышью, чтобы осмотреться вокруг.', len: 12 },
      { id: 'jump', text: K('jump') + ' — прыжок. Запрыгни на большой камень.', len: 16 },
      { id: 'sprint', text: 'Зажми ' + K('sprint') + ' и пробеги по длинному туннелю. Бег тратит выносливость — жёлтую полоску.', len: 34 },
      { id: 'sneak', text: 'Зажми ' + K('sneak') + ' и крадись: так ты тише и тебя труднее заметить.', len: 14 },
      { id: 'attack', text: K('attack') + ' — атака. Ударь каменного истукана три раза.', len: 16 },
    ];
    if (pl.equipped && pl.equipped.some(Boolean)) S.push({ id: 'ability', text: K('ab1') + ', ' + K('ab2') + ' и ' + K('ab3') + ' — способности твоего существа. Используй любую.', len: 14 });
    S.push({ id: 'drink', text: 'Подойди к роднику и нажми ' + K('interact') + ', чтобы попить. В мире следи за голодом и жаждой.', len: 16 });
    S.push({ id: 'rest', text: K('rest') + ' — лечь отдохнуть (силы и здоровье восстанавливаются быстрее), ' + K('sit') + ' — сесть. Попробуй оба.', len: 14 });
    if (G.hasWings(pl)) S.push({ id: 'wings', text: K('wings') + ' — сложить или раскрыть крылья (если удерживать — потянуться). Попробуй.', len: 14 });
    S.push({ id: 'card', text: K('card') + ' — карточка существа: уровень, навыки и очки. Открой её, потом закрой.', len: 12 });
    S.push({ id: 'journal', text: K('journal') + ' — журнал: задания, навыки и стая. Открой его, потом закрой.', len: 12 });
    S.push({ id: 'exit', text: 'Последняя дверь открыта. Иди к свету — тебя ждёт огромный мир!', len: 18 });
    return S;
  },

  // ---------- запуск
  start(game) {
    const pl = game.player;
    this.game = game; this.active = true; this.k = 0; this.T = 0; this.flags = {};
    this.list = this.steps(pl);
    // пол пещеры ровный, мир вокруг не мешает
    if (!this._h0) {
      this._h0 = G.heightAt;
      const self = this;
      G.heightAt = function (x, z) { return self.active && x > self.OX - 80 ? self.Y + self.floorBump(x, z) : self._h0(x, z); };
    }
    let z = this.OZ; this.rooms = [];
    for (const s of this.list) { this.rooms.push({ z0: z, z1: z + s.len, step: s }); z += s.len; }
    this.zEnd = z;
    this.build(game);
    pl.pos.set(this.OX, this.Y, this.OZ + 3); pl.vel.set(0, 0, 0); pl.yaw = 0; game.camYaw = 0; game.camPitch = 0.25;
    this.box();
    this.show();
    G.Audio.play('discover');
  },

  floorBump(x, z) { return Math.sin(x * 0.9 + z * 0.37) * 0.04 + Math.sin(z * 0.53) * 0.05; },

  // ---------- пещера
  build(game) {
    const sc = game.scene, g = this.group = new THREE.Group(), OX = this.OX, Y = this.Y, W = this.W, H = this.H, L = this.zEnd - this.OZ + 8;
    const noise = (x, y, z) => Math.sin(x * 1.7 + z * 0.9) * Math.sin(y * 2.1 + z * 0.4) * 0.5 + Math.sin(x * 4.3 - z * 3.1 + y) * 0.18;
    // многослойный шум: крупные выступы, слои породы, мелкая шероховатость
    const fbm = (x, y, z) => noise(x, y, z) + noise(x * 2.3 + 5, y * 2.3, z * 2.3) * 0.45 + noise(x * 5.1, y * 5.1 + 3, z * 5.1) * 0.2;
    const tl = new THREE.TextureLoader(), tex = (n, rep, srgb) => { const t = tl.load('assets/textures/' + n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
    const rockTex = tex('rock_diff.jpg', 1, true);
    const rock = new THREE.MeshStandardMaterial({ map: rockTex, bumpMap: rockTex, bumpScale: 0.06, vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.BackSide });
    // стены и свод: туннель с нишами, слоями породы, мокрым низом и мхом
    const rad = 40, seg = Math.ceil(L / 0.7);
    const tube = new THREE.CylinderGeometry(1, 1, L, rad, seg, true);
    tube.rotateX(Math.PI / 2);
    const P = tube.attributes.position, UV = tube.attributes.uv, v = new THREE.Vector3(), col = [];
    const base = new THREE.Color(0x8a7b6c), wet = new THREE.Color(0x3b3530), moss = new THREE.Color(0x4f6b3a), vein = new THREE.Color(0xb8aa94), tmp = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const zz = v.z + L / 2 - 4, ang = Math.atan2(v.y, v.x);
      const wide = 1 + Math.sin(zz * 0.21) * 0.14 + Math.sin(zz * 0.07 + 1) * 0.12 + Math.max(0, Math.sin(zz * 0.33)) * 0.1;
      const n = fbm(v.x * 2.2, v.y * 2.2, zz * 0.45);
      const yy = Math.max(-0.28, v.y), strata = Math.sin(yy * 9 + n * 2) * 0.035;        // горизонтальные слои
      const r = 1 + n * 0.26 + strata;
      const X = OX + v.x * (W * 0.62) * r * wide, Yw = Y + yy * H * (1 + n * 0.12), Z = this.OZ + zz;
      P.setXYZ(i, X, Yw, Z);
      UV.setXY(i, Z * 0.45, (ang * W * 0.5) * 0.45);
      const h = (Yw - Y) / H;                                                          // 0 у пола, 1 у свода
      tmp.copy(base).lerp(wet, G.clamp(1 - h * 3, 0, 1) * 0.7);
      if (h < 0.45 && noise(X * 0.7, Yw, Z * 0.5) > 0.25) tmp.lerp(moss, 0.55);
      if (Math.abs(Math.sin(yy * 9 + n * 2)) > 0.97) tmp.lerp(vein, 0.5);
      tmp.multiplyScalar(0.7 + n * 0.45);
      col.push(tmp.r, tmp.g, tmp.b);
    }
    tube.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tube.computeVertexNormals();
    g.add(new THREE.Mesh(tube, rock));
    // пол: камень с песком, мокрые пятна
    const fl = new THREE.PlaneGeometry(W * 1.4, L, 28, Math.ceil(L / 0.9)); fl.rotateX(-Math.PI / 2);
    const FP = fl.attributes.position, FU = fl.attributes.uv, fc = [];
    const sand = new THREE.Color(0x6e6050), dark = new THREE.Color(0x2c2722);
    for (let i = 0; i < FP.count; i++) {
      const x = FP.getX(i), z = FP.getZ(i) + L / 2 - 4, X = OX + x, Z = this.OZ + z;
      FP.setXYZ(i, X, Y + this.floorBump(X, Z) - 0.02 + Math.max(0, Math.abs(x) - W * 0.38) * 0.6, Z);
      FU.setXY(i, X * 0.6, Z * 0.6);
      tmp.copy(sand).lerp(dark, G.clamp(0.4 + noise(X * 0.8, 0, Z * 0.6) * 0.8, 0, 1)); fc.push(tmp.r, tmp.g, tmp.b);
    }
    fl.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    fl.computeVertexNormals();
    const flTex = tex('rock_diff.jpg', 1, true); g.add(new THREE.Mesh(fl, new THREE.MeshStandardMaterial({ map: flTex, bumpMap: flTex, bumpScale: 0.05, vertexColors: true, roughness: 0.8 })));
    const r = G.rng(777), stoneM = new THREE.MeshStandardMaterial({ map: rockTex, bumpMap: rockTex, bumpScale: 0.04, color: 0x8a7c6e, roughness: 0.85, metalness: 0 });
    // натёчные камни: неровный конус-веретено, блестят от воды
    const dripM = new THREE.MeshStandardMaterial({ map: rockTex, color: 0xc4b49e, roughness: 0.55, metalness: 0 });
    const spike = (len, w0, up) => {
      const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector2(Math.max(0.005, w0 * Math.pow(1 - t, 1.6) * (1 + Math.sin(t * 11 + len) * 0.12)), t * len)); }
      const gm = new THREE.LatheGeometry(pts, 7); if (!up) gm.rotateX(Math.PI); return gm;
    };
    const ceil = (x) => Y + H * 0.9 - Math.abs(x - OX) / (W * 0.5) * H * 0.35;
    for (let z = this.OZ + 0.5; z < this.zEnd + 2; z += 0.9) {
      // сталактиты гроздьями
      if (r() < 0.75) for (let q = 0, n = 1 + Math.floor(r() * 4); q < n; q++) { const x = OX + (r() - 0.5) * W * 0.75, len = 0.4 + r() * r() * 2.4; const m = new THREE.Mesh(spike(len, 0.08 + len * 0.09, false), dripM); m.position.set(x, ceil(x) + 0.3, z + r() * 0.8); g.add(m); }
      // сталагмиты у стен
      if (r() < 0.45) { const sd = r() < 0.5 ? -1 : 1, len = 0.3 + r() * 1.4, x = OX + sd * (W * 0.38 + r() * 0.6); const m = new THREE.Mesh(spike(len, 0.12 + len * 0.12, true), dripM); m.position.set(x, Y - 0.05, z + r()); g.add(m); }
      // колонны: сталактит сросся со сталагмитом
      if (r() < 0.05) { const sd = r() < 0.5 ? -1 : 1, x = OX + sd * (W * 0.4 + r() * 0.3), hh = ceil(x) - Y + 0.3; const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(new THREE.Vector2(0.18 + Math.pow(Math.abs(t - 0.5) * 2, 2.2) * 0.55 + Math.sin(t * 17) * 0.03, t * hh)); } const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 9), dripM); m.position.set(x, Y - 0.1, z); g.add(m); }
      // осыпь и камни на полу
      if (r() < 0.5) { const k = 0.08 + r() * 0.3, m = new THREE.Mesh(new THREE.DodecahedronGeometry(k, 0), stoneM); m.scale.y = 0.6; const sd = r() < 0.5 ? -1 : 1; m.position.set(OX + sd * (W * 0.2 + r() * W * 0.22), Y + k * 0.25, z + r()); m.rotation.set(r() * 3, r() * 3, r() * 3); g.add(m); }
    }
    // кристаллы: грозди у стен, светятся и отражаются
    const cols = [0x5ff0ff, 0xb070ff, 0x7dffb0, 0xffb45a];
    this.glowers = [];
    for (let z = this.OZ + 3; z < this.zEnd; z += 3.2 + r() * 2.5) {
      const c = cols[Math.floor(r() * cols.length)], sd = r() < 0.5 ? -1 : 1, bp = new THREE.Vector3(OX + sd * (W * 0.42 + r() * 0.25), Y + r() * 2.4, z);
      const cm = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.1, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.88 });
      const cl = new THREE.Group(); cl.position.copy(bp);
      for (let q = 0, n = 4 + Math.floor(r() * 5); q < n; q++) {
        const hh = 0.25 + r() * 0.7;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06 + r() * 0.06, 0.08 + r() * 0.07, hh, 6), cm); shaft.position.y = hh / 2;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08 + r() * 0.06, hh * 0.35, 6), cm); tip.position.y = hh + hh * 0.17;
        const one = new THREE.Group(); one.add(shaft, tip); one.rotation.set((r() - 0.5) * 1.1, r() * 6, -sd * (0.4 + r() * 0.5)); cl.add(one);
      }
      g.add(cl); this.glowers.push({ m: cm, ph: r() * 6 });
    }
    // светящиеся грибы и мох у пола
    const capCols = [0x7dffd6, 0x9fb4ff, 0xffd27a];
    for (let z = this.OZ + 2; z < this.zEnd; z += 2.2 + r() * 2) {
      const c = capCols[Math.floor(r() * capCols.length)], sd = r() < 0.5 ? -1 : 1;
      const cm = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.5 }), stemM = new THREE.MeshStandardMaterial({ color: 0x8f8574, roughness: 0.8 });
      for (let q = 0, n = 3 + Math.floor(r() * 5); q < n; q++) {
        const hh = 0.08 + r() * 0.22, x = OX + sd * (W * 0.34 + r() * 0.5), zz = z + (r() - 0.5) * 0.9;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, hh, 5), stemM); stem.position.set(x, Y + hh / 2, zz); g.add(stem);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.04 + hh * 0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), cm); cap.position.set(x, Y + hh, zz); g.add(cap);
      }
      this.glowers.push({ m: cm, ph: r() * 6, lo: 0.5 });
    }
    // корни свисают со свода ближе к выходу
    const rootM = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.9 });
    for (let z = this.zEnd - 30; z < this.zEnd; z += 0.8) {
      if (r() < 0.6) { const x = OX + (r() - 0.5) * W * 0.7, len = 0.8 + r() * 2.2, pts = []; for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector3(x + Math.sin(k * 1.3 + z) * 0.12 * k / 6, ceil(x) + 0.4 - len * k / 6, z + Math.cos(k * 1.1) * 0.1 * k / 6)); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.02 + r() * 0.03, 4), rootM)); }
    }
    // лучи света сквозь трещины в своде, в них кружится пыль
    const shaftM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color(0xbfd8ff) } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 c; varying vec2 vU; void main(){ float a = pow(vU.y,1.4) * smoothstep(1.0,0.82,vU.y) * (0.5 - abs(fract(vU.x*2.0)-0.5)) * 0.6; gl_FragColor = vec4(c*a, a); }' });
    this.shafts = [];
    for (let z = this.OZ + 10; z < this.zEnd - 4; z += 24 + r() * 14) {
      const x = OX + (r() - 0.5) * W * 0.3, top = ceil(x) + 0.5, hh = top - Y;
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.6, hh, 16, 1, true), shaftM); cone.position.set(x, Y + hh / 2, z); cone.rotation.z = (r() - 0.5) * 0.2; g.add(cone);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.softTex(), color: 0xa8c4f0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); pool.position.set(x, Y + 0.03, z); g.add(pool);
      this.shafts.push({ x, z, top });
    }
    // пылинки и капли
    const N = 260, dp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const S = this.shafts.length ? this.shafts[i % this.shafts.length] : { x: OX, z: this.OZ + 10 }; dp[i * 3] = S.x + (r() - 0.5) * 2.4; dp[i * 3 + 1] = Y + r() * H * 0.8; dp[i * 3 + 2] = S.z + (r() - 0.5) * 2.4; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.035, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    g.add(this.dust);
    const D = 40, drp = new Float32Array(D * 3); this.drops = [];
    for (let i = 0; i < D; i++) { const x = OX + (r() - 0.5) * W * 0.6, z = this.OZ + r() * (this.zEnd - this.OZ); this.drops.push({ x, z, y: ceil(x), top: ceil(x), v: 0, wait: r() * 4 }); }
    const drg = new THREE.BufferGeometry(); drg.setAttribute('position', new THREE.BufferAttribute(drp, 3));
    this.dropPts = new THREE.Points(drg, new THREE.PointsMaterial({ color: 0xaad8ff, size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
    g.add(this.dropPts);
    // двери между залами
    this.doors = [];
    const doorM = new THREE.MeshStandardMaterial({ color: 0x4d4740, roughness: 0.85, flatShading: true });
    const runeM = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x5fd8ff, emissiveIntensity: 1.6 });
    this.rooms.forEach((R, i) => {
      if (i === this.rooms.length - 1) return;
      const d = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(W * 1.3, H * 1.05, 0.9, 6, 6, 1), doorM);
      const SP = slab.geometry.attributes.position;
      for (let k = 0; k < SP.count; k++) SP.setZ(k, SP.getZ(k) + noise(SP.getX(k) * 2, SP.getY(k) * 2, 0) * 0.12);
      slab.geometry.computeVertexNormals();
      slab.position.y = H * 0.5; d.add(slab);
      const rune = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.06, 6, 24), runeM.clone()); rune.position.set(0, H * 0.42, -0.5); d.add(rune);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.04), rune.material); bar.position.set(0, H * 0.42, -0.5); d.add(bar);
      d.position.set(OX, Y, R.z1); g.add(d);
      this.doors.push({ g: d, rune, z: R.z1, open: 0, opening: false });
    });
    // в конце — свет снаружи
    // выход: дневной свет, небо сверху голубое, у земли тёплое; края мягко растворяются, внутрь падает луч
    const glowM = new THREE.ShaderMaterial({ depthWrite: false, transparent: true,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vU; void main(){ vec3 sky = mix(vec3(1.0,0.95,0.82), vec3(0.62,0.8,1.0), smoothstep(0.2,0.9,vU.y)); float e = smoothstep(0.0,0.25,vU.x)*smoothstep(1.0,0.75,vU.x)*smoothstep(0.0,0.12,vU.y)*smoothstep(1.0,0.7,vU.y); gl_FragColor = vec4(sky*1.15, e); }' });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.5, H * 1.25), glowM);
    glow.position.set(OX, Y + H * 0.48, this.zEnd + 1.5); glow.rotation.y = Math.PI; g.add(glow);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, H * 2.6), new THREE.MeshBasicMaterial({ map: this.softTex(), color: 0xfff1d0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.set(OX, Y + H * 0.5, this.zEnd + 0.8); halo.rotation.y = Math.PI; g.add(halo);
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.9, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.softTex(), color: 0xffe6b8, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.set(OX, Y + 0.04, this.zEnd - 5); g.add(beam);
    const sun = new THREE.PointLight(0xffe8c0, 2.2, 26, 1.4); sun.position.set(OX, Y + H * 0.5, this.zEnd - 0.5); g.add(sun);
    // предметы для заданий
    const room = id => this.rooms.find(R => R.step.id === id);
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7dffd0, transparent: true, opacity: 0.8 }));
    const R0 = room('move'); mark.position.set(OX, Y + 0.05, (R0.z0 + R0.z1) / 2 + 2); g.add(mark); this.mark = mark;
    const Rj = room('jump'), jz = (Rj.z0 + Rj.z1) / 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), stoneM); stone.scale.set(1.2, 0.62, 1.1); stone.position.set(OX, Y + 0.2, jz); g.add(stone);
    game.world.addCollider(OX, jz, 1.35, 0, Y + 0.95, 1);
    this.stoneTop = Y + 0.95; this.stoneZ = jz;
    const Ra = room('attack'), az = (Ra.z0 + Ra.z1) / 2 + 1;
    const dummy = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.6, 8), stoneM); body.position.y = 0.8; dummy.add(body);
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), stoneM); head.position.y = 1.9; dummy.add(head);
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xff9a4a });
    [-0.16, 0.16].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), eyeM); e.position.set(x, 1.95, -0.4); dummy.add(e); });
    dummy.position.set(OX, Y, az); g.add(dummy); this.dummy = dummy; this.dummyZ = az; this.hits = 0;
    game.world.addCollider(OX, az, 0.55, 0);
    const Rd = room('drink'), dz = (Rd.z0 + Rd.z1) / 2;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a6f9a, emissive: 0x0d3a5a, emissiveIntensity: 0.8, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.85 }));
    pool.position.set(OX + W * 0.22, Y + 0.04, dz); g.add(pool); this.pool = pool.position;
    sc.add(g);
    // свет: несколько тёплых и холодных огней, переезжают за игроком
    this.lights = [0x86d8ff, 0xffcf9a, 0x9fffe0].map((c, i) => { const l = new THREE.PointLight(c, i === 1 ? 1.9 : 1.1, 20, 1.7); sc.add(l); return l; });
    this.amb = new THREE.HemisphereLight(0x6f7f90, 0x2a2420, 0.35); sc.add(this.amb);
  },

  // мягкое круглое пятно света (одна текстура на всё)
  softTex() {
    if (this._soft) return this._soft;
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    return (this._soft = new THREE.CanvasTexture(c));
  },

  // ---------- подсказка на экране
  box() {
    let b = document.getElementById('tut-box');
    if (!b) {
      b = document.createElement('div'); b.id = 'tut-box';
      b.style.cssText = 'position:fixed;top:72px;left:50%;transform:translateX(-50%);max-width:620px;padding:14px 22px;border-radius:14px;background:rgba(10,16,32,.82);border:1px solid rgba(125,255,208,.45);color:#eaf6ff;font:600 17px/1.4 system-ui,sans-serif;text-align:center;z-index:50;pointer-events:none;box-shadow:0 6px 28px rgba(0,0,0,.4)';
      document.body.appendChild(b);
    }
    this.el = b;
  },
  show() {
    const s = this.list[this.k];
    this.el.style.display = 'block';
    this.el.innerHTML = '<div style="font-size:12px;letter-spacing:.12em;opacity:.7;margin-bottom:4px">ОБУЧЕНИЕ · ШАГ ' + (this.k + 1) + ' ИЗ ' + this.list.length + '</div>' + s.text + (this.extra ? '<div style="font-size:14px;opacity:.8;margin-top:4px">' + this.extra + '</div>' : '');
  },

  // нажатия ловим до того, как игра откроет окна (карточку, журнал)
  preInput(game) {
    const I = G.Input, f = this.flags;
    if (I.pressed('card')) f.card = true;
    if (I.pressed('journal')) f.journal = true;
    if (I.pressed('attack')) f.attack = true;
    if (I.pressed('interact')) f.interact = true;
    if (I.pressed('wings')) f.wings = true;
  },

  update(game, dt) {
    if (this.cine) return;
    const pl = game.player, s = this.list[this.k], R = this.rooms[this.k], f = this.flags, OX = this.OX;
    this.T += dt;
    // стены и двери держат внутри
    const rad = G.bodyR(pl), lim = this.W * 0.45 - rad;
    pl.pos.x = G.clamp(pl.pos.x, OX - lim, OX + lim);
    const door = this.doors.find(d => d.open < 0.95 && d.z > pl.pos.z - 0.5);
    const zMax = door ? door.z - 0.6 - rad : this.zEnd + 1;
    if (pl.pos.z > zMax) { pl.pos.z = zMax; pl.vel.z = Math.min(0, pl.vel.z); }
    if (pl.pos.z < this.OZ + 0.5 + rad) pl.pos.z = this.OZ + 0.5 + rad;
    if (pl.pos.y > this.Y + this.H - pl.rig.height - 0.3) { pl.pos.y = this.Y + this.H - pl.rig.height - 0.3; pl.vel.y = Math.min(0, pl.vel.y); }
    // двери едут вверх
    for (const d of this.doors) {
      if (d.opening && d.open < 1) { d.open = Math.min(1, d.open + dt * 0.7); d.g.position.y = this.Y + d.open * this.H * 0.95; d.g.position.x = OX + Math.sin(d.open * 40) * 0.03 * (1 - d.open); }
      d.rune.material.emissiveIntensity = d.opening ? 0.2 : 1.2 + Math.sin(this.T * 3) * 0.5;
    }
    // огни: в текущем зале и в соседних
    this.lights.forEach((l, i) => { const z = G.clamp(pl.pos.z + (i - 1) * 9, this.OZ + 2, this.zEnd); l.position.set(i === 1 ? pl.pos.x + 0.6 : OX + (i - 1) * 3, this.Y + (i === 1 ? 2.4 : this.H * 0.55), z); });
    this.animate(game, dt);
    if (this.mark) this.mark.material.opacity = 0.5 + Math.sin(this.T * 4) * 0.3;
    if (this.dummy) this.dummy.rotation.z = G.damp(this.dummy.rotation.z, 0, 6, dt);
    // проверка задания
    let ok = false;
    const near = (x, z, r) => Math.hypot(pl.pos.x - x, pl.pos.z - z) < r;
    switch (s.id) {
      case 'move': ok = near(this.mark.position.x, this.mark.position.z, 1.4); break;
      case 'look': f.look = (f.look || 0) + Math.abs(G.angleDiff(f.yaw0 == null ? game.camYaw : f.yaw0, game.camYaw)); f.yaw0 = game.camYaw; ok = f.look > 2.5; break;
      case 'jump': ok = pl.onGround && pl.pos.y > this.stoneTop - 0.1 && near(OX, this.stoneZ, 1.6); break;
      case 'sprint': if (pl.sprinting) f.run = (f.run || 0) + dt; this.extra = 'Бег: ' + Math.min(100, Math.round((f.run || 0) / 2.5 * 100)) + '%'; ok = f.run > 2.5; break;
      case 'sneak': if (pl.crouch && pl.moveAmount > 0.1) f.sn = (f.sn || 0) + dt; this.extra = 'Крадёшься: ' + Math.min(100, Math.round((f.sn || 0) / 2 * 100)) + '%'; ok = f.sn > 2; break;
      case 'attack':
        if (f.attack && near(OX, this.dummyZ, 2.4 + rad)) { this.hits++; this.dummy.rotation.z = 0.25 * (this.hits % 2 ? 1 : -1); game.fx.burst(new THREE.Vector3(OX, this.Y + 1.4, this.dummyZ), 0xffc07a, 12, 3); G.Audio.play('hit'); }
        this.extra = 'Удары: ' + this.hits + ' из 3'; ok = this.hits >= 3; break;
      case 'ability': ok = Object.keys(pl.cds || {}).some(k => pl.cds[k] > 0); break;
      case 'drink':
        if (f.interact && near(this.pool.x, this.pool.z, 2.2 + rad)) { pl.thirst = 100; game.fx.burst(this.pool.clone().add(new THREE.Vector3(0, 0.3, 0)), 0x9fe8ff, 14, 2); G.Audio.play('eat'); ok = true; }
        break;
      case 'rest': if (pl.restPose === 'rest') f.r = true; if (pl.restPose === 'sit') f.s = true; this.extra = (f.r ? '✓' : '○') + ' лечь   ' + (f.s ? '✓' : '○') + ' сесть'; ok = f.r && f.s; break;
      case 'wings': ok = !!f.wings; break;
      case 'card': ok = f.card && game.state === 'play'; break;
      case 'journal': ok = f.journal && game.state === 'play'; break;
      case 'exit': if (pl.pos.z > this.zEnd - 1.5) this.outro(game); break;
    }
    f.attack = f.interact = false;
    if (ok) this.next(game);
  },

  // мерцание кристаллов, пыль в лучах, капли со свода
  animate(game, dt) {
    for (const q of this.glowers) q.m.emissiveIntensity = (q.lo || 0.8) + Math.sin(this.T * 1.3 + q.ph) * 0.25;
    const dp = this.dust.geometry.attributes.position;
    for (let i = 0; i < dp.count; i++) { let y = dp.getY(i) + dt * 0.08 * (0.5 + (i % 7) / 7); if (y > this.Y + this.H * 0.85) y = this.Y + 0.2; dp.setXYZ(i, dp.getX(i) + Math.sin(this.T * 0.4 + i) * dt * 0.05, y, dp.getZ(i) + Math.cos(this.T * 0.3 + i * 1.7) * dt * 0.05); }
    dp.needsUpdate = true;
    const rp = this.dropPts.geometry.attributes.position;
    this.drops.forEach((d, i) => {
      if (d.wait > 0) { d.wait -= dt; d.y = d.top; } else { d.v += 9.8 * dt; d.y -= d.v * dt; if (d.y < this.Y) { d.wait = 1 + Math.random() * 5; d.v = 0; d.y = d.top; if (game.fx && Math.abs(d.z - game.player.pos.z) < 14) game.fx.particle(new THREE.Vector3(d.x, this.Y + 0.05, d.z), 0xaad8ff, new THREE.Vector3(0, 1, 0), 0.3, 0.06); } }
      rp.setXYZ(i, d.x, d.y, d.z);
    });
    rp.needsUpdate = true;
  },

  next(game) {
    const d = this.doors[this.k];
    if (d) d.opening = true;
    this.k++; this.extra = ''; this.flags = {};
    G.Audio.play('levelup');
    game.fx.text(game.player.pos.clone().add(new THREE.Vector3(0, game.player.rig.height + 0.6, 0)), 'Готово!', '#7dffd0');
    if (this.k < this.list.length) this.show();
  },

  // держим камеру в пещере
  clampCam(game) {
    if (!this.active || this.cine) return;
    const c = game.camera.position, lim = this.W * 0.42;
    // внутри — сырая прохладная мгла (после неба, которое красит туман по времени суток)
    const f = game.scene.fog; if (f) { f.color.setRGB(0.05, 0.07, 0.09); f.density = 0.035; }
    c.x = G.clamp(c.x, this.OX - lim, this.OX + lim);
    c.y = G.clamp(c.y, this.Y + 0.4, this.Y + this.H - 0.6);
    c.z = Math.max(c.z, this.OZ + 0.6);
  },

  // ---------- выход и заставка
  outro(game) {
    const pl = game.player, W = game.world;
    this.el.style.display = 'none';
    // выход из настоящей пещеры недалеко от центра мира
    // выход — пещера подальше от логов легенд (боссов) и от живых боссов, по возможности ближе к центру мира
    const bossAt = (G.BOSSES || []).map(b => ({ x: b.x, z: b.z })).concat(game.wilds.filter(w => w.boss && !w.dead).map(w => ({ x: w.pos.x, z: w.pos.z })));
    const safe = (x, z) => bossAt.reduce((m, b) => Math.min(m, Math.hypot(b.x - x, b.z - z)), 1e9);
    let caves = W.caves.filter(c => !c.ledge && !G.inWater(c.x, c.z));
    const far = caves.filter(c => safe(c.x, c.z) > 70);
    caves = far.length ? far : caves.slice().sort((a, b) => safe(b.x, b.z) - safe(a.x, a.z)).slice(0, 1);
    let cave = caves.length ? caves.reduce((a, b) => (Math.hypot(b.x, b.z) < Math.hypot(a.x, a.z) ? b : a)) : null;
    if (!cave || safe(cave.x, cave.z) < 45) {
      // нет подходящей пещеры — ищем спокойное место на суше
      const rr = G.rng(9);
      cave = null;
      for (let i = 0; i < 300; i++) { const a = rr() * Math.PI * 2, d = 20 + rr() * 120, x = Math.cos(a) * d, z = Math.sin(a) * d; if (!G.inWater(x, z) && safe(x, z) > 70) { cave = { x, z, r: 2 }; break; } }
      if (!cave) cave = { x: 0, z: 0, r: 2 };
    }
    // наружу — туда, где ниже
    let best = 0, bh = 1e9;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) { const h = this._h0(cave.x + Math.sin(a) * 12, cave.z + Math.cos(a) * 12); if (h < bh && !G.inWater(cave.x + Math.sin(a) * 12, cave.z + Math.cos(a) * 12)) { bh = h; best = a; } }
    this.active = false;
    W.dayTime = 0.2;                          // выходим утром, чтобы мир было видно
    this.group.visible = false; this.lights.forEach(l => { l.intensity = 0; }); this.amb.intensity = 0;
    pl.pos.set(cave.x + Math.sin(best) * (cave.r + 0.5), 0, cave.z + Math.cos(best) * (cave.r + 0.5)); pl.pos.y = G.heightAt(pl.pos.x, pl.pos.z); pl.vel.set(0, 0, 0);
    pl.yaw = best; pl.restPose = null;
    this.cine = { t: 0, shot: 0, dir: best, cave, shots: this.pickShots(game), shotT: 0 };
    this.overlay(true);
  },

  pickShots(game) {
    const W = game.world, pl = game.player, live = game.wilds.filter(w => !w.dead && !w.wild.isBaby && !w.boss);
    const shots = [{ kind: 'exit', text: 'Ты впервые выходишь из пещеры…', dur: 6 }];
    const freeze = (w) => { w.wild.think = 99; };
    const byDist = (a, b) => Math.hypot(a.pos.x - pl.pos.x, a.pos.z - pl.pos.z) - Math.hypot(b.pos.x - pl.pos.x, b.pos.z - pl.pos.z);
    // стадо: несколько существ одного вида рядом
    const land = live.filter(w => w.p.body !== 'fish' && !G.inWater(w.pos.x, w.pos.z));
    const bySp = {}; land.forEach(w => { (bySp[w.p.species] = bySp[w.p.species] || []).push(w); });
    const walker = w => !w.canSoar() && !w.wild.perch;
    const groups = Object.values(bySp).map(a => a.filter(walker)).filter(a => a.length);
    const weight = a => a.length * Math.min(2, a[0].p.size || 1) * (a[0].p.diet === 'herbivore' ? 2 : 1);
    const herd = groups.filter(a => a.length >= 2).sort((a, b) => weight(b) - weight(a))[0];
    if (herd && herd.length) {
      const lead = herd[0];
      herd.slice(1, 5).forEach((w, i) => { const a = i * 1.7; w.pos.set(lead.pos.x + Math.cos(a) * (3 + i), 0, lead.pos.z + Math.sin(a) * (3 + i)); w.pos.y = G.heightAt(w.pos.x, w.pos.z); });
      herd.slice(0, 5).forEach(w => { w.wild.state = 'wander'; w.wild.wanderTo = { x: lead.pos.x + 30, z: lead.pos.z + 10 }; freeze(w); });
      shots.push({ kind: 'c', c: lead, text: 'Стада и стаи бродят по лугам и лесам', dur: 5, far: 1.8 });
    }
    // охота: хищник гонит добычу
    const used = new Set(herd ? herd.slice(0, 5) : []), fresh = w => !used.has(w) && !used.has(w.p.species);
    if (herd) used.add(herd[0].p.species);
    const hunter = land.filter(w => w.p.diet === 'carnivore' && fresh(w) && walker(w)).sort((a, b) => (b.p.size || 1) - (a.p.size || 1))[0];
    if (hunter) used.add(hunter);
    const prey = land.filter(w => w.p.diet !== 'carnivore' && w.p.size < (hunter ? hunter.p.size * 1.3 : 9) && fresh(w) && !w.wild.perch).sort(byDist)[0];
    if (prey) used.add(prey);
    if (hunter && prey) {
      prey.pos.set(hunter.pos.x + 9, 0, hunter.pos.z + 4); prey.pos.y = G.heightAt(prey.pos.x, prey.pos.z);
      hunter.wild.state = 'hunt'; hunter.wild.target = prey; freeze(hunter);
      prey.wild.state = 'flee'; prey.wild.fleeFrom = hunter; freeze(prey);
      shots.push({ kind: 'c', c: hunter, text: 'Хищники выслеживают добычу', dur: 5, far: 1.1 });
    }
    // водопой: у берега склоняют голову к воде
    const drinker = land.filter(w => fresh(w) && walker(w)).sort((a, b) => (b.p.diet === 'herbivore') - (a.p.diet === 'herbivore') || (b.p.size || 1) - (a.p.size || 1))[0];
    if (drinker) { used.add(drinker); used.add(drinker.p.species); }
    const shore = this.shore(game, drinker);
    if (drinker && shore) {
      drinker.pos.set(shore.x, 0, shore.z); drinker.pos.y = G.heightAt(shore.x, shore.z); drinker.yaw = shore.yaw;
      drinker.wild.state = 'sleep'; drinker.status.sleep = 0; freeze(drinker); drinker.idleAct = { type: 'sniff', t: 0, dur: 8 };
      shots.push({ kind: 'c', c: drinker, text: 'У рек и озёр собираются на водопой', dur: 5, far: 1.3, side: true });
    }
    // древолазы на ветвях Леса великанов
    const climber = live.filter(w => w.wild.perch && !w.canSoar() && fresh(w)).sort(byDist)[0] || live.filter(w => w.wild.perch && fresh(w)).sort(byDist)[0];
    if (climber) { used.add(climber); used.add(climber.p.species); }
    if (climber) shots.push({ kind: 'c', c: climber, text: 'Древолазы живут на ветвях деревьев-великанов', dur: 5, far: 1.8, up: true });
    // летуны
    const flier = live.filter(w => w.canSoar() && fresh(w)).sort(byDist)[0] || live.filter(w => w.canSoar() && !used.has(w)).sort(byDist)[0];
    if (flier) { flier.buff.fly = 30; flier.vel.y = 6; flier.onGround = false; flier.wild.state = 'wander'; shots.push({ kind: 'c', c: flier, text: 'В небе кружат летуны', dur: 5, far: 1.4, fly: true }); }
    // красота земель
    const marks = (W.landmarks || []).slice().sort(() => Math.random() - 0.5);
    const seen = new Set();
    for (const L of marks) { if (seen.has(L.zone) || seen.size >= 2) continue; seen.add(L.zone); shots.push({ kind: 'land', x: L.x, z: L.z, text: seen.size === 1 ? 'Огромный мир: леса, горы, озёра, вулкан и тундра' : L.name, dur: 5 }); }
    shots.push({ kind: 'back', text: 'Твой путь начинается. Здесь живут и другие игроки — удачи!', dur: 5 });
    return shots;
  },

  shore(game, w) {
    if (!w) return null;
    const r = G.rng(5);
    for (let i = 0; i < 400; i++) {
      const a = r() * Math.PI * 2, d = 20 + r() * (G.WORLD_R - 40), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (G.inWater(x, z)) continue;
      for (let b = 0; b < 8; b++) { const q = b / 8 * Math.PI * 2; if (G.inWater(x + Math.sin(q) * 2.2, z + Math.cos(q) * 2.2) && G.heightAt(x, z) - G.WATER_Y < 1.2) return { x, z, yaw: q }; }
    }
    return null;
  },

  overlay(on) {
    let o = document.getElementById('tut-cine');
    if (!o) {
      o = document.createElement('div'); o.id = 'tut-cine';
      o.innerHTML = '<div style="position:absolute;left:0;right:0;top:0;height:11vh;background:#000"></div><div style="position:absolute;left:0;right:0;bottom:0;height:11vh;background:#000"></div>' +
        '<div id="tut-cap" style="position:absolute;left:0;right:0;bottom:13vh;text-align:center;color:#fff;font:600 24px/1.3 Georgia,serif;text-shadow:0 2px 10px #000;transition:opacity .6s"></div>' +
        '<div id="tut-fade" style="position:absolute;inset:0;background:#000;opacity:0;transition:opacity .5s"></div>' +
        '<div style="position:absolute;right:18px;bottom:3vh;color:#aab;font:13px system-ui">Enter — пропустить</div>';
      o.style.cssText = 'position:fixed;inset:0;z-index:60;pointer-events:none';
      document.body.appendChild(o);
    }
    o.style.display = on ? 'block' : 'none';
    const hud = document.getElementById('hud'); if (hud) hud.style.visibility = on ? 'hidden' : '';
  },
  caption(t) { const c = document.getElementById('tut-cap'); if (c) c.textContent = t; },
  fade(v) { const f = document.getElementById('tut-fade'); if (f) f.style.opacity = v; },

  // заставка: мир живёт, камера летит по кадрам
  cineStep(game, dt) {
    const C = this.cine, pl = game.player, cam = game.camera;
    C.t += dt; C.shotT += dt;
    const S = C.shots[C.shot];
    if (G.Input.pressed('pause') || (G.Input.keys && G.Input.keys.Enter)) { this.finish(game); return; }
    if (C.shotT === dt) this.caption(S.text);
    this.fade(C.shotT < 0.5 ? 1 - C.shotT / 0.5 : C.shotT > S.dur - 0.5 ? (C.shotT - (S.dur - 0.5)) / 0.5 : 0);
    // мир
    pl.updateCommon(dt, S.kind === 'exit' && C.shotT > 1 ? { x: Math.sin(C.dir), z: Math.cos(C.dir), y: 0 } : { x: 0, z: 0, y: 0 }, 0.4);
    const cp = cam.position;
    for (const w of game.wilds) {
      const far = Math.hypot(w.pos.x - cp.x, w.pos.z - cp.z) > 95;
      w.rig.group.visible = !far;
      if (far) { w.farT = (w.farT || 0) + dt; if (w.farT < 0.25) continue; w.updateWild(w.farT); w.farT = 0; } else w.updateWild(dt);
    }
    game.solidBodies();
    G.Carcass.update(game, dt);
    game.world.update(dt, cp.x, cp.z);
    if (G.WorldGfx && G.WorldGfx.game === game) G.WorldGfx.update(dt);
    game.fx.update(dt, cam);
    // камера: облёт цели; угол на старте кадра выбираем так, чтобы между камерой и целью ничего не стояло
    const k = C.shotT / S.dur, look = new THREE.Vector3();
    const H = S.c ? Math.max(1, S.c.rig.height) : pl.rig.height;
    let orbit;
    if (S.kind === 'exit') { look.copy(pl.pos).add(new THREE.Vector3(0, H * 0.6, 0)); orbit = { a: C.dir, sweep: 0.9, d: kk => 4 + H * 3 - kk * 1.5, h: kk => 0.8 + H + kk * 2.5 }; }
    else if (S.kind === 'c' && S.c && !S.c.dead) { const c = S.c, Hc = Math.max(1, c.rig.height), d = 3 + Hc * 2.5 * (S.far || 1.5); look.copy(c.pos).add(new THREE.Vector3(0, Hc * 0.5, 0)); orbit = { a: c.yaw + (S.side ? Math.PI / 2 : 2.2), sweep: 0.6, d: () => d, h: () => Hc * (S.up ? -0.2 : 0.9) + 1 + (S.fly ? 1 : 0) }; }
    else if (S.kind === 'land') { look.set(S.x, this._h0(S.x, S.z) + 4, S.z); orbit = { a: (S.seed = S.seed == null ? Math.random() * 6 : S.seed), sweep: 0.35, d: () => 42, h: kk => 22 - kk * 5 }; }
    else { look.copy(pl.pos).add(new THREE.Vector3(0, H * 0.6, 0)); orbit = { a: C.dir + 0.7, sweep: -0.5, d: kk => (6 + H * 3) * (2 - kk), h: kk => 4 + H + (1 - kk) * 16 }; }
    const at = (a, kk) => { const d = orbit.d(kk), v = new THREE.Vector3(look.x + Math.sin(a) * d, look.y + orbit.h(kk), look.z + Math.cos(a) * d); v.y = Math.max(v.y, G.heightAt(v.x, v.z) + 1.2); return v; };
    if (S.a0 == null) {
      S.a0 = orbit.a;
      for (let j = 0; j < 12; j++) {
        const a = orbit.a + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI / 6;
        if (this.clear(game, look, at(a, 0)) && this.clear(game, look, at(a + orbit.sweep * 0.5, 0.5)) && this.clear(game, look, at(a + orbit.sweep, 1))) { S.a0 = a; break; }
      }
    }
    const want = at(S.a0 + orbit.sweep * k, k);
    if (C.shotT < dt * 1.5) cp.copy(want); else cp.lerp(want, 1 - Math.exp(-dt * 3));
    C.look = C.look && C.shotT > dt * 1.5 ? C.look.lerp(look, 1 - Math.exp(-dt * 5)) : look.clone();
    cam.lookAt(C.look);
    if (C.shotT >= S.dur) { C.shot++; C.shotT = 0; if (C.shot >= C.shots.length) this.finish(game); }
  },

  // ничего ли не загораживает вид (деревья, скалы, земля)
  clear(game, from, to) {
    if (!this.ray) this.ray = new THREE.Raycaster();
    if (!this.solids || this.solidsT !== game.time) {
      const skip = new Set(game.wilds.map(w => w.rig.group).concat([game.player.rig.group]));
      this.solids = game.scene.children.filter(o => !skip.has(o) && !o.isLight && !o.isPoints && !o.isSprite && o.visible);
      this.solidsT = game.time;
    }
    const dir = to.clone().sub(from), L = dir.length();
    this.ray.set(from, dir.normalize()); this.ray.near = 0.5; this.ray.far = L;
    this.ray.camera = game.camera;
    let hits; try { hits = this.ray.intersectObjects(this.solids, true); } catch (e) { return true; }
    return !hits.some(h => (h.object.isMesh || h.object.isInstancedMesh) && !h.object.isSprite && h.object.visible && !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.5));
  },

  // выход в меню посреди обучения: всё вернуть, обучение начнётся заново в следующей новой игре
  abort(game) {
    this.active = false; this.cine = null; this.overlay(false);
    if (this.el) this.el.style.display = 'none';
  },

  finish(game) {
    const pl = game.player;
    this.cine = null; this.active = false; this.overlay(false); this.fade(0);
    if (this.group) { game.scene.remove(this.group); this.lights.forEach(l => game.scene.remove(l)); game.scene.remove(this.amb); }
    // ограничители пещеры больше не нужны
    game.world.colliders = game.world.colliders.filter(c => c.x < this.OX - 80);
    game.world.grid.forEach((arr, k) => { const a = arr.filter(c => c.x < this.OX - 80); if (a.length) game.world.grid.set(k, a); else game.world.grid.delete(k); });
    game.wilds.forEach(w => { if (w.wild.think > 50) w.wild.think = 0; });
    if (this.el) this.el.style.display = 'none';
    pl.restPose = null; game.camYaw = pl.yaw;
    this.markDone();
    game.tutorialDone = true;
    G.Audio.play('discover');
    if (G.Net) G.Net.start(game);       // теперь — на общий сервер к другим игрокам
    if (this.practice) { game.ui.toast('Это была тренировка: твоё сохранение не тронуто, а эта игра не сохраняется. Чтобы продолжить свою, выйди в меню и нажми «Продолжить».', 'good', 9); return; }
    game.save();
    game.ui.toast('Добро пожаловать в Тёмный лес! Подсказки по клавишам — в настройках. Удачи!', 'good', 6);
  },
};
