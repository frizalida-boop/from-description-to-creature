// Графика мира: отражения неба (PMREM), трипланарные камни и земля, мягкие нормали у камней,
// матовая листва с ветром. Текстуры: Poly Haven (CC0), см. assets/textures/SOURCES.txt.
G.WorldGfx = {
  init(game) {
    const W = game.world, R = game.renderer;
    this.game = game; this.U = { uTime: { value: 0 } }; this.lastDay = -1;
    const L = new THREE.TextureLoader(), tex = (f, srgb) => {
      const t = L.load('assets/textures/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      if (srgb) t.encoding = THREE.sRGBEncoding; return t;
    };
    this.groundD = tex('forest_ground_diff.jpg', true);
    // камень берём только как яркость (своего цвета у него нет), среднее — чтобы не темнел и не светлел
    this.rockM = { value: 0.5 };
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    this.rockD = new THREE.CanvasTexture(cv); this.rockD.wrapS = this.rockD.wrapT = THREE.RepeatWrapping; this.rockD.anisotropy = 4;
    const img = new Image(); img.onload = () => {
      const x = cv.getContext('2d'); x.drawImage(img, 0, 0, 512, 512);
      const d = x.getImageData(0, 0, 512, 512), a = d.data; let s = 0;
      for (let i = 0; i < a.length; i += 4) { const l = Math.pow((a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255, 2.2); a[i] = a[i + 1] = a[i + 2] = Math.round(Math.sqrt(l) * 255); s += Math.sqrt(l); }
      x.putImageData(d, 0, 0); this.rockM.value = s / (a.length / 4); this.rockD.needsUpdate = true;
    };
    img.src = 'assets/textures/rock_diff.jpg';
    // небо для отражений: градиент горизонт/зенит со светом солнца, пересчитывается при смене дня и ночи
    this.pm = new THREE.PMREMGenerator(R);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top, hor, bot, sun, sunC; varying vec3 vD; void main(){ float y = vD.y; vec3 c = y > 0.0 ? mix(hor, top, pow(y, 0.6)) : mix(hor, bot, pow(-y, 0.4)); c += sunC * pow(max(dot(vD, sun), 0.0), 24.0); gl_FragColor = vec4(c, 1.0); }',
    });
    this.skyScene = new THREE.Scene(); this.skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyMat));
    this.updateEnv(W);
    // материалы пропсов по именам
    const seen = new Set(), mats = [];
    W.chunks.forEach(ch => ch.group.children.forEach(m => { if (!seen.has(m.material)) { seen.add(m.material); mats.push(m.material); } }));
    for (const m of mats) {
      const n = m.name || '';
      if (/^(stone|ruin|clay|basalt)$/.test(n)) this.rock(m);
      else if (/^(leaves|needles|fruitleaves|berrybush|grass|reed|kelp|swampmoss|palmleaf|moss|leafcard|needlecard|vine|vineleaf)$/.test(n)) this.foliage(m, n);
    }
    // камни: нормали на 60% к сглаженным, крупные грани остаются, мелкие "кубики" уходят
    W.chunks.forEach(ch => ch.group.children.forEach(m => { if (/^(stone|ruin|basalt)$/.test(m.material.name)) this.softNormals(m.geometry, 0.6); }));
    this.ground(W);
  },
  // Отражения неба, яркость следует за днём
  updateEnv(W) {
    const day = W.daylight || 0;
    if (Math.abs(day - this.lastDay) < 0.08) return;
    this.lastDay = day;
    const lc = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), day);
    const U = this.skyMat.uniforms;
    U.top.value.copy(lc(0x050a1c, 0x5d86c4)); U.hor.value.copy(lc(0x0f1a33, 0xb9c8d8)); U.bot.value.copy(lc(0x05080a, 0x3a3a2c));
    U.sunC.value.copy(lc(0x000000, 0xffe2b0)).multiplyScalar(1.5);
    if (W.lightDir) U.sun.value.copy(W.lightDir);
    const rt = this.pm.fromScene(this.skyScene, 0.02);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt; this.game.scene.environment = rt.texture;
  },
  update(dt) {
    this.U.uTime.value += dt;
    if (this.game.world) this.updateEnv(this.game.world);
  },
  // Трипланарная выборка в мировых координатах: текстура не растягивается на скалах и больших валунах
  triplanar: [
    'vec3 tpW(vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }',
    'vec4 tp(sampler2D t, vec3 p, vec3 w, float s){ return texture2D(t, p.zy * s) * w.x + texture2D(t, p.xz * s) * w.y + texture2D(t, p.xy * s) * w.z; }',
  ].join('\n'),
  rock(m) {
    m.flatShading = false; m.roughness = 0.92; m.metalness = 0; m.envMapIntensity = 0.6;
    const self = this, prev = m.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.tRock = { value: self.rockD }; sh.uniforms.rockM = self.rockM;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRock; uniform float rockM; varying vec3 vWP; varying vec3 vWN;\n' + self.triplanar)
        .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 w = tpW(vWN); float rl = (tp(tRock, vWP, w, 0.14).r + tp(tRock, vWP, w, 0.5).r * 0.5) / 1.5; diffuseColor.rgb *= pow(rl / rockM, 1.8); }');
    };
    m.needsUpdate = true;
  },
  // Листва: матовая, без блеска, качается на ветру (сильнее высоко над землёй)
  foliage(m, n) {
    const mat = m;
    mat.roughness = 0.95; mat.metalness = 0; mat.envMapIntensity = 0.35;
    if ('specularIntensity' in mat) mat.specularIntensity = 0;
    const self = this, prev = mat.onBeforeCompile, amp = /grass|reed|kelp/.test(n) ? 0.08 : 0.06;
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.uTime = self.U.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float ph = transformed.x * 0.35 + transformed.z * 0.27; float k = ' + amp.toFixed(3) + ' * clamp(transformed.y * 0.25, 0.3, 1.5);\n transformed.x += (sin(uTime * 1.7 + ph) + 0.4 * sin(uTime * 3.9 + ph * 2.1)) * k; transformed.z += cos(uTime * 1.3 + ph * 1.3) * k * 0.7; transformed.y += sin(uTime * 2.3 + ph) * k * 0.25; }');
    };
    mat.needsUpdate = true;
  },
  softNormals(geo, k) {
    const P = geo.attributes.position, N = geo.attributes.normal, map = new Map(), q = 1e3;
    const key = i => Math.round(P.getX(i) * q) + ',' + Math.round(P.getY(i) * q) + ',' + Math.round(P.getZ(i) * q);
    for (let i = 0; i < P.count; i++) { const s = key(i); let a = map.get(s); if (!a) map.set(s, a = [0, 0, 0]); a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i); }
    const v = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      const a = map.get(key(i)); s.set(a[0], a[1], a[2]).normalize();
      v.set(N.getX(i), N.getY(i), N.getZ(i)).lerp(s, k).normalize(); N.setXYZ(i, v.x, v.y, v.z);
    }
    N.needsUpdate = true;
  },
  // Земля: лесная подстилка на ровном, камень на крутых склонах (трипланарно), цвета зон сохраняются
  ground(W) {
    let g = null; W.scene.traverse(o => { if (!g && o.isMesh && o.geometry.attributes.aSeason) g = o; });
    if (!g) return;
    const m = g.material, self = this, prev = m.onBeforeCompile;
    m.envMapIntensity = 0.4;
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.tRock = { value: self.rockD }; sh.uniforms.tGround = { value: self.groundD }; sh.uniforms.rockM = self.rockM;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(objectNormal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRock; uniform sampler2D tGround; uniform float rockM; varying vec3 vWP; varying vec3 vWN;\n' + self.triplanar)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float steep = smoothstep(0.82, 0.62, vWN.y); vec3 gc = texture2D(tGround, vWP.xz * 0.12).rgb; vec3 tw = tpW(vWN); float rl = (tp(tRock, vWP, tw, 0.09).r + tp(tRock, vWP, tw, 0.31).r * 0.6) / 1.6;\n vec3 gd = gc / max(0.001, dot(gc, vec3(0.333))) * 0.5 + 0.5; vec3 rd = vec3(pow(rl / rockM, 2.0));\n diffuseColor.rgb = mix(diffuseColor.rgb * gd, mix(diffuseColor.rgb, vec3(0.16, 0.155, 0.15), 0.3) * rd, steep); }');
    };
    m.needsUpdate = true;
  },
};
