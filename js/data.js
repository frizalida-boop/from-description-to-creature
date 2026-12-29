// Библиотеки: виды, цвета, материалы, черты характера, способности, фильтр.
'use strict';

G.STATS = ['health', 'energy', 'speed', 'attack', 'defense', 'stealth'];
G.STAT_NAMES = { health: 'Здоровье', energy: 'Энергия', speed: 'Скорость', attack: 'Атака', defense: 'Защита', stealth: 'Скрытность' };
G.AXES = ['bravery', 'sociability', 'curiosity', 'aggression', 'loyalty', 'playfulness'];
G.AXIS_NAMES = { bravery: 'Смелость', sociability: 'Общительность', curiosity: 'Любопытство', aggression: 'Агрессия', loyalty: 'Верность', playfulness: 'Игривость' };
G.BODY_NAMES = { quadruped: 'четвероногое', biped: 'двуногое', bird: 'птица', serpent: 'змея', insect: 'насекомое', fish: 'рыба' };

// Бюджет баланса: одинаковый у всех существ.
G.BUDGET = 30;
G.STAT_MIN = 2;
G.STAT_MAX = 10;

// ---------- Виды ----------
// words: начала слов (стемы). not: исключения (слово начинается с них — не считать).
G.SPECIES = [
  { id: 'fox', name: 'лиса', words: ['лис', 'fox', 'кицун', 'kitsun'], not: ['лист'], body: 'quadruped', ears: 'pointy', tail: 'bushy', snout: 0.9, color: 0xff7a1a, size: 0.8, tags: ['forest', 'agile'], tilt: { speed: 1, stealth: 1 } },
  { id: 'wolf', name: 'волк', words: ['волк', 'волч', 'wolf', 'wolv'], body: 'quadruped', ears: 'pointy', tail: 'bushy', snout: 1.0, color: 0x8a8f9c, size: 1.1, tags: ['forest', 'predator'], tilt: { attack: 1, speed: 1 } },
  { id: 'dog', name: 'пёс', words: ['пёс', 'пес', 'собак', 'щен', 'dog', 'pupp', 'hound'], not: ['песн', 'песо', 'пест'], body: 'quadruped', ears: 'floppy', tail: 'thin', snout: 0.8, color: 0xc89b6a, size: 0.9, tags: ['loyal'], tilt: { health: 1 } },
  { id: 'cat', name: 'кошка', words: ['кот', 'кош', 'котён', 'котен', 'cat', 'kitt'], not: ['котел', 'котл'], body: 'quadruped', ears: 'pointy', tail: 'thin', snout: 0.4, color: 0x9a9a9a, size: 0.7, tags: ['agile'], tilt: { stealth: 1, speed: 1 } },
  { id: 'lynx', name: 'рысь', words: ['рыс', 'lynx', 'тигр', 'tiger', 'лев', 'льв', 'lion', 'леопард', 'leopard', 'пантер', 'panther'], not: ['рысц'], body: 'quadruped', ears: 'pointy', tail: 'thin', snout: 0.5, color: 0xd9a441, size: 1.2, tags: ['predator', 'forest'], tilt: { attack: 2 } },
  { id: 'bear', name: 'медведь', words: ['медвед', 'медвеж', 'мишк', 'bear', 'панд', 'panda'], body: 'quadruped', ears: 'round', tail: 'stub', snout: 0.6, color: 0x6b4a2f, size: 1.6, tags: ['forest', 'strong'], tilt: { health: 2, attack: 1, speed: -1 } },
  { id: 'rabbit', name: 'кролик', words: ['кролик', 'заяц', 'зайч', 'зайк', 'зая', 'rabbit', 'bunn', 'hare'], body: 'quadruped', ears: 'long', tail: 'puff', snout: 0.35, color: 0xe8e2d6, size: 0.55, tags: ['prey', 'agile'], tilt: { speed: 2, attack: -1 } },
  { id: 'deer', name: 'олень', words: ['олен', 'олён', 'лан', 'косул', 'deer', 'stag', 'elk', 'лось', 'лос'], not: ['ланд'], body: 'quadruped', ears: 'pointy', tail: 'stub', snout: 0.8, horns: 'antlers', color: 0xa86f3c, size: 1.3, tags: ['forest', 'prey'], tilt: { speed: 1, health: 1 } },
  { id: 'unicorn', name: 'единорог', words: ['единорог', 'unicorn', 'лошад', 'конь', 'коня', 'пони', 'horse', 'pony', 'пегас', 'pegas'], body: 'quadruped', ears: 'pointy', tail: 'thin', snout: 1.0, horns: 'unicorn', color: 0xf3efff, size: 1.3, tags: ['magic'], tilt: { energy: 1, speed: 1 } },
  { id: 'dragon', name: 'дракон', words: ['дракон', 'драко', 'dragon', 'wyvern', 'виверн', 'дракош'], body: 'quadruped', ears: 'none', tail: 'long', snout: 1.0, horns: 'two', wings: true, material: 'scales', color: 0x3fa34d, size: 1.5, tags: ['fire', 'magic', 'predator'], tilt: { attack: 1, health: 1 } },
  { id: 'lizard', name: 'ящерица', words: ['ящер', 'ящур', 'геккон', 'хамелеон', 'варан', 'lizard', 'gecko', 'chamel', 'саламандр', 'salamand'], body: 'quadruped', ears: 'none', tail: 'long', snout: 0.8, material: 'scales', color: 0x6cc24a, size: 0.6, low: true, tags: ['stealth'], tilt: { stealth: 1 } },
  { id: 'turtle', name: 'черепаха', words: ['черепах', 'turtl', 'tortois'], body: 'quadruped', ears: 'none', tail: 'stub', snout: 0.4, shell: true, material: 'scales', color: 0x5b8c3a, size: 0.9, low: true, tags: ['water', 'tough'], tilt: { defense: 3, speed: -2 } },
  { id: 'hedgehog', name: 'ёжик', words: ['ёж', 'еж', 'hedgehog', 'дикобраз', 'porcup'], not: ['ежед', 'ежен'], body: 'quadruped', ears: 'round', tail: 'none', snout: 0.5, spikes: true, color: 0x7a5a3a, size: 0.5, tags: ['tough'], tilt: { defense: 2 } },
  { id: 'mouse', name: 'мышка', words: ['мыш', 'крыс', 'хомя', 'mouse', 'mice', 'rat', 'hamster', 'бел', 'squirr'], not: ['белый', 'бела', 'белая', 'белое', 'белос', 'белоу', 'белоб', 'бели', 'белы'], body: 'quadruped', ears: 'round', tail: 'thin', snout: 0.5, color: 0xb0a090, size: 0.4, tags: ['prey', 'agile'], tilt: { stealth: 2, speed: 1, attack: -1 } },
  { id: 'frog', name: 'лягушка', words: ['лягуш', 'жаб', 'frog', 'toad', 'квакш'], body: 'quadruped', ears: 'none', tail: 'none', snout: 0.3, color: 0x48b04a, size: 0.5, low: true, tags: ['water'], tilt: { speed: 1 } },
  { id: 'owl', name: 'сова', words: ['сов', 'филин', 'owl'], not: ['совет', 'совер', 'совс', 'совм'], body: 'bird', ears: 'tufts', color: 0x8b6b4a, size: 0.7, tags: ['night', 'stealth'], tilt: { stealth: 1, energy: 1 } },
  { id: 'bird', name: 'птица', words: ['птиц', 'птах', 'птен', 'ворон', 'воробе', 'орёл', 'орел', 'орл', 'сокол', 'ястреб', 'попуга', 'чайк', 'bird', 'crow', 'raven', 'eagle', 'hawk', 'parrot', 'sparrow', 'фламинго', 'пингвин', 'penguin', 'утк', 'утён', 'duck', 'гус', 'goose', 'лебед', 'swan'], body: 'bird', ears: 'none', color: 0x3f6fd8, size: 0.6, tags: ['sky'], tilt: { speed: 1 } },
  { id: 'phoenix', name: 'феникс', words: ['феникс', 'phoenix', 'жар-птиц', 'жарптиц', 'firebird'], body: 'bird', ears: 'none', material: 'fire', color: 0xff5a1f, size: 1.0, tags: ['fire', 'magic', 'sky'], tilt: { energy: 2 } },
  { id: 'snake', name: 'змея', words: ['зме', 'змей', 'змия', 'уж', 'гадюк', 'питон', 'кобр', 'удав', 'snake', 'serpent', 'viper', 'python', 'cobra'], not: ['ужас', 'ужин', 'уже', 'ужн'], body: 'serpent', ears: 'none', material: 'scales', color: 0x6a9f3b, size: 1.0, tags: ['stealth', 'poison'], tilt: { stealth: 2 } },
  { id: 'worm', name: 'червячок', words: ['черв', 'гусениц', 'worm', 'caterp', 'слизн', 'слизен', 'slug'], body: 'serpent', ears: 'none', color: 0xe28fb0, size: 0.5, tags: ['prey'], tilt: { health: 1, speed: -1 } },
  { id: 'fish', name: 'рыба', words: ['рыб', 'рыбк', 'fish', 'карп', 'акул', 'shark', 'кит', 'whale', 'дельфин', 'dolphin', 'скат', 'русал'], not: ['кита', 'китай'], body: 'fish', ears: 'none', material: 'scales', color: 0x2fa6c9, size: 0.9, tags: ['water'], tilt: { speed: 1 } },
  { id: 'beetle', name: 'жук', words: ['жук', 'жуч', 'beetle', 'скараб', 'scarab', 'таракан', 'roach'], body: 'insect', ears: 'none', shell: true, color: 0x2d6b5a, size: 0.6, tags: ['tough'], tilt: { defense: 2 } },
  { id: 'spider', name: 'паучок', words: ['паук', 'паучо', 'паучи', 'spider', 'тарантул'], body: 'insect', ears: 'none', legs: 8, color: 0x4a3a5a, size: 0.7, tags: ['poison', 'predator'], tilt: { stealth: 1, attack: 1 } },
  { id: 'butterfly', name: 'бабочка', words: ['бабоч', 'мотыл', 'стрекоз', 'фея', 'феей', 'фей', 'butterfl', 'moth', 'fairy', 'dragonfl', 'светляч', 'firefl', 'пчел', 'пчёл', 'bee', 'шмел'], body: 'insect', ears: 'none', wings: true, color: 0xb46cff, size: 0.45, tags: ['sky', 'magic'], tilt: { speed: 1, energy: 1, health: -1 } },
  { id: 'monkey', name: 'обезьянка', words: ['обезья', 'мартыш', 'горилл', 'monkey', 'ape', 'gorill', 'ленивец', 'sloth', 'енот', 'raccoon'], body: 'biped', ears: 'round', tail: 'thin', snout: 0.3, color: 0x8a5a33, size: 0.8, tags: ['agile', 'playful'], tilt: { speed: 1 } },
  { id: 'golem', name: 'голем', words: ['голем', 'golem', 'робот', 'robot', 'тролл', 'troll', 'великан', 'гигант', 'giant', 'огр', 'ogre', 'энт', 'ent'], not: ['гигантск', 'огром', 'огор', 'энтуз', 'энерг'], body: 'biped', ears: 'none', tail: 'none', snout: 0, material: 'stone', color: 0x8c8c94, size: 1.6, tags: ['strong', 'tough'], tilt: { defense: 2, health: 1, speed: -2 } },
  { id: 'gnome', name: 'гномик', words: ['гном', 'эльф', 'гоблин', 'хоббит', 'человеч', 'gnome', 'elf', 'goblin', 'imp', 'бесён', 'чертён', 'дух', 'ghost', 'призрак', 'spirit', 'кукл'], body: 'biped', ears: 'pointy', tail: 'none', snout: 0.1, color: 0x7fbf6a, size: 0.7, tags: ['magic'], tilt: { energy: 1 } },
  { id: 'bat', name: 'летучая мышь', words: ['летуч', 'нетопыр', 'bat', 'вампир', 'vampir'], body: 'bird', ears: 'pointy', wingsBat: true, color: 0x4a3a52, size: 0.5, tags: ['night', 'sky', 'stealth'], tilt: { stealth: 1, speed: 1 } },
  { id: 'octopus', name: 'осьминожка', words: ['осьмин', 'кальмар', 'octop', 'squid', 'медуз', 'jelly'], body: 'fish', ears: 'none', tentacles: true, material: 'slime', color: 0xd45aa0, size: 0.8, tags: ['water'], tilt: { stealth: 1 } },
];

// ---------- Размер ----------
G.SIZE_WORDS = [
  { words: ['крошеч', 'малюс', 'малень', 'крох', 'мелк', 'tiny', 'small', 'little', 'mini', 'мини'], mult: 0.65 },
  { words: ['больш', 'крупн', 'big', 'large'], mult: 1.3 },
  { words: ['огромн', 'гигантск', 'исполин', 'huge', 'giant', 'gigant', 'massive', 'колосс'], mult: 1.6 },
];

// ---------- Цвета ----------
G.COLOR_WORDS = [
  { name: 'серебристый', words: ['серебр', 'silver'], hex: 0xcfd8e6 },
  { name: 'золотой', words: ['золот', 'gold'], hex: 0xffc83a },
  { name: 'красный', words: ['красн', 'алый', 'алая', 'алое', 'багров', 'red', 'scarlet', 'crimson'], hex: 0xe23b3b },
  { name: 'рыжий', words: ['рыж', 'оранж', 'orange', 'ginger'], hex: 0xff7a1a },
  { name: 'жёлтый', words: ['жёлт', 'желт', 'yellow'], hex: 0xffe04a },
  { name: 'зелёный', words: ['зелён', 'зелен', 'изумруд', 'green', 'emerald'], hex: 0x3fcf5a },
  { name: 'голубой', words: ['голуб', 'лазур', 'бирюз', 'cyan', 'turquo', 'azure', 'light blue'], hex: 0x4fd6ff },
  { name: 'синий', words: ['син', 'blue', 'сапфир'], hex: 0x3a5bff },
  { name: 'фиолетовый', words: ['фиолет', 'лилов', 'пурпур', 'сирен', 'purple', 'violet', 'аметист'], hex: 0x9a4dff },
  { name: 'розовый', words: ['розов', 'pink', 'малинов'], hex: 0xff6fb5 },
  { name: 'белый', words: ['бел', 'снежн', 'white', 'snow'], not: ['белк', 'белоч'], hex: 0xf2f2f2 },
  { name: 'чёрный', words: ['чёрн', 'черн', 'black', 'угольн'], hex: 0x26222e },
  { name: 'серый', words: ['сер', 'grey', 'gray', 'пепельн'], not: ['серебр', 'серд', 'серь'], hex: 0x8a8a96 },
  { name: 'коричневый', words: ['коричн', 'бур', 'шоколад', 'brown'], not: ['бурн', 'бурав'], hex: 0x7a4f2a },
  { name: 'радужный', words: ['радуж', 'rainbow', 'разноцвет', 'пёстр', 'пестр'], hex: 'rainbow' },
];

// ---------- Материалы ----------
G.MATERIAL_WORDS = [
  { id: 'glow', name: 'свечение', words: ['светящ', 'светит', 'свечен', 'сияющ', 'сия', 'мерца', 'лучист', 'glow', 'shin', 'lumin', 'radiant', 'неонов', 'neon'] },
  { id: 'fire', name: 'огонь', words: ['огнен', 'огнён', 'пламен', 'горящ', 'fiery', 'flaming', 'лав', 'lava'], not: ['лаван', 'лавк', 'лавр'] },
  { id: 'ice', name: 'лёд', words: ['ледян', 'ледян', 'морозн', 'снежн', 'icy', 'frost', 'ice', 'кристалльн'] },
  { id: 'crystal', name: 'кристалл', words: ['кристал', 'стеклян', 'алмаз', 'crystal', 'glass', 'diamond', 'самоцвет'] },
  { id: 'scales', name: 'чешуя', words: ['чешу', 'scal', 'scaly'] },
  { id: 'feathers', name: 'перья', words: ['перист', 'перь', 'пернат', 'feather'] },
  { id: 'fur', name: 'мех', words: ['мех', 'шерст', 'furry', 'fur', 'мохнат', 'лохмат', 'пушист', 'пух', 'fluffy'], not: ['пухл'] },
  { id: 'stone', name: 'камень', words: ['камен', 'каменн', 'скалист', 'stone', 'rock', 'гранит'] },
  { id: 'metal', name: 'металл', words: ['металл', 'желез', 'стальн', 'механ', 'metal', 'iron', 'steel', 'robot', 'робот'] },
  { id: 'shadow', name: 'тень', words: ['теневой', 'тенев', 'призрачн', 'туманн', 'shadow', 'ghost', 'призрак', 'дымчат'] },
  { id: 'slime', name: 'слизь', words: ['слизист', 'желейн', 'slim', 'jelly', 'gooey', 'студен'] },
];

// ---------- Характер ----------
// Каждое слово сдвигает оси характера и желаемые статы.
G.TRAIT_WORDS = [
  { words: ['застенчив', 'робк', 'стеснит', 'пуглив', 'боязлив', 'трусл', 'shy', 'timid', 'coward', 'scared', 'skittish'], axes: { bravery: -0.8, sociability: -0.4, aggression: -0.3 }, stats: { stealth: 1 }, label: 'застенчивость', pose: 'shy' },
  { words: ['смел', 'храбр', 'отважн', 'бесстраш', 'дерзк', 'brave', 'bold', 'fearless', 'heroic', 'геро'], axes: { bravery: 0.8 }, stats: { attack: 1 }, label: 'смелость' },
  { words: ['зл', 'злоб', 'свиреп', 'агрессив', 'ярост', 'бешен', 'сердит', 'angry', 'fierce', 'aggress', 'furious', 'mean', 'вредн', 'хищн', 'predat'], not: ['злат'], axes: { aggression: 0.85, sociability: -0.3, bravery: 0.3 }, stats: { attack: 1 }, label: 'злость', pose: 'angry' },
  { words: ['добр', 'дружелюб', 'ласков', 'мил', 'нежн', 'kind', 'friendly', 'gentle', 'sweet', 'cute', 'милаш'], not: ['милл'], axes: { sociability: 0.7, aggression: -0.6 }, stats: { health: 1 }, label: 'доброта' },
  { words: ['любопыт', 'любознат', 'пытлив', 'curious', 'inquis', 'исследоват'], axes: { curiosity: 0.85 }, stats: { energy: 1 }, label: 'любопытство' },
  { words: ['игрив', 'весёл', 'весел', 'озорн', 'шаловл', 'playful', 'cheer', 'happy', 'joyful', 'прыгуч'], axes: { playfulness: 0.85, sociability: 0.3 }, stats: { speed: 1 }, label: 'игривость' },
  { words: ['верн', 'предан', 'loyal', 'faithful', 'devoted'], axes: { loyalty: 0.9, sociability: 0.2 }, stats: { defense: 1 }, label: 'верность' },
  { words: ['ленив', 'сонн', 'медлит', 'lazy', 'sleepy', 'slow'], axes: { playfulness: -0.6, curiosity: -0.3 }, stats: { speed: -2, health: 1 }, label: 'лень' },
  { words: ['спокойн', 'мудр', 'тих', 'calm', 'wise', 'quiet', 'peace'], axes: { aggression: -0.5, curiosity: 0.2 }, stats: { energy: 1 }, label: 'спокойствие' },
  { words: ['одинок', 'нелюдим', 'угрюм', 'lonely', 'grumpy', 'loner', 'мрачн', 'gloomy'], axes: { sociability: -0.7, playfulness: -0.3 }, stats: { defense: 1 }, label: 'нелюдимость' },
  { words: ['хитр', 'коварн', 'cunning', 'sly', 'clever', 'умн', 'smart'], axes: { curiosity: 0.4, loyalty: -0.3 }, stats: { stealth: 1, energy: 1 }, label: 'хитрость' },
  { words: ['гордый', 'горд', 'величеств', 'proud', 'majestic', 'благородн', 'noble', 'королев', 'царск', 'king', 'queen'], axes: { bravery: 0.5, sociability: -0.2 }, stats: { health: 1 }, label: 'гордость', pose: 'proud' },
  { words: ['голодн', 'прожорл', 'hungry', 'greedy', 'жадн'], axes: { aggression: 0.4, curiosity: 0.2 }, stats: { attack: 1 }, label: 'голод' },
  { words: ['общител', 'болтлив', 'social', 'chatty', 'компанейск', 'стайн'], axes: { sociability: 0.8 }, stats: {}, label: 'общительность' },
];

// Слова про статы.
G.STAT_WORDS = [
  { words: ['быстр', 'стремит', 'шустр', 'проворн', 'ловк', 'fast', 'quick', 'swift', 'agile', 'nimble', 'speedy'], stats: { speed: 2 } },
  { words: ['сильн', 'мощн', 'могуч', 'strong', 'mighty', 'powerful', 'тяжел', 'тяжёл'], stats: { attack: 2 } },
  { words: ['крепк', 'бронир', 'прочн', 'толстокож', 'стойк', 'tough', 'armored', 'armoured', 'sturdy'], stats: { defense: 2 } },
  { words: ['скрытн', 'незамет', 'тайн', 'бесшум', 'sneaky', 'stealthy', 'silent', 'hidden'], stats: { stealth: 2 } },
  { words: ['выносл', 'здоров', 'живуч', 'hardy', 'healthy', 'толст', 'пухл', 'chubby', 'fat'], stats: { health: 2 } },
  { words: ['волшебн', 'магическ', 'колдовск', 'чародей', 'magic', 'mystic', 'arcane', 'энергичн', 'energetic', 'мистич'], stats: { energy: 2 } },
];

// «Всемогущие» слова: просят больше, чем позволяет бюджет.
G.OP_WORDS = [
  { words: ['неуязвим', 'invincib', 'invulner', 'бессмертн', 'immortal', 'неубиваем', 'unkillab'], stats: { defense: 6, health: 6 }, label: 'неуязвимость' },
  { words: ['всемогущ', 'всесил', 'omnipot', 'almighty', 'бог', 'богин', 'god', 'deity', 'божеств', 'всевышн'], not: ['богат', 'богомол'], stats: { attack: 5, defense: 5, health: 5, energy: 5 }, label: 'всемогущество' },
  { words: ['непобедим', 'unbeatab', 'undefeat', 'сильнейш', 'strongest', 'самый сильный', 'бесконечн', 'infinite', 'безгранич', 'unlimited', 'ультра', 'ultra', 'мега', 'mega', 'супер', 'super'], not: ['ультразвук', 'ultrasonic'], stats: { attack: 6, speed: 3 }, label: 'непобедимость' },
  { words: ['самый быстрый', 'быстрее света', 'молниеносн', 'fastest', 'lightspeed'], stats: { speed: 6 }, label: 'сверхскорость' },
];

// ---------- Способности (32) ----------
// cost — сколько очков бюджета стоит способность; energy и cd — стоимость энергии и перезарядка.
G.ABILITIES = [
  { id: 'teleport', name: 'Телепорт', icon: '✨', words: ['телепорт', 'teleport', 'blink', 'перемещ', 'портал', 'portal'], cost: 3, energy: 25, cd: 5, kind: 'blink', p: { dist: 9 }, tags: ['magic', 'agile', 'shy'], color: 0xb48cff, desc: 'Короткий рывок-перенос в пределах видимости.' },
  { id: 'dash', name: 'Рывок', icon: '💨', words: ['рывок', 'рывк', 'стремглав', 'dash', 'rush', 'charge', 'таран'], cost: 2, energy: 15, cd: 3, kind: 'dash', p: { dist: 7, dmg: 0.8 }, tags: ['agile', 'predator', 'brave'], color: 0xffffff, desc: 'Быстрый бросок вперёд, задевает врагов.' },
  { id: 'flight', name: 'Полёт', icon: '🪽', words: ['лета', 'летун', 'полёт', 'полет', 'крыл', 'парит', 'fly', 'flying', 'wing', 'soar'], cost: 3, energy: 20, cd: 3, kind: 'fly', p: { dur: 45 }, tags: ['sky'], color: 0xbfe7ff, desc: 'Настоящий полёт до 45 с: пробел — вверх, C — вниз, Shift — быстрее, атака в полёте — пикирование. Крылья тратят выносливость. Повторное нажатие — приземлиться.' },
  { id: 'swim', name: 'Плавание', icon: '🌊', words: ['плава', 'плыв', 'ныря', 'водоплав', 'swim', 'dive', 'aquat'], cost: 1, energy: 10, cd: 10, kind: 'swim', p: { dur: 10 }, tags: ['water'], color: 0x4fc3ff, desc: 'Ускорение в воде и немного на суше.' },
  { id: 'fire_breath', name: 'Огненное дыхание', icon: '🔥', words: ['огн', 'огон', 'огнедыш', 'пламя', 'пламен', 'жар', 'fire', 'flame', 'burn'], not: ['жарк'], cost: 3, energy: 30, cd: 6, kind: 'cone', p: { range: 7, dmg: 1.6, status: 'burn' }, tags: ['fire', 'predator'], color: 0xff6a1a, desc: 'Конус огня, поджигает врагов.' },
  { id: 'glow', name: 'Свечение', icon: '💡', words: ['свет', 'свеч', 'сия', 'сиян', 'мерца', 'glow', 'shin', 'lumin', 'light', 'лучист', 'неонов', 'neon'], not: ['светляч'], cost: 1, energy: 10, cd: 12, kind: 'aura', p: { dur: 20 }, tags: ['glow', 'night'], color: 0xfff1a8, desc: 'Свет вокруг себя: не страшна темнота, тянутся любопытные.' },
  { id: 'invisibility', name: 'Невидимость', icon: '👻', words: ['невидим', 'прозрачн', 'invisib', 'vanish', 'исчеза'], cost: 3, energy: 30, cd: 12, kind: 'stealth', p: { dur: 6 }, tags: ['shadow', 'shy', 'stealth'], color: 0xaab4ff, desc: 'Ненадолго становится невидимым для врагов.' },
  { id: 'poison', name: 'Яд', icon: '🧪', words: ['яд', 'ядовит', 'отрав', 'poison', 'venom', 'toxic', 'токсич'], cost: 2, energy: 15, cd: 8, kind: 'poison', p: { dur: 8 }, tags: ['poison', 'predator'], color: 0x8cff4a, desc: 'Следующие атаки отравляют.' },
  { id: 'heal', name: 'Лечение', icon: '💚', words: ['лечи', 'лечеб', 'исцел', 'целит', 'целебн', 'heal', 'cure', 'restor', 'лекар'], cost: 2, energy: 30, cd: 10, kind: 'heal', p: { amount: 0.35 }, tags: ['kind', 'magic', 'loyal'], color: 0x5dff9a, desc: 'Восстанавливает здоровье себе и друзьям рядом.' },
  { id: 'ice_breath', name: 'Ледяное дыхание', icon: '❄️', words: ['лёд', 'лед', 'ледян', 'мороз', 'стуж', 'холод', 'ice', 'frost', 'freez', 'снег', 'snow'], not: ['ледн', 'леди'], cost: 3, energy: 25, cd: 6, kind: 'cone', p: { range: 7, dmg: 1.1, status: 'slow' }, tags: ['ice'], color: 0x9fe8ff, desc: 'Конус холода, замедляет врагов.' },
  { id: 'lightning', name: 'Молния', icon: '⚡', words: ['молни', 'электр', 'гром', 'гроз', 'lightning', 'thunder', 'electr', 'shock', 'storm'], not: ['громк', 'громад', 'грозн'], cost: 3, energy: 30, cd: 7, kind: 'projectile', p: { dmg: 2.0, speed: 40, status: 'stun' }, tags: ['magic', 'sky'], color: 0xfff35a, desc: 'Разряд молнии, оглушает цель.' },
  { id: 'roar', name: 'Рык', icon: '📢', words: ['рык', 'рыч', 'рёв', 'рев', 'рева', 'roar', 'howl', 'вой', 'воет', 'growl'], not: ['ревн'], cost: 2, energy: 15, cd: 10, kind: 'aoe', p: { radius: 9, dmg: 0, status: 'fear' }, tags: ['brave', 'angry', 'predator'], color: 0xffd0a0, desc: 'Пугает всех вокруг, они убегают.' },
  { id: 'shield', name: 'Щит', icon: '🛡️', words: ['щит', 'панцир', 'shell', 'shield', 'брон', 'armor', 'armour', 'барьер', 'barrier'], cost: 2, energy: 20, cd: 12, kind: 'buffDef', p: { dur: 6, mult: 0.35 }, tags: ['tough', 'loyal'], color: 0x7fd0ff, desc: 'Сильно снижает урон на несколько секунд.' },
  { id: 'burrow', name: 'Нора', icon: '🕳️', words: ['копа', 'копат', 'нор', 'роет', 'рыть', 'подзем', 'dig', 'burrow', 'tunnel'], not: ['норм'], cost: 2, energy: 20, cd: 10, kind: 'untarget', p: { dur: 3 }, tags: ['shy', 'stealth', 'prey'], color: 0x9a7a5a, desc: 'Зарывается в землю и пропадает из виду.' },
  { id: 'leap', name: 'Прыжок', icon: '🦘', words: ['прыг', 'скач', 'jump', 'leap', 'hop', 'bounc'], cost: 1, energy: 10, cd: 4, kind: 'leap', p: { power: 13 }, tags: ['agile', 'prey', 'playful'], color: 0xffffff, desc: 'Высокий прыжок, удар при приземлении.' },
  { id: 'flash', name: 'Вспышка', icon: '🌟', words: ['вспыш', 'ослеп', 'flash', 'blind', 'dazzl'], cost: 2, energy: 20, cd: 9, kind: 'aoe', p: { radius: 7, dmg: 0.3, status: 'stun' }, tags: ['glow', 'magic', 'shy'], color: 0xffffcc, desc: 'Ослепляет врагов рядом на пару секунд.' },
  { id: 'thorns', name: 'Шипы', icon: '🌵', words: ['колюч', 'шип', 'игл', 'spike', 'spiky', 'thorn', 'needle'], cost: 2, energy: 20, cd: 10, kind: 'thorns', p: { dur: 7 }, tags: ['tough', 'plant'], color: 0x9acd32, desc: 'Тот, кто бьёт существо, сам получает урон.' },
  { id: 'charm', name: 'Очарование', icon: '💖', words: ['очаров', 'обаят', 'обаян', 'чары', 'charm', 'adorab', 'милах', 'гипно', 'hypno'], cost: 2, energy: 25, cd: 15, kind: 'charm', p: { amount: 35 }, tags: ['kind', 'playful', 'magic'], color: 0xff8fd0, desc: 'Сразу сильно поднимает дружбу ближайшего существа.' },
  { id: 'song', name: 'Колыбельная', icon: '🎵', words: ['песн', 'поёт', 'поет', 'пени', 'мелод', 'колыбел', 'sing', 'song', 'melod', 'music', 'музык'], cost: 2, energy: 25, cd: 12, kind: 'aoe', p: { radius: 8, dmg: 0, status: 'sleep' }, tags: ['kind', 'magic'], color: 0xd0b0ff, desc: 'Усыпляет существ вокруг.' },
  { id: 'water_jet', name: 'Водная струя', icon: '💧', words: ['водян', 'вод', 'струя', 'струё', 'брызг', 'water', 'splash', 'гидро', 'hydro'], not: ['водит', 'водо'], cost: 2, energy: 15, cd: 4, kind: 'projectile', p: { dmg: 1.0, speed: 26, status: 'knock' }, tags: ['water'], color: 0x4fc3ff, desc: 'Струя воды, отталкивает врага.' },
  { id: 'vines', name: 'Лианы', icon: '🌿', words: ['лиан', 'лоз', 'корн', 'растени', 'цветоч', 'цвет', 'лист', 'plant', 'vine', 'root', 'flower', 'leaf', 'leaves', 'мох', 'мха', 'moss'], not: ['цветн'], cost: 2, energy: 20, cd: 8, kind: 'aoe', p: { radius: 6, dmg: 0.4, status: 'root' }, tags: ['plant', 'forest'], color: 0x5fd35f, desc: 'Лианы опутывают врагов рядом.' },
  { id: 'quake', name: 'Землетрясение', icon: '🪨', words: ['землетряс', 'земл', 'камн', 'камен', 'скал', 'earth', 'stone', 'rock', 'quake'], cost: 3, energy: 30, cd: 9, kind: 'aoe', p: { radius: 7, dmg: 1.4, status: 'knock' }, tags: ['strong', 'stone'], color: 0xb08a5a, desc: 'Удар по земле, отбрасывает всех вокруг.' },
  { id: 'wind', name: 'Вихрь', icon: '🌪️', words: ['ветр', 'ветер', 'вихр', 'ураган', 'смерч', 'wind', 'gust', 'tornad', 'hurrican', 'воздуш'], cost: 2, energy: 20, cd: 7, kind: 'cone', p: { range: 8, dmg: 0.6, status: 'knock' }, tags: ['sky'], color: 0xdff6ff, desc: 'Порыв ветра отбрасывает врагов.' },
  { id: 'shadow_step', name: 'Шаг тени', icon: '🌑', words: ['тен', 'тён', 'тьм', 'тёмн', 'темн', 'мрак', 'shadow', 'dark', 'night', 'ночн', 'ноч'], not: ['тенн', 'тенд'], cost: 2, energy: 20, cd: 8, kind: 'shadowStep', p: { dist: 7, dur: 2.5 }, tags: ['shadow', 'stealth', 'night'], color: 0x6a4aaa, desc: 'Рывок сквозь тень с короткой скрытностью.' },
  { id: 'bite', name: 'Укус', icon: '🦷', words: ['клык', 'зуб', 'кус', 'укус', 'челюст', 'пасть', 'bite', 'fang', 'teeth', 'tooth', 'jaw'], cost: 1, energy: 10, cd: 3, kind: 'strike', p: { mult: 2.0 }, tags: ['predator', 'angry'], color: 0xffffff, desc: 'Сильный укус в упор.' },
  { id: 'claw', name: 'Когти', icon: '🐾', words: ['когт', 'цара', 'claw', 'scratch', 'talon'], cost: 1, energy: 10, cd: 2.5, kind: 'strike', p: { mult: 1.6, wide: true }, tags: ['predator', 'agile'], color: 0xffffff, desc: 'Широкий удар когтями.' },
  { id: 'regen', name: 'Регенерация', icon: '♻️', words: ['регенер', 'восстан', 'regen', 'возрожд', 'reviv', 'rebirth', 'перерожд'], cost: 2, energy: 25, cd: 15, kind: 'regen', p: { dur: 8, perSec: 0.05 }, tags: ['tough', 'magic', 'fire'], color: 0x7dff7d, desc: 'Постепенно восстанавливает здоровье.' },
  { id: 'stomp', name: 'Топот', icon: '🦶', words: ['топот', 'топа', 'растопт', 'stomp', 'trampl', 'smash', 'круш', 'ломат'], cost: 2, energy: 20, cd: 7, kind: 'aoe', p: { radius: 5, dmg: 1.2, status: 'stun' }, tags: ['strong', 'angry'], color: 0xd9c49a, desc: 'Топает и оглушает врагов рядом.' },
  { id: 'decoy', name: 'Иллюзия', icon: '🎭', words: ['иллюз', 'клон', 'двойник', 'обман', 'мираж', 'decoy', 'clone', 'illusion', 'mirror', 'зеркал'], cost: 2, energy: 25, cd: 14, kind: 'decoy', p: { dur: 6 }, tags: ['shy', 'magic', 'stealth'], color: 0xc0a0ff, desc: 'Оставляет иллюзию-приманку и прячется.' },
  { id: 'wisps', name: 'Огоньки', icon: '🔆', words: ['светляч', 'огонёк', 'огонек', 'огоньк', 'firefl', 'wisp', 'звёзд', 'звезд', 'star', 'искр', 'spark'], cost: 2, energy: 25, cd: 12, kind: 'orbs', p: { dur: 8, dmg: 0.5 }, tags: ['glow', 'magic', 'playful'], color: 0xfff27a, desc: 'Огоньки кружат вокруг и жалят врагов.' },
  { id: 'time_slow', name: 'Замедление времени', icon: '⏳', words: ['время', 'времен', 'хронос', 'time', 'chrono', 'замедл'], cost: 3, energy: 35, cd: 16, kind: 'aoe', p: { radius: 14, dmg: 0, status: 'slow', dur: 5 }, tags: ['magic'], color: 0xaaccff, desc: 'Всё вокруг замедляется.' },
  { id: 'smoke', name: 'Дымовая завеса', icon: '🌫️', words: ['дым', 'туман', 'чернил', 'smoke', 'fog', 'mist', 'ink'], cost: 2, energy: 20, cd: 12, kind: 'smoke', p: { dur: 5, radius: 6 }, tags: ['shy', 'stealth', 'water'], color: 0x9aa0b0, desc: 'Облако дыма: враги теряют существо из виду.' },
  { id: 'web', name: 'Паутина', icon: '🕸️', words: ['паутин', 'паучь', 'web', 'cobweb', 'сеть', 'сетью'], cost: 2, energy: 15, cd: 6, kind: 'projectile', p: { dmg: 0.4, speed: 22, status: 'root' }, tags: ['poison', 'stealth'], color: 0xe8e8f0, desc: 'Липкий комок паутины опутывает цель.' },
  { id: 'sonic', name: 'Ультразвук', icon: '🔊', words: ['ультразвук', 'эхолок', 'визг', 'писк', 'echo', 'sonic', 'screech', 'shriek'], cost: 2, energy: 20, cd: 7, kind: 'cone', p: { range: 9, dmg: 0.5, status: 'stun' }, tags: ['night', 'sky'], color: 0xc8b8ff, desc: 'Волна звука оглушает врагов впереди.' },
  { id: 'drain', name: 'Вампиризм', icon: '🩸', words: ['вампир', 'кровос', 'высас', 'vampir', 'lifesteal', 'drain', 'leech', 'пиявк'], cost: 2, energy: 15, cd: 5, kind: 'drain', p: { mult: 1.5, heal: 0.6 }, tags: ['shadow', 'night', 'predator'], color: 0xc0306a, desc: 'Сильный удар, половина урона лечит существо.' },
  { id: 'beam', name: 'Луч', icon: '🔦', words: ['луч', 'лазер', 'beam', 'laser', 'ray'], not: ['лучш', 'лучист', 'лучик'], cost: 3, energy: 30, cd: 7, kind: 'beam', p: { range: 16, dmg: 1.8 }, tags: ['magic', 'glow'], color: 0xfff4c0, desc: 'Прямой луч света бьёт всех на линии.' },
  { id: 'meteor', name: 'Метеор', icon: '☄️', words: ['метеор', 'комет', 'звездопад', 'meteor', 'comet', 'starfall'], cost: 3, energy: 35, cd: 10, kind: 'meteor', p: { radius: 4, dmg: 2.2, status: 'burn', delay: 0.8 }, tags: ['fire', 'magic', 'sky'], color: 0xff9a3a, desc: 'С неба падает метеор и поджигает врагов.' },
  { id: 'latch', name: 'Хватка', icon: '🐊', words: ['вцеп', 'хватк', 'впива', 'бульдог', 'latch', 'clamp', 'grip'], cost: 2, energy: 15, cd: 8, kind: 'latch', p: { dur: 7, dmg: 0.35 }, tags: ['predator', 'angry', 'strong'], color: 0xffffff, desc: 'Вцепляется во врага и висит на нём, нанося урон. Жертва может вырваться.' },
  { id: 'grab', name: 'Схватить', icon: '🦅', words: ['хвата', 'схват', 'таска', 'тащит', 'уноси', 'уносит', 'grab', 'carry', 'snatch', 'drag'], cost: 2, energy: 15, cd: 6, kind: 'grab', p: {}, tags: ['predator', 'strong', 'sky'], color: 0xffffff, desc: 'Хватает мелкое существо и уносит (ещё раз — бросить), крупное или тушу — тащит.' },
  { id: 'spin', name: 'Вихревой удар', icon: '🌀', words: ['хлест', 'хлещ', 'вертуш', 'кружит', 'юла', 'whip', 'spin', 'twirl'], cost: 2, energy: 15, cd: 5, kind: 'spin', p: { radius: 3.5, dmg: 1.1 }, tags: ['agile', 'playful', 'predator'], color: 0xffffff, desc: 'Крутится на месте и бьёт всех вокруг хвостом и лапами.' },
];
G.ABILITY_BY_ID = {};
G.ABILITIES.forEach(a => { G.ABILITY_BY_ID[a.id] = a; });

// Связь вида/материала с базовыми способностями (если в описании нет ни одной).
G.SPECIES_DEFAULT_ABILITY = {
  fox: 'dash', wolf: 'bite', dog: 'bite', cat: 'claw', lynx: 'claw', bear: 'stomp', rabbit: 'leap', deer: 'dash',
  unicorn: 'heal', dragon: 'fire_breath', lizard: 'dash', turtle: 'shield', hedgehog: 'thorns', mouse: 'burrow', frog: 'leap',
  owl: 'flight', bird: 'flight', phoenix: 'regen', snake: 'poison', worm: 'burrow', fish: 'swim', beetle: 'shield',
  spider: 'poison', butterfly: 'flight', monkey: 'leap', golem: 'quake', gnome: 'wisps', bat: 'flight', octopus: 'smoke',
};
G.MATERIAL_ABILITY = { glow: 'glow', fire: 'fire_breath', ice: 'ice_breath', shadow: 'shadow_step', crystal: 'flash', stone: 'quake', slime: 'regen' };

// ---------- Фильтр недопустимого ----------
// Мир сказочный и без жестокости. Слово заменяется на ближайшее допустимое.
G.BANNED = [
  { words: ['кровожадн'], repl: 'голодный' },
  { words: ['кровав', 'окровавлен'], repl: 'багровый' },
  { words: ['кров', 'blood', 'bloody'], not: ['кровл', 'кроват'], repl: 'сок ягод' },
  { words: ['убийц', 'убивающ', 'убива', 'убий', 'убьёт', 'убьет', 'killer', 'kill', 'murder', 'slay'], repl: 'охотник' },
  { words: ['расчлен', 'кишк', 'потрош', 'gore', 'gut', 'dismember', 'мясник', 'butcher'], repl: 'сердитый' },
  { words: ['пытк', 'пытает', 'torture'], repl: 'щекотка' },
  { words: ['трупн', 'труп', 'corpse', 'мертвец', 'мёртв', 'мертв', 'dead'], repl: 'сонный' },
  { words: ['оружи', 'пистолет', 'автомат', 'бомб', 'взрывчат', 'gun', 'rifle', 'bomb', 'weapon'], repl: 'громкий' },
  { words: ['наркот', 'наркоман', 'drug', 'cocain', 'кокаин', 'героин', 'heroin', 'алкогол', 'пьян', 'drunk', 'beer', 'пив', 'водк', 'vodka', 'сигарет', 'cigar'], not: ['пивн'], repl: 'сонный' },
  { words: ['секс', 'sex', 'голый', 'голая', 'naked', 'nude', 'эрот', 'erot', 'порн', 'porn'], repl: 'весёлый' },
  { words: ['нацист', 'nazi', 'фашист', 'fascist', 'террор', 'terror', 'свастик', 'swastik'], repl: 'строгий' },
  { words: ['сатан', 'satan', 'дьявол', 'devil', 'демон', 'demon', 'ад', 'hell'], not: ['адск'], repl: 'озорной' },
  { words: ['адск'], repl: 'жаркий' },
  { words: ['ненавид', 'hate', 'hatred'], repl: 'недолюбливающий' },
];

// ---------- Случайные описания диких существ ----------
G.WILD_PARTS = {
  trait: ['застенчивая', 'смелая', 'злая', 'любопытная', 'игривая', 'добрая', 'ленивая', 'хитрая', 'гордая', 'верная', 'одинокая', 'голодная', 'спокойная', 'пугливая', 'свирепая', 'весёлая'],
  look: ['светящаяся', 'огненная', 'ледяная', 'кристальная', 'пушистая', 'чешуйчатая', 'теневая', 'каменная', 'радужная', 'синяя', 'розовая', 'золотая', 'зелёная', 'фиолетовая', 'серебристая', 'рыжая', 'белая', 'чёрная', 'маленькая', 'огромная'],
  species: ['лиса', 'волк', 'кошка', 'медведь', 'кролик', 'олень', 'единорог', 'дракон', 'ящерица', 'черепаха', 'ёжик', 'мышь', 'лягушка', 'сова', 'птица', 'змея', 'гусеница', 'рыба', 'жук', 'паук', 'бабочка', 'обезьянка', 'голем', 'гном', 'летучая мышь', 'осьминог', 'рысь', 'феникс'],
  ability: ['умеет телепортироваться', 'дышит огнём', 'летает', 'плавает', 'светится в темноте', 'становится невидимой', 'плюётся ядом', 'лечит друзей', 'дышит льдом', 'бьёт молнией', 'громко рычит', 'прячется под панцирем', 'роет норы', 'высоко прыгает', 'ослепляет вспышкой', 'покрыта шипами', 'очаровывает взглядом', 'поёт колыбельные', 'стреляет водой', 'выпускает лианы', 'устраивает землетрясение', 'вызывает вихрь', 'ходит сквозь тени', 'больно кусается', 'царапается когтями', 'быстро восстанавливается', 'топает так, что трясётся земля', 'создаёт иллюзии', 'зовёт светлячков', 'замедляет время', 'пускает дым', 'делает рывок', 'вцепляется в добычу', 'хватает и уносит добычу'],
};
