// Лес великанов: огромные деревья с ветвями-площадками и полками-трутовиками.
// На площадки можно сесть с полёта (L), забраться по стволу когтями-крючьями, там живут летуны и древолазы.
'use strict';

G.Canopy = {
  trees: [],   // { x, z, y, r, h }
  perches: [], // { x, z, y, r, tree }

  place(W, put, free, r) {
    this.trees = []; this.perches = []; this._gn = -1;
    const Z = G.ZONES.canopy; if (!Z) return;
    const names = ['giant_tree_0', 'giant_tree_1'].filter(n => W.lib.has(n));
    if (!names.length) return;
    const want = 9;
    for (let i = 0, t = 0; i < want && t < 900; t++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 46;
      const x = Z.x + Math.cos(a) * d, z = Z.z + Math.sin(a) * d;
      if (G.zoneAt(x, z) !== 'canopy' || G.heightAt(x, z) < G.WATER_Y + 1.2) continue;
      if (this.trees.some(T => Math.hypot(T.x - x, T.z - z) < 24) || !free(x, z, 8)) continue;
      if ((G.RIVER || []).some(p => Math.hypot(p[0] - x, p[1] - z) < 14)) continue;
      const name = names[i % names.length], s = 0.85 + r() * 0.3, rot = r() * Math.PI * 2;
      const P = W.lib.get(name), y = G.heightAt(x, z);
      put(name, x, z, s, { rot });
      const wc = W.colliders[W.colliders.length - 1]; if (wc && wc.x === x && wc.z === z) wc.canopy = true;   // ствол толкает Canopy.collide, сужаясь кверху
      const T = { x, z, y, r: (P.trunk ? P.trunk[0] : 3.4) * s, h: (P.trunk ? P.trunk[1] : 44) * s, name };
      this.trees.push(T);
      const c = Math.cos(rot), sn = Math.sin(rot);
      for (const q of P.perches || []) {
        // поворот как у Euler(0, rot, 0): x' = x·cos + z·sin, z' = −x·sin + z·cos
        const px = q[0] * c + q[2] * sn, pz = -q[0] * sn + q[2] * c;
        this.perches.push({ x: x + px * s, z: z + pz * s, y: y + q[1] * s, r: q[3] * s, tree: T, h: q[1] * s });
      }
      i++;
    }
    if (this.trees.length) {
      const big = this.trees.reduce((a, b) => (b.h > a.h ? b : a));
      W.landmarks.push({ name: 'Дерево-великан', zone: 'canopy', x: big.x, z: big.z, r: 12 });
    }
    // часть площадок занята гнёздами — там селятся летуны. Гнёзда у самого ствола: дальние площадки
    // закрыты кронами, а к ближним можно и подлететь сбоку, и подняться по стволу когтями
    this.perches.filter(p => p.h > 12 && Math.hypot(p.x - p.tree.x, p.z - p.tree.z) < p.tree.r + 2.4).forEach((p, k) => {
      if (k % 3 === 1) { put('nest', p.x, p.z, Math.min(1, p.r * 0.6), { y: p.y - 0.05, noCollide: true }); W.nests.push({ x: p.x, z: p.z, y: p.y, egg: null, tree: true }); }
    });
  },

  // развилки больших обычных деревьев (там же, где кончается лазание по стволу); в части — гнёзда летунов
  addForks(W, put, r) {
    let n = 0;
    for (const k of W.colliders) {
      if (!k.tree || k.canopy || k.tree.h < 10.5) continue;
      const T = k.T || (k.T = { x: k.x, z: k.z, y: k.tree.y, r: k.r, h: k.tree.h, small: true });
      const y = T.y + T.h * 0.62;
      this.perches.push({ x: k.x, z: k.z, y, r: k.r + 1.7, tree: T, h: y - T.y, fork: true });
      if (n < 30 && r() < 0.18) {
        n++;
        const a = r() * Math.PI * 2, d = k.r + 0.75, nx = k.x + Math.cos(a) * d, nz = k.z + Math.sin(a) * d;
        put('nest', nx, nz, 0.8, { y: y - 0.05, noCollide: true });
        W.nests.push({ x: nx, z: nz, y, egg: null, tree: true });
      }
    }
  },

  // земля с учётом площадок: стоишь на ветке, если ты не ниже её верха
  // площадки по клеткам 16 м: их сотни, а проверяются каждый кадр
  cell(x, z) {
    if (this._gn !== this.perches.length) {
      this._gn = this.perches.length; this._grid = new Map();
      for (const p of this.perches) {
        const R = p.r + 0.5;
        for (let i = Math.floor((p.x - R) / 16); i <= Math.floor((p.x + R) / 16); i++) for (let j = Math.floor((p.z - R) / 16); j <= Math.floor((p.z + R) / 16); j++) {
          const k = i + ',' + j; let a = this._grid.get(k); if (!a) this._grid.set(k, a = []); a.push(p);
        }
      }
    }
    return this._grid.get(Math.floor(x / 16) + ',' + Math.floor(z / 16));
  },
  groundAt(x, z, y) {
    let g = G.heightAt(x, z);
    if (y == null || !this.perches.length) return g;
    const list = this.cell(x, z); if (!list) return g;
    for (const p of list) {
      if (p.y <= g || y < p.y - 0.75) continue;
      const dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz < p.r * p.r) g = p.y;
    }
    return g;
  },
  perchAt(x, z, y) {
    const list = this.perches.length && this.cell(x, z); if (!list) return null;
    for (const p of list) if (Math.abs(y - p.y) < 0.3 && Math.hypot(x - p.x, z - p.z) < p.r) return p;
    return null;
  },

  // стволы мешают на любой высоте (обычные препятствия выше 6 м летуну не мешают)
  collide(c) {
    if (!this.trees.length) return null;
    const pos = c.pos, rad = G.bodyR(c);
    let hit = null;
    for (const T of this.trees) {
      if (pos.y > T.y + T.h) continue;
      const tr = T.r * Math.max(0.35, 1 - (pos.y - T.y) / (T.h * 1.25)) + 0.1;
      const dx = pos.x - T.x, dz = pos.z - T.z, d = Math.hypot(dx, dz), min = tr + rad;
      if (d < min && d > 1e-4) { pos.x = T.x + dx / d * min; pos.z = T.z + dz / d * min; hit = { T, nx: dx / d, nz: dz / d, d }; }
    }
    return hit;
  },

  // лазание по стволу: с когтями-крючьями, упираясь в ствол, ползёшь вверх; без движения — держишься
  // обычные деревья рядом (кроме великанов) — как стволы для лазания
  smallTrees(c) {
    const W = c.game && c.game.world, out = [];
    if (!W || !W.grid) return out;
    const cx = Math.floor(c.pos.x / 8), cz = Math.floor(c.pos.z / 8);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = W.grid.get((cx + i) + ',' + (cz + j)); if (a) for (const k of a) if (k.tree && !k.canopy) out.push(k.T || (k.T = { x: k.x, z: k.z, y: k.tree.y, r: k.r, h: k.tree.h, small: true })); }
    return out;
  },

  climb(c, wantDir, dt) {
    c.treeClimb = false;
    if (c.climbCool > 0) { c.climbCool -= dt; return; }   // только что спрыгнул — не цепляемся снова
    if (c.buff.fly > 0) return;
    const chase = !c.isPlayer && c.climbAfter && G.canClimb(c) ? c.climbAfter : null;   // дикий лезет за целью
    if (!c.isPlayer && !chase && !(c.wild && c.wild.perch && c.pos.y < c.wild.perch.y + 0.2)) return;
    const pos = c.pos, rad = G.bodyR(c);
    const list = (c.isPlayer || chase) && G.canClimb(c) ? this.trees.concat(this.smallTrees(c)) : this.trees;
    if (!list.length) return;
    for (const T of list) {
      // небольшое дерево: лезем до развилки под кроной и держимся там
      const topY = T.small ? T.y + T.h * 0.62 : T.y + T.h * 0.9;
      if (pos.y > topY + 0.05 || pos.y < T.y - 4) continue;
      const tr = T.small ? T.r + 0.05 : T.r * Math.max(0.35, 1 - (pos.y - T.y) / (T.h * 1.25)) + 0.1;
      const dx = pos.x - T.x, dz = pos.z - T.z, d = Math.hypot(dx, dz);
      if (d > tr + rad + 0.35) continue;
      const into = -(wantDir.x * dx + wantDir.z * dz) / (d || 1);
      const onBranch = pos.y > this.groundAt(pos.x, pos.z, pos.y) + 0.3;
      if (!G.canClimb(c)) {
        if (into > 0.5 && c.isPlayer && (c.game.treeHintT || 0) < c.game.time) { c.game.treeHintT = c.game.time + 25; c.game.ui.toast('По стволу великана можно забраться с когтями-крючьями (Ступни в конструкторе) или долететь до ветвей', 'info', 3.5); }
        return;
      }
      const dy = chase ? chase.pos.y - pos.y : 0;
      if (chase ? (dy > 0.4 || onBranch) && Math.hypot(chase.pos.x - T.x, chase.pos.z - T.z) < tr + 4 : into > 0.4 || (onBranch && into > -0.2)) {
        c.treeClimb = true; c.climbTree = T;
        c.vel.y = chase ? (dy > 0.3 && pos.y < topY ? 3.2 : dy < -0.6 ? -3 : 0) : into > 0.4 && pos.y < topY ? 3.2 : 0;
        if (pos.y > topY) pos.y = topY;
        c.vel.x *= 0.3; c.vel.z *= 0.3;
        c.yaw = Math.atan2(-dx, -dz);
        if (c.isPlayer && !c.game.treeClimbHint) { c.game.treeClimbHint = true; c.game.ui.toast('Ты карабкаешься по стволу. Отпусти — повиснешь, Пробел — спрыгнуть', 'info', 3); }
        return;
      }
    }
  },

  // ближайшая площадка впереди-внизу для приземления
  landingSpot(c, R) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let best = null, bs = -1e9;
    for (const p of this.perches) {
      const dx = p.x - c.pos.x, dz = p.z - c.pos.z, d = Math.hypot(dx, dz), dy = c.pos.y - p.y;
      if (d > R || dy < -2.5 || dy > 16) continue;
      const ahead = (dx * fx + dz * fz) / (d || 1);
      const s = ahead * 6 - d - Math.abs(dy) * 0.4 + p.r * 2;
      if (s > bs) { bs = s; best = { x: p.x, z: p.z, y: p.y, perch: p }; }
    }
    return best;
  },
};
