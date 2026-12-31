// Ввод: клавиатура, мышь, геймпад. Все кнопки переназначаются.
'use strict';

G.ACTIONS = ['forward', 'back', 'left', 'right', 'jump', 'attack', 'ab1', 'ab2', 'ab3', 'interact', 'sprint', 'sneak', 'nest', 'den', 'call', 'roar', 'mark', 'photo', 'journal', 'wings', 'land', 'rest', 'sit', 'card', 'pause'];
G.ACTION_NAMES = {
  forward: 'Вперёд', back: 'Назад', left: 'Влево', right: 'Вправо', jump: 'Прыжок', attack: 'Атака',
  ab1: 'Способность 1', ab2: 'Способность 2', ab3: 'Способность 3', interact: 'Угостить, съесть, попить',
  sprint: 'Бег', sneak: 'Красться / вниз в полёте', nest: 'Свить гнездо', den: 'Построить логово', call: 'Зов (сородичи отвечают)', roar: 'Рык (отпугнуть, воодушевить стаю)', mark: 'Пометить территорию', photo: 'Фоторежим', journal: 'Журнал: задания, навыки, стая', wings: 'Сложить / раскрыть крылья (удерживать — потянуться)', land: 'Приземлиться (в полёте у земли, ветки или уступа)', rest: 'Лечь отдохнуть (быстрее восстанавливает силы)', sit: 'Сесть', card: 'Карточка существа', pause: 'Пауза',
};
G.DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', attack: 'Mouse0', ab1: 'KeyQ', ab2: 'KeyE', ab3: 'KeyR', interact: 'KeyF', sprint: 'ShiftLeft', sneak: 'KeyC', nest: 'KeyN', den: 'KeyH', call: 'KeyV', roar: 'KeyB', mark: 'KeyM', photo: 'KeyP', journal: 'KeyJ', wings: 'KeyZ', land: 'KeyL', rest: 'KeyT', sit: 'KeyY', card: 'Tab', pause: 'Escape' };
G.DEFAULT_PAD = { forward: -1, back: -1, left: -1, right: -1, jump: 0, attack: 2, ab1: 4, ab2: 5, ab3: 3, interact: 1, sprint: 10, sneak: 11, nest: 12, den: 13, call: 7, roar: -1, mark: -1, photo: -1, journal: 6, wings: -1, land: -1, rest: -1, sit: -1, card: 8, pause: 9 };
G.PAD_NAMES = ['A / Крест', 'B / Круг', 'X / Квадрат', 'Y / Треугольник', 'LB', 'RB', 'LT', 'RT', 'Select / Touchpad', 'Start / Options', 'L3', 'R3', 'Вверх', 'Вниз', 'Влево', 'Вправо', 'Home'];

G.keyName = function (code) {
  if (!code) return '—';
  if (code === 'Mouse0') return 'ЛКМ';
  if (code === 'Mouse1') return 'СКМ';
  if (code === 'Mouse2') return 'ПКМ';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = { Space: 'Пробел', ShiftLeft: 'Shift', ShiftRight: 'Правый Shift', ControlLeft: 'Ctrl', Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', AltLeft: 'Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  return map[code] || code;
};

G.Input = {
  keys: {}, prevKeys: {}, pad: [], prevPad: [], mouseDX: 0, mouseDY: 0,
  bindings: null, padBindings: null, rebinding: null, canvas: null, locked: false,
  padConnected: false, lastDevice: 'kb',

  init(canvas, settings) {
    this.canvas = canvas;
    this.bindings = Object.assign({}, G.DEFAULT_KEYS, settings.keys || {});
    this.padBindings = Object.assign({}, G.DEFAULT_PAD, settings.pad || {});
    // старые настройки: Shift был «красться», теперь это бег
    if (this.bindings.sneak === this.bindings.sprint) this.bindings.sneak = 'KeyC';
    if (this.padBindings.sneak === this.padBindings.sprint) this.padBindings.sneak = 11;
    window.addEventListener('keydown', (e) => {
      if (this.rebinding) { e.preventDefault(); const cb = this.rebinding; this.rebinding = null; cb({ type: 'key', code: e.code }); return; }
      if (e.code === 'Tab' || e.code === 'Space') { if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') return; e.preventDefault(); }
      this.keys[e.code] = true; this.lastDevice = 'kb';
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
    window.addEventListener('mousedown', (e) => {
      if (this.rebinding) { const cb = this.rebinding; this.rebinding = null; cb({ type: 'key', code: 'Mouse' + e.button }); e.preventDefault(); return; }
      if (e.target === canvas) this.keys['Mouse' + e.button] = true;
      this.lastDevice = 'kb';
    });
    window.addEventListener('mouseup', (e) => { this.keys['Mouse' + e.button] = false; });
    window.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) { this.mouseDX += e.movementX; this.mouseDY += e.movementY; }
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked && this.onUnlock) this.onUnlock();
    });
    window.addEventListener('gamepadconnected', () => { this.padConnected = true; });
  },

  lock() { if (!this.locked && this.canvas.requestPointerLock) { try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* без захвата */ } } },
  unlock() { if (this.locked) { this.onUnlockSuppressed = true; document.exitPointerLock(); } },

  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    this.gp = gp;
    this.prevPad = this.pad;
    this.pad = gp ? gp.buttons.map(b => b.pressed || b.value > 0.5) : [];
    if (gp && this.pad.some(Boolean)) this.lastDevice = 'pad';
    if (gp) { this.padConnected = true; const ax = gp.axes; if (Math.abs(ax[0]) > 0.3 || Math.abs(ax[1]) > 0.3 || Math.abs(ax[2]) > 0.3 || Math.abs(ax[3]) > 0.3) this.lastDevice = 'pad'; }
  },
  padDown(i) { return i >= 0 && !!this.pad[i]; },
  padPressed(i) { return i >= 0 && !!this.pad[i] && !this.prevPad[i]; },

  isDown(action) {
    return !!this.keys[this.bindings[action]] || this.padDown(this.padBindings[action]);
  },
  pressed(action) {
    const k = this.bindings[action];
    return (!!this.keys[k] && !this.prevKeys[k]) || this.padPressed(this.padBindings[action]);
  },
  moveVec() {
    let x = 0, y = 0;
    if (this.isDown('forward')) y += 1;
    if (this.isDown('back')) y -= 1;
    if (this.isDown('left')) x -= 1;
    if (this.isDown('right')) x += 1;
    if (this.gp) {
      const ax = this.gp.axes;
      const dz = (v) => Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82;
      x += dz(ax[0]); y -= dz(ax[1]);
      if (this.pad[12]) y += 1; if (this.pad[13]) y -= 1; if (this.pad[14]) x -= 1; if (this.pad[15]) x += 1;
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  },
  lookDelta(dt, settings) {
    const sens = (settings.sens || 1);
    let dx = this.mouseDX * 0.0025 * sens, dy = this.mouseDY * 0.0025 * sens;
    if (this.gp) {
      const ax = this.gp.axes;
      const dz = (v) => Math.abs(v) < 0.15 ? 0 : v;
      dx += dz(ax[2]) * 2.8 * dt * sens; dy += dz(ax[3]) * 2.2 * dt * sens;
    }
    if (settings.invertY) dy = -dy;
    return { x: dx, y: dy };
  },
  endFrame() {
    this.prevKeys = Object.assign({}, this.keys);
    this.mouseDX = 0; this.mouseDY = 0;
  },
  // Ждём следующую клавишу/кнопку мыши/кнопку геймпада для переназначения.
  captureNext(cb) {
    this.rebinding = cb;
    const self = this;
    const startPad = this.pad.slice();
    (function waitPad() {
      if (self.rebinding !== cb) return;
      self.poll();
      for (let i = 0; i < self.pad.length; i++) if (self.pad[i] && !startPad[i]) { self.rebinding = null; cb({ type: 'pad', index: i }); return; }
      requestAnimationFrame(waitPad);
    })();
  },
};
