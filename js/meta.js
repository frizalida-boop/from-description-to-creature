// Прогресс поверх выживания: сложность, дерево навыков, задания дня и сюжет, легендарные звери,
// роли в стае, метки территории, травмы, зов и рык, фоторежим и энциклопедия.
'use strict';

G.DIFFICULTY = {
  peaceful: { name: 'Мирный', icon: '🕊', desc: 'Дикие не нападают первыми, голод медленнее, травм нет' },
  normal: { name: 'Обычный', icon: '⚔', desc: 'Как задумано' },
  hardcore: { name: 'Хардкор', icon: '💀', desc: 'Враги сильнее, а смерть — навсегда: сохранение удаляется' },
};

G.SKILL_TREE = [
  { id: 'hunter', name: 'Охотник', icon: '🗡', nodes: [
    { id: 'h1', name: 'Острые клыки', desc: '+12% урона', lvl: 2 },
    { id: 'h2', name: 'Засада', desc: 'Удар по тому, кто тебя не заметил, сильнее на 60%', lvl: 4 },
    { id: 'h3', name: 'Боевой приём', desc: 'Открывает новую боевую способность', lvl: 6, ability: 'combat' },
    { id: 'h4', name: 'Ярость', desc: '+15% урона, атаки чаще', lvl: 8 },
    { id: 'h5', name: 'Гроза легенд', desc: '+30% урона по легендарным зверям, иногда двойной удар', lvl: 10 },
  ] },
  { id: 'survival', name: 'Выживание', icon: '🛡', nodes: [
    { id: 's1', name: 'Толстая шкура', desc: '+15% здоровья', lvl: 2 },
    { id: 's2', name: 'Запасливость', desc: 'Голод и жажда растут на 25% медленнее', lvl: 4 },
    { id: 's3', name: 'Крепкие кости', desc: 'Травмы реже и заживают вдвое быстрее', lvl: 6 },
    { id: 's4', name: 'Закалка', desc: 'Холод и жара больше не мешают', lvl: 8 },
    { id: 's5', name: 'Второе дыхание', desc: 'Раз в 5 минут при поражении встаёшь с 40% здоровья', lvl: 10 },
  ] },
  { id: 'spirit', name: 'Дух', icon: '✨', nodes: [
    { id: 'p1', name: 'Глубокое дыхание', desc: '+15% энергии и выносливости', lvl: 2 },
    { id: 'p2', name: 'Дар природы', desc: 'Открывает новую способность', lvl: 4, ability: 'any' },
    { id: 'p3', name: 'Быстрые лапы', desc: '+10% скорости', lvl: 6 },
    { id: 'p4', name: 'Сосредоточенность', desc: 'Перезарядка способностей на 20% короче', lvl: 8 },
    { id: 'p5', name: 'Вожак', desc: 'Друзья в стае на 25% сильнее и крепче', lvl: 10 },
  ] },
];
G.COMBAT_KINDS = ['strike', 'cone', 'projectile', 'aoe', 'dash', 'leap', 'drain', 'beam', 'meteor', 'spin', 'latch', 'grab', 'orbs'];

// Легендарные звери: по одному в каждой земле. Последний появляется только по сюжету.
G.BOSSES = [
  { id: 'alpha_wolf', zone: 'forest', name: 'Древний Вожак', x: -78, z: 8, lvl: 6, text: 'Свирепый огромный теневой волк, который больно кусается и громко рычит' },
  { id: 'lake_queen', zone: 'lake', name: 'Хозяйка Озера', x: 126, z: -6, lvl: 8, text: 'Злая огромная синяя змея, которая плавает и стреляет водой' },
  { id: 'stone_guard', zone: 'mountains', name: 'Каменный Страж', x: -22, z: -168, lvl: 10, text: 'Свирепый огромный каменный голем, который устраивает землетрясение и топает' },
  { id: 'spore_queen', zone: 'mushroom', name: 'Королева Спор', x: -146, z: 102, lvl: 8, text: 'Злая огромная фиолетовая паучиха, которая плюётся ядом и плетёт паутину' },
  { id: 'ruin_shadow', zone: 'ruins', name: 'Тень Руин', x: 112, z: 152, lvl: 9, text: 'Хитрая огромная чёрная кошка, которая ходит сквозь тени и создаёт иллюзии' },
  { id: 'leviathan', zone: 'ocean', name: 'Левиафан', x: -14, z: 210, lvl: 12, water: true, size: 3.2, text: 'Свирепая огромная акула, которая плавает и больно кусается' },
  { id: 'thunder_stag', zone: 'meadow', name: 'Громовой Олень', x: -165, z: -82, lvl: 7, text: 'Гордый огромный белый олень, который бьёт молнией и делает рывок' },
  { id: 'sand_serpent', zone: 'desert', name: 'Песчаный Змей', x: 248, z: 78, lvl: 11, text: 'Свирепый огромный золотой змей, который роет норы и плюётся ядом' },
  { id: 'bog_toad', zone: 'swamp', name: 'Болотный Царь', x: -212, z: 178, lvl: 10, text: 'Злая огромная зелёная жаба, которая высоко прыгает и плюётся ядом' },
  { id: 'flame_lord', zone: 'volcano', name: 'Повелитель Пламени', x: 150, z: -158, lvl: 14, text: 'Свирепый огромный огненный дракон, который дышит огнём и вызывает метеоры' },
  { id: 'frost_bear', zone: 'tundra', name: 'Ледяной Колосс', x: -188, z: -212, lvl: 12, text: 'Свирепый огромный ледяной медведь, который дышит льдом и громко рычит' },
  { id: 'devourer', zone: 'ruins', name: 'Пожиратель Тьмы', x: 82, z: 112, lvl: 18, final: true, size: 3.4, text: 'Злой огромный теневой дракон, который ходит сквозь тени, бьёт лучом и вызывает метеоры' },
];
G.BOSS_BY_ID = {}; G.BOSSES.forEach(b => { G.BOSS_BY_ID[b.id] = b; });
G.SHARDS_NEEDED = 5;
G.TEMPLE = { x: 82, z: 128 };

// Сюжет: «Легенда о Сердце мира»
G.STORY = [
  { title: 'Первые шаги', text: 'Осмотрись в мире: открой 3 новых места.', need: 3, have: (g) => g.discovered.length },
  { title: 'Своя стая', text: 'Подружись с двумя существами.', need: 2, have: (g) => g.wilds.filter(w => w.wild.isFriend && !w.dead).length },
  { title: 'Взросление', text: 'Вырасти до 50%: ешь и пей.', need: 50, have: (g) => Math.floor(g.player.growth * 100) },
  { title: 'Охота на легенды', text: 'В каждой земле живёт легендарный зверь. Победи пятерых и забери их осколки Сердца мира.', need: G.SHARDS_NEEDED, have: (g) => g.meta.shards.length, target: (g) => G.Meta.nearestBossLair(g) },
  { title: 'Путь к Сердцу', text: 'Принеси осколки в Храм луны в Древних руинах.', need: 1, have: (g) => Math.hypot(g.player.pos.x - G.TEMPLE.x, g.player.pos.z - G.TEMPLE.z) < 12 ? 1 : 0, target: () => G.TEMPLE },
  { title: 'Пожиратель Тьмы', text: 'Осколки разбудили древнюю тьму. Победи Пожирателя Тьмы у Храма луны.', need: 1, have: (g) => g.meta.finalDown ? 1 : 0, target: () => G.BOSS_BY_ID.devourer },
];

G.DAILY_POOL = [
  { type: 'kill', text: (n) => 'Победи диких существ: ' + n, need: [2, 4] },
  { type: 'eat', text: (n) => 'Поешь ' + n + ' раз', need: [5, 8] },
  { type: 'drink', text: (n) => 'Попей ' + n + ' раза', need: [3, 4] },
  { type: 'friend', text: () => 'Подружись с кем-нибудь', need: [1, 1] },
  { type: 'discover', text: () => 'Открой новое место', need: [1, 1] },
  { type: 'zone', text: (n, z) => 'Побывай в землях: ' + G.ZONES[z].name, need: [1, 1] },
  { type: 'call', text: (n) => 'Позови сородичей (V) ' + n + ' раза', need: [2, 3] },
  { type: 'mark', text: (n) => 'Пометь территорию (M) ' + n + ' раза', need: [2, 2] },
  { type: 'photo', text: () => 'Сделай фото (P)', need: [1, 1] },
  { type: 'meet', text: (n) => 'Встреть новые виды: ' + n, need: [1, 2] },
];

G.FILTERS = [
  { name: 'Обычный', css: 'none' },
  { name: 'Тёплый', css: 'sepia(0.45) saturate(1.3) brightness(1.08)' },
  { name: 'Чёрно-белый', css: 'grayscale(1) contrast(1.15)' },
  { name: 'Сказочный', css: 'saturate(1.7) hue-rotate(-12deg) brightness(1.12)' },
  { name: 'Ночной', css: 'hue-rotate(160deg) saturate(0.7) brightness(1.2) contrast(1.1)' },
];

G.ROLES = { hunter: { name: 'Охотник', icon: '🗡', desc: 'выслеживает добычу и нападает первым' }, guard: { name: 'Страж', icon: '🛡', desc: 'держится рядом и защищает от любого врага' }, scout: { name: 'Разведчик', icon: '🔭', desc: 'бегает вокруг и предупреждает об опасности, еде и легендах' } };

G.MUTATIONS = [
  { id: 'albino', name: 'альбинос' }, { id: 'melanism', name: 'чёрная окраска' }, { id: 'glow', name: 'светится' },
  { id: 'horns', name: 'лишние рога' }, { id: 'rainbow', name: 'радужная шкура' }, { id: 'giant', name: 'гигант' }, { id: 'golden', name: 'золотая шкура' },
];

const $m = (id) => document.getElementById(id);
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

G.Meta = {
  // ---------- Состояние ----------
  reset(game, diff) {
    game.meta = { diff: diff || 'normal', skills: [], sp: 0, playT: 0, story: 0, storyDone: false, shards: [], finalDown: false, bossDown: {}, marks: [], dex: {}, daily: null, injury: null, windT: -1e9 };
    game.world.day = 0;
    this.newDaily(game);
  },
  save(game) {
    const m = game.meta; if (!m) return null;
    return Object.assign({}, m, { marks: m.marks.map(k => ({ x: k.x, z: k.z, t: k.t })), injury: game.player && game.player.injury ? { type: game.player.injury.type, t: game.player.injury.t, max: game.player.injury.max, side: game.player.injury.side, leg: game.player.injury.leg } : null, day: game.world.day });
  },
  load(game, d) {
    this.reset(game, d && d.diff);
    if (!d) { game.meta.sp = Math.max(0, game.player.level - 1); return; }
    const m = game.meta;
    Object.assign(m, d, { marks: [] });
    game.world.day = d.day || 0;
    (d.marks || []).forEach(k => this.addMark(game, k.x, k.z, k.t));
    if (d.injury) game.player.injury = Object.assign({}, d.injury);
    if (!m.daily) this.newDaily(game);
  },
  clear(game) { if (game.meta) game.meta.marks.forEach(k => this.removeMarkMesh(game, k)); },
  diff() { const g = G.game; return g && g.meta ? g.meta.diff : 'normal'; },
  peaceful() { return this.diff() === 'peaceful'; },
  hardcore() { return this.diff() === 'hardcore'; },
  has(id) { const g = G.game; return !!(g && g.meta && g.meta.skills.indexOf(id) >= 0); },

  // ---------- Множители для существ ----------
  hpMul(c) {
    let k = 1;
    if (c.boss) k *= c.boss.final ? 9 : 6;
    if (c.isPlayer && this.has('s1')) k *= 1.15;
    if (c.wild && c.wild.isFriend && this.has('p5')) k *= 1.25;
    return k;
  },
  atkMul(c) {
    let k = 1;
    if (c.boss) k *= c.boss.final ? 1.9 : 1.5;
    if (c.isPlayer) { if (this.has('h1')) k *= 1.12; if (this.has('h4')) k *= 1.15; }
    if (c.wild && c.wild.isFriend) { if (this.has('p5')) k *= 1.25; if (c.wild.role === 'hunter') k *= 1.2; if (c.rallyT > 0) k *= 1.2; }
    if (c.isPlayer && c.rallyT > 0) k *= 1.1;
    return k;
  },
  enMul(c) { return c.isPlayer && this.has('p1') ? 1.15 : 1; },
  stMul(c) { return c.isPlayer && this.has('p1') ? 1.15 : 1; },
  spdMul(c) {
    let k = 1;
    if (c.injury && c.injury.type === 'leg') k *= 0.62;
    if (c.isPlayer && this.has('p3')) k *= 1.1;
    if (c.wild && c.wild.role === 'scout') k *= 1.15;
    if (c.isPlayer && c.wingsFolded && c.onGround && G.hasWings(c)) k *= 1.08;
    return k;
  },
  cdMul(c) { return c.isPlayer && this.has('p4') ? 0.8 : 1; },
  meleeCdMul(c) { return c.isPlayer && this.has('h4') ? 0.82 : 1; },
  defMul(c) { return c.boss ? 0.8 : c.wild && c.wild.role === 'guard' ? 0.75 : 1; },
  // Урон по существу: сложность, засада, гроза легенд.
  dmgIn(c, from, amount) {
    let k = 1;
    if (c.isPlayer && from && from.wild && !from.wild.isFriend) { if (this.hardcore()) k *= 1.35; if (this.peaceful()) k *= 0.7; }
    if (from && from.isPlayer && c.wild) {
      if (this.has('h2') && !c.wild.hostile && c.wild.state !== 'attack' && c.wild.state !== 'flee') k *= 1.6;
      if (c.boss && this.has('h5')) k *= 1.3;
      if (this.has('h5') && Math.random() < 0.1) { k *= 2; c.game.fx.text(c.pos.clone().add(new THREE.Vector3(0, c.rig.height + 1, 0)), 'Двойной удар!', '#ffd98a'); }
    }
    return amount * k;
  },
  // Голод и жажда: сложность, навыки, холод, жара, дождь, своя территория.
  needMul(c, kind) {
    let k = 1;
    if (c.isPlayer) {
      if (this.peaceful()) k *= 0.6; else if (this.hardcore()) k *= 1.2;
      if (this.has('s2')) k *= 0.75;
      if (this.inTerritory(c.game, c.pos.x, c.pos.z)) k *= 0.8;
    }
    const tough = c.isPlayer && this.has('s4');
    if (!tough && G.Seasons) {
      if (kind === 'hunger' && G.Seasons.cold(c)) k *= 1.35;
      if (kind === 'thirst' && G.Seasons.hot(c)) k *= 1.45;
    }
    const W = c.game.world;
    if (kind === 'thirst' && W && (W.weatherHere === 'rain' || W.weatherHere === 'storm')) k *= 0.6;
    return k;
  },
  // Насколько хорошо дикие видят игрока в эту погоду.
  detectMul() {
    const W = G.game && G.game.world; if (!W) return 1;
    const pl = G.game.player, quiet = pl && pl.wingsFolded && G.hasWings(pl) ? 0.8 : 1;
    return ({ fog: 0.6, storm: 0.8, snow: 0.85, rain: 0.9 }[W.weatherHere] || 1) * quiet;
  },
  canFly(c) { return !(c.injury && c.injury.type === 'wing'); },

  // ---------- Травмы ----------
  onHit(c, dmg, from) {
    if (c.dead || this.peaceful() && c.isPlayer) return;
    if (c.boss) return;
    if (dmg < c.maxHp() * 0.2) return;
    let ch = 0.35 * (c.isPlayer && this.has('s3') ? 0.5 : 1);
    if (Math.random() > ch) return;
    const flier = c.abilities.indexOf('flight') >= 0 || c.p.body === 'bird';
    this.injure(c, flier && Math.random() < 0.45 ? 'wing' : 'leg');
  },
  fall(c, speed) {
    if (c.dead || c.buff.fly > 0 || c.p.body === 'bird' || c.p.body === 'fish') return;
    if (speed < 17) return;
    c.damage(Math.min(c.maxHp() * 0.4, (speed - 17) * 3 + 4), null, { knock: 0 });
    if (!(this.peaceful() && c.isPlayer) && Math.random() < 0.5 * (c.isPlayer && this.has('s3') ? 0.5 : 1)) this.injure(c, 'leg');
  },
  injure(c, type) {
    if (c.injury && c.injury.type === type) { c.injury.t = c.injury.max; return; }
    c.injury = { type, t: type === 'wing' ? 150 : 110, max: type === 'wing' ? 150 : 110, side: Math.random() < 0.5 ? -1 : 1, leg: Math.floor(Math.random() * 4) };
    if (type === 'wing' && c.buff.fly > 0) c.endFlight();
    if (c.isPlayer) c.game.ui.toast(type === 'wing' ? '🪶 Крыло повреждено! Летать нельзя, пока не заживёт. Отдыхай и ешь — так быстрее.' : '🦴 Ты повредил лапу и хромаешь: медленнее и без бега. Отдых, еда и логово помогают зажить.', 'bad', 5);
    else c.game.ui.toastNear(c, c.p.name + (type === 'wing' ? ' повредил крыло' : ' хромает'), 'info');
  },
  tick(c, dt) {
    if (c.rallyT > 0) c.rallyT -= dt;
    const I = c.injury; if (!I) return;
    if (I.type === 'leg') c.sprintWant = false;
    const g = c.game;
    let rate = 1 + (c.moveAmount < 0.1 ? 1 : 0) + (c.hunger > 70 ? 0.5 : 0);
    if (c.isPlayer && this.has('s3')) rate *= 2;
    if (g.den && Math.hypot(g.den.x - c.pos.x, g.den.z - c.pos.z) < 9) rate += 1.5;
    I.t -= dt * rate;
    if (I.t <= 0) { c.injury = null; if (c.isPlayer) g.ui.toast(I.type === 'wing' ? '🪶 Крыло зажило — снова можно летать!' : '🦴 Лапа зажила', 'good', 3); }
  },
  // Хромота: тело проседает на больную лапу.
  limp(c) {
    if (!c.injury || c.injury.type !== 'leg' || c.moveAmount < 0.15 || c.dead) { if (c._limp) { c._limp = false; c.rig.group.rotation.z = 0; } return; }
    c._limp = true;   // сама походка (больная лапа поджата, кивок головой, крен) — в G.Motion.limp
    if (c.rig.skinned || c.rig.drawn || !c.rig.fromParts) { const s = Math.sin(c.anim.phase * 2); c.rig.group.position.y -= Math.max(0, s) * 0.05 * c.p.size * (c.gScale || 1); c.rig.group.rotation.z = s * 0.04; }
  },

  // ---------- Навыки ----------
  nodeState(game, node, bi, ni) {
    const m = game.meta;
    if (m.skills.indexOf(node.id) >= 0) return 'own';
    const prev = ni === 0 || m.skills.indexOf(G.SKILL_TREE[bi].nodes[ni - 1].id) >= 0;
    if (!prev || game.player.level < node.lvl) return 'locked';
    return m.sp > 0 ? 'open' : 'nopoints';
  },
  learn(game, bi, ni) {
    const node = G.SKILL_TREE[bi].nodes[ni];
    if (this.nodeState(game, node, bi, ni) !== 'open') return false;
    const m = game.meta; m.sp--; m.skills.push(node.id);
    G.Audio.play('levelup');
    game.ui.toast('Навык изучен: ' + node.name + ' — ' + node.desc, 'level', 4);
    if (node.ability === 'any') game.unlockAbility();
    else if (node.ability === 'combat') this.unlockKind(game, G.COMBAT_KINDS);
    const pl = game.player; pl.hp = Math.min(pl.hp, pl.maxHp());
    return true;
  },
  unlockKind(game, kinds) {
    const pl = game.player, p = pl.p;
    let best = null, bs = -1;
    for (const a of G.ABILITIES) {
      if (pl.abilities.indexOf(a.id) >= 0 || kinds.indexOf(a.kind) < 0) continue;
      const s = game.abilityScore(p, a) + Math.random() * 0.5;
      if (s > bs) { bs = s; best = a.id; }
    }
    if (!best) { game.unlockAbility(); return; }
    pl.abilities.push(best);
    const slot = pl.equipped.indexOf(null); if (slot >= 0) pl.equipped[slot] = best;
    const a = G.ABILITY_BY_ID[best];
    game.ui.toast('Открыта способность: ' + a.icon + ' ' + a.name + (slot >= 0 ? '' : ' (поставь её на кнопку в карточке)'), 'level', 6);
  },
  onLevel(game) {
    const m = game.meta; if (!m) return;
    m.sp++;
    game.ui.toast('🌳 +1 очко навыков (журнал — ' + G.keyName(G.Input.bindings.journal) + ')', 'level', 4);
  },
  secondWind(c) {
    const g = c.game, m = g.meta;
    if (!m || !this.has('s5') || m.playT - m.windT < 300) return false;
    m.windT = m.playT;
    c.hp = Math.round(c.maxHp() * 0.4);
    g.fx.ring(c.pos, 0xffd98a, 6); g.fx.burst(c.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffd98a, 30, 6);
    g.ui.toast('✨ Второе дыхание! Ты снова на ногах.', 'level', 3);
    return true;
  },

  // ---------- Задания дня и сюжет ----------
  newDaily(game) {
    const day = game.world.day || 0, r = G.rng(G.hash('daily#' + day + '#' + (game.player ? game.player.p.seed : 1)));
    const pool = G.DAILY_POOL.slice(), tasks = [];
    while (tasks.length < 3 && pool.length) {
      const i = Math.floor(r() * pool.length), T = pool.splice(i, 1)[0];
      if (T.type === 'meet' && Object.keys(game.meta.dex).length >= G.SPECIES.length) continue;
      const need = T.need[0] + Math.floor(r() * (T.need[1] - T.need[0] + 1));
      let zone = null;
      if (T.type === 'zone') { const zs = Object.keys(G.ZONES).filter(z => z !== game.zone && (z !== 'ocean' || G.isSwimmer(game.player))); zone = zs[Math.floor(r() * zs.length)]; }
      tasks.push({ type: T.type, need, have: 0, zone, text: T.text(need, zone), done: false });
    }
    game.meta.daily = { day, tasks, bonus: false };
  },
  onNewDay(game) {
    if (!game.meta) return;
    this.newDaily(game);
    game.ui.toast('☀ Новый день! Новые задания дня — в журнале (' + G.keyName(G.Input.bindings.journal) + ')', 'info', 4);
  },
  event(game, type, data) {
    const m = game.meta; if (!m || !game.player) return;
    const D = m.daily;
    if (D) for (const t of D.tasks) {
      if (t.done || t.type !== type) continue;
      if (type === 'zone' && (!data || data.zone !== t.zone)) continue;
      t.have++;
      if (t.have >= t.need) {
        t.done = true;
        const xp = 60 + game.player.level * 10;
        game.gainXP(xp, '✅ Задание дня выполнено: ' + t.text);
        if (!D.bonus && D.tasks.every(x => x.done)) { D.bonus = true; m.sp++; game.ui.toast('🌟 Все задания дня выполнены! +1 очко навыков', 'level', 5); }
      }
    }
    if (type === 'kill' && data && data.c && !data.c.boss) { const e = m.dex[data.c.p.species]; if (e) e.killed = (e.killed || 0) + 1; }
    if (type === 'friend' && data && data.c) { const e = m.dex[data.c.p.species]; if (e) e.friends = (e.friends || 0) + 1; }
  },
  storyTick(game) {
    const m = game.meta; if (m.storyDone) return;
    const ch = G.STORY[m.story];
    if (m.story === 5 && !this.liveBoss(game, 'devourer') && !m.finalDown) this.spawnBoss(game, G.BOSS_BY_ID.devourer);
    if (ch.have(game) >= ch.need) {
      m.story++;
      G.Audio.play('discover');
      game.gainXP(100 * m.story, '📜 Глава «' + ch.title + '» пройдена');
      if (m.story >= G.STORY.length) {
        m.storyDone = true; m.sp += 3;
        game.ui.toast('🌟 Легенда о Сердце мира завершена! Ты победил тьму. +3 очка навыков. Мир остаётся твоим — живи, расти стаю, охоться на легенды.', 'level', 10);
      } else {
        const nx = G.STORY[m.story];
        game.ui.toast('📜 Новая глава: «' + nx.title + '». ' + nx.text, 'level', 7);
        if (m.story === 5) game.ui.toast('Осколки вспыхнули в храме… Земля дрожит. Из тьмы поднимается Пожиратель Тьмы!', 'bad', 6);
      }
    }
  },
  nearestBossLair(game) {
    const m = game.meta, pl = game.player;
    let best = null, bd = 1e9;
    for (const b of G.BOSSES) {
      if (b.final || m.shards.indexOf(b.id) >= 0) continue;
      const d = Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  },
  arrow(game, t) {
    const pl = game.player, dx = t.x - pl.pos.x, dz = t.z - pl.pos.z, d = Math.hypot(dx, dz);
    const fx = Math.sin(game.camYaw), fz = Math.cos(game.camYaw);
    const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    return ARROWS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8] + ' ' + Math.round(d) + ' м';
  },

  // ---------- Легендарные звери ----------
  liveBoss(game, id) { return game.wilds.find(w => w.boss && w.boss.id === id && !w.dead); },
  prepBoss(p, def) {
    p.size = def.size || 2.7;
    p.name = def.name;
    p.axes.aggression = Math.max(0.7, p.axes.aggression); p.axes.bravery = 1;
    p.boss = def.id;
  },
  spawnBoss(game, def) {
    if (game._bossSpawning && game._bossSpawning[def.id]) return;
    (game._bossSpawning = game._bossSpawning || {})[def.id] = true;
    game.spawnWild(def.text, G.hash(def.id) % 99999 + 1, { x: def.x, z: def.z, home: { x: def.x, z: def.z }, level: def.lvl + Math.floor((game.player ? game.player.level : 1) / 3), boss: def, water: !!def.water }).then((w) => {
      game._bossSpawning[def.id] = false;
      if (!w) return;
      w.boss = def; w.hp = w.maxHp();
      const crown = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTexture(), color: def.final ? 0xb070ff : 0xffb43a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
      crown.scale.set(3, 3, 1); crown.position.y = w.rig.height / w.p.size + 0.6; w.rig.group.add(crown);
    });
  },
  bossManager(game) {
    const m = game.meta, pl = game.player;
    for (const def of G.BOSSES) {
      if (def.final) continue;
      const live = this.liveBoss(game, def.id);
      const d = Math.hypot(def.x - pl.pos.x, def.z - pl.pos.z);
      if (live) {
        if (d > 150 && !live.wild.hostile) { live.dispose(); game.wilds.splice(game.wilds.indexOf(live), 1); }
        continue;
      }
      const down = m.bossDown[def.id];
      if (down != null && m.playT - down < 600) continue;
      if (d < 95) this.spawnBoss(game, def);
    }
    for (const def of G.BOSSES) {
      const d = Math.hypot(def.x - pl.pos.x, def.z - pl.pos.z);
      if (d < 45 && !(m.warned = m.warned || {})[def.id] && this.liveBoss(game, def.id)) { m.warned[def.id] = true; game.ui.toast('👑 Здесь логово легенды «' + def.name + '» (ур. ' + def.lvl + '+). Подойдёшь ближе — нападёт. Победа даст осколок Сердца мира.', 'warn', 6); }
    }
  },
  // Поведение легенды: держится у логова, бьёт по площади.
  bossThink(c, dP) {
    const w = c.wild, def = c.boss, game = c.game, pl = game.player;
    const dl = Math.hypot(c.pos.x - def.x, c.pos.z - def.z);
    if (dl > (def.final ? 60 : 42)) { w.hostile = false; w.state = 'wander'; w.target = null; w.home = { x: def.x, z: def.z }; w.wanderTo = { x: def.x, z: def.z }; c.hp = Math.min(c.maxHp(), c.hp + c.maxHp() * 0.04); return true; }
    if (w.state === 'flee') w.state = 'attack';
    const near = Math.hypot(pl.pos.x - def.x, pl.pos.z - def.z) < (def.final ? 40 : 24);
    if (!w.hostile && near && !pl.dead && !this.peaceful() && pl.buff.stealth <= 0) {
      w.hostile = true; w.state = 'attack'; w.target = pl;
      game.ui.toast('⚔ ' + def.name + ' замечает тебя!', 'bad', 3); G.Audio.play('roar', 0.7);
    }
    if (w.hostile && w.state === 'attack' && w.target && !w.target.dead) {
      c.bossT = (c.bossT == null ? 4 : c.bossT) - 0.3;
      const t = w.target;
      if (c.bossT <= 0 && c.pos.distanceTo(t.pos) < 10) {
        c.bossT = def.final ? 5 : 7;
        c.playAct('stomp', 0.9);
        game.ui.toastNear(c, def.name + ' готовит сокрушительный удар — отбегай!', 'warn');
        game.fx.ring(c.pos, 0xff5a3a, 7);
        setTimeout(() => {
          if (c.dead) return;
          game.fx.ring(c.pos, 0xffb43a, 8); game.fx.burst(c.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 0xffb43a, 40, 9);
          G.Audio.play('roar', 0.6);
          c.enemies().forEach(e => { if (e.pos.distanceTo(c.pos) < 7.5 + e.rig.radius) { e.damage(c.atk() * 1.1, c, { knock: 8 }); e.applyStatus('stun', 0.8, c); } });
        }, 800);
      }
      return false;
    }
    return !w.hostile;
  },
  onBossDown(game, c) {
    const m = game.meta, def = c.boss;
    m.bossDown[def.id] = m.playT;
    const e = this.dexEntry(game, c); e.killed = (e.killed || 0) + 1;
    if (def.final) { m.finalDown = true; game.gainXP(1000, '🏆 Пожиратель Тьмы повержен'); return; }
    if (m.shards.indexOf(def.id) < 0) {
      m.shards.push(def.id);
      game.gainXP(300, '🏆 Легенда «' + def.name + '» повержена');
      game.ui.toast('💎 Ты получил осколок Сердца мира (' + m.shards.length + '/' + G.SHARDS_NEEDED + ')', 'level', 5);
    } else game.gainXP(150, '🏆 Снова победа над «' + def.name + '»');
  },

  // ---------- Роли в стае ----------
  roleThink(c, dP) {
    const w = c.wild, game = c.game, pl = game.player, role = w.role;
    if (!role || w.isBaby || w.state === 'eat' || w.state === 'forage') return false;
    if (w.state === 'attack' && w.target && !w.target.dead) return false;
    const foe = (R, from) => game.wilds.find(o => !o.dead && !o.wild.isFriend && o !== c && (o.wild.hostile || o.wild.target === pl) && Math.hypot(o.pos.x - from.x, o.pos.z - from.z) < R);
    if (role === 'guard') {
      const e = foe(13, pl.pos);
      if (e) { w.state = 'attack'; w.target = e; game.ui.toastNear(c, '🛡 ' + c.p.name + ' встаёт на защиту!', 'good'); return true; }
      return false;
    }
    if (role === 'hunter') {
      w.huntT = (w.huntT || 0) - 0.3;
      if (w.huntT > 0 || c.hunger > 85 && game.player.hunger > 70) return false;
      w.huntT = 4;
      const prey = game.wilds.find(o => !o.dead && !o.wild.isFriend && !o.boss && o.p.size < c.p.size * 1.3 && o.pos.distanceTo(pl.pos) < 22 && o.pos.distanceTo(c.pos) < 26 && !G.inWater(o.pos.x, o.pos.z));
      if (prey) { w.state = 'attack'; w.target = prey; prey.wild.state = 'flee'; prey.wild.fleeFrom = c; game.ui.toastNear(c, '🗡 ' + c.p.name + ' выследил добычу: ' + prey.p.name, 'good'); return true; }
      return false;
    }
    if (role === 'scout') {
      const e = foe(40, pl.pos) || game.wilds.find(o => !o.dead && !o.wild.isFriend && o.boss && o.pos.distanceTo(pl.pos) < 70);
      w.scoutT = (w.scoutT || 8) - 0.3;
      if (w.scoutT <= 0) {
        w.scoutT = 20;
        let msg = null;
        if (e) msg = '⚠ ' + (e.boss ? 'легенда «' + e.p.name + '»' : 'опасный зверь — ' + e.p.name) + ': ' + this.arrow(game, e.pos);
        else if (pl.thirst < 45) { const sh = game.world.shore.slice().sort((a, b) => Math.hypot(a.x - pl.pos.x, a.z - pl.pos.z) - Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z))[0]; if (sh) msg = '💧 вода: ' + this.arrow(game, sh); }
        else if (pl.hunger < 45) { const f = G.Survival.foods(pl, 90)[0]; if (f) msg = '🍖 еда: ' + this.arrow(game, f); }
        else { const b = this.nearestBossLair(game); if (b && Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z) < 160) msg = '👑 логово легенды «' + b.name + '»: ' + this.arrow(game, b); }
        if (msg) { game.ui.toast('🔭 ' + c.p.name + ': ' + msg, 'info', 5); game.fx.ring(c.pos, 0x7fc8ff, 2); }
      }
      // бегает кругами вокруг игрока
      const a = game.time * 0.25 + (c.p.seed % 7);
      w.home = { x: pl.pos.x + Math.cos(a) * 20, z: pl.pos.z + Math.sin(a) * 20 };
      if (dP > 40) return false;
      w.state = 'wander'; w.wanderTo = w.home;
      return true;
    }
    return false;
  },
  setRole(game, w, role) {
    w.wild.role = role || null;
    if (role) game.ui.toast(w.p.name + ' теперь ' + G.ROLES[role].name.toLowerCase() + ': ' + G.ROLES[role].desc, 'good', 3);
  },
  mate(game) { return game.wilds.find(w => w.wild.isFriend && w.wild.mate && !w.dead); },
  setMate(game, w) {
    game.wilds.forEach(o => { if (o.wild) o.wild.mate = false; });
    if (w) { w.wild.mate = true; game.fx.hearts(w); game.ui.toast('💞 ' + w.p.name + ' — твоя пара. Детёныши возьмут черты обоих родителей.', 'good', 4); }
  },
  canMate(game, w) { const pl = game.player; return w.wild.isFriend && !w.wild.isBaby && w.growth >= 0.75 && w.sex !== pl.sex; },

  // ---------- Метки территории ----------
  addMark(game, x, z, t) {
    const m = game.meta, pl = game.player, col = pl ? pl.p.colors.secondary : 0xffd98a;
    const g = new THREE.Group();
    const mat = new THREE.SpriteMaterial({ map: G.glowTexture(), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 });
    const c = new THREE.Sprite(mat); c.scale.set(2.2, 2.2, 1); c.position.set(x, G.heightAt(x, z) + 0.8, z); g.add(c);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, px = x + Math.cos(a) * G.MARK_R, pz = z + Math.sin(a) * G.MARK_R; const s = new THREE.Sprite(mat); s.scale.set(0.9, 0.9, 1); s.position.set(px, Math.max(G.heightAt(px, pz), G.WATER_Y) + 0.4, pz); g.add(s); }
    game.scene.add(g);
    const k = { x, z, t: t != null ? t : m.playT, mesh: g, mat };
    m.marks.push(k);
    return k;
  },
  removeMarkMesh(game, k) { if (k.mesh && game.scene) game.scene.remove(k.mesh); },
  inTerritory(game, x, z) { const m = game.meta; return !!(m && m.marks.some(k => Math.hypot(k.x - x, k.z - z) < G.MARK_R)); },
  doMark(game) {
    const pl = game.player, m = game.meta;
    if (pl.markCd > 0 || pl.heldBy || pl.buff.fly > 0) return;
    pl.markCd = 3;
    const near = m.marks.find(k => Math.hypot(k.x - pl.pos.x, k.z - pl.pos.z) < 10);
    if (near) { near.t = m.playT; game.ui.toast('🐾 Метка обновлена', 'info', 1.5); }
    else {
      if (m.marks.length >= G.MAX_MARKS) { const old = m.marks.shift(); this.removeMarkMesh(game, old); }
      this.addMark(game, pl.pos.x, pl.pos.z);
      game.ui.toast('🐾 Территория помечена (' + m.marks.length + '/' + G.MAX_MARKS + '). На своей земле голод медленнее, раны заживают, а чужаки уходят или бросают вызов. Метка держится 15 минут.', 'good', 5);
    }
    pl.playAct('dig', 0.8);
    game.fx.ring(pl.pos, pl.p.colors.secondary, 4);
    this.event(game, 'mark');
  },
  territoryTick(game) {
    const m = game.meta, pl = game.player;
    for (let i = m.marks.length - 1; i >= 0; i--) {
      const k = m.marks[i], age = m.playT - k.t;
      k.mat.opacity = 0.7 * G.clamp(1 - (age - 780) / 120, 0.15, 1);
      if (age > 900) { this.removeMarkMesh(game, k); m.marks.splice(i, 1); game.ui.toast('🐾 Одна метка территории выветрилась', 'info', 2); }
    }
    if (!m.marks.length) return;
    if (this.inTerritory(game, pl.pos.x, pl.pos.z) && !(pl.lastHurtT != null && game.time - pl.lastHurtT < 6)) pl.hp = Math.min(pl.maxHp(), pl.hp + pl.maxHp() * 0.006);
    for (const w of game.wilds) {
      if (w.dead || w.wild.isFriend || w.boss || w.wild.hostile || w.wild.water) continue;
      if (!this.inTerritory(game, w.pos.x, w.pos.z) || w.pos.distanceTo(pl.pos) > 50) continue;
      if (w.wild.scentT > game.time) continue;
      w.wild.scentT = game.time + 25;
      const a = w.p.axes;
      if (!this.peaceful() && a.aggression > 0.4 && w.p.size >= pl.p.size * 0.8 && w.wild.state !== 'flee') {
        w.wild.hostile = true; w.wild.state = 'attack'; w.wild.target = pl;
        game.ui.toastNear(w, '⚔ Чужак ' + w.p.name + ' бросает вызов на твоей земле!', 'bad');
      } else {
        const k = m.marks.reduce((b, x) => Math.hypot(x.x - w.pos.x, x.z - w.pos.z) < Math.hypot(b.x - w.pos.x, b.z - w.pos.z) ? x : b);
        const dx = w.pos.x - k.x, dz = w.pos.z - k.z, d = Math.hypot(dx, dz) || 1;
        w.wild.home = { x: k.x + dx / d * (G.MARK_R + 12), z: k.z + dz / d * (G.MARK_R + 12) };
        w.wild.wanderTo = w.wild.home; w.wild.state = 'wander';
        game.ui.toastNear(w, w.p.name + ' чует твои метки и уходит', 'info');
      }
    }
  },

  // ---------- Зов и рык ----------
  voice(p) {
    const sp = p.species;
    if (['fox', 'wolf', 'dog'].indexOf(sp) >= 0) return 'howl';
    if (['bird', 'owl', 'phoenix', 'bat', 'butterfly'].indexOf(sp) >= 0) return 'chirp';
    if (sp === 'frog') return 'croak';
    if (['snake', 'lizard', 'turtle', 'fish', 'spider', 'beetle', 'worm', 'octopus'].indexOf(sp) >= 0) return 'hiss';
    if (['bear', 'lynx', 'cat', 'dragon', 'golem'].indexOf(sp) >= 0) return 'roar';
    return 'squeak';
  },
  sound(kind, vol, pitch) {
    const A = G.Audio, v = vol || 1, p = pitch || 1;
    if (kind === 'howl') { A.tone(380 * p, 0.7, 'sine', 0.13 * v, 1.5); A.tone(560 * p, 0.9, 'sine', 0.11 * v, 0.7, 0.6); }
    else if (kind === 'chirp') [0, 0.12, 0.24].forEach((d, i) => A.tone((1500 + i * 220) * p, 0.1, 'sine', 0.09 * v, 1.4, d));
    else if (kind === 'croak') { A.tone(140 * p, 0.16, 'square', 0.07 * v, 0.8); A.tone(120 * p, 0.2, 'square', 0.07 * v, 0.8, 0.22); }
    else if (kind === 'hiss') A.noise(0.6, 0.12 * v, 4200);
    else if (kind === 'roar') { A.tone(120 * p, 0.7, 'sawtooth', 0.12 * v, 0.7); A.noise(0.5, 0.08 * v, 500); }
    else { A.tone(820 * p, 0.18, 'triangle', 0.1 * v, 1.3); A.tone(980 * p, 0.14, 'triangle', 0.08 * v, 1.2, 0.2); }
  },
  doCall(game) {
    const pl = game.player;
    if (pl.callCd > 0) return;
    pl.callCd = 4;
    const v = this.voice(pl.p);
    this.sound(v, 1, 1 / Math.sqrt(pl.p.size));
    pl.playAct('roar', 0.9);
    game.fx.ring(pl.pos, 0x7fc8ff, 8);
    let friends = 0, answers = 0;
    for (const w of game.wilds) {
      if (w.dead) continue;
      const d = w.pos.distanceTo(pl.pos);
      if (w.wild.isFriend) { if (d < 80 && w.wild.state !== 'attack') { w.wild.state = 'follow'; friends++; } continue; }
      if (d > 55 || w.boss) continue;
      const kin = w.p.species === pl.p.species || this.voice(w.p) === v;
      if (!kin) { if (d < 25 && w.p.axes.curiosity > 0.3 && !w.wild.hostile) { w.wild.state = 'watch'; } continue; }
      answers++;
      const delay = 400 + Math.random() * 1200;
      setTimeout(() => {
        if (w.dead || !game.player) return;
        this.sound(this.voice(w.p), G.clamp(1 - d / 70, 0.25, 0.8), (0.9 + Math.random() * 0.2) / Math.sqrt(w.p.size));
        game.fx.text(w.pos.clone().add(new THREE.Vector3(0, w.rig.height + 0.8, 0)), '♪', '#7fc8ff');
        game.fx.ring(w.pos, 0x7fc8ff, 2.5);
        w.playAct('roar', 0.8);
        if (!w.wild.hostile && (w.p.axes.sociability > 0 || w.p.axes.curiosity > 0.1 || w.wild.friend > 20)) { w.wild.state = 'approach'; game.addFriendship(w, 5); }
      }, delay);
    }
    game.ui.toast('📣 Зов' + (friends ? ' · стая идёт к тебе (' + friends + ')' : '') + (answers ? ' · отвечают сородичи: ' + answers + ' — ищи их по ♪' : ' · никто из сородичей не ответил'), 'info', 3);
    this.event(game, 'call');
  },
  doRoar(game) {
    const pl = game.player;
    if (pl.roarCd > 0) return;
    if (pl.en < 10) { game.ui.toast('Мало энергии для рыка', 'warn', 1); return; }
    pl.roarCd = 8; pl.en -= 10;
    this.sound('roar', 1.2, 0.8 / Math.sqrt(pl.p.size));
    pl.playAct('roar', 1);
    game.fx.ring(pl.pos, 0xff8a3a, 10);
    let fled = 0, angry = 0;
    for (const w of game.wilds) {
      if (w.dead) continue;
      const d = w.pos.distanceTo(pl.pos);
      if (d > 20) continue;
      if (w.wild.isFriend) { w.rallyT = 10; continue; }
      if (w.boss) { if (!this.peaceful()) { w.wild.hostile = true; w.wild.state = 'attack'; w.wild.target = pl; angry++; } continue; }
      const a = w.p.axes;
      if (w.p.size > pl.p.size * 1.15 && a.aggression > 0.3 && !this.peaceful()) { w.wild.hostile = true; w.wild.state = 'attack'; w.wild.target = pl; angry++; game.ui.toastNear(w, w.p.name + ' принимает вызов!', 'bad'); }
      else { w.applyStatus('fear', 4, pl); fled++; }
    }
    pl.rallyT = 10;
    game.ui.toast('🦁 Рык!' + (fled ? ' Разбегаются: ' + fled : '') + (angry ? ' · принимают вызов: ' + angry : '') + ' · стая воодушевлена', 'info', 3);
  },

  // ---------- Энциклопедия ----------
  dexKey(c) { return c.boss ? 'boss:' + c.boss.id : c.p.species; },
  dexEntry(game, c) {
    const m = game.meta, key = this.dexKey(c);
    let e = m.dex[key];
    if (!e) {
      e = m.dex[key] = { name: c.boss ? c.boss.name : c.p.speciesName, boss: !!c.boss, zone: G.zoneAt(c.pos.x, c.pos.z), first: c.p.name, diet: c.p.diet, body: c.p.body, met: 0, killed: 0, friends: 0, thumb: null, t: m.playT };
      this.snap(game, c, e);
      this.event(game, 'meet');
      game.ui.toast('📖 Новый вид в энциклопедии: ' + e.name, 'info', 3);
    }
    return e;
  },
  dexTick(game) {
    const pl = game.player;
    for (const w of game.wilds) {
      if (w.dead || w.pos.distanceTo(pl.pos) > 14) continue;
      const key = this.dexKey(w);
      if (!game.meta.dex[key]) { this.dexEntry(game, w); return; }
      if (!w._met) { w._met = true; game.meta.dex[key].met++; }
    }
  },
  // Снимок существа для энциклопедии (в маленькую текстуру).
  snap(game, c, e) {
    try {
      const R = game.renderer, W = 160, H = 120;
      const rt = this._rt || (this._rt = new THREE.WebGLRenderTarget(W, H));
      rt.texture.encoding = THREE.sRGBEncoding;
      const cam = this._cam || (this._cam = new THREE.PerspectiveCamera(38, W / H, 0.1, 300));
      const h = c.rig.height, f = c.forward(), dist = 2.4 + h * 2.3;
      cam.position.set(c.pos.x + (f.x * 0.8 + f.z * 0.6) * dist, c.pos.y + h * 0.8 + 0.3, c.pos.z + (f.z * 0.8 - f.x * 0.6) * dist);
      cam.lookAt(c.pos.x, c.pos.y + h * 0.45, c.pos.z);
      R.setRenderTarget(rt); R.render(game.scene, cam); R.setRenderTarget(null);
      const buf = new Uint8Array(W * H * 4); R.readRenderTargetPixels(rt, 0, 0, W, H, buf);
      let sum = 0; for (let i = 0; i < buf.length; i += 4) sum += buf[i] + buf[i + 1] + buf[i + 2];
      const gain = G.clamp(110 / Math.max(1, sum / (W * H * 3)), 1, 3);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = ((H - 1 - y) * W + x) * 4, d = (y * W + x) * 4; img.data[d] = Math.min(255, buf[s] * gain); img.data[d + 1] = Math.min(255, buf[s + 1] * gain); img.data[d + 2] = Math.min(255, buf[s + 2] * gain); img.data[d + 3] = 255; }
      ctx.putImageData(img, 0, 0);
      e.thumb = cv.toDataURL('image/jpeg', 0.72);
    } catch (er) { console.warn(er); }
  },

  // ---------- Фоторежим ----------
  photoEnter(game) {
    if (game.state !== 'play') return;
    game.state = 'photo';
    const dist = 4.2 + game.player.rig.height * 2.2;
    this.ph = { yaw: game.camYaw, pitch: game.camPitch, dist, filter: 0, hint: true };
    game.ui.show('photo');
    this.photoUI();
  },
  photoExit(game) {
    game.canvas.style.filter = 'none';
    game.state = 'play'; game.ui.show('hud'); G.Input.lock();
  },
  photoUI() { const ph = this.ph; $m('photo-filter').textContent = G.FILTERS[ph.filter].name; $m('photo-bar').classList.toggle('hidden', !ph.hint); G.game.canvas.style.filter = G.FILTERS[ph.filter].css; },
  photoFrame(game, dt) {
    const I = G.Input, ph = this.ph, pl = game.player;
    const look = I.lookDelta(dt, game.settings);
    ph.yaw -= look.x; ph.pitch = G.clamp(ph.pitch + look.y, -0.6, 1.4);
    const target = new THREE.Vector3(pl.pos.x, pl.pos.y + pl.rig.height * 0.7, pl.pos.z);
    const cp = Math.cos(ph.pitch);
    game.camera.position.set(target.x - Math.sin(ph.yaw) * cp * ph.dist, target.y + Math.sin(ph.pitch) * ph.dist, target.z - Math.cos(ph.yaw) * cp * ph.dist);
    const gh = G.heightAt(game.camera.position.x, game.camera.position.z) + 0.3;
    if (game.camera.position.y < gh) game.camera.position.y = gh;
    game.camera.lookAt(target);
    for (let i = 0; i < G.FILTERS.length; i++) if (I.keys['Digit' + (i + 1)] && !I.prevKeys['Digit' + (i + 1)]) { ph.filter = i; this.photoUI(); }
    if (I.keys.KeyH && !I.prevKeys.KeyH) { ph.hint = !ph.hint; this.photoUI(); }
    if ((I.keys.Enter && !I.prevKeys.Enter) || (I.keys.Mouse0 && !I.prevKeys.Mouse0)) this.photoShot(game);
    if ((I.keys.Escape && !I.prevKeys.Escape) || I.pressed('photo')) this.photoExit(game);
  },
  photoShot(game) {
    game.renderer.render(game.scene, game.camera);
    const src = game.renderer.domElement, cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    const ctx = cv.getContext('2d');
    ctx.filter = G.FILTERS[this.ph.filter].css;
    ctx.drawImage(src, 0, 0);
    const url = cv.toDataURL('image/png');
    const a = document.createElement('a'); a.href = url; a.download = 'sushchestvo-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png';
    document.body.appendChild(a); a.click(); a.remove();
    const fl = $m('photo-flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    G.Audio.noise(0.08, 0.2, 6000);
    // кто в кадре — попадает в энциклопедию с этим снимком
    const cam = game.camera, v = new THREE.Vector3();
    let best = null, bs = 1e9;
    for (const w of game.wilds) {
      if (w.dead || w.pos.distanceTo(cam.position) > 30) continue;
      v.copy(w.pos); v.y += w.rig.height * 0.5; v.project(cam);
      if (Math.abs(v.x) > 0.6 || Math.abs(v.y) > 0.6 || v.z > 1) continue;
      const s = Math.hypot(v.x, v.y) + w.pos.distanceTo(cam.position) * 0.02;
      if (s < bs) { bs = s; best = w; }
    }
    if (best) {
      const e = this.dexEntry(game, best), t = document.createElement('canvas'); t.width = 160; t.height = 120;
      const sw = cv.width, sh = cv.height, k = Math.min(sw / 160, sh / 120);
      t.getContext('2d').drawImage(cv, (sw - 160 * k) / 2, (sh - 120 * k) / 2, 160 * k, 120 * k, 0, 0, 160, 120);
      e.thumb = t.toDataURL('image/jpeg', 0.75); e.photo = true;
      game.ui.toast('📷 Снимок сохранён · ' + e.name + ' — фото в энциклопедии', 'good', 3);
    } else game.ui.toast('📷 Снимок сохранён в загрузки', 'good', 2);
    this.event(game, 'photo');
  },

  // ---------- Мутации и наследование ----------
  mutate(p, r) {
    const M = G.MUTATIONS[Math.floor(r() * G.MUTATIONS.length)];
    switch (M.id) {
      case 'albino': p.colors.primary = 0xf2efe8; p.colors.secondary = 0xffc0cc; break;
      case 'melanism': p.colors.primary = 0x141418; p.colors.secondary = 0x3a3a4a; break;
      case 'glow': p.glow = true; if (p.materials.indexOf('glow') < 0) p.materials.push('glow'); break;
      case 'horns': if (p.parts) p.parts.horns = p.parts.horns === 'none' ? 'two' : 'antlers'; if (p.parts3d && G.Assets && G.Assets.bySlot.horns) { const L = G.Assets.bySlot.horns; p.parts3d.horns = L[Math.floor(r() * L.length)].id; } break;
      case 'rainbow': p.colors.rainbow = true; break;
      case 'giant': p.size = Math.min(2.2, p.size * 1.25); break;
      case 'golden': p.colors.primary = 0xe0b040; p.colors.secondary = 0xfff0a0; if (p.materials.indexOf('metal') < 0) p.materials.push('metal'); break;
    }
    p.mutation = M.id; p.mutationName = M.name;
  },

  // ---------- Каждый кадр ----------
  update(game, dt) {
    const m = game.meta, pl = game.player; if (!m || !pl) return;
    m.playT += dt;
    if (pl.markCd > 0) pl.markCd -= dt; if (pl.callCd > 0) pl.callCd -= dt; if (pl.roarCd > 0) pl.roarCd -= dt;
    // лава жжёт
    const L = game.world.lava;
    if (L) for (const c of [pl].concat(game.wilds)) {
      if (c.dead || c.buff.fly > 0 || Math.hypot(c.pos.x - L.x, c.pos.z - L.z) > L.r || c.pos.y > L.y + 0.8) continue;
      if (c.p.element === 'fire' || c.boss) continue;
      c.lavaT = (c.lavaT || 0) - dt;
      if (c.lavaT <= 0) { c.lavaT = 0.6; c.damage(6 + c.maxHp() * 0.06, null, { color: 0xff6a1a, knock: 0 }); c.applyStatus('burn', 2); if (c.isPlayer && !this._lavaHint) { this._lavaHint = true; game.ui.toast('🔥 Лава! Выбирайся скорее — огненные существа и летуны её не боятся.', 'bad', 3); } }
      if (c.pos.y < L.y + 0.4) c.pos.y = L.y + 0.4;
    }
    m.tickT = (m.tickT || 0) - dt;
    if (m.tickT > 0) return;
    m.tickT = 1;
    this.bossManager(game);
    this.storyTick(game);
    this.territoryTick(game);
    this.dexTick(game);
    // стражи отвлекают врагов на себя
    for (const w of game.wilds) {
      if (w.dead || w.wild.isFriend || w.wild.target !== pl || w.wild.state !== 'attack') continue;
      const gd = game.wilds.find(o => o.wild.isFriend && o.wild.role === 'guard' && !o.dead && o.pos.distanceTo(w.pos) < 8);
      if (gd && Math.random() < 0.3) { w.wild.target = gd; game.ui.toastNear(gd, '🛡 ' + gd.p.name + ' отвлекает ' + w.p.name + ' на себя', 'good'); }
    }
  },

  // ---------- Клавиши ----------
  keys(game) {
    const I = G.Input;
    if (I.pressed('journal')) { game.ui.openJournal(); return true; }
    if (I.pressed('photo')) { this.photoEnter(game); return true; }
    if (I.pressed('call')) this.doCall(game);
    if (I.pressed('roar')) this.doRoar(game);
    if (I.pressed('mark')) this.doMark(game);
    this.wingKey(game);
    return false;
  },
  // Z: коротко — сложить или раскрыть крылья, удерживать — потянуться.
  wingKey(game) {
    const pl = game.player, I = G.Input;
    if (!pl || !G.hasWings(pl)) return;
    const down = I.isDown('wings'), now = performance.now();
    if (down && !pl._zDown) pl._zT0 = now;
    pl.wingStretch = down && now - (pl._zT0 || now) > 350 && pl.onGround;
    if (!down && pl._zDown && now - (pl._zT0 || now) <= 350) {
      pl.wingsFolded = !pl.wingsFolded;
      const ws = G.wingState(pl.rig); if (G.Audio.wing) G.Audio.wing(ws && ws.kind || 'bird', 0.6, pl.p.size);
      game.ui.toast(pl.wingsFolded ? '🪶 Крылья сложены: быстрее и тише на земле' : '🪶 Крылья раскрыты: прыжки дальше, можно планировать вниз', 'info', 1.6);
    }
    pl._zDown = down;
  },

  // ---------- HUD ----------
  hud(game) {
    const m = game.meta, pl = game.player, W = game.world; if (!m) return;
    const bits = [G.Seasons ? G.Seasons.label(W) : ''];
    if (this.inTerritory(game, pl.pos.x, pl.pos.z)) bits.push('🐾 Своя земля');
    if (pl.injury) bits.push((pl.injury.type === 'wing' ? '🪶 Крыло повреждено ' : '🦴 Хромаешь ') + Math.ceil(pl.injury.t) + ' с');
    if (G.Seasons && !this.has('s4')) { if (G.Seasons.cold(pl)) bits.push('🥶 Холодно'); else if (G.Seasons.hot(pl)) bits.push('🥵 Жарко'); }
    const D = G.DIFFICULTY[m.diff]; if (m.diff !== 'normal') bits.push(D.icon + ' ' + D.name);
    $m('hud-info2').textContent = bits.filter(Boolean).join('   ·   ');
    const sp = $m('sp-hint');
    if (m.sp > 0) { sp.classList.remove('hidden'); sp.textContent = '🌳 Очки навыков: ' + m.sp + ' — журнал (' + G.keyName(G.Input.bindings.journal) + ')'; } else sp.classList.add('hidden');
    // сюжет
    let q = '';
    if (!m.storyDone) {
      const ch = G.STORY[m.story], t = ch.target && ch.target(game);
      q = '<b>📜 ' + ch.title + '</b> · ' + Math.min(ch.need, ch.have(game)) + '/' + ch.need + (t ? ' · ' + this.arrow(game, t) + (t.name ? ' (' + t.name + ')' : '') : '') + '<br><span>' + ch.text + '</span>';
    } else q = '<b>🌟 Легенда завершена</b>';
    const D2 = m.daily; if (D2) q += '<div class="dq">' + D2.tasks.map(t => (t.done ? '✅ ' : '◻ ') + t.text + (t.need > 1 && !t.done ? ' (' + t.have + '/' + t.need + ')' : '')).join('<br>') + '</div>';
    if (q !== this._q) { $m('quest-track').innerHTML = q; this._q = q; }
    // полоса легенды
    const b = game.wilds.find(w => w.boss && !w.dead && w.pos.distanceTo(pl.pos) < 40 && (w.wild.hostile || pl.combatTarget === w));
    const bb = $m('boss-bar');
    if (b) { bb.classList.remove('hidden'); $m('boss-name').textContent = '👑 ' + b.boss.name + ' · ур. ' + b.level; $m('boss-fill').style.width = (b.hp / b.maxHp() * 100) + '%'; } else bb.classList.add('hidden');
  },

  // ---------- Хардкор: смерть навсегда ----------
  permadeath(game) {
    const m = game.meta, pl = game.player;
    localStorage.removeItem(G.SAVE_KEY); if (G.Cloud) G.Cloud.remove(G.SAVE_KEY);
    game.state = 'over'; G.Input.unlock();
    $m('go-text').innerHTML = G.esc(pl.p.name) + ' прожил ' + ((game.world.day || 0) + 1) + ' дн. и дошёл до уровня ' + pl.level + '.<br>Друзей в стае: ' + game.wilds.filter(w => w.wild.isFriend && !w.dead).length + ' · легенд повержено: ' + m.shards.length + ' · видов в энциклопедии: ' + Object.keys(m.dex).length + '.<br>Сохранение удалено. Хардкор не прощает.';
    game.ui.show('gameover');
  },
};
G.MARK_R = 24;
G.MAX_MARKS = 6;

// ---------- Журнал: задания, навыки, стая, энциклопедия ----------
G.UI.prototype.openJournal = function (tab) {
  const g = this.game;
  g.state = 'journal'; G.Input.unlock();
  this.jTab = tab || this.jTab || 'quests';
  this.show('journal');
  this.renderJournal();
};
G.UI.prototype.renderJournal = function () {
  const g = this.game, m = g.meta, pl = g.player, tab = this.jTab;
  document.querySelectorAll('#jr-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  let h = '';
  if (tab === 'quests') {
    h += '<h3>📜 Легенда о Сердце мира</h3>';
    G.STORY.forEach((ch, i) => {
      const st = i < m.story || m.storyDone ? 'done' : i === m.story ? 'now' : 'later';
      h += '<div class="qrow ' + st + '"><b>' + (st === 'done' ? '✅' : st === 'now' ? '▶' : '🔒') + ' Глава ' + (i + 1) + '. ' + ch.title + '</b>' + (st !== 'later' ? '<div class="note">' + ch.text + (st === 'now' ? ' — ' + Math.min(ch.need, ch.have(g)) + '/' + ch.need : '') + '</div>' : '') + '</div>';
    });
    h += '<p class="note">💎 Осколки Сердца: ' + m.shards.length + '/' + G.SHARDS_NEEDED + (m.shards.length ? ' — ' + m.shards.map(id => G.BOSS_BY_ID[id].name).join(', ') : '') + '</p>';
    h += '<h3>☀ Задания дня ' + ((g.world.day || 0) + 1) + '</h3>';
    m.daily.tasks.forEach(t => { h += '<div class="qrow ' + (t.done ? 'done' : 'now') + '">' + (t.done ? '✅ ' : '◻ ') + t.text + (t.need > 1 ? ' — ' + Math.min(t.have, t.need) + '/' + t.need : '') + '</div>'; });
    h += '<p class="note">Каждое задание — опыт. Все три за день — ещё и очко навыков. Новые задания приходят каждое утро.</p>';
    h += '<h3>👑 Легендарные звери</h3><div class="bossgrid">' + G.BOSSES.filter(b => !b.final || m.story >= 5).map(b => {
      const down = m.shards.indexOf(b.id) >= 0 || (b.final && m.finalDown);
      const wait = m.bossDown[b.id] != null && m.playT - m.bossDown[b.id] < 600;
      return '<div class="boss ' + (down ? 'down' : '') + '"><b>' + b.name + '</b><span class="note">' + G.ZONES[b.zone].name + ' · ур. ' + b.lvl + '+' + (down ? ' · побеждён' : '') + (wait ? ' · вернётся через ' + Math.ceil((600 - (m.playT - m.bossDown[b.id])) / 60) + ' мин' : '') + '</span></div>';
    }).join('') + '</div>';
  } else if (tab === 'skills') {
    h += '<p class="note">Очки навыков: <b>' + m.sp + '</b>. Одно очко за каждый новый уровень и за все задания дня. Навыки открываются по порядку в каждой ветке.</p><div class="tree">';
    G.SKILL_TREE.forEach((B, bi) => {
      h += '<div class="branch"><h3>' + B.icon + ' ' + B.name + '</h3>';
      B.nodes.forEach((n, ni) => {
        const st = G.Meta.nodeState(g, n, bi, ni);
        h += '<button class="node ' + st + '" data-b="' + bi + '" data-n="' + ni + '"' + (st === 'open' ? '' : ' disabled') + '><b>' + (st === 'own' ? '✅ ' : st === 'locked' ? '🔒 ' : '') + n.name + '</b><span>' + n.desc + '</span><span class="lv">ур. ' + n.lvl + '</span></button>';
      });
      h += '</div>';
    });
    h += '</div>';
  } else if (tab === 'pack') {
    const fr = g.wilds.filter(w => w.wild.isFriend && !w.dead);
    h += '<p class="note">Дай друзьям роли: 🗡 охотник выслеживает добычу, 🛡 страж защищает тебя и отвлекает врагов, 🔭 разведчик предупреждает об опасности, еде и легендах. 💞 Пара — с ней появляются детёныши с чертами обоих родителей' + (pl.sex === 'f' ? '' : ' (яйца откладывает она)') + ', иногда с редкой мутацией.</p>';
    if (!fr.length) h += '<p>Пока в стае никого нет. Подружись с дикими: подходи спокойно и угощай.</p>';
    fr.forEach((w, i) => {
      const r = w.wild.role;
      h += '<div class="packrow"><div><b>' + (w.wild.mate ? '💞 ' : '') + G.esc(w.p.name) + '</b> <span class="note">' + w.p.speciesName + ' ' + (w.sex === 'f' ? '♀' : '♂') + ' · ' + (w.wild.isBaby ? 'детёныш ' + Math.floor(w.growth * 100) + '%' : G.Life.stageName(w)) + (w.p.mutationName ? ' · мутация: ' + w.p.mutationName : '') + (w.injury ? ' · травма' : '') + '</span></div><div class="slots">' +
        ['', 'hunter', 'guard', 'scout'].map(k => '<button class="small' + ((r || '') === k ? ' on' : '') + '" data-w="' + i + '" data-role="' + k + '"' + (w.wild.isBaby ? ' disabled' : '') + '>' + (k ? G.ROLES[k].icon + ' ' + G.ROLES[k].name : 'Просто рядом') + '</button>').join('') +
        (G.Meta.canMate(g, w) ? '<button class="small' + (w.wild.mate ? ' on' : '') + '" data-w="' + i + '" data-mate="1">💞 Пара</button>' : '') + '</div></div>';
    });
    this._jFriends = fr;
  } else if (tab === 'dex') {
    const keys = Object.keys(m.dex).sort((a, b) => (m.dex[a].boss - m.dex[b].boss) || m.dex[a].t - m.dex[b].t);
    const nSp = keys.filter(k => !m.dex[k].boss).length;
    h += '<p class="note">Встречено видов: ' + nSp + ' из ' + G.SPECIES.length + ' · легенд: ' + keys.filter(k => m.dex[k].boss).length + '. Подойди к новому существу — оно попадёт сюда. Фото из фоторежима (' + G.keyName(G.Input.bindings.photo) + ') заменяют снимки.</p><div class="dex">';
    keys.forEach(k => {
      const e = m.dex[k], D = G.DIETS[e.diet] || G.DIETS.omnivore;
      h += '<div class="dexcard' + (e.boss ? ' boss' : '') + '">' + (e.thumb ? '<img src="' + e.thumb + '">' : '<div class="noimg">?</div>') + '<b>' + (e.boss ? '👑 ' : '') + G.esc(e.name) + '</b><span class="note">' + (G.ZONES[e.zone] ? G.ZONES[e.zone].name : '') + ' · ' + D.icon + ' ' + D.name + '</span><span class="note">Встреч: ' + Math.max(1, e.met) + ' · побед: ' + (e.killed || 0) + ' · друзей: ' + (e.friends || 0) + '</span></div>';
    });
    h += '</div>';
  }
  $m('jr-body').innerHTML = h;
  $m('jr-body').querySelectorAll('button.node').forEach(b => b.addEventListener('click', () => { if (G.Meta.learn(g, +b.dataset.b, +b.dataset.n)) this.renderJournal(); }));
  $m('jr-body').querySelectorAll('button[data-role]').forEach(b => b.addEventListener('click', () => { G.Meta.setRole(g, this._jFriends[+b.dataset.w], b.dataset.role); G.Audio.play('ui'); this.renderJournal(); }));
  $m('jr-body').querySelectorAll('button[data-mate]').forEach(b => b.addEventListener('click', () => { const w = this._jFriends[+b.dataset.w]; G.Meta.setMate(g, w.wild.mate ? null : w); G.Audio.play('friend'); this.renderJournal(); }));
};

// Кнопки журнала, сложности, конца игры и колесо в фоторежиме.
(function () {
  const ui = () => G.game && G.game.ui;
  document.querySelectorAll('#jr-tabs button').forEach(b => b.addEventListener('click', () => { const u = ui(); u.jTab = b.dataset.tab; G.Audio.play('ui'); u.renderJournal(); }));
  $m('btn-jr-close').addEventListener('click', () => ui().closeOverlay());
  window.addEventListener('keydown', (e) => {
    const u = ui(); if (!u || G.Input.rebinding) return;
    if (u.current === 'journal' && (e.code === G.Input.bindings.journal || e.code === 'Escape')) { e.preventDefault(); u.closeOverlay(); }
  });
  window.addEventListener('wheel', (e) => { const g = G.game; if (g && g.state === 'photo' && G.Meta.ph) G.Meta.ph.dist = G.clamp(G.Meta.ph.dist * (e.deltaY > 0 ? 1.1 : 0.9), 1.5, 40); }, { passive: true });
  const setDiff = (d) => { const u = ui(); if (u) u.difficulty = d; ['peaceful', 'normal', 'hardcore'].forEach(k => $m('diff-' + k).classList.toggle('on', k === d)); $m('diff-note').textContent = G.DIFFICULTY[d].desc; };
  ['peaceful', 'normal', 'hardcore'].forEach(k => $m('diff-' + k).addEventListener('click', () => { G.Audio.play('ui'); setDiff(k); }));
  window.addEventListener('load', () => setDiff('normal'));
  $m('btn-go-menu').addEventListener('click', () => { const g = G.game; g.teardown(); g.state = 'menu'; g.ui.show('menu'); });
})();
