// 主人公のドット絵（pixel-field v0.1.2 の js/game.js から、骨組み・描画・剣閃・役者の更新をそのまま持ってきたもの）。
// 違いは描く先だけ：画面ではなく、主人公を中心にした小さな板（色の番号）に描く。板は 3D の舞台に立てて、光を受けさせる。
(function (G) {
'use strict';
const Z = G.ZankoSim, T = Z.T, C = Z.C, ATK = Z.ATK;
const clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t, TAU=Math.PI*2;
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const bay=(x,y)=>BAYER[((y&3)<<2)|(x&3)];
const P={CK0:1,CK1:2,CK2:3,SC1:4,SC2:5,INK:6,NV0:7,NV1:8,NV2:9,SK0:10,SK1:11,HR0:12,HR1:13,HR2:14,DUST:15,LTH:16,BK0:17,FACE:18,
  BLW:20,BL1:21,BL2:22,BL3:23,SBW:24,SB1:25,SB2:26,SB3:27,AMB:28,RED:29};          // 20 以上は光る色
const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const COL=[];const setc=(k,h)=>COL[P[k]]=hex(h);
setc('CK0','#8f8794');setc('CK1','#d6cdb8');setc('CK2','#f6f0de');setc('SC1','#c6402c');setc('SC2','#f27c48');setc('INK','#1a1628');
setc('NV0','#1c2440');setc('NV1','#2c3c68');setc('NV2','#4a6498');setc('SK0','#c08a74');setc('SK1','#f0c4a4');
setc('HR0','#7c88a8');setc('HR1','#c4cce0');setc('HR2','#f4f6ff');setc('DUST','#8a8f9c');setc('LTH','#5c3c34');setc('BK0','#33252f');setc('FACE','#2a2032');
setc('BLW','#ffffff');setc('BL1','#a8f6ff');setc('BL2','#52d6ff');setc('BL3','#2a86d0');
setc('AMB','#ffb84d');setc('RED','#ff6a4a');
setc('SBW','#ffffff');setc('SB1','#a8f6ff');setc('SB2','#52d6ff');setc('SB3','#2a86d0');
// 板：幅 SW × 高さ SH。主人公の足もとが (OX, OY) に来る
const SW=256, SH=144, OX=128, OY=104, N=SW*SH;
const fb=new Uint8Array(N);
function put(x,y,c){if(x>=0&&y>=0&&x<SW&&y<SH)fb[y*SW+x]=c}
function lineFB(x0,y0,x1,y1,c){x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
  const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let e=dx+dy,n=0;
  for(;n<200;n++){put(x0,y0,c);if(x0===x1&&y0===y1)break;const e2=2*e;if(e2>=dy){e+=dy;x0+=sx}if(e2<=dx){e+=dx;y0+=sy}}}
let simT=0;
function windAmp(t,x){const g=Math.sin(t*0.45-x*0.006)+0.6*Math.sin(t*0.19-x*0.0023+1.3);return g<0.15?0:g<0.95?1:g<1.35?2:3}
const SWEEP={s1:[-2.2,0.95,31],s2:[1.25,-1.95,34],s3:[-2.75,1.3,43],air:[-2.45,1.35,37],dash:[-1.0,0.6,43],wall:[-2.2,1.0,33],charge:[-3.05,1.5,53]};
const R={t:0,parts:[],shake:0,cam:{x:0,y:0}};let ACT=[];
function sweepAngle(atk){const a=ATK[atk.id],sw=SWEEP[atk.id],u=clamp((atk.f-a.act[0]+1)/(a.act[1]-a.act[0]-1),0,1);
  return{ang:lerp(sw[0],sw[1],1-Math.pow(1-u,3)),u,from:sw[0],reach:sw[2]}}
function ik(ax,ay,bx,by,l1,l2,bend){let dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy)||0.001;const max=l1+l2-0.02;
  if(d>max){bx=ax+dx/d*max;by=ay+dy/d*max;dx=bx-ax;dy=by-ay;d=max}
  const a=Math.atan2(dy,dx),k=Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1));
  return[ax+Math.cos(a-bend*k)*l1,ay+Math.sin(a-bend*k)*l1,bx,by]}
function skeleton(h){
  let hipX=0,hipY=-13,lean=0.02,f1=[2.8,0],f2=[-2.6,0],aF=1.45,aB=1.8,head=0,el=0.3;
  const th=h.phase;
  switch(h.kind){
    case'idle':hipY+=Math.sin(h.t*0.07)*0.4;aF=1.5+Math.sin(h.t*0.07)*0.04;break;
    case'run':{const ft=a=>[Math.sin(a)*7,-Math.max(0,Math.cos(a))*5];f1=ft(th);f2=ft(th+Math.PI);
      hipY=-12.2-Math.abs(Math.cos(th))*1.0;lean=0.26;aF=1.75-Math.sin(th)*0.95;aB=1.75+Math.sin(th)*0.95;el=0.75;break}
    case'dash':hipY=-8.6;hipX=-1;lean=0.86;f1=[8,0];f2=[-11,-1];aF=2.95;aB=3.1;head=-0.5;break;
    case'airdash':hipY=-9.5;hipX=-1;lean=0.8;f1=[7,-3];f2=[-10.5,-2.5];aF=2.95;aB=3.1;head=-0.5;break;
    case'rise':lean=0.08;f1=[2.6,-6.2];f2=[-3.6,-1];aF=0.9;aB=2.5;el=0.6;break;
    case'fall':lean=-0.05;f1=[3.6,-2.6];f2=[-2.6,0.4];aF=-0.35;aB=3.6;break;
    case'slide':hipX=-1.6;lean=-0.14;f1=[-3.2,-0.5];f2=[-4.6,-7];aF=1.25;aB=4.0;head=0.25;break;
    case'hurt':case'dead':lean=-0.42;f1=[3,-2.5];f2=[-3.5,0];aF=-0.7;aB=3.7;head=-0.3;break;
  }
  // フードの男だけの姿勢（見た目だけ。v0.1.5 で一通り変えたうち、好評だったジャンプと落下だけを残した。攻撃・走り・着地は今の主人公と同じ）
  let hdx=0.6;      // 頭を肩より前に出す量
  if(h.look){
    if(h.kind==='idle'&&!h.atk){lean=-0.04;hdx=-0.3;hipY+=0.5;f1=[4.2,0];f2=[-3.8,0];aF=1.28+Math.sin(h.t*0.07)*0.03;aB=1.72;el=0.38}      // 立ち：胸を張り、頭を肩の真上に、足を開いて腰を少し落とす。腕は体から少し離す
    else if(h.kind==='rise'){lean=0.16;f1=[2.6,-6.6];f2=[-1,-5.2];aF=2.25;aB=2.7;el=0.2}            // 両膝を畳んで上がる
    else if(h.kind==='fall'){lean=0.04;f1=[3.4,-1.4];f2=[-3.6,-0.4];aF=0.2;aB=2.95;el=0.1}}    // 落下で両腕を広げる
  if(h.land>0&&h.kind!=='dash'){hipY+=h.land*0.5;f1[0]+=1;f2[0]-=1}
  let blade=null;
  if(h.atk){
    const a=ATK[h.atk.id],sw=sweepAngle(h.atk),wind=clamp(h.atk.f/Math.max(1,a.act[0]),0,1);
    aF=sw.ang;blade={ang:sw.ang,reach:sw.reach};el=0.12;
    const swing=(sw.u-0.5)*(h.atk.id==='s2'?-1:1);
    lean+=0.1+swing*0.34*wind;aB=2.6-swing*0.7;
    if(h.look&&h.atk.id==='dash'){      // フードの男のダッシュ斬りは「突き」（見た目だけ。当たり判定は低くて前に長い箱なので、突きの形のほうが合う）
      const e=1-Math.pow(1-sw.u,3),pull=1-wind;          // 出だしで腕を引き、当たり判定が出る所で一気に伸ばす
      aF=0.1+pull*0.5;el=0.04+pull*0.9;aB=2.95;lean+=0.12*e-swing*0.34*wind;blade={ang:0.07,reach:lerp(26,sw.reach+3,e),thrust:true}}
    if(h.kind==='idle'||h.kind==='run'){const big=a.heavy?1:0;
      f1=[5.6+big*2+sw.u*1.2,0];f2=[-5-big*1.5,0];hipY=-11.4+big*0.8;hipX=0.6+sw.u*(big?3:1.4)}
    else if(h.kind==='rise'||h.kind==='fall'){f1=[3.2,-5];f2=[-3.4,-2.6]}
  }else if(h.charge>12&&h.kind!=='hurt'&&h.kind!=='dead'){aF=2.35;blade={ang:2.6,reach:24,held:true}}
  if(h.use>=0&&!h.atk){aF=0.3-Math.sin(h.use*Math.PI)*0.6;el=0.15;lean+=0.1}      // 調べる：手前の腕を前へ伸ばす
  const sh=[hipX+Math.sin(lean)*10,hipY-Math.cos(lean)*10];
  const hd=[sh[0]+Math.sin(lean+head)*5.2+hdx,sh[1]-Math.cos(lean+head)*5.2];
  const legF=ik(hipX+0.9,hipY,f1[0],f1[1],6.9,6.9,1),legB=ik(hipX-0.9,hipY,f2[0],f2[1],6.9,6.9,1);
  const arm=(ang,l)=>[sh[0]+Math.cos(ang+el)*4.8*l,sh[1]+Math.sin(ang+el)*4.8*l,sh[0]+Math.cos(ang)*9.2*l,sh[1]+Math.sin(ang)*9.2*l];
  return{hipX,hipY,sh,hd,legF,legB,armF:arm(aF,1),armB:arm(aB,0.95),blade,lean};
}
// 3頭身寄りの版：体は32px版のまま、頭だけ13pxにして目を描く（全身 約36px）
function headPos(A,sk){return A.big?[sk.sh[0]+(sk.hd[0]-sk.sh[0])*1.4,sk.sh[1]+(sk.hd[1]-sk.sh[1])*1.4]:sk.hd}
// ポニーテール（紐の物理）
function mkChain(n,seg){return{n,seg,init:false,p:Array.from({length:n},()=>({x:0,y:0,px:0,py:0}))}}
R.bangs=false;R.eye=5;
R.bangs=false;R.eye=5;
function mkActor(S,ox){return{S,ox:ox||0,pony:mkChain(8,2.3*S),tailA:mkChain(5,2.3),tailB:mkChain(5,2.1),chest:{x:0,y:0,vx:0,vy:0,ox:0,oy:0,init:false},arcs:[],ghosts:[],phase:0,lastX:0,landT:0,pose:null}}
function simChain(ch,ax,ay,g,wind,floor){const p=ch.p;
  if(!ch.init){ch.init=true;for(let i=0;i<ch.n;i++){p[i].x=p[i].px=ax;p[i].y=p[i].py=ay+i*ch.seg}}
  p[0].x=ax;p[0].y=ay;
  for(let i=1;i<ch.n;i++){const q=p[i],vx=(q.x-q.px)*0.86,vy=(q.y-q.py)*0.86;q.px=q.x;q.py=q.y;q.x+=vx+wind;q.y+=vy+g}
  for(let k=0;k<3;k++)for(let i=1;i<ch.n;i++){const a=p[i-1],b=p[i];let dx=b.x-a.x,dy=b.y-a.y;const d=Math.hypot(dx,dy)||0.001,e=(d-ch.seg)/d;b.x-=dx*e;b.y-=dy*e;if(b.y>floor)b.y=floor}
}
const S3=[[-1,-1],[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1],[1,1]],S2=[[0,0],[1,0],[0,1],[1,1]],S1=[[0,0]];
// ---- フードの男（約32px）。pixel-field v0.1.4 の drawHood をそのまま持ってきたもの。骨組みと動きは今の主人公と同じで、置くドットだけが違う ----
// 見分けの印：前に突き出たフードのつば（目の代わりの「前に出る形」）、腰の後ろに垂れる裾2枚（紐の物理）、腰の帯と前に垂れる結び、手前の腕の籠手
const HOOD=["...LLL...","..LLLLL..",".HHLLLLL.",".hHHHLLLL",".hHHHFFS.",".hHHHfSS.","..hHHsS..","..hhH...."];
const LOOKS={      // 白いローブ・濃紺の服・赤い帯・茶の籠手とブーツ（pixel-field v0.1.4 で採用したファンタジー風）
  white:{r0:P.CK0,r1:P.CK1,r2:P.CK2,i0:P.NV0,i1:P.NV1,sash:P.SC1,sash2:P.SC2,b0:P.BK0,b1:P.LTH,gl:P.LTH,sashLen:7,sleeve:'wide',tn:5}};
function drawHood(A,h,cx,cy,mode,gk){
  const K=LOOKS[A.look],sk=skeleton(h),f=h.face,X0=Math.round(h.x)-cx,Y0=Math.round(h.y)-cy-1;
  const pen=(lx,ly,c)=>{const x=X0+f*lx,y=Y0+ly;if(mode===1){if(((x+y)&1)&&bay(x,y)<gk)put(x,y,P.BL3,5)}else put(x,y,mode===2?P.BLW:c,5)};
  const seg=(x0,y0,x1,y1,st,c,c2,cut)=>{x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
    const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let e=dx+dy,n=0;const tot=Math.max(dx,-dy)||1;
    for(;n<60;n++){const col=(c2&&n/tot>=cut)?c2:c;for(const o of st)pen(x0+o[0],y0+o[1],col);
      if(x0===x1&&y0===y1)break;const e2=2*e;if(e2>=dy){e+=dy;x0+=sx}if(e2<=dx){e+=dx;y0+=sy}}};
  const r=Math.round,hx=r(sk.hipX),hy=r(sk.hipY),sx=r(sk.sh[0]),sy=r(sk.sh[1]),kx=sx+r(sk.hd[0]-sk.sh[0]),ky=sy+r(sk.hd[1]-sk.sh[1])+1;   // 頭は「丸めた肩」からの決まった距離（首の件と同じ置き方）
  // 裾（世界の座標で持つので pen を通さない）。w：付け根の幅
  // 線ではなく四角い判を並べて、布の幅を出す（線だと紐に見えた）。後ろ側と下側の縁は暗い色
  const tail=(ch,c,edge,w)=>{if(mode===1)return;const pp=ch.p;for(let i=1;i<K.tn;i++){const ww=i>K.tn-3?w-1:w,ax=Math.round(pp[i-1].x)-cx,ay=Math.round(pp[i-1].y)-cy,bx=Math.round(pp[i].x)-cx,by=Math.round(pp[i].y)-cy,n=Math.max(Math.abs(bx-ax),Math.abs(by-ay))||1;
    for(let j=0;j<=n;j++){const x=Math.round(ax+(bx-ax)*j/n),y=Math.round(ay+(by-ay)*j/n);
      for(let u=0;u<ww;u++)for(let v=0;v<ww;v++)put(x-f*u,y+v,mode===2?P.BLW:(u===ww-1||(v===ww-1&&ww>2)?edge:c),5)}}};
  // 奥の腕、奥の裾、奥の脚
  seg(sx,sy,sk.armB[0],sk.armB[1],S2,K.r0);seg(sk.armB[0],sk.armB[1],sk.armB[2],sk.armB[3],S2,K.r0);pen(r(sk.armB[2]),r(sk.armB[3]),P.SK0);
  tail(A.tailB,K.r0,K.r0,2);
  seg(hx-1,hy,sk.legB[0],sk.legB[1],S3,K.i0);seg(sk.legB[0],sk.legB[1],sk.legB[2],sk.legB[3]-1,S3,K.i0,K.b0,0.4);
  {const fx=r(sk.legB[2]),fy=r(sk.legB[3]);for(let i=0;i<=2;i++){pen(fx+i,fy,K.b0);if(i<2)pen(fx+i,fy-1,K.b0)}}
  // 胴：ローブ。前は開いていて、中の服が1列見える。腰に帯
  {const n=Math.max(Math.abs(sx-hx),Math.abs(sy-hy))||1;
    for(let i=0;i<=n;i++){const u=i/n,x=r(lerp(hx,sx,u)),y=r(lerp(hy-1,sy+1,u)),belt=u>0.12&&u<0.34;
      for(let d=-2;d<=2;d++){let c=K.r1;if(d===-2)c=K.r0;else if(d===1)c=K.r2;else if(d===2)c=K.i1;if(belt)c=d===-2?K.sash:K.sash2;pen(x+d,y,c)}
      if(u>0.45){pen(x+2,y,K.r2);pen(x+3,y,u>0.9?K.r2:K.i1)}           // 胸から上を前へ 1px 厚く（胸板。無いと、頭だけが体より前に出て猫背に見えた）
      if(u>0.8)pen(x-3,y,K.r0)}}                                       // 肩まわりを 1px 広く（首の後ろに溜まるフードの布）
  for(let j=-1;j<=1;j++)for(let d=-2;d<=2;d++)pen(hx+d,hy+j,d===-2?K.r0:d===2?K.i1:K.r1);
  // 手前の脚とブーツ、手前の裾
  seg(hx+1,hy,sk.legF[0],sk.legF[1],S3,K.i1);
  seg(sk.legF[0],sk.legF[1],sk.legF[2],sk.legF[3]-1,S3,K.i1,K.b1,0.4);
  {const fx=r(sk.legF[2]),fy=r(sk.legF[3]);for(let i=-1;i<=3;i++){pen(fx+i,fy,K.b1);if(i<3)pen(fx+i,fy-1,K.b1)}pen(fx-1,fy,K.b0)}
  // 腰から腿にかかるローブの裾（前は開けて、脚の動きを見せる）
  for(let j=1;j<=4;j++)for(let d=-3;d<=(j>2?0:1);d++)pen(hx+d,hy+j,d===-3||j===4?K.r0:d>=0&&j<3?K.r2:K.r1);
  tail(A.tailA,K.r1,K.r0,3);
  if(K.strap){const mx=r((hx+1+sk.legF[0])/2),my=r((hy+sk.legF[1])/2)+1;for(let d=-1;d<=1;d++)pen(mx+d,my,P.INK)}      // 腿のベルト
  // 帯の結びが前に垂れる（目の代わりの「前に出る形」の2つ目）。長い版は、走りと落下で先が後ろへ流れる
  {const sway=h.kind==='run'?-1:h.kind==='dash'||h.kind==='airdash'?-2:h.kind==='fall'?-1:0;
    for(let j=0;j<K.sashLen;j++){const o=j>3?sway:j>1?Math.sign(sway)*(Math.abs(sway)>1?1:0):0,y=h.kind==='rise'&&j>3?hy-1+3-(j-3):hy-1+j;
      pen(hx+3+o,y,j===K.sashLen-1?K.sash:j%3===1?K.sash:K.sash2);if(j<2)pen(hx+2+o,y,K.sash)}}
  // フード：顔はあごだけ肌。目はつばの影の中
  {const C={L:K.r2,H:K.r1,h:K.r0,F:P.FACE,f:P.SK0,S:P.SK1,s:P.SK0};
    for(let j=0;j<8;j++)for(let i=0;i<9;i++){const ch=HOOD[j][i];if(ch!=='.')pen(kx+i-4,ky+j-4,C[ch])}}
  // 手前の腕：広い袖、前腕に籠手
  seg(sx,sy,sk.armF[0],sk.armF[1],S2,K.r2);
  if(K.sleeve==='wide'){const ex=sk.armF[0],ey=sk.armF[1],mx=lerp(ex,sk.armF[2],0.5),my=lerp(ey,sk.armF[3],0.5);
    seg(ex,ey,sk.armF[2],sk.armF[3],S2,K.gl);seg(ex,ey,mx,my,S3,K.r1);pen(r(mx),r(my)+2,K.r0);pen(r(mx)-1,r(my)+2,K.r0)}      // 肘から先へ広がる袖。袖口の下に影
  else{pen(r(sk.armF[0]),r(sk.armF[1])+1,K.r0);seg(sk.armF[0],sk.armF[1],sk.armF[2],sk.armF[3],S2,P.SK0,K.gl,0.35)}                    // まくった袖：肘に折り返し、前腕は素肌から籠手
  {const ax=r(sk.armF[2]),ay=r(sk.armF[3]);for(const o of S2)pen(ax+o[0],ay+o[1],P.SK1)}
  let tip=null;
  if(sk.blade&&mode!==1){const b=sk.blade,ax=sk.armF[2],ay=sk.armF[3],tx=sk.sh[0]+Math.cos(b.ang)*b.reach,ty=sk.sh[1]+Math.sin(b.ang)*b.reach;
    seg(ax,ay,tx,ty,S3,b.held?P.SB3:P.SB2);seg(ax,ay,tx,ty,S2,b.held?P.SB2:P.SB1);seg(ax,ay,tx,ty,S1,b.held?P.SB1:P.SBW);
    tip=[X0+f*r((ax+tx)/2),Y0+r((ay+ty)/2),b.held];}
  return{sk,tip};
}
function drawHero(A,h,cx,cy,mode,gk){      // mode 0:通常 1:残像（市松で水色） 2:白く光る
  if(A.S>1)return drawHeroBig(A,h,cx,cy,mode,gk);
  if(A.look)return drawHood(A,h,cx,cy,mode,gk);
  const pony=A.pony;
  const sk=skeleton(h),f=h.face,X0=Math.round(h.x)-cx,Y0=Math.round(h.y)-cy-1;
  const pen=(lx,ly,c)=>{const x=X0+f*lx,y=Y0+ly;if(mode===1){if(((x+y)&1)&&bay(x,y)<gk)put(x,y,P.BL3,5)}else put(x,y,mode===2?P.BLW:c,5)};
  const seg=(x0,y0,x1,y1,st,c,c2,cut)=>{x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
    const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let e=dx+dy,n=0;const tot=Math.max(dx,-dy)||1;
    for(;n<60;n++){const col=(c2&&n/tot>=cut)?c2:c;for(const o of st)pen(x0+o[0],y0+o[1],col);
      if(x0===x1&&y0===y1)break;const e2=2*e;if(e2>=dy){e+=dy;x0+=sx}if(e2<=dx){e+=dx;y0+=sy}}};
  const r=Math.round,hx=r(sk.hipX),hy=r(sk.hipY),sx=r(sk.sh[0]),sy=r(sk.sh[1]),hp=headPos(A,sk),kx=sx+r(hp[0]-sk.sh[0]),ky=sy+r(hp[1]-sk.sh[1])+1;      // pixel-field との違い：頭は「丸めた肩」からの決まった距離に置く（待機の呼吸で首が 2px と 3px を行き来していた）。首も 1px 短くした
  // 奥の腕と脚
  seg(sx,sy,sk.armB[0],sk.armB[1],S2,P.CK0);seg(sk.armB[0],sk.armB[1],sk.armB[2],sk.armB[3],S2,P.NV0);pen(r(sk.armB[2]),r(sk.armB[3]),P.SK0);
  seg(hx-1,hy,sk.legB[0],sk.legB[1],S3,P.NV0);seg(sk.legB[0],sk.legB[1],sk.legB[2],sk.legB[3]-1,S3,P.NV0,P.CK0,0.45);
  {const fx=r(sk.legB[2]),fy=r(sk.legB[3]);for(let i=0;i<=2;i++){pen(fx+i,fy,P.CK0);if(i<2)pen(fx+i,fy-1,P.CK0)}}
  // 髪の尾（世界の座標で持つので pen を通さない）
  if(mode!==1){const pp=pony.p;for(let i=1;i<pony.n;i++){const c=mode===2?P.BLW:i>5?P.HR2:P.HR1;
    lineFB(pp[i-1].x-cx,pp[i-1].y-cy,pp[i].x-cx,pp[i].y-cy,c,5);
    if(i<6)lineFB(pp[i-1].x-cx,pp[i-1].y-cy+1,pp[i].x-cx,pp[i].y-cy+1,mode===2?P.BLW:P.HR0,5)}}
  // 首、胴（下はスーツ、上は短い上着）
  seg(sx,sy,kx,ky,S2,P.SK0);
  {const n=Math.max(Math.abs(sx-hx),Math.abs(sy-hy))||1;
    for(let i=0;i<=n;i++){const u=i/n,x=r(lerp(hx,sx,u)),y=r(lerp(hy-1,sy+1,u)),top=u>0.4;
      for(let d=-2;d<=2;d++){let c=top?P.CK1:P.NV1;if(d===2)c=top?P.CK2:P.NV2;if(d===-2)c=top?P.CK0:P.NV0;pen(x+d,y,c)}
      if(Math.abs(u-0.4)<0.5/n)for(let d=-2;d<=2;d++)pen(x+d,y,P.INK)}}
  for(let j=-1;j<=1;j++)for(let d=-2;d<=2;d++)pen(hx+d,hy+j,d===-2?P.NV0:P.NV1);
  {// 胸：胴の線の上に別の形で置き、ばねで遅れて揺らす
    const bx=r(lerp(sk.hipX,sk.sh[0],0.7)),by=r(lerp(sk.hipY-1,sk.sh[1]+1,0.7)),ox=mode===1?0:A.chest.ox*f,oy=mode===1?0:A.chest.oy;
    const SH=[[3,-2,P.CK2],[4,-2,P.CK2],[3,-1,P.CK2],[4,-1,P.CK2],[5,-1,P.CK2],[3,0,P.CK1],[4,0,P.CK2],[5,0,P.CK2],[3,1,P.CK1],[4,1,P.CK1],[5,1,P.CK1],[3,2,P.CK0],[4,2,P.CK0]];
    for(const q of SH)pen(bx+q[0]+ox,by+q[1]+oy,q[2])}
  // 手前の脚（腿に水色のライン）とブーツ
  seg(hx+1,hy,sk.legF[0],sk.legF[1],S3,P.NV1);seg(hx+1,hy,sk.legF[0],sk.legF[1],S1,P.BL2);
  seg(sk.legF[0],sk.legF[1],sk.legF[2],sk.legF[3]-1,S3,P.NV1,P.CK1,0.45);
  {const fx=r(sk.legF[2]),fy=r(sk.legF[3]);for(let i=-1;i<=3;i++){pen(fx+i,fy,i===3?P.CK2:P.CK1);if(i<3)pen(fx+i,fy-1,P.CK2)}pen(fx-1,fy,P.CK0)}
  if(A.big){const C={L:P.HR2,H:P.HR1,h:P.HR0,S:P.SK1,s:P.SK0,E:P.INK,I:P.NV2,W:P.HR2,M:P.SK0};
    for(let j=0;j<13;j++)for(let i=0;i<13;i++){const ch=HEAD3[j][i];if(ch!=='.')pen(kx+i-6,ky+j-6,C[ch])}
    pen(kx-7,ky-3,P.SC1);pen(kx-6,ky-4,P.SC1);pen(kx-7,ky-2,P.SC2)}
  else{
  // 頭：銀の髪、顔は前側だけ肌
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){if(dx*dx+dy*dy>11)continue;
    let c=P.HR1;if(dy<=-2&&dx<=1||dy===-3)c=P.HR2;if(dx<=-2&&dy>=1)c=P.HR0;
    if(dx>=0&&dy>=0)c=dy===3?P.SK0:P.SK1;if(dx===3&&dy===-1)c=P.SK1;
    pen(kx+dx,ky+dy,c)}
  {const e=A.eye===undefined?R.eye:A.eye;      // 目の見せ方：0 出す 1 房の間 2 前髪の影 3 隠して光らせる 4 隠す 5 房の間（目は顔の影色）
    if(e===0)pen(kx+2,ky,P.INK);
    else if(e===1||e===5){pen(kx+2,ky,e===5?P.SK0:P.INK);pen(kx+3,ky-1,P.HR1);pen(kx+3,ky,P.HR1);pen(kx+3,ky+1,P.HR0)}
    else if(e===2){pen(kx+1,ky,P.HR0);pen(kx+2,ky,P.NV2);pen(kx+3,ky,P.HR0);pen(kx+3,ky-1,P.HR1)}
    else{pen(kx+1,ky,P.HR0);pen(kx+2,ky,e===3?P.BL2:P.HR1);pen(kx+3,ky,P.HR1);pen(kx+3,ky-1,P.HR1);pen(kx+2,ky+1,P.HR0)}}
  pen(kx+2,ky-1,P.HR1);pen(kx+1,ky-1,P.HR1);pen(kx,ky,P.HR1);pen(kx,ky+1,P.HR1);pen(kx-1,ky+2,P.HR1);
  pen(kx-3,ky-2,P.SC1);pen(kx-4,ky-2,P.SC1);                                   // 髪留め
  }
  // 手前の腕（上腕に赤い腕章）
  seg(sx,sy,sk.armF[0],sk.armF[1],S2,P.CK1,P.SC1,0.55);seg(sk.armF[0],sk.armF[1],sk.armF[2],sk.armF[3],S2,P.NV1);
  {const ax=r(sk.armF[2]),ay=r(sk.armF[3]);for(const o of S2)pen(ax+o[0],ay+o[1],P.SK1)}
  // 刃
  let tip=null;
  if(sk.blade&&mode!==1){const b=sk.blade,ax=sk.armF[2],ay=sk.armF[3],tx=sk.sh[0]+Math.cos(b.ang)*b.reach,ty=sk.sh[1]+Math.sin(b.ang)*b.reach;
    seg(ax,ay,tx,ty,S3,b.held?P.SB3:P.SB2);seg(ax,ay,tx,ty,S2,b.held?P.SB2:P.SB1);seg(ax,ay,tx,ty,S1,b.held?P.SB1:P.SBW);
    tip=[X0+f*r((ax+tx)/2),Y0+r((ay+ty)/2),b.held];}
  return{sk,tip};
}
// 大きい版（約48px）：骨組みは同じで1.5倍。手足は先細りの形、胴はくびれ、顔は描き分ける
function drawThrust(a,cx,cy){
  const k=a.live?1:1-a.fade/10;if(k<=0||!a.burst)return;      // burst の無いものは、振りが終わった後に作られる空の剣閃（三日月では見えないが、突きでは描かれてしまう）
  const ox=Math.round(a.x)+a.face*Math.round(a.sx)-cx,oy=Math.round(a.y)+Math.round(a.sy)-cy-1+Math.round(Math.sin(0.07)*a.reach*0.5);
  const L=Math.round(a.reach*(a.live?(1-Math.pow(1-(a.u||0),3)):1))+4,x0=a.live?8:Math.round(8+(L-8)*(a.fade/10)*0.8);
  const dot=(dx,dy,c,th)=>{const x=ox+a.face*dx,y=oy+dy,b=bay(x,y);if((k<1&&b>=k*16)||(th!==undefined&&b>=th*16))return;put(x,y,c,5)};
  // 刃のまわりのエネルギー：根もとから中ほどが太く、先は尖る。外側はディザで抜く
  for(let dx=x0;dx<=L;dx++){const t=(dx-8)/((L-8)||1),w=t>0.9?0:t>0.75?1:t>0.5?2:3;
    for(let dy=-w;dy<=w;dy++){const d=Math.abs(dy);
      if(d===0)dot(dx,dy,P.SBW);else if(d===1)dot(dx,dy,t>0.3?P.SB1:P.SB2);else dot(dx,dy,d===2?P.SB2:P.SB3,d===2?0.3+t*0.9:0.15+t*0.5)}}
  // 突撃の衝撃波：後ろへ開く「く」の字を3重に。切っ先に小さく鋭いもの、体を包む大きいもの、その後ろにまばらなもの。2コマごとに 1px 前後して、ゆらぐ
  const jit=(R.t>>1)&1;
  for(const [n,ax0,len,sl] of [[0,L+3,9,0.62],[1,L*0.6+4,19,0.8],[2,L*0.22+2,23,0.92]]){const ax=Math.round(ax0)-jit*(n?1:0);
    for(let q=0;q<=len;q++){const yy=Math.round(1.5+q*sl),u=q/len;
      for(const sg of [-1,1]){
        if(n===0){dot(ax-q,sg*yy,u<0.45?P.SBW:P.SB1,1.15-u*0.5);if(u<0.6)dot(ax-q-1,sg*yy,P.SB2,0.7)}
        else{dot(ax-q,sg*yy,n===1?P.SB1:P.SB2,(n===1?1.05:0.7)*(1-u*0.55));if(n===1&&u<0.5)dot(ax-q+1,sg*yy,P.SBW,0.8-u)}}}}
  // 後ろへ流れる短い線（勢い）
  for(const [yy,x1,x2] of [[-6,0,L*0.5],[5,-4,L*0.42],[-11,-8,L*0.28],[9,-10,L*0.2]])for(let dx=Math.round(x1);dx<=x2;dx++)if((dx+yy)&1)dot(dx,yy,P.SB3,0.45);
}
function drawArc(a,cx,cy){
  if(a.thrust)return drawThrust(a,cx,cy);
  const k=a.live?1:1-a.fade/10,sign=a.to>=a.from?1:-1,span=Math.abs(a.to-a.from);
  if(span<0.05||k<=0)return;
  const tail=a.live?0:(a.fade/10)*0.7,ox=Math.round(a.x)+a.face*Math.round(a.sx)-cx,oy=Math.round(a.y)+Math.round(a.sy)-cy-1;
  const R1=a.reach+1.5,thick=a.heavy?0.46:0.36,core=a.heavy?0.13:0.09,rr=Math.ceil(R1)+1;
  for(let dy=-rr;dy<=rr;dy++)for(let dx=-rr;dx<=rr;dx++){
    const rad=Math.hypot(dx,dy);if(rad>R1||rad<a.reach*0.45)continue;
    const ang=Math.atan2(dy,dx*a.face);let s=(ang-a.from)*sign/span;
    if(s<tail||s>1)continue;
    const u=(s-tail)/((1-tail)||1),w=Math.pow(u,1.25);
    const inner=a.reach*(1-thick*w);if(rad<inner)continue;
    const x=ox+dx,y=oy+dy,b=bay(x,y);
    if(k<1&&b>=k*16)continue;
    const g=(rad-inner)/(R1-inner);
    if(rad>=a.reach*(1-core*w)-0.5)put(x,y,P.SBW,5);
    else if(g>0.55)put(x,y,P.SB1,5);
    else if(b<(0.25+g*1.3)*16)put(x,y,g>0.25?P.SB2:P.SB3,5);
  }
}

function dust(x,y,n,vx,vy){for(let i=0;i<n;i++)R.parts.push({k:'dust',x:x+(Math.random()-0.5)*3,y,vx:(vx||0)+(Math.random()-0.5)*0.5,vy:(vy||0)-Math.random()*0.3,life:16,max:16})}
function sparks(x,y,n,speed,c,face){for(let i=0;i<n;i++){const a=(face?(face>0?0:Math.PI)+(Math.random()-0.5)*2.2:Math.random()*TAU),v=speed*(0.4+Math.random());
  R.parts.push({k:'spark',x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-0.3,life:10+Math.random()*10|0,max:20,c,grav:0.12,drag:0.93})}}
const ring=(x,y,size,life,c)=>R.parts.push({k:'ring',x,y,vx:0,vy:0,size,life,max:life,c});
function actorStep(A,s){
  const p=s.p,S=A.S,moved=p.x-A.lastX;A.lastX=p.x;
  let kind='idle';
  if(p.dead)kind='dead';else if(p.stun>0)kind='hurt';else if(p.sliding)kind='slide';
  else if(p.airDashT>0)kind='airdash';else if(!p.ground)kind=p.vy<0?'rise':'fall';else if(p.dashT>0)kind='dash';else if(Math.abs(p.vx)>0.1)kind='run';
  if(kind==='run')A.phase+=Math.abs(moved)/24*TAU;else if(kind!=='dash')A.phase=0;
  if(A.landT>0)A.landT--;
  const pose={x:p.x+A.ox,y:p.y,face:p.face,kind,phase:A.phase,t:R.t,vy:p.vy,atk:p.atk?{id:p.atk.id,f:p.atk.f}:null,look:A.look,charge:p.charge,inv:p.inv,land:A.landT,use:p.act?p.act.f/16:-1};
  A.pose=pose;const sk=skeleton(pose);
  // 剣閃：振っている間は刃に追従し、終わった所で消えていく
  const live=A.arcs.find(a=>a.live);
  if(p.atk&&p.atk.f>=ATK[p.atk.id].act[0]-1){
    const sw=sweepAngle(p.atk);
    if(live&&live.key===p.atk)live.to=sw.ang;
    else{if(live)live.live=false;A.arcs.push({key:p.atk,live:true,x:pose.x,y:p.y,face:p.face,from:sw.from,to:sw.ang,reach:sw.reach*S,heavy:!!ATK[p.atk.id].heavy,fade:0,sx:1.2,sy:-22*S,thrust:!!A.look&&p.atk.id==='dash'})}
    const cur=A.arcs[A.arcs.length-1];cur.x=pose.x;cur.y=p.y;cur.face=p.face;cur.sx=sk.sh[0]*S;cur.sy=sk.sh[1]*S;cur.u=sw.u;
    if(cur.thrust&&cur.live&&p.atk.f<=ATK[p.atk.id].act[1]){const f=p.face,by=p.y-1+sk.sh[1]+2,e=1-Math.pow(1-sw.u,3),L=sw.reach*e;
      if(!cur.burst){cur.burst=true;ring(pose.x+f*6,by,13,8,P.BL1);dust(pose.x-f*6,p.y,6,-f*1.3,-0.25);R.shake=Math.max(R.shake,1.2)}
      for(let i=0;i<3;i++){const u=Math.random();      // 刃の上の一点から、後ろ斜めへ散る粒。重力は弱く、すぐ減速する
        R.parts.push({k:'spark',x:pose.x+f*(8+u*L),y:by+(Math.random()-0.5)*5,vx:-f*(1.2+Math.random()*2.6)+p.vx*0.5,vy:(Math.random()-0.5)*2.2,life:7+(Math.random()*8|0),max:15,c:Math.random()<0.5?P.BL1:P.BL2,grav:0.03,drag:0.9})}
      if(R.t%2===0)R.parts.push({k:'spark',x:pose.x+f*(L+6),y:by,vx:f*0.6,vy:(Math.random()<0.5?-1:1)*(1.4+Math.random()*1.2),life:6,max:8,c:P.BLW,drag:0.88})}      // 切っ先から上下へはじける粒
    if(p.atk.f>ATK[p.atk.id].act[1])cur.live=false;
  }else if(live)live.live=false;
  for(let i=A.arcs.length-1;i>=0;i--){const a=A.arcs[i];if(!a.live&&++a.fade>9)A.arcs.splice(i,1)}
  if(!p.dead&&(p.dashT>0||p.airDashT>0||(p.airFast&&!p.ground))&&R.t%4===0)A.ghosts.push({pose:Object.assign({},pose),life:9});
  for(let i=A.ghosts.length-1;i>=0;i--)if(--A.ghosts[i].life<=0)A.ghosts.splice(i,1);
  {const c=A.chest,ax=pose.x+p.face*(lerp(sk.hipX,sk.sh[0],0.7)+4)*S,ay=p.y-1+lerp(sk.hipY-1,sk.sh[1]+1,0.7)*S;
    if(!c.init||Math.abs(c.x-ax)>14*S||Math.abs(c.y-ay)>14*S){c.init=true;c.x=ax;c.y=ay;c.vx=c.vy=0}
    c.vx=(c.vx+(ax-c.x)*0.2)*0.74;c.vy=(c.vy+(ay-c.y)*0.11)*0.86;c.x+=c.vx;c.y+=c.vy;
    c.ox=clamp(Math.round((c.x-ax)*0.5),-1,1);c.oy=clamp(Math.round((c.y-ay)*1.5),-Math.round(2*S),Math.round(2*S))}
  if(A.look){const ax=pose.x+p.face*(sk.hipX-2),ay=p.y-1+sk.hipY+3,w=-p.face*0.05+windAmp(simT,p.x)*0.03+Math.sin(R.t*0.13)*0.015;
    simChain(A.tailA,ax,ay,0.2,w,p.y-3);simChain(A.tailB,ax+p.face,ay,0.17,w*1.3-p.face*0.03,p.y-2);
    for(const ch of [A.tailA,A.tailB])for(let i=1;i<ch.n;i++){const q=ch.p[i];if((q.x-ch.p[0].x)*p.face>0)q.x=ch.p[0].x}}      // 裾は体の前へ回りこませない
  const hp=headPos(A,sk);
  simChain(A.pony,pose.x+p.face*(hp[0]-(A.big?6.5:3.5))*S,p.y+(hp[1]-(A.big?2.5:1.5))*S,0.1*S,(-p.face*0.06+windAmp(simT,p.x)*0.03+Math.sin(R.t*0.13)*0.02)*S,p.y-1);
  if(p.sliding&&R.t%4===0)dust(pose.x+p.wall*C.HW,p.y-4,1,-p.wall*0.2,-0.3);
  if(p.dashT>0&&R.t%3===0)dust(pose.x-p.face*6,p.y-1,1,-p.face*0.4,-0.2);
  if(p.charge>12&&!p.dead){const full=p.charge>=C.CHARGE_T;
    if(R.t%(full?2:4)===0){const a=Math.random()*TAU,d=(18+Math.random()*10)*S;R.parts.push({k:'spark',x:pose.x+Math.cos(a)*d,y:p.y-14*S+Math.sin(a)*d,vx:-Math.cos(a)*d/14,vy:-Math.sin(a)*d/14,life:14,max:14,c:full?P.BLW:P.BL1,home:A})}}
}
// ---- ここから下は、この試作のために書いた部分 ----
function fxEvent(e,A){
  switch(e.t){
    case'jump':dust(e.x,e.y,3,0,-0.1);break;
    case'land':dust(e.x-3,e.y,2,-0.5,0);dust(e.x+3,e.y,2,0.5,0);A.landT=6;break;
    case'dash':dust(e.x-e.face*4,e.y,5,-e.face*0.9,-0.1);break;
    case'kick':dust(e.x,e.y,4,e.dir*0.3,0.2);break;
    case'airdash':ring(e.x-e.face*4,e.y,13,10,P.BL1);sparks(e.x-e.face*6,e.y,6,1.6,P.BL1,-e.face);break;
    case'charged':ring(e.x,e.y,22,12,P.BLW);break;
    case'hit':sparks(e.x,e.y,e.heavy?16:9,e.heavy?3.6:2.6,P.BL1,e.face);R.parts.push({k:'star',x:e.x,y:e.y,vx:0,vy:0,life:e.heavy?9:6,max:e.heavy?9:6,size:e.heavy?13:8});R.shake=Math.max(R.shake,e.heavy?4.5:1.8);break;
    case'kill':sparks(e.x,e.y,22,3.2,P.AMB);ring(e.x,e.y,24,14,P.AMB);R.shake=Math.max(R.shake,3);break;
    case'hurt':sparks(e.x,e.y,10,2.4,P.RED);R.shake=Math.max(R.shake,3.5);break;
    case'die':sparks(e.x,e.y,30,3.5,P.BL1);ring(e.x,e.y,40,22,P.BL1);R.shake=6;break;
    case'spawn':ring(e.x,e.y,20,14,P.BLW);break;
    case'heal':ring(e.x,e.y,18,16,P.BL1);sparks(e.x,e.y,10,1.4,P.BL1);break;
    case'switch':sparks(e.x,e.y,8,1.6,P.AMB);break;
    case'respawn':ring(e.x,e.y-14,20,14,P.BLW);A.pony.init=false;A.chest.init=false;A.tailA.init=A.tailB.init=false;break;
  }
}
function fxStep(){
  R.t++;simT=R.t/60;
  for(let i=R.parts.length-1;i>=0;i--){const q=R.parts[i];q.px=q.x;q.py=q.y;q.x+=q.vx;q.y+=q.vy;
    if(q.home){const hx=q.home.pose.x;q.x+=hx-(q.hx===undefined?hx:q.hx);q.hx=hx}
    q.vy+=q.grav||0;q.vx*=q.drag||1;q.vy*=q.drag||1;if(--q.life<=0)R.parts.splice(i,1)}
  if(R.shake>0)R.shake*=0.82;
}
// 板の中身：色（RGBA。A は 体=255、光る色=100）と、面の向き（R,G=向き、B=光る色、A=縁の強さ）
const texA=new Uint8Array(N*4), texB=new Uint8Array(N*4);
const out={a:texA,b:texB,x:0,y:0,light:null,SW,SH,OX,OY};
function render(A,s){
  const p=s.p,cx=Math.round(p.x)-OX,cy=Math.round(p.y)-OY;
  fb.fill(0);
  for(const g of A.ghosts)if(g.life<8)drawHero(A,g.pose,cx,cy,1,g.life*2+2);
  let tip=null;
  if(!p.dead&&!(p.inv>0&&p.stun<=0&&(R.t&3)<2)){const full=p.charge>=C.CHARGE_T&&(R.t&7)<2;tip=drawHero(A,A.pose,cx,cy,full?2:0).tip}
  for(const a of A.arcs)drawArc(a,cx,cy);
  for(const q of R.parts){const x=Math.round(q.x)-cx,y=Math.round(q.y)-cy,u=q.life/q.max;
    if(q.k==='dust'){put(x,y,P.DUST);if(u>0.5){put(x+1,y,P.DUST);put(x,y-1,P.DUST)}}
    else if(q.k==='spark'){lineFB(Math.round(q.px)-cx,Math.round(q.py)-cy,x,y,u>0.5?P.BLW:q.c)}
    else if(q.k==='ring'){const rad=q.size*(1-u*u),n=Math.ceil(rad*6);for(let i=0;i<n;i++){const a=i/n*TAU,px=x+Math.round(Math.cos(a)*rad),py=y+Math.round(Math.sin(a)*rad);if(u>0.5||bay(px,py)<u*32)put(px,py,q.c)}}
    else if(q.k==='star'){const l=Math.round(q.size*u);for(let i=-l;i<=l;i++){put(x+i,y,P.BLW);put(x,y+i,P.BLW);if(Math.abs(i)<l*0.6){put(x+i,y+i,P.BL1);put(x+i,y-i,P.BL1)}}}}
  texA.fill(0);texB.fill(0);
  const solid=i=>{const c=fb[i];return c>0&&c<20};
  for(let y=0;y<SH;y++)for(let x=0;x<SW;x++){const i=y*SW+x,c=fb[i];if(!c)continue;
    const o=i*4,rgb=COL[c],em=c>=20;
    texA[o]=rgb[0];texA[o+1]=rgb[1];texA[o+2]=rgb[2];texA[o+3]=em?100:255;
    if(em){texB[o]=texB[o+1]=128;texB[o+2]=255;continue}
    // 面の向き：まわり 5×5 の「体の画素」の重心から外へ向かう。細い手足は、ほぼ全部が縁になる
    let sx=0,sy=0;
    for(let dy=-2;dy<=2;dy++){const yy=y+dy;if(yy<0||yy>=SH)continue;for(let dx=-2;dx<=2;dx++){const xx=x+dx;if(xx<0||xx>=SW)continue;if(solid(yy*SW+xx)){sx+=dx;sy+=dy}}}
    const m=Math.hypot(sx,sy),e=m<0.01?0:clamp(m/11,0,1),nx=m<0.01?0:-sx/m*e,ny=m<0.01?0:sy/m*e;   // ny は上向きを正に直す
    texB[o]=Math.round(nx*127+128);texB[o+1]=Math.round(ny*127+128);texB[o+2]=0;texB[o+3]=Math.round(e*255);
  }
  out.x=Math.round(p.x);out.y=Math.round(p.y);
  // 刃の光：剣閃が出ていればその中ほど、構えているだけなら刃の中ほど
  let L=null;
  for(const a of A.arcs){const k=a.live?1:1-a.fade/10;if(k>0.3)L={x:a.x+a.face*a.reach*0.55,y:a.y-22,pow:(a.heavy?1.6:1.15)*k}}
  if(!L&&tip)L={x:cx+tip[0],y:cy+tip[1],pow:tip[2]?0.45:0.8};
  out.light=L;
  return out;
}
G.Hero={R,P,mkActor,actorStep,fxEvent,fxStep,render,SW,SH,OX,OY};
})(typeof globalThis!=='undefined'?globalThis:this);
