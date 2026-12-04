// HUD：通信ウィンドウ、舞台の物を指す引き出し線、調べる案内、記録のパネル、体力。
// ドットにしない（Canvas 2D。細い線と小さい字、色は青緑＋白の2色、警告だけ赤。C-07・Project 01 のブリーフィングと同じ決まり）。
// 琥珀色は敵の色なので、HUD には使わない。
(function (G) {
'use strict';
const TEAL = [41, 242, 214], RED = [255, 60, 48], WHITE = '232,255,251';
const MONO = '600 10px ui-monospace,"SF Mono",Menlo,Consolas,monospace', JP = '"Hiragino Sans","Noto Sans JP","Yu Gothic UI",system-ui,sans-serif';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sp = s => s;      // 字間は canvas の letterSpacing で空ける（極細の空白を挟む方法は、Android で大きく開いて、隣の字や棒に重なった）
G.Hud = { build };
function build(o) {     // o: { canvas, frame, project(x, y, D) -> [cssX, cssY], sfx(name), cast }
  const cv = o.canvas, ctx = cv.getContext('2d'), glowCv = document.createElement('canvas'), gctx = glowCv.getContext('2d');
  let fw = 0, fh = 0, k = 1, t = 0, warn = 0, warnWant = 0;
  const H = { glow: true, hp: 16, hpMax: 16, panel: null, prompt: null, queue: [], line: null, pop: 0, glitch: 0, hurtT: 0, said: {} };
  const imgs = {};
  const face = (who, f) => { const c = o.cast[who], key = c.img + (f ? '_' + f : ''); if (!(key in imgs)) { const im = new Image(); im.src = 'assets/portrait/' + key + '.png'; im.onerror = () => { im.bad = true; }; imgs[key] = im; }
    const im = imgs[key]; if (im.complete && !im.bad && im.naturalWidth) return im; const base = imgs[c.img]; return base && base.complete && !base.bad && base.naturalWidth ? base : null; };
  for (const who in o.cast) face(who);
  const acc = a => { const r = TEAL[0] + (RED[0] - TEAL[0]) * warn, g = TEAL[1] + (RED[1] - TEAL[1]) * warn, b = TEAL[2] + (RED[2] - TEAL[2]) * warn; return 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + a + ')'; };
  const teal = a => 'rgba(41,242,214,' + a + ')', white = a => 'rgba(' + WHITE + ',' + a + ')';

  H.resize = function () { fw = o.frame.clientWidth; fh = o.frame.clientHeight; k = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.max(1, Math.round(fw * k)); cv.height = Math.max(1, Math.round(fh * k)); cv.style.width = fw + 'px'; cv.style.height = fh + 'px';
    glowCv.width = Math.max(1, cv.width >> 3); glowCv.height = Math.max(1, cv.height >> 3); };
  // ---- 通信 ----
  H.say = function (id, who, faceName, lines) { if (id) { if (H.said[id]) return; H.said[id] = 1; } for (const l of lines) H.queue.push(Object.assign({ who, face: faceName }, typeof l === 'string' ? { text: l } : l)); };
  H.busy = () => !!H.line || H.queue.length > 0;
  // ---- 記録のパネル（調べる） ----
  H.open = function (th, at) { H.panel = { th, at, i: 0, shown: 0, born: t }; H.glitch = 0.28; o.sfx('talk'); };
  H.next = function () { const p = H.panel; if (!p) return; const text = p.th.pages[p.i]; if (p.shown < text.length) { p.shown = text.length; return; } if (++p.i >= p.th.pages.length) { H.panel = null; H.closedAt = performance.now(); } else { p.shown = 0; o.sfx('page'); } };
  H.close = function () { H.panel = null; H.closedAt = performance.now(); };
  H.hurt = function () { H.hurtT = 1; };

  H.tick = function (dt) {
    t += dt; warnWant = H.hp <= H.hpMax * 0.3 || H.hurtT > 0.4 ? 1 : 0; warn += clamp(warnWant - warn, -dt / 0.3, dt / 0.3);
    H.hurtT = Math.max(0, H.hurtT - dt * 1.4); H.pop = Math.max(0, H.pop - dt / 0.7); H.glitch = Math.max(0, H.glitch - dt);
    if (!H.line && H.queue.length && !H.panel) { const l = H.queue.shift(); H.line = Object.assign({ shown: 0, age: 0, hold: 2.0 + l.text.length * 0.13 }, l); H.pop = 1; H.glitch = 0.24; o.sfx('comm'); }
    if (H.line && !H.panel) { const l = H.line; l.age += dt; const was = l.shown | 0; l.shown = Math.min(l.text.length, l.shown + dt * 34); if ((l.shown | 0) > was && ((l.shown | 0) % 3 === 0)) o.sfx('type');
      if (l.shown >= l.text.length) { l.hold -= dt; if (l.hold <= 0) H.line = null; } }
    if (H.panel) { const p = H.panel, text = p.th.pages[p.i], was = p.shown | 0; p.shown = Math.min(text.length, p.shown + dt * 40); if ((p.shown | 0) > was && ((p.shown | 0) % 3 === 0)) o.sfx('type'); }
  };

  // ---- 部品 ----
  function corners(x, y, w, h, n, col, lw) { ctx.strokeStyle = col; ctx.lineWidth = lw || 1; ctx.beginPath();
    ctx.moveTo(x, y + n); ctx.lineTo(x, y); ctx.lineTo(x + n, y); ctx.moveTo(x + w - n, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + n);
    ctx.moveTo(x + w, y + h - n); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - n, y + h); ctx.moveTo(x + n, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - n); ctx.stroke(); }
  function plate(x, y, w, h, seed) {       // 黒に近い板、点の網、明滅する小さい四角
    ctx.fillStyle = 'rgba(3,9,11,0.78)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = teal(0.1); for (let j = 6; j < h; j += 9) for (let i = 6; i < w; i += 9) ctx.fillRect(x + i, y + j, 1, 1);
    for (let i = 0; i < 5; i++) { const a = Math.sin(t * (1.3 + i * 0.7) + i * 2.1 + seed); if (a < 0.2) continue; const qx = x + 9 * Math.floor((Math.sin(i * 91.7 + seed + Math.floor(t * 0.6 + i)) * 0.5 + 0.5) * (w / 9 - 2)) + 4, qy = y + 9 * Math.floor((Math.sin(i * 37.3 + seed * 3) * 0.5 + 0.5) * (h / 9 - 1)) + 4;
      ctx.fillStyle = teal(0.1 * a); ctx.fillRect(qx, qy, 5, 5); }
    ctx.strokeStyle = acc(0.34); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  const LS = 'letterSpacing' in ctx;
  function label(text, x, y, col, align) { ctx.font = MONO; if (LS) ctx.letterSpacing = '1.2px'; ctx.fillStyle = col; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(sp(text), x, y); ctx.textAlign = 'left'; if (LS) ctx.letterSpacing = '0px'; }
  function wrap(text, maxW, font) { ctx.font = font; const out = [], NOHEAD = '。、．，」』）】！？…ー・：'; let cur = '';
    for (const ch of text) { if (ctx.measureText(cur + ch).width > maxW && cur && !NOHEAD.includes(ch)) { out.push(cur); cur = ch; } else cur += ch; } if (cur) out.push(cur); return out; }      // 句読点は行頭に置かず、前の行にぶら下げる
  const labelW = text => { ctx.font = MONO; if (LS) ctx.letterSpacing = '1.2px'; const w = ctx.measureText(sp(text)).width; if (LS) ctx.letterSpacing = '0px'; return w; };      // 字間を空けた見出しの幅は、端末の書体で変わるので測る
  // 引き出し線：的の角から 45° の短い線、そこから水平線、その上に見出し。起点に小さい四角
  function leader(px, py, text, sub, grow, col) {
    const dirX = px > fw - 190 ? -1 : 1, dirY = py < 70 ? 1 : -1, a = 20, len = Math.max(64, text.length * 7.4 + 14);
    const x1 = px + dirX * a, y1 = py + dirY * a, x2 = x1 + dirX * len, g1 = clamp(grow * 2, 0, 1), g2 = clamp(grow * 2 - 1, 0, 1);
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (x1 - px) * g1, py + (y1 - py) * g1); if (g2 > 0) ctx.lineTo(x1 + (x2 - x1) * g2, y1); ctx.stroke();
    ctx.fillStyle = white(0.95); ctx.fillRect(px - 2, py - 2, 4, 4);
    if (g2 > 0.6) { label(text, dirX > 0 ? x1 + 4 : x1 - 4, y1 - 8, white(0.95), dirX > 0 ? 'left' : 'right'); if (sub) { ctx.font = '11px ' + JP; ctx.fillStyle = col; ctx.textAlign = dirX > 0 ? 'left' : 'right'; ctx.textBaseline = 'middle'; ctx.fillText(sub, dirX > 0 ? x1 + 4 : x1 - 4, y1 + 10); ctx.textAlign = 'left'; } }
  }
  function target(px, py, half, grow, col) { const s = half * (1.6 - 0.6 * clamp(grow * 1.5, 0, 1)); corners(px - s, py - s, s * 2, s * 2, Math.max(3, s * 0.35), col, 1.5); }

  H.draw = function () {
    if (!fw) return; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, fw, fh);
    const small = fw < 560, m = 14, compact = !!(o.compact && o.compact());      // compact：スマホの横持ち（縦が低く、左右の下に操作がある）
    // 体力（左上、版の表示の下）
    { const x = m, y = 58; label('VITAL', x, y + 4, acc(0.9)); const n = H.hpMax, sx = x + Math.ceil(labelW('VITAL')) + 8; H.statusEnd = sx + n * 8 + 18 + labelW('UNIT-07') + 10;
      for (let i = 0; i < n; i++) { const on = i < H.hp; ctx.fillStyle = on ? (i < n * 0.3 && H.hp <= n * 0.3 ? acc(0.95) : white(0.9)) : white(0.14); ctx.fillRect(sx + i * 8, y, 6, 8); }
      ctx.strokeStyle = acc(0.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + 13.5); ctx.lineTo(sx + n * 8 + 6, y + 13.5); ctx.lineTo(sx + n * 8 + 12, y + 7.5); ctx.stroke(); label('UNIT-07', sx + n * 8 + 18, y + 4, white(0.5)); }
    if (H.hurtT > 0) { const g = ctx.createRadialGradient(fw / 2, fh / 2, Math.min(fw, fh) * 0.35, fw / 2, fh / 2, Math.max(fw, fh) * 0.7); g.addColorStop(0, 'rgba(255,40,30,0)'); g.addColorStop(1, 'rgba(255,40,30,' + (0.38 * H.hurtT) + ')'); ctx.fillStyle = g; ctx.fillRect(0, 0, fw, fh); }
    // 舞台の物を指す印（通信の行が持つ）
    const l = H.line;
    if (l && l.mark) { const mk = typeof l.mark === 'function' ? l.mark() : l.mark; if (mk) { const p = o.project(mk.x, mk.y, mk.D || 0), grow = clamp(l.age / 0.35, 0, 1);
      if (p[0] > 20 && p[0] < fw - 20 && p[1] > 20 && p[1] < fh - 20) { target(p[0], p[1], (mk.r || 16) * o.unit(), grow, acc(0.95)); leader(p[0] + (mk.r || 16) * o.unit(), p[1] - (mk.r || 16) * o.unit(), mk.label, mk.sub, grow, acc(0.9)); } } }
    // 敵の体力（頭の上。敵の色＝琥珀色で出す）
    for (const b of (H.bars || [])) { const p = o.project(b.x, b.y, b.D || 0), w = Math.max(22, b.w * o.unit()), x = Math.round(p[0] - w / 2), y = Math.round(p[1] - 9); if (x < -w || x > fw) continue;
      ctx.fillStyle = 'rgba(3,9,11,0.75)'; ctx.fillRect(x - 1, y - 1, w + 2, 6); ctx.fillStyle = 'rgba(255,184,77,0.95)'; ctx.fillRect(x, y, w * clamp(b.v, 0, 1), 4);
      if (b.flash > 0) { ctx.fillStyle = white(0.9 * b.flash); ctx.fillRect(x, y, w * clamp(b.v, 0, 1), 4); } ctx.strokeStyle = white(0.55); ctx.lineWidth = 1; ctx.strokeRect(x - 1.5, y - 1.5, w + 3, 7); }
    H.promptRect = null;
    // 調べる案内（タッチやクリックで、ここを直接押しても調べられる）
    if (H.prompt && !H.panel) { const q = H.prompt, p = o.project(q.x, q.y, q.D || 0), bob = Math.sin(t * 5) * 1.5; target(p[0], p[1], 9 * o.unit(), 1, white(0.9));
      const w = 86, x = clamp(p[0] - w / 2, 8, fw - w - 8), y = p[1] - 9 * o.unit() - 34 + bob; H.promptRect = [x - 12, y - 14, w + 24, p[1] - y + 30];        // 札から物までを、少し広めに当たりにする
      ctx.fillStyle = 'rgba(3,9,11,0.8)'; ctx.fillRect(x, y, w, 22); ctx.strokeStyle = teal(0.8); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 21);
      ctx.fillStyle = teal(1); ctx.fillRect(x + 4, y + 4, 16, 14); ctx.font = '700 11px ui-monospace,Menlo,monospace'; ctx.fillStyle = '#04100f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(q.key, x + 12, y + 11.5);
      ctx.font = '12px ' + JP; ctx.fillStyle = white(0.95); ctx.textAlign = 'left'; ctx.fillText(q.text, x + 26, y + 11.5);
      ctx.strokeStyle = teal(0.6); ctx.beginPath(); ctx.moveTo(p[0], y + 22); ctx.lineTo(p[0], p[1] - 9 * o.unit()); ctx.stroke(); }
    // 通信ウィンドウ（左上。出た瞬間に枠が光る）
    let commRect = null;
    if (l && !H.panel) { const slotL = Math.max(m, H.statusEnd || 270), slotR = fw - 150;
      const cw = compact ? clamp(slotR - slotL, 260, 440) : small ? fw - m * 2 : clamp(fw * 0.4, 300, 460), ch = compact ? 86 : small ? 92 : 108, x = compact ? Math.max(m, slotR - cw) : m, y = compact ? 8 : 86, pw = compact ? 60 : small ? 66 : 82, c = o.cast[l.who]; commRect = [x, y, cw, ch];
      const inn = clamp(l.age / 0.18, 0, 1); ctx.save(); ctx.globalAlpha = inn; ctx.translate(0, (1 - inn) * -6);
      plate(x, y, cw, ch, 1.7); if (H.pop > 0) { ctx.fillStyle = teal(0.22 * H.pop); ctx.fillRect(x, y, cw, ch); ctx.strokeStyle = white(0.9 * H.pop); ctx.lineWidth = 2; ctx.strokeRect(x, y, cw, ch); }
      corners(x - 3, y - 3, cw + 6, ch + 6, 9, acc(0.95), 1.5);
      // 顔（立ち絵の胸から上を切り出す）
      const im = face(l.who, l.face), bx = x + 8, by = y + 8, bh = ch - 16; ctx.fillStyle = 'rgba(10,26,30,0.9)'; ctx.fillRect(bx, by, pw, bh);
      if (im) { const fb = c.faceBox, cx = fb[0] * im.naturalWidth, cy = fb[1] * (c.fullH || im.naturalHeight), sw = fb[2] * im.naturalWidth * 1.12, sh = sw * bh / pw, sx = clamp(cx - sw / 2, 0, im.naturalWidth - sw), sy = Math.max(0, cy - sh * 0.46);
        ctx.drawImage(im, sx, sy, sw, Math.min(sh, im.naturalHeight - sy), bx, by, pw, bh * Math.min(1, (im.naturalHeight - sy) / sh)); }
      else { ctx.fillStyle = teal(0.25); ctx.beginPath(); ctx.arc(bx + pw / 2, by + bh * 0.4, pw * 0.24, 0, 7); ctx.fill(); ctx.fillRect(bx + pw * 0.2, by + bh * 0.68, pw * 0.6, bh * 0.32); }
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; for (let j = 0; j < bh; j += 3) ctx.fillRect(bx, by + j, pw, 1);
      ctx.fillStyle = teal(0.1); ctx.fillRect(bx, by, pw, bh); { const sy2 = by + ((t * 26) % bh); ctx.fillStyle = white(0.1); ctx.fillRect(bx, sy2, pw, 2); }
      ctx.strokeStyle = acc(0.7); ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, pw - 1, bh - 1);
      // 名前、回線、声の波
      const tx = bx + pw + 12, tw = cw - (tx - x) - 12; label(c.tag, tx, y + 15, white(0.95)); const tagW = labelW(c.tag); ctx.font = '10px ' + JP; ctx.fillStyle = acc(0.9); ctx.textBaseline = 'middle'; if (tx + tagW + 10 + ctx.measureText('// ' + c.name).width < x + cw - 12 - 18 * 4 - 8) ctx.fillText('// ' + c.name, tx + tagW + 10, y + 15.5);
      const typing = l.shown < l.text.length, nb = 18; for (let i = 0; i < nb; i++) { const a = typing ? Math.abs(Math.sin(t * 17 + i * 1.3) * Math.sin(t * 7.1 + i * 0.5)) : 0.06, hh = 2 + a * 11; ctx.fillStyle = acc(0.85); ctx.fillRect(x + cw - 12 - (nb - i) * 4, y + 15 - hh / 2, 2, hh); }
      ctx.strokeStyle = acc(0.3); ctx.beginPath(); ctx.moveTo(tx, y + 26.5); ctx.lineTo(x + cw - 10, y + 26.5); ctx.stroke();
      // 文
      const fs = compact || small ? 15 : 17, font = '500 ' + fs + 'px ' + JP, rows = wrap(l.text, tw - fs, font); let left = Math.floor(l.shown); ctx.font = font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = white(0.98);
      rows.slice(0, 3).forEach((r, i) => { const s = r.slice(0, Math.max(0, left)); left -= r.length; ctx.fillText(s, tx, y + (compact ? 46 : 49) + i * (fs + 6)); });
      // 残り時間の線
      const rem = typing ? 1 : clamp(l.hold / (2.0 + l.text.length * 0.13), 0, 1); ctx.fillStyle = acc(0.8); ctx.fillRect(tx, y + ch - 9, tw * rem, 1.5); label('CH-02 / LIVE', x + cw - 10, y + ch + 9, acc(0.75), 'right');
      ctx.restore(); }
    // 記録のパネル（調べた物から引き出し線）
    if (H.panel) { const p = H.panel, th = p.th, slotL = Math.max(m, H.statusEnd || 270), slotR = fw - 150, w = compact ? clamp(slotR - slotL, 280, 460) : small ? fw - m * 2 : clamp(fw * 0.36, 300, 440), fs = small || compact ? 15 : 16, font = '500 ' + fs + 'px ' + JP, rows = wrap(th.pages[p.i], w - 32 - fs, font), h = (compact ? 62 : 74) + Math.max(2, rows.length) * (fs + 7);
      const at = o.project(p.at.x, p.at.y, p.at.D || 0), x = compact ? Math.max(m, slotR - w) : small ? m : clamp(at[0] + 60, m, fw - w - m), y = compact ? 8 : clamp(at[1] - h - 70, 86, fh - h - 20), grow = clamp((t - p.born) / 0.3, 0, 1);      // スマホ横持ちでは、通信と同じ上の枠に出す（操作のボタンに被らない）
      ctx.strokeStyle = teal(0.9); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(at[0], at[1]); { const dx = at[0] > x + w ? -1 : 1, kx = at[0] + 20 * dx, ax = clamp(kx, x + 12, x + w - 12), by = y + h + 10; ctx.lineTo(at[0] + 20 * dx * grow, at[1] - 20 * grow); if (grow >= 1 && at[1] - 20 > by) { ctx.lineTo(kx, by); ctx.lineTo(ax, by); ctx.lineTo(ax, y + h + 3); } } ctx.stroke(); ctx.fillStyle = white(0.95); ctx.fillRect(at[0] - 2, at[1] - 2, 4, 4);
      ctx.save(); ctx.globalAlpha = grow; plate(x, y, w, h, 4.2); corners(x - 3, y - 3, w + 6, h + 6, 9, teal(0.95), 1.5);
      ctx.fillStyle = teal(0.95); ctx.fillRect(x + 12, y + 13, 5, 5); ctx.font = '600 13px ' + JP; ctx.fillStyle = white(0.98); ctx.textBaseline = 'middle'; ctx.fillText(th.title, x + 24, y + (compact ? 15 : 16));
      ctx.strokeStyle = teal(0.35); ctx.beginPath(); ctx.moveTo(x + 12, y + (compact ? 27.5 : 30.5)); ctx.lineTo(x + w - 12, y + (compact ? 27.5 : 30.5)); ctx.stroke();
      let left = Math.floor(p.shown); ctx.font = font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = white(0.96); rows.forEach((r, i) => { const s = r.slice(0, Math.max(0, left)); left -= r.length; ctx.fillText(s, x + 16, y + (compact ? 48 : 54) + i * (fs + 7)); });
      const done = p.shown >= th.pages[p.i].length; label((p.i + 1) + ' / ' + th.pages.length, x + 16, y + h - 14, teal(0.8)); if (done && Math.sin(t * 6) > -0.3) label(p.i + 1 < th.pages.length ? 'NEXT ▸' : 'CLOSE ▸', x + w - 14, y + h - 14, white(0.95), 'right');
      ctx.restore(); }
    // 仕上げ：出た瞬間の横ずれ（グリッチ）と、にじみ
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (H.glitch > 0 && commRect) { const [x, y, w, h] = commRect.map(v => Math.round(v * k)); for (let i = 0; i < 7; i++) { const by = y + Math.floor(Math.random() * h), bh = 2 + Math.floor(Math.random() * 10 * k), off = (Math.random() - 0.5) * 36 * k * (H.glitch / 0.24); ctx.drawImage(cv, x - 8, by, w + 16, bh, x - 8 + off, by, w + 16, bh); } }
    if (H.glow) { gctx.clearRect(0, 0, glowCv.width, glowCv.height); gctx.drawImage(cv, 0, 0, glowCv.width, glowCv.height); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32; ctx.drawImage(glowCv, 0, 0, cv.width, cv.height); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  };
  return H;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
