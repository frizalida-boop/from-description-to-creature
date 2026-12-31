// Игровой цикл: мир, игрок, дикие существа, камера, прокачка, сохранение.
'use strict';

G.SAVE_KEY = 'wtc_save_v1';
G.SETTINGS_KEY = 'wtc_settings_v1';
G.UNLOCK_LEVELS = [3, 5, 8, 11, 14, 17, 20];
G.WILD_COUNT = 34;
G.xpNeed = (lvl) => 60 + lvl * 40;

G.loadSettings = function () {
  const def = { quality: 'medium', volume: 0.6, sens: 1, invertY: false, keys: {}, pad: {}, aiMode: 'local', apiKey: '', aiModel: 'claude-opus-5-5', showFps: false };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(G.SETTINGS_KEY) || '{}')); } catch (e) { return def; }
};
G.saveSettings = function (s) { localStorage.setItem(G.SETTINGS_KEY, JSON.stringify(s)); };

// Случайное описание дикого существа (разбирается тем же «ИИ», что и описание игрока).
G.makeWildDescription = function (r, forcedTrait, zone) {
  const P = G.WILD_PARTS;
  const Z = zone && G.ZONES && G.ZONES[zone];
  const species = Z && r.chance(0.8) ? r.pick(Z.species) : r.pick(P.species);
  const masc = ['волк', 'медведь', 'кролик', 'олень', 'единорог', 'дракон', 'ёжик', 'жук', 'паук', 'голем', 'гном', 'осьминог', 'феникс'].indexOf(species) >= 0;
  const g = (adj) => {
    if (!masc) return adj;
    if (adj === 'злая') return 'злой';
    if (adj.endsWith('яя')) return adj.slice(0, -2) + 'ий';
    if (/[кгх]ая$/.test(adj)) return adj.slice(0, -2) + 'ий';
    if (adj.endsWith('ая')) return adj.slice(0, -2) + 'ый';
    return adj;
  };
  const trait = forcedTrait || r.pick(P.trait);
  let look = r.pick(P.look);
  if (Z && Z.looks && r.chance(0.6)) look = r.pick(Z.looks);
  let ab = r.pick(P.ability);
  if (masc) ab = ab.replace('невидимой', 'невидимым').replace('покрыта', 'покрыт');
  const parts = [g(trait), g(look), species];
  let text = parts.join(' ') + ', ' + (masc ? 'который ' : 'которая ') + ab;
  if (r.chance(0.3)) text += ' и ' + r.pick(P.ability).replace('невидимой', masc ? 'невидимым' : 'невидимой').replace('покрыта', masc ? 'покрыт' : 'покрыта');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

G.Game = function () {
  G.game = this;
  this.settings = G.loadSettings();
  G.Audio.setVolume(this.settings.volume);
  this.canvas = document.getElementById('game-canvas');
  this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.settings.quality !== 'low', powerPreference: 'high-performance' });
  this.renderer.outputEncoding = THREE.sRGBEncoding;
  this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  this.renderer.toneMappingExposure = 1.0;
  this.applyQuality();
  this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 600);
  this.camYaw = 0; this.camPitch = 0.35;
  this.state = 'menu';
  this.wilds = []; this.projectiles = []; this.decoys = []; this.smokes = []; this.carcasses = [];
  this.time = 0;
  this.respawnQueue = [];
  this.discovered = [];
  this.food = 0;
  this.fpsT = 0; this.fpsN = 0; this.fps = 60;
  G.Input.init(this.canvas, this.settings);
  G.Input.onUnlock = () => {
    if (G.Input.onUnlockSuppressed) { G.Input.onUnlockSuppressed = false; return; }
    if (this.state === 'play') this.ui.openPause();
  };
  window.addEventListener('resize', () => this.onResize());
  this.canvas.addEventListener('click', () => { if (this.state === 'play') G.Input.lock(); });
  this.ui = new G.UI(this);
  this.last = performance.now();
  requestAnimationFrame((t) => this.loop(t));
};

const GP = G.Game.prototype;

GP.applyQuality = function () {
  const q = this.settings.quality;
  const pr = Math.min(window.devicePixelRatio || 1, q === 'low' ? 0.8 : q === 'high' ? 2 : 1.25);
  this.renderer.setPixelRatio(pr);
  this.renderer.setSize(window.innerWidth, window.innerHeight);
  this.renderer.shadowMap.enabled = q === 'high';
  this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
};
GP.onResize = function () {
  this.renderer.setSize(window.innerWidth, window.innerHeight);
  this.camera.aspect = window.innerWidth / window.innerHeight;
  this.camera.updateProjectionMatrix();
  if (this.ui) this.ui.onResize();
};

// ---------- Запуск мира ----------
GP.waitAssets = async function () {
  if (G.Assets.promise && !G.Assets.done) { this.ui.setLoading('Загружаю модели из Blender…'); await G.Assets.promise; }
};
GP.buildScene = function () {
  if (this.scene) this.teardown();
  this.scene = new THREE.Scene();
  this.world = new G.World(this.scene, this.settings.quality);
  if (G.WorldGfx) G.WorldGfx.init(this);
  this.fx = new G.FX(this);
  this.playerLight = new THREE.PointLight(0xffffff, 0, 10, 1.5);
  this.scene.add(this.playerLight);
};
GP.teardown = function () {
  if (G.Net) G.Net.stop();
  if (G.Tutorial && (G.Tutorial.active || G.Tutorial.cine)) G.Tutorial.abort(this);
  if (this.fx) this.fx.clear();
  this.wilds.forEach(w => w.dispose());
  if (this.player) this.player.dispose();
  if (this.carcasses) this.carcasses.forEach(k => G.Carcass.dispose(this, k));
  if (this.scene) G.Life.clear(this);
  if (this.scene && G.Meta) G.Meta.clear(this);
  this.meta = null;
  this.wilds = []; this.projectiles = []; this.decoys = []; this.smokes = []; this.respawnQueue = []; this.carcasses = [];
  this.scene = null; this.player = null;
};

// Новая игра с паспортом из экрана создания.
GP.startNew = async function (passport) {
  await this.waitAssets();
  try { await G.Drawn.prepare(passport); } catch (e) { console.warn(e); }
  this.buildScene();
  this.discovered = []; this.food = 2; this.time = 0;
  if (G.Meta) G.Meta.reset(this, this.ui.difficulty || 'normal');
  this.player = new G.Creature(this, passport, { player: true, x: 0, z: 0, yaw: Math.PI, growth: 0, sex: passport.sex });
  this.player.points = 0;
  this.camYaw = Math.PI;
  await this.spawnInitialWilds(null);
  G.Life.spawnWildEggs(this);
  // новичок сначала проходит обучение в пещере (один раз), на сервер — после него
  if (G.Tutorial && G.Tutorial.shouldRun(this)) { G.Tutorial.start(this); this.enterPlay(); return; }
  this.enterPlay();
  this.ui.toast('Добро пожаловать в Тёмный лес! Вокруг много земель: лес, озеро, горы, грибная долина, руины, пустыня, болото, вулкан и тундра. Времена года сменяются каждые два дня. Журнал —  С дикими существами можно подраться, подружиться или убежать.', 'good', 6);
  this.ui.toast('Собирай ягоды с кустов, чтобы угощать (F).', 'info', 6);
  const D = G.DIETS[passport.diet];
  this.ui.toast('Следи за голодом и жаждой. ' + D.icon + ' ' + passport.name + ' — ' + D.name.toLowerCase() + ': ' + D.desc + '. Пить можно из озёр, рек и луж. Shift — бег.', 'info', 8);
  this.ui.toast('Ты только родился! Ешь, чтобы расти: через 10 минут станешь взрослым. ' + (passport.sex === 'f' ? 'Взрослой самкой ты сможешь вить гнездо (N) и откладывать яйца.' : 'С 50% роста самец может построить логово для стаи (H), а гнездо (N) — в любом возрасте.'), 'info', 9);
  this.save();
};

// Водные жители: в озёрах, реке, прудах и океане
G.WATER_WILDS = 14;
G.WATER_SPECIES = { ocean: ['акула', 'кит', 'дельфин', 'скат', 'осьминог', 'медуза', 'кальмар', 'рыба'], fresh: ['рыбка', 'карп', 'рыба', 'осьминог', 'рыба'] };
G.makeWaterDescription = function (r, ocean) {
  const P = G.WILD_PARTS, sp = r.pick(G.WATER_SPECIES[ocean ? 'ocean' : 'fresh']);
  const masc = ['кит', 'дельфин', 'скат', 'осьминог', 'кальмар', 'карп'].indexOf(sp) >= 0;
  const big = ocean && (sp === 'кит' || sp === 'акула') ? (masc ? 'огромный ' : 'огромная ') : '';
  const trait = r.pick(P.trait);
  const adj = masc ? trait.replace(/яя$/, 'ий').replace(/([кгх])ая$/, '$1ий').replace(/ая$/, 'ый').replace(/^злая$/, 'злой') : trait;
  const text = adj + ' ' + big + sp + ', ' + (masc ? 'который' : 'которая') + ' плавает в ' + (ocean ? 'глубоком океане' : 'озере');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
GP.pickWaterSpot = function (r, avoid) {
  for (let i = 0; i < 80; i++) {
    let x, z;
    const roll = r();
    if (roll < 0.55) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * G.OCEAN.r; x = G.OCEAN.x + Math.cos(a) * d; z = G.OCEAN.z + Math.sin(a) * d; }
    else if (roll < 0.8) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * G.LAKE.r * 0.8; x = G.LAKE.x + Math.cos(a) * d; z = G.LAKE.z + Math.sin(a) * d; }
    else if (roll < 0.92) { const R = G.RIVER, k = Math.floor(r() * (R.length - 1)), t = r(); x = R[k][0] + (R[k + 1][0] - R[k][0]) * t; z = R[k][1] + (R[k + 1][1] - R[k][1]) * t; }
    else { const p = r.pick(G.Ponds.slice(1)); x = p.x + (r() - 0.5) * p.r; z = p.z + (r() - 0.5) * p.r; }
    if (Math.hypot(x, z) > G.WORLD_R - 6 || G.heightAt(x, z) > G.WATER_Y - 1.2) continue;
    if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 30) continue;
    return { x, z, ocean: Math.hypot(x - G.OCEAN.x, z - G.OCEAN.z) < G.OCEAN.r + 5 };
  }
  return null;
};
GP.spawnWaterWild = function (r, avoid) {
  const at = this.pickWaterSpot(r, avoid);
  if (!at) return null;
  return this.spawnWild(G.makeWaterDescription(r, at.ocean), r.int(1, 99999), { x: at.x, z: at.z, home: { x: at.x, z: at.z }, water: true });
};
GP.waterWildCountSaved = function (saved) { return saved.filter(s => s.water).length; };
GP.waterWildCount = function () { return this.wilds.filter(w => !w.dead && w.p.body === 'fish' && G.inWater(w.pos.x, w.pos.z)).length; };

GP.spawnInitialWilds = async function (saved) {  this.ui.setLoading('ИИ придумывает диких существ…');
  const list = [];
  if (saved && saved.length) {
    for (const s of saved) list.push(this.spawnWild(s.text, s.seed, s));
    const r = G.rng((Date.now() & 0xffffffff) >>> 0);
    for (let i = saved.length; i < G.WILD_COUNT; i++) { const at = this.pickWildSpot(r, false); list.push(this.spawnWild(G.makeWildDescription(r, null, G.zoneAt(at.x, at.z)), r.int(1, 99999), at)); }
  } else {
    const r = G.rng((Date.now() & 0xffffffff) >>> 0);
    const forced = ['застенчивая', 'злая', 'любопытная', 'добрая', 'пугливая', 'свирепая', 'игривая'];
    for (let i = 0; i < G.WILD_COUNT; i++) { const at = this.pickWildSpot(r, i < 5); list.push(this.spawnWild(G.makeWildDescription(r, forced[i], G.zoneAt(at.x, at.z)), r.int(1, 99999), at)); }
  }
  const rw = G.rng((Date.now() ^ 0x5eed) >>> 0);
  for (let i = saved && saved.length ? this.waterWildCountSaved(saved) : 0; i < G.WATER_WILDS; i++) list.push(this.spawnWaterWild(rw));
  await Promise.all(list);
  this.ui.setLoading(null);
};

// Место для дикого существа: рядом со стартом или где-то в мире (в воде — только для рыб, это решит spawnWild).
GP.pickWildSpot = function (r, near, avoid) {
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2, d = near ? 14 + r() * 16 : 20 + Math.sqrt(r()) * (G.WORLD_R - 30);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 40) continue;
    if (G.inWater(x, z) && r() > 0.15) continue;
    return { x, z };
  }
  return { x: 10, z: 10 };
};

GP.findLand = function (x, z) {
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4, d = i * 0.8;
    const nx = x + Math.cos(a) * d, nz = z + Math.sin(a) * d;
    if (!G.inWater(nx, nz) && Math.hypot(nx, nz) < G.WORLD_R - 5) return { x: nx, z: nz };
  }
  return { x: 0, z: 0 };
};

GP.spawnWild = async function (text, seed, opts) {
  opts = opts || {};
  const res = opts.passport ? { passport: opts.passport } : await G.AI.create(text, seed, this.settings);
  if (opts.passport && opts.passport.drawing) { try { await G.Drawn.prepare(opts.passport); } catch (e) { delete opts.passport.drawing; } }
  if (!this.scene) return;
  const p = res.passport;
  // у диких своя раскраска: цвета, узор и шкура
  if (opts.passport) { /* детёныш игрока: окраска своя */ }
  else if (opts.boss) { if (G.Meta) G.Meta.prepBoss(p, opts.boss); G.randomLook(p, G.rng(G.hash(text + '#look#' + seed)), 0.2); }
  else if (opts.look) { Object.assign(p, { colors: opts.look.colors || p.colors, pattern: opts.look.pattern, skin: opts.look.skin || p.skin }); }
  else G.randomLook(p, G.rng(G.hash(text + '#look#' + seed)), 0.45);
  let x = opts.x, z = opts.z;
  const pp = this.player ? this.player.pos : { x: 0, z: 0 };
  if (x == null) {
    const r = G.rng(G.hash(text + seed));
    for (let i = 0; i < 30; i++) {
      const a = r() * Math.PI * 2;
      const d = opts.near ? 14 + r() * 14 : 18 + r() * (G.WORLD_R - 25);
      x = Math.cos(a) * d; z = Math.sin(a) * d;
      if (opts.far && Math.hypot(x - pp.x, z - pp.z) < 35) continue;
      if (!G.inWater(x, z) || p.body === 'fish') break;
    }
  }
  // норные живут у пещер, летуны — в гнёздах на столбах
  const W = this.world, hr = G.rng(G.hash(text + '#home#' + seed));
  if (!opts.home && !opts.look && !opts.near && !opts.passport && W && Math.hypot(x, z) > 30) {
    const burrow = ['worm', 'mouse', 'hedgehog', 'bat', 'spider', 'snake', 'gnome', 'rabbit', 'fox'].indexOf(p.species) >= 0;
    const flier = p.body === 'bird' || !!(p.parts && p.parts.wings) || ['bat', 'dragon', 'phoenix', 'owl'].indexOf(p.species) >= 0;
    // крылатые чаще всего живут на горных уступах и в гнёздах, а днём кружат в небе
    const perches = W.nests.concat((G.LEDGES || []).filter(L => !L.step));
    if (burrow && W.caves.length && hr() < 0.4) { const c = hr.pick(W.caves); x = c.x + (hr() - 0.5) * 8; z = c.z + (hr() - 0.5) * 8; opts.home = { x: c.x, z: c.z }; }
    else if (flier && perches.length && hr() < 0.8) { const n = hr.pick(perches); x = n.x + (hr() - 0.5) * 3; z = n.z + (hr() - 0.5) * 3; opts.home = { x: n.x, z: n.z }; if (n.tree) { x = n.x; z = n.z; opts.perchAt = G.Canopy.perchAt(n.x, n.z, n.y); } }
    // древолазы Леса великанов живут на ветвях
    const climber = ['monkey', 'cat', 'lynx', 'lizard', 'snake', 'squirrel'].indexOf(p.species) >= 0;
    if (!opts.home && climber && G.Canopy && G.Canopy.perches.length && G.zoneAt(x, z) === 'canopy' && hr() < 0.7) {
      const P = hr.pick(G.Canopy.perches.filter(q => q.h > 6)); if (P) { x = P.x; z = P.z; opts.home = { x: P.x, z: P.z }; opts.perchAt = P; }
    }
  }
  if (G.inWater(x, z) && p.body !== 'fish') { const s = this.findLand(x, z); x = s.x; z = s.z; }
  const lvlBase = this.player ? this.player.level : 1;
  const level = opts.level || Math.max(1, Math.round(lvlBase * 0.7 + Math.hypot(x, z) / 45 + G.rng(seed)() - 0.4));
  const w = new G.Creature(this, p, { x, z, level, yaw: Math.random() * 6, friend: opts.friend || 0, isFriend: opts.isFriend, growth: opts.growth, sex: opts.sex });
  if (opts.home) w.wild.home = opts.home;
  if (opts.perchAt) { w.wild.perch = opts.perchAt; w.pos.y = opts.perchAt.y; w.onGround = true; if (G.canClimb && !G.canClimb(w)) w.canTreeClimb = true; }
  if (G.isSwimmer(w) && G.inWater(x, z)) w.pos.y = (G.heightAt(x, z) + G.swimTop(w)) / 2;
  if (opts.baby) w.wild.isBaby = true;
  if (opts.water) w.wild.water = true;
  if (opts.role) w.wild.role = opts.role;
  if (opts.mate) w.wild.mate = true;
  if (opts.boss) w.boss = opts.boss;
  this.wilds.push(w);
  return w;
};

GP.enterPlay = function () {
  this.state = 'play';
  if (G.Net && !(G.Tutorial && (G.Tutorial.active || G.Tutorial.cine))) G.Net.start(this);
  this.ui.show('hud');
  G.Input.lock();
  G.Audio.startAmbient();
};

// ---------- Сохранение ----------
GP.save = function () {
  if (!this.player) return;
  if (G.Tutorial && (G.Tutorial.active || G.Tutorial.cine || G.Tutorial.practice)) return false;   // из пещеры обучения не сохраняемся
  const pl = this.player;
  const data = {
    v: 1, savedAt: Date.now(), passport: pl.p, level: pl.level, xp: pl.xp, points: pl.points || 0, alloc: pl.alloc,
    abilities: pl.abilities, equipped: pl.equipped, food: this.food, needs: { hunger: Math.round(pl.hunger), thirst: Math.round(pl.thirst) }, growth: pl.growth, sex: pl.sex, life: G.Life.save(this), pos: { x: pl.pos.x, z: pl.pos.z }, yaw: pl.yaw,
    discovered: this.discovered, unlocked: pl.unlocked || [], dayTime: this.world.dayTime,
    meta: G.Meta ? G.Meta.save(this) : undefined,
    wilds: this.wilds.filter(w => !w.dead && !w.boss).map(w => ({ role: w.wild.role || undefined, mate: w.wild.mate || undefined, text: w.p.originalText || w.p.text, seed: w.p.seed, level: w.level, water: !!w.wild.water, friend: Math.round(w.wild.friend), isFriend: w.wild.isFriend, x: w.pos.x, z: w.pos.z, home: w.wild.home, look: { colors: w.p.colors, pattern: w.p.pattern, skin: w.p.skin }, growth: w.growth, sex: w.sex, baby: !!w.wild.isBaby, passport: w.p.child ? w.p : undefined })),
  };
  const json = JSON.stringify(data);
  if (G.Cloud) G.Cloud.put(G.SAVE_KEY, json);
  try { localStorage.setItem(G.SAVE_KEY, json); this.lastSave = this.time; return true; } catch (e) { this.lastSave = this.time; return !!(G.Cloud && G.Cloud.db); }
};
GP.hasSave = function () { return !!localStorage.getItem(G.SAVE_KEY); };
GP.loadGame = async function () {
  let d;
  try { d = JSON.parse(localStorage.getItem(G.SAVE_KEY)); } catch (e) { d = null; }
  if (!d || !d.passport) { this.ui.toast('Сохранение не найдено', 'warn', 2); return false; }
  await this.waitAssets();
  try { await G.Drawn.prepare(d.passport); } catch (e) { console.warn(e); }
  this.buildScene();
  this.discovered = d.discovered || []; this.food = d.food || 0; this.time = 0;
  if (d.dayTime != null) this.world.dayTime = d.dayTime;
  this.player = new G.Creature(this, d.passport, { player: true, x: d.pos.x, z: d.pos.z, yaw: d.yaw, level: d.level, alloc: d.alloc, abilities: d.abilities, equipped: d.equipped, needs: d.needs, growth: d.growth == null ? 1 : d.growth, sex: d.sex || d.passport.sex || 'm' });
  this.player.xp = d.xp; this.player.points = d.points; this.player.unlocked = d.unlocked || [];
  if (G.Meta) G.Meta.load(this, d.meta);
  this.player.hp = this.player.maxHp();
  this.camYaw = d.yaw || 0;
  await this.spawnInitialWilds(d.wilds);
  G.Life.spawnWildEggs(this);
  G.Life.load(this, d.life);
  this.enterPlay();
  this.ui.toast('Игра загружена. С возвращением, ' + d.passport.name + '!', 'good', 3);
  return true;
};

// ---------- Опыт и уровни ----------
GP.gainXP = function (n, reason) {
  const pl = this.player;
  pl.xp += n;
  this.fx.text(pl.pos.clone().add(new THREE.Vector3(0, pl.rig.height + 1, 0)), '+' + n + ' опыта', '#ffe27a');
  if (reason) this.ui.toast(reason + ': +' + n + ' опыта', 'xp', 2.5);
  while (pl.xp >= G.xpNeed(pl.level)) {
    pl.xp -= G.xpNeed(pl.level);
    pl.level++;
    pl.points = (pl.points || 0) + 3;
    if (G.Meta) G.Meta.onLevel(this);
    pl.hp = pl.maxHp(); pl.en = pl.maxEn();
    G.Audio.play('levelup');
    this.fx.ring(pl.pos, 0xffe27a, 6); this.fx.burst(pl.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffe27a, 30, 6);
    this.ui.toast('Новый уровень ' + pl.level + '! Очки статов: ' + pl.points + ' (открой карточку — ' + G.keyName(G.Input.bindings.card) + ')', 'level', 5);
    if (G.UNLOCK_LEVELS.indexOf(pl.level) >= 0) this.unlockAbility();
  }
  this.ui.updateHUD(true);
};

// Новая способность, подходящая к описанию и характеру.
GP.abilityScore = function (p, a) {
  const tags = new Set(p.tags);
  p.materials.forEach(m => tags.add(m));
  if (p.glow) tags.add('glow');
  if (p.pose === 'shy') tags.add('shy');
  const ax = p.axes;
  if (ax.bravery < -0.3) tags.add('shy');
  if (ax.bravery > 0.3) tags.add('brave');
  if (ax.aggression > 0.3) tags.add('angry');
  if (ax.sociability > 0.3) tags.add('kind');
  if (ax.loyalty > 0.3) tags.add('loyal');
  if (ax.playfulness > 0.3) tags.add('playful');
  if (ax.aggression > 0.4) tags.add('predator');
  if (p.stats.stealth >= 6) tags.add('stealth');
  if (p.body === 'bird') tags.add('sky');
  if (p.body === 'fish') tags.add('water');
  const strong = new Set(p.materials.concat(p.glow ? ['glow'] : []));
  let s = 0;
  a.tags.forEach(t => { if (tags.has(t)) s += strong.has(t) ? 1.5 : 1; });
  if (p.decorWords.some(w => a.words.some(st => G.norm(w).startsWith(G.norm(st))))) s += 2;
  return s;
};
GP.unlockAbility = function () {
  const pl = this.player, p = pl.p;
  let pick = (p.extraAbilities || []).find(id => pl.abilities.indexOf(id) < 0);
  if (!pick) {
    const r = G.rng(G.hash(p.text + '#unlock#' + pl.level));
    let best = null, bs = -1;
    for (const a of G.ABILITIES) {
      if (pl.abilities.indexOf(a.id) >= 0) continue;
      const s = this.abilityScore(p, a) + r() * 0.5;
      if (s > bs) { bs = s; best = a.id; }
    }
    pick = best;
  }
  if (!pick) return;
  pl.abilities.push(pick);
  const slot = pl.equipped.indexOf(null);
  if (slot >= 0) pl.equipped[slot] = pick;
  const a = G.ABILITY_BY_ID[pick];
  this.ui.toast('Открыта способность: ' + a.icon + ' ' + a.name + (slot >= 0 ? '' : ' (поставь её на кнопку в карточке)'), 'level', 6);
};

GP.spendPoint = function (stat) {
  const pl = this.player;
  if (!pl.points || pl.points <= 0) return;
  if (pl.stat(stat) >= G.STAT_MAX + pl.level) { this.ui.toast('Этот стат уже на максимуме для уровня', 'warn', 1.5); return; }
  const hpFrac = pl.hp / pl.maxHp();
  pl.alloc[stat]++; pl.points--;
  if (stat === 'health') pl.hp = Math.round(pl.maxHp() * hpFrac);
  G.Audio.play('ui');
};

// ---------- Дружба ----------
GP.addFriendship = function (w, amount, how) {
  if (w.wild.isFriend || w.dead) return;
  w.wild.friend = Math.min(100, w.wild.friend + amount);
  if (how) this.fx.hearts(w);
  if (w.wild.friend >= 100) this.becomeFriend(w);
};
GP.becomeFriend = function (w) {
  w.wild.isFriend = true; w.wild.hostile = false; w.wild.state = 'follow';
  w.status.fear = 0;
  G.Audio.play('friend');
  this.fx.hearts(w); this.fx.ring(w.pos, 0xff8fd0, 4);
  this.gainXP(40, 'Новый друг — ' + w.p.name);
  if (G.Meta) G.Meta.event(this, 'friend', { c: w });
  this.ui.toast(w.p.name + ' теперь твой друг! Он ходит рядом и иногда помогает в бою.', 'good', 4);
};

GP.interact = function () {
  const pl = this.player;
  if (pl.heldBy) return;
  if (G.Life.eggAction(this)) return;
  if (G.Life.tryLay(this)) return;
  const w = this.nearestWild(pl.pos, 3.8, (x) => !(x.wild.state === 'attack' && x.wild.target === pl));
  if (w && w.wild.isBaby && w.growth < 0.75) { G.Life.feedBaby(this, w); return; }
  if (G.Survival.promptFor(pl) && (!w || pl.hunger < 50 || pl.thirst < 50) && G.Survival.playerEat(pl)) return;
  if (!w) {
    if (G.Survival.playerEat(pl)) return;
    const any = this.nearestWild(pl.pos, 3.8);
    this.ui.toast(any ? 'Сначала успокой его: отойди и подожди' : 'Подойди ближе к существу', 'warn', 1.2);
    return;
  }
  w.faceTo(pl.pos, 1);
  if (w.wild.isFriend && pl.crouch && G.WildLife) { G.WildLife.toggleStay(this, w); return; }
  if (w.wild.life && w.wild.life.kind === 'tag' && G.WildLife) { G.WildLife.caught(w); return; }
  if (w.wild.isFriend) { this.fx.hearts(w); this.ui.toast(w.p.name + ' рад тебе', 'good', 1.2); if (this.food > 0 && w.hp < w.maxHp()) { this.food--; w.heal(w.maxHp() * 0.5); G.Audio.play('eat'); } return; }
  if (this.food > 0) {
    this.food--;
    const a = w.p.axes;
    const amt = 26 + Math.max(0, a.curiosity) * 10 + Math.max(0, a.sociability) * 12 - Math.max(0, a.aggression) * 8;
    w.wild.hostile = false; w.wild.state = 'approach'; w.status.fear = 0;
    G.Audio.play('eat');
    this.ui.toast('Ты угостил ' + w.p.name + ' ягодой. Дружба: ' + Math.min(100, Math.round(w.wild.friend + amt)) + '%', 'good', 2);
    this.addFriendship(w, amt, 'food');
  } else if (w.wild.petCd <= 0) {
    w.wild.petCd = 2.5;
    this.addFriendship(w, 6, 'pet');
    // погладили: зверь отвечает по-своему — прыжок, встряхивание или обнюхивает
    const a = w.p.axes, re = a.playfulness > 0.3 ? 'hop' : a.sociability > 0.2 ? 'sniff' : 'shake';
    w.idleAct = { type: re, t: 0, dur: { hop: 0.7, sniff: 1.6, shake: 0.9 }[re] };
    this.ui.toast('Ты погладил ' + w.p.name + '. Дружба: ' + Math.min(100, Math.round(w.wild.friend)) + '%. Ягоды с кустов подружат быстрее', 'good', 2);
  }
};

GP.onDefeated = function (c, from) {
  if (c.dead) return;
  if (c.isPlayer) {
    if (G.Meta && G.Meta.secondWind(c)) return;
    if (G.Meta && G.Meta.hardcore()) { c.dead = true; G.Audio.play('defeat'); this.fx.burst(c.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffffff, 30, 5); setTimeout(() => { if (this.player === c) G.Meta.permadeath(this); }, 2000); return; }
    c.dead = true;
    this.ui.toast('Твоё существо устало и возвращается на поляну…', 'bad', 3);
    G.Audio.play('defeat');
    this.fx.burst(c.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffffff, 30, 5);
    setTimeout(() => {
      if (!this.player || this.player !== c) return;
      c.dead = false; c.hp = c.maxHp(); c.en = c.maxEn(); c.stam = c.maxSt();
      c.hunger = Math.max(c.hunger, 60); c.thirst = Math.max(c.thirst, 60);
      if (c.grip) G.Grapple.release(c, false); if (c.heldBy && c.heldBy.grip) G.Grapple.release(c.heldBy, false); c.heldBy = null;
      const home = this.den || { x: 0, z: 0 };
      c.pos.set(home.x, G.heightAt(home.x, home.z), home.z); c.vel.set(0, 0, 0);
      for (const k in c.status) c.status[k] = 0;
      this.wilds.forEach(w => { if (!w.wild.isFriend) { w.wild.hostile = false; w.wild.state = 'wander'; w.wild.target = null; } });
    }, 2500);
    return;
  }
  c.dead = true;
  if (c.grip) G.Grapple.release(c, false);
  if (c.heldBy && c.heldBy.grip) G.Grapple.release(c.heldBy, false);
  G.Audio.play('defeat');
  this.fx.burst(c.pos.clone().add(new THREE.Vector3(0, c.rig.height * 0.5, 0)), 0xfff27a, 26, 5);
  this.fx.text(c.pos.clone().add(new THREE.Vector3(0, c.rig.height + 0.6, 0)), 'Побеждён!', '#fff27a');
  const byPlayer = from && (from.isPlayer || (from.wild && from.wild.isFriend));
  if (byPlayer) this.gainXP(25 + c.level * 12, 'Победа над ' + c.p.name);
  if (byPlayer && G.Meta) { G.Meta.event(this, 'kill', { c }); if (c.boss) G.Meta.onBossDown(this, c); }
  if (this.player.combatTarget === c) this.player.combatTarget = null;
  G.Carcass.make(this, c);
  c.carcassed = true;
  if (!c.boss) this.respawnQueue.push(this.time + 25);
};

GP.onEscaped = function (w) {
  this.gainXP(5, 'Ты убежал от ' + w.p.name);
};

// ---------- Снаряды, приманки, дым ----------
GP.spawnProjectile = function (owner, target, a, P) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTexture(), color: a.color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.set(0.9, 0.9, 0.9);
  const start = owner.pos.clone().add(new THREE.Vector3(0, owner.rig.height * 0.6, 0)).addScaledVector(owner.forward(), owner.rig.radius + 0.3);
  s.position.copy(start);
  this.scene.add(s);
  const dir = target ? target.pos.clone().add(new THREE.Vector3(0, target.rig.height * 0.5, 0)).sub(start).normalize() : owner.forward();
  this.projectiles.push({ s, owner, target, a, P, vel: dir.multiplyScalar(P.speed), life: 1.4 });
};
GP.spawnDecoy = function (owner, dur) {
  const rig = G.buildModel(owner.p);
  G.rigOpacity(rig, 0.6);
  rig.group.position.copy(owner.pos); rig.group.rotation.y = owner.yaw;
  this.scene.add(rig.group);
  const d = { isDecoy: true, owner, rig, pos: owner.pos.clone(), life: dur, get dead() { return this.life <= 0; }, damage() { this.life = 0; } };
  this.decoys.push(d);
  this.fx.burst(owner.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xc0a0ff, 14, 3);
  // враги переключаются на приманку
  this.wilds.forEach(w => { if (w.wild.target === owner && w.pos.distanceTo(owner.pos) < 20) w.wild.target = d; });
};
GP.spawnSmoke = function (owner, dur, radius) {
  const g = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTexture(), color: 0x9aa0b0, transparent: true, opacity: 0.55, depthWrite: false }));
    const a = Math.random() * 6.28, d = Math.random() * radius * 0.8;
    s.position.set(Math.cos(a) * d, 0.5 + Math.random() * 1.8, Math.sin(a) * d);
    const sz = 3 + Math.random() * 3; s.scale.set(sz, sz, 1);
    g.add(s);
  }
  g.position.copy(owner.pos);
  this.scene.add(g);
  this.smokes.push({ g, pos: owner.pos.clone(), radius, life: dur });
  this.wilds.forEach(w => { if (w.wild.target === owner && w.pos.distanceTo(owner.pos) < radius + 4) { w.wild.lostT = 4; } });
};
GP.inSmoke = function (pos) { return this.smokes.some(s => s.pos.distanceTo(pos) < s.radius); };

// ---------- Поиск ----------
GP.nearestWild = function (pos, range, filter) {
  let best = null, bd = range;
  for (const w of this.wilds) {
    if (w.dead) continue;
    if (filter && !filter(w)) continue;
    const d = G.dist2(w.pos.x, w.pos.z, pos.x, pos.z) - w.rig.radius;
    if (d < bd) { bd = d; best = w; }
  }
  return best;
};
GP.aimTarget = function (c, range) {
  const f = c.forward();
  let best = null, bs = -1e9;
  for (const e of c.enemies()) {
    const d = e.pos.clone().sub(c.pos); d.y = 0;
    const dist = d.length();
    if (dist > range) continue;
    const dot = d.normalize().dot(f);
    const s = dot * 2 - dist / range;
    if (dot > 0.3 && s > bs) { bs = s; best = e; }
  }
  return best;
};
GP.flockCenter = function (c) {
  let x = 0, z = 0, n = 0;
  for (const o of this.wilds) {
    if (o === c || o.dead || o.wild.isFriend) continue;
    if (o.p.species !== c.p.species && o.p.body !== c.p.body) continue;
    if (o.pos.distanceTo(c.pos) > 20) continue;
    x += o.pos.x; z += o.pos.z; n++;
  }
  return n ? { x: x / n, z: z / n } : null;
};

// ---------- Посадка (L): с полёта на площадку, уступ или землю, с анимацией ----------
GP.landSpot = function (pl) {
  const R = 22;
  let best = G.Canopy && G.Canopy.landingSpot(pl, R);
  const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
  for (const L of (G.LEDGES || [])) {
    if (L.step) continue;
    const dx = L.x - pl.pos.x, dz = L.z - pl.pos.z, d = Math.hypot(dx, dz), dy = pl.pos.y - L.h;
    if (d > R || dy < -2.5 || dy > 16) continue;
    if (!best || d < Math.hypot(best.x - pl.pos.x, best.z - pl.pos.z)) best = { x: L.x, z: L.z, y: L.h };
  }
  if (best) return best;
  const gx = pl.pos.x + fx * 5, gz = pl.pos.z + fz * 5, gy = G.heightAt(gx, gz);
  if (pl.pos.y - gy < 16 && gy > G.WATER_Y - 0.2) return { x: gx, z: gz, y: gy };
  return null;
};
GP.landControl = function (pl, dir, mv, dt, setMul) {
  const I = G.Input;
  if (pl.buff.fly <= 0) { pl.landing = null; pl.landK = 0; this.landHintT = 0; return; }
  if (!pl.landing && (this.landHintT = (this.landHintT || 0) + dt) > 1.5 && !this.landHint) {
    const sp = this.landSpot(pl);
    if (sp) { this.landHint = true; this.ui.toast(G.keyName(I.bindings.land) + ' — приземлиться (на ветку, уступ или землю)', 'info', 4); }
  }
  if (I.pressed('land')) {
    if (pl.landing) { pl.landing = null; pl.landK = 0; }
    else {
      const sp = this.landSpot(pl);
      if (sp) { pl.landing = Object.assign(sp, { t: 0 }); this.ui.toast('Заходишь на посадку…', 'info', 1.2); }
      else this.ui.toast('Слишком высоко или некуда сесть: снизься', 'warn', 1.8);
    }
  }
  const L = pl.landing; if (!L) { pl.landK = 0; return; }
  L.t += dt;
  if (L.t > 10 || mv.y < -0.5) { pl.landing = null; pl.landK = 0; return; }
  const dx = L.x - pl.pos.x, dz = L.z - pl.pos.z, d = Math.hypot(dx, dz), dy = pl.pos.y - L.y;
  // глиссада: держится над целью тем ниже, чем ближе к ней; в конце — зависание и мягкое касание
  const want = Math.min(d * 0.45, 8);
  dir.x = d > 0.25 ? dx / d : 0; dir.z = d > 0.25 ? dz / d : 0;
  dir.y = G.clamp((want - dy) * 0.6, -1, 0.5);
  if (d < 1.2) dir.y = -0.75;
  setMul(G.clamp(d / 9, 0.1, 1));
  pl.landK = G.clamp(1 - Math.max(d - 1, dy) / 7, 0, 1);
};

// ---------- Игрок ----------
GP.updatePlayer = function (dt) {
  const pl = this.player, I = G.Input;
  if (pl.dead) { pl.updateCommon(dt, { x: 0, z: 0 }); return; }
  const look = I.lookDelta(dt, this.settings);
  this.camYaw -= look.x;
  this.camPitch = G.clamp(this.camPitch + look.y, pl.diving ? -1.0 : -0.25, 1.15);
  const mv = I.moveVec();
  const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
  const dir = { x: fx * mv.y - fz * mv.x, z: fz * mv.y + fx * mv.x, y: 0 };
  pl.crouch = I.isDown('sneak');
  pl.scared = !pl.hasLight() && this.world.lightAt(pl.pos.x, pl.pos.z) < 0.1;
  if (pl.scared && !this.scaredHint) { this.scaredHint = true; this.ui.toast('В темноте страшно: существо без света идёт медленнее. Держись у светящихся грибов.', 'info', 5); }
  let mul = pl.crouch ? 0.45 : 1;
  if (pl.scared) mul *= 0.85;
  if (I.pressed('jump') && pl.treeClimb) { const T = pl.climbTree || G.Canopy.trees.reduce((a, b) => (Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z) < Math.hypot(a.x - pl.pos.x, a.z - pl.pos.z) ? b : a)); const dx = pl.pos.x - T.x, dz = pl.pos.z - T.z, d = Math.hypot(dx, dz) || 1; pl.vel.set(dx / d * 6, 5, dz / d * 6); pl.treeClimb = false; pl.climbCool = 0.6; }
  else if (I.pressed('jump') && !pl.heldBy && !pl.grip) {
    if (pl.onGround) { pl.vel.y = 7.5 + (pl.p.axes.playfulness > 0.4 ? 1 : 0) + (!pl.wingsFolded && G.hasWings(pl) ? 1.6 : 0); pl.onGround = false; G.Audio.play('jump'); }
  }
  pl.sprintWant = I.isDown('sprint') && !pl.crouch;
  // T — лечь отдохнуть, Y — сесть; любое движение, прыжок, атака или полёт поднимают
  for (const k of ['rest', 'sit']) if (I.pressed(k)) {
    if (pl.restPose === k) pl.restPose = null;
    else if (pl.onGround && !(pl.buff.fly > 0) && !pl.diving && !pl.treeClimb) { pl.restPose = k; if (k === 'rest' && !this.restHint) { this.restHint = true; this.ui.toast('Отдых: силы и здоровье восстанавливаются быстрее. Пошевелись, чтобы встать', 'info', 3); } }
  }
  if (pl.restPose && (mv.x || mv.y || I.pressed('jump') || I.pressed('attack') || pl.buff.fly > 0 || pl.diving || pl.treeClimb || pl.heldBy)) pl.restPose = null;
  if (pl.buff.fly > 0) { dir.y = (I.isDown('jump') ? 1 : 0) - (I.isDown('sneak') ? 1 : 0); pl.crouch = false; mul = 1; }
  else if (pl.diving) {
    // под водой: Пробел — вверх, C — вниз; вперёд — туда, куда смотрит камера
    dir.y = (I.isDown('jump') ? 1 : 0) - (I.isDown('sneak') ? 1 : 0) + mv.y * G.clamp(-(this.camPitch - 0.3) * 1.3, -1, 1);
    pl.crouch = false; mul = 1;
    if (I.pressed('jump') && pl.pos.y > G.swimTop(pl) - 0.4) { pl.vel.y = 10; pl.leapT = 0.6; G.Audio.play('jump'); this.fx.burst(pl.pos.clone(), 0xbfe8ff, 14, 3); }
    if (!this.diveHint) { this.diveHint = true; this.ui.toast('Ты под водой! Пробел — всплыть, ' + G.keyName(G.Input.bindings.sneak) + ' — нырнуть глубже, смотри камерой вниз или вверх, чтобы плыть туда. У поверхности Пробел — прыжок из воды.', 'info', 7); }
  }
  if (I.pressed('attack')) { if (pl.meleeAttack(1)) pl.lastAttackT = this.time; }
  ['ab1', 'ab2', 'ab3'].forEach((k, i) => {
    if (I.pressed(k)) {
      const id = pl.equipped[i];
      if (!id) { this.ui.toast('На этой кнопке нет способности', 'warn', 1); return; }
      const a = G.ABILITY_BY_ID[id];
      if (pl.useAbility(id) && ['cone', 'projectile', 'aoe', 'strike', 'dash', 'leap', 'orbs', 'drain', 'beam', 'meteor', 'spin'].indexOf(a.kind) >= 0) pl.lastAttackT = this.time;
    }
  });
  if (I.pressed('interact')) this.interact();
  this.landControl(pl, dir, mv, dt, (m) => { mul = m; });
  if (I.pressed('nest')) G.Life.startPlace(this, 'nest');
  if (I.pressed('den')) G.Life.startPlace(this, 'den');
  pl.updateCommon(dt, dir, mul);

  // ягоды
  this.berryT = (this.berryT || 0) - dt;
  if (this.berryT <= 0 && this.world.takeBerry(pl.pos.x, pl.pos.z)) { this.berryT = 0.6; this.food++; G.Audio.play('pickup'); this.fx.text(pl.pos.clone().add(new THREE.Vector3(0, pl.rig.height + 0.5, 0)), '+1 ягода', '#ff8fb0'); }
  // исследование
  for (const L of this.world.landmarks) {
    if (this.discovered.indexOf(L.name) >= 0) continue;
    if (G.dist2(pl.pos.x, pl.pos.z, L.x, L.z) < L.r) {
      this.discovered.push(L.name);
      G.Audio.play('discover');
      this.gainXP(50, 'Открыто место «' + L.name + '»');
      if (G.Meta) G.Meta.event(this, 'discover');
    }
  }
  // смена зоны
  this.zoneT = (this.zoneT || 0) - dt;
  if (this.zoneT <= 0) {
    this.zoneT = 0.5;
    const z = G.zoneAt(pl.pos.x, pl.pos.z);
    if (z !== this.zone) { if (this.zone) { this.ui.toast('Ты входишь: ' + G.ZONES[z].name, 'info', 3); G.Audio.play('discover'); } this.zone = z; if (G.Meta) G.Meta.event(this, 'zone', { zone: z }); }
  }
  // свет вокруг светящегося существа
  const light = this.playerLight;
  const want = pl.buff.aura > 0 ? 2.2 : pl.p.glow ? 1.0 : pl.p.element === 'fire' ? 0.9 : 0;
  light.intensity = G.damp(light.intensity, want, 4, dt);
  light.distance = pl.buff.aura > 0 ? 18 : 11;
  light.color.set(pl.p.element === 'fire' ? 0xff8a3a : pl.p.colors.secondary);
  light.position.set(pl.pos.x, pl.pos.y + pl.rig.height + 0.6, pl.pos.z);
  if (pl.combatTarget && (pl.combatTarget.dead || pl.combatTarget.pos.distanceTo(pl.pos) > 30)) pl.combatTarget = null;
};

GP.updateCamera = function (dt) {
  const pl = this.player;
  const dist = 4.2 + pl.rig.height * 2.2;
  const target = new THREE.Vector3(pl.pos.x, pl.pos.y + pl.rig.height * 0.9 + 0.5, pl.pos.z);
  const cp = Math.cos(this.camPitch);
  const want = new THREE.Vector3(
    target.x - Math.sin(this.camYaw) * cp * dist,
    target.y + Math.sin(this.camPitch) * dist,
    target.z - Math.cos(this.camYaw) * cp * dist);
  // не даём камере уйти внутрь скал, стволов и колонн: подтягиваем её ближе
  let k = 1;
  const dx = want.x - target.x, dz = want.z - target.z, L2 = dx * dx + dz * dz;
  if (L2 > 0.01) {
    const W = this.world, cells = new Set();
    for (let s = 0; s <= 4; s++) { const x = target.x + dx * s / 4, z = target.z + dz * s / 4; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add((Math.floor(x / 8) + i) + ',' + (Math.floor(z / 8) + j)); }
    cells.forEach(key => { const arr = W.grid.get(key); if (arr) for (const c of arr) {
      const cr = c.cam || c.r;
      if (cr < 0.5) continue;
      const t = ((c.x - target.x) * dx + (c.z - target.z) * dz) / L2;
      if (t <= 0 || t >= 1.2) continue;
      const px = target.x + dx * t - c.x, pz = target.z + dz * t - c.z;
      const rr = cr + 0.4;
      if (px * px + pz * pz < rr * rr) { const back = Math.sqrt(rr * rr - (px * px + pz * pz)) / Math.sqrt(L2); k = Math.min(k, Math.max(0.15, t - back)); }
    } });
  }
  want.x = target.x + dx * k; want.z = target.z + dz * k; want.y = target.y + (want.y - target.y) * Math.max(k, 0.5);
  const gh = G.heightAt(want.x, want.z) + 0.6;
  if (want.y < gh) want.y = gh;
  this.camera.position.lerp(want, 1 - Math.exp(-dt * 14));
  this.camera.lookAt(target);
};

// ---------- Цикл ----------
GP.loop = function (t) {
  requestAnimationFrame((tt) => this.loop(tt));
  let dt = (t - this.last) / 1000; this.last = t;
  if (dt > 0.05) dt = 0.05;
  this.fpsT += dt; this.fpsN++;
  if (this.fpsT > 0.5) { this.fps = Math.round(this.fpsN / this.fpsT); this.fpsT = 0; this.fpsN = 0; }
  G.Input.poll();
  this.ui.frame(dt);
  if (this.state === 'play' && this.scene) this.step(dt);
  if (this.scene && G.Net) G.Net.tick(dt);
  else if (this.state === 'photo' && this.scene) { G.Meta.photoFrame(this, dt); this.fx.update(0, this.camera); }
  if (this.scene && (this.state === 'play' || this.state === 'pause' || this.state === 'card' || this.state === 'settings-game' || this.state === 'journal' || this.state === 'online' || this.state === 'photo')) { if (G.Realism) G.Realism.update(this.camera); this.renderer.render(this.scene, this.camera); }
  G.Input.endFrame();
};

// Твёрдые тела: существа упираются друг в друга, а не проходят насквозь. Тяжёлый толкает лёгкого.
GP.solidBodies = function () {
  const pl = this.player, L = this._solid || (this._solid = []);
  L.length = 0;
  if (pl && !pl.dead) L.push(pl);
  for (const w of this.wilds) if (!w.dead && w.rig && w.rig.group.visible && Math.abs(w.pos.x - pl.pos.x) < 60 && Math.abs(w.pos.z - pl.pos.z) < 60) L.push(w);
  const caps = L.map(c => G.hitCaps(c));
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if ((a.heldBy && a.heldBy === b) || (b.heldBy && b.heldBy === a) || (a.grip && a.grip.target === b) || (b.grip && b.grip.target === a)) continue;
    const A = caps[i], B = caps[j], R = A.r + B.r + Math.hypot(A.bx - A.ax, A.bz - A.az) * 0.5 + Math.hypot(B.bx - B.ax, B.bz - B.az) * 0.5;
    if (Math.abs(a.pos.x - b.pos.x) > R || Math.abs(a.pos.z - b.pos.z) > R) continue;
    if (a.pos.y > b.pos.y + b.rig.height * 0.8 || b.pos.y > a.pos.y + a.rig.height * 0.8) continue;   // один над другим
    const q = G.segClosest(A.ax, A.az, A.bx, A.bz, B.ax, B.az, B.bx, B.bz);
    let nx = q.px - q.qx, nz = q.pz - q.qz, d = Math.hypot(nx, nz);
    const min = A.r + B.r;
    if (d >= min) continue;
    if (d < 1e-4) { nx = a.pos.x - b.pos.x; nz = a.pos.z - b.pos.z; d = Math.hypot(nx, nz); if (d < 1e-4) { nx = 1; nz = 0; d = 1; } const k = 1 / d; nx *= k; nz *= k; d = 0; }
    else { nx /= d; nz /= d; }
    const ma = a.remote ? 1e6 : Math.pow(a.p.size * (a.gScale || 1), 3), mb = b.remote ? 1e6 : Math.pow(b.p.size * (b.gScale || 1), 3);
    const push = min - d, wa = mb / (ma + mb);
    a.pos.x += nx * push * wa; a.pos.z += nz * push * wa; b.pos.x -= nx * push * (1 - wa); b.pos.z -= nz * push * (1 - wa);
    // гасим скорость навстречу друг другу
    const rv = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
    if (rv < 0) { a.vel.x -= nx * rv * wa; a.vel.z -= nz * rv * wa; b.vel.x += nx * rv * (1 - wa); b.vel.z += nz * rv * (1 - wa); }
  }
};

GP.step = function (dt) {
  this.time += dt;
  const I = G.Input;
  if (G.Tutorial && G.Tutorial.cine) { G.Tutorial.cineStep(this, dt); return; }
  if (G.Tutorial && G.Tutorial.active) G.Tutorial.preInput(this);
  if (I.pressed('pause')) { if (this.placing) { G.Life.cancelPlace(this); } else { this.ui.openPause(); return; } }
  if (I.pressed('card')) { this.ui.openCard(); return; }
  if (G.Meta && this.meta && G.Meta.keys(this)) return;
  this.updatePlayer(dt);
  if (G.Tutorial && G.Tutorial.active) G.Tutorial.update(this, dt);
  for (const w of this.wilds) {
    const far = Math.hypot(w.pos.x - this.player.pos.x, w.pos.z - this.player.pos.z) > 95;
    w.rig.group.visible = !far;
    // далёкие существа думают реже (их не видно в тумане)
    if (far) { w.farT = (w.farT || 0) + dt; if (w.farT < 0.25) continue; w.updateWild(w.farT); w.farT = 0; } else w.updateWild(dt);
  }
  this.solidBodies();
  // пассивный рост дружбы: спокойно стоим рядом и не нападаем
  const pl = this.player;
  for (const w of this.wilds) {
    if (w.dead || w.wild.isFriend || w.wild.hostile) continue;
    const d = G.dist2(w.pos.x, w.pos.z, pl.pos.x, pl.pos.z);
    if (d < 7 && w.wild.state !== 'flee' && w.wild.state !== 'attack' && !(pl.lastAttackT != null && this.time - pl.lastAttackT < 5)) {
      const a = w.p.axes;
      const rate = (0.4 + Math.max(0, a.sociability) * 0.6 + (pl.crouch ? 0.5 : 0) + (pl.moveAmount < 0.3 ? 0.4 : 0)) * 2.2;
      if (w.wild.friend < 45) w.wild.friend = Math.min(45, w.wild.friend + rate * dt);
    }
  }
  // орбиты-огоньки жалят врагов
  for (const c of [pl].concat(this.wilds)) {
    if (c.buff.orbs > 0 && !c.dead) {
      c.orbT = (c.orbT || 0) - dt;
      if (c.orbT <= 0) { c.orbT = 0.6; c.enemies().forEach(e => { if (e.pos.distanceTo(c.pos) < 2.6 + e.rig.radius) e.damage(c.atk() * 0.35, c, { color: 0xfff27a, knock: 1 }); }); }
    }
  }
  // снаряды
  for (let i = this.projectiles.length - 1; i >= 0; i--) {
    const pr = this.projectiles[i];
    pr.life -= dt;
    if (pr.target && !pr.target.dead) {
      const want = pr.target.pos.clone().add(new THREE.Vector3(0, pr.target.rig.height * 0.5, 0)).sub(pr.s.position).normalize().multiplyScalar(pr.P.speed);
      pr.vel.lerp(want, Math.min(1, dt * 6));
    }
    pr.s.position.addScaledVector(pr.vel, dt);
    if (Math.random() < 0.6) this.fx.particle(pr.s.position, pr.a.color, new THREE.Vector3(), 0.25, 0.4);
    let hit = null;
    for (const e of pr.owner.enemies()) {
      if (e.pos.clone().add(new THREE.Vector3(0, e.rig.height * 0.5, 0)).distanceTo(pr.s.position) < e.rig.radius + 0.7) { hit = e; break; }
    }
    if (hit) {
      hit.damage(pr.owner.atk() * pr.P.dmg, pr.owner, { color: pr.a.color, knock: pr.P.status === 'knock' ? 8 : 2 });
      hit.applyStatus(pr.P.status, pr.P.status === 'stun' ? 1.5 : 3, pr.owner);
      this.fx.burst(pr.s.position, pr.a.color, 14, 5);
    }
    if (hit || pr.life <= 0) { this.scene.remove(pr.s); pr.s.material.dispose(); this.projectiles.splice(i, 1); }
  }
  for (let i = this.decoys.length - 1; i >= 0; i--) {
    const d = this.decoys[i];
    d.life -= dt;
    G.animateRig(d.rig, { phase: this.time * 3, move: 0.2, time: this.time, pose: d.owner.p.pose, axes: d.owner.p.axes, look: Math.sin(this.time) * 0.5, attack: 0 }, dt);
    if (d.life <= 0) { this.fx.burst(d.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xc0a0ff, 14, 3); this.scene.remove(d.rig.group); this.decoys.splice(i, 1); this.wilds.forEach(w => { if (w.wild.target === d) w.wild.target = d.owner; }); }
  }
  for (let i = this.smokes.length - 1; i >= 0; i--) {
    const s = this.smokes[i];
    s.life -= dt;
    s.g.children.forEach(c => { c.material.opacity = Math.min(0.55, s.life * 0.4); });
    if (s.life <= 0) { this.scene.remove(s.g); this.smokes.splice(i, 1); }
  }
  // убираем побеждённых, выпускаем новых
  for (let i = this.wilds.length - 1; i >= 0; i--) {
    const w = this.wilds[i];
    if (w.dead && w.carcassed) { this.wilds.splice(i, 1); continue; }
    if (w.dead && w.removeT != null) {
      w.removeT -= dt;
      w.rig.group.scale.setScalar(Math.max(0.01, w.removeT / 0.8));
      if (w.removeT <= 0) { w.dispose(); this.wilds.splice(i, 1); }
    }
  }
  for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
    if (this.time >= this.respawnQueue[i]) {
      this.respawnQueue.splice(i, 1);
      const r = G.rng((Date.now() ^ (i * 7919)) >>> 0);
      if (this.waterWildCount() < G.WATER_WILDS) { this.spawnWaterWild(r, pl.pos); continue; }
      const at = this.pickWildSpot(r, false, pl.pos);
      this.spawnWild(G.makeWildDescription(r, null, G.zoneAt(at.x, at.z)), r.int(1, 99999), at);
    }
  }
  G.Carcass.update(this, dt);
  G.Life.update(this, dt);
  if (G.Meta) G.Meta.update(this, dt);
  this.world.update(dt, pl.pos.x, pl.pos.z);
  if (G.WorldGfx && G.WorldGfx.game === this) G.WorldGfx.update(dt);
  this.updateCamera(dt);
  if (G.Tutorial && G.Tutorial.active) G.Tutorial.clampCam(this);
  // под водой — синяя мгла
  if (this.camera.position.y < G.WATER_Y) { const deep = G.clamp((G.WATER_Y - this.camera.position.y) / 25, 0, 1); this.scene.fog.color.setRGB(0.03, 0.18 - deep * 0.1, 0.27 - deep * 0.12); this.scene.fog.density = 0.05 + deep * 0.03; }
  this.fx.update(dt, this.camera);
  if (this.time - (this.lastSave || 0) > 20) this.save();
};
