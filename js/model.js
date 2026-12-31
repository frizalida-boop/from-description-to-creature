// Сборка low-poly модели существа из паспорта и процедурная анимация.
'use strict';

G.glowTexture = (function () {
  let tex = null;
  return function () {
    if (tex) return tex;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    tex = new THREE.CanvasTexture(c);
    return tex;
  };
})();

G.buildModel = function (p) {
  if (p.drawing && G.buildDrawnModel) {
    try { const rig = G.buildDrawnModel(p); if (rig) return rig; } catch (e) { console.warn('Модель из рисунка не собралась', e); }
  }
  if (p.parts3d && p.parts3d.npc && G.Assets && G.Assets.npcReady) {
    try { const rig = G.buildNpcModel(p); if (rig) return rig; } catch (e) { console.warn('Модель со скелетом не собралась', e); }
  }
  if (p.parts3d && G.Assets && G.Assets.ready) {
    try { const rig = G.buildModelFromParts(p); if (rig) return rig; } catch (e) { console.warn('Детали Blender не собрались, рисую процедурно', e); }
  }
  return G.buildProceduralModel(p);
};

G.buildProceduralModel = function (p) {
  const r = G.rng(G.hash(p.text + '#model#' + p.seed));
  const mats = [];
  const rainbowHues = [0, 0.08, 0.16, 0.33, 0.55, 0.7, 0.82];
  let rbI = 0;

  function makeMat(hex, opt) {
    opt = opt || {};
    if (p.colors.rainbow && !opt.keep) { const c = new THREE.Color(); c.setHSL(rainbowHues[rbI++ % rainbowHues.length], 0.75, 0.6); hex = c.getHex(); }
    const skin = opt.skin || p.skin;
    const m = new THREE.MeshStandardMaterial({ color: hex, flatShading: true, roughness: 0.85, metalness: 0 });
    if (skin === 'scales') { m.roughness = 0.45; m.metalness = 0.15; }
    if (skin === 'metal') { m.roughness = 0.3; m.metalness = 0.75; }
    if (skin === 'stone') { m.roughness = 1; }
    if (skin === 'crystal') { m.roughness = 0.15; m.metalness = 0.1; m.transparent = true; m.opacity = 0.82; m.emissive = new THREE.Color(hex).multiplyScalar(0.25); }
    if (skin === 'slime') { m.roughness = 0.2; m.transparent = true; m.opacity = 0.85; }
    if (p.element === 'shadow') { m.color.multiplyScalar(0.55); m.emissive = new THREE.Color(0x3a1a6a); m.emissiveIntensity = 0.5; }
    if (p.element === 'ice') { m.color.lerp(new THREE.Color(0xbfefff), 0.35); }
    if (opt.glow) { m.emissive = new THREE.Color(opt.glowColor || hex); m.emissiveIntensity = opt.glow; }
    if (opt.dark) { m.color.multiplyScalar(0.25); }
    m.userData.baseEmissive = m.emissive.clone();
    m.userData.baseEmissiveIntensity = m.emissiveIntensity;
    m.userData.baseOpacity = m.opacity;
    mats.push(m);
    return m;
  }

  const glowAmt = p.glow ? 0.55 : 0;
  const elementGlow = p.element === 'fire' ? 0xff6a1a : (p.element === 'ice' ? 0x8fe8ff : null);
  const mBody = makeMat(p.colors.primary, { glow: p.glow ? 0.18 : (p.element === 'fire' ? 0.25 : 0), glowColor: elementGlow || p.colors.primary });
  const mAccent = makeMat(p.colors.secondary, { glow: p.glow || elementGlow ? 0.7 : 0, glowColor: elementGlow || p.colors.secondary });
  const mDark = makeMat(0x1a1420, { keep: true, skin: 'fur' });
  const mEye = makeMat(p.glow ? 0xffffff : 0x111111, { keep: true, skin: 'fur', glow: p.glow ? 1.2 : 0, glowColor: p.glow ? p.colors.secondary : 0 });
  const mWhite = makeMat(0xffffff, { keep: true, skin: 'fur' });
  const mHorn = makeMat(p.parts.horns === 'unicorn' ? 0xffe9a8 : 0xe8dcc0, { keep: true, skin: 'stone', glow: p.glow ? 0.5 : 0, glowColor: 0xffe9a8 });

  const ico = (rad, det, m) => new THREE.Mesh(new THREE.IcosahedronGeometry(rad, det == null ? 1 : det), m);
  const cone = (rad, h, seg, m) => new THREE.Mesh(new THREE.ConeGeometry(rad, h, seg || 5), m);
  const cyl = (r1, r2, h, seg, m) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 5), m);
  const box = (x, y, z, m) => new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m);
  const add = (parent, mesh, x, y, z) => { mesh.position.set(x || 0, y || 0, z || 0); mesh.castShadow = true; parent.add(mesh); return mesh; };

  const group = new THREE.Group();
  const scaleG = new THREE.Group(); group.add(scaleG);
  scaleG.scale.setScalar(p.size);
  const bodyG = new THREE.Group(); scaleG.add(bodyG);
  const rig = { group, scaleG, bodyG, headG: null, legs: [], arms: [], tails: [], ears: [], wings: [], segments: [], fins: [], mats, body: p.body, radius: 0.55 * p.size, height: 1 * p.size, eyeH: 0.8 };

  function addEyes(headG, x, y, z, rad) {
    rad = rad || 0.055;
    for (const s of [-1, 1]) {
      const w = add(headG, ico(rad * 1.25, 0, mWhite), s * x, y, z);
      w.scale.z = 0.6;
      add(headG, ico(rad, 0, mEye), s * x, y, z + rad * 0.55);
    }
  }
  function addEars(headG, type, sx, y, z) {
    if (type === 'none') return;
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * sx, y, z); headG.add(piv);
      let e;
      if (type === 'pointy') { e = add(piv, cone(0.08, 0.24, 4, mBody), 0, 0.11, 0); add(piv, cone(0.04, 0.12, 4, mAccent), 0, 0.15, 0.025); }
      else if (type === 'round') { e = add(piv, ico(0.085, 0, mBody), 0, 0.05, 0); e.scale.z = 0.5; }
      else if (type === 'long') { e = add(piv, ico(0.07, 1, mBody), 0, 0.24, 0); e.scale.set(0.8, 3.6, 0.45); }
      else if (type === 'floppy') { e = add(piv, box(0.1, 0.22, 0.04, mAccent), s * 0.04, -0.09, 0); piv.rotation.z = s * 0.4; }
      else if (type === 'tufts') { e = add(piv, cone(0.05, 0.16, 3, mAccent), 0, 0.07, 0); piv.rotation.z = -s * 0.3; }
      piv.userData.side = s; piv.userData.type = type;
      rig.ears.push(piv);
    }
  }
  function addHorns(headG, type, y, z) {
    if (type === 'unicorn') { const h = add(headG, cone(0.05, 0.42, 6, mHorn), 0, y + 0.18, z + 0.08); h.rotation.x = 0.45; }
    else if (type === 'two') { for (const s of [-1, 1]) { const h = add(headG, cone(0.045, 0.26, 5, mHorn), s * 0.1, y + 0.12, z - 0.04); h.rotation.x = -0.5; h.rotation.z = -s * 0.25; } }
    else if (type === 'antlers') {
      for (const s of [-1, 1]) {
        const a = new THREE.Group(); a.position.set(s * 0.1, y + 0.08, z - 0.02); a.rotation.z = -s * 0.5; headG.add(a);
        add(a, cyl(0.02, 0.03, 0.4, 4, mHorn), 0, 0.2, 0);
        const b1 = add(a, cyl(0.015, 0.02, 0.2, 4, mHorn), s * 0.06, 0.28, 0.03); b1.rotation.z = -s * 0.8;
        const b2 = add(a, cyl(0.015, 0.02, 0.16, 4, mHorn), -s * 0.04, 0.34, 0); b2.rotation.z = s * 0.7;
      }
    }
  }
  function addDecor(headG, headR, neckParent, neckPos) {
    const d = p.parts.decor;
    if (d.indexOf('hat') >= 0) { add(headG, cyl(headR * 0.9, headR * 0.9, 0.02, 8, mAccent), 0, headR * 0.85, 0); add(headG, cone(headR * 0.55, headR * 1.3, 8, mAccent), 0, headR * 1.5, 0); }
    if (d.indexOf('crown') >= 0) {
      const mGold = makeMat(0xffc83a, { keep: true, skin: 'metal', glow: 0.2, glowColor: 0xffc83a });
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(headG, cone(0.035, 0.12, 4, mGold), Math.cos(a) * headR * 0.5, headR * 0.95, Math.sin(a) * headR * 0.5); }
    }
    if (d.indexOf('bow') >= 0) { for (const s of [-1, 1]) { const b = add(headG, cone(0.06, 0.12, 4, makeMat(0xff4f8a, { keep: true })), s * 0.07, headR * 0.85, -0.05); b.rotation.z = s * Math.PI / 2; } }
    if (d.indexOf('glasses') >= 0) { for (const s of [-1, 1]) { const g = add(headG, new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 4, 10), mDark), s * 0.1, 0.05, headR * 0.95); } }
    if (d.indexOf('scarf') >= 0 && neckParent) { const t = add(neckParent, new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 5, 10), makeMat(0xe0453a, { keep: true })), neckPos.x, neckPos.y, neckPos.z); t.rotation.x = Math.PI / 2 + 0.4; }
  }
  function addPattern(parent, rx, ry, rz, cy, cz) {
    const pat = p.parts.decor.indexOf('spots') >= 0 ? 'spots' : p.parts.decor.indexOf('stripes') >= 0 ? 'stripes' : p.parts.pattern;
    if (!pat) return;
    if (pat === 'spots') {
      for (let i = 0; i < 7; i++) {
        const a = r.range(0.3, Math.PI - 0.3), b = r.range(-1, 1);
        const sp = add(parent, ico(0.07, 0, mAccent), Math.cos(a) * rx * 0.97, cy + Math.sin(a) * ry * 0.97, cz + b * rz * 0.7);
        sp.scale.set(1, 0.45, 1);
      }
    } else {
      for (let i = -2; i <= 2; i++) { const st = add(parent, box(rx * 2.05, 0.05, 0.07, mAccent), 0, cy + ry * 0.55, cz + i * rz * 0.3); st.scale.y = 1; }
    }
  }
  function addHalo(parent, y, s) {
    if (!p.glow && p.element !== 'fire') return;
    const sm = new THREE.SpriteMaterial({ map: G.glowTexture(), color: p.element === 'fire' ? 0xff8a3a : p.colors.secondary, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    const spr = new THREE.Sprite(sm); spr.scale.set(s, s, s); spr.position.y = y; parent.add(spr);
    rig.halo = spr;
  }

  const P = p.parts;

  if (p.body === 'quadruped') {
    const L = P.low ? 0.22 : 0.42;
    bodyG.position.y = L + 0.28;
    const torso = add(bodyG, ico(0.4, 1, mBody), 0, 0, 0); torso.scale.set(0.82, 0.75, 1.3);
    const belly = add(bodyG, ico(0.3, 1, mAccent), 0, -0.1, 0.05); belly.scale.set(0.8, 0.6, 1.4);
    addPattern(bodyG, 0.33, 0.3, 0.5, 0, 0);
    if (P.shell) { const sh = add(bodyG, new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mAccent), 0, -0.02, 0); sh.scale.set(1, 0.85, 1.25); }
    if (P.spikes) for (let i = 0; i < 9; i++) { const a = r.range(-1.2, 1.2), z = r.range(-0.45, 0.35); const s = add(bodyG, cone(0.05, 0.22, 4, mDark), Math.sin(a) * 0.32, Math.cos(a) * 0.28 + 0.02, z); s.rotation.z = -a; }
    const headG = new THREE.Group(); headG.position.set(0, 0.26, 0.58); bodyG.add(headG); rig.headG = headG;
    add(headG, ico(0.25, 1, mBody), 0, 0, 0);
    if (P.snout > 0.2) { const sn = add(headG, cone(0.13, 0.32 * P.snout, 5, mBody), 0, -0.05, 0.2 + 0.1 * P.snout); sn.rotation.x = Math.PI / 2; add(headG, ico(0.04, 0, mDark), 0, -0.04, 0.22 + 0.26 * P.snout); }
    addEyes(headG, 0.11, 0.06, 0.19);
    addEars(headG, P.ears, 0.13, 0.17, -0.02);
    addHorns(headG, P.horns, 0.15, 0.05);
    addDecor(headG, 0.25, bodyG, { x: 0, y: 0.2, z: 0.42 });
    if (P.mane) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const m = add(headG, cone(0.08, 0.2, 4, mAccent), Math.cos(a) * 0.22, Math.sin(a) * 0.22, -0.08); m.lookAt(new THREE.Vector3(Math.cos(a) * 2, Math.sin(a) * 2, -0.3)); m.rotateX(Math.PI / 2); }
    const legLen = L + 0.18;
    [[-0.2, 0.36, 0], [0.2, 0.36, Math.PI], [-0.2, -0.38, Math.PI], [0.2, -0.38, 0]].forEach(([x, z, ph]) => {
      const piv = new THREE.Group(); piv.position.set(x, -0.12, z); bodyG.add(piv);
      add(piv, cyl(0.07, 0.055, legLen, 5, mBody), 0, -legLen / 2, 0);
      add(piv, ico(0.075, 0, P.low ? mBody : mAccent), 0, -legLen, 0.03).scale.set(1, 0.6, 1.3);
      rig.legs.push({ pivot: piv, phase: ph });
    });
    const tg = new THREE.Group(); tg.position.set(0, 0.12, -0.6); bodyG.add(tg);
    if (P.tail === 'bushy') { const t = add(tg, cone(0.15, 0.62, 6, mBody), 0, 0.12, -0.25); t.rotation.x = -Math.PI / 2 + 0.6; const tip = add(tg, cone(0.08, 0.2, 6, mAccent), 0, 0.31, -0.5); tip.rotation.x = -Math.PI / 2 + 0.6; }
    else if (P.tail === 'thin') { const t = add(tg, cyl(0.025, 0.04, 0.6, 4, mBody), 0, 0.15, -0.22); t.rotation.x = -0.9; add(tg, ico(0.04, 0, mAccent), 0, 0.33, -0.36); }
    else if (P.tail === 'long') { const t = add(tg, cone(0.12, 0.9, 5, mBody), 0, -0.05, -0.42); t.rotation.x = -Math.PI / 2 - 0.15; }
    else if (P.tail === 'puff') { add(tg, ico(0.1, 0, mWhite), 0, 0.03, -0.02); }
    else if (P.tail === 'stub') { const t = add(tg, cone(0.07, 0.16, 4, mBody), 0, 0.03, -0.06); t.rotation.x = -Math.PI / 2 + 0.4; }
    rig.tails.push(tg);
    if (P.wings) addWings(bodyG, 0.28, 0.22, 0.1, 1);
    rig.eyeH = (L + 0.28 + 0.3);
    rig.height = (L + 0.75) * p.size;
    rig.radius = 0.6 * p.size;
    addHalo(bodyG, 0.1, 3.2);
  } else if (p.body === 'biped') {
    const L = 0.48;
    bodyG.position.y = L;
    const torso = add(bodyG, ico(0.36, 1, mBody), 0, 0.38, 0); torso.scale.set(0.95, 1.15, 0.75);
    const belly = add(bodyG, ico(0.27, 1, mAccent), 0, 0.33, 0.1); belly.scale.set(0.9, 1.1, 0.6);
    addPattern(bodyG, 0.32, 0.4, 0.25, 0.38, 0);
    if (P.spikes) for (let i = 0; i < 6; i++) { const s = add(bodyG, cone(0.05, 0.2, 4, mDark), 0, 0.2 + i * 0.1, -0.24); s.rotation.x = -1.2; }
    const headG = new THREE.Group(); headG.position.set(0, 0.92, 0.03); bodyG.add(headG); rig.headG = headG;
    add(headG, ico(0.27, 1, mBody), 0, 0, 0);
    if (P.snout > 0.2) { const sn = add(headG, cone(0.1, 0.2 * P.snout + 0.05, 5, mAccent), 0, -0.06, 0.26); sn.rotation.x = Math.PI / 2; }
    addEyes(headG, 0.1, 0.05, 0.22);
    addEars(headG, P.ears, 0.2, 0.12, 0);
    addHorns(headG, P.horns, 0.18, 0.02);
    addDecor(headG, 0.27, bodyG, { x: 0, y: 0.72, z: 0 });
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * 0.15, 0.02, 0); bodyG.add(piv);
      add(piv, cyl(0.09, 0.07, L, 5, mBody), 0, -L / 2, 0);
      add(piv, ico(0.09, 0, mAccent), 0, -L, 0.05).scale.set(1, 0.55, 1.4);
      rig.legs.push({ pivot: piv, phase: s > 0 ? 0 : Math.PI });
      const arm = new THREE.Group(); arm.position.set(s * 0.36, 0.62, 0); bodyG.add(arm);
      add(arm, cyl(0.065, 0.05, 0.42, 5, mBody), 0, -0.21, 0);
      add(arm, ico(0.07, 0, mAccent), 0, -0.44, 0);
      arm.rotation.z = s * 0.15;
      rig.arms.push({ pivot: arm, phase: s > 0 ? Math.PI : 0, side: s });
    }
    if (P.tail !== 'none') { const tg = new THREE.Group(); tg.position.set(0, 0.15, -0.25); bodyG.add(tg); const t = add(tg, cyl(0.025, 0.045, 0.6, 4, mBody), 0, 0.1, -0.25); t.rotation.x = -1.1; rig.tails.push(tg); }
    if (P.wings) addWings(bodyG, 0.2, 0.62, -0.15, 1);
    rig.eyeH = L + 0.95;
    rig.height = (L + 1.25) * p.size;
    rig.radius = 0.45 * p.size;
    addHalo(bodyG, 0.6, 3.2);
  } else if (p.body === 'bird') {
    const L = 0.3;
    bodyG.position.y = L + 0.3;
    const torso = add(bodyG, ico(0.4, 1, mBody), 0, 0, 0); torso.scale.set(0.85, 0.9, 1.05);
    const belly = add(bodyG, ico(0.3, 1, mAccent), 0, -0.08, 0.12); belly.scale.set(0.85, 0.85, 0.9);
    const headG = new THREE.Group(); headG.position.set(0, 0.36, 0.22); bodyG.add(headG); rig.headG = headG;
    add(headG, ico(0.24, 1, mBody), 0, 0, 0);
    if (!P.batWings) { const bk = add(headG, cone(0.07, 0.2, 4, makeMat(0xffb43a, { keep: true })), 0, -0.04, 0.27); bk.rotation.x = Math.PI / 2; }
    else { const sn = add(headG, cone(0.09, 0.14, 5, mBody), 0, -0.05, 0.24); sn.rotation.x = Math.PI / 2; }
    addEyes(headG, 0.1, 0.05, 0.18, p.species === 'owl' ? 0.075 : 0.05);
    addEars(headG, P.ears, 0.13, 0.17, -0.02);
    addHorns(headG, P.horns, 0.14, 0.02);
    addDecor(headG, 0.24, bodyG, { x: 0, y: 0.25, z: 0.15 });
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * 0.13, -0.28, 0.02); bodyG.add(piv);
      add(piv, cyl(0.025, 0.025, L, 4, makeMat(0xffb43a, { keep: true })), 0, -L / 2, 0);
      add(piv, box(0.1, 0.02, 0.14, makeMat(0xffb43a, { keep: true })), 0, -L, 0.04);
      rig.legs.push({ pivot: piv, phase: s > 0 ? 0 : Math.PI });
    }
    const tg = new THREE.Group(); tg.position.set(0, 0.05, -0.38); bodyG.add(tg);
    for (let i = -1; i <= 1; i++) { const f = add(tg, box(0.1, 0.02, 0.35, mAccent), i * 0.07, 0, -0.15); f.rotation.y = i * 0.25; f.rotation.x = 0.3; }
    rig.tails.push(tg);
    addWings(bodyG, 0.32, 0.08, 0, 1.25);
    rig.eyeH = L + 0.7;
    rig.height = (L + 0.9) * p.size;
    rig.radius = 0.45 * p.size;
    addHalo(bodyG, 0.1, 3);
  } else if (p.body === 'serpent') {
    bodyG.position.y = 0.2;
    const N = 10;
    for (let i = 0; i < N; i++) {
      const rad = 0.2 * (1 - i / N * 0.6);
      const seg = add(bodyG, ico(rad, 1, i % 2 ? mBody : (p.parts.pattern || p.parts.decor.length ? mAccent : mBody)), 0, 0, -i * 0.26);
      seg.scale.set(1, 0.85, 1.25);
      rig.segments.push(seg);
    }
    if (P.spikes) rig.segments.forEach((s, i) => { if (i > 0 && i % 2 === 0) { const c = add(s, cone(0.05, 0.18, 4, mDark), 0, 0.18, 0); } });
    const headG = new THREE.Group(); headG.position.set(0, 0.1, 0.25); bodyG.add(headG); rig.headG = headG;
    const hd = add(headG, ico(0.24, 1, mBody), 0, 0, 0); hd.scale.set(1, 0.75, 1.3);
    addEyes(headG, 0.13, 0.1, 0.15);
    const tongue = add(headG, box(0.03, 0.01, 0.16, makeMat(0xff4f6a, { keep: true })), 0, -0.06, 0.34);
    addEars(headG, P.ears, 0.13, 0.15, -0.02);
    addHorns(headG, P.horns, 0.12, 0);
    addDecor(headG, 0.22, null, null);
    if (P.wings) addWings(bodyG, 0.18, 0.15, -0.3, 0.9);
    rig.eyeH = 0.45;
    rig.height = 0.55 * p.size;
    rig.radius = 0.45 * p.size;
    addHalo(bodyG, 0.1, 3);
  } else if (p.body === 'insect') {
    const L = 0.32;
    bodyG.position.y = L;
    const thorax = add(bodyG, ico(0.2, 1, mBody), 0, 0, 0); thorax.scale.set(1, 0.85, 1.1);
    const abd = add(bodyG, ico(0.3, 1, P.shell ? mAccent : mBody), 0, 0.03, -0.42); abd.scale.set(0.95, 0.8, 1.35);
    if (P.shell) { const sh = add(bodyG, new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mAccent), 0, 0.03, -0.3); sh.scale.set(1, 0.8, 1.6); }
    addPattern(bodyG, 0.25, 0.22, 0.3, 0.03, -0.42);
    const headG = new THREE.Group(); headG.position.set(0, 0.05, 0.28); bodyG.add(headG); rig.headG = headG;
    add(headG, ico(0.17, 1, mBody), 0, 0, 0);
    addEyes(headG, 0.09, 0.04, 0.12, 0.06);
    for (const s of [-1, 1]) { const a = add(headG, cyl(0.01, 0.012, 0.35, 3, mDark), s * 0.06, 0.2, 0.08); a.rotation.z = -s * 0.4; a.rotation.x = 0.4; add(headG, ico(0.03, 0, mAccent), s * 0.13, 0.35, 0.15); }
    addHorns(headG, P.horns, 0.1, 0);
    addDecor(headG, 0.17, null, null);
    const pairs = P.legs === 8 ? 4 : 3;
    for (let i = 0; i < pairs; i++) for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * 0.15, -0.05, 0.12 - i * 0.13); bodyG.add(piv);
      const up = add(piv, cyl(0.02, 0.02, 0.28, 3, mDark), s * 0.12, 0.02, 0); up.rotation.z = -s * 1.1;
      const lo = add(piv, cyl(0.018, 0.012, 0.32, 3, mDark), s * 0.25, -0.14, 0); lo.rotation.z = s * 0.35;
      rig.legs.push({ pivot: piv, phase: (i % 2 === 0) === (s > 0) ? 0 : Math.PI, insect: true });
    }
    if (P.wings) {
      for (const s of [-1, 1]) {
        const piv = new THREE.Group(); piv.position.set(s * 0.08, 0.15, -0.05); bodyG.add(piv);
        const wm = makeMat(p.colors.secondary, { glow: p.glow ? 0.6 : 0.15, glowColor: p.colors.secondary });
        wm.transparent = true; wm.opacity = 0.75; wm.side = THREE.DoubleSide; wm.userData.baseOpacity = 0.75;
        const w1 = add(piv, box(0.6, 0.01, 0.45, wm), s * 0.32, 0, 0.1);
        const w2 = add(piv, box(0.45, 0.01, 0.35, wm), s * 0.25, 0, -0.3);
        piv.userData.side = s;
        rig.wings.push(piv);
      }
    }
    rig.eyeH = L + 0.25;
    rig.height = (L + 0.4) * p.size;
    rig.radius = 0.45 * p.size;
    addHalo(bodyG, 0, 2.6);
  } else { // fish
    bodyG.position.y = 0.7;
    const torso = add(bodyG, ico(0.4, 1, mBody), 0, 0, 0); torso.scale.set(0.7, 0.95, 1.4);
    const belly = add(bodyG, ico(0.3, 1, mAccent), 0, -0.12, 0.05); belly.scale.set(0.7, 0.7, 1.4);
    addPattern(bodyG, 0.28, 0.38, 0.5, 0, 0);
    const headG = new THREE.Group(); headG.position.set(0, 0.05, 0.45); bodyG.add(headG); rig.headG = headG;
    addEyes(headG, 0.2, 0.08, 0.05, 0.07);
    addHorns(headG, P.horns, 0.2, 0);
    addDecor(headG, 0.3, null, null);
    const tg = new THREE.Group(); tg.position.set(0, 0, -0.55); bodyG.add(tg);
    const tf = add(tg, cone(0.3, 0.45, 3, mAccent), 0, 0, -0.18); tf.rotation.x = -Math.PI / 2; tf.scale.set(0.15, 1, 1.4);
    rig.tails.push(tg);
    const dorsal = add(bodyG, cone(0.2, 0.3, 3, mAccent), 0, 0.42, -0.1); dorsal.scale.set(0.15, 1, 1.5);
    for (const s of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(s * 0.26, -0.1, 0.15); bodyG.add(piv); const f = add(piv, box(0.28, 0.02, 0.16, mAccent), s * 0.14, 0, 0); piv.userData.side = s; rig.fins.push(piv); }
    if (P.tentacles) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const piv = new THREE.Group(); piv.position.set(Math.cos(a) * 0.18, -0.3, Math.sin(a) * 0.2); bodyG.add(piv); add(piv, cone(0.05, 0.55, 4, mBody), 0, -0.27, 0).rotation.x = Math.PI; rig.legs.push({ pivot: piv, phase: i, tentacle: true }); }
    if (P.wings) addWings(bodyG, 0.26, 0.2, 0, 1);
    if (P.spikes) for (let i = 0; i < 5; i++) add(bodyG, cone(0.04, 0.16, 4, mDark), 0, 0.35, 0.3 - i * 0.15);
    rig.eyeH = 0.75;
    rig.height = 1.2 * p.size;
    rig.radius = 0.5 * p.size;
    addHalo(bodyG, 0, 3);
  }

  function addWings(parent, sx, y, z, scale) {
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(s * sx, y, z); parent.add(piv);
      const wm = P.batWings ? makeMat(p.colors.primary, { dark: true }) : mAccent;
      const w = add(piv, box(0.75 * scale, 0.025, 0.42 * scale, wm), s * 0.38 * scale, 0, -0.05);
      const w2 = add(piv, box(0.4 * scale, 0.02, 0.3 * scale, wm), s * 0.85 * scale, 0, -0.12);
      w2.rotation.y = s * 0.3;
      piv.userData.side = s;
      rig.wings.push(piv);
    }
  }

  rig.baseBodyY = bodyG.position.y;
  rig.baseHead = rig.headG.position.clone();
  group.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
  return rig;
};

// Подсветка при ударе (белая вспышка) и восстановление.
G.rigFlash = function (rig, color, k) {
  for (const m of rig.mats) {
    if (k > 0) { m.emissive.set(color); m.emissiveIntensity = k; }
    else { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEmissiveIntensity; }
  }
};

G.rigOpacity = function (rig, op) {
  for (const m of rig.mats) {
    if (op < 1) { m.transparent = true; m.opacity = op; m.depthWrite = op > 0.5; }
    else { m.opacity = m.userData.baseOpacity != null ? m.userData.baseOpacity : 1; m.transparent = m.opacity < 1; m.depthWrite = true; }
  }
};

// Процедурная анимация. s: {phase, move (0..1), time, pose, axes, air, glide, look, attack (0..1), crouch, sleep}
G.animateRig = function (rig, s, dt) {
  if (rig.skinned) return G.animateSkinned(rig, s, dt);
  if (rig.drawn) return G.animateDrawn(rig, s, dt);
  const a = s.axes;
  const mv = s.move;
  const t = s.time;
  // Голова: высота и наклон по характеру
  let pitch = 0, headY = 0, headZ = 0;
  if (s.pose === 'shy') { pitch = 0.35; headY = -0.08; }
  else if (s.pose === 'angry') { pitch = 0.18; headZ = 0.06; headY = -0.04; }
  else if (s.pose === 'proud') { pitch = -0.25; headY = 0.05; }
  if (s.attack > 0) { const k = Math.sin(s.attack * Math.PI); headZ += k * 0.22; pitch += k * 0.3; }
  if (s.sleep) { pitch = 0.6; headY = -0.15; }
  pitch += G.animLayer(rig, s, dt).pitch;
  const h = rig.headG;
  // наклон головы сглаживаем отдельно: позы полёта, бега и отдыха добавляют свой наклон поверх, и он не должен копиться кадр за кадром
  rig.hpx = G.damp(rig.hpx == null ? h.rotation.x : rig.hpx, pitch + Math.sin(t * 2.1) * 0.03, 8, dt);
  h.rotation.x = rig.hpx;
  h.rotation.y = G.damp(h.rotation.y, s.look, 5, dt);
  h.position.y = rig.baseHead.y + headY + (s.pose === 'angry' ? Math.sin(t * 30) * 0.004 : 0);
  h.position.z = rig.baseHead.z + headZ;

  // Тело
  const SM = G.STYLE_MOD[s.style] || {}, tst = s.tailStyle || 'wag', ph = s.phase * (SM.freq || 1);
  const HP = G.hopCycle(rig.hst || (rig.hst = {}), SM, Math.min(1, mv * 1.5), s.air, dt);
  const bounce = SM.hop ? HP.arc * rig.baseBodyY * SM.hopH * 1.2 : Math.abs(Math.sin(ph)) * 0.05 * mv * (SM.bob || 1) + (a.playfulness > 0.4 && mv > 0.1 ? Math.abs(Math.sin(s.phase)) * 0.06 * a.playfulness : 0);
  const crouch = (s.crouch ? 0.12 : 0) + (s.pose === 'shy' ? 0.06 : 0) + (s.sleep ? 0.15 : 0) + (SM.crouch || 0) * (0.5 + mv) + HP.crouch * 0.6;
  if (rig.body === 'fish') rig.bodyG.position.y = rig.baseBodyY + Math.sin(t * 2) * 0.08;
  else rig.bodyG.position.y = rig.baseBodyY + bounce - crouch * rig.baseBodyY * 0.6;
  rig.bodyG.rotation.x = G.damp(rig.bodyG.rotation.x, (s.attack > 0 ? Math.sin(s.attack * Math.PI) * 0.12 : 0) + (s.glide ? -0.15 : 0), 10, dt);
  rig.bodyG.rotation.z = Math.sin(ph) * 0.03 * mv * (SM.roll || 1);
  rig.bodyG.rotation.y = Math.sin(ph) * 0.03 * mv * ((SM.und || 1) - 1);
  if (SM.hop) rig.bodyG.rotation.x += HP.pitch;

  // Ноги
  const swing = (rig.body === 'biped' ? 0.6 : 0.7) * mv;
  for (const L of rig.legs) {
    if (L.tentacle) { L.pivot.rotation.x = Math.sin(t * 3 + L.phase) * 0.3; L.pivot.rotation.z = Math.cos(t * 2.5 + L.phase) * 0.25; continue; }
    if (L.insect) { L.pivot.rotation.y = Math.sin(ph * 1.5 + L.phase) * 0.45 * mv; L.pivot.rotation.z = Math.max(0, Math.sin(ph * 1.5 + L.phase)) * 0.25 * mv; continue; }
    L.pivot.rotation.x = s.air && !s.glide ? -0.5 : SM.hop ? -0.6 * G.clamp(HP.arc * 1.6, 0, 1) : Math.sin(ph + L.phase) * swing * (SM.stride || 1);
  }
  for (const A of rig.arms) A.pivot.rotation.x = s.attack > 0 ? -Math.sin(s.attack * Math.PI) * 1.6 : Math.sin(s.phase + A.phase) * swing * 0.8;

  // Уши: застенчивые прижаты, любопытные торчат
  for (const e of rig.ears) {
    if (e.userData.type === 'floppy') continue;
    const back = s.mood === 'scared' ? -1.0 : s.mood === 'angry' ? -0.7 : s.pose === 'shy' ? -0.9 : s.pose === 'angry' ? -0.6 : (a.curiosity > 0.4 ? 0.15 : 0);
    e.rotation.x = G.damp(e.rotation.x, back + Math.sin(t * 3 + e.userData.side) * 0.05, 6, dt);
  }
  // Гребень, рога и грива поднимаются в гневе и прижимаются от страха
  const crest = s.mood === 'angry' ? -0.28 : s.mood === 'scared' ? 0.22 : 0;
  (rig.hornJ || []).concat(rig.maneJ || [], rig.backJ || []).forEach(o => { o.rotation.x = G.damp(o.rotation.x, crest, 5, dt); });
  // Хвост
  for (const tg of rig.tails) {
    const wag = 0.15 + Math.max(0, a.playfulness) * 0.35 + (s.happy ? 0.35 : 0);
    const base = s.pose === 'shy' ? 0.5 : s.pose === 'proud' ? -0.25 : 0;
    if (rig.rudder && s.fly) { // в полёте хвост-руль поворачивается и наклоняется вслед за разворотом
      const tr = s.turn || 0;
      tg.rotation.y = G.damp(tg.rotation.y, G.clamp(-tr * 0.3, -0.6, 0.6), 6, dt); tg.rotation.z = G.damp(tg.rotation.z, G.clamp(tr * 0.45, -0.8, 0.8), 6, dt); tg.rotation.x = G.damp(tg.rotation.x, -0.05, 4, dt);
      continue;
    } else tg.rotation.z = G.damp(tg.rotation.z, 0, 6, dt);
    if (tst === 'swish') { tg.rotation.y = Math.sin(t * 1.4) * 0.45; tg.rotation.x = base - 0.1; }
    else if (tst === 'drag') { tg.rotation.y = Math.sin(ph - 0.8) * 0.2 * mv + Math.sin(t * 0.8) * 0.06; tg.rotation.x = base + 0.2; }
    else if (tst === 'curl') { tg.rotation.y = Math.sin(t * 1.1) * 0.15; tg.rotation.x = base - 0.55; }
    else if (tst === 'raised') { tg.rotation.y = Math.sin(t * 2.3) * 0.05; tg.rotation.x = base - 0.9; }
    else if (tst === 'flick' || tst === 'stub') { const f = (t * 0.6 + tg.id * 0.37) % 1; tg.rotation.y = Math.sin(t * 2) * wag * 0.2; tg.rotation.x = base - (tst === 'flick' && f < 0.08 ? Math.sin(f / 0.08 * Math.PI) * 0.6 : 0); }
    else { tg.rotation.y = Math.sin(t * (3 + Math.max(0, a.playfulness) * 7 + mv * 4)) * wag * (tst === 'level' ? 0.5 : 1); tg.rotation.x = base - (tst === 'level' ? 0.12 : 0); }
  }
  // Крылья
  for (const w of rig.wings) G.animBoltWing(w, s, t, dt, rig.body);
  for (const f of rig.fins) f.rotation.z = f.userData.side * Math.sin(t * 6) * 0.4;
  if (rig.body === 'fish') for (const tg of rig.tails) tg.rotation.y = Math.sin(t * (4 + mv * 8)) * 0.45;
  // Змея: волна по сегментам
  if (rig.segments.length) {
    rig.segments.forEach((sg, i) => {
      sg.position.x = Math.sin(s.phase * 0.8 - i * 0.7) * 0.16 * (0.3 + mv) * Math.min(1, i / 2);
      sg.position.y = s.pose === 'shy' ? -0.03 : 0;
    });
    rig.headG.position.x = rig.segments[0].position.x;
  }
  if (rig.halo) { const k = 1 + Math.sin(t * 2.3) * 0.08; rig.halo.material.opacity = 0.45 * k; }
};
