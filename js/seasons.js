// Времена года и погода: весна, лето, осень, зима; дождь, туман, гроза, снег.
'use strict';

G.SEASONS = [
  { id: 'spring', name: 'Весна', icon: '🌱', weather: { clear: 0.45, rain: 0.35, fog: 0.12, storm: 0.08 }, msg: 'Пришла весна 🌱 Земля зеленеет, снег тает.' },
  { id: 'summer', name: 'Лето', icon: '☀', weather: { clear: 0.6, rain: 0.12, fog: 0.05, storm: 0.23 }, msg: 'Наступило лето ☀ Жарко: пить хочется чаще, бывают грозы.' },
  { id: 'autumn', name: 'Осень', icon: '🍂', weather: { clear: 0.35, rain: 0.3, fog: 0.25, storm: 0.1 }, msg: 'Пришла осень 🍂 Трава желтеет, часто дожди и туманы.' },
  { id: 'winter', name: 'Зима', icon: '❄', weather: { clear: 0.35, snow: 0.45, fog: 0.2 }, msg: 'Наступила зима ❄ Без меха или перьев холодно: голод растёт быстрее.' },
];
G.DAYS_PER_SEASON = 2;
G.WEATHER_NAMES = { clear: 'Ясно', rain: 'Дождь', fog: 'Туман', storm: 'Гроза', snow: 'Снегопад' };
G.WEATHER_ICONS = { clear: '', rain: '🌧', fog: '🌫', storm: '⛈', snow: '🌨' };
G.WEATHER_MSG = {
  rain: 'Начинается дождь. После него останутся лужи — из них можно пить.',
  fog: 'Опустился густой туман: тебя хуже видно, но и ты видишь хуже.',
  storm: 'Гроза! Берегись молний — особенно в небе.',
  snow: 'Пошёл снег.',
};

G.Seasons = {
  // Земля: снег ложится на ровные места, осенью трава желтеет, летом выгорает, весной сочнее.
  patchGround(world, mat) {
    const U = world.seasonU = { uSnow: { value: 0 }, uAutumn: { value: 0 }, uDry: { value: 0 }, uLush: { value: 0 } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSeason;\nvarying vec3 vSeason;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeason = aSeason;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeason;\nuniform float uSnow;\nuniform float uAutumn;\nuniform float uDry;\nuniform float uLush;')
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'float gr = vSeason.y;',
          'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.6, 1.0, 0.42) + vec3(0.05, 0.02, 0.0), uAutumn * gr);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.2, 1.12, 0.75), uDry * gr);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 1.28, 0.92), uLush * gr);',
          'float sn = clamp(max(vSeason.z, uSnow * (0.3 + 0.7 * vSeason.x)), 0.0, 1.0);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.78, 0.86), sn * 0.88);',
        ].join('\n'));
    };
  },
  season(world) { return G.SEASONS[Math.floor((world.day || 0) / G.DAYS_PER_SEASON) % 4]; },
  // Погода там, где стоит существо: в пустыне сухо, в тундре вместо дождя снег.
  localKind(world, x, z) {
    const k = world.weather.kind || 'clear', zone = G.zoneAt(x, z);
    if (zone === 'desert' && (k === 'rain' || k === 'snow' || k === 'storm')) return 'clear';
    if (zone === 'tundra' && (k === 'rain' || k === 'storm')) return 'snow';
    if (this.season(world).id === 'winter' && k === 'rain') return 'snow';
    return k;
  },
  label(world) {
    const s = this.season(world), k = world.weatherHere || 'clear';
    return s.icon + ' ' + s.name + ', день ' + ((world.day || 0) + 1) + (k !== 'clear' ? ' · ' + G.WEATHER_ICONS[k] + ' ' + G.WEATHER_NAMES[k] : '');
  },
  // Холодно ли существу здесь (для голода) и жарко ли (для жажды).
  cold(c) {
    const W = c.game.world; if (!W) return false;
    const fur = c.p.skin === 'fur' || c.p.skin === 'feathers' || c.p.element === 'fire' || c.p.materials.indexOf('fire') >= 0 || c.p.materials.indexOf('ice') >= 0;
    const z = G.zoneAt(c.pos.x, c.pos.z);
    if (z === 'volcano') return false;
    return !fur && (this.season(W).id === 'winter' || z === 'tundra');
  },
  hot(c) {
    const W = c.game.world; if (!W) return false;
    const z = G.zoneAt(c.pos.x, c.pos.z);
    const scaly = c.p.skin === 'scales' || c.p.element === 'fire';
    return !scaly && (z === 'desert' || z === 'volcano' || (this.season(W).id === 'summer' && W.daylight > 0.6));
  },
};

// Небо: после обычного расчёта дня и ночи — цвет времени года, туман погоды, вспышки молний.
(function () {
  const base = G.World.prototype.updateSky;
  const tmp = new THREE.Color();
  G.World.prototype.updateSky = function (dt, px, pz) {
    const prev = this.dayTime;
    base.call(this, dt, px, pz);
    if (this.day == null) this.day = 0;
    if (this.dayTime < prev - 0.5) {
      const was = G.Seasons.season(this);
      this.day++;
      const now = G.Seasons.season(this);
      const game = G.game;
      if (game && game.ui && now !== was) game.ui.toast(now.msg, 'info', 6);
      if (G.Meta && game) G.Meta.onNewDay(game);
    }
    const s = G.Seasons.season(this), U = this.seasonU, k = this.weatherHere || 'clear';
    if (U) {
      const go = (u, want, rate) => { u.value += G.clamp(want - u.value, -rate * dt, rate * dt); };
      go(U.uSnow, s.id === 'winter' ? (k === 'snow' ? 1 : 0.7) : k === 'snow' ? 0.4 : 0, k === 'snow' ? 0.03 : 0.012);
      go(U.uAutumn, s.id === 'autumn' ? 1 : 0, 0.01);
      go(U.uDry, s.id === 'summer' ? 0.8 : 0, 0.01);
      go(U.uLush, s.id === 'spring' ? 0.8 : 0, 0.01);
      if (this.water) this.water.material.color.setHex(0x123f5c).lerp(tmp.setHex(0x6a8aa0), U.uSnow.value * 0.5);
    }
    // цвет неба по сезону
    const day = this.daylight;
    if (s.id === 'winter') { this.scene.background.lerp(tmp.setHex(0x5a6478), 0.25 * day); this.scene.fog.color.lerp(tmp, 0.3 * day); }
    if (s.id === 'autumn') { this.scene.background.lerp(tmp.setHex(0x5a4636), 0.15 * day); this.scene.fog.color.lerp(tmp, 0.15 * day); }
    // туман: погода и вечный туман болота
    const swamp = G.zoneWeights(px, pz).swamp || 0;
    const want = ({ fog: 2.6, storm: 1.4, rain: 1.25, snow: 1.7 }[k] || 1) * (1 + swamp * 0.9);
    this.fogMul = G.damp(this.fogMul || 1, want, 0.6, dt);
    this.scene.fog.density *= this.fogMul;
    if (swamp > 0.3) this.scene.fog.color.lerp(tmp.setHex(0x2a3a2a), swamp * 0.4);
    // молния
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 5);
      this.hemi.intensity += this.flash * 1.8;
      this.scene.background.lerp(tmp.setHex(0xdfe8ff), this.flash * 0.6);
    }
    // лава мерцает
    if (this.lava) this.lava.mesh.material.color.setHSL(0.04 + Math.sin(this.time * 1.3) * 0.01, 1, 0.5 + Math.sin(this.time * 2.1) * 0.05);
  };
})();

// Погода сменяется раз в несколько минут; вероятности зависят от времени года.
G.World.prototype.updateWeather = function (dt, px, pz) {
  const W = this.weather, game = G.game;
  if (!W.kind) { W.kind = 'clear'; W.k = 0; W.next = 120 + Math.random() * 90; }
  W.next -= dt;
  if (W.next <= 0) {
    const tbl = G.Seasons.season(this).weather;
    let roll = Math.random(), kind = 'clear';
    for (const key in tbl) { roll -= tbl[key]; if (roll <= 0) { kind = key; break; } }
    W.kind = kind;
    W.next = kind === 'clear' ? 150 + Math.random() * 120 : 70 + Math.random() * 50;
    const here = G.Seasons.localKind(this, px, pz);
    if (game && game.ui && here !== 'clear' && G.WEATHER_MSG[here]) game.ui.toast(G.WEATHER_MSG[here], 'info', 4);
  }
  const here = this.weatherHere = G.Seasons.localKind(this, px, pz);
  const wet = here === 'rain' || here === 'storm', snow = here === 'snow';
  W.k = G.clamp(W.k + ((wet || snow) ? dt * 0.3 : -dt * 0.25), 0, 1);
  W.rain = wet ? W.k : 0;
  // лужи появляются вокруг игрока
  if (wet) {
    W.pT = (W.pT || 0) - dt;
    if (W.pT <= 0 && this.puddles.length < 14) {
      W.pT = 3;
      for (let t = 0; t < 12; t++) {
        const a = Math.random() * 6.28, d = 6 + Math.random() * 30, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
        const h = G.heightAt(x, z);
        if (h < G.WATER_Y + 0.5 || Math.abs(G.heightAt(x + 1.5, z) - h) > 0.35 || Math.abs(G.heightAt(x, z + 1.5) - h) > 0.35) continue;
        if (this.puddles.some(p => Math.hypot(p.x - x, p.z - z) < 6)) continue;
        const mesh = new THREE.Mesh(this.puddleGeo, this.puddleMat); mesh.position.set(x, h + 0.04, z); mesh.scale.setScalar(0.01); this.scene.add(mesh);
        const pd = { x, z, r: 0.01, max: 1.2 + Math.random() * 1.4, mesh }; this.puddles.push(pd); this.shore.push(pd); break;
      }
    }
  }
  for (let i = this.puddles.length - 1; i >= 0; i--) {
    const p = this.puddles[i];
    p.r = wet ? Math.min(p.max, p.r + dt * 0.3) : p.r - dt * 0.012;
    p.mesh.scale.set(Math.max(0.01, p.r), 1, Math.max(0.01, p.r * 0.8));
    if (p.r <= 0.05 && !wet) { this.scene.remove(p.mesh); this.puddles.splice(i, 1); const k = this.shore.indexOf(p); if (k >= 0) this.shore.splice(k, 1); }
  }
  // капли или снежинки вокруг игрока
  this.rain.visible = W.k > 0.01;
  if (this.rain.visible) {
    const m = this.rain.material;
    if (snow !== this._snowLook) { this._snowLook = snow; m.color.setHex(snow ? 0xf2f6ff : 0x9fc8ff); m.size = snow ? 0.24 : 0.12; }
    m.opacity = W.k * (snow ? 0.85 : 0.6);
    const a = this.rain.geometry.attributes.position.array, b = this.rainPos, y0 = Math.max(G.heightAt(px, pz), G.WATER_Y);
    const fall = snow ? 3.2 : here === 'storm' ? 30 : 22, t = this.time;
    for (let i = 0; i < a.length; i += 3) {
      b[i + 1] -= dt * fall; if (b[i + 1] < 0) b[i + 1] += 30;
      a[i] = px + b[i] + (snow ? Math.sin(t * 0.8 + i) * 0.8 : here === 'storm' ? b[i + 1] * 0.25 : 0); a[i + 1] = y0 + b[i + 1]; a[i + 2] = pz + b[i + 2] + (snow ? Math.cos(t * 0.6 + i * 0.7) * 0.8 : 0);
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }
  // молнии в грозу
  if (here === 'storm' && W.k > 0.5 && game && game.player) {
    W.boltT = (W.boltT == null ? 4 : W.boltT) - dt;
    if (W.boltT <= 0) { W.boltT = 3 + Math.random() * 7; this.lightning(game, px, pz); }
  }
};

G.World.prototype.lightning = function (game, px, pz) {
  const pl = game.player;
  let at = null, victim = null;
  // летящих высоко бьёт чаще
  if (pl && !pl.dead && pl.buff.fly > 0 && pl.pos.y - G.heightAt(pl.pos.x, pl.pos.z) > 12 && Math.random() < 0.3) { at = pl.pos.clone(); victim = pl; }
  if (!at) { const a = Math.random() * 6.28, d = 10 + Math.random() * 40; at = new THREE.Vector3(px + Math.cos(a) * d, 0, pz + Math.sin(a) * d); at.y = Math.max(G.heightAt(at.x, at.z), G.WATER_Y); }
  this.flash = 1;
  const from = at.clone(); from.y += 70; from.x += (Math.random() - 0.5) * 12;
  game.fx.beam(from, at, 0xeef4ff);
  game.fx.ring(at, 0xdfe8ff, 3); game.fx.burst(at.clone().add(new THREE.Vector3(0, 0.5, 0)), 0xdfe8ff, 26, 8);
  const d = pl ? Math.hypot(at.x - pl.pos.x, at.z - pl.pos.z) : 30;
  setTimeout(() => { G.Audio.noise(1.6, 0.35, 220); G.Audio.tone(55, 1.2, 'sawtooth', 0.06, 0.6); }, Math.min(2500, d * 25));
  const list = [pl].concat(game.wilds).filter(c => c && !c.dead && (c === victim || c.pos.distanceTo(at) < 3.5));
  for (const c of list) {
    if (c.isPlayer && G.Meta && G.Meta.peaceful()) continue;
    c.damage(20 + c.maxHp() * 0.12, null, { color: 0xdfe8ff, knock: 4 });
    c.applyStatus('stun', 1.2);
    if (c.isPlayer) { game.ui.toast('В тебя ударила молния!', 'bad', 2.5); if (c.buff.fly > 0) c.endFlight(); }
  }
};
