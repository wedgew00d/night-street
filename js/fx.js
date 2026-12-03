// 空気と主人公：霧の板、光の筋、光の輪、雨、しぶき、主人公の板。
// どれも「舞台の光の一覧」を自前のシェーダーで読むので、光の色と位置に合わせて色づく。
(function (G) {
'use strict';
const NL = 14;
const LIGHTS = `
#define NL ${NL}
uniform vec4 uLP[NL]; uniform vec4 uLC[NL]; uniform vec3 uLD[NL];
vec3 lightAt(vec3 p, int i, out vec3 L){
  vec3 d = uLP[i].xyz - p; float dist = length(d); L = d / max(dist, 0.001);
  float a = clamp(1.0 - dist / uLP[i].w, 0.0, 1.0); a *= a;
  if (uLC[i].w > -1.5) { float c = dot(-L, uLD[i]); a *= smoothstep(uLC[i].w, mix(uLC[i].w, 1.0, 0.55), c); }
  return uLC[i].rgb * a;
}`;
const DEPTHCUT = `uniform sampler2D tDepth; uniform vec2 uRes;
bool hidden(){ return gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / uRes).x; }`;

G.Fx = { build, NL };
function build(THREE, S, Hero) {
  const U = {
    uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, 0, 0, 1)) }, uLC: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, 0, 0, -2)) },
    uLD: { value: Array.from({ length: NL }, () => new THREE.Vector3(0, -1, 0)) }, uTime: { value: 0 }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(480, 216) },
    tNoise: { value: null }, uCam: { value: new THREE.Vector3() }
  };
  const F = { U, atmo: [], rain: [] };
  const tmp = new THREE.Color(), v3 = new THREE.Vector3();
  F.updateLights = function () {
    let n = 0;
    for (const e of S.lights) { if (n >= NL) break; const l = e.l; tmp.copy(l.color).multiplyScalar(l.intensity);
      U.uLP.value[n].set(l.position.x, l.position.y, l.position.z, l.distance || 300);
      if (e.kind === 'spot') { v3.copy(l.target.position).sub(l.position).normalize(); U.uLD.value[n].copy(v3); U.uLC.value[n].set(tmp.r, tmp.g, tmp.b, Math.cos(l.angle)); }
      else U.uLC.value[n].set(tmp.r, tmp.g, tmp.b, -2);
      n++; }
    for (; n < NL; n++) U.uLC.value[n].set(0, 0, 0, -2);
  };
  // なめらかなノイズ（霧、粒、しぶきの種）。シェーダーの中の乱数はスマホで崩れることがあるので、画像で持つ
  { const N = 128, d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; d[i] = G.Stage.fbm(x / 32, y / 32, 4, 70) * 255; d[i + 1] = G.Stage.hash2(x + 900, y + 77) * 255; d[i + 2] = G.Stage.pnoise(x / 4, y / 16, 32, 80) * 255; d[i + 3] = 255; }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.tNoise.value = t; }
  const addMat = (o) => new THREE.ShaderMaterial(Object.assign({ blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }, o));
  const onAtmo = m => { m.layers.set(1); m.frustumCulled = false; S.scene.add(m); F.atmo.push(m); return m; };
  const VS = `varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

  // ---- 霧の板（奥行きの違う所に数枚。近くの光の色で光る＝光の体積に見える） ----
  const fogFS = `varying vec3 vW; ${LIGHTS} ${DEPTHCUT}
    uniform sampler2D tNoise; uniform float uTime, uK, uOff, uH; uniform vec3 uFogAmb;
    void main(){ if (hidden()) discard;
      float n = texture2D(tNoise, vW.xy / vec2(520.0, 300.0) + vec2(uTime * 0.007 + uOff, uTime * 0.002)).r;
      float n2 = texture2D(tNoise, vW.xy / vec2(210.0, 150.0) - vec2(uTime * 0.012, uOff)).r;
      float dens = smoothstep(0.3, 0.95, n * 0.7 + n2 * 0.55) * exp(-max(vW.y, 0.0) / uH) + 0.06;
      vec3 lit = uFogAmb; vec3 L;
      for (int i = 0; i < NL; i++) lit += lightAt(vW, i, L) * 0.55;
      gl_FragColor = vec4(lit * dens * uK, 1.0); }`;
  for (const [D, k, off, h] of [[-60, 0.16, 0.0, 70], [-14, 0.2, 0.37, 80], [24, 0.24, 0.61, 90], [42, 0.16, 0.2, 110], [110, 0.3, 0.83, 120], [230, 0.34, 0.11, 150], [420, 0.4, 0.5, 190], [700, 0.5, 0.29, 260]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2400, 420), addMat({ vertexShader: VS, fragmentShader: fogFS,
      uniforms: Object.assign({ uK: { value: k }, uOff: { value: off }, uH: { value: h }, uFogAmb: { value: new THREE.Vector3(0.05, 0.085, 0.12) } }, U) }));
    m.position.set(560, 205, -D); onAtmo(m); }

  // ---- 光の輪（灯りやネオンのまわり） ----
  const haloFS = `varying vec2 vUv; ${DEPTHCUT} uniform vec3 uC; uniform float uK;
    void main(){ if (hidden()) discard; float r = length(vUv - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 2.4); gl_FragColor = vec4(uC * uK * a, 1.0); }`;
  for (const h of S.halos) { const m = new THREE.Mesh(new THREE.PlaneGeometry(h.r * 2, h.r * 2), addMat({ vertexShader: VS, fragmentShader: haloFS,
      uniforms: { uC: { value: new THREE.Vector3(h.c[0], h.c[1], h.c[2]) }, uK: { value: h.k }, tDepth: U.tDepth, uRes: U.uRes } }));
    m.position.set(h.x, h.y, -h.D + 0.5); onAtmo(m); h.mesh = m; }

  // ---- 光の筋（灯りから地面へ広がる台形。雨の筋のむらを流す） ----
  const shaftFS = `varying vec2 vUv; varying vec3 vW; ${DEPTHCUT} uniform sampler2D tNoise; uniform vec3 uC; uniform float uK, uTime;
    void main(){ if (hidden()) discard; float e = pow(max(1.0 - abs(vUv.x * 2.0 - 1.0), 0.0), 2.4) * smoothstep(1.0, 0.8, vUv.y);
      float n = texture2D(tNoise, vec2(vW.x / 90.0, vW.y / 300.0 + uTime * 0.5)).b; float m = texture2D(tNoise, vW.xy / 260.0 + vec2(uTime * 0.01, 0.0)).r;
      float a = e * mix(1.0, 0.3, vUv.y) * (0.62 + n * 0.5) * (0.6 + m * 0.7);
      gl_FragColor = vec4(uC * uK * a, 1.0); }`;
  for (const s of S.shafts) { const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([s.x - s.w0 / 2, s.y, 0, s.x + s.w0 / 2, s.y, 0, s.bx - s.w1 / 2, s.y - s.h, 0, s.bx + s.w1 / 2, s.y - s.h, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0.4, 0, 0.6, 0, 0, 1, 1, 1], 2)); g.setIndex([0, 2, 1, 1, 2, 3]);
    const m = new THREE.Mesh(g, addMat({ vertexShader: VS, fragmentShader: shaftFS, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Vector3(s.c[0], s.c[1], s.c[2]) }, uK: { value: s.k }, uTime: U.uTime, tNoise: U.tNoise, tDepth: U.tDepth, uRes: U.uRes } }));
    m.position.z = -s.D; onAtmo(m); s.mesh = m; }

  // ---- 雨（落ちる短い線。光の近くだけ明るい）と、地面のしぶき ----
  { const N = 1500, pos = new Float32Array(N * 6), seed = new Float32Array(N * 2), end = new Float32Array(N * 2), r = mulberry(11);
    for (let i = 0; i < N; i++) { const x = r() * 1000, D = -140 + r() * r() * 620, s = r();
      for (let k = 0; k < 2; k++) { pos[i * 6 + k * 3] = x; pos[i * 6 + k * 3 + 1] = 0; pos[i * 6 + k * 3 + 2] = -D; seed[i * 2 + k] = s; end[i * 2 + k] = k; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, uniforms: U,
      vertexShader: `attribute float aSeed, aEnd; uniform float uTime; uniform vec3 uCam; varying vec3 vC; ${LIGHTS}
        void main(){ float H = 250.0, sp = 300.0 + aSeed * 90.0; float y = H - mod(aSeed * 917.0 + uTime * sp, H);
          float len = 9.0 + aSeed * 7.0; vec3 p = vec3(uCam.x + mod(position.x - uCam.x + 500.0, 1000.0) - 500.0, y - aEnd * len, position.z);
          p.x += (y - aEnd * len) * 0.1;
          vec3 lit = vec3(0.05, 0.07, 0.1); vec3 L; for (int i = 0; i < NL; i++) lit += lightAt(p, i, L) * 0.5;
          vC = lit * (aEnd > 0.5 ? 0.25 : 1.0) * (0.5 + aSeed * 0.6);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }` }));
    m.layers.set(2); m.frustumCulled = false; S.scene.add(m); F.rain.push(m); }
  { const N = 520, pos = new Float32Array(N * 3), seed = new Float32Array(N), r = mulberry(23);
    for (let i = 0; i < N; i++) { const far = r() < 0.25; pos[i * 3] = far ? 400 + r() * 220 : r() * 1000; pos[i * 3 + 1] = 0.6; pos[i * 3 + 2] = far ? -(46 + r() * 300) : -(-150 + r() * 196); seed[i] = r() + (far ? 2 : 0); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, uniforms: U,
      vertexShader: `attribute float aSeed; uniform float uTime; uniform vec3 uCam; varying vec3 vC; ${LIGHTS}
        void main(){ float s = fract(aSeed); float ph = fract(s * 7.0 + uTime * (1.3 + s)); float cyc = floor(s * 7.0 + uTime * (1.3 + s));
          vec3 p = position; if (aSeed < 2.0) p.x = uCam.x + mod(position.x + cyc * 37.0 - uCam.x + 500.0, 1000.0) - 500.0; else p.z += mod(cyc * 53.0, 60.0);
          p.y += ph * 2.5;
          vec3 lit = vec3(0.03, 0.04, 0.06); vec3 L; for (int i = 0; i < NL; i++) lit += lightAt(p, i, L) * 0.6;
          vC = lit * step(ph, 0.22); gl_PointSize = ph < 0.1 ? 1.0 : 2.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }` }));
    m.layers.set(2); m.frustumCulled = false; S.scene.add(m); F.rain.push(m); }

  // ---- 主人公の板 ----
  const mkTex = () => { const t = new THREE.DataTexture(new Uint8Array(Hero.SW * Hero.SH * 4), Hero.SW, Hero.SH, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.NearestFilter; return t; };
  const tA = mkTex(), tB = mkTex();
  const heroU = Object.assign({ tA: { value: tA }, tB: { value: tB }, uModel: { value: new THREE.Matrix4() }, uAmb: { value: S.ambient }, uRim: { value: 1 }, uEmit: { value: 1.3 }, uSee: { value: 0 } }, U);
  const hero = new THREE.Mesh(new THREE.PlaneGeometry(Hero.SW, Hero.SH), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: heroU,
    vertexShader: `uniform mat4 uModel; varying vec3 vW; varying vec2 vUv; void main(){ vUv = vec2(uv.x, 1.0 - uv.y); vW = (uModel * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vW; varying vec2 vUv; uniform sampler2D tA, tB; uniform vec3 uAmb; uniform float uRim, uEmit, uSee; ${LIGHTS}
      void main(){ vec4 a = texture2D(tA, vUv); if (a.a < 0.2 || vW.y < 0.0) discard; vec4 b = texture2D(tB, vUv);
        if (b.b > 0.5) { gl_FragColor = vec4(a.rgb * uEmit, 1.0); return; }
        vec2 nxy = b.rg * 2.0 - 1.0; float e = b.a;
        vec3 N = normalize(vec3(nxy * 1.5, 1.0 - e * 0.7));
        // 「主人公の見え方」その1：暗い服の色だけ、少し明るい青へ寄せる
        float al = dot(a.rgb, vec3(0.3, 0.59, 0.11)); a.rgb += uSee * vec3(0.03, 0.055, 0.11) * (1.0 - smoothstep(0.1, 0.35, al));
        vec3 sum = uAmb * 1.9, sheen = vec3(0.0), tot = uAmb; vec3 L;
        for (int i = 0; i < NL; i++) { vec3 c = lightAt(vW, i, L);
          float lam = max(dot(N, L), 0.0) * 0.8 + max(L.z, 0.0) * 0.18 + 0.2;     // 0.2 は、濡れた床や壁からの照り返しのぶん
          float rim = e * pow(max(dot(normalize(nxy + vec2(0.0001)), normalize(L.xy + vec2(0.0001))), 0.0), 2.0) * (0.35 + 0.65 * length(L.xy));
          sum += c * (lam + rim * 1.15 * uRim); sheen += c * rim * uRim; tot += c; }
        // その2：縁の光が足りない所だけ、その場の光の色で細い輪郭を足す（下限）
        float have = dot(sheen, vec3(0.3, 0.59, 0.11)), tl = max(dot(tot, vec3(0.3, 0.59, 0.11)), 0.001);
        sheen += tot / tl * max(uSee * 0.42 - have, 0.0) * e;
        gl_FragColor = vec4(a.rgb * sum + (a.rgb * 0.35 + 0.16) * sheen * 0.55, 1.0); }` }));   // 縁の光の一部は、地の色に関係なく乗せる（暗い服が背景に沈まないように）
  hero.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tA, alphaTest: 0.5, side: THREE.DoubleSide });
  hero.customDepthMaterial.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', 'vUv = vec2(uv.x, 1.0 - uv.y);'); };
  hero.castShadow = true; hero.frustumCulled = false; S.scene.add(hero);
  const backU = Object.assign({ uSee: { value: 0 }, uFogAmb: { value: new THREE.Vector3(0.05, 0.085, 0.12) } }, U);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(110, 96), addMat({ vertexShader: VS, uniforms: backU,
    fragmentShader: `varying vec3 vW; varying vec2 vUv; ${LIGHTS} ${DEPTHCUT} uniform float uSee; uniform vec3 uFogAmb;
      void main(){ if (hidden()) discard; vec2 q = (vUv - 0.5) * 2.0; float a = pow(max(1.0 - dot(q, q), 0.0), 1.6);
        vec3 lit = uFogAmb * 1.6; vec3 L; for (int i = 0; i < NL; i++) lit += lightAt(vW, i, L) * 0.3;
        gl_FragColor = vec4(lit * a * uSee * 0.5, 1.0); }` }));
  onAtmo(back); F.back = back; F.backU = backU;
  F.hero = hero; F.heroU = heroU;
  F.setHero = function (o, groundY) { tA.image.data.set(o.a); tB.image.data.set(o.b); tA.needsUpdate = tB.needsUpdate = true;
    hero.position.set(o.x, groundY - o.y + (o.OY - o.SH / 2), 0); hero.updateMatrix(); heroU.uModel.value.copy(hero.matrix); back.position.set(o.x, groundY - o.y + 18, -3); };
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  return F;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
