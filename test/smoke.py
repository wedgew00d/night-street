"""ヘッドレスの Chromium でページを開き、エラーが無いこと・歩けること・演出の入切を確かめる。
使い方: python3 test/smoke.py   （要 playwright。Chrome の場所は環境変数 CHROME で指定できる）"""
import os, pathlib, sys, threading, functools, http.server
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = 'http://127.0.0.1:%d/index.html' % srv.server_address[1]
ok = True
def check(name, cond, info=''):
    global ok
    print(('OK  ' if cond else 'NG  ') + name, info); ok = ok and bool(cond)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 576}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url + '?manual'); pg.wait_for_timeout(1200)
    r = pg.evaluate("""()=>{const g=window.__game,s=g.sim,o={};const run=(k,n)=>{g.input(k);g.fast(n)};
      o.view=g.view; o.lights=g.S.lights.length; o.nl=Fx.NL; const x0=s.p.x;
      run({right:true},60); o.walk=s.p.x-x0; run({right:true,dash:true},20); run({right:true,jump:true},10); o.air=s.p.y<352; run({},60); o.land=s.p.y;
      run({attack:true},2); run({},5); o.blade=g.S.blade.l.intensity>0.1; for(let i=0;i<60;i++)run({},1); o.bladeOff=g.S.blade.l.intensity<0.05;
      // 敵：標的を斬ると体力が減り、当たった光が点く。倒すと消えて、少し待つと戻る
      const dm=s.enemies[0]; g.place(dm.x-26); for(let i=0;i<30;i++)run({},1); run({attack:true},2); for(let i=0;i<8;i++)run({},1); o.hit=[dm.hp<12, g.S.lights.length];
      for(let n=0;n<12&&!dm.dead;n++){run({attack:true},2); for(let i=0;i<14;i++)run({},1)} o.kill=dm.dead; o.hidden=!g.ACT.list[0].g.visible; for(let i=0;i<170;i++)run({},1); o.back=!dm.dead&&g.ACT.list[0].g.visible;
      // 巡回機に触れると削られ、HUD の体力が減る
      const pt=s.enemies.find(e=>e.type==='patrol'); g.place(pt.x); for(let i=0;i<6;i++)run({},1); o.hurt=[s.p.hp<16, g.hud.hp===s.p.hp]; o.bars=g.hud.bars.length;
      // 調べる：自販機で回復、制御盤でシャッター、公衆端末で記録のパネル（読んでいる間は舞台が止まる）
      g.place(248); for(let i=0;i<100;i++)run({},1); run({interact:true},2); for(let i=0;i<20;i++)run({},1); o.heal=s.p.hp;
      g.place(218); for(let i=0;i<10;i++)run({},1); o.prompt=g.hud.prompt&&g.hud.prompt.text; g.step(1); {const q=g.hud.promptRect,fr=document.getElementById('frame');o.rect=!!q; fr.dispatchEvent(new PointerEvent('pointerdown',{clientX:q[0]+q[2]/2,clientY:q[1]+20,pointerType:'touch',bubbles:true}));} g.input(null); g.fast(3); for(let i=0;i<120;i++)run({},1); o.shutter=g.S.shutter.open>0.9;
      g.place(997); for(let i=0;i<10;i++)run({},1); run({interact:true},2); for(let i=0;i<12;i++)run({},1); o.panel=!!g.hud.panel; const f0=s.frame; for(let i=0;i<10;i++)run({},1); o.frozen=s.frame===f0;
      // パッドで送る：△で開いたまま押しっぱなしでは進まず、離して×を押すたびに1つ進む。最後のページで閉じ、その×では跳ばない
      g.input(null); const pg0=g.hud.panel.i; g.pad([3]); g.fast(6); o.padHold=g.hud.panel.i===pg0; g.pad([]); g.fast(2);
      let presses=0; while(g.hud.panel&&presses<12){g.pad([0]); g.fast(2); g.pad([]); g.fast(2); presses++} o.padNext=[!g.hud.panel,presses]; g.pad([0]); g.fast(1); g.pad(null); o.noJump=s.p.y===352; g.fast(3);
      o.closed=!g.hud.panel; o.comm=Object.keys(g.hud.said).length;
      g.place(1090); run({right:true},120); o.right=Math.round(s.p.x); g.place(40); run({left:true},120); o.left=Math.round(s.p.x);
      o.fx=[g.FX.on,g.FX.dofFront]; o.see=g.seeNow();
      for(const k of ['refl','shadow','rim','atmo','rain','bloom','dof','grade','hud']){g.FX[k]=false;g.step(2);g.FX[k]=true}
      g.FX.on=false; g.step(3); g.FX.on=true; g.FX.dofFront=true; g.step(3); g.FX.dofFront=false; g.see(0); g.step(2); g.see(4); g.step(2);
      const c=document.getElementById('c'),t=document.createElement('canvas');t.width=64;t.height=32;const x=t.getContext('2d');g.place(330);g.see(2);g.step(3);x.drawImage(c,0,0,64,32);
      const d=x.getImageData(0,0,64,32).data;let sum=0,mx=0;for(let i=0;i<d.length;i+=4){const l=d[i]+d[i+1]+d[i+2];sum+=l;mx=Math.max(mx,l)}o.mean=sum/(64*32*3);o.max=mx/3;return o}""")
    check('描画先ができる（低解像度の縦は 216 前後）', r['view'][1] >= 190 and r['view'][1] <= 240, r['view'])
    check('光の数が、自前のシェーダーの上限に収まる', r['lights'] <= r['nl'], (r['lights'], r['nl']))
    check('歩ける・跳べる・着地する', r['walk'] == 90 and r['air'] and r['land'] == 352, (r['walk'], r['land']))
    check('斬ると刃の光が点き、終わると消える', r['blade'] and r['bladeOff'])
    check('標的に当たる・倒すと消える・戻る', r['hit'][0] and r['kill'] and r['hidden'] and r['back'], (r['hit'], r['kill'], r['hidden'], r['back']))
    check('巡回機に触れると体力が減り、HUD に出る', r['hurt'] == [True, True], r['hurt'])
    check('敵の体力バーが出ている', r['bars'] == 3, r['bars'])
    check('自販機で回復する', r['heal'] == 16, r['heal'])
    check('制御盤の案内が出て、札を直接タップするとシャッターが開く', r['prompt'] == '操作する' and r['rect'] and r['shutter'], (r['prompt'], r['rect'], r['shutter']))
    check('公衆端末でパネルが開き、その間は舞台が止まり、送ると閉じる', r['panel'] and r['frozen'] and r['closed'], (r['panel'], r['frozen'], r['closed']))
    check('パッドで文字送りができる（押しっぱなしでは進まない、閉じた押下では跳ばない）', r['padHold'] and r['padNext'][0] and 3 <= r['padNext'][1] <= 6 and r['noJump'], (r['padHold'], r['padNext'], r['noJump']))
    check('通信が出ている', r['comm'] >= 3, r['comm'])
    check('両端の壁で止まる', r['right'] < 1120 - 32 + 1 and r['left'] > 32 - 1, (r['left'], r['right']))
    check('演出は入、手前のボケは切、見え方は 2 で始まる', r['fx'] == [True, False] and r['see'] == 2, (r['fx'], r['see']))
    check('絵が出ている（真っ黒でも真っ白でもない）', 8 < r['mean'] < 150 and r['max'] > 120, (round(r['mean'], 1), round(r['max'], 1)))
    check('項目を1つずつ切り替えてもエラーなし', not errs, errs[:3])
    h = pg.evaluate("""()=>{const g=window.__game,b=document.getElementById('heroBtn'),o=[];b.click();g.input({right:true});g.fast(20);g.input({});g.fast(5);o.push(g.hero.look,b.textContent);b.click();g.fast(3);o.push(g.hero.look||'',b.textContent);return o}""")
    check('キャラのボタンで、フードの男と今の主人公が替わる', h == ['white', 'キャラ：フードの男', '', 'キャラ：今の主人公'] and not errs, (h, errs[:2]))
    pg.close()
    # 読みこみの瞬間に大きさ 0 の枠（アーティファクトで起きる条件）
    pg = b.new_page(viewport={'width': 1000, 'height': 500}); errs2 = []
    pg.on('pageerror', lambda e: errs2.append(str(e)))
    pg.set_content('<body style="margin:0"><iframe id="f" src="%s" style="display:none;width:1000px;height:500px;border:0"></iframe><script>setTimeout(()=>document.getElementById("f").style.display="block",700)</script></body>' % url)
    pg.wait_for_timeout(4000)
    v = pg.frames[1].evaluate('window.__game.view')
    check('大きさ 0 の枠で読みこんでも、表示されたら描きはじめる', v[0] > 300 and not errs2, (v, errs2[:2]))
    b.close()
sys.exit(0 if ok else 1)
