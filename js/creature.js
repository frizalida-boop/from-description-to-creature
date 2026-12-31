// Существо: статы, движение, бой, способности, статусы и поведение диких.
'use strict';

G.Creature = function (game, passport, opts) {
  opts = opts || {};
  this.game = game;
  this.p = passport;
  this.isPlayer = !!opts.player;
  this.level = opts.level || 1;
  this.xp = 0;
  this.alloc = {}; G.STATS.forEach(s => { this.alloc[s] = 0; });
  if (opts.alloc) Object.assign(this.alloc, opts.alloc);
  this.abilities = (opts.abilities || passport.abilities).slice();
  this.equipped = (opts.equipped || this.abilities.slice(0, 3)).slice();
  while (this.equipped.length < 3) this.equipped.push(null);

  this.rig = G.buildModel(passport);
  game.scene.add(this.rig.group);
  this.pos = new THREE.Vector3(opts.x || 0, 0, opts.z || 0);
  this.pos.y = G.heightAt(this.pos.x, this.pos.z);
  this.vel = new THREE.Vector3();
  this.yaw = opts.yaw || 0;
  this.onGround = true;
  this.cds = {};
  this.attackCd = 0;
  this.attackT = 0;
  this.status = { stun: 0, slow: 0, burn: 0, poison: 0, fear: 0, root: 0, sleep: 0 };
  this.buff = { stealth: 0, fly: 0, swim: 0, def: 0, thorns: 0, poisonTouch: 0, regen: 0, aura: 0, untarget: 0, orbs: 0 };
  this.anim = { phase: 0, look: 0, lookT: 0, time: Math.random() * 10, idleT: 0, idleNext: 4 + Math.random() * 5, land: 0, turn: 0 };
  this.act = null; // текущая анимация действия {type, t, dur}
  this.flashT = 0;
  this.dead = false;
  this.lastHitBy = null;
  this.moveAmount = 0;

  if (!this.isPlayer) {
    const r = G.rng(G.hash(passport.text + '#wild#' + passport.seed));
    // Дикие растут в уровне: очки распределяются по желаниям паспорта.
    const pts = (this.level - 1) * 3;
    for (let i = 0; i < pts; i++) {
      const order = G.STATS.slice().sort((a, b) => passport.stats[b] - passport.stats[a]);
      const s = r.chance(0.6) ? order[Math.floor(r() * 3)] : r.pick(G.STATS);
      this.alloc[s]++;
    }
    this.wild = {
      friend: opts.friend || 0, isFriend: !!opts.isFriend, hostile: false, state: 'wander',
      home: { x: this.pos.x, z: this.pos.z }, think: r() * 0.3, target: null, wanderTo: null,
      lostT: 0, fleeFrom: null, abilityT: 2 + r() * 3, petCd: 0, escapedMsg: false, helpT: 0, r,
    };
  }
  G.Life.init(this, opts);
  this.hp = this.maxHp();
  this.en = this.maxEn();
  G.Survival.initNeeds(this, opts.needs);
  this.place();
};

const C = G.Creature.prototype;

C.stat = function (s) { return this.p.stats[s] + this.alloc[s]; };
C.maxHp = function () { return Math.round((60 + this.stat('health') * 14) * G.growPower(this.growth == null ? 1 : this.growth) * (G.Meta ? G.Meta.hpMul(this) : 1)); };
C.maxEn = function () { return Math.round((50 + this.stat('energy') * 10) * (G.Meta ? G.Meta.enMul(this) : 1)); };
C.speed = function () { return (3.0 + this.stat('speed') * 0.48 + (this.p.size > 1.2 ? 0.4 : 0)) * (G.Meta ? G.Meta.spdMul(this) : 1); };
C.atk = function () { return (4 + this.stat('attack') * 2.2) * G.growPower(this.growth == null ? 1 : this.growth) * (this.hunger < 20 || this.thirst < 20 ? 0.8 : 1) * (G.Meta ? G.Meta.atkMul(this) : 1); };
C.maxSt = function () { return Math.round(60 + this.stat('speed') * 5 + this.stat('energy') * 3 + (this.p.body === 'bird' ? 15 : 0) + (this.p.body === 'fish' ? 20 : 0)) * (G.Meta ? G.Meta.stMul(this) : 1); };
C.defMult = function () { return (1 - Math.min(0.6, this.stat('defense') * 0.045)) * (G.Meta ? G.Meta.defMul(this) : 1); };
C.hasLight = function () { return this.p.glow || this.buff.aura > 0 || this.p.element === 'fire'; };
// Взгляд вперёд: если на пути дерево или камень, сворачивает в сторону, куда обойти короче.
C.steerAround = function (dir) {
  const w = this.game && this.game.world; if (!w || !w.grid) return;
  const len = Math.hypot(dir.x, dir.z); if (len < 0.01) return;
  const fx = dir.x / len, fz = dir.z / len, look = 2.5 + this.rig.radius * 2, rad = this.rig.radius * 0.8;
  const cx = Math.floor(this.pos.x / 8), cz = Math.floor(this.pos.z / 8); let best = null, bestD = look;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const arr = w.grid.get((cx + i) + ',' + (cz + j)); if (!arr) continue;
    for (const c of arr) {
      const dx = c.x - this.pos.x, dz = c.z - this.pos.z, ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > look) continue;
      const side = dx * fz - dz * fx;                 // > 0 — препятствие справа
      if (Math.abs(side) < c.r + rad + 0.3 && ahead < bestD) { bestD = ahead; best = side; }
    }
  }
  if (best == null) return;
  const k = (1 - bestD / look) * 1.4, s = best > 0 ? -1 : 1;    // уходим от препятствия
  dir.x = fx + fz * s * k; dir.z = fz - fx * s * k;
  const l2 = Math.hypot(dir.x, dir.z); dir.x = dir.x / l2 * len; dir.z = dir.z / l2 * len;
};
C.forward = function () { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); };

// Хитбокс по телу (без крыльев и хвоста): капсула вдоль туловища, сверху вниз.
G.hitCaps = function (c) {
  const R = c.rig.radius || 0.5, K = c.rig.hitK || { w: 0.6, l: 0.95, z: 0 };
  const r = Math.max(0.15, Math.min(K.w, K.l) * R), hl = Math.max(0, K.l * R - r), fx = Math.sin(c.yaw || 0), fz = Math.cos(c.yaw || 0);
  const cx = c.pos.x + fx * K.z * R, cz = c.pos.z + fz * K.z * R;
  return { ax: cx - fx * hl, az: cz - fz * hl, bx: cx + fx * hl, bz: cz + fz * hl, r, fx, fz, front: K.z * R + K.l * R };
};
// расстояние от точки до поверхности тела (по земле)
G.hitDist = function (c, x, z) {
  if (!c.rig) return Math.hypot(c.pos.x - x, c.pos.z - z) - 0.5;
  const H = G.hitCaps(c), ex = H.bx - H.ax, ez = H.bz - H.az, L = ex * ex + ez * ez;
  const t = L > 1e-6 ? G.clamp(((x - H.ax) * ex + (z - H.az) * ez) / L, 0, 1) : 0;
  return Math.hypot(x - (H.ax + ex * t), z - (H.az + ez * t)) - H.r;
};
// откуда кусает: передний край тела
G.mouthAt = function (c) { const H = G.hitCaps(c); return { x: c.pos.x + H.fx * (H.front - H.r * 0.5), z: c.pos.z + H.fz * (H.front - H.r * 0.5), r: H.r }; };
G.bodyR = function (c) { return c.rig && c.rig.hitK ? G.hitCaps(c).r * 1.15 + 0.05 : (c.rig ? c.rig.radius * 0.8 : 0.5); };
G.meleeReach = function (c) { return 0.55 + G.hitCaps(c).r * 0.9; };
// достаёт ли по высоте: с земли не укусить того, кто висит над тобой в воздухе
G.canReachY = function (a, e, extra) {
  const ah = a.rig ? a.rig.height : 1, eh = e.rig ? e.rig.height : 1, x = extra || 0;
  return e.pos.y <= a.pos.y + ah * 0.95 + 0.25 + x && e.pos.y + eh * 0.9 >= a.pos.y - 0.3 - x;
};
// ближайшие точки двух отрезков (для твёрдых тел)
G.segClosest = function (ax, az, bx, bz, cx, cz, dx, dz) {
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = ax - cx, wz = az - cz;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz, D = a * c - b * b;
  let s = 0, t = 0;
  if (a < 1e-8 && c < 1e-8) { s = 0; t = 0; }
  else if (a < 1e-8) { s = 0; t = G.clamp(e / c, 0, 1); }
  else if (c < 1e-8) { t = 0; s = G.clamp(-d / a, 0, 1); }
  else {
    s = D > 1e-8 ? G.clamp((b * e - c * d) / D, 0, 1) : 0;
    t = (b * s + e) / c;
    if (t < 0) { t = 0; s = G.clamp(-d / a, 0, 1); } else if (t > 1) { t = 1; s = G.clamp((b - d) / a, 0, 1); }
  }
  return { px: ax + ux * s, pz: az + uz * s, qx: cx + vx * t, qz: cz + vz * t };
};
C.title = function () { return this.p.name + ' (' + this.p.speciesName + ')'; };
C.isFriendly = function () { return this.isPlayer || (this.wild && this.wild.isFriend); };

C.place = function () {
  const g = this.rig.group;
  g.position.copy(this.pos);
  g.rotation.y = this.yaw;
};

// Кто враг для этого существа.
C.enemies = function () {
  const game = this.game;
  if (this.isFriendly()) {
    return game.wilds.filter(w => !w.dead && !w.wild.isFriend && (this.isPlayer || w.wild.hostile || w.wild.target === game.player || w === game.player.combatTarget));
  }
  const list = [];
  if (!game.player.dead) list.push(game.player);
  game.wilds.forEach(w => { if (w.wild.isFriend && !w.dead) list.push(w); });
  const t = this.wild.target;
  if (t && t.wild && !t.dead && !t.wild.isFriend && t !== this && (this.wild.state === 'attack' || this.wild.state === 'hunt')) list.push(t);
  return list;
};

C.damage = function (amount, from, opt) {
  opt = opt || {};
  if (this.dead || this.buff.untarget > 0) return 0;
  if (G.Meta) amount = G.Meta.dmgIn(this, from, amount);
  let dmg = amount * this.defMult();
  if (this.buff.def > 0) dmg *= 0.35;
  dmg = Math.max(1, Math.round(dmg));
  this.hp -= dmg;
  this.flashT = 0.12;
  this.lastHurtT = this.game.time;
  this.status.sleep = 0;
  this.lastHitBy = from;
  const game = this.game;
  game.fx.text(this.pos.clone().add(new THREE.Vector3(0, this.rig.height + 0.5, 0)), '-' + dmg, this.isPlayer ? '#ff8a8a' : '#ffffff');
  game.fx.burst(this.pos.clone().add(new THREE.Vector3(0, this.rig.height * 0.6, 0)), opt.color || 0xffffff, 8, 4);
  G.Audio.play(this.isPlayer ? 'hurt' : 'hit', 1 / Math.sqrt(this.p.size));
  if (from && from.pos && opt.knock !== 0) {
    const d = this.pos.clone().sub(from.pos); d.y = 0; d.normalize();
    const k = (opt.knock || 3) / Math.max(0.6, this.p.size);
    this.vel.x += d.x * k; this.vel.z += d.z * k; if (this.onGround) this.vel.y = 2.5;
  }
  if (this.buff.thorns > 0 && from && from.damage && !opt.reflected) from.damage(dmg * 0.5, this, { reflected: true, color: 0x9acd32, knock: 1 });
  if (from && from.buff && from.buff.poisonTouch > 0) this.status.poison = Math.max(this.status.poison, 4);
  if (this.wild) this.onHurt(from);
  if (this.isPlayer && from && from.wild) this.combatTarget = from;
  if (from && from.isPlayer && this.wild) from.combatTarget = this;
  if (this.hp > 0 && G.Meta && game.meta) G.Meta.onHit(this, dmg, from);
  if (this.hp <= 0) { this.hp = 0; this.game.onDefeated(this, from); }
  return dmg;
};

C.heal = function (amount) {
  if (this.dead) return;
  const h = Math.min(this.maxHp() - this.hp, Math.round(amount));
  if (h <= 0) return;
  this.hp += h;
  this.game.fx.text(this.pos.clone().add(new THREE.Vector3(0, this.rig.height + 0.5, 0)), '+' + h, '#7dff9a');
};

C.applyStatus = function (st, dur, src) {
  if (!st || this.dead) return;
  if (st === 'knock') return; // отбрасывание делает damage
  if (st === 'burn') { this.status.burn = Math.max(this.status.burn, dur || 3); this.burnFrom = src; return; }
  if (st === 'fear') { this.status.fear = Math.max(this.status.fear, dur || 4); this.fearFrom = src; if (this.wild) { this.wild.state = 'flee'; this.wild.fleeFrom = src; } return; }
  if (st === 'sleep') { this.status.sleep = Math.max(this.status.sleep, dur || 4); return; }
  this.status[st] = Math.max(this.status[st] || 0, dur || 2);
};

// Атака в упор
C.meleeAttack = function (mult, wide) {
  if (this.attackCd > 0 || this.dead || this.status.stun > 0 || this.status.sleep > 0) return false;
  // в полёте атака — пикирование вниз с ударом при касании земли
  if (this.buff.fly > 0 && this.pos.y - G.heightAt(this.pos.x, this.pos.z) > 2) {
    this.attackCd = 0.9; this.diveT = 0.7; this.leapSlam = true;
    this.vel.y = -18; this.vel.addScaledVector(this.forward(), 6);
    this.playAct('dive', 0.7); G.Audio.play('swing');
    return true;
  }
  this.attackCd = (0.55 + (this.isPlayer ? 0 : 0.7)) * (G.Meta ? G.Meta.meleeCdMul(this) : 1);
  this.attackT = 0.001;
  G.Audio.play('swing');
  const fwd = this.forward();
  const M = G.mouthAt(this), range = G.meleeReach(this) * (wide ? 1.25 : 1);
  const cosLim = wide ? -0.1 : 0.35;
  let hitAny = false;
  for (const e of this.enemies().concat(this.game.decoys.filter(d => d.owner !== this && !this.isFriendly()))) {
    const d = e.pos.clone().sub(this.pos); d.y = 0;
    // по телу цели, а не по размаху её крыльев
    const dist = Math.min(G.hitDist(e, M.x, M.z), G.hitDist(e, this.pos.x, this.pos.z) - G.hitCaps(this).r);
    if (dist > range) continue;
    if (!G.canReachY(this, e)) continue;
    d.normalize();
    if (d.dot(fwd) < cosLim) continue;
    if (e.isDecoy) { e.life = 0; hitAny = true; continue; }
    e.damage(this.atk() * (mult || 1) * (0.9 + Math.random() * 0.2), this, { knock: 3 });
    hitAny = true;
  }
  if (this.isPlayer && !hitAny) this.game.fx.swoosh(this);
  return true;
};

// ---------- Способности ----------
C.canUse = function (id) {
  const a = G.ABILITY_BY_ID[id];
  return a && !(this.cds[id] > 0) && this.en >= a.energy && !this.dead && this.status.stun <= 0 && this.status.sleep <= 0;
};

C.useAbility = function (id) {
  if (!id) return false;
  const a = G.ABILITY_BY_ID[id];
  if (a && a.kind === 'fly' && this.buff.fly > 0) { this.endFlight(); return true; }
  if (a && (a.kind === 'grab' || a.kind === 'latch') && this.grip) { G.Grapple.release(this, true); return true; }
  if (a && a.kind === 'fly' && !G.Life.canFly(this)) { if (this.isPlayer) this.game.ui.toast('Ты ещё слишком мал, чтобы летать: крылья окрепнут к 25% роста (сейчас ' + Math.floor(this.growth * 100) + '%)', 'warn', 2.5); return false; }
  if (a && a.kind === 'fly' && G.Meta && !G.Meta.canFly(this)) { if (this.isPlayer) this.game.ui.toast('Крыло повреждено — летать нельзя, пока не заживёт', 'warn', 2); return false; }
  if (this.heldBy) { if (this.isPlayer) this.game.ui.toast('Сначала вырвись: жми ' + G.keyName(G.Input.bindings.jump), 'warn', 1); return false; }
  if (!this.canUse(id)) {
    if (this.isPlayer && a) this.game.ui.toast(this.cds[id] > 0 ? a.name + ': перезарядка' : 'Мало энергии', 'warn', 0.8);
    return false;
  }
  this.en -= a.energy;
  this.cds[id] = a.cd * (G.Meta ? G.Meta.cdMul(this) : 1);
  const game = this.game, fx = game.fx, P = a.p;
  const fwd = this.forward();
  const center = this.pos.clone().add(new THREE.Vector3(0, this.rig.height * 0.5, 0));
  const enemiesNear = (rad, from) => this.enemies().filter(e => e.pos.distanceTo(from || this.pos) < rad + G.hitCaps(e).r && (from || G.canReachY(this, e, 0.5)));
  G.Audio.play(a.kind === 'blink' || a.kind === 'shadowStep' ? 'blink' : a.kind === 'heal' ? 'heal' : a.id === 'roar' ? 'roar' : a.id === 'fire_breath' ? 'fire' : 'ability');
  if (a.kind === 'strike' || a.kind === 'drain') this.attackT = 0.001;
  this.playAct(G.ACT_BY_KIND[a.kind] === 'roar?' ? (a.id === 'roar' || a.id === 'sonic' ? 'roar' : a.id === 'quake' || a.id === 'stomp' ? 'stomp' : 'cast') : G.ACT_BY_KIND[a.kind] || 'cast');
  switch (a.kind) {
    case 'blink': case 'shadowStep': {
      fx.burst(center, a.color, 18, 5);
      let dir = fwd;
      if (!this.isPlayer && this.wild.state === 'flee' && this.wild.fleeFrom) { dir = this.pos.clone().sub(this.wild.fleeFrom.pos); dir.y = 0; dir.normalize(); }
      const to = this.pos.clone().addScaledVector(dir, P.dist);
      game.world.collide(to, this.rig.radius);
      this.pos.x = to.x; this.pos.z = to.z;
      this.pos.y = Math.max(this.pos.y, G.heightAt(to.x, to.z));
      fx.burst(this.pos.clone().add(new THREE.Vector3(0, this.rig.height * 0.5, 0)), a.color, 18, 5);
      if (a.kind === 'shadowStep') this.buff.stealth = Math.max(this.buff.stealth, P.dur);
      break;
    }
    case 'dash': {
      const start = this.pos.clone();
      this.vel.addScaledVector(fwd, P.dist * 3.2);
      this.dashT = 0.3;
      fx.trail(this, a.color);
      setTimeout(() => { enemiesNear(2.5).forEach(e => e.damage(this.atk() * P.dmg, this, { knock: 4 })); }, 150);
      break;
    }
    case 'fly':
      this.buff.fly = this.isPlayer ? P.dur : 6 + this.wild.r() * 9;
      this.diveT = 0;
      // сложенные крылья сначала раскрываются, потом взлёт
      if (this.isPlayer && this.wingsFolded) { this.wingsFolded = false; this.unfoldT = 0.45; }
      else { this.vel.y = 8; this.onGround = false; this.takeoffT = 0.8; G.wingDust(this, 16); }
      fx.burst(this.pos.clone(), a.color, 16, 4); fx.ring(this.pos, a.color, 3);
      if (this.isPlayer && !this.game.flyHint) { this.game.flyHint = true; this.game.ui.toast('Полёт: ' + G.keyName(G.Input.bindings.jump) + ' — выше, ' + G.keyName(G.Input.bindings.sneak) + ' — ниже, ' + G.keyName(G.Input.bindings.sprint) + ' — быстрее (тратит выносливость), атака — пикирование. Нажми способность ещё раз, чтобы приземлиться.', 'info', 6); }
      break;
    case 'drain': {
      let dealt = 0;
      const fwd2 = fwd, M = G.mouthAt(this), range = G.meleeReach(this) * 1.2;
      this.enemies().forEach(e => {
        const d = e.pos.clone().sub(this.pos); d.y = 0;
        if (G.hitDist(e, M.x, M.z) > range || d.normalize().dot(fwd2) < 0.3 || !G.canReachY(this, e)) return;
        dealt += e.damage(this.atk() * P.mult, this, { color: a.color, knock: 2 });
      });
      if (dealt > 0) { this.heal(dealt * P.heal); fx.burst(center, a.color, 14, 2); }
      break;
    }
    case 'beam': {
      const from = this.pos.clone().add(new THREE.Vector3(0, this.rig.height * 0.6, 0));
      let dir = fwd.clone();
      const aim = this.isPlayer ? game.aimTarget(this, P.range) : this.wild.target;
      if (aim) { dir = aim.pos.clone().add(new THREE.Vector3(0, aim.rig.height * 0.5, 0)).sub(from).normalize(); this.yaw = Math.atan2(dir.x, dir.z); }
      fx.beam(from, from.clone().addScaledVector(dir, P.range), a.color);
      this.enemies().forEach(e => {
        const v = e.pos.clone().add(new THREE.Vector3(0, e.rig.height * 0.5, 0)).sub(from);
        const along = v.dot(dir);
        if (along < 0 || along > P.range) return;
        if (v.addScaledVector(dir, -along).length() > 0.8 + e.rig.radius) return;
        e.damage(this.atk() * P.dmg, this, { color: a.color, knock: 2 });
      });
      break;
    }
    case 'meteor': {
      const aim = this.isPlayer ? game.aimTarget(this, 20) : this.wild.target;
      const at = aim ? aim.pos.clone() : this.pos.clone().addScaledVector(fwd, 8);
      at.y = G.heightAt(at.x, at.z);
      fx.meteor(at, a.color, P.delay);
      setTimeout(() => {
        if (this.dead && !this.isPlayer) return;
        fx.ring(at, a.color, P.radius); fx.burst(at.clone().add(new THREE.Vector3(0, 0.5, 0)), a.color, 30, 8);
        G.Audio.play('fire');
        this.enemies().forEach(e => { if (e.pos.distanceTo(at) < P.radius + e.rig.radius) { e.damage(this.atk() * P.dmg, this, { color: a.color, knock: 5 }); e.applyStatus(P.status, 3, this); } });
      }, P.delay * 1000);
      break;
    }
    case 'spin': {
      fx.ring(this.pos, a.color, P.radius); fx.swoosh(this);
      setTimeout(() => enemiesNear(P.radius).forEach(e => e.damage(this.atk() * P.dmg, this, { knock: 5 })), 200);
      break;
    }
    case 'swim': this.buff.swim = P.dur; fx.ring(this.pos, a.color, 3); break;
    case 'cone': {
      fx.cone(this, a.color, P.range);
      this.enemies().forEach(e => {
        const d = e.pos.clone().sub(this.pos); d.y = 0;
        const dist = d.length();
        if (dist > P.range + G.hitCaps(e).r || !G.canReachY(this, e, 1.5)) return;
        if (d.normalize().dot(fwd) < 0.55) return;
        e.damage(this.atk() * P.dmg, this, { color: a.color, knock: P.status === 'knock' ? 7 : 2 });
        e.applyStatus(P.status, P.status === 'slow' ? 4 : 3, this);
      });
      break;
    }
    case 'aura': this.buff.aura = P.dur; fx.ring(this.pos, a.color, 6); break;
    case 'stealth': this.buff.stealth = P.dur; fx.burst(center, a.color, 16, 3); break;
    case 'poison': this.buff.poisonTouch = P.dur; fx.burst(center, a.color, 12, 3); break;
    case 'heal': {
      this.heal(this.maxHp() * P.amount);
      const allies = this.isFriendly() ? [game.player].concat(game.wilds.filter(w => w.wild.isFriend)) : game.wilds.filter(w => !w.wild.isFriend);
      allies.forEach(al => { if (al !== this && al.pos.distanceTo(this.pos) < 8) al.heal(al.maxHp() * P.amount * 0.6); });
      fx.ring(this.pos, a.color, 8); fx.burst(center, a.color, 20, 3);
      break;
    }
    case 'projectile': {
      let target = null;
      if (this.isPlayer) target = game.aimTarget(this, 25);
      else target = this.wild.target;
      game.spawnProjectile(this, target, a, P);
      break;
    }
    case 'aoe': {
      fx.ring(this.pos, a.color, P.radius);
      fx.burst(center, a.color, 24, 7);
      enemiesNear(P.radius).forEach(e => {
        if (P.dmg > 0) e.damage(this.atk() * P.dmg, this, { color: a.color, knock: P.status === 'knock' ? 8 : 1.5 });
        e.applyStatus(P.status, P.dur || (P.status === 'stun' ? 2 : P.status === 'fear' ? 5 : P.status === 'sleep' ? 5 : 3), this);
      });
      break;
    }
    case 'buffDef': this.buff.def = P.dur; fx.ring(this.pos, a.color, 2.5); break;
    case 'untarget': this.buff.untarget = P.dur; fx.burst(this.pos.clone(), 0x9a7a5a, 20, 4); break;
    case 'leap': {
      this.vel.y = P.power; this.onGround = false; this.leapSlam = true;
      this.vel.addScaledVector(fwd, 5);
      break;
    }
    case 'thorns': this.buff.thorns = P.dur; fx.burst(center, a.color, 14, 3); break;
    case 'charm': {
      const t = this.isPlayer ? game.nearestWild(this.pos, 10, w => !w.wild.isFriend) : null;
      if (t) { game.addFriendship(t, P.amount, 'charm'); t.wild.hostile = false; t.status.fear = 0; fx.hearts(t); }
      else if (this.isPlayer) { game.ui.toast('Рядом никого нет', 'warn', 1); this.cds[id] = 1; this.en += a.energy; }
      if (!this.isPlayer && this.wild.target) this.wild.target.status.slow = 2;
      break;
    }
    case 'strike': this.attackCd = 0; this.meleeAttack(P.mult, P.wide); break;
    case 'regen': this.buff.regen = P.dur; this.regenRate = P.perSec; fx.ring(this.pos, a.color, 3); break;
    case 'decoy': game.spawnDecoy(this, P.dur); this.buff.stealth = Math.max(this.buff.stealth, 3); break;
    case 'orbs': this.buff.orbs = P.dur; fx.orbs(this, a.color, P.dur); break;
    case 'smoke': game.spawnSmoke(this, P.dur, P.radius); this.buff.stealth = Math.max(this.buff.stealth, P.dur * 0.6); break;
    case 'latch': case 'grab': if (!G.Grapple.start(this, a)) { this.cds[id] = 0.5; this.en += a.energy; } break;
  }
  return true;
};

// Анимации действий: какая поза у какого типа способности
G.ACT_BY_KIND = { cone: 'breath', projectile: 'shoot', beam: 'shoot', aoe: 'roar?', heal: 'cast', aura: 'cast', regen: 'cast', buffDef: 'brace', thorns: 'brace',
  poison: 'cast', stealth: 'cast', orbs: 'cast', charm: 'cast', decoy: 'cast', smoke: 'cast', meteor: 'cast', swim: 'cast', blink: 'blink', shadowStep: 'blink',
  strike: 'lunge', drain: 'lunge', dash: 'lunge', latch: 'lunge', grab: 'lunge', spin: 'spin', untarget: 'dig', leap: 'jump', fly: 'takeoff' };
G.ACT_DUR = { breath: 0.9, shoot: 0.5, roar: 1.0, stomp: 0.8, cast: 0.9, brace: 0.7, blink: 0.4, lunge: 0.45, spin: 0.6, dig: 0.8, jump: 0.5, takeoff: 0.6, dive: 0.7 };
C.playAct = function (type, dur) { this.act = { type, t: 0, dur: dur || G.ACT_DUR[type] || 0.8 }; this.anim.idleT = 0; this.idleAct = null; };
C.canSoar = function () { return !this.isPlayer && G.hasWings(this) && G.Life.canFly(this) && (!G.Meta || G.Meta.canFly(this)) && this.p.body !== 'fish'; };
C.seedPhase = function () { return this._ph == null ? (this._ph = Math.random() * 6) : this._ph; };
C.takeOff = function (dur) { this.buff.fly = dur; this.diveT = 0; this.vel.y = 8; this.onGround = false; this.takeoffT = 0.8; G.wingDust(this, 12); };
C.endFlight = function () {
  if (this.buff.fly <= 0) return;
  this.buff.fly = 0; this.diveT = 0;
  if (this.isPlayer) this.game.ui.toast('Приземление', 'info', 1);
};

// ---------- Обновление (общая физика) ----------
C.updateCommon = function (dt, wantDir, speedMul) {
  const game = this.game;
  if (!this.dead) { G.Life.tick(this, dt); if (G.Meta && game.meta) G.Meta.tick(this, dt); }
  for (const k in this.cds) if (this.cds[k] > 0) this.cds[k] -= dt;
  for (const k in this.status) if (this.status[k] > 0) this.status[k] -= dt;
  for (const k in this.buff) if (this.buff[k] > 0) this.buff[k] -= dt;
  if (this.attackCd > 0) this.attackCd -= dt;
  if (this.attackT > 0) { this.attackT += dt * 3.5; if (this.attackT >= 1) this.attackT = 0; }
  this.en = Math.min(this.maxEn(), this.en + dt * (5 + this.stat('energy') * 0.6) * (this.isPlayer && this.scared ? 0.5 : 1));
  if (this.buff.fly > 0 && (this.status.stun > 0 || this.status.sleep > 0 || this.buff.fly <= dt)) this.endFlight();
  if (this.status.burn > 0) { this.dotT = (this.dotT || 0) + dt; if (this.dotT > 0.7) { this.dotT = 0; this.damage(3 + (this.burnFrom ? this.burnFrom.atk() * 0.25 : 2), this.burnFrom, { color: 0xff6a1a, knock: 0 }); } }
  if (this.status.poison > 0) { this.dotP = (this.dotP || 0) + dt; if (this.dotP > 0.9) { this.dotP = 0; this.damage(2 + this.level, this.lastHitBy, { color: 0x8cff4a, knock: 0 }); } }
  if (this.buff.regen > 0) this.hp = Math.min(this.maxHp(), this.hp + this.maxHp() * (this.regenRate || 0.05) * dt);
  if (this.dead) return;
  if (this.grip) G.Grapple.holderTick(this, dt);

  const water = this.pos.y < G.WATER_Y - 0.25;
  let sp = this.speed() * (speedMul == null ? 1 : speedMul);
  if (this.status.slow > 0) sp *= 0.45;
  if (water && this.p.body !== 'fish') sp *= (this.buff.swim > 0 || this.abilities.indexOf('swim') >= 0) ? 1.5 : 0.55;
  else if (this.buff.swim > 0) sp *= 1.15;
  const flying = this.buff.fly > 0;
  if (flying) sp *= 1.7;
  if (this.leapT > 0) this.leapT -= dt;
  sp *= G.Survival.move(this, dt, water, flying);
  if (this.grip && (this.grip.mode === 'drag' || this.grip.mode === 'carcass')) sp *= 0.6; else if (this.grip && this.grip.mode === 'carry') sp *= 0.85;
  if (this.heldBy && this.heldBy.grip && this.heldBy.grip.mode === 'latch') sp *= 0.6;
  if (this.status.stun > 0 || this.status.root > 0 || this.status.sleep > 0 || this.buff.untarget > 0) sp = 0;

  const pinned = (this.heldBy || this.grip) && G.Grapple.pin(this, dt);
  if (!pinned) {
  // дикие обходят деревья и камни заранее, а не упираются в них
  if (!this.isPlayer && !this.remote && !flying && (wantDir.x || wantDir.z)) this.steerAround(wantDir);
  // крутые склоны и скалы: с когтями-крючьями можно карабкаться, без них — только по тропе или на крыльях
  this.climbing = false; this.steepBlocked = false;
  if (!this.remote && this.p.body !== 'fish' && !flying && !water && this.pos.y - G.heightAt(this.pos.x, this.pos.z) < 0.6 && (wantDir.x || wantDir.z)) {
    const wl = Math.hypot(wantDir.x, wantDir.z), ux = wantDir.x / wl, uz = wantDir.z / wl;
    const g = (G.heightAt(this.pos.x + ux * 0.6, this.pos.z + uz * 0.6) - G.heightAt(this.pos.x, this.pos.z)) / 0.6;
    const nx = this.pos.x + ux * 0.6, nz = this.pos.z + uz * 0.6;
    const onTrail = (G.LEDGES || []).some(L => G.dist2(nx, nz, L.x, L.z) < (L.step ? 3.4 : (L.r || 4) + 1.5)); // ступени тропы к уступам проходимы всегда
    if (Math.abs(g) > 1.6 && !onTrail) {
      if (G.canClimb(this)) {
        this.climbing = true; this.climbSlope = g; sp *= 0.55;
        if (this.isPlayer && !game.climbHint) { game.climbHint = true; game.ui.toast('Когти-крючья: ты карабкаешься по скале', 'info', 2.5); }
      } else if (g > 0) {
        wantDir = { x: 0, z: 0, y: wantDir.y }; this.vel.x *= 0.5; this.vel.z *= 0.5; this.steepBlocked = true;
        if (this.isPlayer && (game.steepHintT || 0) < game.time) { game.steepHintT = game.time + 20; game.ui.toast('Слишком круто. Обойди по тропе, взлети или выбери «когти-крючья» в конструкторе (Ступни)', 'warn', 3); }
      }
    }
  }
  if (G.Canopy && !flying && !water) G.Canopy.climb(this, wantDir, dt);
  const target = new THREE.Vector3(wantDir.x * sp, 0, wantDir.z * sp);
  // планирование: крылья не машут — тело несёт инерция, скорость набирается снижением, повороты широкие
  let glideAcc = 0;
  const hsNow = Math.hypot(this.vel.x, this.vel.z), wl = Math.hypot(wantDir.x, wantDir.z);
  this.gliding = false; this.fallGlide = false;
  if (this.isPlayer && flying && !this.onGround && !this.landing && !this.exhausted && !(this.diveT > 0) && (wantDir.y || 0) <= 0 && hsNow > 3) {
    this.gliding = true;
    const dx = wl > 0.1 ? wantDir.x / wl : this.vel.x / hsNow, dz = wl > 0.1 ? wantDir.z / wl : this.vel.z / hsNow;
    const sink = Math.max(0, -this.vel.y);
    const v = wl > 0.1 ? Math.min(sp * 1.9, sp * 1.05 + sink * 0.6) : Math.max(0, hsNow - 0.8);
    target.set(dx * v, 0, dz * v); glideAcc = 1.4;
  } else if (this.isPlayer && !flying && !this.onGround && !this.wingsFolded && !this.heldBy && !this.treeClimb && this.vel.y < -2 && G.hasWings(this) && G.Life.canFly(this) && (!G.Meta || G.Meta.canFly(this))) {
    // прыжок с высоты на раскрытых крыльях: скользишь вперёд, а не просто медленно падаешь
    this.fallGlide = true;
    const fx = wl > 0.1 ? wantDir.x / wl : Math.sin(this.yaw), fz = wl > 0.1 ? wantDir.z / wl : Math.cos(this.yaw);
    const v = Math.max(sp * 0.95, hsNow);
    target.set(fx * v, 0, fz * v); glideAcc = 1.8;
  }
  // инерция: крупные разгоняются и тормозят медленнее, торможение чуть резче разгона
  const heavy = 1 / Math.max(1, Math.sqrt(this.p.size * (this.gScale || 1)));
  const braking = target.lengthSq() < this.vel.x * this.vel.x + this.vel.z * this.vel.z;
  const accel = glideAcc || (flying ? 3.5 : this.onGround ? Math.max(4, 12 * heavy) : 4) * (braking ? 1.3 : 1);
  this.vel.x = G.damp(this.vel.x, target.x, this.dashT > 0 ? 1 : accel, dt);
  this.vel.z = G.damp(this.vel.z, target.z, this.dashT > 0 ? 1 : accel, dt);
  if (this.dashT > 0) this.dashT -= dt;

  // гравитация
  const ground = Math.max(G.Canopy ? G.Canopy.groundAt(this.pos.x, this.pos.z, this.pos.y) : G.heightAt(this.pos.x, this.pos.z),
    game.world.surfaceAt ? game.world.surfaceAt(this.pos.x, this.pos.z, this.pos.y, this.p.size * (this.gScale || 1)) : -1e9);   // камни, стены, колонны, брёвна
  // ныряльщики: под водой свободно плывут вверх, вниз и в любую сторону
  const swimmer = G.isSwimmer(this), top = G.swimTop(this);
  const diving = swimmer && !flying && ground < top - 0.3 && this.pos.y < G.WATER_Y - 0.1 && !(this.leapT > 0);
  this.diving = diving;
  if (diving) {
    let vy;
    if (this.isPlayer) vy = (wantDir.y || 0) * Math.max(2.5, sp * 0.8) + (this.p.body === 'fish' ? 0 : 0.6);
    else { const tg = this.swimTarget != null ? this.swimTarget : this.swimDepth != null ? this.swimDepth : top; vy = G.clamp((Math.max(ground + 0.4, Math.min(top, tg)) - this.pos.y) * 1.5, -4, 4); }
    this.vel.y = G.damp(this.vel.y, vy, 4, dt);
  } else if (flying) {
    let vy;
    if (this.isPlayer) vy = this.gliding ? ((wantDir.y || 0) < 0 ? -9 : -1.3 - Math.max(0, 6 - hsNow) * 0.25) : (wantDir.y || 0) * 7;
    else { const tg = this.flyTarget != null ? this.flyTarget : ground + 5 + Math.sin(this.anim.time * 0.7) * 1.5; vy = G.clamp((tg - this.pos.y) * 1.2, -6, 6); }
    if (this.exhausted) vy = Math.min(vy, -2.2);
    if (this.pos.y > Math.max(ground + 40, 90)) vy = Math.min(vy, 0);
    if (this.diveT > 0) this.diveT -= dt;
    else this.vel.y = G.damp(this.vel.y, vy + (this.gliding ? 0 : Math.sin(this.anim.time * 2.4) * 0.35), this.gliding ? 1.6 : 3, dt);
  } else if (this.treeClimb) {
    // держится когтями за ствол: скорость задаёт лазание
  } else {
    this.vel.y -= 22 * dt;
    if (this.climbing) this.vel.y = Math.max(this.vel.y, -4); // спускается по скале, а не падает
    // раскрытые крылья: планирование вниз вместо падения
    if (this.fallGlide && this.vel.y < -2.6) this.vel.y = G.damp(this.vel.y, -2.6, 6, dt);
  }
  if (this.unfoldT > 0) { this.unfoldT -= dt; if (this.unfoldT <= 0 && this.buff.fly > 0) { this.vel.y = 8; this.onGround = false; this.takeoffT = 0.8; G.wingDust(this, 16); } }
  const wasAir = !this.onGround, vyBefore = this.vel.y;
  this.pos.addScaledVector(this.vel, dt);
  if (diving && this.pos.y > top) { this.pos.y = top; this.vel.y = Math.min(0, this.vel.y); }
  const fl = water && !swimmer ? Math.max(ground, G.WATER_Y - 0.6 * this.p.size) : ground;
  if (this.pos.y <= fl) {
    const fallV = !this.onGround && !this.leapSlam && !this.thrownBy && !water && !flying && !(this.leapT > 0) ? -this.vel.y : 0;
    if (fallV > 17 && G.Meta && game.meta) G.Meta.fall(this, fallV);
    if (this.thrownBy && !this.onGround) { const by = this.thrownBy; this.thrownBy = null; this.damage(by.atk() * 1.2, by, { knock: 2 }); this.status.stun = Math.max(this.status.stun, 1.2); }
    if (!this.onGround && this.leapSlam) {
      this.leapSlam = false;
      game.fx.ring(this.pos, 0xffffff, 4);
      this.enemies().forEach(e => { if (e.pos.distanceTo(this.pos) < 4) e.damage(this.atk() * 0.9, this, { knock: 5 }); });
    }
    this.pos.y = fl; this.vel.y = Math.max(0, this.vel.y); this.onGround = true;
    if (wasAir && vyBefore < -6) this.anim.land = Math.min(1, -vyBefore / 16);
    if (wasAir && this._flewT > 0) { this.anim.land = Math.max(this.anim.land, 0.75); this._flewT = 0; G.wingDust(this, 12); }
    if (flying && this.isPlayer && wantDir.y < 0) this.endFlight();
  } else this.onGround = this.pos.y - fl < 0.05;
  if (!(flying && this.pos.y - ground > 6)) game.world.collide(this.pos, G.bodyR(this), this.p.size);
  if (G.Canopy) G.Canopy.collide(this);
  }

  // поворот по движению
  const hs = Math.hypot(this.vel.x, this.vel.z);
  this.moveAmount = pinned ? (this.heldBy ? 0.7 : 0.2) : this.treeClimb ? G.clamp(Math.abs(this.vel.y) / 2.4, 0, 1) : G.clamp(hs / Math.max(1, this.speed()), 0, 1.3);
  if (hs > 0.3 && this.status.stun <= 0 && (!this.faceLock || this.faceLock <= 0)) {
    const want = Math.atan2(this.vel.x, this.vel.z);
    // шагом поворачивает круто, на бегу и в полёте — широкой дугой
    const turnRate = flying ? 4 / (1 + hs * 0.04) * (this.rig.rudder ? 1.8 : 1) : Math.max(3, 10 / (1 + hs * 0.12));
    const dy = G.angleDiff(this.yaw, want) * Math.min(1, dt * turnRate);
    this.yaw += dy;
    this.anim.turn = G.damp(this.anim.turn, dy / Math.max(dt, 1e-3), 6, dt);
  } else this.anim.turn = G.damp(this.anim.turn, 0, 6, dt);
  {
  }
  if (this.faceLock > 0) this.faceLock -= dt;

  // анимация
  this.anim.time += dt;
  this.anim.phase += dt * (4 + this.speed() * 1.1) * this.moveAmount / Math.max(0.6, Math.sqrt(this.p.size)) * (this.treeClimb || this.climbing ? 0.6 : 1);
  // оглядывание: застенчивые и любопытные крутят головой
  this.anim.lookT -= dt;
  if (this.anim.lookT <= 0) {
    const shy = this.p.axes.bravery < -0.3, cur = this.p.axes.curiosity > 0.3;
    this.anim.lookT = shy ? 0.8 + Math.random() * 1.2 : cur ? 1.2 + Math.random() * 2 : 2.5 + Math.random() * 3;
    this.anim.lookTo = (shy || cur) ? (Math.random() - 0.5) * 1.6 : (Math.random() - 0.5) * 0.5;
  }
  // в повороте смотрит туда, куда поворачивает
  this.anim.look = (this.anim.lookTo || 0) * (1 - Math.min(1, Math.abs(this.anim.turn) * 0.3)) + G.clamp(this.anim.turn * 0.18, -0.6, 0.6);
  // действие и бездействие
  if (this.act) { this.act.t += dt / this.act.dur; if (this.act.t >= 1) this.act = null; }
  if (this.anim.land > 0) this.anim.land = Math.max(0, this.anim.land - dt * 3);
  if (this.takeoffT > 0) this.takeoffT -= dt;
  this._flewT = flying ? 1.2 : Math.max(0, (this._flewT || 0) - dt);
  if ((this._babyT = (this._babyT || 0) - dt) <= 0) { this._babyT = 1; this._nearBaby = !(this.wild && this.wild.isBaby) && (this.isPlayer || (this.wild && this.wild.isFriend)) && this.game.wilds.some(w => w.wild && w.wild.isBaby && w.wild.isFriend && !w.dead && w.pos.distanceTo(this.pos) < 3.5); }
  const W = this.wild, alert = W ? ['flee', 'attack', 'hunt'].indexOf(W.state) >= 0 || W.hostile : this.attackT > 0;
  const still = this.moveAmount < 0.08 && this.onGround && !this.act && this.status.sleep <= 0;
  if (!still) { this.anim.idleT = 0; if (this.idleAct && this.moveAmount > 0.15) this.idleAct = null; }
  else if (!this.idleAct) {
    this.anim.idleT += dt;
    if (this.anim.idleT > this.anim.idleNext) {
      this.anim.idleT = 0; this.anim.idleNext = 5 + Math.random() * 6;
      const legs = this.rig.body === 'quadruped' || this.rig.body === 'biped';
      const list = legs ? ['sniff', 'shake', 'stretch', 'sit'] : ['sniff', 'shake'];
      if (this.p.axes.playfulness > 0.3) list.push('hop');
      const type = list[Math.floor(Math.random() * list.length)];
      this.idleAct = { type, t: 0, dur: { sniff: 1.6, shake: 0.9, stretch: 1.8, sit: 5, hop: 0.7 }[type] };
    }
  }
  if (this.idleAct) { this.idleAct.t += dt / this.idleAct.dur; if (this.idleAct.t >= 1) this.idleAct = null; }
  if (this.restPose) { this.idleAct = null; this.anim.idleT = 0; }
  G.animateRig(this.rig, {
    phase: this.anim.phase, move: this.moveAmount, time: this.anim.time, pose: this.p.pose, axes: this.p.axes,
    style: this._sty || (this._sty = G.moveStyle(this.p)), tailStyle: this._tst || (this._tst = G.tailStyle(this.p)), swim: this.diving,
    air: !this.onGround && !this.diving && !this.treeClimb, glide: flying && (this.isPlayer ? this.gliding : !(hs < 2.6 || this.landing) && this.vel.y <= 0.5 && this.diveT <= 0), fly: flying && !this.onGround, hover: flying && !this.onGround && (hs < 2.6 || !!this.landing), landing: this.landK || 0, climb: this.treeClimb ? 2 : this.climbing ? 1 : 0, vy: this.vel.y, turn: this.anim.turn, land: this.anim.land,
    act: this.act && this.act.type, actK: this.act ? this.act.t : 0, idle: this.idleAct && this.idleAct.type, idleK: this.idleAct ? this.idleAct.t : 0, look: this.anim.look, attack: this.attackT, crouch: this.crouch, sleep: this.status.sleep > 0 || !!this.resting, posture: this.restPose || null,
    happy: this.wild && this.wild.isFriend, spd: hs, sizeK: this.p.size * (this.gScale || 1),
    takeoff: this.takeoffT > 0, alert, shield: this._nearBaby && (this.status.sleep > 0 || (this.idleAct && this.idleAct.type === 'sit') || this.moveAmount < 0.05),
    mood: this.status.fear > 0 || (W && W.state === 'flee') ? 'scared' : alert ? 'angry' : 'calm',
    spread: this.isPlayer && !this.wingsFolded && !this.treeClimb && !this.climbing, wingStretch: this.isPlayer && this.wingStretch,
    wingHurt: this.injury && this.injury.type === 'wing' ? (this.injury.side || 1) : 0, legHurt: this.injury && this.injury.type === 'leg' ? (this.injury.leg || 0) : -1, sprint: this.sprintWant && !this.exhausted && this.stam > 0,
  }, dt);
  G.wingFx(this);

  // визуальные эффекты состояний
  if (this.flashT > 0) { this.flashT -= dt; G.rigFlash(this.rig, 0xffffff, this.flashT > 0 ? 1.4 : 0); }
  const hidden = this.buff.stealth > 0 || this.buff.untarget > 0;
  if (hidden !== this._hidden) { this._hidden = hidden; G.rigOpacity(this.rig, hidden ? (this.isPlayer || this.isFriendly() ? 0.35 : 0.12) : 1); }
  if (this.buff.untarget > 0) this.rig.group.position.y = this.pos.y - 0.6 * this.p.size; else this.rig.group.position.copy(this.pos);
  this.rig.group.position.x = this.pos.x; this.rig.group.position.z = this.pos.z;
  if (this.buff.untarget <= 0) this.rig.group.position.y = this.pos.y;
  this.rig.group.rotation.y = this.yaw;
  if (G.Meta) G.Meta.limp(this);
  // под водой тело наклоняется по направлению плавания
  // лазание: по стволу тело почти вертикально, по скале наклонено вдоль склона
  this._clP = G.damp(this._clP || 0, this.treeClimb ? 1 : 0, 6, dt);
  const wantPitch = this.diving ? -G.clamp(Math.atan2(this.vel.y, Math.max(1, Math.hypot(this.vel.x, this.vel.z))), -0.9, 0.9)
    : this.treeClimb ? -1.2 : this.climbing ? -G.clamp(Math.atan(this.climbSlope || 0) * 0.55, -0.6, 0.6) : 0;
  if (this._clP > 0.01) { const f = G.hitCaps(this).r * 0.3 * this._clP; this.rig.group.position.x += Math.sin(this.yaw) * f; this.rig.group.position.z += Math.cos(this.yaw) * f; }
  if (wantPitch || this.rig.group.rotation.x) { this.rig.group.rotation.order = 'YXZ'; this.rig.group.rotation.x = G.damp(this.rig.group.rotation.x, wantPitch, 5, dt); }
  if (this.status.stun > 0 && !this._stars) { this._stars = true; game.fx.stars(this, this.status.stun); }
  if (this.status.stun <= 0) this._stars = false;
};

// ---------- Поведение диких ----------
C.onHurt = function (from) {
  const w = this.wild;
  if (!from) return;
  if (w.isFriend) { if (from !== this.game.player && from.wild) { w.state = 'attack'; w.target = from; } return; }
  if (from === this.game.player || (from.wild && from.wild.isFriend)) {
    if (w.friend > 0 && from === this.game.player) { w.friend = 0; }
    const a = this.p.axes;
    const brave = a.bravery + a.aggression * 0.6 + (this.hp / this.maxHp() - 0.5);
    w.hostile = true; w.lostT = 0;
    if (brave > -0.2) { w.state = 'attack'; w.target = from; }
    else { w.state = 'flee'; w.fleeFrom = from; G.Survival.alarm(this, from); }
  } else if (from.wild) {
    w.state = this.p.axes.bravery > 0 ? 'attack' : 'flee';
    w.target = from; w.fleeFrom = from;
    if (w.state === 'flee') G.Survival.alarm(this, from);
  }
};

C.updateWild = function (dt) {
  const game = this.game, w = this.wild, a = this.p.axes, player = game.player;
  if (this.dead) { this.updateCommon(dt, { x: 0, z: 0 }); return; }
  w.think -= dt;
  w.abilityT -= dt;
  if (w.petCd > 0) w.petCd -= dt;
  const dP = G.dist2(this.pos.x, this.pos.z, player.pos.x, player.pos.z);

  if (w.think <= 0) { w.think = 0.25 + w.r() * 0.15; this.decide(dP); }

  // движение по состоянию
  let dir = { x: 0, z: 0 }, mul = 0.45;
  const towards = (tx, tz, stopAt) => {
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d < (stopAt || 0.5)) return false;
    dir = { x: dx / d, z: dz / d }; return true;
  };
  const away = (tx, tz) => { const dx = this.pos.x - tx, dz = this.pos.z - tz, d = Math.hypot(dx, dz) || 1; dir = { x: dx / d, z: dz / d }; };
  this.crouch = false; this.resting = false;
  if (this.steepBlocked && w.state === 'wander') w.wanderTo = null;   // упёрся в кручу — идёт в другую сторону
  // цель залезла на дерево: древолаз лезет следом (по тому же стволу)
  this.climbAfter = null;
  const upTree = (t) => t && !t.dead && !(this.buff.fly > 0) && G.canClimb(this) && (t.treeClimb || this.treeClimb || G.Canopy.perchAt(t.pos.x, t.pos.z, t.pos.y)) && Math.abs(t.pos.y - this.pos.y) > 0.4;
  switch (w.state) {
    case 'wander':
      if (!w.wanderTo || G.dist2(this.pos.x, this.pos.z, w.wanderTo.x, w.wanderTo.z) < 1.5) {
        w.wanderWait = (w.wanderWait || 0) - dt;
        if (w.wanderWait <= 0) {
          const onPerch = w.perch && this.pos.y > G.heightAt(this.pos.x, this.pos.z) + 2;
          const ang = w.r() * Math.PI * 2, rad = onPerch ? w.r() * w.perch.r * 0.55 : 3 + w.r() * 10;
          let cx = onPerch ? w.perch.x : w.home.x, cz = onPerch ? w.perch.z : w.home.z;
          const flock = onPerch ? null : game.flockCenter(this);
          if (flock) { cx = (cx + flock.x * 2) / 3; cz = (cz + flock.z * 2) / 3; }
          w.wanderTo = { x: cx + Math.cos(ang) * rad, z: cz + Math.sin(ang) * rad };
          if (G.heightAt(w.wanderTo.x, w.wanderTo.z) < G.WATER_Y && this.p.body !== 'fish' && this.abilities.indexOf('swim') < 0) w.wanderTo = { x: w.home.x, z: w.home.z };
          if (this.p.body === 'fish' && !G.inWater(w.wanderTo.x, w.wanderTo.z)) w.wanderTo = { x: w.home.x, z: w.home.z };
          if (G.isSwimmer(this)) { const gh = G.heightAt(w.wanderTo.x, w.wanderTo.z); this.swimDepth = gh + 0.6 + w.r() * Math.max(0, G.WATER_Y - gh - 1.2); }
          w.wanderWait = 1 + w.r() * 3 * (1 - Math.max(0, a.playfulness));
        }
      } else towards(w.wanderTo.x, w.wanderTo.z);
      mul = 0.35 + Math.max(0, a.playfulness) * 0.25;
      if (a.bravery < -0.3) this.crouch = true;
      if (w.abilityT <= 0 && this.buff.fly <= 0 && w.r() < 0.25) this.aiAbility(['fly']);
      // крылатые дикие большую часть времени кружат над своим уступом
      if (this.buff.fly <= 0 && this.onGround && w.abilityT <= 0 && !w.isFriend && this.canSoar() && w.r() < 0.6) { w.abilityT = 4 + w.r() * 4; this.takeOff(10 + w.r() * 20); }
      break;
    case 'watch':
      this.faceTo(player.pos, dt);
      break;
    case 'approach': {
      const stop = 2.6 + this.rig.radius + player.rig.radius - (w.friend > 30 ? 0.8 : 0);
      if (!towards(player.pos.x, player.pos.z, stop)) this.faceTo(player.pos, dt);
      mul = a.bravery < -0.2 ? 0.3 : 0.5;
      this.crouch = a.bravery < -0.2;
      break;
    }
    case 'follow': {
      const stop = 3 + this.rig.radius + player.rig.radius;
      if (upTree(player)) { this.climbAfter = player; towards(player.pos.x, player.pos.z, 0.05); mul = 0.9; break; }
      if (!towards(player.pos.x - Math.sin(player.yaw) * 2, player.pos.z - Math.cos(player.yaw) * 2, stop)) this.faceTo(player.pos, dt);
      mul = dP > 12 ? 1.1 : 0.7;
      // игрок летит — крылатый друг взлетает и летит рядом, игрок сел — садится тоже
      if (player.buff.fly > 0 && this.canSoar()) { if (this.buff.fly <= 0) this.takeOff(3); else this.buff.fly = Math.max(this.buff.fly, 1.5); mul = 1.25; }
      if (dP > 45) { const s = game.findLand(player.pos.x - 3, player.pos.z - 3); this.pos.set(s.x, G.heightAt(s.x, s.z), s.z); }
      break;
    }
    case 'flee': {
      const src = w.fleeFrom || player;
      if (src && src.pos) away(src.pos.x, src.pos.z);
      // не убегаем в воду и за край мира
      const nx = this.pos.x + dir.x * 3, nz = this.pos.z + dir.z * 3;
      if ((G.inWater(nx, nz) !== (this.p.body === 'fish')) || Math.hypot(nx, nz) > G.WORLD_R - 4) dir = { x: -dir.z, z: dir.x };
      mul = 1.05;
      if (w.abilityT <= 0) this.aiAbility(['blink', 'shadowStep', 'dash', 'stealth', 'smoke', 'untarget', 'decoy', 'fly', 'leap', 'aoe']);
      break;
    }
    case 'avoidFire': {
      const f = game.world.nearestFire(this.pos.x, this.pos.z);
      if (f) away(f.f.x, f.f.z);
      mul = 0.8;
      break;
    }
    case 'attack': {
      const t = w.target;
      if (!t || t.dead) { w.state = 'wander'; break; }
      const d = G.dist2(this.pos.x, this.pos.z, t.pos.x, t.pos.z);
      const M = G.mouthAt(this), gap = G.hitDist(t, M.x, M.z), reach = G.meleeReach(this);
      // цель высоко (в воздухе, на скале, на дереве) и туда не забраться: ждёт внизу, потом бросает
      if (upTree(t)) { this.climbAfter = t; towards(t.pos.x, t.pos.z, 0.05); this.faceTo(t.pos, dt); mul = 0.9; w.outT = 0; break; }
      const high = !(this.buff.fly > 0) && !G.canReachY(this, t);
      w.outT = high || this.steepBlocked ? (w.outT || 0) + dt : 0;
      if (w.outT > 6) { w.state = 'wander'; w.target = null; w.hostile = false; w.outT = 0; break; }
      if (high) { if (d < 2.5 + this.rig.radius) away(t.pos.x, t.pos.z); else if (d > 5 + this.rig.radius) towards(t.pos.x, t.pos.z); this.faceTo(t.pos, dt); mul = 0.5; break; }
      if (gap > reach * 0.75) towards(t.pos.x, t.pos.z, 0.3);
      else {
        this.faceTo(t.pos, dt);
        if (this.attackCd <= 0 && !this.windup) { this.windup = 0.4; this.attackT = 0.001; }
      }
      mul = 1.0;
      if (w.abilityT <= 0) {
        if (this.hp < this.maxHp() * 0.45) this.aiAbility(['heal', 'regen', 'buffDef']);
        else if (d < 9) this.aiAbility(['latch', 'grab', 'cone', 'projectile', 'aoe', 'strike', 'dash', 'poison', 'orbs', 'leap', 'thorns', 'buffDef', 'charm', 'drain', 'beam', 'meteor', 'spin']);
      }
      break;
    }
    case 'hunt': {
      const t = w.target;
      if (!t || t.dead) { w.state = 'wander'; break; }
      const Mh = G.mouthAt(this), gapH = G.hitDist(t, Mh.x, Mh.z);
      if (upTree(t)) { this.climbAfter = t; towards(t.pos.x, t.pos.z, 0.05); mul = 0.9; w.outT = 0; break; }
      if (gapH > G.meleeReach(this) * 0.7) towards(t.pos.x, t.pos.z, 0.3);
      mul = 0.85;
      if (!G.canReachY(this, t) && !(this.buff.fly > 0)) { w.outT = (w.outT || 0) + dt; if (w.outT > 6) { w.state = 'wander'; w.target = null; w.outT = 0; } break; }
      if (gapH < G.meleeReach(this) && this.attackCd <= 0) {
        this.faceTo(t.pos, dt);
        this.attackCd = 1.3; this.attackT = 0.001;
        if (w.abilityT <= 0) this.aiAbility(['latch', 'grab', 'strike', 'drain']);
        else t.damage(this.atk() * 0.8, this, { knock: 2 });
      }
      break;
    }
    case 'forage': case 'eat': {
      const m = G.Survival.npcMove(this, dt, towards);
      if (m) { mul = m.mul; if (m.stop) dir = { x: 0, z: 0 }; }
      break;
    }
    case 'sleep': break;
    case 'life': {
      const m = G.WildLife.move(this, dt, towards, away);
      if (m) { mul = m.mul; if (m.stop) dir = { x: 0, z: 0 }; } else w.state = 'wander';
      break;
    }
  }
  // бег: убегающие и догоняющие тратят выносливость
  this.sprintWant = (w.state === 'flee' || w.state === 'hunt' || (w.state === 'attack' && w.target && G.dist2(this.pos.x, this.pos.z, w.target.pos.x, w.target.pos.z) > 4) || (w.state === 'follow' && dP > 10)) && this.stam > this.maxSt() * 0.15;
  if (this.windup > 0) {
    this.windup -= dt; dir = { x: 0, z: 0 };
    if (this.windup <= 0) { this.windup = 0; this.attackCd = 0; this.meleeAttack(1); }
  }
  if (this.status.fear > 0 && this.fearFrom) { away(this.fearFrom.pos.x, this.fearFrom.pos.z); mul = 1.1; }
  if (this.status.sleep > 0) dir = { x: 0, z: 0 };
  this.flyTarget = w.state === 'attack' && w.target && w.target.pos ? w.target.pos.y + 0.8 : w.state === 'follow' && player.buff.fly > 0 ? player.pos.y + 0.5 : w.state === 'wander' && this.canSoar() ? G.heightAt(this.pos.x, this.pos.z) + 9 + Math.sin(this.anim.time * 0.4 + this.seedPhase()) * 4 : null;
  this.swimTarget = (w.state === 'attack' || w.state === 'hunt' || w.state === 'follow' || w.state === 'approach') && (w.target || player) ? ((w.state === 'follow' || w.state === 'approach') ? player : w.target).pos.y + 0.3 : null;
  // рыбы не выбрасываются на берег
  if (this.p.body === 'fish' && G.inWater(this.pos.x, this.pos.z) && (dir.x || dir.z) && !G.inWater(this.pos.x + dir.x * 2, this.pos.z + dir.z * 2)) dir = { x: 0, z: 0 };
  this.updateCommon(dt, dir, mul);
};

G.isSwimmer = (c) => c.p.body === 'fish' || c.buff.swim > 0 || c.abilities.indexOf('swim') >= 0;
G.swimTop = (c) => c.p.body === 'fish' ? G.WATER_Y - 0.35 : G.WATER_Y - 0.6 * c.p.size;

C.faceTo = function (p, dt) {
  const want = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
  this.yaw += G.angleDiff(this.yaw, want) * Math.min(1, dt * 8);
  this.faceLock = 0.2;
};

C.aiAbility = function (kinds) {
  this.wild.abilityT = 2.5 + this.wild.r() * 3;
  const opts = this.equipped.filter(id => id && kinds.indexOf(G.ABILITY_BY_ID[id].kind) >= 0 && this.canUse(id));
  if (!opts.length) return;
  const id = opts[Math.floor(this.wild.r() * opts.length)];
  const t = this.wild.target;
  if (t) this.yaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
  this.useAbility(id);
};

// Решение раз в ~0.3 с: что делать, исходя из характера.
C.decide = function (dP) {
  const game = this.game, w = this.wild, a = this.p.axes, player = game.player, world = game.world;
  if (this.status.sleep > 0) return;

  // Друг: следует за игроком и помогает в бою.
  if (w.isFriend) {
    if (G.Life.babyThink(this)) return;
    if (G.Meta && G.Meta.roleThink(this, dP)) return;
    // ночью стая собирается у логова, если игрок рядом с ним
    if (game.den && world.isNight() && G.dist2(player.pos.x, player.pos.z, game.den.x, game.den.z) < 30 && w.state !== 'attack') { w.home = { x: game.den.x, z: game.den.z }; if (w.state !== 'eat' && w.state !== 'forage') w.state = 'wander'; return; }
    const enemy = player.combatTarget && !player.combatTarget.dead && player.combatTarget.wild && !player.combatTarget.wild.isFriend ? player.combatTarget : null;
    if (enemy && G.dist2(enemy.pos.x, enemy.pos.z, player.pos.x, player.pos.z) < 16) {
      if (w.state !== 'attack') {
        w.helpT -= 0.3;
        if (w.helpT <= 0) {
          w.helpT = 3;
          // иногда помогает: чаще, если верный и смелый
          if (w.r() < 0.35 + Math.max(0, a.loyalty) * 0.4 + Math.max(0, a.bravery) * 0.2) {
            w.state = 'attack'; w.target = enemy;
            game.ui.toast(this.p.name + ' помогает в бою!', 'good', 1.5);
          }
        }
      }
    } else if (w.state === 'attack' && (!w.target || w.target.dead || !w.target.wild || (!w.target.wild.hostile && !(w.role === 'hunter' && w.target.pos.distanceTo(this.pos) < 30)))) w.state = 'follow';
    if (w.state === 'forage' || w.state === 'eat') { if (dP > 30) w.state = 'follow'; return; }
    if (w.state !== 'attack' && G.Survival.npcThink(this)) return;
    if (w.stay && w.state !== 'attack') { w.home = { x: w.stay.x, z: w.stay.z }; w.state = 'wander'; return; }
    if (w.state !== 'attack') w.state = 'follow';
    // друг иногда приносит угощение
    w.giftT = (w.giftT == null ? 60 + w.r() * 60 : w.giftT) - 0.3;
    if (w.giftT <= 0 && dP < 10 && player.hunger < 60) { w.giftT = 90 + w.r() * 60; game.food++; game.ui.toast(this.p.name + ' принёс тебе ягоду 🍓', 'good', 2); game.fx.hearts(this); }
    return;
  }

  if (this.boss && G.Meta && G.Meta.bossThink(this, dP)) return;
  // Страхи: огонь (для лесных), испуг.
  if (this.status.fear > 0) { w.state = 'flee'; return; }
  const fire = world.nearestFire(this.pos.x, this.pos.z);
  if (fire && fire.d < 7 && this.p.element !== 'fire' && this.p.tags.indexOf('fire') < 0) { w.state = 'avoidFire'; return; }

  // Убегаем, если ранены и не храбры.
  if (w.state === 'attack' && this.hp < this.maxHp() * 0.28 && a.bravery < 0.5) {
    w.state = 'flee'; w.fleeFrom = w.target;
    game.ui.toastNear(this, this.p.name + ' убегает!');
    return;
  }

  // Видимость игрока
  const pl = player;
  let R = 15 * (1 - pl.stat('stealth') * 0.04) * (pl.crouch ? 0.55 : 1);
  if (pl.hasLight() && a.curiosity > 0.2) R *= 1.5; // светящихся замечают издалека
  if (!this.hasLight() && world.lightAt(this.pos.x, this.pos.z) < 0.15) R *= 0.8;
  if (G.Meta) R *= G.Meta.detectMul();
  const decoy = game.decoys.find(d => d.owner === pl && d.pos.distanceTo(this.pos) < R);
  const visible = !pl.dead && dP < R && pl.buff.stealth <= 0 && pl.buff.untarget <= 0 && !game.inSmoke(pl.pos);

  // Враждебные: преследуют или теряют.
  if (w.hostile) {
    if (decoy && (w.state === 'attack')) { w.target = decoy; return; }
    if (visible && dP < R * 1.8) { w.lostT = 0; if (w.state !== 'flee') { w.state = 'attack'; w.target = pl; } return; }
    w.lostT += 0.3;
    if (w.lostT > 5) {
      w.hostile = false; w.state = 'wander'; w.target = null;
      if (!w.escapedMsg && dP > 12) { w.escapedMsg = true; game.onEscaped(this); }
    }
    return;
  }
  if (w.state === 'flee' && w.fleeFrom && w.fleeFrom !== pl) {
    if (w.fleeFrom.dead || w.fleeFrom.pos.distanceTo(this.pos) > 14) w.state = 'wander'; else return;
  }
  if (w.state === 'attack' && w.target && w.target !== pl && !w.target.dead) { if (w.target.pos.distanceTo(this.pos) > 18 || w.r() < 0.01) { w.state = 'wander'; w.target = null; } return; } // драка с другим диким
  if (w.state === 'forage' || w.state === 'eat') { if (!visible || w.hostile || dP > 8) return; }
  if (G.Survival.npcThink(this)) return;
  // своя жизнь: сон, отдых, прогулки, игры, груминг, перекличка
  if (G.WildLife && G.WildLife.think(this, visible, dP)) return;
  // территория: задиры прогоняют чужаков от своего дома
  if (w.state === 'wander' && a.aggression > 0.45 && w.r() < 0.04) {
    const rival = game.wilds.find(o => o !== this && !o.dead && !o.wild.isFriend && o.p.size > this.p.size * 0.6 && o.p.size < this.p.size * 1.5 && (o.p.species === this.p.species || (o.p.diet === this.p.diet && this.p.diet === 'carnivore')) && G.dist2(o.pos.x, o.pos.z, w.home.x, w.home.z) < 12 && o.pos.distanceTo(this.pos) < 10);
    if (rival) { w.state = 'attack'; w.target = rival; rival.wild.state = rival.p.axes.bravery > 0.2 ? 'attack' : 'flee'; rival.wild.target = this; rival.wild.fleeFrom = this; game.ui.toastNear(this, this.p.name + ' прогоняет чужака со своей земли!', 'info'); return; }
  }

  // Хищники охотятся на мелких, мелкие убегают.
  if (a.aggression > 0.4 && w.r() < 0.05 && w.state === 'wander') {
    const prey = game.wilds.find(o => o !== this && !o.dead && !o.wild.isFriend && o.p.size < this.p.size * 0.7 && o.pos.distanceTo(this.pos) < 14);
    if (prey) { w.state = 'hunt'; w.target = prey; prey.wild.state = 'flee'; prey.wild.fleeFrom = this; G.Survival.alarm(prey, this); return; }
  }
  if (w.state === 'hunt') { if (!w.target || w.target.dead || w.target.pos.distanceTo(this.pos) > (this.hunger < 40 ? 32 : 20) || (this.exhausted && w.r() < 0.1) || w.r() < (this.hunger < 40 ? 0.003 : 0.02)) { w.state = 'wander'; w.target = null; } else if (!visible) return; }

  if (visible) {
    const scary = pl.p.size > this.p.size * 1.5 || (pl.lastAttackT != null && game.time - pl.lastAttackT < 4 && dP < 12);
    const moving = pl.moveAmount > 0.6 && !pl.crouch;
    const nearHome = G.dist2(pl.pos.x, pl.pos.z, w.home.x, w.home.z) < 7;
    // агрессивные нападают (или защищают территорию)
    if (w.friend < 40 && !(G.Meta && G.Meta.peaceful()) && ((a.aggression > 0.35 && a.bravery > -0.35 && !(scary && a.bravery < 0.3)) || (a.aggression > 0.05 && nearHome && dP < 6))) {
      w.hostile = true; w.state = 'attack'; w.target = pl; w.lostT = 0;
      game.ui.toastNear(this, this.p.name + ' нападает!', 'bad');
      return;
    }
    // застенчивые убегают
    const shyDist = pl.crouch ? 2.5 : 4 + (-a.bravery) * 5;
    if (a.bravery < -0.25 && w.friend < 30 && (scary || moving || dP < shyDist)) { w.state = 'flee'; w.fleeFrom = pl; return; }
    // любопытные и общительные подходят
    if (a.curiosity > 0.2 || a.sociability > 0.35 || w.friend > 20 || (pl.hasLight() && a.curiosity > 0)) { w.state = 'approach'; return; }
    if (dP < 8) { w.state = 'watch'; return; }
    w.state = 'wander';
    return;
  }
  if (w.state === 'flee' && dP > R * 1.3) w.state = 'wander';
  if (w.state === 'approach' || w.state === 'watch' || w.state === 'avoidFire') w.state = 'wander';
  // Без света в темноте неуютно: тянутся к свету.
  if (w.state === 'wander' && !this.hasLight() && world.lightAt(this.pos.x, this.pos.z) < 0.1 && w.r() < 0.1) {
    const L = world.nearestLight(this.pos.x, this.pos.z);
    if (L) { w.home = { x: L.x + (w.r() - 0.5) * 8, z: L.z + (w.r() - 0.5) * 8 }; }
  }
};

C.dispose = function () {
  this.game.scene.remove(this.rig.group);
  this.rig.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  this.rig.mats.forEach(m => m.dispose());
};
