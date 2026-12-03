// 敵：ドットのテクスチャを貼った小さな 3D の物として舞台に置く（光・影・床の映りこみは、舞台と同じ仕組みがそのまま効く）。
// 色の役割は ZANKO と同じ：暗い鉄色の本体に、琥珀色の発光部。
(function (G) {
'use strict';
G.Actors = { build };
function build(THREE, S, sim) {
  const K = S.kit, list = [];
  const tIron = K.makeTex(16, 16, (x, y) => { const e = x === 0 || y === 0, r = (x % 8 === 2 && y % 8 === 2); let k = 0.9 + K.hash2(x >> 1, y >> 1) * 0.2; if (e) k = 0.55; if (x === 1 || y === 1) k *= 1.2; if (r) k = 1.5;
    return [70 * k, 76 * k, 88 * k]; }, { mip: false });
  const tStraw = K.makeTex(8, 8, (x, y) => { const k = (y % 3 === 0 ? 0.6 : 1) * (0.85 + K.hash2(x, y >> 1) * 0.3); return [150 * k, 124 * k, 78 * k]; }, { mip: false });
  const amber = () => { const m = new THREE.MeshBasicMaterial({ fog: false }); m.color.set(0xffb040).multiplyScalar(2.6); return m; };
  const part = (g, w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  for (const e of sim.enemies) {
    const g = new THREE.Group(), body = new THREE.MeshStandardMaterial({ map: tIron, roughness: 0.42, metalness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 }), eye = amber();
    const a = { e, g, body, eye, legs: [], eyeAt: [0, 0, 0] };
    if (e.type === 'dummy') {            // 標的：杭に藁、その上に鉄の兜
      const straw = new THREE.MeshStandardMaterial({ map: tStraw, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0 }); a.straw = straw;
      part(g, 3, 30, 3, 0, 15, 0, body); part(g, 16, 2, 8, 0, 1, 0, body);
      part(g, 11, 13, 7, 0, 14, 0, straw); part(g, 18, 3, 3, 0, 18, 0, body);
      part(g, 10, 8, 8, 0, 26, 0, body); part(g, 12, 2, 10, 0, 30, 0, body);
      part(g, 7, 1.6, 0.6, 0.5, 26, 4.3, eye).castShadow = false; a.eyeAt = [0.5, 26, 5];
    } else {                              // 巡回機：低い箱の胴、前に一つ目、短い脚
      part(g, 20, 8, 12, 0, 8, 0, body); part(g, 14, 4, 10, -1, 14, 0, body); part(g, 2, 7, 2, -6, 19, 0, body);
      part(g, 0.6, 3.4, 5, 10.3, 9, 0, eye).castShadow = false; part(g, 5, 3, 0.6, 7, 9, 6.3, eye).castShadow = false; a.eyeAt = [10, 9, 6];
      for (const [x, z] of [[-7, 5], [0, 5], [7, 5], [-7, -5], [0, -5], [7, -5]]) a.legs.push(part(g, 2, 5, 2, x, 2.5, z, body));
    }
    S.scene.add(g);
    a.halo = { x: e.x, y: 20, D: -6, r: e.type === 'dummy' ? 13 : 16, c: [1, 0.62, 0.2], k: 0.55 }; S.halos.push(a.halo);
    list.push(a);
  }
  return { list, update(groundY, t) {
    for (const a of list) { const e = a.e, g = a.g; g.visible = !e.dead; a.halo.k = e.dead ? 0 : 0.55;
      g.position.set(Math.round(e.x), groundY - e.y, 0);
      const f = e.flash > 0 ? e.flash / 8 : 0; a.body.emissiveIntensity = f * 0.9; if (a.straw) a.straw.emissiveIntensity = f * 0.9;
      g.rotation.z = e.stun > 0 ? Math.sin(e.stun * 1.1) * 0.09 * Math.min(e.stun, 10) / 10 : 0;
      if (e.type === 'patrol') { g.scale.x = e.dir < 0 ? -1 : 1; const mv = e.stun > 0 ? 0 : 1; a.legs.forEach((m, i) => { m.position.y = 2.5 + Math.max(0, Math.sin(t * 14 + i * 2.1)) * 1.5 * mv; }); g.position.y += Math.sin(t * 7) * 0.4; }
      if (a.halo.mesh) a.halo.mesh.position.set(g.position.x + a.eyeAt[0] * g.scale.x, g.position.y + a.eyeAt[1], a.eyeAt[2] + 1);
    } } };
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
