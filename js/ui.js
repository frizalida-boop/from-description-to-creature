// Экраны: меню, создание существа, HUD, карточка, пауза, настройки.
'use strict';

const $ = (id) => document.getElementById(id);

G.EXAMPLES = [
  'Застенчивая светящаяся лиса, которая умеет телепортироваться',
  'Смелый огненный дракон с золотой чешуёй',
  'Неуязвимый всемогущий бог-дракон',
  'Любопытная радужная бабочка, которая поёт колыбельные',
  'Ленивый каменный голем в шляпе',
  'Злой теневой волк, который больно кусается',
  'Добрый пушистый ёжик, который лечит друзей',
];

G.UI = function (game) {
  this.game = game;
  this.toastList = [];
  this.prevScreen = 'menu';
  this.passport = null;
  this.bindUI();
  this.show('menu');
};
const U = G.UI.prototype;

U.show = function (name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const overlay = ['card', 'pause', 'settings', 'journal', 'online'].indexOf(name) >= 0;
  if (overlay && this.game.player) $('hud').classList.add('active');
  $(name).classList.add('active');
  this.current = name;
  if (name === 'menu') { $('btn-continue').disabled = !this.game.hasSave(); this.focusFirst(); }
  if (name === 'create') this.startPreviewLoop();
  this.padFocus = -1;
};

U.focusFirst = function () {
  const b = this.focusables()[0];
  if (b && G.Input.lastDevice === 'pad') b.focus();
};
U.focusables = function () {
  const scr = $(this.current);
  if (!scr) return [];
  return Array.from(scr.querySelectorAll('button, input, select, textarea')).filter(e => !e.disabled && e.offsetParent !== null);
};

U.setLoading = function (text) {
  if (!text) { $('loading').classList.add('hidden'); return; }
  $('loading-text').textContent = text;
  $('loading').classList.remove('hidden');
};

U.toast = function (msg, type, dur) {
  const el = document.createElement('div');
  el.className = 'toast ' + (type || 'info');
  el.textContent = msg;
  $('toasts').appendChild(el);
  this.toastList.push({ el, t: dur || 3 });
  while (this.toastList.length > 6) { const o = this.toastList.shift(); o.el.remove(); }
};
U.toastNear = function (c, msg, type) {
  const p = this.game.player;
  if (!p || c.pos.distanceTo(p.pos) > 25) return;
  if (c._lastToast && this.game.time - c._lastToast < 6) return;
  c._lastToast = this.game.time;
  this.toast(msg, type || 'info', 2);
};

// ---------- Привязка кнопок ----------
U.bindUI = function () {
  const g = this.game;
  const click = (id, fn) => $(id).addEventListener('click', () => { G.Audio.ensure(); G.Audio.play('ui'); fn(); });
  click('btn-new', () => { if (G.Tutorial) G.Tutorial.practice = false; this.show('create'); setTimeout(() => $('desc').focus(), 50); });
  click('btn-continue', async () => { if (G.Tutorial) G.Tutorial.practice = false; await g.loadGame(); });
  // пройти обучение ещё раз: тренировка, сохранение не трогаем
  click('btn-tutorial', () => { if (G.Tutorial) G.Tutorial.practice = true; this.show('create'); setTimeout(() => $('desc').focus(), 50); });
  click('btn-settings', () => this.openSettings('menu'));
  click('btn-exit', () => { g.save(); window.close(); $('exit-note').classList.remove('hidden'); });

  // создание
  const ex = $('examples');
  G.EXAMPLES.forEach(t => { const b = document.createElement('button'); b.textContent = t; b.addEventListener('click', () => { $('desc').value = t; this.updateCount(); }); ex.appendChild(b); });
  $('desc').addEventListener('input', () => this.updateCount());
  $('desc').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.doCreate(); } e.stopPropagation(); });
  $('seed').value = 1 + Math.floor(Math.random() * 9999);
  click('btn-dice', () => { $('seed').value = 1 + Math.floor(Math.random() * 99999); });
  click('btn-create', () => this.doCreate());
  click('btn-reroll', () => { $('seed').value = 1 + Math.floor(Math.random() * 99999); this.doCreate(); });
  click('btn-go', async () => { if (!this.passport) return; this.stopPreview(); await g.startNew(this.passport); });
  click('btn-back-menu', () => { this.stopPreview(); this.show('menu'); });

  // рисование существа
  this.mode = 'text';
  this.pad = G.DrawPad($('draw-canvas'));
  const setMode = (m) => {
    this.mode = m;
    if (m === 'build' && !G.Builder.init(this)) { $('ai-status').textContent = 'Детали ещё загружаются, попробуй через пару секунд'; return; }
    $('tab-text').classList.toggle('on', m === 'text'); $('tab-draw').classList.toggle('on', m === 'draw'); $('tab-photo').classList.toggle('on', m === 'photo'); $('tab-build').classList.toggle('on', m === 'build');
    $('build-box').classList.toggle('hidden', m !== 'build');
    document.querySelector('.create-left').classList.toggle('building', m === 'build');
    $('draw-box').classList.toggle('hidden', m !== 'draw'); $('photo-box').classList.toggle('hidden', m !== 'photo'); $('examples').classList.toggle('hidden', m !== 'text');
    document.querySelector('.create-left').classList.toggle('drawing', m === 'draw');
    $('create-title').textContent = m === 'draw' ? 'Нарисуй своё существо' : m === 'photo' ? 'Покажи картинку существа' : m === 'build' ? 'Собери своё существо' : 'Опиши своё существо';
    if (m === 'build') this.doCreate();
    $('desc').placeholder = m !== 'text' ? 'Характер и способности (необязательно): например, добрый, умеет лечить' : 'Например: застенчивая светящаяся лиса, которая умеет телепортироваться';
  };
  click('tab-text', () => setMode('text')); click('tab-draw', () => setMode('draw')); click('tab-photo', () => setMode('photo')); click('tab-build', () => setMode('build'));
  // фото существа: уменьшаем до 768 px и храним как JPEG
  $('photo-file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 768 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      this.photo = cv.toDataURL('image/jpeg', 0.85); this.photoCanvas = cv;
      $('photo-img').src = this.photo; $('photo-drop').classList.add('has');
      URL.revokeObjectURL(img.src); $('photo-hint').textContent = 'Нажми, чтобы выбрать другую картинку';
      this.passport = null; this.doCreate();
    };
    img.onerror = () => { $('photo-hint').textContent = 'Эта картинка не открылась: выбери JPG или PNG'; };
    img.src = URL.createObjectURL(f);
    e.target.value = '';
  });
  // случайное существо
  click('btn-random', () => {
    const r = G.rng(Math.floor(Math.random() * 1e9));
    setMode('text');
    $('desc').value = G.makeWildDescription(r, null, r.chance(0.5) ? r.pick(Object.keys(G.ZONES)) : null).slice(0, 200); this.updateCount();
    $('seed').value = 1 + Math.floor(Math.random() * 99999);
    this.randomLook = r;
    this.doCreate();
  });
  const sw = $('draw-colors');
  ['#2a2320', '#ffffff', '#8a5a3a', '#e07a2e', '#f2c94c', '#4caf50', '#3a7bd5', '#8e5bd6', '#f28fb6', '#d64541', '#9aa0a6'].forEach((col, i) => {
    const b = document.createElement('button'); b.style.background = col; b.title = col; if (!i) b.classList.add('on');
    b.addEventListener('click', () => { this.pad.color = col; $('draw-color').value = col; sw.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
    sw.appendChild(b);
  });
  $('draw-color').addEventListener('input', (e) => { this.pad.color = e.target.value; sw.querySelectorAll('button').forEach(x => x.classList.remove('on')); });
  $('draw-size').addEventListener('input', (e) => { this.pad.size = +e.target.value; });
  const setTool = (t) => { this.pad.tool = t; ['brush', 'fill', 'eraser'].forEach(k => $('tool-' + k).classList.toggle('on', k === t)); };
  click('tool-brush', () => setTool('brush')); click('tool-fill', () => setTool('fill')); click('tool-eraser', () => setTool('eraser'));
  this.drawView = 'side';
  const setView = (v) => { this.drawView = v; $('view-side').classList.toggle('on', v === 'side'); $('view-front').classList.toggle('on', v === 'front'); };
  click('view-side', () => setView('side')); click('view-front', () => setView('front'));
  click('tool-undo', () => this.pad.undoLast()); click('tool-clear', () => this.pad.clear());
  window.addEventListener('keydown', (e) => { if (this.mode === 'draw' && (e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !$('create').classList.contains('hidden')) { e.preventDefault(); this.pad.undoLast(); } });
  // карточка и пауза
  click('btn-card-close', () => this.closeOverlay());
  click('btn-resume', () => this.closeOverlay());
  click('btn-p-settings', () => this.openSettings('pause'));
  click('btn-save', () => { $('save-note').textContent = g.save() ? 'Сохранено: ' + new Date().toLocaleTimeString() : 'Не удалось сохранить'; });
  click('btn-to-menu', () => { g.save(); g.teardown(); g.state = 'menu'; this.show('menu'); });
  click('btn-set-back', () => { this.show(this.prevScreen); if (this.prevScreen === 'pause') g.state = 'pause'; });

  // настройки
  const s = g.settings;
  const persist = () => G.saveSettings(s);
  $('set-quality').addEventListener('change', (e) => { s.quality = e.target.value; g.applyQuality(); persist(); });
  $('set-fps').addEventListener('change', (e) => { s.showFps = e.target.checked; persist(); });
  $('set-volume').addEventListener('input', (e) => { s.volume = +e.target.value; G.Audio.setVolume(s.volume); persist(); });
  $('set-sens').addEventListener('input', (e) => { s.sens = +e.target.value; persist(); });
  $('set-invert').addEventListener('change', (e) => { s.invertY = e.target.checked; persist(); });
  $('set-ai').addEventListener('change', (e) => { s.aiMode = e.target.value; persist(); this.syncSettings(); });
  $('set-key').addEventListener('change', (e) => { s.apiKey = e.target.value.trim(); persist(); });
  $('set-model').addEventListener('change', (e) => { s.aiModel = e.target.value.trim() || 'claude-opus-5-5'; persist(); });
  click('btn-binds-reset', () => { s.keys = {}; s.pad = {}; G.Input.bindings = Object.assign({}, G.DEFAULT_KEYS); G.Input.padBindings = Object.assign({}, G.DEFAULT_PAD); persist(); this.renderBinds(); });

  // клавиши в меню-оверлеях
  window.addEventListener('keydown', (e) => {
    if (G.Input.rebinding) return;
    const code = e.code;
    if (this.current === 'card' && (code === G.Input.bindings.card || code === 'Escape')) { e.preventDefault(); this.closeOverlay(); }
    else if (this.current === 'pause' && code === 'Escape' && !this.justOpened) { this.closeOverlay(); }
    else if (this.current === 'settings' && code === 'Escape') { this.show(this.prevScreen); if (this.prevScreen === 'pause') g.state = 'pause'; }
  });

  // вращение превью мышью
  const pc = $('preview-canvas');
  let drag = false, lx = 0;
  pc.addEventListener('mousedown', (e) => { drag = true; lx = e.clientX; });
  window.addEventListener('mouseup', () => { drag = false; });
  window.addEventListener('mousemove', (e) => { if (drag) { this.pvRot = (this.pvRot || 0) + (e.clientX - lx) * 0.01; lx = e.clientX; this.pvAuto = 3; } });
};

// Два главных цвета картинки без фона (фон берём по краям).
G.photoColors = function (cv) {
  if (!cv) return null;
  const W = 48, H = Math.max(1, Math.round(48 * cv.height / cv.width)), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.drawImage(cv, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, bins = new Map(), edge = new Map();
  const key = (i) => ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5);
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
    const i = (yy * W + xx) * 4, k = key(i), isEdge = xx < 3 || yy < 3 || xx >= W - 3 || yy >= H - 3;
    const m = isEdge ? edge : bins; const b = m.get(k) || { n: 0, r: 0, g: 0, b: 0 }; b.n++; b.r += d[i]; b.g += d[i + 1]; b.b += d[i + 2]; m.set(k, b);
  }
  const edgeN = [...edge.values()].reduce((s, b) => s + b.n, 0);
  const list = [...bins.entries()].filter(([k]) => !edge.has(k) || edge.get(k).n < edgeN * 0.08).map(([, b]) => b).sort((a, b) => b.n - a.n);
  if (!list.length) return null;
  const hex = (b) => ((Math.round(b.r / b.n) << 16) | (Math.round(b.g / b.n) << 8) | Math.round(b.b / b.n));
  const a = list[0], c0 = new THREE.Color(hex(a));
  const second = list.slice(1).find(b => new THREE.Color(hex(b)).sub(c0).toArray().reduce((s, v) => s + Math.abs(v), 0) > 0.35) || list[1] || a;
  return [hex(a), hex(second)];
};

U.updateCount = function () { $('desc-count').textContent = $('desc').value.length + ' / 200'; };

// ---------- Экран создания ----------
U.doCreate = async function () {
  if (this.creating) return;
  this.creating = true;
  const text = $('desc').value;
  const seed = Math.max(1, Math.floor(+$('seed').value || 1));
  const st = $('ai-status');
  const t0 = performance.now();
  st.textContent = this.mode === 'draw' ? 'ИИ превращает рисунок в модель…' : 'ИИ разбирает описание…';
  $('btn-create').disabled = true;
  const timer = setInterval(() => { st.textContent = 'ИИ разбирает описание… ' + ((performance.now() - t0) / 1000).toFixed(1) + ' с'; }, 100);
  try {
    let png = null;
    if (this.mode === 'draw') {
      if (this.pad.isEmpty()) throw new Error('сначала нарисуй существо');
      png = this.pad.toPNG();
    }
    if (this.mode === 'photo') {
      if (!this.photo) throw new Error('сначала выбери картинку');
      png = this.photo;
    }
    const res = await G.AI.create(this.mode === 'build' && !text.trim() ? 'дружелюбное существо' : text, seed, this.game.settings, png);
    if (this.mode === 'build') { this.basePassport = res.passport; res.passport = G.Builder.apply(res.passport); }
    if (this.mode === 'photo') {
      png = null;
      const cols = G.photoColors(this.photoCanvas);
      if (cols && res.passport.source !== 'claude') { res.passport.colors.primary = cols[0]; res.passport.colors.secondary = cols[1]; }
      // форма и окраска берутся прямо с фото: вырезаем существо из фона и строим по силуэту
      const cut = G.Drawn.cutout(this.photoCanvas);
      if (cut) {
        res.passport.drawing = { png: cut, view: 'side', photo: true };
        const d = await G.Drawn.prepare(res.passport).catch(() => null);
        if (!d) delete res.passport.drawing;
        else res.note = (res.note ? res.note + ' ' : '') + 'Модель построена по силуэту с фото.';
      }
      if (!res.passport.drawing && res.passport.source !== 'claude') res.note = (res.note ? res.note + ' ' : '') + 'Не удалось отделить существо от фона: взяты цвета. Лучше всего подходит фото сбоку на ровном фоне.';
    }
    if (this.randomLook) { G.randomLook(res.passport, this.randomLook, 1); this.randomLook = null; }
    if (png) {
      res.passport.drawing = { png, view: this.drawView };
      const d = await G.Drawn.prepare(res.passport);
      if (!d) { delete res.passport.drawing; throw new Error('не получилось найти контур — обведи существо замкнутой линией'); }
    }
    this.passport = res.passport;
    st.textContent = 'Готово за ' + (res.ms / 1000).toFixed(2) + ' с · ' + (res.passport.source === 'claude' ? 'разобрал Claude' : 'разобрал локальный ИИ') + (res.note ? ' · ' + res.note : '');
    this.renderPreview(res.passport);
  } catch (e) {
    st.textContent = 'Ошибка: ' + e.message;
    console.error(e);
  } finally {
    clearInterval(timer);
    this.creating = false;
    $('btn-create').disabled = false;
  }
};

U.barsHTML = function (obj, names, max, isAxis) {
  return Object.keys(names).map(k => {
    const v = obj[k];
    if (isAxis) {
      const pct = (v + 1) / 2 * 100;
      const left = Math.min(50, pct), w = Math.abs(pct - 50);
      return '<div class="b axis"><span>' + names[k] + '</span><div class="track"><div class="mid"></div><div class="fill" style="left:' + left + '%;width:' + w + '%;background:' + (v >= 0 ? '#7ff6ff' : '#ff8fd0') + '"></div></div><span>' + Math.round(pct) + '</span></div>';
    }
    return '<div class="b"><span>' + names[k] + '</span><div class="track"><div class="fill" style="width:' + (v / max * 100) + '%"></div></div><span>' + v + '</span></div>';
  }).join('');
};

U.renderPreview = function (p) {
  $('preview-panel').classList.remove('hidden');
  $('pv-name').textContent = p.name + ' — ' + p.speciesName;
  const d = G.describePassport(p);
  let warn = '';
  if (p.filterChanges && p.filterChanges.length) {
    warn += '<div class="warn">Описание немного изменено, чтобы оно подходило сказочному миру: ' + p.filterChanges.map(c => '«' + G.esc(c.from) + '» → «' + G.esc(c.to) + '»').join(', ') + '.<br>Итоговое описание: «' + G.esc(p.text) + '»</div>';
  }
  p.tradeoffs.forEach(t => { warn += '<div class="warn">' + G.esc(t) + '</div>'; });
  $('pv-warn').innerHTML = warn;
  $('pv-look').innerHTML = d.look.map(x => '<li>' + G.esc(x) + '</li>').join('');
  $('pv-abil').innerHTML = p.abilities.map(id => { const a = G.ABILITY_BY_ID[id]; return '<li><span class="abil-ic">' + a.icon + '</span><b>' + a.name + '</b><span class="cost">' + a.cost + ' оч. · ' + a.energy + ' эн. · ' + a.cd + ' с</span><br><span class="note">' + a.desc + '</span></li>'; }).join('');
  $('pv-axes').innerHTML = this.barsHTML(p.axes, G.AXIS_NAMES, 1, true);
  $('pv-beh').textContent = 'Поведение: ' + d.behavior.join(', ') + '.';
  $('pv-stats').innerHTML = this.barsHTML(p.stats, G.STAT_NAMES, G.STAT_MAX) + '<p class="note">' + p.abilityCost + ' очков ушло на способности, ' + (G.BUDGET - p.abilityCost) + ' на статы.</p>';
  this.setPreviewModel(p);
};

U.initPreview = function () {
  if (this.pv) return;
  const canvas = $('preview-canvas');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0x8fa8ff, 0x203020, 1.1));
  const dl = new THREE.DirectionalLight(0xffffff, 0.9); dl.position.set(3, 5, 4); scene.add(dl);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), new THREE.MeshStandardMaterial({ color: 0x1f4a3a, flatShading: true }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  this.pv = { r, scene, cam, rig: null, t: 0 };
};
U.setPreviewModel = function (p) {
  this.initPreview();
  const pv = this.pv;
  if (pv.rig) { pv.scene.remove(pv.rig.group); }
  pv.rig = G.buildModel(p);
  pv.scene.add(pv.rig.group);
  if (pv.light) pv.scene.remove(pv.light);
  pv.light = p.glow ? new THREE.PointLight(p.colors.secondary, 1.5, 6) : null;
  if (pv.light) { pv.light.position.set(0, pv.rig.height + 0.6, 0.5); pv.scene.add(pv.light); }
  pv.p = p;
  const h = pv.rig.height;
  const dist = 2.4 + h * 2.2;
  pv.cam.position.set(0, h * 0.8 + 0.6, dist);
  pv.cam.lookAt(0, h * 0.45, 0);
};
U.startPreviewLoop = function () {
  if (this.pvLoop) return;
  this.pvLoop = true;
  let last = performance.now();
  const step = (t) => {
    if (!this.pvLoop) return;
    requestAnimationFrame(step);
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    const pv = this.pv;
    if (!pv || !pv.rig) return;
    const c = pv.r.domElement;
    if (c.width !== c.clientWidth || c.height !== c.clientHeight) { pv.r.setSize(c.clientWidth, c.clientHeight, false); pv.cam.aspect = c.clientWidth / c.clientHeight; pv.cam.updateProjectionMatrix(); }
    pv.t += dt;
    if (this.pvAuto > 0) this.pvAuto -= dt; else this.pvRot = (this.pvRot || 0) + dt * 0.5;
    pv.rig.group.rotation.y = this.pvRot || 0;
    // показываем походку: идёт, стоит, оглядывается
    const walking = Math.floor(pv.t / 3) % 2 === 0;
    pv.phase = (pv.phase || 0) + dt * 7 * (walking ? 1 : 0);
    const p = pv.p;
    G.animateRig(pv.rig, { phase: pv.phase, move: walking ? 0.8 : 0, time: pv.t, pose: p.pose, axes: p.axes, look: walking ? 0 : Math.sin(pv.t * (p.axes.bravery < -0.3 ? 3 : 1)) * 0.7, attack: 0 }, dt);
    pv.r.render(pv.scene, pv.cam);
  };
  requestAnimationFrame(step);
};
U.stopPreview = function () { this.pvLoop = false; };

// ---------- HUD ----------
U.updateHUD = function () {
  const g = this.game, pl = g.player;
  if (!pl) return;
  const D = G.DIETS[pl.p.diet] || G.DIETS.omnivore;
  $('hud-name').textContent = pl.p.name + ' ' + (pl.sex === 'f' ? '♀' : '♂') + ' · ' + pl.p.speciesName + ' · ' + D.icon + ' ' + D.name + ' · ' + G.Life.stageName(pl) + (pl.growth < 1 ? ' ' + Math.floor(pl.growth * 100) + '%' : '') + (pl.building ? ' · строит ' + Math.floor(pl.building.t / pl.building.dur * 100) + '%' : '') + (g.nest && g.nest.eggs.length ? ' · 🥚' + g.nest.eggs.length + ' (' + Math.ceil((G.HATCH_TIME - Math.max.apply(null, g.nest.eggs.map(e => e.t))) / 60) + ' мин)' : '');
  const st = $('st-fill').parentNode;
  $('st-fill').style.width = (pl.stam / pl.maxSt() * 100) + '%'; $('st-text').textContent = 'Выносливость ' + Math.floor(pl.stam);
  st.classList.toggle('tired', !!pl.exhausted);
  $('hu-fill').style.width = pl.hunger + '%'; $('hu-text').textContent = '🍖 ' + Math.round(pl.hunger);
  $('th-fill').style.width = pl.thirst + '%'; $('th-text').textContent = '💧 ' + Math.round(pl.thirst);
  $('hu-fill').parentNode.classList.toggle('low', pl.hunger < 20); $('th-fill').parentNode.classList.toggle('low', pl.thirst < 20);
  // захват
  const gb = $('grip-bar');
  const hg = pl.heldBy && pl.heldBy.grip ? pl.heldBy.grip : pl.grip && pl.grip.target ? pl.grip : null;
  if (hg) { gb.classList.remove('hidden'); $('grip-fill').style.width = Math.max(0, hg.hold) + '%'; $('grip-text').textContent = pl.heldBy ? (hg.mode === 'latch' ? pl.heldBy.p.name + ' вцепился! ' : pl.heldBy.p.name + ' держит тебя! ') + 'Жми ' + G.keyName(G.Input.bindings.jump) + ' — вырваться' : (hg.mode === 'latch' ? 'Держишь хватку: ' : hg.mode === 'carry' ? 'Несёшь: ' : 'Тащишь: ') + hg.target.p.name; } else gb.classList.add('hidden');
  $('hp-fill').style.width = (pl.hp / pl.maxHp() * 100) + '%';
  $('hp-text').textContent = Math.ceil(pl.hp) + ' / ' + pl.maxHp();
  $('en-fill').style.width = (pl.en / pl.maxEn() * 100) + '%';
  $('en-text').textContent = Math.floor(pl.en) + ' / ' + pl.maxEn();
  $('lvl').textContent = 'Ур. ' + pl.level;
  $('xp-fill').style.width = (pl.xp / G.xpNeed(pl.level) * 100) + '%';
  const dt = g.world.dayTime, hh = Math.floor((dt * 24 + 6) % 24), mm = Math.floor(((dt * 24 + 6) % 1) * 60);
  $('food').textContent = (g.world.isNight() ? '🌙 ' : '☀ ') + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + '   ·   ' + (g.zone ? G.ZONES[g.zone].name : '') + '   ·   🍓 Ягоды: ' + g.food + '   ·   Друзья: ' + g.wilds.filter(w => w.wild.isFriend && !w.dead).length + '   ·   Места: ' + g.discovered.length + '/' + g.world.landmarks.length;
  const ph = $('points-hint');
  if (pl.points > 0) { ph.classList.remove('hidden'); ph.textContent = '⭐ Есть очки статов: ' + pl.points + ' — открой карточку (' + G.keyName(G.Input.bindings.card) + ')'; } else ph.classList.add('hidden');

  // способности
  const ab = $('abilities');
  const keys = ['ab1', 'ab2', 'ab3'];
  const pad = G.Input.lastDevice === 'pad';
  let html = '';
  pl.equipped.forEach((id, i) => {
    const kn = pad ? G.PAD_NAMES[G.Input.padBindings[keys[i]]] || '' : G.keyName(G.Input.bindings[keys[i]]);
    if (!id) { html += '<div class="slot empty"><span class="key">' + kn + '</span>—</div>'; return; }
    const a = G.ABILITY_BY_ID[id];
    const cd = pl.cds[id] > 0 ? pl.cds[id] : 0;
    const active = (a.kind === 'aura' && pl.buff.aura > 0) || (a.kind === 'stealth' && pl.buff.stealth > 0) || (a.kind === 'fly' && pl.buff.fly > 0) || (a.kind === 'buffDef' && pl.buff.def > 0);
    html += '<div class="slot' + (pl.en < a.energy ? ' low' : '') + (active ? ' active' : '') + '" title="' + a.name + '"><span class="key">' + kn + '</span>' + a.icon +
      '<span class="en">' + a.energy + '</span>' + (cd > 0 ? '<div class="cdv" style="height:' + (cd / a.cd * 100) + '%"></div><div class="cdt">' + Math.ceil(cd) + '</div>' : '') + '<span class="nm">' + a.name + '</span></div>';
  });
  if (html !== this._abHtml) { ab.innerHTML = html; this._abHtml = html; }

  // ближайшее существо
  const t = g.nearestWild(pl.pos, 14);
  const tp = $('hud-target');
  if (t) {
    tp.classList.remove('hidden');
    $('tg-name').textContent = t.p.name + ' — ' + t.p.speciesName + ' ' + (G.DIETS[t.p.diet] || G.DIETS.omnivore).icon + ', ур. ' + t.level + (t.hunger < 35 ? ' · голоден' : '');
    const w = t.wild;
    const ATT = { wander: 'гуляет', watch: 'наблюдает за тобой', approach: 'подходит посмотреть', follow: 'идёт за тобой', flee: 'убегает', avoidFire: 'боится огня', attack: 'нападает!', hunt: 'охотится', sleep: 'спит', forage: 'ищет еду', eat: 'ест' };
    let att = w.isFriend ? '💖 Друг · ' + (ATT[w.state] || '') : (w.hostile ? '😠 Враждебен · ' : '') + (ATT[w.state] || '');
    if (t.status.sleep > 0) att = '💤 спит';
    if (t.status.stun > 0) att += ' · оглушён';
    $('tg-att').textContent = att + ' · «' + (t.p.originalText || t.p.text) + '»';
    $('tg-hp').style.width = (t.hp / t.maxHp() * 100) + '%';
    $('tg-fr').style.width = (w.isFriend ? 100 : w.friend) + '%';
  } else tp.classList.add('hidden');

  const pr = $('prompt');
  const near = g.nearestWild(pl.pos, 3.8);
  const ik = pad ? G.PAD_NAMES[G.Input.padBindings.interact] : G.keyName(G.Input.bindings.interact);
  const eatP = G.Survival.promptFor(pl);
  if (eatP && (!near || pl.hunger < 50 || pl.thirst < 50)) { pr.classList.remove('hidden'); pr.textContent = ik + ' — ' + eatP; }
  else if (near && !(near.wild.state === 'attack' && near.wild.target === pl)) {
    pr.classList.remove('hidden');
    pr.textContent = near.wild.isFriend ? ik + ' — погладить друга' : (g.food > 0 ? ik + ' — угостить ягодой (' + g.food + ')' : ik + ' — подружиться (нужны ягоды для угощения)');
  } else pr.classList.add('hidden');

  $('vignette').classList.toggle('on', !!pl.scared);
  const fp = $('fps');
  if (g.settings.showFps) { fp.classList.remove('hidden'); fp.textContent = g.fps + ' FPS'; } else fp.classList.add('hidden');
  $('click-hint').classList.toggle('hidden', G.Input.locked || G.Input.lastDevice === 'pad' || g.state !== 'play');
  if (G.Meta) G.Meta.hud(g);
};

U.frame = function (dt) {
  for (let i = this.toastList.length - 1; i >= 0; i--) {
    const t = this.toastList[i];
    t.t -= dt;
    if (t.t <= 0) { t.el.remove(); this.toastList.splice(i, 1); }
    else if (t.t < 0.4) t.el.style.opacity = t.t / 0.4;
  }
  if (this.game.state === 'play') { this.hudT = (this.hudT || 0) - dt; if (this.hudT <= 0) { this.hudT = 0.08; this.updateHUD(); } }
  this.justOpened = false;
  this.padNav();
};

// Навигация по меню геймпадом
U.padNav = function () {
  const I = G.Input;
  if (!I.gp) return;
  const g = this.game;
  if (g.state === 'play') return;
  if (this.current === 'pause' && (I.padPressed(9) || I.padPressed(1))) { this.closeOverlay(); return; }
  if (this.current === 'card' && (I.padPressed(8) || I.padPressed(1))) { this.closeOverlay(); return; }
  if (this.current === 'journal' && (I.padPressed(6) || I.padPressed(1))) { this.closeOverlay(); return; }
  if (this.current === 'settings' && I.padPressed(1)) { this.show(this.prevScreen); return; }
  const list = this.focusables();
  if (!list.length) return;
  let idx = list.indexOf(document.activeElement);
  const ay = I.gp.axes[1] || 0;
  this.stickT = (this.stickT || 0) - 1 / 60;
  let mv = 0;
  if (I.padPressed(13) || I.padPressed(15)) mv = 1;
  if (I.padPressed(12) || I.padPressed(14)) mv = -1;
  if (Math.abs(ay) > 0.6 && this.stickT <= 0) { mv = ay > 0 ? 1 : -1; this.stickT = 0.22; }
  if (Math.abs(ay) < 0.3) this.stickT = 0;
  if (mv) { idx = (idx + mv + list.length) % list.length; list[idx].focus(); G.Audio.play('ui'); }
  if (I.padPressed(0) && idx >= 0 && list[idx].tagName === 'BUTTON') list[idx].click();
};

// ---------- Карточка ----------
U.openCard = function () {
  const g = this.game;
  g.state = 'card';
  G.Input.unlock();
  this.show('card');
  this.renderCard();
};
U.renderCard = function () {
  const g = this.game, pl = g.player, p = pl.p;
  $('cd-name').textContent = p.name + ' — ' + p.speciesName + ', уровень ' + pl.level;
  $('cd-desc').textContent = '«' + (p.originalText || p.text) + '»';
  $('cd-points').textContent = pl.points > 0 ? 'очки: ' + pl.points : '';
  const sub = {
    health: 'макс. здоровье ' + pl.maxHp(), energy: 'макс. энергия ' + pl.maxEn(), speed: 'скорость ' + pl.speed().toFixed(1) + ' м/с',
    attack: 'урон ' + Math.round(pl.atk()), defense: 'снижение урона ' + Math.round((1 - pl.defMult()) * 100) + '%', stealth: 'тебя замечают на ' + Math.round(pl.stat('stealth') * 4) + '% позже',
  };
  $('cd-stats').innerHTML = G.STATS.map(s => '<div class="stat-row"><span>' + G.STAT_NAMES[s] + '</span><div class="bars"><div class="track"><div class="fill" style="width:' + (pl.stat(s) / (G.STAT_MAX + pl.level) * 100) + '%"></div></div></div><b>' + pl.stat(s) + '</b>' +
    '<button class="small" data-stat="' + s + '" ' + (pl.points > 0 ? '' : 'disabled') + '>+</button><span class="sub">' + sub[s] + (pl.alloc[s] ? ' · вложено ' + pl.alloc[s] : '') + '</span></div>').join('');
  $('cd-stats').querySelectorAll('button[data-stat]').forEach(b => b.addEventListener('click', () => { g.spendPoint(b.dataset.stat); this.renderCard(); }));
  $('cd-level').innerHTML = '<div class="note">Опыт: ' + Math.floor(pl.xp) + ' / ' + G.xpNeed(pl.level) + '</div><div class="bar xp"><div style="width:' + (pl.xp / G.xpNeed(pl.level) * 100) + '%"></div></div>' +
    '<p class="note">Опыт дают победы, дружба и новые места. Каждый уровень — 3 очка статов и 1 очко навыков (журнал).</p>';
  const keys = ['ab1', 'ab2', 'ab3'];
  $('cd-abil').innerHTML = pl.abilities.map(id => {
    const a = G.ABILITY_BY_ID[id];
    const slot = pl.equipped.indexOf(id);
    return '<div class="ab-row"><span class="abil-ic">' + a.icon + '</span><b>' + a.name + '</b><span class="cost">' + a.energy + ' эн. · ' + a.cd + ' с</span><div class="note">' + a.desc + '</div><div class="slots">Кнопка: ' +
      keys.map((k, i) => '<button class="small' + (slot === i ? ' on' : '') + '" data-ab="' + id + '" data-slot="' + i + '">' + G.keyName(G.Input.bindings[k]) + '</button>').join('') + '</div></div>';
  }).join('');
  $('cd-abil').querySelectorAll('button[data-ab]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.ab, i = +b.dataset.slot;
    const old = pl.equipped.indexOf(id);
    if (old >= 0) pl.equipped[old] = pl.equipped[i];
    pl.equipped[i] = id;
    G.Audio.play('ui');
    this.renderCard();
  }));
  $('cd-axes').innerHTML = this.barsHTML(p.axes, G.AXIS_NAMES, 1, true) + '<p class="note">' + G.describePassport(p).behavior.join(', ') + '.</p>';
  const fr = g.wilds.filter(w => w.wild.isFriend && !w.dead);
  $('cd-friends').innerHTML = fr.length ? fr.map(w => '💖 ' + G.esc(w.p.name) + ' — ' + w.p.speciesName).join('<br>') : 'Пока нет. Подходи к диким существам спокойно, крадись и угощай ягодами.';
};

U.openPause = function () {
  const g = this.game;
  if (g.state !== 'play') return;
  g.state = 'pause';
  G.Input.unlock();
  this.justOpened = true;
  $('save-note').textContent = '';
  this.show('pause');
  this.focusFirst();
};
U.closeOverlay = function () {
  const g = this.game;
  if (!g.player) { this.show('menu'); return; }
  g.state = 'play';
  this.show('hud');
  G.Input.lock();
};

// ---------- Настройки ----------
U.openSettings = function (from) {
  this.prevScreen = from;
  if (this.game.state === 'pause') this.game.state = 'settings-game';
  this.syncSettings();
  this.show('settings');
};
U.syncSettings = function () {
  const s = this.game.settings;
  $('set-quality').value = s.quality;
  $('set-fps').checked = !!s.showFps;
  $('set-volume').value = s.volume;
  $('set-sens').value = s.sens;
  $('set-invert').checked = !!s.invertY;
  $('set-ai').value = s.aiMode;
  $('set-key').value = s.apiKey || '';
  $('set-model').value = s.aiModel || 'claude-opus-5-5';
  $('ai-claude-box').classList.toggle('hidden', s.aiMode !== 'claude');
  this.renderBinds();
};
U.renderBinds = function () {
  const I = G.Input, s = this.game.settings;
  let html = '<tr><th>Действие</th><th>Клавиатура и мышь</th><th>Геймпад</th></tr>';
  G.ACTIONS.forEach(a => {
    const pb = I.padBindings[a];
    html += '<tr><td>' + G.ACTION_NAMES[a] + '</td><td><button data-kb="' + a + '">' + G.keyName(I.bindings[a]) + '</button></td><td>' +
      (['forward', 'back', 'left', 'right'].indexOf(a) >= 0 ? '<span class="note">левый стик</span>' : '<button data-pad="' + a + '">' + (pb >= 0 ? (G.PAD_NAMES[pb] || 'кнопка ' + pb) : '—') + '</button>') + '</td></tr>';
  });
  html += '<tr><td>Камера</td><td><span class="note">мышь</span></td><td><span class="note">правый стик</span></td></tr>';
  $('binds').innerHTML = html;
  $('binds').querySelectorAll('button[data-kb]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.textContent = 'нажми клавишу…';
    setTimeout(() => I.captureNext((res) => {
      if (res.type === 'key') { I.bindings[b.dataset.kb] = res.code; s.keys[b.dataset.kb] = res.code; }
      else { I.padBindings[b.dataset.kb] = res.index; s.pad[b.dataset.kb] = res.index; }
      G.saveSettings(s); this.renderBinds();
    }), 50);
  }));
  $('binds').querySelectorAll('button[data-pad]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.textContent = 'нажми кнопку…';
    setTimeout(() => I.captureNext((res) => {
      if (res.type === 'pad') { I.padBindings[b.dataset.pad] = res.index; s.pad[b.dataset.pad] = res.index; }
      else { I.bindings[b.dataset.pad] = res.code; s.keys[b.dataset.pad] = res.code; }
      G.saveSettings(s); this.renderBinds();
    }), 50);
  }));
};

U.onResize = function () {};
