// 舞台のルール側（当たり判定）。平らな歩道と、両端の壁だけ。絵は js/stage.js が 3D で作る。
(function (G) {
'use strict';
G.PixelLevel = function (T) {
  const W = 70, H = 30, GY = 22, t = new Uint8Array(W * H), mat = new Uint8Array(W * H), ents = [];
  const rect = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < W && j < H) t[j * W + i] = 1; };
  rect(0, GY, W, H - GY);          // 歩道
  rect(0, 0, 2, GY);               // 左端
  rect(W - 2, 0, 2, GY);           // 右端
  ents.push({ type: 'start', x: 9 * T + 8, y: GY * T });
  ents.push({ type: 'goal', x: 400 * T, y: -40 });      // この試作にゴールは無い（届かない所に置く）
  return { W, H, t, mat, ents, signs: [], gates: [], GY };
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
