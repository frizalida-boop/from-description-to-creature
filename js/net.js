// Сетевая игра: все, кто открыл игру онлайн, попадают на общий сервер (комнату).
// Сервер заполнен (G.NET_CAP игроков) — открывается следующий. Стаи с ролями.
// Работает через возможность страницы «room»: только присутствие (presence), его может слать каждый.
'use strict';

G.NET_CAP = 12;
G.PACK_ROLES = [
  { id: 'leader', name: 'Вожак', icon: '👑' },
  { id: 'hunter', name: 'Охотник', icon: '🗡' },
  { id: 'scout', name: 'Разведчик', icon: '👁' },
  { id: 'guard', name: 'Страж', icon: '🛡' },
  { id: 'healer', name: 'Лекарь', icon: '✚' },
  { id: 'nanny', name: 'Нянька', icon: '🥚' },
];
G.PACK_ROLE = {}; G.PACK_ROLES.forEach(r => { G.PACK_ROLE[r.id] = r; });

G.Net = {
  room: null, sv: null, server: null, remotes: new Map(), pack: null, sendT: 0, status: 'offline', starting: false,

  async start(game) {
    this.game = game;
    if (this.sv || this.starting) return;
    if (!window.claude || !window.claude.use) { this.setStatus('offline'); return; }
    this.starting = true; this.setStatus('connecting');
    try {
      this.room = await window.claude.use('room');
      if (!this.room) { this.setStatus('offline'); return; }
      await this.pickServer();
    } catch (e) { console.warn('net', e); this.setStatus('offline'); }
    finally { this.starting = false; }
  },

  // Лобби — общая комната страницы. В нём каждый пишет, на каком он сервере; выбираем первый неполный.
  async pickServer(skip) {
    const R = this.room;
    R.presence({ srv: null });
    await new Promise(r => setTimeout(r, 2500));            // ответы приходят за пару секунд
    const count = {};
    for (const p of R.peers()) { const s = p.presence && p.presence.srv; if (typeof s === 'string' && !p.sameTab) count[s] = (count[s] || 0) + 1; }
    let i = 1;
    while ((count['srv-' + i] || 0) >= G.NET_CAP || (skip && skip.indexOf('srv-' + i) >= 0)) i++;
    const name = 'srv-' + i;
    this.sv = await R.join(name);
    this.server = name;
    R.presence({ srv: name });
    this.sv.onPeers(() => { this.syncRemotes(); if (this.game.ui.current === 'online') this.render(); });
    this.sv.onConnection(c => this.setStatus(c ? 'online' : 'connecting'));
    this.setStatus('online');
    this.sendNow();
    // если зашли одновременно с другими и сервер переполнился — переходим на следующий
    setTimeout(async () => {
      if (!this.sv || this.sv.name !== name) return;
      const ps = this.sv.peers().filter(p => p.presence && p.presence.c);
      if (ps.length > G.NET_CAP) {
        const mine = ps.find(p => p.sameTab), older = ps.filter(p => !p.sameTab && (p.presence.t || 0) < ((mine && mine.presence.t) || Date.now()));
        if (older.length >= G.NET_CAP) { await this.leaveServer(); await this.pickServer((skip || []).concat([name])); }
      }
    }, 4000);
  },

  // Сколько игроков на каждом сервере (по лобби, без себя)
  lobby() {
    const count = {};
    if (this.room) for (const p of this.room.peers()) { const s = p.presence && p.presence.srv; if (typeof s === 'string' && !p.sameTab) count[s] = (count[s] || 0) + 1; }
    return count;
  },
  // Если сервер выбран одновременно с другом и вышло по разным серверам — собираемся на первом неполном, где уже кто-то есть
  rebalance() {
    if (!this.sv || this.moving) return;
    const count = this.lobby(), mine = count[this.server] || 0;
    const target = Object.keys(count).filter(s => s !== this.server && count[s] > 0 && count[s] < G.NET_CAP)
      .sort((a, b) => (+a.slice(4)) - (+b.slice(4)))[0];
    if (!target) return;
    if (mine === 0 || (+target.slice(4)) < (+this.server.slice(4))) this.moveTo(target);
  },
  async moveTo(name) {
    if (this.moving || name === this.server) return;
    this.moving = true;
    try {
      await this.leaveServer();
      this.sv = await this.room.join(name); this.server = name;
      this.room.presence({ srv: name });
      this.sv.onPeers(() => { this.syncRemotes(); if (this.game.ui.current === 'online') this.render(); });
      this.sv.onConnection(c => this.setStatus(c ? 'online' : 'connecting'));
      this.setStatus('online'); this.sendNow();
      if (this.game.ui.current === 'online') this.render();
    } catch (e) { console.warn('net move', e); }
    this.moving = false;
  },

  async leaveServer() {
    if (this.sv) { try { await this.sv.leave(); } catch (e) {} }
    this.sv = null; this.server = null; this.clearRemotes();
  },

  stop() {
    this.leaveServer();
    if (this.room) this.room.presence({ srv: null });
    this.pack = null;
  },

  setStatus(s) {
    this.status = s;
    const el = document.getElementById('net-badge');
    if (!el) return;
    el.textContent = s === 'online' ? '🌐 ' + this.serverName() + ' · ' + this.playerCount() + '/' + G.NET_CAP + ' (O)' : s === 'connecting' ? '🌐 подключение…' : '🌐 одиночная игра (O)';
  },
  serverName() { return this.server ? 'Сервер ' + this.server.slice(4) : '—'; },
  playerCount() { return this.sv ? this.sv.peers().filter(p => p.presence && p.presence.c).length || 1 : 1; },

  // Паспорт существа без тяжёлых полей, чтобы влезть в 4 КБ присутствия
  lite(p) {
    const o = {};
    for (const k in p) { const s = JSON.stringify(p[k]); if (s && s.length < 1100) o[k] = p[k]; }
    while (JSON.stringify(o).length > 2900) { let big = null, n = 0; for (const k in o) { const l = JSON.stringify(o[k]).length; if (l > n && k !== 'name' && k !== 'body') { n = l; big = k; } } if (!big) break; delete o[big]; }
    return o;
  },

  sendNow() {
    const g = this.game, pl = g && g.player;
    if (!this.sv || !pl) return;
    if (!this._lite || this._litePl !== pl) { this._lite = this.lite(pl.p); this._litePl = pl; this._t = this._t || Date.now(); }
    const r = v => Math.round(v * 100) / 100;
    this.sv.presence({
      c: this._lite, t: this._t,
      s: [r(pl.pos.x), r(pl.pos.y), r(pl.pos.z), r(pl.yaw), r(pl.vel.x), r(pl.vel.y), r(pl.vel.z), pl.buff.fly > 0 ? 1 : 0, pl.diving ? 1 : 0],
      g: r(pl.growth == null ? 1 : pl.growth), lv: pl.level,
      pk: this.pack ? { id: this.pack.id, n: this.pack.name, r: this.pack.role } : null,
    }).catch(() => {});
  },

  tick(dt) {
    if (!this.sv) return;
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = 0.1; this.sendNow(); }
    for (const [, R] of this.remotes) this.moveRemote(R, dt);
    this.badgeT = (this.badgeT || 0) - dt;
    if (this.badgeT <= 0) { this.badgeT = 1; this.setStatus(this.status); this.checkPack(); }
    this.balT = (this.balT || 6) - dt;
    if (this.balT <= 0) { this.balT = 6; this.rebalance(); }
  },

  // Чужие игроки: создаём существо по паспорту, двигаем к присланной точке
  syncRemotes() {
    if (!this.sv || !this.game.scene) return;
    const seen = new Set();
    for (const p of this.sv.peers()) {
      if (p.sameTab || p.kind === 'agent' || !p.presence || !p.presence.c || !Array.isArray(p.presence.s)) continue;
      seen.add(p.peer);
      let R = this.remotes.get(p.peer);
      const key = JSON.stringify(p.presence.c);
      if (R && R.key !== key) { this.drop(R); R = null; }
      if (!R) { R = { peer: p.peer, key, c: null, pending: true }; this.remotes.set(p.peer, R); this.build(R, p.presence); }
      R.pres = p.presence;
    }
    for (const [id, R] of this.remotes) if (!seen.has(id)) { this.drop(R); this.remotes.delete(id); }
  },

  async build(R, pr) {
    const g = this.game;
    try {
      const pass = Object.assign({}, pr.c);
      if (!pass.stats || !pass.body) return;
      if (G.Drawn && G.Drawn.prepare) { try { await G.Drawn.prepare(pass); } catch (e) {} }
      if (!this.remotes.has(R.peer) || this.remotes.get(R.peer) !== R || !g.scene) return;
      const s = pr.s;
      const c = new G.Creature(g, pass, { x: s[0], z: s[2], yaw: s[3], level: pr.lv || 1, growth: pr.g == null ? 1 : pr.g });
      c.remote = true; c.pos.y = s[1];
      R.c = c; R.label = this.makeLabel(); g.scene.add(R.label.sprite);
      this.updateLabel(R);
    } catch (e) { console.warn('remote build', e); }
    R.pending = false;
  },

  moveRemote(R, dt) {
    const c = R.c, s = R.pres && R.pres.s;
    if (!c || !s) return;
    if (R.pres.g != null && Math.abs((c.growth || 1) - R.pres.g) > 0.01) c.growth = R.pres.g;
    const tx = s[0] + s[4] * 0.1, ty = s[1] + s[5] * 0.1, tz = s[2] + s[6] * 0.1;
    const dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz);
    if (d > 25) { c.pos.set(s[0], s[1], s[2]); c.vel.set(0, 0, 0); }
    c.buff.fly = s[7] ? 1 : 0; c.diving = !!s[8];
    const sp = Math.max(1, c.speed() * (s[7] ? 1.7 : 1));
    const want = d > 0.15 ? new THREE.Vector3(dx / d, 0, dz / d) : new THREE.Vector3();
    const keep = c.pos.clone();
    try { c.updateCommon(dt, want, Math.min(1.6, Math.hypot(s[4], s[6]) / sp + d * 0.3)); } catch (e) {}
    // позиция всегда от владельца: мягко тянем к ней, движение выше нужно ради анимации
    const k = 1 - Math.exp(-dt * 8);
    c.pos.x = keep.x + (tx - keep.x) * k; c.pos.z = keep.z + (tz - keep.z) * k; c.pos.y = keep.y + (ty - keep.y) * k;
    if (!s[7] && !s[8]) c.pos.y = Math.max(c.pos.y, G.heightAt(c.pos.x, c.pos.z));
    if (Math.hypot(s[4], s[6]) < 0.3 && d < 0.3) c.yaw += G.angleDiff(c.yaw, s[3]) * k;
    c.rig.group.position.copy(c.pos); c.rig.group.rotation.y = c.yaw;
    this.updateLabel(R);
  },

  makeLabel() {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const tex = new THREE.CanvasTexture(cv);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sprite.renderOrder = 10;
    return { cv, tex, sprite, text: '' };
  },
  updateLabel(R) {
    const L = R.label, c = R.c, pr = R.pres; if (!L || !c || !pr) return;
    const pk = pr.pk && typeof pr.pk === 'object' ? pr.pk : null, role = pk && G.PACK_ROLE[pk.r];
    const name = String((pr.c && pr.c.name) || 'Игрок').slice(0, 24);
    const sub = pk ? (role ? role.icon + ' ' + role.name : '') + ' · ' + String(pk.n || '').slice(0, 20) : 'ур. ' + (pr.lv || 1);
    const txt = name + '|' + sub + '|' + (this.pack && pk && pk.id === this.pack.id ? 1 : 0);
    const h = (c.rig.height || 1) * (c.p.size || 1) * (c.growth == null ? 1 : Math.max(0.4, c.growth)) + 0.8;
    L.sprite.position.set(c.pos.x, c.pos.y + h, c.pos.z); L.sprite.scale.set(2.6, 0.65, 1);
    if (L.text === txt) return;
    L.text = txt;
    const x = L.cv.getContext('2d'); x.clearRect(0, 0, 512, 128);
    x.fillStyle = 'rgba(10,16,34,0.72)'; x.beginPath(); x.roundRect ? x.roundRect(16, 8, 480, 112, 24) : x.rect(16, 8, 480, 112); x.fill();
    const mate = this.pack && pk && pk.id === this.pack.id;
    x.textAlign = 'center'; x.fillStyle = mate ? '#9dfe8a' : '#ffffff'; x.font = 'bold 46px system-ui, sans-serif'; x.fillText(name, 256, 58);
    x.fillStyle = '#c8d4ff'; x.font = '32px system-ui, sans-serif'; x.fillText(sub, 256, 100);
    L.tex.needsUpdate = true;
  },

  drop(R) { if (R.label && R.label.sprite.parent) { R.label.sprite.parent.remove(R.label.sprite); R.label.tex.dispose(); } if (R.c) { try { R.c.dispose(); } catch (e) {} R.c = null; } },
  clearRemotes() { for (const [, R] of this.remotes) this.drop(R); this.remotes.clear(); },

  // ---------- Стаи ----------
  packs() {
    const out = new Map();
    if (!this.sv) return out;
    for (const p of this.sv.peers()) {
      const pk = p.presence && p.presence.pk; if (!pk || typeof pk.id !== 'string') continue;
      const P = out.get(pk.id) || { id: pk.id, name: '', members: [], leader: null };
      const m = { peer: p.peer, me: p.sameTab, name: String((p.presence.c && p.presence.c.name) || 'Игрок'), role: G.PACK_ROLE[pk.r] ? pk.r : 'hunter' };
      if (m.role === 'leader' && pk.id === 'p-' + p.peer) { P.leader = m; P.name = String(pk.n || 'Стая'); }
      P.members.push(m); out.set(pk.id, P);
    }
    for (const [id, P] of out) if (!P.leader) out.delete(id);   // стая живёт, пока на сервере её вожак
    return out;
  },
  myPeer() { const me = this.sv && this.sv.peers().find(p => p.sameTab); return me ? me.peer : null; },
  createPack(name) {
    const peer = this.myPeer(); if (!peer) return;
    this.pack = { id: 'p-' + peer, name: String(name || '').trim().slice(0, 24) || 'Стая', role: 'leader' };
    this.sendNow(); this.game.ui.toast('Стая «' + this.pack.name + '» создана. Другие игроки сервера могут вступить.', 'good', 3);
  },
  joinPack(P, role) {
    if (role === 'leader') role = 'hunter';
    this.pack = { id: P.id, name: P.name, role: G.PACK_ROLE[role] ? role : 'hunter' };
    this.sendNow(); this.game.ui.toast('Ты в стае «' + P.name + '»: ' + G.PACK_ROLE[this.pack.role].name, 'good', 3);
  },
  leavePack() { this.pack = null; this.sendNow(); },
  setRole(role) { if (!this.pack || this.pack.role === 'leader' || !G.PACK_ROLE[role] || role === 'leader') return; this.pack.role = role; this.sendNow(); },
  checkPack() {
    if (!this.pack || this.pack.role === 'leader') return;
    if (!this.packs().has(this.pack.id)) { this.game.ui.toast('Вожак ушёл, стая «' + this.pack.name + '» распалась.', 'warn', 3); this.pack = null; this.sendNow(); }
  },

  // ---------- Окно «Онлайн» ----------
  open() {
    const g = this.game; if (!g || !g.player) return;
    g.state = 'online'; G.Input.unlock(); g.ui.show('online'); this.render();
  },
  render() {
    const body = document.getElementById('net-body'); if (!body) return;
    const e = G.esc;
    let h = '';
    if (this.status !== 'online') {
      h += '<p class="note">' + (this.status === 'connecting' ? 'Подключаемся к серверу…' : 'Сетевая игра работает в онлайн-версии игры на claude.ai, если её открыли по приглашению. Сейчас — одиночная игра.') + '</p>';
      body.innerHTML = h; return;
    }
    const peers = this.sv.peers().filter(p => p.presence && p.presence.c);
    h += '<h3>🌐 ' + e(this.serverName()) + ' · игроков ' + peers.length + ' из ' + G.NET_CAP + '</h3>';
    h += '<p class="note">Когда сервер заполнен, новые игроки попадают на следующий.</p><div class="net-list">';
    for (const p of peers) h += '<div class="qrow">' + (p.sameTab ? '⭐ ' : '') + e(String(p.presence.c.name || 'Игрок')) + ' <span class="note">ур. ' + (+p.presence.lv || 1) + (p.guest ? ' · гость' : '') + '</span></div>';
    h += '</div>';
    // список серверов: можно перейти к другу вручную
    const count = this.lobby(); count[this.server] = Math.max(count[this.server] || 0, 0);
    const list = Object.keys(count).filter(s => count[s] > 0 || s === this.server).sort((a, b) => (+a.slice(4)) - (+b.slice(4)));
    if (list.length > 1) {
      h += '<h3>🗺 Серверы</h3><div class="net-list">';
      for (const s of list) h += '<div class="qrow">Сервер ' + e(s.slice(4)) + ' <span class="note">' + (s === this.server ? 'ты здесь' : (count[s] + ' игр.')) + '</span>' + (s !== this.server && count[s] < G.NET_CAP ? ' <button class="small" data-srv="' + e(s) + '">Перейти</button>' : '') + '</div>';
      h += '</div>';
    }
    const packs = this.packs();
    h += '<h3>🐾 Стаи</h3>';
    if (this.pack) {
      const P = packs.get(this.pack.id);
      h += '<div class="panel net-pack"><b>Твоя стая: ' + e(this.pack.name) + '</b> — ' + G.PACK_ROLE[this.pack.role].icon + ' ' + G.PACK_ROLE[this.pack.role].name;
      if (P) h += '<div class="note">' + P.members.map(m => G.PACK_ROLE[m.role].icon + ' ' + e(m.name) + ' (' + G.PACK_ROLE[m.role].name + ')').join(' · ') + '</div>';
      if (this.pack.role !== 'leader') h += '<div class="row">Роль: <select id="net-role">' + G.PACK_ROLES.filter(r => r.id !== 'leader').map(r => '<option value="' + r.id + '"' + (r.id === this.pack.role ? ' selected' : '') + '>' + r.icon + ' ' + r.name + '</option>').join('') + '</select></div>';
      h += '<button id="net-leave" class="small">' + (this.pack.role === 'leader' ? 'Распустить стаю' : 'Выйти из стаи') + '</button></div>';
    } else {
      h += '<div class="row"><input id="net-pack-name" maxlength="24" placeholder="Название стаи"> <button id="net-create" class="small">Создать стаю</button></div>';
      if (!packs.size) h += '<p class="note">На сервере пока нет стай.</p>';
      for (const [, P] of packs) {
        h += '<div class="qrow">' + e(P.name) + ' <span class="note">вожак ' + e(P.leader.name) + ' · ' + P.members.length + ' в стае</span> <select data-role="' + e(P.id) + '">' + G.PACK_ROLES.filter(r => r.id !== 'leader').map(r => '<option value="' + r.id + '">' + r.icon + ' ' + r.name + '</option>').join('') + '</select> <button class="small" data-join="' + e(P.id) + '">Вступить</button></div>';
      }
    }
    body.innerHTML = h;
    const $ = id => document.getElementById(id);
    body.querySelectorAll('[data-srv]').forEach(b => b.onclick = () => this.moveTo(b.getAttribute('data-srv')));
    if ($('net-create')) $('net-create').onclick = () => { this.createPack($('net-pack-name').value); this.render(); };
    if ($('net-leave')) $('net-leave').onclick = () => { this.leavePack(); this.render(); };
    if ($('net-role')) $('net-role').onchange = (ev) => { this.setRole(ev.target.value); this.render(); };
    body.querySelectorAll('[data-join]').forEach(b => b.onclick = () => {
      const P = packs.get(b.dataset.join), sel = body.querySelector('select[data-role="' + b.dataset.join + '"]');
      if (P) { this.joinPack(P, sel ? sel.value : 'hunter'); this.render(); }
    });
  },
};

// Кнопки и клавиша O
(function () {
  const g = () => G.game;
  window.addEventListener('keydown', (e) => {
    const G0 = g(); if (!G0 || G.Input.rebinding) return;
    if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if (e.code === 'KeyO' && G0.state === 'play') { e.preventDefault(); G.Net.open(); }
    else if (G0.ui.current === 'online' && (e.code === 'KeyO' || e.code === 'Escape')) { e.preventDefault(); G0.ui.closeOverlay(); }
  });
  window.addEventListener('load', () => {
    const b = document.getElementById('btn-net-close'); if (b) b.addEventListener('click', () => g().ui.closeOverlay());
    const n = document.getElementById('net-badge'); if (n) n.addEventListener('click', () => G.Net.open());
  });
})();
