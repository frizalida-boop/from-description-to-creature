// Своя жизнь диких: когда их никто не трогает, они живут как настоящие звери —
// спят (днём или ночью, по своему виду), отдыхают, ходят исследовать, обнюхивают землю,
// пьют, чистят друг друга, играют в догонялки и перекликаются.
// А ещё зовут игрока поиграть, а друзьям можно сказать «жди тут».
'use strict';

G.WildLife = {
  EMO: { sleep: '💤', rest: '…', explore: '👣', sniff: '👃', groom: '❤', play: '♫', call: '♪', tag: '❗', curious: '❓' },

  emote(c, kind) {
    const t = c.game.time;
    if ((c._emoT || -99) > t - 3) return;
    c._emoT = t;
    if (c.game.player && c.pos.distanceTo(c.game.player.pos) > 30) return;
    c.game.fx.text(c.pos.clone().add(new THREE.Vector3(0, c.rig.height + 0.7, 0)), this.EMO[kind] || kind, kind === 'groom' ? '#ff8fd0' : '#e8f0ff');
  },
  nocturnal(c) { return (c.p.tags || []).indexOf('night') >= 0 || /owl|bat/.test(c.p.species || ''); },
  kin(c, R) {
    let best = null, bd = R;
    for (const o of c.game.wilds) {
      if (o === c || o.dead || o.wild.isFriend || o.wild.hostile || o.p.species !== c.p.species) continue;
      const d = o.pos.distanceTo(c.pos);
      if (d < bd && (o.wild.state === 'wander' || (o.wild.state === 'life' && o.wild.life && /rest|sniff|explore/.test(o.wild.life.kind)))) { bd = d; best = o; }
    }
    return best;
  },

  // ---------- решение раз в ~0.3 с (из C.decide) ----------
  think(c, visible, dP) {
    const w = c.wild, a = c.p.axes, game = c.game;
    if (c.p.body === 'fish' || c.boss) return false;
    if (w.state === 'life') {
      const L = w.life;
      if (!L) { w.state = 'wander'; return false; }
      const hurt = c.lastHurtT != null && game.time - c.lastHurtT < 2;
      // рядом заметили игрока — обычная реакция (кроме спящих и игры с игроком)
      if (hurt || (visible && dP < (L.kind === 'sleep' ? 3 : 7) && L.kind !== 'tag')) { this.end(c, hurt ? 'startle' : 'notice'); return false; }
      L.t -= 0.3;
      if (L.mate && (L.mate.dead || L.mate.wild.hostile)) { this.end(c); return false; }
      if (L.t <= 0) { this.end(c, 'done'); return false; }
      return true;
    }
    if (w.state !== 'wander' || w.hostile || w.isFriend) return false;
    // любопытный и игривый зовёт игрока в догонялки
    if (visible && dP < 7 && w.friend >= 8 && a.playfulness > 0.15 && a.bravery > -0.3 && (w.tagCd || 0) < game.time && w.r() < 0.06) {
      w.tagCd = game.time + 90;
      this.start(c, 'tag');
      return true;
    }
    if (visible && dP < 10) return false;
    w.lifeCd = (w.lifeCd == null ? 3 + w.r() * 8 : w.lifeCd) - 0.3;
    if (w.lifeCd > 0) return false;
    w.lifeCd = 6 + w.r() * 12;
    const night = game.world.isNight(), owl = this.nocturnal(c);
    const opts = [];
    if (night !== owl) opts.push(['sleep', 2.2]);
    else opts.push(['rest', 0.8 + (c.stam < c.maxSt() * 0.5 ? 2 : 0)]);
    opts.push(['explore', 0.8 + Math.max(0, a.curiosity) * 2]);
    opts.push(['sniff', 1.2]);
    if (c.thirst < 75) opts.push(['drink', 1.6]);
    const mate = this.kin(c, 16);
    if (mate) {
      opts.push(['groom', 0.5 + Math.max(0, a.sociability) * 2]);
      if (a.playfulness > -0.25 && (night === owl)) opts.push(['play', 0.6 + Math.max(0, a.playfulness) * 2.5]);
    }
    opts.push(['call', 0.35 + Math.max(0, a.sociability) * 0.6]);
    let s = 0; opts.forEach(o => s += o[1]);
    let x = w.r() * s, kind = opts[0][0];
    for (const o of opts) { x -= o[1]; if (x <= 0) { kind = o[0]; break; } }
    if (kind === 'drink') {
      const t = G.Survival.nearestWater(c);
      if (t) { w.state = 'forage'; w.food = { kind: 'water', x: t.x, z: t.z }; return true; }
      kind = 'sniff';
    }
    this.start(c, kind, mate);
    return true;
  },

  start(c, kind, mate) {
    const w = c.wild, r = w.r;
    const L = { kind, t: 8 };
    w.state = 'life'; w.life = L; w.wanderTo = null;
    switch (kind) {
      case 'sleep': L.t = 25 + r() * 35; break;
      case 'rest': L.t = 10 + r() * 14; break;
      case 'explore': {
        // уходит подальше посмотреть новые места; иногда там и остаётся жить
        const ang = r() * Math.PI * 2, d = 22 + r() * 26;
        let x = w.home.x + Math.cos(ang) * d, z = w.home.z + Math.sin(ang) * d;
        if (G.inWater(x, z) || Math.hypot(x, z) > G.WORLD_R - 8) { x = w.home.x - Math.cos(ang) * d * 0.5; z = w.home.z - Math.sin(ang) * d * 0.5; }
        L.to = { x, z }; L.t = 30; L.move = r() < 0.3;
        break;
      }
      case 'sniff': { const ang = r() * Math.PI * 2, d = 3 + r() * 6; L.to = { x: c.pos.x + Math.cos(ang) * d, z: c.pos.z + Math.sin(ang) * d }; L.t = 9; break; }
      case 'groom': L.mate = mate; L.t = 9 + r() * 6; this.join(mate, 'groomed', c, L.t); break;
      case 'play': L.mate = mate; L.t = 10 + r() * 8; L.chase = true; this.join(mate, 'play', c, L.t, false); break;
      case 'call': L.t = 2.5; c.playAct('roar', 0.9); this.voice(c); this.answer(c); break;
      case 'tag': L.t = 25; L.caught = false; c.playAct('hop', 0.7); c.game.ui.toastNear(c, c.p.name + ' зовёт тебя поиграть в догонялки! Догони и коснись его', 'info'); break;
    }
    this.emote(c, kind === 'groomed' ? 'groom' : kind);
  },
  join(o, kind, mate, t, chase) {
    if (!o || o.dead) return;
    o.wild.state = 'life'; o.wild.life = { kind, t, mate, chase: !!chase }; o.wild.wanderTo = null;
  },
  end(c, why) {
    const w = c.wild, L = w.life;
    w.state = 'wander'; w.life = null; c.resting = false;
    if (!L) return;
    if (L.kind === 'sleep' && why === 'done') c.playAct('brace', 0.6);         // проснулся — потягивается
    if (L.kind === 'sleep' && why === 'startle') { this.emote(c, '!'); c.status.fear = Math.max(c.status.fear || 0, c.p.axes.bravery < 0 ? 2.5 : 0); }
    if (L.kind === 'explore' && L.move && why === 'done') w.home = { x: c.pos.x, z: c.pos.z };
    if (L.kind === 'tag' && !L.caught && why === 'done') c.game.ui.toastNear(c, c.p.name + ' устал убегать и смотрит на тебя', 'info');
    if (L.mate && L.mate.wild && L.mate.wild.life && L.mate.wild.life.mate === c) { L.mate.wild.state = 'wander'; L.mate.wild.life = null; }
  },
  voice(c) {
    const M = G.Meta, pl = c.game.player;
    if (!M || !M.sound || !pl) return;
    const d = c.pos.distanceTo(pl.pos);
    if (d < 60) { try { M.sound(M.voice(c.p), G.clamp(1 - d / 70, 0.15, 0.7), (0.9 + c.wild.r() * 0.2) / Math.sqrt(c.p.size)); } catch (e) {} }
    c.game.fx.ring(c.pos, 0x7fc8ff, 3);
  },
  // сородичи отвечают на зов и подходят ближе
  answer(c) {
    for (const o of c.game.wilds) {
      if (o === c || o.dead || o.wild.isFriend || o.wild.hostile || o.p.species !== c.p.species) continue;
      const d = o.pos.distanceTo(c.pos);
      if (d > 45 || o.wild.state !== 'wander') continue;
      setTimeout(() => {
        if (o.dead || o.wild.hostile) return;
        o.playAct('roar', 0.7); this.voice(o); this.emote(o, 'call');
        if (o.p.axes.sociability > -0.2) o.wild.home = { x: c.pos.x + (o.wild.r() - 0.5) * 6, z: c.pos.z + (o.wild.r() - 0.5) * 6 };
      }, 700 + Math.random() * 1600);
    }
  },

  // ---------- движение (из C.updateWild) ----------
  move(c, dt, towards, away) {
    const w = c.wild, L = w.life, game = c.game, pl = game.player;
    if (!L) return null;
    c.resting = false;
    switch (L.kind) {
      case 'sleep':
        c.resting = true;
        if ((L.zT = (L.zT || 0) - dt) <= 0) { L.zT = 4; this.emote(c, 'sleep'); }
        return { stop: true, mul: 0 };
      case 'rest':
        if (!c.idleAct && !c.act) c.idleAct = { type: 'sit', t: 0, dur: 5 };
        return { stop: true, mul: 0 };
      case 'explore':
        if (!towards(L.to.x, L.to.z, 1.5)) { L.t = Math.min(L.t, 2); if (!c.idleAct) c.idleAct = { type: 'sniff', t: 0, dur: 1.6 }; return { stop: true, mul: 0 }; }
        return { mul: 0.5 };
      case 'sniff':
        if (!towards(L.to.x, L.to.z, 0.8)) {
          if (!c.idleAct) c.idleAct = { type: 'sniff', t: 0, dur: 1.6 };
          if ((L.nT = (L.nT || 0) - dt) <= 0) { L.nT = 2.2; const a = w.r() * Math.PI * 2; L.to = { x: c.pos.x + Math.cos(a) * 2.5, z: c.pos.z + Math.sin(a) * 2.5 }; }
          return { stop: true, mul: 0 };
        }
        return { mul: 0.22 };
      case 'groom': case 'groomed': {
        const m = L.mate; if (!m) return null;
        const stop = 0.6 + c.rig.radius + m.rig.radius;
        if (L.kind === 'groom' && towards(m.pos.x, m.pos.z, stop)) return { mul: 0.35 };
        c.faceTo(m.pos, dt);
        if (!c.idleAct && L.kind === 'groom') c.idleAct = { type: 'sniff', t: 0, dur: 1.6 };
        if ((L.hT = (L.hT || 0) - dt) <= 0) { L.hT = 3.5; if (L.kind === 'groom') this.emote(c, 'groom'); }
        return { stop: true, mul: 0 };
      }
      case 'play': {
        // догонялки: догоняющий и убегающий меняются, когда поймали
        const m = L.mate; if (!m || !m.wild.life) return null;
        const d = c.pos.distanceTo(m.pos);
        if (L.chase) {
          towards(m.pos.x, m.pos.z, 0.2);
          if (d < 1 + c.rig.radius + m.rig.radius) { L.chase = false; m.wild.life.chase = true; c.playAct('hop', 0.6); m.playAct('hop', 0.6); this.emote(c, 'play'); }
          return { mul: 0.95 };
        }
        if (d < 7) away(m.pos.x, m.pos.z); else { if (!c.idleAct) c.idleAct = { type: 'hop', t: 0, dur: 0.7 }; c.faceTo(m.pos, dt); return { stop: true, mul: 0 }; }
        if (Math.hypot(c.pos.x - w.home.x, c.pos.z - w.home.z) > 22) towards(w.home.x, w.home.z);
        return { mul: 0.9 };
      }
      case 'call':
        c.faceTo({ x: c.pos.x + Math.sin(c.yaw), z: c.pos.z + Math.cos(c.yaw) }, dt);
        return { stop: true, mul: 0 };
      case 'tag': {
        if (!pl || pl.dead) return null;
        const d = c.pos.distanceTo(pl.pos);
        if (d < 1.4 + c.rig.radius + pl.rig.radius) { this.caught(c); return { stop: true, mul: 0 }; }
        if (d < 9) away(pl.pos.x, pl.pos.z);
        else { c.faceTo(pl.pos, dt); if (!c.idleAct) c.idleAct = { type: 'hop', t: 0, dur: 0.7 }; return { stop: true, mul: 0 }; }
        const nx = c.pos.x, nz = c.pos.z;
        if (G.inWater(nx, nz) || Math.hypot(nx - w.home.x, nz - w.home.z) > 30) towards(w.home.x, w.home.z);
        return { mul: 0.72 };
      }
    }
    return null;
  },
  caught(c) {
    const w = c.wild, L = w.life, game = c.game;
    if (!L || L.caught) return;
    L.caught = true;
    c.playAct('hop', 0.7); game.fx.hearts(c);
    game.ui.toast('Догнал! ' + c.p.name + ' весело прыгает вокруг тебя. Дружба растёт', 'good', 2.5);
    game.addFriendship(c, 22, 'play');
    if (game.gainXP) game.gainXP(12, 'Игра с ' + c.p.name);
    L.t = 1.5;
  },

  // друзья: «жди тут» / «за мной» (взаимодействие, пока крадёшься)
  toggleStay(game, w) {
    const W = w.wild;
    if (W.stay) { W.stay = null; W.state = 'follow'; game.ui.toast(w.p.name + ' снова идёт за тобой', 'good', 1.5); this.emote(w, '❤'); }
    else { W.stay = { x: w.pos.x, z: w.pos.z }; W.home = { x: w.pos.x, z: w.pos.z }; W.state = 'wander'; game.ui.toast(w.p.name + ' ждёт тебя здесь. Подойди, пригнись и нажми ' + G.keyName(G.Input.bindings.interact) + ', чтобы позвать', 'info', 3); }
  },
};
