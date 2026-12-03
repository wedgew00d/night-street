// 舞台：夜の街の一角を 3D で組む。絵（テクスチャ）は全部コードでドットとして描く。
// 単位は pixel-field と同じ（1 = 遊ぶ面での 1 画素）。x=横、y=上、D=奥行き（手前が負、奥が正。three.js の z は -D）。
(function (G) {
'use strict';
const SEED = 7;
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + SEED * 1442695 | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// 周期つきの値ノイズ（per で折り返すので、タイルにしても継ぎ目が出ない）
function pnoise(x, y, per, s) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash2(((a % per) + per) % per + s * 131, ((b % per) + per) % per + s * 17);
  return (h(ix, iy) * (1 - ux) + h(ix + 1, iy) * ux) * (1 - uy) + (h(ix, iy + 1) * (1 - ux) + h(ix + 1, iy + 1) * ux) * uy; }
function fbm(x, y, per, s) { return pnoise(x, y, per, s) * 0.5 + pnoise(x * 2, y * 2, per * 2, s + 1) * 0.3 + pnoise(x * 4, y * 4, per * 4, s + 2) * 0.2; }
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

G.Stage = { build, hash2, pnoise, fbm };

function build(THREE) {
  const scene = new THREE.Scene();
  const FOGC = 0x0b1520;
  scene.fog = new THREE.FogExp2(FOGC, 0.00135);
  const S = { scene, lights: [], halos: [], shafts: [], floors: [], flick: [], WORLD: 70 * 16 };

  // ---- ドットのテクスチャ ----
  function makeTex(w, h, fn, o) {
    o = o || {}; const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cx = cv.getContext('2d'), im = cx.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x, y), i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c.length > 3 ? c[3] : 255; }
    cx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.minFilter = o.mip === false ? THREE.NearestFilter : THREE.NearestMipmapLinearFilter; t.generateMipmaps = o.mip !== false;
    t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.userData = { w, h }; return t;
  }
  // 2×2 の塊で質感を置く（点のノイズは使わない）
  const clump = (x, y, s) => hash2((x >> 1) + ((y >> 1) & 1) + s * 31, (y >> 1) + s * 57);
  const shade = (c, k) => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];

  const BR = ['#7a4a46', '#6a3e40', '#8a5648', '#5c3a40'].map(hex), MORTAR = hex('#2a2630');
  const tBrick = makeTex(64, 48, (x, y) => {
    const row = Math.floor(y / 6), ox = (row & 1) * 8, bx = Math.floor((x + ox) / 16), lx = (x + ox) % 16, ly = y % 6;
    if (lx === 0 || ly === 0) return MORTAR;
    const r = hash2(bx + 9, row + 3); let c = BR[(r * 4) | 0]; if (r > 0.93) c = hex('#3a2c36');
    let k = 1; if (ly === 1) k = 1.18; if (ly === 5) k = 0.8; if (lx === 1) k *= 1.06; if (lx === 15) k *= 0.86;
    const n = clump(x, y, 1); if (n > 0.78) k *= 0.84; else if (n < 0.12) k *= 1.1;
    return shade(c, k);
  });
  const CONC = hex('#7c7e88');
  const tConc = makeTex(128, 128, (x, y) => {
    let k = 0.82 + fbm(x / 32, y / 32, 4, 5) * 0.36;
    const streak = pnoise(x / 5, 0.5, 26, 9); if (streak > 0.66) k *= 1 - (streak - 0.66) * 1.1 * (0.4 + 0.6 * pnoise(x / 9, y / 40, 3, 4));
    const n = clump(x, y, 2); if (n > 0.82) k *= 0.9; else if (n < 0.1) k *= 1.07;
    if (y % 64 === 0 || x % 64 === 0) k *= 0.6; if (y % 64 === 1 || x % 64 === 1) k *= 1.12;
    if ((x % 64 === 8 || x % 64 === 56) && (y % 64 === 8 || y % 64 === 56)) k *= 0.5;
    return shade(CONC, k);
  });
  const SLAB = hex('#6a6c78');
  const tSlab = makeTex(96, 96, (x, y) => {
    const sx = Math.floor(x / 24), sy = Math.floor(y / 24), lx = x % 24, ly = y % 24;
    if (lx === 0 || ly === 0) return shade(SLAB, 0.42);
    let k = 0.86 + hash2(sx + 40, sy + 40) * 0.26; if (lx === 1 || ly === 1) k *= 1.1; if (lx === 23 || ly === 23) k *= 0.86;
    const n = clump(x, y, 3); if (n > 0.8) k *= 0.87; else if (n < 0.1) k *= 1.08;
    if (hash2(sx + 7, sy + 1) > 0.7 && Math.abs((lx - 4) - (ly * 0.7 + pnoise(ly / 3, sx, 8, 6) * 4)) < 0.6) k *= 0.55;   // ひび
    return shade(SLAB, k);
  });
  const ASPH = hex('#40434e');
  const tAsph = makeTex(64, 64, (x, y) => { let k = 0.9 + pnoise(x / 8, y / 8, 8, 12) * 0.2; const n = clump(x, y, 4); if (n > 0.86) k *= 1.28; else if (n < 0.2) k *= 0.8; return shade(ASPH, k); });
  const tShutter = makeTex(32, 32, (x, y) => { const ly = y % 4; let k = ly === 0 ? 0.5 : ly === 1 ? 1.15 : ly === 3 ? 0.82 : 1; k *= 0.9 + pnoise(x / 6, y / 20, 5, 8) * 0.2; if (pnoise(x / 3, 1, 10, 3) > 0.72) k *= 0.8; return shade(hex('#5e6a78'), k); });
  const tMetal = makeTex(32, 32, (x, y) => { let k = 0.9 + pnoise(x / 10, y / 10, 3, 21) * 0.2; if (clump(x, y, 6) > 0.85) k *= 0.85; return shade(hex('#4a525e'), k); });
  const tDark = makeTex(16, 16, (x, y) => shade(hex('#30343e'), clump(x, y, 7) > 0.8 ? 0.85 : 1));
  const tGreen = makeTex(32, 32, (x, y) => { let k = 0.9 + pnoise(x / 8, y / 8, 4, 31) * 0.2; if (y % 16 === 0) k *= 0.6; if (y % 16 === 1) k *= 1.2; if (clump(x, y, 8) > 0.84) k *= 0.82; return shade(hex('#2e5a58'), k); });
  const tCrate = makeTex(24, 24, (x, y) => { const e = x === 0 || y === 0 || x === 23 || y === 23, e2 = x === 1 || y === 1 || x === 22 || y === 22; let k = e ? 0.5 : e2 ? 1.15 : 0.9 + hash2(x >> 2, 3) * 0.15; if (!e && !e2 && Math.abs(x - y) < 2) k *= 0.7; return shade(hex('#7a6248'), k); });
  const tDoor = makeTex(32, 48, (x, y) => { const e = x < 2 || x > 29 || y < 2; let k = e ? 0.6 : 1; if (!e && (y === 22 || x === 2 || y === 2)) k = 1.2; if (x > 23 && x < 27 && y > 24 && y < 28) return hex('#b8b0a0'); return shade(hex('#3c5650'), k * (0.92 + clump(x, y, 9) * 0.14)); });
  // 金網（抜きのある絵）
  const tFence = makeTex(12, 12, (x, y) => ((x + y) % 12 < 2 || (x - y + 12) % 12 < 2) ? [96, 104, 116, 255] : [0, 0, 0, 0], { mip: false });
  // 濡れの地図：R=水たまり、G=波紋のゆらぎ
  const tWet = makeTex(256, 256, (x, y) => [fbm(x / 64, y / 64, 4, 40) * 255, pnoise(x / 6, y / 6, 42, 50) * 255, 0], { mip: false });
  tWet.magFilter = tWet.minFilter = THREE.LinearFilter; S.tWet = tWet;

  const mats = new Map();
  function std(tex, o) { o = o || {}; const key = (tex ? tex.uuid : 'none') + JSON.stringify(o); if (mats.has(key)) return mats.get(key);
    const m = new THREE.MeshStandardMaterial(Object.assign({ map: tex || null, roughness: 0.82, metalness: 0 }, o)); mats.set(key, m); return m; }
  const glow = (tex, gain, o) => { const m = new THREE.MeshBasicMaterial(Object.assign({ map: tex || null, fog: false }, o)); m.color.setScalar(gain); m.userData.gain = gain; return m; };

  // ---- 形の置き方（範囲で指定する。絵は 1 テクセル = 1 単位で、世界の格子に合わせる） ----
  function fitUV(geo, sizes, tex, org) {      // sizes: 面ごとの [横, 縦]
    if (!tex) return; const uv = geo.attributes.uv, tw = tex.userData.w, th = tex.userData.h;
    for (let f = 0; f < sizes.length; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, (uv.getX(k) * sizes[f][0] + (org ? org[0] : 0)) / tw, (uv.getY(k) * sizes[f][1] + (org ? org[1] : 0)) / th); }
  }
  function add(m, o) { o = o || {}; m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; scene.add(m); return m; }
  function box(x0, x1, y0, y1, D0, D1, mat, o) {
    const w = x1 - x0, h = y1 - y0, d = D1 - D0, g = new THREE.BoxGeometry(w, h, d);
    const tex = Array.isArray(mat) ? mat[4].map : mat.map;
    fitUV(g, [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], tex, [x0, y0]);
    const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -(D0 + D1) / 2); return add(m, o);
  }
  function plane(x0, x1, y0, y1, D, mat, o) {   // 手前を向いた板
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0); if (!(o && o.stretch)) fitUV(g, [[x1 - x0, y1 - y0]], mat.map, [x0, y0]);
    const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -D); return add(m, o);
  }
  function floor(x0, x1, D0, D1, y, mat, o) {
    const g = new THREE.PlaneGeometry(x1 - x0, D1 - D0); fitUV(g, [[x1 - x0, D1 - D0]], mat.map, [x0, D0]);
    const m = new THREE.Mesh(g, mat); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, -(D0 + D1) / 2); return add(m, o);
  }
  function side(x, D0, D1, y0, y1, face, mat, o) {   // 横を向いた板（face=+1 で右向き）
    const g = new THREE.PlaneGeometry(D1 - D0, y1 - y0); if (!(o && o.stretch)) fitUV(g, [[D1 - D0, y1 - y0]], mat.map, [D0, y0]);
    const m = new THREE.Mesh(g, mat); m.rotation.y = face * Math.PI / 2; m.position.set(x, (y0 + y1) / 2, -(D0 + D1) / 2); return add(m, o);
  }
  // ---- 光 ----
  function point(x, y, D, color, power, range) { const l = new THREE.PointLight(color, power, range, 2); l.position.set(x, y, -D); scene.add(l); const e = { l, base: power, kind: 'point' }; S.lights.push(e); return e; }
  function spot(x, y, D, tx, ty, tD, color, power, range, angle, shadow) {
    const l = new THREE.SpotLight(color, power, range, angle, 0.55, 2); l.position.set(x, y, -D); l.target.position.set(tx, ty, -tD); scene.add(l); scene.add(l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 8; l.shadow.camera.far = range; l.shadow.bias = -0.0015; l.userData.shadow = true; }
    const e = { l, base: power, kind: 'spot' }; S.lights.push(e); return e;
  }
  scene.add(new THREE.HemisphereLight(0x33486a, 0x10141c, 0.7));
  S.ambient = new THREE.Vector3(0.105, 0.14, 0.2);

  // ---- 地面（濡れた床。映りこみは main 側のシェーダー差しこみで足す） ----
  const mSlab = std(tSlab, { roughness: 0.7 }), mAsph = std(tAsph, { roughness: 0.62 }), mAsph2 = std(tAsph, { roughness: 0.66, color: 0xc8d0dc });
  S.floors.push(floor(-260, 1380, -34, 46, 0, mSlab));             // 歩道（遊ぶ面はこの上、D=0）
  S.floors.push(floor(-260, 1380, -300, -40, 0, mAsph));           // 手前の車道
  S.floors.push(floor(400, 620, 46, 760, 0, mAsph2));              // 奥へ抜ける路地
  S.floors.push(floor(-400, 1500, 760, 900, 0, mAsph2));           // 路地の先の通り
  S.wetMats = [mSlab, mAsph, mAsph2];
  box(-260, 1380, 0, 3, -40, -34, std(tConc, { roughness: 0.75 }));                       // 縁石
  floor(-260, 1380, -168, -164, 0.15, std(null, { color: 0xb0a060, roughness: 0.6 }));   // 車道の線

  // ---- 左の建物（煉瓦。シャッターの店、裏口、自販機） ----
  const mBrick = std(tBrick), mConc = std(tConc), mMetal = std(tMetal, { roughness: 0.5, metalness: 0.4 }), mDark = std(tDark, { roughness: 0.6 });
  box(-400, 400, 0, 420, 46, 760, mBrick, { cast: true });
  box(-400, 400, 0, 12, 43, 46, mConc);                                          // 腰の巾木
  box(-400, 400, 118, 124, 41, 46, mConc, { cast: true });                       // 2階の境の出っぱり
  // 裏口と、その上の灯り
  box(40, 82, 0, 60, 43, 46, mDark); plane(44, 78, 0, 54, 42.6, std(tDoor, { roughness: 0.55 }));
  box(56, 66, 64, 68, 40, 46, mMetal);
  plane(57, 65, 62.5, 64, 39.9, glow(null, 2.2, { color: 0xffffff })).material.color.set(0xd8ffe8).multiplyScalar(2.2);
  point(61, 58, 30, 0xb8f0d0, 0.95, 120); S.halos.push({ x: 61, y: 62, D: 39, r: 26, c: [0.5, 0.9, 0.7], k: 0.5 });
  // シャッターと、その上のネオン
  box(104, 206, 0, 76, 42, 46, mDark);
  const tBar = makeTex(94, 70, (x, y) => { // 店の中：棚の瓶、カウンター、丸椅子
    if (y < 34) { const sh = y % 11 === 10, bx = x % 6, by = y % 11; if (sh) return [70, 40, 30]; if (bx > 0 && bx < 5 && by > 2 && x > 6 && x < 88) { const k = hash2(Math.floor(x / 6), Math.floor(y / 11)); return by < 5 ? [200, 180, 150] : k < 0.3 ? [240, 120, 60] : k < 0.55 ? [120, 210, 190] : k < 0.8 ? [230, 80, 150] : [250, 220, 120]; } return [58, 26, 40]; }
    if (y < 38) return [255, 150, 190]; if (y < 54) return (x % 14 === 0) ? [50, 24, 30] : [96, 50, 44];
    const st = (x - 18) % 26; if (st > -1 && st < 9 && y < 60) return [30, 18, 26]; if (st > 3 && st < 6) return [30, 18, 26]; return [44, 24, 34];
  }, { mip: false, clamp: true });
  const barIn = glow(tBar, 0); plane(108, 202, 0, 70, 41.75, barIn, { recv: false, stretch: true });
  const shutter = plane(108, 202, 0, 70, 41.6, std(tShutter, { roughness: 0.45, metalness: 0.3 }));
  const lBarIn = point(155, 36, 30, 0xffa070, 0, 190);
  S.shutter = { mesh: shutter, inside: barIn, light: lBarIn, open: 0, want: 0 };
  // 制御盤（シャッターの右）
  box(213, 223, 22, 38, 43, 46, mMetal, { cast: true }); S.swLamp = plane(216, 220, 31, 34, 42.8, glow(null, 2.5), { recv: false }); S.swLamp.material.color.set(0xffb040).multiplyScalar(2.5);
  box(104, 206, 70, 78, 39, 46, mMetal, { cast: true });
  box(112, 198, 84, 114, 40, 46, mDark, { cast: true });
  const neonBar = sign('BAR', 3, [255, 70, 170]); const barM = glow(neonBar, 2.4, { transparent: true, alphaTest: 0.4 });
  plane(155 - neonBar.userData.w / 2, 155 + neonBar.userData.w / 2, 88, 88 + neonBar.userData.h, 39.6, barM, { recv: false, stretch: true });
  const lBar = point(155, 92, 22, 0xff3aa0, 1.5, 230); S.halos.push({ x: 155, y: 99, D: 38, r: 70, c: [1, 0.2, 0.62], k: 0.55, link: lBar });
  S.flick.push({ e: lBar, mat: barM, kind: 'neon' });
  // 自販機
  const tVend = makeTex(24, 44, (x, y) => {
    if (x === 0 || x === 23 || y === 0 || y === 43) return [40, 60, 80];
    if (y < 26) { const row = Math.floor((y - 2) / 8), cx = (x - 2) % 5, cy = (y - 2) % 8; if (x < 2 || x > 21 || y < 2) return [200, 240, 250];
      if (cx < 3 && cy > 1 && cy < 7) { const k = hash2(Math.floor((x - 2) / 5), row); return k < 0.33 ? [240, 90, 80] : k < 0.66 ? [90, 200, 240] : [250, 210, 110]; } return [210, 244, 252]; }
    if (y < 30) return (x % 5 === 2) ? [120, 255, 200] : [30, 60, 84];
    if (x > 4 && x < 19 && y > 34 && y < 41) return [14, 22, 34]; return [36, 78, 110];
  }, { mip: false, clamp: true });
  box(236, 260, 0, 44, 30, 45, std(tMetal, { color: 0x4a7a9a, roughness: 0.4 }), { cast: true });
  plane(236, 260, 0, 44, 29.8, glow(tVend, 1.0), { recv: false, stretch: true });
  point(248, 26, 12, 0x7fe0ff, 0.9, 110); S.halos.push({ x: 248, y: 30, D: 29, r: 34, c: [0.4, 0.85, 1], k: 0.4 });
  // 配管、室外機、張り紙
  box(286, 290, 0, 300, 42, 46, mMetal, { cast: true }); box(-20, 286, 132, 135, 43, 46, mMetal);
  for (const y of [40, 110]) box(284, 292, y, y + 3, 41, 46, mDark);
  box(318, 348, 70, 92, 34, 46, std(tShutter, { color: 0xb8c0c8, roughness: 0.5 }), { cast: true }); box(322, 344, 66, 70, 38, 46, mDark);
  const tPoster = makeTex(16, 22, (x, y) => { if (x === 0 || y === 0 || x === 15 || y === 21) return [200, 190, 170]; const b = hash2(x >> 2, y >> 2); return y > 14 ? (((x + y) & 3) === 0 ? [40, 40, 50] : [214, 204, 180]) : b > 0.5 ? [190, 70, 60] : [60, 110, 130]; }, { mip: false, clamp: true });
  for (const [x, y] of [[8, 22], [26, 26], [-14, 20], [366, 24]]) plane(x, x + 16, y, y + 22, 45.6, std(tPoster, { roughness: 0.9 }), { stretch: true });
  // 上の階の窓（灯りの点いた窓と、暗い窓）
  const tWin = makeTex(32, 40, (x, y) => { if (x < 2 || x > 29 || y < 2 || y > 37 || x === 15 || x === 16) return [26, 30, 40]; const bl = y % 3 === 0; const sil = (x > 20 && y > 22 && (x - 24) * (x - 24) + (y - 28) * (y - 28) < 30) || (x > 22 && x < 26 && y > 28); return sil ? [70, 50, 30] : bl ? [150, 104, 50] : [255, 200, 120]; }, { mip: false, clamp: true });
  const tWinOff = makeTex(32, 40, (x, y) => (x < 2 || x > 29 || y < 2 || y > 37 || x === 15 || x === 16) ? [34, 38, 48] : y % 3 === 0 ? [16, 22, 34] : [24, 34, 52], { mip: false, clamp: true });
  const winOn = glow(tWin, 1.25), winOff = std(tWinOff, { roughness: 0.25, metalness: 0.2 });
  [[-60, 1], [10, 0], [80, 0], [220, 1], [300, 0], [350, 0]].forEach(([x, on]) => { plane(x, x + 32, 142, 182, 45.5, on ? winOn : winOff, { recv: false, stretch: true }); box(x - 2, x + 34, 138, 142, 42, 46, mConc); });
  [[-60, 0], [80, 1], [220, 0], [300, 1]].forEach(([x, on]) => plane(x, x + 32, 222, 262, 45.5, on ? winOn : winOff, { recv: false, stretch: true }));

  // ---- 奥へ抜ける路地（金網、ごみ箱、箱、奥の灯り、突き当たりの通り） ----
  { const g = new THREE.PlaneGeometry(220, 64); fitUV(g, [[220, 64]], tFence);
    const fm = new THREE.MeshStandardMaterial({ map: tFence, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.6 });
    const f = new THREE.Mesh(g, fm); f.position.set(510, 32, -150); f.castShadow = true; f.receiveShadow = false; scene.add(f);
    f.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tFence, alphaTest: 0.5 });
    for (const x of [401, 455, 510, 565, 617]) box(x - 1.5, x + 1.5, 0, 70, 148.5, 151.5, mMetal, { cast: true });
    box(400, 620, 62, 65, 149, 151, mMetal, { cast: true }); }
  box(424, 472, 0, 30, 70, 96, std(tGreen, { roughness: 0.5 }), { cast: true }); box(422, 474, 30, 34, 68, 98, mDark, { cast: true });
  box(578, 602, 0, 24, 84, 108, std(tCrate), { cast: true }); box(584, 606, 24, 44, 88, 110, std(tCrate), { cast: true }); box(550, 574, 0, 24, 96, 120, std(tCrate), { cast: true });
  box(606, 620, 0, 9, 180, 300, mConc, { cast: true }); box(400, 410, 96, 104, 240, 330, mMetal, { cast: true });
  box(596, 620, 150, 156, 290, 306, mDark, { cast: true });
  const lAlley = spot(604, 148, 298, 500, 0, 110, 0x86d8e8, 2.0, 640, 0.62, true);
  S.halos.push({ x: 604, y: 147, D: 297, r: 60, c: [0.5, 0.9, 1], k: 0.7 });
  S.shafts.push({ x: 600, y: 149, D: 250, bx: 520, w0: 6, w1: 200, h: 149, c: [0.36, 0.7, 0.8], k: 0.42, link: lAlley });
  for (const [y, s] of [[150, 0], [171, 1], [196, 2]]) { const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector3(400 + u * 220, y - Math.sin(u * Math.PI) * (8 + s * 3), -(70 + s * 60))); }
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x101822 })); scene.add(ln); }
  // 突き当たり：通りの向こうの建物と、遠いネオン
  const farBuild = (x0, x1, h, D, s) => { const tw = x1 - x0;
    const t = makeTex(tw >> 1, h >> 1, (x, y) => { const wx = x % 7, wy = y % 9, lit = hash2(Math.floor(x / 7) + s * 13, Math.floor(y / 9)) > 0.86, warm = hash2(Math.floor(x / 7) + s, Math.floor(y / 9) + 5) > 0.5;
      if (wx > 1 && wx < 6 && wy > 2 && wy < 7 && y > 6) return lit ? (warm ? [200, 150, 90] : [110, 180, 190]) : [16, 24, 36]; return [20, 30, 44]; }, { clamp: true });
    plane(x0, x1, 0, h, D, new THREE.MeshBasicMaterial({ map: t, fog: true }), { recv: false, stretch: true }); };
  farBuild(250, 470, 330, 900, 1); farBuild(470, 640, 420, 960, 2); farBuild(640, 860, 300, 900, 3); farBuild(60, 250, 380, 980, 4);
  const neonOpen = sign('OPEN', 4, [255, 80, 60]);
  plane(470, 470 + neonOpen.userData.w, 96, 96 + neonOpen.userData.h, 896, glow(neonOpen, 2.2, { transparent: true, alphaTest: 0.4 }), { recv: false, stretch: true });
  point(510, 100, 850, 0xff4a30, 1.6, 420); S.halos.push({ x: 512, y: 110, D: 890, r: 100, c: [1, 0.3, 0.2], k: 0.3 });
  // 空と、遠い街並み（霧の色へ手で寄せておく）
  { const t = makeTex(4, 128, (x, y) => { const u = y / 127; const c = u < 0.6 ? mixc([4, 7, 12], [10, 20, 32], u / 0.6) : mixc([10, 20, 32], [26, 46, 60], (u - 0.6) / 0.4); return c; }, { mip: false, clamp: true }); t.magFilter = THREE.LinearFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 1700), new THREE.MeshBasicMaterial({ map: t, fog: false })); m.position.set(500, 700, -2600); scene.add(m); }
  const skyline = (D, h, s, col, lit) => { const t = makeTex(512, 128, (x, y) => { const bx = Math.floor(x / 14), bh = 30 + hash2(bx, s) * 80 + (hash2(bx >> 2, s + 1) > 0.7 ? 18 : 0), top = 128 - bh, lx = x % 14;
      if (y < top || lx > 11) { if (lx === 5 && y > top - 14 * hash2(bx, s + 9) && y < top && hash2(bx, s + 4) > 0.6) return [col[0], col[1], col[2], 255]; return [0, 0, 0, 0]; }
      if (lx % 3 === 1 && y % 4 === 1 && hash2(x, y + s * 91) > lit) { const w = hash2(x + 3, y) > 0.4; return w ? [150, 120, 80, 255] : [90, 140, 150, 255]; } return [col[0], col[1], col[2], 255]; }, { mip: false });
    const g = new THREE.PlaneGeometry(6400, h); g.attributes.uv.array.forEach((v, i, a) => { if (i % 2 === 0) a[i] = v * (6400 / (h * 4)); });
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, fog: false, transparent: true, alphaTest: 0.5 })); m.position.set(500, h / 2 - 10, -D); scene.add(m); };
  skyline(2300, 900, 3, [15, 28, 40], 0.9); skyline(1700, 620, 5, [11, 21, 31], 0.86);

  // ---- 右の建物（低いコンクリート。縦のネオン、店の窓、屋上） ----
  box(620, 1500, 0, 152, 46, 760, mConc, { cast: true });
  box(620, 1500, 152, 158, 42, 60, mDark, { cast: true });                       // 屋上の縁
  box(620, 1500, 0, 12, 43, 46, mDark);
  // 縦のネオン（壁から手前へ突き出す板。カメラが横切ると、向きが変わって見える）
  const neonHotel = sign('HOTEL', 3, [255, 120, 40], true); const hotelM = glow(neonHotel, 2.3, { transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
  box(694, 699, 30, 30 + neonHotel.userData.h + 10, 16, 44, mDark, { cast: true });
  side(699.4, 30 - neonHotel.userData.w / 2, 30 + neonHotel.userData.w / 2, 35, 35 + neonHotel.userData.h, 1, hotelM, { recv: false, stretch: true });
  side(693.6, 30 - neonHotel.userData.w / 2, 30 + neonHotel.userData.w / 2, 35, 35 + neonHotel.userData.h, -1, hotelM, { recv: false, stretch: true });
  box(694, 699, 90, 94, 44, 46, mMetal);
  const lHot = point(718, 92, 22, 0xff6a20, 1.35, 240), lHot2 = point(676, 92, 22, 0xff6a20, 1.0, 200);
  S.halos.push({ x: 697, y: 98, D: 28, r: 84, c: [1, 0.42, 0.12], k: 0.5, link: lHot });
  // 店の窓（明かりが歩道へこぼれる）と、小さな青いネオン
  const tShop = makeTex(104, 56, (x, y) => { if (x < 3 || x > 100 || y < 3 || y > 52 || x === 51 || x === 52) return [28, 34, 44];
    const bl = y % 4 === 0, sil = (y > 30 && Math.abs(x - 30) < 9 - (y - 30) * 0.1) || (y > 22 && y < 31 && (x - 30) * (x - 30) + (y - 26) * (y - 26) < 20) || (y > 36 && x > 62 && x < 92) || (x > 74 && x < 80 && y > 20);
    return sil ? [44, 40, 40] : bl ? [150, 110, 60] : (y < 12 ? [255, 214, 150] : [240, 180, 110]); }, { mip: false, clamp: true });
  box(752, 868, 10, 76, 43, 46, mDark); plane(758, 862, 14, 70, 42.6, glow(tShop, 1.2), { recv: false, stretch: true });
  box(748, 872, 76, 82, 34, 46, std(tGreen, { color: 0x9a6a5a }), { cast: true });
  spot(810, 50, 40, 810, 0, -20, 0xffb060, 1.5, 170, 1.0, false); S.halos.push({ x: 810, y: 42, D: 41, r: 70, c: [1, 0.66, 0.3], k: 0.32 });
  const neon24 = sign('24H', 2, [80, 230, 255]);
  box(880, 880 + neon24.userData.w + 8, 56, 56 + neon24.userData.h + 8, 42, 46, mDark);
  plane(884, 884 + neon24.userData.w, 60, 60 + neon24.userData.h, 41.6, glow(neon24, 2.2, { transparent: true, alphaTest: 0.4 }), { recv: false, stretch: true });
  point(900, 64, 26, 0x40d8ff, 0.8, 130); S.halos.push({ x: 900, y: 67, D: 40, r: 40, c: [0.3, 0.85, 1], k: 0.45 });
  // 扉、配電箱、非常階段、ごみ袋
  box(936, 978, 0, 62, 43, 46, mDark); plane(940, 974, 0, 56, 42.6, std(tDoor, { color: 0xb09088, roughness: 0.5 }));
  box(951, 963, 66, 70, 40, 46, mMetal); plane(952, 962, 64.5, 66, 39.9, glow(null, 2.2)).material.color.set(0xfff0d0).multiplyScalar(2.2);
  point(957, 60, 30, 0xffe2b0, 0.95, 140); S.halos.push({ x: 957, y: 64, D: 39, r: 28, c: [1, 0.85, 0.6], k: 0.45 });
  box(990, 1004, 30, 52, 41, 46, mMetal, { cast: true }); plane(992, 1002, 38, 49, 40.8, glow(makeTex(10, 11, (x, y) => (x === 0 || y === 0 || x === 9 || y === 10) ? [20, 60, 60] : (y % 2 === 0 && x > 1 && x < 2 + hash2(y, 5) * 7) ? [150, 255, 235] : [16, 44, 46], { mip: false, clamp: true }), 1.6), { recv: false, stretch: true });
  box(988, 1006, 52, 55, 38, 46, mDark, { cast: true }); S.halos.push({ x: 997, y: 44, D: 40, r: 18, c: [0.2, 0.95, 0.84], k: 0.4 });
  for (const y of [100]) { box(1030, 1120, y, y + 2, 26, 46, mMetal, { cast: true }); for (let x = 1030; x <= 1120; x += 10) box(x, x + 1.5, y, y + 22, 26, 27.5, mMetal, { cast: true }); box(1030, 1120, y + 21, y + 23, 26, 28, mMetal, { cast: true });
    for (let i = 0; i < 9; i++) box(1040 + i * 4, 1046 + i * 4, i * 11 + 9, i * 11 + 11, 28, 44, mMetal, { cast: true }); }
  const bag = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.28, flatShading: true });
  for (const [x, y, D, r] of [[1140, 7, 36, 10], [1156, 6, 32, 9], [1149, 16, 38, 8], [1010, 6, 38, 8]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), bag); m.position.set(x, y, -D); m.scale.y = 0.8; m.rotation.set(x, y, D); add(m, { cast: true }); }
  // 屋上：貯水槽、アンテナ、看板の骨組み
  { const cyl = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 34, 10), std(tMetal, { color: 0x8a94a0 })); cyl.position.set(980, 186, -120); add(cyl, { cast: true });
    for (const dx of [-16, 16]) box(980 + dx - 1.5, 980 + dx + 1.5, 158, 170, 104, 107, mMetal); box(960, 1000, 204, 206, 100, 140, mDark);
    box(820, 822, 158, 230, 90, 92, mMetal); box(806, 836, 214, 215.5, 90, 92, mMetal); box(812, 830, 222, 223.5, 90, 92, mMetal);
    plane(819, 823, 230, 233, 90, glow(null, 3)).material.color.set(0xff2a2a).multiplyScalar(3); S.halos.push({ x: 821, y: 231, D: 89, r: 16, c: [1, 0.15, 0.15], k: 0.6, blink: 1.3 }); }
  [[1180, 1], [1250, 0], [1320, 1]].forEach(([x, on]) => plane(x, x + 32, 86, 126, 45.5, on ? winOn : winOff, { recv: false, stretch: true }));

  // ---- 手前（縁石ぎわの街灯、消火栓、柵、電柱、電線。カメラの近くを大きく横切る） ----
  function streetLamp(x, withShadow) {
    box(x - 2, x + 2, 0, 116, -31, -27, mDark, { cast: true }); box(x - 3.5, x + 3.5, 0, 10, -32.5, -25.5, mMetal, { cast: true });
    box(x - 1.5, x + 1.5, 113, 116, -29, -14, mDark, { cast: true }); box(x - 5, x + 5, 110, 114, -27, -14, mMetal, { cast: true });
    plane(x - 4, x + 4, 110.4, 113.4, -27.1, glow(null, 1)).material.color.set(0x6a5a48);
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 10), glow(null, 3)); m.material.color.set(0xffd9a0).multiplyScalar(3); m.rotation.x = Math.PI / 2; m.position.set(x, 109.8, 20.5); scene.add(m); }
    // 灯りは遊ぶ面より手前（D=-20）。主人公の影が、足もとから奥へ落ちる
    const e = spot(x, 108, -20, x, 0, -4, 0xffb066, 2.1, 290, 0.98, withShadow);
    S.halos.push({ x, y: 108, D: -21, r: 46, c: [1, 0.72, 0.4], k: 0.75, link: e });
    S.shafts.push({ x, y: 109, D: -20, bx: x, w0: 8, w1: 210, h: 109, c: [1, 0.66, 0.36], k: 0.34, link: e });
    return e;
  }
  const lampA = streetLamp(316, true), lampB = streetLamp(872, true);
  S.flick.push({ e: lampB, kind: 'buzz' });
  // 消火栓
  { const red = std(null, { color: 0x9a3a30, roughness: 0.4 }); const c = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.5, 15, 8), red); c.position.set(470, 7.5, 24); add(c, { cast: true });
    const d = new THREE.Mesh(new THREE.SphereGeometry(4.2, 8, 5), red); d.position.set(470, 15, 24); add(d, { cast: true }); box(464, 476, 8, 11, -25.5, -22.5, red, { cast: true }); }
  // 柵
  for (let x = 540; x <= 700; x += 32) box(x - 1.5, x + 1.5, 3, 28, -38.5, -35.5, mDark, { cast: true });
  box(540, 700, 25, 27.5, -38, -36, mDark, { cast: true }); box(540, 700, 14, 16, -38, -36, mDark, { cast: true });
  // 標識
  box(148, 151, 0, 70, -33, -30, mMetal, { cast: true }); { const c = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.5, 12), std(null, { color: 0x3a66a0, roughness: 0.4 })); c.rotation.x = Math.PI / 2; c.position.set(149.5, 64, 33.5); add(c, { cast: true }); }
  // 電柱と電線（いちばん手前。暗い影として通りすぎる）
  box(637, 644, 0, 300, -95, -88, std(tDark, { color: 0x8a8076 }), { cast: false }); box(610, 672, 176, 181, -93, -89, mDark);
  for (const [y, D] of [[178, -91], [168, -70], [190, -110]]) { const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push(new THREE.Vector3(-300 + u * 1880, y - Math.sin(((u * 1880 - 300 - 640) / 940) * Math.PI) ** 2 * 26 - 2, -D)); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x06090e, fog: false }))); }
  // カラーコーンと箱
  { const cone = new THREE.Mesh(new THREE.ConeGeometry(5, 15, 8), std(null, { color: 0xd8642a, roughness: 0.5 })); cone.position.set(1000, 7.5, 20); add(cone, { cast: true }); box(994, 1006, 0, 1.5, -26, -14, mDark); }
  box(268, 288, 0, 18, 28, 44, std(tCrate), { cast: true });

  // 刃の光（主人公が斬っている間だけ点く）
  S.blade = point(0, 30, 0, 0x6ad8ff, 0, 150);

  // ---- ネオンの文字（5×7 のドット文字を太らせて、芯を白くする） ----
  function sign(text, sc, col, vertical) {
    const F = { A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', R: '11110100011000111110101001001010001', H: '10001100011000111111100011000110001',
      O: '01110100011000110001100011000101110', T: '11111001000010000100001000010000100', E: '11111100001000011110100001000011111', L: '10000100001000010000100001000011111',
      N: '10001110011010110011100011000110001', P: '11110100011000111110100001000010000', '2': '01110100010000100010001000100011111', '4': '00010001100101010010111110001000010' };
    const n = text.length, gw = 5 * sc, gh = 7 * sc, gap = sc + 1, pad = 2;
    const w = vertical ? gw + pad * 2 : n * gw + (n - 1) * gap + pad * 2, h = vertical ? n * gh + (n - 1) * gap + pad * 2 : gh + pad * 2, m = new Uint8Array(w * h);
    for (let k = 0; k < n; k++) { const g = F[text[k]], ox = pad + (vertical ? 0 : k * (gw + gap)), oy = pad + (vertical ? k * (gh + gap) : 0);
      for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (g[j * 5 + i] === '1') for (let b = 0; b < sc; b++) for (let a = 0; a < sc; a++) m[(oy + j * sc + b) * w + ox + i * sc + a] = 1; }
    const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x];
    return makeTex(w, h, (x, y) => { if (!at(x, y)) return (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) ? [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5, 255] : [0, 0, 0, 0];
      const core = at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1); return core ? [255, 244, 236, 255] : [col[0], col[1], col[2], 255]; }, { mip: false, clamp: true });
  }
  S.kit = { makeTex, std, glow, add, hash2 };
  return S;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
