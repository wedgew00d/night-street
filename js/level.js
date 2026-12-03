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
  // 敵：路地の前に標的2体（壊しても戻る）、店の窓の前に巡回機1体
  ents.push({ type: 'dummy', x: 452, y: GY * T }, { type: 'dummy', x: 496, y: GY * T });
  ents.push({ type: 'patrol', x: 800, y: GY * T, x0: 716, x1: 868 });
  // 調べる物：張り紙、自販機（回復）、シャッターの制御盤、公衆端末
  ents.push({ type: 'term', x: 374, y: GY * T, id: 'notice', title: '張り紙 // NOTICE', pages: ['「第7区画 夜間の通行は自己責任で」', '下に手書きで、「巡回機は 24H の看板の手前まで」。'] });
  ents.push({ type: 'heal', x: 248, y: GY * T, id: 'vend' });
  ents.push({ type: 'switch', x: 218, y: GY * T, id: 'shutter', gate: 'none' });
  ents.push({ type: 'term', x: 997, y: GY * T, id: 'phone', title: '公衆端末 // PT-0431', pages: ['記録 1/2：「雨が上がるまで、店の灯りは落とさないこと」', '記録 2/2：「路地の金網は、内側からしか開かない」', '（接続先：OPS-ROOM。回線は生きている）'] });
  ents.push({ type: 'goal', x: 400 * T, y: -40 });      // この試作にゴールは無い（届かない所に置く）
  return { W, H, t, mat, ents, signs: [], gates: [], GY };
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
