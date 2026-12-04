// 夜の街ルック試作：描画の段取り、後処理、入力、進行。
// 1コマの流れ：影 → 床に映す絵（舞台を上下に返して撮る）→ 舞台（低解像度＋奥行き）→ 霧と光（別の絵）→ にじみ・ぼかし → 画面の解像度で合成。
(function () {
'use strict';
const VERSION = 'v0.2.8';
const Z = ZankoSim, C = Z.C, T = Z.T, AU = window.ZankoAudio;
const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const frame = $('frame'), canvas = $('c'), R = Hero.R;
let sim = Z.create();
const GROUNDY = sim.L.GY * T, WORLD = sim.L.W * T;
const A = Hero.mkActor(1, 0); A.lastX = sim.p.x; Hero.actorStep(A, sim);

// 演出の入切（保存しない）。手前のボケは既定で切（pixel-field での決定と同じ）
const FX = { on: true, refl: true, shadow: true, rim: true, atmo: true, rain: true, bloom: true, dof: true, dofFront: false, grade: true, hud: true, ok: true };
const FXKEYS = [['on', '演出ぜんぶ'], ['refl', '濡れた床の映りこみ'], ['shadow', '影（街灯・路地の灯り）'], ['rim', 'キャラの縁の光'], ['atmo', '霧・光の筋・光の輪'], ['rain', '雨'],
  ['bloom', 'ブルーム'], ['dof', '被写界深度（遠景をぼかす）'], ['dofFront', '　└ 手前もぼかす'], ['grade', '色調整・ビネット・粒'], ['hud', 'HUD のにじみ']];
const on = k => FX.on && FX[k];
let SEE = 2;                       // 主人公の見え方（0=素のまま 〜 4）。演出の入切とは別に効く
const SEENAME = ['0（素のまま）', '1', '2', '3', '4（強め）'];

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); } catch (e) { FX.ok = false; }
if (!FX.ok) { $('note').textContent = 'この環境では WebGL が使えないため、表示できません。'; $('note').style.display = 'block'; return; }
renderer.setPixelRatio(1); renderer.autoClear = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap;     // 影は硬い縁のまま（ドットに合う）
const gl = renderer.getContext();
const HALF = renderer.capabilities.isWebGL2 && !!gl.getExtension('EXT_color_buffer_float');

const S = Stage.build(THREE), scene = S.scene;
const ACT = Actors.build(THREE, S, sim);                       // 敵（光の輪を足すので、Fx より先に作る）
const hitL = new THREE.PointLight(0x9fe8ff, 0, 170, 2); scene.add(hitL); S.lights.push({ l: hitL, base: 1, kind: 'point' });   // 当たった瞬間の光
const F = Fx.build(THREE, S, Hero), U = F.U;
const camera = new THREE.PerspectiveCamera(46, 2, 10, 5000);
const CAMD = 250, CAMY = 96, NEAR = 10, FAR = 5000;      // 遊ぶ面までの距離、目の高さ
camera.matrixAutoUpdate = true;

// ---- 濡れた床：標準の素材に、水たまりと映りこみを差しこむ ----
const WU = { tRefl: { value: null }, uReflOn: { value: 1 } };
for (const m of S.wetMats) {
  m.onBeforeCompile = sh => {
    sh.uniforms.tRefl = WU.tRefl; sh.uniforms.uReflOn = WU.uReflOn; sh.uniforms.tWet = { value: S.tWet }; sh.uniforms.uRes = U.uRes; sh.uniforms.uTime = U.uTime;
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tRefl, tWet; uniform vec2 uRes; uniform float uTime, uReflOn; varying vec3 vWp;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 wq = (floor(vWp.xz) + 0.5) / 256.0;
        float wet = smoothstep(0.47, 0.53, texture2D(tWet, wq).r);      // 水たまり（世界の 1 単位ごとに段になる）
        diffuseColor.rgb *= mix(0.78, 0.5, wet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor * 0.8, 0.24, wet);')
      .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
        outgoingLight = min(outgoingLight, vec3(1.15));              // 濡れた面の照り返しが白く飛ばないように抑える
        vec2 suv = gl_FragCoord.xy / uRes;
        float rip = texture2D(tWet, vWp.xz / 90.0 + vec2(uTime * 0.07, uTime * 0.13)).g - 0.5;
        vec3 rf = texture2D(tRefl, suv + vec2(rip * 0.012, rip * 0.03) * (1.0 - wet * 0.55)).rgb;
        outgoingLight += rf * mix(0.16, 0.8, wet) * uReflOn;
        gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);
  };
}

// ---- 描画先と、後処理のシェーダー ----
let W = 0, H = 0, FS = 1, RT = null, HOR = 0;
const TYPE = HALF ? THREE.HalfFloatType : THREE.UnsignedByteType;
function mkRT(w, h, depth) { const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: TYPE, format: THREE.RGBAFormat, depthBuffer: !!depth, stencilBuffer: false };
  const t = new THREE.WebGLRenderTarget(w, h, o); if (depth === 2) { t.depthTexture = new THREE.DepthTexture(w, h); t.depthTexture.type = THREE.UnsignedIntType; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; } return t; }
const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); quad.frustumCulled = false; quadScene.add(quad);
const PVS = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pmat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: PVS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
const mBlur = pmat('varying vec2 v; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = texture2D(t, v).rgb * 0.227; c += (texture2D(t, v + d * 1.385).rgb + texture2D(t, v - d * 1.385).rgb) * 0.316; c += (texture2D(t, v + d * 3.231).rgb + texture2D(t, v - d * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }',
  { t: { value: null }, d: { value: new THREE.Vector2() } });
const mBright = pmat('varying vec2 v; uniform sampler2D t, ta; uniform float uA; void main(){ vec3 c = texture2D(t, v).rgb + texture2D(ta, v).rgb * uA * 0.5; float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.8, 1.5, l); gl_FragColor = vec4(min(c, vec3(6.0)), 1.0); }',
  { t: { value: null }, ta: { value: null }, uA: { value: 1 } });
const mFinal = pmat(`varying vec2 v;
  uniform sampler2D tScene, tBlur, tAtmo, tB1, tB2, tDepth, tNoise; uniform vec2 uLow, uSeed; uniform vec4 uOn; uniform float uFront, uNear, uFar, uPlay;
  void main(){
    vec2 uvs = (floor(v * uLow) + 0.5) / uLow;                    // 低解像度の絵は、画素の中心で読む（くっきり拡大）
    vec3 c = texture2D(tScene, uvs).rgb;
    float z = texture2D(tDepth, uvs).x * 2.0 - 1.0, lin = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)), D = lin - uPlay;
    float coc = uOn.z * clamp((D - 120.0) / 520.0, 0.0, 0.9);
    coc = max(coc, uOn.z * uFront * clamp((-D - 22.0) / 45.0, 0.0, 0.95));
    c = mix(c, texture2D(tBlur, v).rgb, coc);
    c += texture2D(tAtmo, v).rgb * uOn.y;                         // 霧と光は、なめらかなまま重ねる
    c += (texture2D(tB1, v).rgb * 0.5 + texture2D(tB2, v).rgb * 0.75) * uOn.x;
    c = max(c, vec3(0.0)); vec3 hi = 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) * 2.6)); c = mix(c, hi, step(0.72, c));
    if (uOn.w > 0.5) {
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 1.14); c = mix(c, c * c * (3.0 - 2.0 * c), 0.4);
      c *= mix(vec3(0.9, 1.0, 1.12), vec3(1.05, 1.0, 0.95), smoothstep(0.0, 0.55, l));
      vec2 q = (v - 0.5) * vec2(1.15, 1.0); c *= 1.0 - 0.38 * smoothstep(0.3, 1.0, length(q) * 1.2);
      c += (texture2D(tNoise, uvs * uLow / 128.0 + uSeed).g - 0.5) * 0.04;
    }
    gl_FragColor = vec4(c, 1.0);
  }`, { tScene: { value: null }, tBlur: { value: null }, tAtmo: { value: null }, tB1: { value: null }, tB2: { value: null }, tDepth: { value: null }, tNoise: U.tNoise,
  uLow: { value: new THREE.Vector2() }, uSeed: { value: new THREE.Vector2() }, uOn: { value: new THREE.Vector4(1, 1, 1, 1) }, uFront: { value: 0 }, uNear: { value: NEAR }, uFar: { value: FAR }, uPlay: { value: CAMD } });
function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }
function blur(src, tmp, dst, r) { mBlur.uniforms.t.value = src.texture; mBlur.uniforms.d.value.set(r / src.width, 0); pass(mBlur, tmp); mBlur.uniforms.t.value = tmp.texture; mBlur.uniforms.d.value.set(0, r / tmp.height); pass(mBlur, dst); }

function alloc() {
  if (RT) for (const k in RT) { if (RT[k].depthTexture) RT[k].depthTexture.dispose(); RT[k].dispose(); }
  const h2 = [Math.max(2, W >> 1), Math.max(2, H >> 1)], h4 = [Math.max(2, W >> 2), Math.max(2, H >> 2)];
  RT = { refl: mkRT(W, H, 1), scene: mkRT(W, H, 2), atmo: mkRT(W, H, 0), a: mkRT(W, H, 0), b: mkRT(W, H, 0), b1a: mkRT(h2[0], h2[1], 0), b1b: mkRT(h2[0], h2[1], 0), b2a: mkRT(h4[0], h4[1], 0), b2b: mkRT(h4[0], h4[1], 0) };
  U.uRes.value.set(W, H); U.tDepth.value = RT.scene.depthTexture; WU.tRefl.value = RT.refl.texture;
  // 水平なカメラのまま、地平線を画面の下寄りに置く（上下にずらした投影）。遊ぶ面では 1 単位 = 1 画素
  const hor = HOR = Math.round(H * 0.68), k = NEAR / CAMD;
  camera.projectionMatrix.makePerspective(-W / 2 * k, W / 2 * k, (H - hor) * k, -hor * k, NEAR, FAR); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  mFinal.uniforms.uLow.value.set(W, H);
}
let isTouch = matchMedia('(pointer:coarse)').matches;
function layout() {
  const fw = frame.clientWidth, fh = frame.clientHeight; if (!fw || !fh) return;
  const band = fh / fw > 1.25, bh = band ? Math.round(Math.min(fw * 0.8, fh * 0.56)) : fh, dpr = window.devicePixelRatio || 1;
  const f = Math.max(1, Math.round(bh * dpr / 216)), nw = clamp(Math.ceil(fw * dpr / f), 160, 720), nh = clamp(Math.ceil(bh * dpr / f), 120, 300);
  $('view').style.height = bh + 'px'; frame.classList.toggle('band', band);
  let fs = f; while (fs > 1 && nw * nh * fs * fs > 2.6e6) fs--;          // 画面に出す絵の画素数の上限
  const cssW = (nw * f / dpr) + 'px';
  if (RT && nw === W && nh === H && fs === FS && canvas.style.width === cssW) { measureButtons(); hud.resize(); return; }
  W = nw; H = nh; FS = fs; renderer.setSize(W * FS, H * FS, false); canvas.style.width = cssW; canvas.style.height = (H * f / dpr) + 'px';
  alloc(); measureButtons(); info(); hud.resize();
}

// 足もとの置き影（跳ぶと薄くなる）
const foot = new THREE.Mesh(new THREE.CircleGeometry(1, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
foot.rotation.x = -Math.PI / 2; foot.scale.set(8, 2.6, 1); foot.position.y = 0.3; scene.add(foot); S.floors.push(foot);

// ---- HUD（通信、引き出し線、調べる案内、記録のパネル） ----
const sfx = name => { if (AU) try { AU.event({ t: name }); } catch (_) { } };
function project(x, y, D) { const r = canvas.getBoundingClientRect(), fr = frame.getBoundingClientRect(), z = CAMD / (CAMD + D);
  return [r.left - fr.left + ((x - Math.round(cam.x)) * z + W / 2) * r.width / W, r.top - fr.top + (H - (HOR + (y - CAMY) * z)) * r.height / H]; }
const hud = Hud.build({ canvas: $('hud'), frame, project, sfx, compact: () => isTouch && frame.clientWidth > frame.clientHeight && frame.clientHeight < 520, unit: () => W ? canvas.getBoundingClientRect().width / W : 3,
  cast: { op: { name: 'オペレーター（仮）', tag: 'OPERATOR', img: 'op', faceBox: [0.528, 0.175, 0.706], fullH: 1100 } } });
// 調べる物の、舞台での位置と案内の文（ルール側は x しか持たないので、x で引く）
const THINGS = { 374: { y: 35, D: 45, text: '読む' }, 248: { y: 24, D: 30, text: '補給する' }, 218: { y: 30, D: 43, text: '操作する' }, 997: { y: 44, D: 40, text: '調べる' } };
const foe = type => () => { const e = sim.enemies.find(q => q.type === type && !q.dead); return e ? { x: e.x, y: type === 'dummy' ? 16 : 9, D: 0, r: type === 'dummy' ? 20 : 16, label: type === 'dummy' ? 'TARGET' : 'HOSTILE', sub: type === 'dummy' ? '訓練標的' : '巡回機' } : null; };
const VEND = { x: 248, y: 22, D: 30, r: 26, label: 'SUPPLY', sub: '自販機：補給' };
function story() { const x = sim.p.x;      // 名前と台詞は仮
  if (tSec > 1.2) hud.say('boot', 'op', null, ['接続を確認。聞こえる？', '雨の区画に入った。灯りを目印に進んで。']);
  if (x > 185) hud.say('panel', 'op', null, [{ text: 'シャッターの横に制御盤。動くか試して。', mark: { x: 218, y: 30, D: 43, r: 10, label: 'PANEL', sub: '制御盤' } }]);
  if (x > 370) hud.say('target', 'op', 'serious', [{ text: '前方に訓練標的。斬って反応を見る。', mark: foe('dummy') }]);
  if (x > 610) hud.say('patrol', 'op', 'worry', [{ text: '巡回機が1。触れると削られる。先に落として。', mark: foe('patrol') }]);
  if (x > 900) hud.say('phone', 'op', null, [{ text: 'その先に公衆端末。記録を拾って。', mark: { x: 997, y: 44, D: 40, r: 12, label: 'TERMINAL', sub: '公衆端末' } }]); }
function onEvent(e) {
  if (e.t === 'talk') { const th = e.thing, q = THINGS[th.x] || { y: 30, D: 40 }; hud.open(th, { x: th.x, y: q.y, D: q.D }); }
  else if (e.t === 'hit') { hitL.color.set(0x9fe8ff); hitL.position.set(e.x, GROUNDY - e.y, 8); hitI = e.heavy ? 3.4 : 2.2; }
  else if (e.t === 'kill') { hitL.color.set(0xffa040); hitL.position.set(e.x, GROUNDY - e.y, 8); hitI = 3.6; hud.say('kill', 'op', 'smile', ['反応良好。その調子。']); }
  else if (e.t === 'hurt') { hud.hurt(); if (!sim.things.find(t => t.type === 'heal').used) hud.say('hurt', 'op', 'worry', [{ text: '被弾。自販機で補給できる。', mark: VEND }]); }
  else if (e.t === 'heal') { hitL.color.set(0x7fe0ff); hitL.position.set(e.x, GROUNDY - e.y, 20); hitI = 2.4; hud.say('heal', 'op', 'smile', ['補給を確認。']); }
  else if (e.t === 'switch') { S.shutter.want = 1; S.swLamp.material.color.set(0x29f2d6).multiplyScalar(2.5); hud.say('open', 'op', 'smile', ['開いた。……中、まだ営業してたんだ。']); }
}
let hitI = 0, nearWas = false;

// ---- 進行 ----
const cam = { x: sim.p.x };
let ext = null, tSec = 0, bladeI = 0;
function tick() {
  tSec += 1 / 60; hud.tick(1 / 60);
  if (hud.panel) { readInput();                       // 記録を読んでいる間は、舞台の時間を止める（雨と光は動きつづける）
    if (padEdge.close) { hud.close(); padBlock = true; } else if (padEdge.next) { hud.next(); padBlock = true; }      // パッド：×・□・△・十字キー上で送る、○・OPTIONS で閉じる
    return; }
  const inp = readInput();
  Z.step(sim, inp); story();
  for (const e of sim.events) { Hero.fxEvent(e, A); onEvent(e); if (AU && e.t !== 'talk') try { AU.event(e); } catch (_) { } }
  sim.events.length = 0; Hero.actorStep(A, sim); Hero.fxStep();
  const p = sim.p, tx = p.x + p.face * W * 0.07; cam.x += (tx - cam.x) * 0.12;
  cam.x = clamp(cam.x, W / 2 + 6, WORLD - W / 2 - 6);
}
function update() {
  const o = Hero.render(A, sim); F.setHero(o, GROUNDY);
  foot.position.x = sim.p.x; foot.material.opacity = 0.5 * clamp(1 - (GROUNDY - sim.p.y) / 70, 0, 1); foot.visible = !sim.p.dead;
  ACT.update(GROUNDY, tSec);
  hitI *= 0.78; hitL.intensity = hitI < 0.02 ? 0 : hitI;
  // シャッター（制御盤で開く。巻き上がって、店の中の灯りがこぼれる）
  { const sh = S.shutter; sh.open += (sh.want - sh.open) * 0.035; const k = 1 - 0.9 * sh.open; sh.mesh.scale.y = k; sh.mesh.position.y = 70 - 35 * k; sh.inside.color.setScalar(1.25 * sh.open); sh.light.l.intensity = 1.5 * sh.open; }
  // 調べる案内（近くに物があるとき）
  { const th = !sim.p.act && !sim.p.dead ? sim.near : null, q = th ? THINGS[th.x] : null; hud.prompt = q ? { x: th.x, y: q.y, D: q.D, key: isTouch ? '調' : 'E', text: q.text } : null;
    if (!!q !== nearWas) { nearWas = !!q; document.body.classList.toggle('near', nearWas); measureButtons(); } }
  hud.bars = sim.enemies.filter(e => !e.dead).map(e => ({ x: e.x, y: e.h + 8, D: 0, w: e.type === 'dummy' ? 9 : 10, v: e.hp / e.maxHp, flash: e.flash > 0 ? e.flash / 8 : 0 }));     // 敵や障害物の体力（足すときは、ここに並べる）
  hud.hp = Math.max(0, sim.p.hp); hud.hpMax = C.HP; hud.glow = FX.hud;
  // 刃の光
  const L = o.light, bl = S.blade.l; const want = L ? L.pow * 1.1 : 0; bladeI += (want - bladeI) * (want > bladeI ? 0.7 : 0.35);
  if (L) bl.position.set(L.x, GROUNDY - L.y, 4); bl.intensity = bladeI;
  // ネオンのちらつき
  for (const f of S.flick) { let k = 1;
    if (f.kind === 'neon') { const t = tSec % 11; if (t > 9.6) k = (Math.sin(t * 61) > -0.2 && Math.sin(t * 23) > -0.6) ? 1 : 0.15; else if (Math.sin(tSec * 13.1) + Math.sin(tSec * 7.3 + 1) > 1.9) k = 0.5; }
    else k = 0.97 + 0.03 * Math.sin(tSec * 47);
    f.e.l.intensity = f.e.base * k; if (f.mat) f.mat.color.setScalar(f.mat.userData.gain * (0.2 + 0.8 * k)); }
  for (const h of S.halos) { let k = h.k * (h.link ? h.link.l.intensity / h.link.base : 1); if (h.blink) k *= (tSec % h.blink) < h.blink * 0.45 ? 1 : 0.1; h.mesh.material.uniforms.uK.value = k; }
  for (const s of S.shafts) s.mesh.material.uniforms.uK.value = s.k * (s.link ? s.link.l.intensity / s.link.base : 1);
  F.updateLights(); U.uTime.value = tSec; F.heroU.uRim.value = on('rim') ? 1 : 0; F.heroU.uSee.value = F.backU.uSee.value = SEE / 4;
  const sk = R.shake > 0.3 ? R.shake : 0, cx = Math.round(cam.x + (Math.random() - 0.5) * sk * 1.4); camera.position.set(cx, CAMY + Math.round((Math.random() - 0.5) * sk), CAMD); camera.rotation.set(0, 0, 0); camera.updateMatrixWorld(); U.uCam.value.copy(camera.position);
}
let shadowState = null;
function draw() {
  if (!RT) return;
  const sh = on('shadow'); if (sh !== shadowState) { shadowState = sh; for (const e of S.lights) if (e.l.userData.shadow) e.l.castShadow = sh; }
  for (const m of F.rain) m.visible = on('rain');
  renderer.setClearColor(0x05080c, 1);
  // 1. 床に映す絵：舞台を上下に返して、同じカメラで撮る
  WU.uReflOn.value = on('refl') ? 1 : 0;
  if (on('refl')) { for (const m of S.floors) m.visible = false; scene.scale.y = -1; scene.updateMatrixWorld(true); camera.layers.set(0);
    renderer.setRenderTarget(RT.refl); renderer.clear(); renderer.render(scene, camera);
    scene.scale.y = 1; scene.updateMatrixWorld(true); for (const m of S.floors) m.visible = true; }
  // 2. 舞台（＋雨）
  camera.layers.set(0); camera.layers.enable(2); renderer.setRenderTarget(RT.scene); renderer.clear(); renderer.render(scene, camera);
  // 3. 霧と光（舞台の奥行きを見て、物の後ろは描かない）
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(RT.atmo); renderer.clear();
  if (on('atmo')) { camera.layers.set(1); renderer.render(scene, camera); }
  // 4. にじみ（明るい所だけ）と、ぼかし
  const u = mFinal.uniforms;
  if (on('bloom')) { mBright.uniforms.t.value = RT.scene.texture; mBright.uniforms.ta.value = RT.atmo.texture; pass(mBright, RT.b1a); blur(RT.b1a, RT.b1b, RT.b1a, 1.2); blur(RT.b1a, RT.b2b, RT.b2a, 1.0); blur(RT.b2a, RT.b2b, RT.b2a, 1.6); }
  if (on('dof')) { blur(RT.scene, RT.a, RT.b, 1.0); blur(RT.b, RT.a, RT.b, 1.5); }
  // 5. 画面の解像度で合成
  u.tScene.value = RT.scene.texture; u.tBlur.value = RT.b.texture; u.tAtmo.value = RT.atmo.texture; u.tB1.value = RT.b1a.texture; u.tB2.value = RT.b2a.texture; u.tDepth.value = RT.scene.depthTexture;
  u.uOn.value.set(on('bloom') ? 1 : 0, on('atmo') ? 1 : 0, on('dof') ? 1 : 0, on('grade') ? 1 : 0); u.uFront.value = FX.dofFront ? 1 : 0; u.uSeed.value.set(Math.random(), Math.random());
  pass(mFinal, null);
  renderer.shadowMap.autoUpdate = true;
}

// ---- 入力（pixel-field / ZANKO と同じ：2度押しダッシュ、左クリックで斬る、右クリックでジャンプ・空中でエアダッシュ、タッチ、パッド） ----
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', KeyK: 'jump', KeyX: 'jump', KeyJ: 'attack', KeyZ: 'attack', ShiftLeft: 'dash', ShiftRight: 'dash', KeyL: 'dash', KeyC: 'dash', KeyE: 'interact', KeyW: 'interact', ArrowUp: 'interact', KeyF: 'interact' };
const held = { left: false, right: false, jump: false, dash: false, attack: false, interact: false }, latch = { jump: 0, dash: 0, attack: 0, interact: 0 };
let tapDash = null, lastTap = { dir: 0, at: 0 }, dashLatch = 0, rmbRecent = 0, padSeen = false;
let fakePad = null;
let padPrev = { next: false, close: false }, padEdge = { next: false, close: false }, padBlock = false;   // パッドの「押した瞬間」（記録のパネルの文字送り用）
const mouse = { attack: false, jump: false };
function wake() { if (AU && !AU.ready) try { AU.start(); AU.setPlay(true); } catch (_) { } rainSound(); }
addEventListener('keydown', e => { const act = KEYMAP[e.code]; if (act) e.preventDefault(); if (e.repeat) return; wake();
  if (hud.panel) { if (act === 'interact' || act === 'attack' || act === 'jump' || e.code === 'Enter') hud.next(); else if (e.code === 'Escape') hud.close(); return; }
  if (e.code === 'KeyH') { setHero(); return; }
  if (e.code === 'KeyP') { FX.on = !FX.on; fxUI(); return; }
  if (e.code === 'KeyM' && AU) { AU.setVol('bgm', AU.vol.bgm > 0 ? 0 : 50); return; }
  if (e.code === 'F3') { e.preventDefault(); $('ver').classList.toggle('more'); return; }
  if (!act) return; held[act] = true; if (act in latch) latch[act] = 2;
  if (act === 'left' || act === 'right') { const dir = act === 'left' ? -1 : 1, now = performance.now(); if (lastTap.dir === dir && now - lastTap.at < 240) tapDash = { dir }; lastTap = { dir, at: now }; } });
addEventListener('keyup', e => { const act = KEYMAP[e.code]; if (act) held[act] = false; });
const stickEl = $('stick'), knob = $('stickKnob'), stick = { id: null, ox: 0, oy: 0, axis: 0 }, pointers = new Map();
let buttons = [];
function measureButtons() { buttons = [...document.querySelectorAll('.tbtn')].map(el => { const r = el.getBoundingClientRect(); return { el, act: el.dataset.act, x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }); }
function buttonAt(x, y) { let best = null, bd = 1e9; for (const b of buttons) { if (!b.r) continue; const d = Math.hypot(x - b.x, y - b.y) / b.r; if (d < 1.75 && d < bd) { best = b; bd = d; } } return best; }
function showButtons(o) { for (const b of buttons) b.el.classList.toggle('on', !!o[b.act]); }
function stickStart(e) { const half = (stickEl.offsetWidth || 116) / 2 + 6; stick.id = e.pointerId; stick.ox = clamp(e.clientX, half, frame.clientWidth * 0.5); stick.oy = clamp(e.clientY, half, frame.clientHeight - half); stickEl.style.left = stick.ox + 'px'; stickEl.style.top = stick.oy + 'px'; stickEl.classList.add('active'); stickMove(e); }
function stickMove(e) { const reach = (stickEl.offsetWidth || 116) * 0.31; let dx = e.clientX - stick.ox;
  if (Math.abs(dx) > reach) { stick.ox = e.clientX - Math.sign(dx) * reach; stickEl.style.left = stick.ox + 'px'; dx = Math.sign(dx) * reach; }
  stick.axis = Math.abs(dx) < reach * 0.3 ? 0 : Math.sign(dx); knob.style.transform = 'translate(' + dx + 'px,' + clamp(e.clientY - stick.oy, -reach * 0.4, reach * 0.4) + 'px)'; }
function stickEnd() { stick.id = null; stick.axis = 0; stickEl.classList.remove('active'); stickEl.style.left = stickEl.style.top = ''; knob.style.transform = ''; }
function setTouch(v) { if (isTouch === v) return; isTouch = v; document.body.classList.toggle('touch', v); layout(); }
function press(act) { latch[act] = 2; if (act === 'dash') dashLatch = C.DASH_T; }
frame.addEventListener('pointerdown', e => { wake();
  if (e.pointerType === 'touch') setTouch(true);
  if (e.target.closest('button,#fxPanel')) return;
  if (hud.panel) { e.preventDefault(); hud.next(); return; }
  { const q = hud.promptRect, fr = frame.getBoundingClientRect(), px = e.clientX - fr.left, py = e.clientY - fr.top;      // 案内の札を直接押す
    if (q && px >= q[0] && px <= q[0] + q[2] && py >= q[1] && py <= q[1] + q[3]) { e.preventDefault(); latch.interact = 2; hud.closedAt = performance.now(); return; } }
  if (e.pointerType !== 'touch') return;
  e.preventDefault();
  if (stick.id === null && e.clientX < frame.clientWidth * 0.45 && !buttonAt(e.clientX, e.clientY)) { stickStart(e); return; }
  const b = buttonAt(e.clientX, e.clientY); pointers.set(e.pointerId, b ? b.act : null); if (b) press(b.act); });
addEventListener('pointermove', e => { if (e.pointerId === stick.id) stickMove(e);
  else if (pointers.has(e.pointerId)) { const b = buttonAt(e.clientX, e.clientY), was = pointers.get(e.pointerId), now = b ? b.act : null; if (now !== was) { pointers.set(e.pointerId, now); if (now) press(now); } } });
function pointerEnd(e) { if (e.pointerId === stick.id) stickEnd(); pointers.delete(e.pointerId); }
addEventListener('pointerup', pointerEnd); addEventListener('pointercancel', pointerEnd);
for (const type of ['touchend', 'touchcancel']) addEventListener(type, e => { if (e.touches.length === 0 && (stick.id !== null || pointers.size)) { stickEnd(); pointers.clear(); showButtons({}); } }, { passive: true });
const mouseAct = e => e.button === 0 ? 'attack' : e.button === 2 ? 'jump' : null;
frame.addEventListener('mousedown', e => { const act = mouseAct(e); if (!act || e.target.closest('button,#fxPanel') || hud.panel || performance.now() - (hud.closedAt || 0) < 250) return; e.preventDefault(); mouse[act] = true; latch[act] = 2; if (act === 'jump') rmbRecent = 3; });
addEventListener('mouseup', e => { const act = mouseAct(e); if (act) mouse[act] = false; });
frame.addEventListener('contextmenu', e => e.preventDefault());
function releaseAll() { for (const k in held) held[k] = false; mouse.attack = mouse.jump = false; dashLatch = 0; tapDash = null; stickEnd(); pointers.clear(); showButtons({}); }
addEventListener('blur', releaseAll);
function readInput() {
  if (ext) return Object.assign({}, ext);
  const inp = { left: held.left, right: held.right, jump: held.jump || mouse.jump, dash: held.dash, attack: held.attack || mouse.attack, interact: held.interact };
  if (dashLatch > 0) { dashLatch--; inp.dash = true; }
  if (rmbRecent > 0) { rmbRecent--; inp.jumpAirDash = true; }
  if (stick.axis < 0) inp.left = true; if (stick.axis > 0) inp.right = true;
  const tt = {}; for (const act of pointers.values()) if (act) { inp[act] = true; tt[act] = true; }
  if (tt.dash) inp.autoDash = true;
  if (isTouch) showButtons(tt);
  const pads = fakePad ? [fakePad] : navigator.getGamepads ? navigator.getGamepads() : []; let pNext = false, pClose = false;
  for (const g of pads) { if (!g) continue; const b = i => g.buttons[i] && g.buttons[i].pressed;
    if (b(0) || b(2) || b(3) || b(12)) pNext = true; if (b(1) || b(9)) pClose = true;
    if (b(14) || g.axes[0] < -0.5) inp.left = true; if (b(15) || g.axes[0] > 0.5) inp.right = true;
    if (padBlock) continue;                    // パネルを送った・閉じたボタンは、離すまでプレイの入力にしない（閉じた瞬間に跳ねたり斬ったりしない）
    if (b(0)) inp.jump = true; if (b(2)) inp.attack = true; if (b(1) || b(5) || b(7)) inp.dash = true; if (b(3) || b(12)) inp.interact = true;
    if (!padSeen && (b(0) || b(1) || b(2))) { padSeen = true; wake(); } }
  padEdge = { next: pNext && !padPrev.next, close: pClose && !padPrev.close }; padPrev = { next: pNext, close: pClose }; if (padBlock && !pNext && !pClose) padBlock = false;
  for (const k in latch) if (latch[k] > 0) { inp[k] = true; latch[k]--; }
  if (tapDash) { const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0); if (dir !== tapDash.dir) tapDash = null; else inp.dash = inp.autoDash = true; }
  if (inp.left && inp.right) { inp.left = lastTap.dir < 0; inp.right = lastTap.dir > 0; }
  return inp;
}
// 雨の音（ざーっという帯のノイズ。最初の操作で鳴りはじめる）
let rainCtx = null;
function rainSound() { if (rainCtx) { if (rainCtx.state === 'suspended') rainCtx.resume(); return; }
  try { const c = rainCtx = new (window.AudioContext || window.webkitAudioContext)(), n = c.sampleRate * 2, buf = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = b * 0.6 + w * 0.4; d[i] = b; } }
    const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    const g = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.05, c.currentTime + 1.5); s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(c.destination); s.start(); rainSound.gain = g; } catch (_) { } }

// ---- UI（ドットにしない） ----
function fxUI() { const box = $('fxList'); box.innerHTML = '';
  for (const [k, name] of FXKEYS) { const b = document.createElement('button'); b.className = 'pbtn' + (FX[k] ? ' on' : '') + (k === 'on' ? ' master' : ''); b.textContent = name + '：' + (FX[k] ? 'ON' : 'OFF');
    if (k !== 'on' && !FX.on || k === 'dofFront' && !FX.dof) b.disabled = true; b.addEventListener('click', () => { FX[k] = !FX[k]; fxUI(); }); box.appendChild(b); }
  const row = document.createElement('label'); row.className = 'srow'; row.innerHTML = '<span>主人公の見え方：<b id="seeVal"></b></span><input type="range" min="0" max="4" step="1">';
  const sl = row.querySelector('input'); sl.value = SEE; row.querySelector('b').textContent = SEENAME[SEE]; sl.addEventListener('input', () => { SEE = +sl.value; $('seeVal').textContent = SEENAME[SEE]; }); box.appendChild(row);
  const hint = document.createElement('div'); hint.className = 'shint'; hint.textContent = '後ろの霧・縁の光の下限・服の暗部の3つを一緒に動かす'; box.appendChild(hint);
  $('fxBtn').textContent = '演出：' + (FX.on ? 'ON' : 'OFF'); }
$('fxBtn').addEventListener('click', () => $('fxPanel').classList.toggle('show'));
// 操作キャラの切り替え（H キー／右上のボタン）。骨組みと当たり判定は同じなので、その場で見た目だけ替わる。選択は保存しない。?hero=white で最初からフードの男
function setHero(look) { if (arguments.length === 0) look = A.look ? undefined : 'white'; A.look = look; A.tailA.init = A.tailB.init = A.pony.init = A.chest.init = false; $('heroBtn').textContent = 'キャラ：' + (look ? 'フードの男' : '今の主人公'); }
$('heroBtn').addEventListener('click', () => setHero());
if (/[?&]hero=white/.test(location.search)) setHero('white');
// 全画面（スマホ用。使えない環境ではボタンを出さない）
{ const fsBtn = $('fsBtn'), el = document.documentElement, can = !!(document.fullscreenEnabled && el.requestFullscreen), isFs = () => !!document.fullscreenElement;
  const show = () => { fsBtn.textContent = '全画面：' + (isFs() ? 'ON' : 'OFF'); };
  if (!can) fsBtn.style.display = 'none';
  fsBtn.addEventListener('click', () => { const p = isFs() ? document.exitFullscreen() : el.requestFullscreen({ navigationUI: 'hide' });
    Promise.resolve(p).then(() => { if (isFs() && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => { }); })
      .catch(() => { fsBtn.textContent = '全画面：使えません'; setTimeout(show, 1800); }); });
  document.addEventListener('fullscreenchange', () => { show(); layout(); }); show(); }
let fps = 0, fpsN = 0, fpsT = performance.now();
function info() { $('ver').innerHTML = '夜の街ルック試作 ' + VERSION + '<span>' + fps + 'fps ・ ' + W + '×' + H + ' → ' + (W * FS) + '×' + (H * FS) + (HALF ? '' : ' ・ 8bit') + '</span>'; }

window.__game = { get sim() { return sim; }, get hero() { return A; }, hud, ACT, project, FX, see(v) { SEE = v; }, seeNow() { return SEE; }, fxUI, S, F, cam, get view() { return [W, H, FS]; },
  step(n) { for (let i = 0; i < (n || 1); i++) tick(); update(); draw(); hud.draw(); }, fast(n) { for (let i = 0; i < (n || 1); i++) { tick(); update(); } draw(); hud.draw(); }, pad(btns) { fakePad = btns ? { axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: btns.includes(i) })) } : null; }, input(k) { ext = k; }, place(x) { sim.p.x = x; cam.x = x; A.lastX = x; A.pony.init = false; A.chest.init = false; }, layout };
let last = performance.now(), acc = 0;
function loop(now) {
  requestAnimationFrame(loop);                          // 先に次のコマを予約する（途中で落ちても止まらない）
  if (!RT) { layout(); last = now; if (!RT) return; }   // 読みこみ時に枠の大きさが 0 だった場合は、ここで作り直す
  acc += Math.min(0.1, (now - last) / 1000); last = now; let n = 0; while (acc >= 1 / 60 && n < 5) { tick(); acc -= 1 / 60; n++; }
  update(); draw(); hud.draw();
  fpsN++; if (now - fpsT >= 500) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; info(); }
}
document.body.classList.toggle('touch', isTouch);
addEventListener('resize', layout); if (window.visualViewport) visualViewport.addEventListener('resize', layout);
if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(frame);
layout(); fxUI(); cam.x = clamp(sim.p.x + 60, W / 2 + 6, WORLD - W / 2 - 6);
if (!/[?&]manual/.test(location.search)) requestAnimationFrame(loop);
})();
