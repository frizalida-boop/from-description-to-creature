// Выживание: выносливость и бег, голод и жажда, питание (диеты), туши добычи, захваты (хватка, схватить, тащить).
'use strict';

// ---------- Диеты ----------
G.DIETS = {
  carnivore:   { name: 'Хищник',        icon: '🍖', eats: ['meat'],                                  desc: 'ест мясо' },
  herbivore:   { name: 'Травоядное',    icon: '🌿', eats: ['grass', 'fruit', 'berry'],               desc: 'ест траву, ягоды и фрукты' },
  omnivore:    { name: 'Всеядное',      icon: '🍽️', eats: ['meat', 'fruit', 'berry', 'insects', 'fish'], desc: 'ест почти всё' },
  insectivore: { name: 'Насекомоядное', icon: '🐜', eats: ['insects'],                               desc: 'ест насекомых из муравейников' },
  piscivore:   { name: 'Рыбоед',        icon: '🐟', eats: ['fish', 'fishmeat'],                      desc: 'ловит рыбу' },
  scavenger:   { name: 'Падальщик',     icon: '🦴', eats: ['meat', 'rotten'],                        desc: 'ест туши, даже старые' },
  nectarivore: { name: 'Нектарник',     icon: '🌸', eats: ['nectar', 'fruit'],                       desc: 'пьёт нектар цветов' },
};
G.SPECIES_DIET = {
  fox: 'omnivore', wolf: 'carnivore', dog: 'omnivore', cat: 'carnivore', lynx: 'carnivore', bear: 'omnivore', rabbit: 'herbivore', deer: 'herbivore',
  unicorn: 'herbivore', dragon: 'carnivore', lizard: 'insectivore', turtle: 'herbivore', hedgehog: 'insectivore', mouse: 'herbivore', frog: 'insectivore',
  owl: 'carnivore', bird: 'omnivore', phoenix: 'nectarivore', snake: 'carnivore', worm: 'herbivore', fish: 'piscivore', beetle: 'scavenger',
  spider: 'insectivore', butterfly: 'nectarivore', monkey: 'omnivore', golem: 'herbivore', gnome: 'omnivore', bat: 'insectivore', octopus: 'piscivore',
};
G.DIET_WORDS = [
  { diet: 'herbivore', words: ['травояд', 'ест трав', 'щиплет', 'пасётся', 'пасется', 'herbivor', 'vegetar', 'вегетар', 'grazes'] },
  { diet: 'carnivore', words: ['хищн', 'плотояд', 'мясояд', 'ест мяс', 'carnivor', 'meat'] },
  { diet: 'omnivore', words: ['всеяд', 'ест всё', 'ест все', 'omnivor'] },
  { diet: 'insectivore', words: ['насекомояд', 'ест насеком', 'ест жуков', 'муравьед', 'ест муравь', 'insectivor', 'eats bugs', 'eats insects'] },
  { diet: 'piscivore', words: ['рыбояд', 'рыбоед', 'ест рыб', 'ловит рыб', 'рыболов', 'piscivor', 'eats fish', 'catches fish'] },
  { diet: 'scavenger', words: ['падал', 'стервятн', 'scaveng', 'vulture', 'гриф'] },
  { diet: 'nectarivore', words: ['нектар', 'пыльц', 'nectar', 'pollen', 'пьёт сок цвет', 'колибри', 'hummingbird'] },
];
G.dietFromText = function (text) {
  const t = String(text || '').toLowerCase().replace(/ё/g, 'е');
  for (const d of G.DIET_WORDS) if (d.words.some(w => t.indexOf(w.replace(/ё/g, 'е')) >= 0)) return d.diet;
  return null;
};
G.canEat = (c, kind) => { const d = G.DIETS[c.p.diet || 'omnivore']; return d.eats.indexOf(kind) >= 0; };

// ---------- Узоры и случайная внешность ----------
G.PATTERNS = { none: 'без узора', stripes: 'полоски', spots: 'пятна', patches: 'пятна-заплатки', gradient: 'светлое брюшко', rosettes: 'розетки (как у леопарда)', zebra: 'зебра', speckles: 'крапинки', saddle: 'тёмная спина', marble: 'мраморные разводы', bands: 'кольца', socks: 'тёмные лапы и морда' };
G.PATTERN_WORDS = [
  { type: 'rosettes', words: ['розетк', 'леопард', 'ягуар', 'rosette'] },
  { type: 'zebra', words: ['зебр', 'zebra'] },
  { type: 'speckles', words: ['крапин', 'веснушк', 'speckle'] },
  { type: 'saddle', words: ['тёмная спина', 'темная спина', 'чепрак', 'saddle'] },
  { type: 'marble', words: ['мрамор', 'развод', 'marble'] },
  { type: 'bands', words: ['кольц', 'полосатый хвост', 'band'] },
  { type: 'stripes', words: ['полос', 'тигров', 'stripe', 'striped'] },
  { type: 'spots', words: ['пятнист', 'пятныш', 'горош', 'spot', 'dotted'] },
  { type: 'patches', words: ['пятна', 'пятн', 'пегий', 'пегая', 'коров', 'далмат', 'patch', 'piebald', 'calico'] },
  { type: 'gradient', words: ['брюшк', 'животик', 'переход', 'градиент', 'belly', 'gradient'] },
];
G.patternFromText = function (text) {
  const t = String(text || '').toLowerCase();
  for (const d of G.PATTERN_WORDS) if (d.words.some(w => t.indexOf(w) >= 0)) return d.type;
  return null;
};
// Случайная раскраска: цвета, узор и шкура (мех, чешуя, перья) под тип тела.
G.randomLook = function (p, r, wildness) {
  const hsl = (h, s, l) => new THREE.Color().setHSL(((h % 1) + 1) % 1, G.clamp(s, 0, 1), G.clamp(l, 0.06, 0.9)).getHex();
  if (r() < (wildness == null ? 1 : wildness) && !(p.colorNames && p.colorNames.length)) {
    const h = r(), s = 0.3 + r() * 0.55, l = 0.22 + r() * 0.38;
    const scheme = r.pick(['complement', 'analog', 'mono', 'contrast']);
    p.colors.primary = hsl(h, s, l);
    p.colors.secondary = scheme === 'complement' ? hsl(h + 0.5, s, l + 0.2) : scheme === 'analog' ? hsl(h + 0.09, s, l + 0.25) : scheme === 'mono' ? hsl(h, s * 0.6, l + 0.35) : hsl(h + 0.33, 0.8, 0.55);
  } else {
    const c = new THREE.Color(p.colors.primary), o = {}; c.getHSL(o);
    p.colors.primary = hsl(o.h + (r() - 0.5) * 0.08, o.s * (0.8 + r() * 0.4), o.l * (0.8 + r() * 0.45));
  }
  const types = ['stripes', 'spots', 'patches', 'gradient', 'none', 'rosettes', 'zebra', 'speckles', 'saddle', 'marble', 'bands', 'socks'];
  const type = r.pick(types);
  const dark = new THREE.Color(p.colors.primary).multiplyScalar(0.35).getHex();
  p.pattern = { type, color: type === 'gradient' ? p.colors.secondary : r() < 0.5 ? dark : p.colors.secondary, scale: 0.8 + r() * 0.8 };
  const reptile = ['lizard', 'turtle', 'snake', 'dragon', 'frog', 'fish', 'octopus', 'worm'].indexOf(p.species) >= 0;
  const skins = p.body === 'bird' || p.species === 'phoenix' || p.species === 'owl' ? ['feathers', 'feathers', 'fur'] : reptile ? ['scales', 'scales', 'slime'] : p.body === 'insect' ? ['shell', 'fur', 'scales'] : p.species === 'golem' ? ['stone', 'crystal', 'metal'] : ['fur', 'fur', 'fur', 'scales', 'feathers'];
  if (p.colorNames && p.colorNames.length) wildness = 0; // цвета из описания не трогаем
  p.skin = r.pick(skins);
  if (p.materials && p.materials.indexOf(p.skin) < 0) p.materials = [p.skin].concat(p.materials.filter(m => ['fur', 'scales', 'feathers', 'shell', 'slime'].indexOf(m) < 0));
  return p;
};

// Узор рисуется прямо в шейдере по координатам модели (не нужна развёртка UV).
G.applyPattern = function (m, p) {
  const P = p.pattern;
  if (!P || !P.type || P.type === 'none') return;
  const T = { stripes: 1, spots: 2, patches: 3, gradient: 4, rosettes: 5, zebra: 6, speckles: 7, saddle: 8, marble: 9, bands: 10, socks: 11 }[P.type] || 0;
  if (!T) return;
  const u = { uPatType: { value: T }, uPatCol: { value: new THREE.Color(P.color).convertSRGBToLinear() }, uPatScale: { value: 1 }, uPatH: { value: 1 }, uPatMin: { value: 0 }, k: P.scale || 1 };
  m.userData.patternU = u;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPatType = u.uPatType; sh.uniforms.uPatCol = u.uPatCol; sh.uniforms.uPatScale = u.uPatScale; sh.uniforms.uPatH = u.uPatH; sh.uniforms.uPatMin = u.uPatMin;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPatPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatPos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vPatPos;
uniform int uPatType; uniform vec3 uPatCol; uniform float uPatScale; uniform float uPatH; uniform float uPatMin;
float pHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pNoise(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float pCell(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); float d = 1.0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) { vec3 o = vec3(float(a), float(b), float(c));
    vec3 h = vec3(pHash(i + o), pHash(i + o + 7.1), pHash(i + o + 13.7)); d = min(d, length(o + h * 0.8 - f)); }
  return d; }`).replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 q = vPatPos * uPatScale * 4.0; float k = 0.0;
  if (uPatType == 1) { float s = sin(q.z * 3.2 + q.y * 0.8 + pNoise(q * 1.3) * 3.0); k = smoothstep(0.35, 0.6, s); }
  else if (uPatType == 2) { float d = pCell(q * 1.4); k = 1.0 - smoothstep(0.22, 0.32, d); }
  else if (uPatType == 3) { float n = pNoise(q * 0.55) * 0.7 + pNoise(q * 1.6) * 0.3; k = smoothstep(0.55, 0.62, n); }
  else if (uPatType == 4) { k = 1.0 - smoothstep(0.2, 0.6, (vPatPos.y - uPatMin) / max(0.01, uPatH)); k *= 0.85; }
  else if (uPatType == 5) { float d = pCell(q * 1.2); k = smoothstep(0.16, 0.22, d) * (1.0 - smoothstep(0.3, 0.36, d)); }
  else if (uPatType == 6) { float s = sin(q.z * 7.0 + sin(q.y * 3.0) * 1.6 + pNoise(q * 2.0) * 2.0); k = smoothstep(0.0, 0.25, s); }
  else if (uPatType == 7) { float d = pCell(q * 4.0); k = 1.0 - smoothstep(0.12, 0.18, d); }
  else if (uPatType == 8) { float h = (vPatPos.y - uPatMin) / max(0.01, uPatH); k = smoothstep(0.55, 0.75, h + (pNoise(q) - 0.5) * 0.15); }
  else if (uPatType == 9) { float n = pNoise(q * 0.9) + pNoise(q * 2.3) * 0.4; k = 1.0 - smoothstep(0.02, 0.09, abs(n - 0.7)); }
  else if (uPatType == 10) { k = smoothstep(0.4, 0.6, sin(q.z * 4.5)); }
  else if (uPatType == 11) { float h = (vPatPos.y - uPatMin) / max(0.01, uPatH); k = 1.0 - smoothstep(0.18, 0.3, h + (pNoise(q * 2.0) - 0.5) * 0.08); }
  diffuseColor.rgb = mix(diffuseColor.rgb, uPatCol * (uPatType == 4 ? 1.0 : 0.9), k); }`);
  };
  m.customProgramCacheKey = () => 'pattern' + T;
};

// Подгоняет масштаб узора под размер модели (координаты меша бывают в любых единицах).
G.fitPattern = function (root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const u = m.userData && m.userData.patternU; if (!u) continue;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox, H = Math.max(1e-3, b.max.y - b.min.y), L = Math.max(H, b.max.z - b.min.z, b.max.x - b.min.x);
      if (u.fitL && u.fitL > L) continue;
      u.fitL = L; u.uPatH.value = H; u.uPatMin.value = b.min.y; u.uPatScale.value = u.k * 1.7 / L;
    }
  });
};

// ---------- Выносливость, голод, жажда ----------
G.Survival = {
  initNeeds(c, opts) {
    opts = opts || {};
    c.stam = c.maxSt();
    c.hunger = opts.hunger != null ? opts.hunger : c.isPlayer ? 100 : 40 + Math.random() * 60;
    c.thirst = opts.thirst != null ? opts.thirst : c.isPlayer ? 100 : 40 + Math.random() * 60;
    c.exhausted = false;
  },

  // Вызывается из updateCommon: возвращает множитель скорости (бег, усталость, голод).
  move(c, dt, water, flying) {
    const game = c.game, P = c.p;
    const fishy = P.body === 'fish';
    const swimmer = fishy || c.abilities.indexOf('swim') >= 0 || c.buff.swim > 0;
    const moving = c.moveAmount > 0.25;
    const maxSt = c.maxSt();
    let mul = 1, use = 0;
    const want = c.sprintWant && (moving || flying) && !c.exhausted && c.stam > 0;
    if (want) {
      mul *= flying ? 1.45 : P.body === 'quadruped' ? 1.65 : P.body === 'bird' ? 1.3 : 1.5;
      use += G.clamp(10 - c.stat('speed') * 0.4, 4, 10) * (water && !fishy ? 1.3 : 1);   // выносливость тает постепенно
    }
    c.sprinting = want;
    if (flying) use += c.gliding ? -0.6 : 1.2 + (c.vel.y > 0.5 ? 4.5 : 0) + (c.vel.y < -0.5 ? -0.8 : 0);   // парение почти не тратит сил
    else if (water && !fishy) use += swimmer ? 0.8 : 6;
    if (use > 0) c.stam = Math.max(0, c.stam - use * dt);
    else {
      const regen = (10 + c.stat('energy') * 0.9) * (c.hunger < 20 || c.thirst < 20 ? 0.5 : 1) * (c.moveAmount < 0.1 ? 1.4 : 1) * (c.restPose === 'rest' ? 2.5 : c.restPose === 'sit' ? 1.6 : 1);
      c.stam = Math.min(maxSt, c.stam + regen * dt);
      if (c.restPose === 'rest' && c.hunger > 20 && c.thirst > 20) c.hp = Math.min(c.maxHp(), c.hp + c.maxHp() * 0.012 * dt);   // отдых понемногу лечит
    }
    if (c.stam <= 0.5 && !c.exhausted) { c.exhausted = true; if (c.isPlayer) game.ui.toast(flying ? 'Крылья устали — снижаешься' : water && !swimmer ? 'Нет сил плыть! Выбирайся на берег' : 'Выдохся: отдохни, чтобы снова бежать', 'warn', 2); }
    if (c.exhausted && c.stam > maxSt * 0.3) c.exhausted = false;
    if (c.exhausted) mul *= flying ? 1 : 0.85;
    // тонет, если устал в воде
    if (water && !swimmer && c.stam <= 0.5) { c.hp -= c.maxHp() * 0.03 * dt; if (c.hp <= 0) { c.hp = 0; game.onDefeated(c, null); } }

    // голод и жажда (~5 минут от сытого до пустого)
    const k = (c.sprinting ? 1.6 : 1) * (c.isPlayer ? 1 : 0.8);
    c.hunger = Math.max(0, c.hunger - dt * 100 / 300 * k * (G.Meta ? G.Meta.needMul(c, 'hunger') : 1));
    if (!fishy && !(water && c.p.body === 'fish')) c.thirst = Math.max(0, c.thirst - dt * 100 / 260 * k * (G.Meta ? G.Meta.needMul(c, 'thirst') : 1));
    if (c.hunger < 20 || c.thirst < 20) mul *= 0.82;
    if ((c.hunger <= 0 || c.thirst <= 0) && !(c.wild && c.wild.isBaby)) {
      c.hp -= c.maxHp() * 0.012 * dt * ((c.hunger <= 0) + (c.thirst <= 0));
      if (c.hp <= 0 && !c.dead) { c.hp = 0; game.onDefeated(c, null); }
    } else if (c.hunger > 70 && c.thirst > 70 && !(c.lastHurtT != null && game.time - c.lastHurtT < 5)) {
      c.hp = Math.min(c.maxHp(), c.hp + c.maxHp() * 0.01 * dt);
    }
    if (c.isPlayer) this.hints(c);
    return mul;
  },

  hints(c) {
    const ui = c.game.ui, h = c._needHint || (c._needHint = {});
    const warn = (key, v, txt) => { if (v < 25 && !h[key]) { h[key] = true; ui.toast(txt, 'warn', 4); } if (v > 40) h[key] = false; };
    const D = G.DIETS[c.p.diet];
    warn('hunger', c.hunger, 'Ты голоден! ' + D.icon + ' ' + D.name + ': ' + D.desc + '. Подойди к еде и нажми ' + G.keyName(G.Input.bindings.interact) + '.');
    warn('thirst', c.thirst, 'Хочется пить! Подойди к воде или луже и нажми ' + G.keyName(G.Input.bindings.interact) + '.');
  },

  // ---------- Еда вокруг ----------
  grassAt(x, z) {
    const h = G.heightAt(x, z);
    if (h < G.WATER_Y + 0.25 || h > 10) return false;
    const w = G.zoneWeights(x, z);
    return (w.forest || 0) + (w.meadow || 0) + (w.lake || 0) + (w.mushroom || 0) * 0.6 > 0.45;
  },
  waterNear(x, z, r) {
    r = r || 2;
    if (G.heightAt(x, z) < G.WATER_Y - 0.05) return { x, z };
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r; if (G.heightAt(nx, nz) < G.WATER_Y - 0.05) return { x: nx, z: nz }; }
    for (const S of G.SPRINGS || []) { const d = Math.hypot(S.x - x, S.z - z); if (d < S.r * 0.86 + r) { const k = d > 0.01 ? Math.max(0, d - r * 0.5) / d : 0; return { x: S.x + (x - S.x) * k, z: S.z + (z - S.z) * k }; } }
    const W = G.game && G.game.world;
    if (W && W.puddles) for (const p of W.puddles) if (p.r > 0.3 && Math.hypot(p.x - x, p.z - z) < p.r + r) return p;
    return null;
  },

  // Все источники еды, подходящие существу, в радиусе. Сортировка по расстоянию.
  foods(c, R, any) {
    const game = c.game, W = game.world, x = c.pos.x, z = c.pos.z, out = [];
    const ok = (kind) => any || G.canEat(c, kind);
    const add = (kind, src, sx, sz, extra) => { const d = Math.hypot(sx - x, sz - z); if (d < R) out.push(Object.assign({ kind, src, x: sx, z: sz, d }, extra || {})); };
    for (const k of game.carcasses) {
      if (k.meat <= 0) continue;
      const rotten = k.age > G.ROT_TIME;
      const kind = k.fish ? 'fishmeat' : 'meat';
      if (ok(kind) || ok('meat') || (k.fish && ok('fish'))) add(rotten ? 'rotten' : kind, k, k.pos.x, k.pos.z);
    }
    if (W.bushes && ok('berry')) for (const b of W.bushes) if (b.count > 0) add('berry', b, b.x, b.z);
    if (W.fruitTrees && ok('fruit')) for (const t of W.fruitTrees) if (t.count > 0) add('fruit', t, t.x, t.z);
    if (W.mounds && ok('insects')) for (const m of W.mounds) if (m.bites > 0) add('insects', m, m.x, m.z);
    if (W.nectar && ok('nectar')) for (const f of W.nectar) if (f.bites > 0) add('nectar', f, f.x, f.z);
    if (W.fishSpots && (ok('fish'))) for (const f of W.fishSpots) if (f.fish > 0) add('fish', f, f.x, f.z);
    out.sort((a, b) => a.d - b.d);
    return out;
  },
  grassFood(c) { return G.canEat(c, 'grass') && this.grassAt(c.pos.x, c.pos.z) ? { kind: 'grass', x: c.pos.x, z: c.pos.z, d: 0 } : null; },

  // Один «укус». Возвращает подпись для всплывающего текста или null.
  bite(c, f) {
    const game = c.game, W = game.world;
    let hu = 0, th = 0, txt = '';
    switch (f.kind) {
      case 'meat': case 'fishmeat': case 'rotten': {
        const k = f.src; if (k.meat <= 0) return null;
        const take = Math.min(k.meat, 18); k.meat -= take;
        hu = take * 1.1; th = 2;
        if (f.kind === 'rotten' && c.p.diet !== 'scavenger') {
          hu *= 0.5; c.status.poison = Math.max(c.status.poison, 6); c.sick = 20;
          if (c.isPlayer) game.ui.toast('Тухлое мясо! Тебя тошнит. Только падальщикам такое не вредно.', 'bad', 3);
        }
        txt = '🍖'; game.fx.burst(k.pos.clone().add(new THREE.Vector3(0, 0.4, 0)), 0xaa3333, 6, 2);
        break;
      }
      case 'berry': { const b = f.src; if (b.count <= 0) return null; b.count--; W.setBerries(b); hu = 14; th = 6; txt = '🍓'; break; }
      case 'fruit': { const t = f.src; if (t.count <= 0) return null; t.count--; W.setFruit(t); hu = 24; th = 10; txt = '🍎'; break; }
      case 'insects': { const m = f.src; if (m.bites <= 0) return null; m.bites--; hu = 16; th = 2; txt = '🐜'; game.fx.burst(new THREE.Vector3(m.x, G.heightAt(m.x, m.z) + 1, m.z), 0x332211, 10, 2); break; }
      case 'nectar': { const n = f.src; if (n.bites <= 0) return null; n.bites--; hu = 16; th = 14; txt = '🌸'; game.fx.burst(new THREE.Vector3(n.x, G.heightAt(n.x, n.z) + 1.2, n.z), 0xffd0f0, 10, 2); break; }
      case 'fish': { const s = f.src; if (s.fish <= 0) return null; s.fish--; hu = 22; th = 4; txt = '🐟'; game.fx.burst(new THREE.Vector3(s.x, G.WATER_Y + 0.2, s.z), 0x9fdcff, 12, 3); break; }
      case 'grass': hu = 9; th = 4; txt = '🌿'; break;
      case 'water': th = 22; txt = '💧'; game.fx.burst(new THREE.Vector3(f.x, G.WATER_Y + 0.1, f.z), 0x7fc8ff, 8, 2); break;
    }
    c.hunger = Math.min(100, c.hunger + hu); c.thirst = Math.min(100, c.thirst + th);
    c.lastEatT = game.time;
    if (c.isPlayer) {
      G.Audio.play('eat');
      game.fx.text(c.pos.clone().add(new THREE.Vector3(0, c.rig.height + 0.5, 0)), txt + (hu ? ' +' + Math.round(hu) : '') + (th ? ' 💧+' + Math.round(th) : ''), '#ffd27a');
      c.playAct('lunge', 0.35);
      if (G.Meta) G.Meta.event(game, f.kind === 'water' ? 'drink' : 'eat');
    } else if (!c.idleAct) c.playAct('dig', 0.8);
    return txt;
  },

  // Игрок нажал «взаимодействие» рядом с едой или водой.
  playerEat(pl) {
    const game = pl.game, reach = 2.6 + pl.rig.radius;
    const list = this.foods(pl, reach + 1.2);
    let f = list[0] || null;
    if (!f && pl.hunger < 97) f = this.grassFood(pl);
    const water = this.waterNear(pl.pos.x, pl.pos.z, 1.6 + pl.rig.radius * 0.5);
    if (water && (!f || pl.thirst < pl.hunger) && pl.thirst < 98) f = { kind: 'water', x: water.x, z: water.z };
    if (f) {
      if (f.kind !== 'water' && pl.hunger >= 99) { game.ui.toast('Ты уже сыт', 'info', 1); return true; }
      this.bite(pl, f);
      if (f.src && f.src.isCarcass) this.callFriendsToEat(game, f);
      // детёныши рядом едят вместе с тобой
      if (f.kind !== 'water') for (const w of game.wilds) if (w.wild.isBaby && !w.dead && w.pos.distanceTo(pl.pos) < 10 && w.hunger < 95) { w.hunger = Math.min(100, w.hunger + 10); game.fx.hearts(w); }
      return true;
    }
    // ничего подходящего: подсказка про диету
    const other = this.foods(pl, reach + 1.2, true)[0];
    if (other) { const D = G.DIETS[pl.p.diet]; game.ui.toast(D.icon + ' Ты ' + D.name.toLowerCase() + ' — ' + D.desc + '. Это тебе не подходит.', 'warn', 2.5); return true; }
    if (game.food > 0 && G.canEat(pl, 'berry') && pl.hunger < 90) { game.food--; pl.hunger = Math.min(100, pl.hunger + 14); pl.thirst = Math.min(100, pl.thirst + 5); G.Audio.play('eat'); game.fx.text(pl.pos.clone().add(new THREE.Vector3(0, pl.rig.height + 0.5, 0)), '🍓 +14', '#ffd27a'); return true; }
    return false;
  },

  // Что можно съесть рядом — для подсказки в HUD.
  promptFor(pl) {
    const eg = G.Life.eggPrompt(pl); if (eg) return eg;
    const reach = 2.6 + pl.rig.radius;
    const f = this.foods(pl, reach + 1.2)[0];
    const NAMES = { meat: 'съесть тушу', fishmeat: 'съесть рыбу', rotten: 'съесть тушу (тухлая!)', berry: 'съесть ягоды', fruit: 'съесть фрукт', insects: 'поесть насекомых', nectar: 'пить нектар', fish: 'поймать рыбу' };
    if (f) return NAMES[f.kind];
    if (pl.thirst < 95 && this.waterNear(pl.pos.x, pl.pos.z, 1.6 + pl.rig.radius * 0.5)) return 'пить воду';
    if (pl.hunger < 80 && this.grassFood(pl)) return 'щипать траву';
    return null;
  },

  callFriendsToEat(game, f) {
    for (const w of game.wilds) {
      if (!w.wild.isFriend || w.dead || w.hunger > 85) continue;
      if (w.pos.distanceTo(f.src.pos) > 25) continue;
      if (!G.canEat(w, f.kind) && !(f.kind === 'rotten' && G.canEat(w, 'meat'))) continue;
      w.wild.state = 'forage'; w.wild.food = { kind: f.kind, src: f.src, x: f.src.pos.x, z: f.src.pos.z };
    }
  },

  // ---------- Решения диких: поесть, попить ----------
  npcThink(c) {
    const w = c.wild, game = c.game;
    if (w.state !== 'wander' && w.state !== 'watch' && !(w.isFriend && w.state === 'follow')) return false;
    if (c.thirst < 30) {
      const t = this.nearestWater(c);
      if (t) { w.state = 'forage'; w.food = { kind: 'water', x: t.x, z: t.z }; return true; }
    }
    if (c.hunger < 38) {
      const g = this.grassFood(c);
      if (g && c.p.diet === 'herbivore' && w.r() < 0.6) { w.state = 'eat'; w.food = g; w.eatT = 6; return true; }
      const f = this.foods(c, w.isFriend ? 25 : 60)[0];
      if (f) { w.state = 'forage'; w.food = f; return true; }
      // хищники идут на охоту
      if (G.canEat(c, 'meat') && c.p.diet !== 'scavenger') {
        const prey = game.wilds.find(o => o !== c && !o.dead && !o.wild.isFriend && o.p.size < c.p.size * 0.9 && o.p.species !== c.p.species && o.pos.distanceTo(c.pos) < 22);
        if (prey) { w.state = 'hunt'; w.target = prey; prey.wild.state = 'flee'; prey.wild.fleeFrom = c; this.alarm(prey, c); return true; }
        const pl = game.player;
        if (!w.isFriend && !pl.dead && !(G.Meta && G.Meta.peaceful()) && pl.p.size < c.p.size * 0.9 && pl.pos.distanceTo(c.pos) < 14 && pl.buff.stealth <= 0 && w.friend < 40) {
          w.hostile = true; w.state = 'attack'; w.target = pl; w.lostT = 0;
          game.ui.toastNear(c, c.p.name + ' голоден и охотится на тебя!', 'bad');
          return true;
        }
      }
      if (G.canEat(c, 'grass') && !g) { const to = this.findGrass(c); if (to) { w.state = 'forage'; w.food = { kind: 'grass', x: to.x, z: to.z }; return true; } }
    }
    return false;
  },
  nearestWater(c) {
    const W = c.game.world; let best = null, bd = 80;
    const list = (W.shore || []).concat(W.puddles || []);
    for (const s of list) { const d = Math.hypot(s.x - c.pos.x, s.z - c.pos.z); if (d < bd) { bd = d; best = s; } }
    return best;
  },
  findGrass(c) {
    for (let i = 0; i < 10; i++) { const a = c.wild.r() * Math.PI * 2, d = 6 + c.wild.r() * 25; const x = c.pos.x + Math.cos(a) * d, z = c.pos.z + Math.sin(a) * d; if (this.grassAt(x, z)) return { x, z }; }
    return null;
  },
  // Сородичи рядом тоже убегают (стадо).
  alarm(c, from) {
    for (const o of c.game.wilds) {
      if (o === c || o.dead || o.wild.isFriend || o.wild.state === 'attack') continue;
      if (o.p.species !== c.p.species && !(o.p.diet === 'herbivore' && c.p.diet === 'herbivore')) continue;
      if (o.pos.distanceTo(c.pos) > 16) continue;
      if (o.p.size > from.p.size * 1.3) continue;
      o.wild.state = 'flee'; o.wild.fleeFrom = from;
    }
  },

  // Движение диких в состояниях forage / eat (из updateWild). Возвращает {dir, mul} или null.
  npcMove(c, dt, towards) {
    const w = c.wild;
    if (w.state === 'forage') {
      const f = w.food;
      if (!f || (f.src && ((f.src.meat != null && f.src.meat <= 0) || (f.src.count != null && f.src.count <= 0) || f.src.removed))) { w.state = w.isFriend ? 'follow' : 'wander'; return null; }
      const tx = f.src && f.src.pos ? f.src.pos.x : f.x, tz = f.src && f.src.pos ? f.src.pos.z : f.z;
      const stop = (f.kind === 'water' ? 0.6 : 1.4) + c.rig.radius;
      if (!towards(tx, tz, stop)) { if (f.kind === 'nest') { G.Life.npcLay(c); w.state = 'follow'; w.food = null; return null; } w.state = 'eat'; w.eatT = 7; w.biteT = 0.4; }
      w.forageT = (w.forageT || 0) + dt;
      if (w.forageT > 40) { w.forageT = 0; w.state = 'wander'; }
      return { mul: c.hunger < 15 || c.thirst < 15 ? 0.9 : 0.55 };
    }
    if (w.state === 'eat') {
      w.forageT = 0;
      w.eatT -= dt; w.biteT = (w.biteT || 0) - dt;
      const f = w.food;
      if (f && f.src && f.src.pos) c.faceTo(f.src.pos, dt);
      if (w.biteT <= 0 && f) {
        w.biteT = 1.1;
        if (f.kind === 'water') { const s = this.waterNear(c.pos.x, c.pos.z, 1.8 + c.rig.radius); if (s) this.bite(c, { kind: 'water', x: s.x, z: s.z }); else w.eatT = 0; }
        else if (f.kind === 'grass') { if (this.grassAt(c.pos.x, c.pos.z)) this.bite(c, f); else w.eatT = 0; }
        else if (!this.bite(c, f)) w.eatT = 0;
        // соперник у той же еды: агрессивные дерутся, пугливые уступают
        if (f.src && f.src.isCarcass) {
          const rival = c.game.wilds.find(o => o !== c && !o.dead && o.wild.state === 'eat' && o.wild.food && o.wild.food.src === f.src && o.wild.isFriend === w.isFriend);
          if (rival && !w.isFriend && c.p.axes.aggression > 0.25 && w.r() < 0.25) {
            if (rival.p.size > c.p.size * 1.4 || rival.p.axes.aggression > c.p.axes.aggression + 0.3) { w.state = 'flee'; w.fleeFrom = rival; }
            else { w.state = 'attack'; w.target = rival; rival.wild.state = rival.p.axes.bravery > -0.2 ? 'attack' : 'flee'; rival.wild.target = c; rival.wild.fleeFrom = c; c.game.ui.toastNear(c, c.p.name + ' дерётся за добычу!', 'info'); }
          }
        }
      }
      const done = w.eatT <= 0 || (f && f.kind === 'water' ? c.thirst > 92 : c.hunger > 92);
      if (done) { w.state = w.isFriend ? 'follow' : 'wander'; w.food = null; }
      c.crouch = true;
      return { mul: 0, stop: true };
    }
    return null;
  },
};
G.ROT_TIME = 120;
G.CARCASS_LIFE = 300;

// ---------- Туши ----------
G.Carcass = {
  make(game, c) {
    const rig = c.rig;
    const k = { isCarcass: true, rig, pos: c.pos.clone(), yaw: c.yaw, size: c.p.size, fish: c.p.body === 'fish', name: c.p.speciesName, meat: Math.round(30 + c.p.size * 55), age: 0, dragBy: null, flyT: 0 };
    const side = Math.random() < 0.5 ? 1 : -1;
    rig.bodyG.rotation.set(0, 0, side * Math.PI / 2);
    rig.bodyG.position.set(side * -0.0, rig.radius * 0.45 / Math.max(0.3, c.p.size), 0);
    rig.mats.forEach(m => { if (m.color) { m.userData.liveColor = m.color.clone(); m.color.multiplyScalar(0.72); } if (m.emissive) m.emissiveIntensity = 0; });
    if (rig.halo) rig.halo.visible = false;
    rig.group.scale.setScalar(c.gScale || 1);
    if (k.fish && k.pos.y < G.WATER_Y) k.pos.y = G.WATER_Y - 0.1;
    game.carcasses.push(k);
    return k;
  },
  update(game, dt) {
    for (let i = game.carcasses.length - 1; i >= 0; i--) {
      const k = game.carcasses[i];
      k.age += dt;
      if (k.dragBy && !k.dragBy.dead) {
        const h = k.dragBy, f = h.forward();
        const want = h.pos.clone().addScaledVector(f, h.rig.radius + k.size * 0.5);
        k.pos.x = G.damp(k.pos.x, want.x, 10, dt); k.pos.z = G.damp(k.pos.z, want.z, 10, dt);
        k.yaw = h.yaw + Math.PI / 2;
      } else k.dragBy = null;
      const gy = G.heightAt(k.pos.x, k.pos.z);
      k.pos.y = k.fish && gy < G.WATER_Y ? G.WATER_Y - 0.15 : gy;
      k.rig.group.position.copy(k.pos);
      k.rig.group.rotation.y = k.yaw;
      if (k.age > G.ROT_TIME && !k.rotten) {
        k.rotten = true;
        k.rig.mats.forEach(m => { if (m.color) m.color.lerp(new THREE.Color(0x3a4a22), 0.55); });
      }
      if (k.rotten && game.player && k.pos.distanceTo(game.player.pos) < 40) {
        k.flyT -= dt;
        if (k.flyT <= 0) { k.flyT = 0.25; const a = Math.random() * 6.28; game.fx.particle(k.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, 0.6 + Math.random() * 0.8, Math.sin(a) * 0.6)), 0x222222, new THREE.Vector3(Math.cos(a + 1.6), 0.2, Math.sin(a + 1.6)), 0.8, 0.12); }
      }
      const gone = k.meat <= 0 || k.age > G.CARCASS_LIFE;
      if (gone) {
        k.fade = (k.fade || 1) - dt * 0.8;
        k.rig.group.scale.setScalar(Math.max(0.01, k.fade));
        if (k.fade <= 0) { this.dispose(game, k); game.carcasses.splice(i, 1); }
      }
    }
  },
  dispose(game, k) {
    k.removed = true;
    game.scene.remove(k.rig.group);
    k.rig.group.traverse(o => { if (o.geometry && !o.isSkinnedMesh) o.geometry.dispose(); });
    k.rig.mats.forEach(m => m.dispose());
    if (k.dragBy && k.dragBy.grip && k.dragBy.grip.carcass === k) k.dragBy.grip = null;
  },
  nearest(game, pos, R) {
    let best = null, bd = R;
    for (const k of game.carcasses) { if (k.fade) continue; const d = Math.hypot(k.pos.x - pos.x, k.pos.z - pos.z) - k.size * 0.5; if (d < bd) { bd = d; best = k; } }
    return best;
  },
};

// ---------- Захваты: хватка, схватить, тащить ----------
// grip = { mode: 'latch'|'carry'|'drag'|'carcass', target, hold, t, tick }
// В режиме latch на жертве «висит» тот, кто вцепился; в carry/drag жертву держит хозяин.
G.Grapple = {
  start(holder, a) {
    const game = holder.game, fwd = holder.forward();
    const reach = G.meleeReach(holder) * 1.3, M = G.mouthAt(holder);
    let best = null, bd = 1e9;
    for (const e of holder.enemies().concat(holder.isPlayer ? game.wilds.filter(w => !w.dead && !w.wild.isFriend) : [])) {
      if (e.isDecoy || e.dead || e.heldBy || e.grip || !G.canReachY(holder, e)) continue;
      const d = e.pos.clone().sub(holder.pos); d.y = 0;
      const dist = G.hitDist(e, M.x, M.z);
      if (dist > reach || d.normalize().dot(fwd) < 0.2) continue;
      if (dist < bd) { bd = dist; best = e; }
    }
    if (a.kind === 'grab' && !best) {
      const k = G.Carcass.nearest(game, holder.pos.clone().addScaledVector(fwd, holder.rig.radius), reach);
      if (k && !k.dragBy) { k.dragBy = holder; holder.grip = { mode: 'carcass', carcass: k, t: 0 }; if (holder.isPlayer) game.ui.toast('Тащишь тушу (' + k.name + '). Нажми способность ещё раз, чтобы отпустить.', 'info', 2.5); return true; }
    }
    if (!best) { if (holder.isPlayer) game.ui.toast('Подойди вплотную и повернись к цели', 'warn', 1.2); return false; }
    const ratio = best.p.size / holder.p.size;
    let mode;
    if (a.kind === 'latch') mode = 'latch';
    else if (ratio <= 0.8) mode = 'carry';
    else if (ratio <= 1.35) mode = 'drag';
    else { if (holder.isPlayer) game.ui.toast(best.p.name + ' слишком большой — его не утащить. Попробуй «Хватку».', 'warn', 2); return false; }
    holder.grip = { mode, target: best, hold: 100, t: 0, tick: 0.5, P: a.p };
    best.heldBy = holder;
    best.wild && (best.wild.windup = 0);
    best.vel.set(0, 0, 0);
    G.Audio.play('hit');
    const victim = best;
    if (victim.isPlayer) game.ui.toast(holder.p.name + (mode === 'latch' ? ' вцепился в тебя!' : ' схватил тебя!') + ' Жми ' + G.keyName(G.Input.bindings.jump) + ', чтобы вырваться!', 'bad', 3);
    else if (holder.isPlayer) game.ui.toast(mode === 'latch' ? 'Вцепился в ' + victim.p.name + '!' : mode === 'carry' ? 'Схватил ' + victim.p.name + '! Нажми способность ещё раз — бросить.' : 'Тащишь ' + victim.p.name + '! Нажми способность ещё раз — отпустить.', 'good', 2.5);
    if (victim.wild) victim.onHurt(holder);
    return true;
  },

  // Кто из пары жертва.
  victim(g, holder) { return g.target; },

  release(holder, throwIt) {
    const g = holder.grip; if (!g) return;
    holder.grip = null;
    if (g.mode === 'carcass') { if (g.carcass) g.carcass.dragBy = null; return; }
    const v = g.target; if (!v) return;
    v.heldBy = null;
    if (g.mode === 'latch') {
      // висевший отпускает и отскакивает
      const away = holder.pos.clone().sub(v.pos); away.y = 0; away.normalize();
      holder.vel.addScaledVector(away, 4); holder.vel.y = 3;
    }
    if (throwIt && g.mode === 'carry') {
      const f = holder.forward();
      v.vel.set(f.x * 10, 7, f.z * 10); v.onGround = false; v.thrownBy = holder;
      holder.playAct('lunge', 0.4);
      G.Audio.play('swing');
    }
  },

  // Каждый кадр у держащего.
  holderTick(h, dt) {
    const g = h.grip; if (!g) return;
    g.t += dt;
    if (g.mode === 'carcass') { if (!g.carcass || g.carcass.removed || g.carcass.dragBy !== h) h.grip = null; return; }
    const v = g.target;
    const end = (why) => {
      const game = h.game;
      if (why === 'escape') {
        if (v.isPlayer) game.ui.toast('Ты вырвался!', 'good', 1.5);
        else if (h.isPlayer) game.ui.toast(v.p.name + ' вырвался!', 'warn', 1.5);
        v.vel.addScaledVector(v.pos.clone().sub(h.pos).setY(0).normalize(), 6); v.vel.y = 3;
        h.status.stun = Math.max(h.status.stun, 0.6);
      }
      this.release(h, false);
    };
    if (!v || v.dead || h.dead) { this.release(h, false); return; }
    if (h.status.stun > 0 || h.status.sleep > 0) { end('stun'); return; }
    if (g.hold <= 0) { end('escape'); return; }
    if (g.mode === 'latch') {
      if (g.t > (g.P && g.P.dur || 7)) { end('time'); return; }
      g.tick -= dt;
      if (g.tick <= 0) { g.tick = 0.8; v.damage(h.atk() * (g.P && g.P.dmg || 0.35), h, { knock: 0 }); v.status.slow = Math.max(v.status.slow, 0.9); }
    }
    // дикие держащие: недолго носят и бросают
    if (!h.isPlayer && g.mode === 'carry' && g.t > 2.2) this.release(h, true);
    if (!h.isPlayer && g.mode === 'drag' && g.t > 3.5) this.release(h, false);
    // жертва сопротивляется
    const ratio = G.clamp(v.p.size / h.p.size, 0.4, 2) * (0.7 + v.stat('attack') * 0.06);
    if (v.isPlayer) {
      if (G.Input.pressed('jump')) { g.hold -= 13 * ratio; v.playAct('brace', 0.25); v.game.fx.burst(v.pos.clone().add(new THREE.Vector3(0, v.rig.height * 0.6, 0)), 0xffffff, 4, 2); }
    } else {
      v._strT = (v._strT || 0) - dt;
      if (v._strT <= 0) { v._strT = 0.45; g.hold -= (3 + v.wild.r() * 7) * ratio * (v.wild.isFriend ? 1.3 : 1); }
    }
  },

  // Каждый кадр у того, кто прижат (висит или в лапах). true — физика существа не считается.
  pin(c, dt) {
    let base, off, face;
    if (c.grip && c.grip.mode === 'latch') { base = c.grip.target; off = new THREE.Vector3(base.rig.radius * 0.9 + c.rig.radius * 0.4, base.rig.height * 0.35, 0); face = 'center'; }
    else if (c.heldBy && c.heldBy.grip && c.heldBy.grip.target === c) {
      const h = c.heldBy, m = h.grip.mode; base = h;
      if (m === 'latch') return false; // жертва хватки двигается сама, но медленно
      off = m === 'carry' ? new THREE.Vector3(0, h.rig.height * 0.55, h.rig.radius + c.rig.radius * 0.5) : new THREE.Vector3(0, 0, h.rig.radius + c.rig.radius * 0.9);
      face = m === 'carry' ? 'side' : 'back';
    } else { if (c.heldBy) c.heldBy = null; return false; }
    const cy = Math.cos(base.yaw), sy = Math.sin(base.yaw);
    const wx = base.pos.x + off.x * cy + off.z * sy, wz = base.pos.z - off.x * sy + off.z * cy;
    c.pos.x = wx; c.pos.z = wz;
    c.pos.y = face === 'back' ? Math.max(G.heightAt(wx, wz), base.pos.y - 0.2) : base.pos.y + off.y;
    c.vel.set(0, 0, 0); c.onGround = face === 'back';
    if (face === 'center') c.yaw = Math.atan2(base.pos.x - c.pos.x, base.pos.z - c.pos.z);
    else if (face === 'side') c.yaw = base.yaw + Math.PI / 2;
    else c.yaw = base.yaw + Math.PI;
    return true;
  },
};
