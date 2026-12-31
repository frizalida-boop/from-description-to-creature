// Облачные сохранения: в онлайн-версии браузер часто не даёт хранить данные страницы,
// поэтому сохранение игры (задания, сюжет, стая, навыки, уровень) дублируется
//  в личные данные игрока на claude.ai. На ПК работает обычное localStorage.
'use strict';

G.Cloud = {
  db: null, uid: null, ready: false, busy: {}, queue: {}, keys: [],

  async init() {
    if (!window.claude || !window.claude.use) return;
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return;
      const id = await user.id(); if (!id) return;
      this.db = db; this.uid = id;
      this.keys = [G.SAVE_KEY, G.TUT_KEY].filter(Boolean);
      for (const k of this.keys) {
        try {
          const snap = await db.doc(this.path(k)).get();
          if (!snap.exists) { const loc = localStorage.getItem(k); if (loc) this.put(k, loc); continue; }
          const d = snap.data(), loc = localStorage.getItem(k);
          if (typeof d.json !== 'string') continue;
          // берём облачное, если на этом устройстве ничего нет или оно новее
          if (!loc || (d.at || 0) > this.stamp(loc)) localStorage.setItem(k, d.json);
        } catch (e) { console.warn('cloud get', k, e); }
      }
      this.ready = true;
      const b = document.getElementById('btn-continue');
      if (b && G.game && G.game.ui && G.game.ui.current === 'menu') b.disabled = !G.game.hasSave();
    } catch (e) { console.warn('cloud', e); }
  },

  path(k) { return 'data/users/' + this.uid + '/' + k.replace(/[^a-z0-9_-]/gi, '_'); },
  stamp(json) { try { return JSON.parse(json).savedAt || 0; } catch (e) { return 0; } },

  // Пишем по одному разу в документ; пока идёт запись — держим только последнее значение
  put(k, json) {
    if (!this.db || this.keys.indexOf(k) < 0) return;
    this.queue[k] = json;
    if (!this.busy[k]) this.flush(k);
  },
  async flush(k) {
    this.busy[k] = true;
    while (this.queue[k] != null) {
      const json = this.queue[k]; this.queue[k] = null;
      if (json === this['last_' + k]) continue;
      try { await this.db.doc(this.path(k)).set({ json, at: this.stamp(json) || Date.now() }); this['last_' + k] = json; }
      catch (e) { console.warn('cloud set', k, e && e.code); break; }
    }
    this.busy[k] = false;
  },
  remove(k) { if (this.db && this.keys.indexOf(k) >= 0) this.db.doc(this.path(k)).delete().catch(() => {}); },
};

window.addEventListener('load', () => G.Cloud.init());
// Ушёл со страницы — сохраняем сразу, не дожидаясь автосохранения
document.addEventListener('visibilitychange', () => { const g = G.game; if (document.hidden && g && g.player && g.state !== 'menu') g.save(); });
