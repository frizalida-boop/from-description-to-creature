// Жизненный цикл: рост (≈10 минут), пол, гнёзда и яйца, детёныши, логово стаи.
'use strict';

G.GROW_TIME = 600;          // секунд от детёныша до 100%
G.HATCH_TIME = 180;         // яйцо вылупляется через 3 минуты
G.MAX_EGGS = 3;
G.STAGES = [
  { at: 0, name: 'детёныш' },
  { at: 0.25, name: 'подросток' },
  { at: 0.75, name: 'взрослый' },
];
G.stageOf = (g) => g >= 0.75 ? 2 : g >= 0.25 ? 1 : 0;
G.growScale = (g) => 0.4 + 0.6 * Math.min(1, g / 0.75);
G.growPower = (g) => 0.55 + 0.45 * Math.min(1, g / 0.75);

// Из чего вьёт гнездо: птицы и крылатые — прутья и ветки, мелкие и холоднокровные — мох, крупные — ветки с мхом.
G.nestStyle = function (p) {
  const sp = p.species, b = p.body;
  if (b === 'bird' || ['dragon', 'phoenix', 'owl', 'bat'].indexOf(sp) >= 0) return { id: 'twigs', name: 'прутьев и веток', twig: 1, moss: 0.25 };
  if (b === 'insect' || b === 'serpent' || b === 'fish' || ['mouse', 'frog', 'lizard', 'hedgehog', 'turtle', 'rabbit', 'gnome'].indexOf(sp) >= 0) return { id: 'moss', name: 'мха и листьев', twig: 0.25, moss: 1 };
  return { id: 'mixed', name: 'веток и мха', twig: 0.8, moss: 0.7 };
};

G.Life = {
  init(c, opts) {
    const p = c.p;
    c.sex = opts.sex || p.sex || (Math.random() < 0.5 ? 'f' : 'm');
    if (opts.growth != null) c.growth = opts.growth;
    else if (c.isPlayer) c.growth = 0;
    else { const r = Math.random(); c.growth = r < 0.1 ? Math.random() * 0.25 : r < 0.3 ? 0.25 + Math.random() * 0.5 : 0.75 + Math.random() * 0.25; }
    c.layCd = 0;
    c.rig.h0 = c.rig.height; c.rig.r0 = c.rig.radius;
    this.applyScale(c);
  },
  applyScale(c) {
    const s = G.growScale(c.growth);
    c.gScale = s;
    c.rig.height = c.rig.h0 * s; c.rig.radius = c.rig.r0 * s;
    if (!c.dead && c.removeT == null) c.rig.group.scale.setScalar(s);
  },
  // Каждый кадр из updateCommon.
  tick(c, dt) {
    if (c.growth >= 1) return;
    const fed = c.hunger > 25 && c.thirst > 15;
    if (!fed) { if (c.isPlayer && !c._growWarn) { c._growWarn = true; c.game.ui.toast('Ты голоден и не растёшь. Поешь!', 'warn', 3); } return; }
    c._growWarn = false;
    const before = G.stageOf(c.growth), half = c.growth < 0.5;
    c.growth = Math.min(1, c.growth + dt / G.GROW_TIME * (c.wild && c.wild.isBaby ? 1.15 : 1));
    c._scT = (c._scT || 0) - dt;
    if (c._scT <= 0) { c._scT = 0.5; const hp = c.hp / c.maxHp(); this.applyScale(c); c.hp = Math.min(c.maxHp(), hp * c.maxHp()); }
    const after = G.stageOf(c.growth);
    if (after !== before) this.onStage(c, after);
    if (half && c.growth >= 0.5 && c.isPlayer && c.sex === 'm') c.game.ui.toast('Рост 50%: теперь ты можешь строить логово для стаи (' + G.keyName(G.Input.bindings.den) + ').', 'good', 5);
  },
  onStage(c, st) {
    const game = c.game;
    game.fx.burst(c.pos.clone().add(new THREE.Vector3(0, c.rig.height, 0)), 0xfff27a, 16, 3);
    if (c.isPlayer) {
      G.Audio.play('discover');
      if (st === 1) game.ui.toast('Ты подрос — теперь ты подросток!' + (c.abilities.indexOf('flight') >= 0 ? ' Теперь можно летать.' : ''), 'good', 5);
      if (st === 2) game.ui.toast('Ты взрослый!' + (c.sex === 'f' ? ' Построй гнездо (' + G.keyName(G.Input.bindings.nest) + ') и откладывай яйца (' + G.keyName(G.Input.bindings.interact) + ' у гнезда).' : ''), 'good', 6);
    } else if (c.wild.isBaby) {
      if (st === 1) game.ui.toast(c.p.name + ' подрос и теперь ходит за тобой.', 'good', 3);
      if (st === 2) { c.wild.isBaby = false; game.ui.toast(c.p.name + ' вырос и вступил в твою стаю!', 'good', 4); game.fx.hearts(c); }
    }
  },
  canFly(c) { return c.growth >= 0.25; },
  stageName(c) { return G.STAGES[G.stageOf(c.growth)].name; },

  // ---------- Гнездо ----------
  makeNestMesh(style, size) {
    const g = new THREE.Group();
    const twigM = new THREE.MeshStandardMaterial({ color: 0x5a3f28, roughness: 1, flatShading: true });
    const mossM = new THREE.MeshStandardMaterial({ color: 0x3e6a2e, roughness: 1, flatShading: true });
    const R = 0.55 + size * 0.5;
    const nT = Math.round(26 * style.twig) + 4;
    for (let i = 0; i < nT; i++) {
      const a = i / nT * Math.PI * 2 + Math.random() * 0.3, L = R * (0.9 + Math.random() * 0.6);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * (1 + size * 0.4), 0.035 * (1 + size * 0.4), L, 4), twigM);
      m.position.set(Math.cos(a) * R * 0.85, 0.12 + (i % 3) * 0.07, Math.sin(a) * R * 0.85);
      m.rotation.order = 'YXZ'; m.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.5, -a + (Math.random() - 0.5) * 0.5, 0);
      g.add(m);
    }
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.78, R * 0.6, 0.14, 12), style.moss > 0.5 ? mossM : new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 1, flatShading: true }));
    bed.position.y = 0.08; g.add(bed);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.82, 0.09 + size * 0.04, 5, 16), twigM);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.2; rim.scale.z = 1.6; g.add(rim);
    if (style.moss > 0) {
      const nM = Math.round(10 * style.moss);
      for (let i = 0; i < nM; i++) { const a = Math.random() * 6.28; const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + Math.random() * 0.12, 0), mossM); b.position.set(Math.cos(a) * R * 0.8, 0.18, Math.sin(a) * R * 0.8); b.scale.y = 0.6; g.add(b); }
    }
    g.userData.R = R;
    return g;
  },
  makeEggMesh(col) {
    const c = new THREE.Color(col).lerp(new THREE.Color(0xf4ecd8), 0.55);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 9), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    m.scale.set(0.85, 1.15, 0.85);
    for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.CircleGeometry(0.025 + Math.random() * 0.02, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.5), side: THREE.DoubleSide })); const a = Math.random() * 6.28, b = (Math.random() - 0.5) * 2; s.position.set(Math.cos(a) * 0.165 * Math.cos(b * 0.6), Math.sin(b * 0.6) * 0.165, Math.sin(a) * 0.165 * Math.cos(b * 0.6)); s.lookAt(s.position.clone().multiplyScalar(2)); m.add(s); }
    return m;
  },
  // Можно ли тут строить: суша, не круто, не внутри дерева.
  spotOk(game, x, z, rad) {
    const h = G.heightAt(x, z);
    if (h < G.WATER_Y + 0.2) return { ok: false, why: 'в воде нельзя' };
    const sl = Math.max(Math.abs(G.heightAt(x + 0.8, z) - h), Math.abs(G.heightAt(x, z + 0.8) - h), Math.abs(G.heightAt(x - 0.8, z) - h), Math.abs(G.heightAt(x, z - 0.8) - h));
    if (sl > 0.45) return { ok: false, why: 'слишком круто' };
    const p = new THREE.Vector3(x, 0, z), q = p.clone(); game.world.collide(q, rad);
    if (q.distanceTo(p) > 0.05) return { ok: false, why: 'мешает дерево или камень' };
    const W = game.world;
    const ledge = (G.LEDGES || []).some(L => Math.hypot(L.x - x, L.z - z) < L.r) || (G.PILLARS || []).some(P => Math.hypot(P[0] - x, P[1] - z) < P[2]);
    const cave = W.caves.some(c => Math.hypot(c.x - x, c.z - z) < c.r + 1);
    const busy = [game.nest, game.den].some(o => o && Math.hypot(o.x - x, o.z - z) < o.mesh.userData.R + rad + 0.5);
    if (busy) return { ok: false, why: 'тут уже есть гнездо или логово' };
    return { ok: true, safe: ledge || cave, where: ledge ? 'уступ высоко в горах' : cave ? 'пещера' : null };
  },

  // Режим выбора места: призрак перед существом, клавиша ещё раз — строить.
  startPlace(game, kind) {
    const pl = game.player, L = this;
    if (pl.heldBy || pl.buff.fly > 0) { game.ui.toast('Сначала встань на землю', 'warn', 1.5); return; }
    if (kind === 'den') {
      if (pl.sex === 'f') { game.ui.toast('Самки не строят логово — его строят самцы. Ты можешь вить гнездо и откладывать яйца.', 'warn', 4); return; }
      if (pl.growth < 0.5) { game.ui.toast('Логово можно строить с 50% роста (сейчас ' + Math.floor(pl.growth * 100) + '%)', 'warn', 3); return; }
    }
    if (game.placing && game.placing.kind === kind) { this.confirmPlace(game); return; }
    this.cancelPlace(game);
    const style = G.nestStyle(pl.p);
    const mesh = kind === 'den' ? this.makeDenMesh(pl.p.size) : this.makeNestMesh(style, pl.p.size);
    mesh.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } });
    game.scene.add(mesh);
    game.placing = { kind, mesh, style };
    game.ui.toast((kind === 'den' ? 'Выбери место для логова' : 'Выбери место для гнезда из ' + style.name) + ': подойди и нажми ' + G.keyName(G.Input.bindings[kind]) + ' ещё раз. Уступы в горах и пещеры — самые безопасные места. Esc — отмена.', 'info', 5);
  },
  cancelPlace(game) {
    if (!game.placing) return;
    game.scene.remove(game.placing.mesh);
    game.placing = null;
  },
  updatePlace(game) {
    const P = game.placing; if (!P) return;
    const pl = game.player, f = pl.forward();
    const x = pl.pos.x + f.x * (1.4 + pl.rig.radius * 1.5), z = pl.pos.z + f.z * (1.4 + pl.rig.radius * 1.5);
    P.x = x; P.z = z; P.check = this.spotOk(game, x, z, P.mesh.userData.R * 0.7);
    P.mesh.position.set(x, G.heightAt(x, z), z);
    const col = P.check.ok ? (P.check.safe ? 0x7fffd4 : 0x9dff7a) : 0xff5a5a;
    P.mesh.traverse(o => { if (o.isMesh) o.material.emissive = new THREE.Color(col).multiplyScalar(0.35); });
  },
  confirmPlace(game) {
    const P = game.placing, pl = game.player;
    if (!P.check || !P.check.ok) { game.ui.toast('Тут нельзя: ' + (P.check ? P.check.why : ''), 'warn', 1.5); return; }
    this.cancelPlace(game);
    // строим: стоять на месте несколько секунд
    pl.building = { kind: P.kind, x: P.x, z: P.z, t: 0, dur: P.kind === 'den' ? 6 : 4, style: P.style, safe: P.check.safe, where: P.check.where };
    game.ui.toast(P.kind === 'den' ? 'Строишь логово…' : 'Вьёшь гнездо из ' + P.style.name + '…', 'info', 2);
  },
  updateBuild(game, dt) {
    const pl = game.player, b = pl.building; if (!b) return;
    if (pl.moveAmount > 0.3 || pl.heldBy || pl.dead) { pl.building = null; game.ui.toast('Стройка прервана', 'warn', 1.5); return; }
    b.t += dt;
    b.dustT = (b.dustT || 0) - dt;
    if (b.dustT <= 0) { b.dustT = 0.5; pl.playAct('dig', 0.6); game.fx.burst(new THREE.Vector3(b.x, G.heightAt(b.x, b.z) + 0.3, b.z), b.kind === 'den' ? 0x6a5a48 : b.style.moss > 0.5 ? 0x4e7a3e : 0x7a5a38, 6, 2); }
    if (b.t >= b.dur) {
      pl.building = null;
      if (b.kind === 'den') this.placeDen(game, b.x, b.z, true);
      else this.placeNest(game, b.x, b.z, b.style, pl.p.size, [], true, b.safe);
      G.Audio.play('discover');
    }
  },
  placeNest(game, x, z, style, size, eggs, announce, safe) {
    const old = game.nest;
    if (old) { if (old.eggs.length) { game.ui.toast('У тебя уже есть гнездо с яйцами — старое остаётся', 'warn', 2.5); } else this.removeNest(game); }
    if (game.nest) return;
    const mesh = this.makeNestMesh(style, size);
    mesh.position.set(x, G.heightAt(x, z), z);
    game.scene.add(mesh);
    const n = { x, z, style, size, mesh, eggs: [], safe: !!safe };
    game.nest = n;
    (eggs || []).forEach(e => this.addEgg(game, e.col, e.t, e.passport));
    if (announce) game.ui.toast('Гнездо готово!' + (safe ? ' Это безопасное место — яйца здесь не трогают.' : '') + (game.player.sex === 'f' ? (game.player.growth >= 0.75 ? ' Нажми ' + G.keyName(G.Input.bindings.interact) + ' у гнезда, чтобы отложить яйцо.' : ' Яйца можно откладывать, когда вырастешь (75%).') : ' Самки из твоей стаи будут откладывать сюда яйца.'), 'good', 5);
  },
  removeNest(game) {
    const n = game.nest; if (!n) return;
    game.scene.remove(n.mesh); n.removed = true;
    game.nest = null;
  },
  addEgg(game, col, t, passport) {
    const n = game.nest; if (!n || n.eggs.length >= G.MAX_EGGS) return false;
    const m = this.makeEggMesh(col);
    const i = n.eggs.length, a = i * 2.1 + 0.4, R = n.mesh.userData.R * 0.32;
    m.position.set(Math.cos(a) * R, 0.3, Math.sin(a) * R);
    m.rotation.z = (Math.random() - 0.5) * 0.5;
    n.mesh.add(m);
    n.eggs.push({ col, t: t || 0, mesh: m, passport });
    return true;
  },
  // Самка-игрок откладывает яйцо (F у гнезда).
  tryLay(game) {
    const pl = game.player, n = game.nest;
    if (!n || Math.hypot(n.x - pl.pos.x, n.z - pl.pos.z) > 2.6 + pl.rig.radius) return false;
    if (pl.sex !== 'f') { game.ui.toast('Яйца откладывают самки. Самки из твоей стаи принесут яйца сами.', 'info', 3); return true; }
    if (pl.growth < 0.75) { game.ui.toast('Яйца можно откладывать, когда вырастешь до 75% (сейчас ' + Math.floor(pl.growth * 100) + '%)', 'warn', 3); return true; }
    if (n.eggs.length >= G.MAX_EGGS) { game.ui.toast('В гнезде уже ' + G.MAX_EGGS + ' яйца — больше нельзя', 'warn', 2); return true; }
    if (pl.layCd > 0) { game.ui.toast('Следующее яйцо — через ' + Math.ceil(pl.layCd) + ' с', 'warn', 1.5); return true; }
    if (pl.hunger < 40) { game.ui.toast('Слишком голодна, чтобы отложить яйцо — поешь', 'warn', 2.5); return true; }
    pl.hunger -= 15; pl.layCd = 20;
    this.addEgg(game, pl.p.colors.secondary, 0, this.childPassport(pl.p, null));
    pl.playAct('brace', 0.8);
    G.Audio.play('heal');
    game.ui.toast('Яйцо отложено (' + n.eggs.length + '/' + G.MAX_EGGS + '). Через 3 минуты вылупится детёныш.', 'good', 3);
    return true;
  },
  // Яйцо от самки из стаи (когда игрок — самец).
  npcLay(c) {
    const game = c.game, n = game.nest;
    if (!n || n.eggs.length >= G.MAX_EGGS || c.layCd > 0) return;
    c.layCd = 40; c.hunger -= 12;
    this.addEgg(game, c.p.colors.secondary, 0, this.childPassport(game.player.p, c.p));
    game.ui.toast(c.p.name + ' отложила яйцо в твоё гнездо (' + n.eggs.length + '/' + G.MAX_EGGS + ')', 'good', 3);
    game.fx.hearts(c);
  },
  // Паспорт детёныша: в родителя, с небольшой разницей в окраске.
  childPassport(a, b) {
    const p = JSON.parse(JSON.stringify(a));
    delete p.drawing; if (a.drawing) p.drawing = a.drawing;
    const r = Math.random;
    const mix = (x, y) => { const c = new THREE.Color(x); if (y != null) c.lerp(new THREE.Color(y), 0.5); const o = {}; c.getHSL(o); c.setHSL((o.h + (r() - 0.5) * 0.04 + 1) % 1, o.s, G.clamp(o.l + (r() - 0.5) * 0.12, 0.05, 0.9)); return c.getHex(); };
    p.colors.primary = mix(a.colors.primary, b && b.species === a.species ? b.colors.primary : null);
    p.colors.secondary = mix(a.colors.secondary, b && b.species === a.species ? b.colors.secondary : null);
    if (b && b.pattern && r() < 0.5 && b.species === a.species) p.pattern = b.pattern;
    p.seed = Math.floor(r() * 99999) + 1;
    p.name = G.makeName(G.rng(p.seed));
    p.sex = r() < 0.5 ? 'f' : 'm';
    p.child = true;
    return p;
  },
  async hatch(game, e) {
    const n = game.nest;
    const p = e.passport || this.childPassport(game.player.p, null);
    if (p.drawing && G.Drawn) { try { await G.Drawn.prepare(p); } catch (er) { delete p.drawing; } }
    const a = Math.random() * 6.28;
    const w = new G.Creature(game, p, { x: n.x + Math.cos(a) * 0.8, z: n.z + Math.sin(a) * 0.8, level: 1, friend: 100, isFriend: true, growth: 0, sex: p.sex, needs: { hunger: 60, thirst: 70 } });
    w.wild.isBaby = true; w.wild.home = { x: n.x, z: n.z }; w.wild.state = 'follow';
    game.wilds.push(w);
    game.fx.burst(new THREE.Vector3(n.x, G.heightAt(n.x, n.z) + 0.5, n.z), 0xfff27a, 22, 3);
    G.Audio.play('discover');
    game.ui.toast('Вылупился детёныш ' + p.name + (p.sex === 'f' ? ' (девочка)' : ' (мальчик)') + '! Корми его: ' + G.keyName(G.Input.bindings.interact) + ' рядом с ним — ягодой, или ешь рядом, и он поест с тобой.', 'good', 6);
  },
  // Игрок кормит детёныша.
  feedBaby(game, w) {
    if (w.hunger > 90) { game.ui.toast(w.p.name + ' сыт', 'info', 1); return true; }
    if (game.food > 0) { game.food--; w.hunger = Math.min(100, w.hunger + 35); w.thirst = Math.min(100, w.thirst + 10); }
    else if (game.player.hunger > 30) { game.player.hunger -= 12; w.hunger = Math.min(100, w.hunger + 25); game.ui.toast('Ты отрыгнул детёнышу часть своей еды', 'info', 2); }
    else { game.ui.toast('Нечем кормить: собери ягоды или поешь сам', 'warn', 2); return true; }
    game.fx.hearts(w); G.Audio.play('eat');
    game.fx.text(w.pos.clone().add(new THREE.Vector3(0, w.rig.height + 0.4, 0)), '🍼 ' + Math.round(w.hunger), '#ffd27a');
    return true;
  },

  // ---------- Логово ----------
  makeDenMesh(size) {
    const g = new THREE.Group();
    const rock = new THREE.MeshStandardMaterial({ color: 0x55565e, roughness: 1, flatShading: true });
    const twig = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1, flatShading: true });
    const dark = new THREE.MeshBasicMaterial({ color: 0x050608 });
    const R = 1.6 + size * 0.9;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), twig);
    dome.scale.y = 0.7; g.add(dome);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(R * 0.42, 12), dark);
    hole.position.set(0, R * 0.3, R * 0.93); hole.scale.y = 0.8; g.add(hole);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.5) continue; const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.3, 0), rock); s.position.set(Math.cos(a) * R, 0.2, Math.sin(a) * R); g.add(s); }
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28; const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, R * 1.2, 4), twig); m.position.set(Math.cos(a) * R * 0.5, R * 0.45, Math.sin(a) * R * 0.5); m.rotation.set((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6); g.add(m); }
    g.userData.R = R;
    return g;
  },
  placeDen(game, x, z, announce) {
    if (game.den) { game.scene.remove(game.den.mesh); }
    const mesh = this.makeDenMesh(game.player.p.size);
    mesh.position.set(x, G.heightAt(x, z), z);
    mesh.rotation.y = game.player.yaw + Math.PI;
    game.scene.add(mesh);
    game.den = { x, z, mesh };
    for (const w of game.wilds) if (w.wild.isFriend) w.wild.home = { x, z };
    if (announce) game.ui.toast('Логово готово! Это дом стаи: здесь ты возрождаешься, стая отдыхает ночью, а раны заживают быстрее.', 'good', 6);
  },

  // ---------- Каждый кадр игры ----------
  update(game, dt) {
    const pl = game.player; if (!pl) return;
    if (pl.layCd > 0) pl.layCd -= dt;
    this.updatePlace(game);
    this.updateBuild(game, dt);
    const n = game.nest;
    if (n) {
      for (let i = n.eggs.length - 1; i >= 0; i--) {
        const e = n.eggs[i];
        e.t += dt;
        const k = e.t / G.HATCH_TIME;
        if (k > 0.8) e.mesh.rotation.z = Math.sin(game.time * 18 + i) * 0.15 * (k - 0.8) * 5;
        if (e.t >= G.HATCH_TIME) { n.mesh.remove(e.mesh); n.eggs.splice(i, 1); this.hatch(game, e); }
      }
      // хищники разоряют гнёзда не в безопасных местах
      if (!n.safe && n.eggs.length && Math.hypot(n.x - pl.pos.x, n.z - pl.pos.z) > 25) {
        n.raidT = (n.raidT || 0) + dt;
        if (n.raidT > 90) {
          n.raidT = 0;
          const raider = game.wilds.find(w => !w.dead && !w.wild.isFriend && G.canEat(w, 'meat') && Math.hypot(w.pos.x - n.x, w.pos.z - n.z) < 40);
          if (raider && Math.random() < 0.5) { const e = n.eggs.pop(); n.mesh.remove(e.mesh); game.ui.toast(raider.p.name + ' разорил твоё гнездо и съел яйцо! Вей гнёзда на уступах в горах или в пещерах.', 'bad', 5); }
        }
      }
      // самки из стаи несут яйца в гнездо самца
      if (pl.sex === 'm' && n.eggs.length < G.MAX_EGGS) for (const w of game.wilds) {
        if (!w.wild.isFriend || w.dead || w.sex !== 'f' || w.growth < 0.75 || w.layCd > 0 || w.hunger < 40) continue;
        if (w.wild.state === 'forage' || w.wild.state === 'eat') continue;
        if (Math.hypot(w.pos.x - n.x, w.pos.z - n.z) > 40) continue;
        w.wild.state = 'forage'; w.wild.food = { kind: 'nest', src: n, x: n.x, z: n.z };
      }
    }
    for (const w of game.wilds) if (w.layCd > 0) w.layCd -= dt;
    // логово: стая лечится рядом
    const d = game.den;
    if (d) {
      const near = (c) => Math.hypot(c.pos.x - d.x, c.pos.z - d.z) < 10;
      if (near(pl) && !pl.dead) pl.hp = Math.min(pl.maxHp(), pl.hp + pl.maxHp() * 0.01 * dt);
      for (const w of game.wilds) if (w.wild.isFriend && !w.dead && near(w)) w.hp = Math.min(w.maxHp(), w.hp + w.maxHp() * 0.015 * dt);
    }
  },

  // Детёныши держатся гнезда/логова, пока малы. Возвращает true, если поведение задано.
  babyThink(c) {
    const w = c.wild, game = c.game;
    if (!w.isBaby) return false;
    if (c.growth < 0.25) {
      const home = game.den || game.nest || w.home;
      if (c.hunger < 50 && Math.hypot(game.player.pos.x - c.pos.x, game.player.pos.z - c.pos.z) < 12 && !c._askT) { c._askT = 25; game.ui.toastNear(c, c.p.name + ' пищит — хочет есть', 'info'); }
      if (c._askT) c._askT = Math.max(0, c._askT - 0.3);
      w.home = { x: home.x, z: home.z };
      if (w.state !== 'eat' && w.state !== 'forage') w.state = 'wander';
      return true;
    }
    return false;
  },

  save(game) {
    const n = game.nest, d = game.den;
    return {
      nest: n ? { x: n.x, z: n.z, style: n.style, size: n.size, safe: n.safe, eggs: n.eggs.map(e => ({ col: e.col, t: e.t, passport: e.passport })) } : null,
      den: d ? { x: d.x, z: d.z } : null,
    };
  },
  load(game, s) {
    if (!s) return;
    if (s.nest) this.placeNest(game, s.nest.x, s.nest.z, s.nest.style, s.nest.size, s.nest.eggs, false, s.nest.safe);
    if (s.den) this.placeDen(game, s.den.x, s.den.z, false);
  },
  clear(game) {
    this.cancelPlace(game);
    if (game.nest) this.removeNest(game);
    if (game.den) { game.scene.remove(game.den.mesh); game.den = null; }
  },
};
