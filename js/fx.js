// Эффекты: искры, кольца, конусы, всплывающий текст. Без крови — только вспышки и звёздочки.
'use strict';

G.FX = function (game) {
  this.game = game;
  this.scene = game.scene;
  this.parts = [];
  this.rings = [];
  this.texts = [];
  this.orbits = [];
  this.layer = document.getElementById('fx-layer');
  this.max = 500;
};
const F = G.FX.prototype;

F.particle = function (pos, color, vel, life, size) {
  if (this.parts.length > this.max) { const o = this.parts.shift(); this.scene.remove(o.s); o.s.material.dispose(); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.position.copy(pos);
  const sz = size || 0.35;
  s.scale.set(sz, sz, sz);
  this.scene.add(s);
  this.parts.push({ s, vel, life, max: life, size: sz, grav: 0 });
  return this.parts[this.parts.length - 1];
};
F.burst = function (pos, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.6));
    this.particle(pos, color, v, 0.4 + Math.random() * 0.4, 0.25 + Math.random() * 0.25);
  }
};
F.ring = function (pos, color, radius) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(pos.x, pos.y + 0.15, pos.z);
  this.scene.add(m);
  this.rings.push({ m, life: 0.5, max: 0.5, radius });
};
F.cone = function (c, color, range) {
  const f = c.forward();
  const base = c.pos.clone().add(new THREE.Vector3(0, c.rig.height * 0.6, 0)).addScaledVector(f, c.rig.radius);
  for (let i = 0; i < 40; i++) {
    const spread = new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.3) * 0.4, 0);
    const dir = f.clone().add(new THREE.Vector3(spread.x * Math.cos(c.yaw), spread.y, -spread.x * Math.sin(c.yaw))).normalize();
    const p = this.particle(base, color, dir.multiplyScalar(range * (1.5 + Math.random())), 0.45 + Math.random() * 0.2, 0.4 + Math.random() * 0.4);
    p.grow = 2;
  }
};
F.swoosh = function (c) {
  const f = c.forward();
  const base = c.pos.clone().add(new THREE.Vector3(0, c.rig.height * 0.5, 0));
  for (let i = -3; i <= 3; i++) {
    const a = c.yaw + i * 0.22;
    const p = base.clone().add(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(1 + c.rig.radius));
    this.particle(p, 0xffffff, f.clone().multiplyScalar(1), 0.18, 0.25);
  }
};
F.trail = function (c, color) {
  let n = 0;
  const iv = setInterval(() => { if (n++ > 8) return clearInterval(iv); this.particle(c.pos.clone().add(new THREE.Vector3(0, c.rig.height * 0.5, 0)), color, new THREE.Vector3(), 0.4, 0.6); }, 35);
};
F.beam = function (from, to, color) {
  const d = to.clone().sub(from), n = Math.ceil(d.length() * 2.5);
  for (let i = 0; i <= n; i++) {
    const p = this.particle(from.clone().addScaledVector(d, i / n), color, new THREE.Vector3(), 0.25 + i / n * 0.15, 0.45);
    p.grow = 0.6;
  }
  this.burst(to, color, 10, 4);
};
F.meteor = function (at, color, delay) {
  const start = at.clone().add(new THREE.Vector3(-4, 18, -4));
  const p = this.particle(start, color, at.clone().sub(start).divideScalar(delay), delay, 1.4);
  p.noDrag = true;
  let n = 0;
  const iv = setInterval(() => { if (n++ > delay * 25) return clearInterval(iv); this.particle(p.s.position.clone(), 0xffd080, new THREE.Vector3(), 0.35, 0.8); }, 40);
  this.ring(at, color, 1.5);
};
F.hearts = function (c) {
  for (let i = 0; i < 10; i++) this.particle(c.pos.clone().add(new THREE.Vector3((Math.random() - 0.5), c.rig.height + Math.random() * 0.5, (Math.random() - 0.5))), 0xff6fb5, new THREE.Vector3(0, 1.5 + Math.random(), 0), 1, 0.35);
  this.text(c.pos.clone().add(new THREE.Vector3(0, c.rig.height + 0.9, 0)), '❤', '#ff8fd0');
};
F.stars = function (c, dur) {
  for (let i = 0; i < 3; i++) {
    const s = this.particle(c.pos, 0xfff27a, new THREE.Vector3(), dur, 0.3);
    s.orbit = { c, a: i * 2.1, h: c.rig.height + 0.25, r: 0.4 * Math.max(0.6, c.p.size) };
  }
};
F.orbs = function (c, color, dur) {
  for (let i = 0; i < 3; i++) {
    const s = this.particle(c.pos, color, new THREE.Vector3(), dur, 0.55);
    s.orbit = { c, a: i * 2.1, h: c.rig.height * 0.6, r: 1.8, spd: 3 };
  }
};
F.text = function (pos, txt, color) {
  if (!this.layer) return;
  if (this.texts.length > 30) { const o = this.texts.shift(); o.el.remove(); }
  const el = document.createElement('div');
  el.className = 'ftext'; el.textContent = txt; el.style.color = color || '#fff';
  this.layer.appendChild(el);
  this.texts.push({ el, pos: pos.clone(), life: 1.1 });
};

F.update = function (dt, camera) {
  for (let i = this.parts.length - 1; i >= 0; i--) {
    const p = this.parts[i];
    p.life -= dt;
    if (p.life <= 0) { this.scene.remove(p.s); p.s.material.dispose(); this.parts.splice(i, 1); continue; }
    if (p.orbit) {
      const o = p.orbit; o.a += dt * (o.spd || 5);
      p.s.position.set(o.c.pos.x + Math.cos(o.a) * o.r, o.c.pos.y + o.h, o.c.pos.z + Math.sin(o.a) * o.r);
    } else {
      p.s.position.addScaledVector(p.vel, dt);
      if (!p.noDrag) p.vel.multiplyScalar(1 - dt * 2);
    }
    const k = p.life / p.max;
    p.s.material.opacity = Math.min(1, k * 2);
    const sz = p.size * (p.grow ? 1 + (1 - k) * p.grow : 1);
    p.s.scale.set(sz, sz, sz);
  }
  for (let i = this.rings.length - 1; i >= 0; i--) {
    const r = this.rings[i];
    r.life -= dt;
    if (r.life <= 0) { this.scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); this.rings.splice(i, 1); continue; }
    const k = 1 - r.life / r.max;
    r.m.scale.setScalar(0.3 + k * r.radius);
    r.m.material.opacity = 0.8 * (1 - k);
  }
  const w = window.innerWidth, h = window.innerHeight, v = new THREE.Vector3();
  for (let i = this.texts.length - 1; i >= 0; i--) {
    const t = this.texts[i];
    t.life -= dt;
    if (t.life <= 0) { t.el.remove(); this.texts.splice(i, 1); continue; }
    t.pos.y += dt * 1.2;
    v.copy(t.pos).project(camera);
    if (v.z > 1) { t.el.style.display = 'none'; continue; }
    t.el.style.display = '';
    t.el.style.transform = 'translate(' + ((v.x + 1) / 2 * w) + 'px,' + ((1 - v.y) / 2 * h) + 'px) translate(-50%,-50%)';
    t.el.style.opacity = Math.min(1, t.life * 2);
  }
};

F.clear = function () {
  this.parts.forEach(p => { this.scene.remove(p.s); p.s.material.dispose(); });
  this.rings.forEach(r => this.scene.remove(r.m));
  this.texts.forEach(t => t.el.remove());
  this.parts = []; this.rings = []; this.texts = [];
};
