// «ИИ» существ: текст -> намерение (intent) -> паспорт существа.
// Разбор делает либо локальный модуль (по словарям, без интернета), либо Claude (если в настройках есть ключ).
// Паспорт из намерения всегда собирается детерминированно: одно и то же описание + сид = то же существо.
'use strict';

G.norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');

const STOP = new Set(('и или а но с со в во на к ко по за из от до у о об про для без над под при как что это тот та то эти ' +
  'который которая которое которые которого которую умеет умеют может могут любит очень совсем немного чуть весь вся всё все ' +
  'он она оно они его её ее их себя свой своя своё свои ну же бы ли не ни да нет тоже также ещё еще уже когда где там тут ' +
  'the a an and or but with without in on at to of for from by that which who can could is are be very really so its it his her ' +
  'their likes loves has have who умеющий умеющая живет живёт живущий живущая').split(' ').map(G.norm));

G.tokenize = function (text) {
  return G.norm(text).split(/[^a-zа-я0-9]+/).filter(Boolean);
};

// Совпадает ли слово со стемом (с учётом исключений).
function stemMatch(word, stem, nots) {
  stem = G.norm(stem);
  if (!word.startsWith(stem)) return false;
  if (stem.length <= 2 && word.length > stem.length + 3) return false;
  if (nots) for (const n of nots) if (word.startsWith(G.norm(n))) return false;
  return true;
}

// Ищет первое совпадение записи в тексте. Возвращает {index, word} или null.
function findEntry(tokens, normText, entry) {
  for (const st of entry.words) {
    if (st.indexOf(' ') >= 0 || st.indexOf('-') >= 0) {
      const i = normText.indexOf(G.norm(st));
      if (i >= 0) return { index: i / 10, word: st, multi: true };
      continue;
    }
    for (let i = 0; i < tokens.length; i++) {
      if (stemMatch(tokens[i], st, entry.not)) return { index: i, word: tokens[i] };
    }
  }
  return null;
}

// ---------- Фильтр недопустимого ----------
G.filterText = function (text) {
  const changes = [];
  let out = String(text || '').slice(0, 200).replace(/[<>]/g, '');
  out = out.replace(/[A-Za-zА-Яа-яЁё]+/g, (w) => {
    const n = G.norm(w);
    for (const b of G.BANNED) {
      for (const st of b.words) {
        if (stemMatch(n, st, b.not)) { changes.push({ from: w, to: b.repl }); return b.repl; }
      }
    }
    return w;
  });
  return { text: out.trim(), changes };
};

// ---------- Локальный разбор ----------
G.parseLocal = function (text) {
  const tokens = G.tokenize(text);
  const normText = G.norm(text);
  const used = new Set();
  const mark = (m) => { if (m && !m.multi) used.add(m.word); };

  const intent = { species: null, sizeMult: 1, colors: [], materials: [], axes: {}, statWishes: {}, abilities: [], opLabels: [], traitLabels: [], decor: [], name: null, source: 'local' };

  // Вид: берём самое раннее упоминание.
  let best = null;
  for (const sp of G.SPECIES) {
    const m = findEntry(tokens, normText, sp);
    if (m && (!best || m.index < best.m.index)) best = { sp, m };
  }
  if (best) { intent.species = best.sp.id; mark(best.m); }

  for (const s of G.SIZE_WORDS) { const m = findEntry(tokens, normText, s); if (m) { intent.sizeMult *= s.mult; mark(m); } }

  const colorHits = [];
  for (const c of G.COLOR_WORDS) { const m = findEntry(tokens, normText, c); if (m) { colorHits.push({ c, i: m.index }); mark(m); } }
  colorHits.sort((a, b) => a.i - b.i);
  intent.colors = colorHits.map(h => h.c.name);

  for (const mt of G.MATERIAL_WORDS) { const m = findEntry(tokens, normText, mt); if (m) { intent.materials.push(mt.id); mark(m); } }

  for (const t of G.TRAIT_WORDS) {
    const m = findEntry(tokens, normText, t);
    if (!m) continue;
    mark(m);
    intent.traitLabels.push(t.label);
    for (const k in t.axes) intent.axes[k] = (intent.axes[k] || 0) + t.axes[k];
    for (const k in t.stats) intent.statWishes[k] = (intent.statWishes[k] || 0) + t.stats[k];
  }
  for (const s of G.STAT_WORDS) {
    const m = findEntry(tokens, normText, s);
    if (!m) continue;
    mark(m);
    for (const k in s.stats) intent.statWishes[k] = (intent.statWishes[k] || 0) + s.stats[k];
  }
  for (const o of G.OP_WORDS) {
    const m = findEntry(tokens, normText, o);
    if (!m) continue;
    mark(m);
    intent.opLabels.push(o.label);
    for (const k in o.stats) intent.statWishes[k] = (intent.statWishes[k] || 0) + o.stats[k];
  }

  const abHits = [];
  for (const a of G.ABILITIES) { const m = findEntry(tokens, normText, a); if (m) { abHits.push({ id: a.id, i: m.index }); mark(m); } }
  abHits.sort((a, b) => a.i - b.i);
  intent.abilities = abHits.map(h => h.id);

  // Всё остальное — оформление.
  for (const t of tokens) {
    if (t.length < 3 || STOP.has(t) || used.has(t) || /^\d+$/.test(t)) continue;
    if (intent.decor.indexOf(t) < 0) intent.decor.push(t);
  }
  return intent;
};

// ---------- Разбор через Claude ----------
G.AI = {
  cacheKey: 'wtc_ai_cache_v1',
  loadCache() { try { return JSON.parse(localStorage.getItem(this.cacheKey) || '{}'); } catch (e) { return {}; } },
  saveCache(c) { try { localStorage.setItem(this.cacheKey, JSON.stringify(c)); } catch (e) { /* место кончилось */ } },

  schema(image) {
    const axisProps = {}; G.AXES.forEach(a => { axisProps[a] = { type: 'number' }; });
    const statProps = {}; G.STATS.forEach(s => { statProps[s] = { type: 'integer' }; });
    const sc = {

      type: 'object',
      additionalProperties: false,
      required: ['species', 'size', 'colors', 'materials', 'traits', 'stat_wishes', 'abilities', 'decor', 'name', 'overpowered'],
      properties: {
        species: { type: 'string', enum: G.SPECIES.map(s => s.id).concat(['other']) },
        size: { type: 'string', enum: ['tiny', 'small', 'normal', 'big', 'huge'] },
        colors: { type: 'array', items: { type: 'string', enum: G.COLOR_WORDS.map(c => c.name) } },
        materials: { type: 'array', items: { type: 'string', enum: G.MATERIAL_WORDS.map(m => m.id) } },
        traits: { type: 'object', additionalProperties: false, required: G.AXES.slice(), properties: axisProps },
        stat_wishes: { type: 'object', additionalProperties: false, required: G.STATS.slice(), properties: statProps },
        abilities: { type: 'array', items: { type: 'string', enum: G.ABILITIES.map(a => a.id) } },
        decor: { type: 'array', items: { type: 'string' } },
        name: { type: 'string' },
        overpowered: { type: 'boolean' },
        diet: { type: 'string', enum: Object.keys(G.DIETS) },
        pattern: { type: 'string', enum: Object.keys(G.PATTERNS) },
      },
    };
    sc.required.push('diet', 'pattern');
    if (image) {
      sc.properties.primary_color = { type: 'string' }; sc.properties.secondary_color = { type: 'string' }; sc.properties.pattern_color = { type: 'string' };
      sc.required.push('primary_color', 'secondary_color', 'pattern_color');
    }
    // Детали из Blender: Claude выбирает конкретные модели по смыслу описания.
    if (G.Assets && G.Assets.ready) {
      const pp = {}, req = [];
      for (const slot in G.Assets.bySlot) { pp[slot] = { type: 'string', enum: G.Assets.bySlot[slot].map(x => x.id) }; req.push(slot); }
      sc.properties.parts = { type: 'object', additionalProperties: false, required: req, properties: pp };
      sc.required.push('parts');
    }
    return sc;
  },

  async parseClaude(text, settings, image) {
    const sys = 'Ты разбираешь описание существа для детской сказочной игры (10+) и заполняешь паспорт существа. ' +
      'species: ближайший вид из списка (other, если ничего не подходит). ' +
      'traits: шесть осей характера от -1 до 1 (0 — нейтрально), выводи их из слов описания. ' +
      'stat_wishes: насколько описание просит каждый стат, целое от -2 до 6 (0 — не упомянут; 6 — «неуязвимый», «всемогущий» и т.п.). ' +
      'abilities: способности из библиотеки, которые прямо следуют из описания, по важности, от 0 до 5 штук. Не выдумывай лишних. ' +
      'colors и materials — только то, что сказано или явно подразумевается видом. ' +
      'decor: слова описания, которые не стали механикой (оформление), в именительном падеже. ' +
      'name: короткое милое имя на русском. overpowered: true, если просят всемогущество или неуязвимость. ' +
      'diet: чем питается (по виду и описанию). pattern: узор на шкуре (none, если не сказано и не видно). ' +
      (image ? ' Приложена картинка существа (рисунок или фото) — это и есть существо: определи по ней вид (ближайшая цельная модель npc), материал шкуры, узор и способности; primary_color, secondary_color и pattern_color — точные цвета с картинки в виде #rrggbb (основной цвет тела, второй цвет, цвет узора).' : '') +
      (G.Assets && (G.Assets.ready || G.Assets.npcReady) ? ' parts: npc — цельная модель существа (главное: выбери вид, ближе всего к описанию); остальные слоты — запасные детали и рога/крылья. для каждого слота выбери деталь 3D-модели, которая лучше всего подходит описанию (по тегам и видам). Каталог: ' + JSON.stringify(G.Assets.catalog()) : '');
    const body = {
      model: settings.aiModel || 'claude-opus-5-5',
      max_tokens: 2000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: this.schema(!!image) } },
      system: sys,
      messages: [{ role: 'user', content: image ? [{ type: 'image', source: { type: 'base64', media_type: (/^data:(image\/[a-z]+);/.exec(image) || [0, 'image/png'])[1], data: image.split(',')[1] } }, { type: 'text', text: 'Картинка существа. Описание: ' + text }] : 'Описание: ' + text }],
    };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), image ? 20000 : 9000);
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': settings.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (data.stop_reason === 'refusal') throw new Error('refusal');
      const tb = (data.content || []).find(b => b.type === 'text');
      if (!tb) throw new Error('пустой ответ');
      const j = JSON.parse(tb.text);
      return this.fromClaude(j, text);
    } finally { clearTimeout(timer); }
  },

  // Приводим ответ Claude к тому же виду, что и локальный разбор, со строгой проверкой.
  fromClaude(j, text) {
    const local = G.parseLocal(text); // локальный разбор дополняет (например, метки черт)
    const sizeMap = { tiny: 0.6, small: 0.8, normal: 1, big: 1.3, huge: 1.6 };
    const intent = {
      species: G.SPECIES.some(s => s.id === j.species) ? j.species : local.species,
      sizeMult: sizeMap[j.size] || 1,
      colors: (j.colors || []).filter(c => G.COLOR_WORDS.some(x => x.name === c)).slice(0, 3),
      materials: (j.materials || []).filter(m => G.MATERIAL_WORDS.some(x => x.id === m)),
      axes: {}, statWishes: {},
      abilities: (j.abilities || []).filter(a => G.ABILITY_BY_ID[a]),
      opLabels: j.overpowered ? (local.opLabels.length ? local.opLabels : ['всемогущество']) : local.opLabels,
      traitLabels: local.traitLabels,
      decor: (j.decor || []).map(G.norm).filter(w => w.length >= 3).slice(0, 6),
      name: typeof j.name === 'string' ? j.name.slice(0, 16) : null,
      source: 'claude',
      parts3d: j.parts || null,
      diet: G.DIETS[j.diet] ? j.diet : null,
      pattern: G.PATTERNS[j.pattern] ? j.pattern : null,
    };
    const hex = (s) => /^#?[0-9a-fA-F]{6}$/.test(String(s || '').trim()) ? parseInt(String(s).trim().replace('#', ''), 16) : null;
    if (j.primary_color) intent.hex = { primary: hex(j.primary_color), secondary: hex(j.secondary_color), pattern: hex(j.pattern_color) };
    G.AXES.forEach(a => { intent.axes[a] = G.clamp(Number(j.traits && j.traits[a]) || 0, -1, 1); });
    G.STATS.forEach(s => { intent.statWishes[s] = G.clamp(Math.round(Number(j.stat_wishes && j.stat_wishes[s]) || 0), -2, 6); });
    return intent;
  },

  // Главная точка входа: текст -> паспорт. Возвращает {passport, ms, note}.
  async create(rawText, seed, settings, image) {
    const t0 = performance.now();
    const f = G.filterText(rawText);
    let text = f.text;
    if (!text) text = 'загадочное существо';
    const key = G.hash(G.norm(text) + (G.Assets && G.Assets.ready ? '|parts' + Object.keys(G.Assets.parts).length : '') + (image ? '|img' + G.hash(image) : '')).toString(36);
    let intent = null, note = '';
    const useClaude = settings && settings.aiMode === 'claude' && settings.apiKey;
    if (useClaude) {
      const cache = this.loadCache();
      if (cache[key]) intent = cache[key];
      else {
        try {
          intent = await this.parseClaude(text, settings, image);
          cache[key] = intent; this.saveCache(cache);
        } catch (e) {
          note = 'Claude недоступен (' + (e.name === 'AbortError' ? 'долго нет ответа' : e.message) + '), описание разобрано локально.';
        }
      }
    }
    if (!intent) intent = G.parseLocal(text);
    const passport = G.buildPassport(intent, text, seed);
    passport.filterChanges = f.changes;
    passport.originalText = String(rawText || '').slice(0, 200);
    return { passport, ms: performance.now() - t0, note };
  },
};

// ---------- Сборка паспорта ----------
const DECOR_PARTS = [
  { words: ['шляп', 'колпак', 'hat', 'cap'], part: 'hat', name: 'шляпка' },
  { words: ['корон', 'диадем', 'crown', 'tiara'], part: 'crown', name: 'корона' },
  { words: ['бант', 'bow', 'ленточ'], part: 'bow', name: 'бантик' },
  { words: ['шарф', 'scarf', 'плащ', 'cape', 'накидк'], part: 'scarf', name: 'шарфик' },
  { words: ['очк', 'монокл', 'glasses'], part: 'glasses', name: 'очки' },
  { words: ['пятн', 'пятнист', 'крапин', 'spot', 'dotted'], part: 'spots', name: 'пятнышки' },
  { words: ['полос', 'stripe', 'тигров'], part: 'stripes', name: 'полоски' },
  { words: ['рог', 'рожк', 'horn'], part: 'horns', name: 'рожки' },
  { words: ['грив', 'mane'], part: 'mane', name: 'грива' },
  { words: ['крыл', 'wing'], part: 'wings', name: 'крылья' },
];

const SYL = ['Лу', 'Ми', 'Фо', 'Ки', 'Ра', 'Зу', 'Ни', 'Те', 'Бо', 'Ша', 'Ю', 'Эль', 'Ти', 'Ко', 'Си', 'Ла', 'Мо', 'Пи', 'Ру', 'Ве', 'Да', 'Ну', 'Фи', 'Жу', 'Ли'];
const END = ['', 'к', 'н', 'ра', 'ша', 'ля', 'ри', 'ка', 'ми', 'ф'];

G.colorHex = function (name) { const c = G.COLOR_WORDS.find(x => x.name === name); return c ? c.hex : null; };

G.makeName = function (nr) { return nr.pick(SYL) + nr.pick(SYL).toLowerCase() + nr.pick(END); };
G.buildPassport = function (intent, text, seed) {
  const r = G.rng(G.hash(G.norm(text) + '|' + seed));
  const sp = G.SPECIES.find(s => s.id === intent.species) || G.SPECIES[Math.floor(r() * G.SPECIES.length)];
  const speciesGuessed = !intent.species;

  // Внешность
  const size = G.clamp(sp.size * intent.sizeMult * r.range(0.92, 1.08), 0.35, 2.2);
  const colorNames = intent.colors.slice(0, 3);
  const rainbow = colorNames.indexOf('радужный') >= 0;
  const solid = colorNames.filter(n => n !== 'радужный').map(G.colorHex);
  const shift = (hex, k) => { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL((hsl.h + k * 0.08 + 1) % 1, hsl.s, G.clamp(hsl.l + k * 0.12, 0.08, 0.92)); return c.getHex(); };
  const H = intent.hex || {};
  const primary = H.primary != null ? H.primary : solid[0] != null ? solid[0] : shift(sp.color, r.range(-0.4, 0.4));
  const secondary = H.secondary != null ? H.secondary : solid[1] != null ? solid[1] : shift(primary, r.chance(0.5) ? 0.9 : -0.9);

  const mats = intent.materials.slice();
  const defaultMat = sp.material || (['bird', 'fish', 'insect', 'serpent'].indexOf(sp.body) >= 0 ? (sp.body === 'bird' ? 'feathers' : (sp.body === 'insect' ? 'shell' : 'scales')) : 'fur');
  const skin = ['scales', 'feathers', 'fur', 'stone', 'metal', 'crystal', 'slime'].find(m => mats.indexOf(m) >= 0) || defaultMat;
  const glow = mats.indexOf('glow') >= 0 || mats.indexOf('fire') >= 0 || intent.abilities.indexOf('glow') >= 0;
  const element = ['fire', 'ice', 'shadow'].find(m => mats.indexOf(m) >= 0) || (sp.material === 'fire' ? 'fire' : null);

  // Оформление: незнакомые слова -> детали внешности и имя.
  const decorParts = [];
  const decorWords = [];
  for (const w of intent.decor) {
    const d = DECOR_PARTS.find(dp => dp.words.some(st => stemMatch(w, st)));
    if (d) { if (decorParts.indexOf(d.part) < 0) decorParts.push(d.part); decorWords.push(w + ' → ' + d.name); }
    else decorWords.push(w);
  }

  // Характер
  const axes = {};
  G.AXES.forEach(a => { axes[a] = G.clamp((intent.axes[a] || 0) + r.range(-0.2, 0.2), -1, 1); });
  let pose = 'normal';
  if (axes.bravery < -0.35) pose = 'shy';
  else if (axes.aggression > 0.5) pose = 'angry';
  else if (axes.bravery > 0.45) pose = 'proud';

  // Способности: первые 3 по порядку упоминания. Остальные — оформление.
  let abilities = [];
  intent.abilities.forEach(id => { if (abilities.indexOf(id) < 0) abilities.push(id); });
  const tradeoffs = [];
  let extra = [];
  if (abilities.length > 3) {
    extra = abilities.slice(3);
    abilities = abilities.slice(0, 3);
    tradeoffs.push('Больше трёх способностей не помещается: ' + extra.map(id => '«' + G.ABILITY_BY_ID[id].name + '»').join(', ') + ' можно получить позже, на новых уровнях.');
  }
  if (abilities.length === 0) {
    const m = mats.find(x => G.MATERIAL_ABILITY[x]);
    abilities.push(m ? G.MATERIAL_ABILITY[m] : (G.SPECIES_DEFAULT_ABILITY[sp.id] || 'dash'));
  }

  // Части тела
  const parts = {
    ears: sp.ears || 'none', tail: sp.tail || 'none', horns: sp.horns || 'none', snout: sp.snout || 0.5,
    wings: !!sp.wings || !!sp.wingsBat || decorParts.indexOf('wings') >= 0 || abilities.indexOf('flight') >= 0,
    batWings: !!sp.wingsBat, shell: !!sp.shell || abilities.indexOf('shield') >= 0 && sp.body === 'quadruped' && sp.id === 'turtle',
    spikes: !!sp.spikes || abilities.indexOf('thorns') >= 0, tentacles: !!sp.tentacles, legs: sp.legs || 6, low: !!sp.low,
    mane: decorParts.indexOf('mane') >= 0 || (sp.id === 'lynx' && r.chance(0.4)),
    decor: decorParts.filter(p => ['hat', 'crown', 'bow', 'scarf', 'glasses', 'spots', 'stripes'].indexOf(p) >= 0),
  };
  if (decorParts.indexOf('horns') >= 0 && parts.horns === 'none') parts.horns = 'two';
  if (!rainbow && r.chance(0.25) && parts.decor.indexOf('spots') < 0 && parts.decor.indexOf('stripes') < 0 && sp.body !== 'insect') parts.pattern = r.chance(0.5) ? 'spots' : 'stripes';

  // ---------- Баланс ----------
  const abilityCost = abilities.reduce((s, id) => s + G.ABILITY_BY_ID[id].cost, 0);
  const statPoints = G.BUDGET - abilityCost;
  const desire = {};
  G.STATS.forEach(s => {
    desire[s] = Math.max(0.15, 1 + (sp.tilt[s] || 0) * 0.6 + (intent.statWishes[s] || 0) * 0.9 + r.range(0, 0.4));
  });
  if (size > 1.3) desire.health += 0.6;
  if (size < 0.6) { desire.stealth += 0.6; desire.speed += 0.3; }
  if (pose === 'shy') desire.stealth += 0.5;
  const stats = {};
  G.STATS.forEach(s => { stats[s] = G.STAT_MIN; });
  let left = statPoints - G.STAT_MIN * G.STATS.length;
  const sumD = G.STATS.reduce((a, s) => a + desire[s], 0);
  const ideal = {};
  G.STATS.forEach(s => { ideal[s] = desire[s] / sumD * left; });
  while (left > 0) {
    let bestS = null, bestGap = -1e9;
    for (const s of G.STATS) {
      if (stats[s] >= G.STAT_MAX) continue;
      const gap = ideal[s] - (stats[s] - G.STAT_MIN);
      if (gap > bestGap) { bestGap = gap; bestS = s; }
    }
    if (!bestS) break;
    stats[bestS]++; left--;
  }

  const sorted = G.STATS.slice().sort((a, b) => stats[b] - stats[a]);
  const hi = sorted[0], lo = sorted[sorted.length - 1];
  const ADJ_HI = { health: 'очень живучий', energy: 'полон энергии', speed: 'очень быстрый', attack: 'очень сильный', defense: 'почти неуязвимый', stealth: 'очень незаметный' };
  const ADJ_LO = { health: 'быстро устаёт от ударов', energy: 'мало энергии на способности', speed: 'очень медленный', attack: 'слабо бьёт', defense: 'легко ранить', stealth: 'всем заметен' };
  if (intent.opLabels.length) {
    tradeoffs.unshift('Просьба «' + intent.opLabels.join(', ') + '» урезана: у всех существ одинаковый бюджет (' + G.BUDGET + ' очков). Итог: ' + ADJ_HI[hi] + ', но ' + ADJ_LO[lo] + '.');
  } else if (stats[hi] >= 8 && stats[lo] <= 2) {
    tradeoffs.push('Компромисс: ' + ADJ_HI[hi] + ', но ' + ADJ_LO[lo] + '.');
  }
  if (abilityCost >= 7) tradeoffs.push('Способности стоят ' + abilityCost + ' очков из ' + G.BUDGET + ', на статы осталось меньше.');

  // Имя
  let name = intent.name;
  if (!name) {
    const nr = G.rng(G.hash((intent.decor[0] || '') + '|' + text + '|' + seed));
    name = G.makeName(nr);
    if (intent.decor[0] && nr.chance(0.5)) {
      const d = intent.decor[0];
      name = d.charAt(0).toUpperCase() + d.slice(1, 3) + nr.pick(END || ['']);
      if (name.length < 3) name += 'ша';
    }
  }

  // Узор и питание
  let patType = intent.pattern || G.patternFromText(text) || (parts.decor.indexOf('spots') >= 0 ? 'spots' : parts.decor.indexOf('stripes') >= 0 ? 'stripes' : parts.pattern) || 'none';
  const pattern = { type: patType, color: H.pattern != null ? H.pattern : patType === 'gradient' ? secondary : new THREE.Color(primary).multiplyScalar(0.4).getHex(), scale: 1 };
  const diet = intent.diet || G.dietFromText(text) || G.SPECIES_DIET[sp.id] || 'omnivore';

  const out = {
    v: 1, text, seed, name, diet, pattern,
    species: sp.id, speciesName: sp.name, speciesGuessed, body: sp.body, size,
    colors: { primary, secondary, rainbow }, colorNames,
    materials: mats, skin, glow, element, parts, pose,
    axes, traitLabels: intent.traitLabels.slice(),
    abilities, extraAbilities: extra, stats, abilityCost, tradeoffs, decorWords,
    tags: sp.tags.slice(), source: intent.source,
  };
  out.parts3d = G.Assets ? G.Assets.choose(out, intent.parts3d, G.rng(G.hash(G.norm(text) + '|parts|' + seed))) : null;
  return out;
};

// Тексты «как ИИ понял описание»
G.describePassport = function (p) {
  const look = [];
  look.push('Тело: ' + G.BODY_NAMES[p.body] + ' (' + p.speciesName + (p.speciesGuessed ? ', вид не назван, выбран случайно' : '') + ')');
  look.push('Размер: ' + (p.size < 0.55 ? 'крошечное' : p.size < 0.8 ? 'небольшое' : p.size < 1.25 ? 'среднее' : p.size < 1.6 ? 'крупное' : 'огромное'));
  look.push('Цвета: ' + (p.colorNames.length ? p.colorNames.join(', ') : 'природные для вида'));
  const MATN = {}; G.MATERIAL_WORDS.forEach(m => { MATN[m.id] = m.name; });
  MATN.shell = 'панцирь';
  const mats = [MATN[p.skin] || p.skin].concat(p.materials.filter(m => m !== p.skin).map(m => MATN[m] || m));
  if (p.glow && mats.indexOf('свечение') < 0) mats.push('свечение');
  look.push('Материалы: ' + mats.join(', '));
  if (p.pattern && p.pattern.type && p.pattern.type !== 'none') look.push('Узор: ' + G.PATTERNS[p.pattern.type]);
  if (p.diet) { const D = G.DIETS[p.diet]; look.push('Питание: ' + D.icon + ' ' + D.name.toLowerCase() + ' — ' + D.desc); }
  const parts = [];
  const EARS = { pointy: 'острые уши', round: 'круглые ушки', long: 'длинные уши', floppy: 'висячие уши', tufts: 'пёрышки-ушки' };
  const TAIL = { bushy: 'пушистый хвост', thin: 'тонкий хвост', long: 'длинный хвост', puff: 'хвостик-помпон', stub: 'короткий хвост' };
  const HORNS = { unicorn: 'рог единорога', two: 'рожки', antlers: 'ветвистые рога' };
  if (EARS[p.parts.ears]) parts.push(EARS[p.parts.ears]);
  if (TAIL[p.parts.tail]) parts.push(TAIL[p.parts.tail]);
  if (HORNS[p.parts.horns]) parts.push(HORNS[p.parts.horns]);
  if (p.parts.wings) parts.push('крылья');
  if (p.parts.shell) parts.push('панцирь');
  if (p.parts.spikes) parts.push('шипы');
  if (p.parts.mane) parts.push('грива');
  if (parts.length) look.push('Части: ' + parts.join(', '));
  if (p.parts3d) { const q = p.parts3d; look.push('3D-детали: ' + (q.npc ? ['npc', 'horns', 'wings'] : ['body', 'head', 'ears', 'horns', 'tail', 'wings', 'leg']).filter(k => q[k]).map(k => q[k]).join(' · ')); }
  const POSE = { shy: 'застенчивая: голова ниже, уши прижаты, оглядывается', angry: 'злая: голова вперёд, скалится', proud: 'гордая: голова высоко', normal: 'спокойная' };
  look.push('Поза: ' + POSE[p.pose]);
  if (p.decorWords.length) look.push('Оформление (без механик): ' + p.decorWords.join(', '));

  const a = p.axes, beh = [];
  if (a.bravery < -0.3) beh.push('избегает опасности и держится в стороне');
  if (a.bravery > 0.4) beh.push('идёт с поднятой головой и не боится крупных');
  if (a.aggression > 0.4) beh.push('легко злится и нападает');
  if (a.aggression < -0.3) beh.push('не любит драться');
  if (a.curiosity > 0.4) beh.push('подходит посмотреть на всё новое');
  if (a.sociability > 0.4) beh.push('быстро заводит друзей');
  if (a.sociability < -0.3) beh.push('медленно сближается с другими');
  if (a.playfulness > 0.4) beh.push('много прыгает и резвится');
  if (a.loyalty > 0.4) beh.push('верен друзьям');
  if (!beh.length) beh.push('ведёт себя уравновешенно');
  return { look, behavior: beh };
};
