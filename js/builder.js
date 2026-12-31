// Конструктор: существо из готовых частей — тело, голова, ноги, хвост, крылья, рога, уши;
// их место и размер, узор, шкура и цвета. Характер и способности берутся из описания.
'use strict';

G.PART_NAMES = {
  // тела
  ape: 'обезьянье', colossus: 'великан', slender: 'тонкое', heron: 'цапля', owlish: 'совиное', raptor: 'хищной птицы',
  carp: 'карп', eel: 'угорь', octo: 'осьминог', beetle: 'жук', moth: 'мотылёк', spider: 'паук',
  crawler: 'ползун', drake: 'дракон', feline: 'кошачье', hare: 'заячье', heavy: 'массивное', lean: 'поджарое', shelled: 'с панцирем', stag: 'оленье',
  python: 'питон', wyrm: 'змей', wyvernbody: 'виверна: крылья вместо передних лап', wyvernplume: 'пернатая виверна',
  // головы
  anuran: 'лягушачья', avian: 'птичья', canine: 'собачья', cervine: 'оленья', mantid: 'богомол', monolith: 'каменная', piscine: 'рыбья',
  rodent: 'грызун', saurian: 'ящер', serpent: 'змеиная', simian: 'обезьянья', strigine: 'совиная', sylvan: 'лесная', ursine: 'медвежья', vulpine: 'лисья',
  // уши, рога
  frills: 'гребни', long: 'длинные', pointed: 'острые', round: 'круглые', small: 'маленькие', tall: 'высокие', tufted: 'с кисточками',
  antlers: 'оленьи', crown: 'корона', ram: 'бараньи', spiral: 'витой рог', twin: 'два рога',
  // хвосты
  fan: 'веер', fishtail: 'рыбий', plume: 'пушистый', puff: 'помпон', reptile: 'ящериный', spade: 'с пикой', stub: 'короткий', whip: 'хлыст',
  // крылья
  feathered: 'перьевые', gossamer: 'прозрачные', leather: 'кожистые', angel: 'большие перьевые', tattered: 'рваные', dragonfly: 'стрекозиные', butterfly: 'бабочкины',
  floppy: 'висячие', bat: 'огромные', bull: 'бычьи', devil: 'короткие загнутые', nubs: 'рожки', thorns: 'шипы-корона', unihorn: 'один рог',
  club: 'булава', scorpion: 'жало', feather: 'перья', double: 'два хвоста', webbed: 'с перепонками', talon: 'с когтями хищника', shaggy: 'лохматые', spiked: 'с шипами', stilt: 'длинные тонкие', clawfoot: 'когтистые лапы',
  equine: 'конская', crocodilian: 'крокодилья', porcine: 'кабанья', raptor: 'орлиная', duck: 'утиная', trunk: 'с хоботом', shark: 'акулья', bug_eyed: 'большеглазая', goblin: 'гоблинская', pug: 'курносая',
  lion: 'львиная', crest: 'гребень', ruff: 'воротник из перьев', sabre: 'саблезубые', tusks: 'бивни', mandibles: 'жвалы', spikes: 'шипы', sail: 'парус', plates: 'пластины', quills: 'иглы',
  eagle: 'орлиные', hawk: 'ястребиные', owl: 'совиные', swallow: 'ласточкины', hummingbird: 'колибри', peacock: 'павлиньи', phoenix: 'огненные перья',
  pterosaur: 'птерозавра', flyingfox: 'летучей лисицы', wyvern: 'виверны', glider: 'перепонка белки-летяги', fourwing: 'четыре крыла', bone: 'костяные', ghost: 'призрачные',
  armfeather: 'на руках — перья', armweb: 'на руках — перепонка',
  bee: 'пчелиные', moth: 'мотылька', fly: 'мушиные', lacewing: 'златоглазки', crystal: 'кристальные',
  leonine: 'львиная', basilisk: 'василиск', griffin: 'грифон', kirin: 'цилинь', frilled: 'с воротником', crested: 'с гребнем', horncrown: 'корона рогов', multieye: 'многоглазая',
  // ноги, руки
  animalpaw: 'звериные с лапами (как у NPC)', animalhoof: 'звериные с копытами (как у NPC)', animalcat: 'кошачьи, тонкие и гибкие', animalbear: 'медвежьи, мощные и мохнатые', animaldeer: 'оленьи, длинные с копытцами', animaldragon: 'драконьи, с шипами и когтями', animalgoat: 'козьи, крепкие, с шерстью', bigcat: 'большой кошки', canid: 'волчьи', horse: 'конские', dragonleg: 'тяжёлые драконьи', frog: 'лягушачьи', raptorleg: 'хищной птицы', insectleg: 'насекомого', bear: 'медвежьи',
  paws: 'лапы с подушечками', talons: 'когти-хваталки', hooves: 'копыта', pads: 'перепончатые пальцы', dragonclaw: 'драконьи когти', hook: 'крючок насекомого', climbclaws: 'когти-крючья (лазать по скалам)', plumewyrm: 'пернатый змей', plumecrest: 'пернатый гребень', moonblade_dark: 'лунный клинок, тёмный', moonblade_pale: 'лунный клинок, светлый', bladehorn: 'рога-клинки', crescent: 'с серпом на конце', moonwing: 'лунного клинка', moonleg: 'лунного клинка', moonfoot: 'цепкие лапы лунного клинка', plumed: 'с перьями',
  arthropod: 'членистые', clawed: 'с когтями', hoof: 'копыта', humanoid: 'как у человека', pillar: 'столбы', tentacle: 'щупальца', brute: 'мощные', pectoral: 'грудные',
};
G.BODY_NAMES = { quadruped: 'четвероногое', bird: 'птица', serpent: 'змея', fish: 'рыба', insect: 'насекомое', biped: 'двуногое' };
G.SKIN_NAMES = { fur: 'мех', feathers: 'перья', scales: 'чешуя', shell: 'панцирь', stone: 'камень', crystal: 'кристалл', metal: 'металл', slime: 'слизь' };

G.Builder = {
  SLOTS: [
    ['head', 'Голова'], ['leg', 'Ноги'], ['feet', 'Ступни'], ['arm', 'Руки'], ['fin', 'Плавники'], ['tail', 'Хвост'], ['wings', 'Крылья'], ['horns', 'Рога'], ['ears', 'Уши'], ['mane', 'Грива'], ['fangs', 'Клыки'], ['back', 'На спине'],
  ],
  // место (вперёд/назад, вверх/вниз) и размер для частей
  PLACE: [['head', 'Голова'], ['tail', 'Хвост'], ['wings', 'Крылья'], ['horns', 'Рога'], ['ears', 'Уши'], ['mane', 'Грива'], ['fangs', 'Клыки'], ['back', 'На спине'], ['legs', 'Ноги']],
  // Готовые мифические существа: одним выбором ставят тело, части, шкуру и цвета (дальше всё можно менять)
  PRESETS: {
    griffin: { name: 'Грифон', body: 'quadruped|feline', head: 'griffin', wings: 'eagle', leg: 'bigcat', feet: 'talons', tail: 'whip', ears: 'tufted', skin: 'feathers', c0: '#8a6338', c1: '#e8e0cc' },
    dragon: { name: 'Дракон', body: 'quadruped|drake', head: 'horncrown', wings: 'drake', leg: 'dragonleg', tail: 'spade', horns: 'twin', back: 'spikes', ears: '', skin: 'scales', c0: '#9c2418', c1: '#e8b040' },
    unicorn: { name: 'Единорог', body: 'quadruped|stag', head: 'equine', horns: 'unihorn', leg: 'horse', tail: 'plume', mane: 'shaggy', ears: 'pointed', wings: '', skin: 'fur', c0: '#f4f2f8', c1: '#c8a8f0' },
    pegasus: { name: 'Пегас', body: 'quadruped|stag', head: 'equine', wings: 'angel', leg: 'horse', tail: 'plume', mane: 'shaggy', ears: 'pointed', horns: '', skin: 'fur', c0: '#f2f0ea', c1: '#e8c870' },
    hippogriff: { name: 'Гиппогриф', body: 'quadruped|stag', head: 'griffin', wings: 'eagle', leg: 'horse', feet: 'hooves', tail: 'plume', ears: 'tufted', skin: 'feathers', c0: '#7a7f88', c1: '#e4e6ea' },
    kirin: { name: 'Цилинь', body: 'quadruped|stag', head: 'kirin', horns: 'antlers', leg: 'horse', feet: 'hooves', tail: 'plume', mane: 'crest', back: 'plates', skin: 'scales', c0: '#d8a830', c1: '#3e9a6a' },
    manticore: { name: 'Мантикора', body: 'quadruped|feline', head: 'leonine', mane: 'lion', wings: 'leather', leg: 'bigcat', feet: 'paws', tail: 'scorpion', skin: 'fur', c0: '#b8742e', c1: '#5a2a22' },
    wyvern: { name: 'Виверна', body: 'quadruped|wyvernbody', head: 'wyvern', wings: 'wyvern', leg: 'dragonleg', tail: 'spade', back: 'spikes', ears: '', skin: 'scales', c0: '#3e5a32', c1: '#c8c070' },
    basilisk: { name: 'Василиск', body: 'quadruped|crawler', head: 'basilisk', leg: 'clawed', tail: 'reptile', back: 'spikes', wings: '', ears: '', skin: 'scales', c0: '#2e4a28', c1: '#c8d040' },
    phoenix: { name: 'Феникс', body: 'bird|raptor', head: 'crested', wings: 'phoenix', tail: 'feather', skin: 'feathers', c0: '#e8561a', c1: '#f8d040' },
    wyvernplume: { name: 'Пернатая виверна', body: 'quadruped|wyvernplume', head: 'crested', wings: 'eagle', leg: 'dragonleg', feet: 'talons', tail: 'feather', skin: 'feathers', c0: '#2f5a6a', c1: '#e8d27a' },
    plumewyrm: { name: 'Пернатый змей', body: 'quadruped|plumewyrm' },
    moon_dark: { name: 'Лунный клинок, тёмный', body: 'quadruped|moonblade_dark' },
    moon_pale: { name: 'Лунный клинок, светлый', body: 'quadruped|moonblade_pale' },
  },
  applyPreset(id) {
    const P = this.PRESETS[id]; if (!P) return;
    const bb = document.getElementById('b-base'); if (bb) { bb.value = ''; this.baseUI(); }
    const set = (k, v) => { const s = document.getElementById(k); if (s && (s.tagName !== 'SELECT' || [...s.options].some(o => o.value === v))) s.value = v; };
    const body = document.getElementById('b-body');
    // сначала убираем лишнее от прошлого выбора (рога, гриву, шипы…), потом ставим своё
    for (const [slot] of this.SLOTS) if (this.OPTIONAL[slot] && slot !== 'tail') set('b-' + slot, '');
    set('b-body', P.body); body.dispatchEvent(new Event('change')); // своё тело ставит и свой комплект
    for (const k in P) if (k !== 'name' && k !== 'body') set('b-' + k, P[k]);
    this.changed();
  },
  OPTIONAL: { feet: 1, tail: 1, wings: 1, horns: 1, ears: 1, arm: 1, fin: 1, mane: 1, fangs: 1, back: 1 },

  init(ui) {
    if (this.ready) return true;
    const A = G.Assets;
    if (!A || !A.ready) return false;
    this.ui = ui;
    const box = document.getElementById('build-box');
    const bodies = Object.keys(A.bySlot).filter(s => s.startsWith('body_'));
    let h = '<div class="build-grid">';
    h += '<label>Готовое существо<select id="b-preset"><option value="">— своё —</option>' + Object.keys(this.PRESETS).filter(k => A.bySlot['body_' + this.PRESETS[k].body.split('|')[0]] && A.bySlot['body_' + this.PRESETS[k].body.split('|')[0]].some(x => x.id === this.PRESETS[k].body.split('|')[1])).map(k => '<option value="' + k + '">' + this.PRESETS[k].name + '</option>').join('') + '</select></label>';
    // реалистичная модель со скелетом, как у диких существ: своя анатомия, мышцы и мягкий изгиб тела
    const NPCN = { bat: 'летучая мышь', bear: 'медведь', beetle: 'жук', bird: 'птица', butterfly: 'бабочка', cat: 'кошка', deer: 'олень', dog: 'пёс', dragon: 'дракон', fish: 'рыба', fox: 'лиса', frog: 'лягушка', gnome: 'гном', golem: 'голем', hedgehog: 'ёжик', lizard: 'ящерица', lynx: 'рысь', monkey: 'обезьянка', mouse: 'мышь', octopus: 'осьминог', owl: 'сова', phoenix: 'феникс', rabbit: 'кролик', snake: 'змея', spider: 'паук', turtle: 'черепаха', unicorn: 'единорог', wolf: 'волк', worm: 'червяк' };
    this.NPCN = NPCN;
    h += '<label>Модель<select id="b-base"><option value="">из деталей (собери сам)</option>' + (A.bySlot.npc || []).map(x => '<option value="' + x.id + '">реалистичная: ' + (NPCN[x.id] || x.id) + '</option>').join('') + '</select></label>';
    h += '<label>Тело<select id="b-body">' + bodies.map(s => A.bySlot[s].map(x => '<option value="' + s.slice(5) + '|' + x.id + '">' + G.BODY_NAMES[s.slice(5)] + ' · ' + (G.PART_NAMES[x.id] || x.id) + '</option>').join('')).join('') + '</select></label>';
    for (const [slot, name] of this.SLOTS) h += '<label>' + name + '<select id="b-' + slot + '" data-slot="' + slot + '"></select></label>';
    h += '<label>Шкура<select id="b-skin">' + Object.keys(G.SKIN_NAMES).filter(k => A.skins[k]).map(k => '<option value="' + k + '">' + G.SKIN_NAMES[k] + '</option>').join('') + '</select></label>';
    h += '<label>Узор<select id="b-pattern">' + Object.keys(G.PATTERNS).map(k => '<option value="' + k + '">' + G.PATTERNS[k] + '</option>').join('') + '</select></label>';
    h += '<label class="cols">Цвета<span><input id="b-c0" type="color" value="#c0702a" title="Основной"><input id="b-c1" type="color" value="#f2d0a0" title="Второй"><input id="b-c2" type="color" value="#3a2418" title="Узор"></span></label>';
    h += '<label>Походка<select id="b-move">' + Object.keys(G.MOVE_STYLE_NAMES).map(k => '<option value="' + k + '">' + G.MOVE_STYLE_NAMES[k] + '</option>').join('') + '</select></label>';
    h += '<label>Размер<input id="b-size" type="range" min="0.6" max="2" step="0.05" value="1"></label>';
    h += '<label>Морда<input id="b-snout" type="range" min="0.6" max="1.7" step="0.05" value="1" title="короче / длиннее"></label>';
    h += '<label>Челюсть<input id="b-jaw" type="range" min="0.6" max="1.8" step="0.05" value="1" title="меньше / больше"></label>';
    h += '<label>Глаза<input id="b-eyes" type="range" min="0.6" max="2" step="0.05" value="1" title="меньше / больше"></label>';
    h += '<label>Зрачок<select id="b-pupil"><option value="auto">как у вида</option><option value="round">круглый</option><option value="slit">щель (как у кошки)</option><option value="goat">поперечный (как у козы)</option><option value="none">без зрачка</option></select></label>';
    h += '<label class="cols">Цвет глаз<span><input id="b-eyec" type="color" value="#d89a2a"><label class="note"><input id="b-eyeauto" type="checkbox" checked> как у вида</label></span></label>';
    h += '<label>Перья и мех<input id="b-coat" type="range" min="0" max="2" step="0.1" value="1" title="0 — гладкая кожа, дальше — длиннее"></label>';
    h += '</div><h4>Где части тела</h4><div class="build-place"><div class="pl-row note"><span></span><span>назад ↔ вперёд</span><span>вниз ↔ вверх</span><span>размер</span></div>';
    for (const [k, name] of this.PLACE) {
      h += '<div class="pl-row" data-k="' + k + '"><span>' + name + '</span>';
      if (k === 'legs') { h += '<input type="range" data-a="t" min="0.6" max="1.8" step="0.05" value="1" title="толщина ног"><input type="range" data-a="l" min="0.6" max="1.6" step="0.05" value="1" title="длина ног"><input type="range" data-a="c" min="0.4" max="2.5" step="0.05" value="1" title="длина когтей"></div>'; h += '<div class="pl-row note"><span></span><span>толщина</span><span>длина</span><span>когти</span></div>'; continue; }
      h += '<input type="range" data-a="z" min="-0.5" max="0.5" step="0.02" value="0" title="вперёд / назад"><input type="range" data-a="y" min="-0.4" max="0.4" step="0.02" value="0" title="вверх / вниз">';
      h += '<input type="range" data-a="s" min="0.5" max="' + (k === 'wings' ? 2.2 : 1.8) + '" step="0.05" value="1" title="размер"></div>';
    }
    h += '</div><div class="note">Ниже опиши характер и способности — например, «смелый, дышит огнём».</div>';
    box.innerHTML = h;
    const sel = document.getElementById('b-body');
    sel.value = 'quadruped|feline';
    document.getElementById('b-preset').addEventListener('change', (ev) => this.applyPreset(ev.target.value));
    document.getElementById('b-base').addEventListener('change', () => { this.baseUI(); this.changed(); });
    sel.addEventListener('change', () => {
      this.fillSlots();
      // пернатый змей сразу получает свой комплект: голову, хвост и перьевые крылья на лапах
      const kit = { 'quadruped|wyvernplume': [['b-head', 'crested'], ['b-wings', 'eagle'], ['b-leg', 'dragonleg'], ['b-feet', 'talons'], ['b-tail', 'feather'], ['b-back', ''], ['b-ears', ''], ['b-skin', 'feathers']],
        'quadruped|wyvernbody': [['b-head', 'wyvern'], ['b-wings', 'wyvern'], ['b-leg', 'dragonleg'], ['b-tail', 'spade'], ['b-back', 'spikes'], ['b-ears', ''], ['b-skin', 'scales']],
        'quadruped|plumewyrm': [['b-head', 'plumecrest'], ['b-tail', 'plumewyrm'], ['b-wings', 'armfeather'], ['b-leg', 'dragonleg'], ['b-skin', 'feathers']],
        'quadruped|moonblade_dark': [['b-head', 'bladehorn'], ['b-tail', 'crescent'], ['b-wings', 'moonwing'], ['b-leg', 'moonleg'], ['b-feet', ''], ['b-skin', 'scales'], ['b-ears', ''], ['b-c0', '#17181f'], ['b-c1', '#5fd4ff']],
        'quadruped|moonblade_pale': [['b-head', 'bladehorn'], ['b-tail', 'crescent'], ['b-wings', 'moonwing'], ['b-leg', 'moonleg'], ['b-feet', ''], ['b-skin', 'scales'], ['b-ears', ''], ['b-c0', '#e8eaf0'], ['b-c1', '#39425a']] }[sel.value];
      if (kit) kit.forEach(([id, v]) => { const s = document.getElementById(id); if (s && (s.tagName !== 'SELECT' || [...s.options].some(o => o.value === v))) s.value = v; });
      this.changed();
    });
    box.querySelectorAll('select:not(#b-body):not(#b-preset), input').forEach(el => el.addEventListener('input', () => this.changed()));
    document.getElementById('b-eyec').addEventListener('input', () => { document.getElementById('b-eyeauto').checked = false; });
    document.getElementById('b-eyeauto').addEventListener('change', () => this.changed());
    this.fillSlots();
    const pick = (id, v) => { const s = document.getElementById(id); if ([...s.options].some(o => o.value === v)) s.value = v; };
    pick('b-head', 'feline'); pick('b-leg', 'clawed'); pick('b-tail', 'plume'); pick('b-ears', 'pointed'); pick('b-skin', 'fur');
    this.ready = true;
    return true;
  },
  fillSlots() {
    const A = G.Assets, [body, bid] = document.getElementById('b-body').value.split('|');
    for (const [slot] of this.SLOTS) {
      const s = document.getElementById('b-' + slot), old = s.value;
      // у виверны крылья растут из плеч на месте передних лап — только крылья с суставами
      const list = (A.bySlot[slot] || []).filter(x => (!x.bodies.length || x.bodies.indexOf(body) >= 0) && !(slot === 'wings' && /^wyvern(body|plume)$/.test(bid) && !G.WING_JOINTS[x.id]));
      const none = this.OPTIONAL[slot] ? '<option value="">' + (slot === 'feet' ? 'как у этих ног' : 'нет') + '</option>' : '';
      s.innerHTML = none + list.map(x => '<option value="' + x.id + '">' + (G.PART_NAMES[x.id] || x.id) + '</option>').join('');
      if ([...s.options].some(o => o.value === old)) s.value = old;
      else s.value = this.OPTIONAL[slot] && slot !== 'tail' && !(slot === 'arm' && body === 'biped') && !(slot === 'fin' && body === 'fish') ? '' : (list[0] ? list[0].id : '');
      s.closest('label').classList.toggle('hidden', !list.length);
    }
  },
  // с реалистичной моделью детали и их места не нужны — прячем
  baseUI() {
    const on = !!document.getElementById('b-base').value;
    ['b-body'].concat(this.SLOTS.map(s => 'b-' + s[0])).forEach(id => { const el = document.getElementById(id); if (el) el.closest('label').classList.toggle('dim', on); });
    document.querySelectorAll('#build-box .build-place, #build-box h4').forEach(el => el.classList.toggle('hidden', on));
  },
  state() {
    const v = (id) => document.getElementById(id).value;
    let [body, bodyId] = v('b-body').split('|');
    const parts = { npc: null, body: bodyId };
    for (const [slot] of this.SLOTS) parts[slot] = v('b-' + slot) || null;
    const base = v('b-base'), np = base && G.Assets.parts['npc.' + base];
    if (np) { parts.npc = base; body = np.bodies[0] || body; parts.wings = /bat|bird|dragon|owl|phoenix|butterfly/.test(base) ? parts.wings || 'npc' : null; }
    const place = {};
    document.querySelectorAll('#build-box .pl-row').forEach(r => { const o = {}; r.querySelectorAll('input').forEach(i => { o[i.dataset.a] = +i.value; }); place[r.dataset.k] = o; });
    return { body, parts, place, skin: v('b-skin'), pattern: v('b-pattern'), cols: [v('b-c0'), v('b-c1'), v('b-c2')], size: +v('b-size'), move: v('b-move'), face: { snout: +v('b-snout'), jaw: +v('b-jaw'), eyes: +v('b-eyes') },
      eye: { pupil: v('b-pupil'), color: document.getElementById('b-eyeauto').checked ? null : v('b-eyec') }, coat: +v('b-coat') };
  },
  // Переносит выбор конструктора в паспорт (характер, статы и способности — из описания).
  apply(base) {
    const s = this.state(), p = JSON.parse(JSON.stringify(base));
    delete p.drawing;
    const hex = (c) => parseInt(c.slice(1), 16);
    p.body = s.body;
    p.parts3d = s.parts;
    if (s.parts.horns && p.parts.horns === 'none') p.parts.horns = 'two';
    p.parts = Object.assign({}, p.parts, {
      wings: !!s.parts.wings, batWings: !!(G.WING_JOINTS[s.parts.wings] && G.WING_JOINTS[s.parts.wings].kind === 'membrane'),
      tail: s.parts.tail ? (s.parts.tail === 'stub' ? 'stub' : s.parts.tail === 'plume' ? 'bushy' : 'long') : 'none',
      horns: s.parts.horns ? 'two' : 'none', ears: s.parts.ears ? (s.parts.ears === 'long' ? 'long' : s.parts.ears === 'round' ? 'round' : 'pointed') : 'none',
      shell: s.parts.body === 'shelled', legs: s.body === 'insect' ? 6 : p.parts.legs,
    });
    p.custom = s.place;
    p.face = s.face;
    p.eye = { pupil: s.eye.pupil, color: s.eye.color ? hex(s.eye.color) : null };
    p.coat = { len: s.coat };
    p.skin = s.skin;
    p.colors = Object.assign({}, p.colors, { primary: hex(s.cols[0]), secondary: hex(s.cols[1]) });
    p.colorNames = [];
    p.pattern = s.pattern === 'none' ? { type: 'none' } : { type: s.pattern, color: hex(s.cols[2]), scale: 1 };
    p.size = s.size;
    p.speciesName = 'своё существо';
    p.builder = true;
    p.moveStyle = s.move;
    if (s.parts.wings && p.abilities.indexOf('flight') < 0 && p.abilities.length < 3) p.abilities.push('flight');
    if (!s.parts.wings && s.body !== 'bird') p.abilities = p.abilities.filter(a => a !== 'flight');
    if (s.body === 'fish' && p.abilities.indexOf('swim') < 0 && p.abilities.length < 3 && G.ABILITY_BY_ID.swim) p.abilities.push('swim');
    return p;
  },
  changed() {
    const ui = this.ui;
    clearTimeout(this.t);
    this.t = setTimeout(() => { if (ui.basePassport && ui.mode === 'build') { ui.passport = this.apply(ui.basePassport); ui.renderPreview(ui.passport); } }, 120);
  },
};

// Место и размер частей в сборке из деталей (вызывается из buildModelFromParts).
G.applyCustomPlace = function (p, rig, parts) {
  const C = p.custom; if (!C) return;
  const mv = (o, c) => { if (!o || !c) return; o.position.z += (c.z || 0); o.position.y += (c.y || 0); if (c.s) o.scale.multiplyScalar(c.s); };
  mv(rig.headG, C.head);
  parts.tails.forEach(t => mv(t, C.tail));
  parts.wings.forEach(w => mv(w, C.wings));
  parts.horns.forEach(h => mv(h, C.horns));
  parts.ears.forEach(e => mv(e, C.ears));
  (parts.mane || []).forEach(o => mv(o, C.mane)); (parts.back || []).forEach(o => mv(o, C.back)); (parts.fangs || []).forEach(o => mv(o, C.fangs));
  const L = C.legs;
  if (L && parts.legs.length) {
    // толщина — вширь, длина — вниз; длинные ноги поднимают тело, короткие опускают
    const len = (L.l || 1) * (L.s || 1), th = (L.t || 1) * (L.s || 1);
    if (len !== 1 || th !== 1) {
      let y = 0; parts.legs.forEach(l => { y += l.parent.position.y; l.scale.x *= th; l.scale.z *= th; l.scale.y *= len; });
      y /= parts.legs.length;
      rig.bodyG.position.y += y * (len - 1);
    }
  }
};
