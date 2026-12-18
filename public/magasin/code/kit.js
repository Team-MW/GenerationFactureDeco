// Boîte à outils : matières, textures dessinées, formes, et assemblage des objets.
// Chaque objet regroupe ses pièces par matière pour rester fluide sur téléphone.
var Kit=(()=>{
const T=THREE,TAU=Math.PI*2;
let seed=11;const rnd=(a=0,b=1)=>a+(b-a)*((seed=seed*16807%2147483647)/2147483647),pick=a=>a[Math.floor(rnd()*a.length)];
const lin=h=>new T.Color(h).convertSRGBToLinear();
function canvas(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);return c}
function tex(w,h,fn,rep){const t=new T.CanvasTexture(canvas(w,h,fn));t.encoding=T.sRGBEncoding;t.anisotropy=8;if(rep){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(1/rep[0],1/rep[1])}return t}

// ---------- textures ----------
function planks(hue,sat,light,vary,joint){return(c,W,H)=>{ // lames 1,2 × 0,2 m, motif de 4,8 × 2,4 m
 const n=12,h=H/n,w=W/4;for(let r=0;r<n;r++){const off=-w*rnd();for(let k=0;k<6;k++){const x=off+k*w;const same=k%4;
  const L=light+(((r*7+same*5)%9)/9-.5)*vary;c.fillStyle=`hsl(${hue},${sat}%,${L}%)`;c.fillRect(x,r*h,w,h);
  for(let g=0;g<16;g++){c.fillStyle=`hsla(${hue},${sat}%,${L-12}%,${rnd(.04,.16)})`;c.fillRect(x+rnd(0,w*.5),r*h+rnd(0,h),rnd(w*.2,w*.5),rnd(1,3))}
  c.fillStyle=joint;c.fillRect(x,r*h,2,h)}c.fillStyle=joint;c.fillRect(0,r*h,W,2)}}}
const tiles=(col,joint,vary)=>(c,W,H)=>{ // carreaux 0,6 × 0,3 m, motif 2,4 × 1,2 m
 for(let r=0;r<4;r++)for(let k=-1;k<4;k++){const x=(k+(r%2)/2)*W/4,g=rnd(-vary,vary);c.fillStyle=`hsl(${col[0]},${col[1]}%,${col[2]+g}%)`;c.fillRect(x,r*H/4,W/4,H/4);c.strokeStyle=joint;c.lineWidth=3;c.strokeRect(x,r*H/4,W/4,H/4)}};
const ceilLines=(c,W,H)=>{c.fillStyle='#b5aa96';c.fillRect(0,0,W,H);c.lineCap='butt';for(let i=0;i<620;i++){const a=rnd(0,Math.PI),l=rnd(50,200),x=rnd(0,W),y=rnd(0,H);c.strokeStyle=`rgba(24,17,14,${rnd(.55,.95)})`;c.lineWidth=rnd(1.5,4.5);
  for(const dx of[0,-W,W])for(const dy of[0,-H,H]){c.beginPath();c.moveTo(x+dx,y+dy);c.lineTo(x+dx+Math.cos(a)*l,y+dy+Math.sin(a)*l);c.stroke()}}
 c.strokeStyle='#17110f';c.lineWidth=9;for(let i=0;i<=4;i++){const p=i*W/4;c.beginPath();c.moveTo(p,0);c.lineTo(p,H);c.moveTo(0,p);c.lineTo(W,p);c.stroke()}};
const ceilPlain=(c,W,H)=>{c.fillStyle='#dcd8d2';c.fillRect(0,0,W,H);for(let i=0;i<3000;i++){c.fillStyle=`rgba(90,85,80,${rnd(0,.07)})`;c.fillRect(rnd(0,W),rnd(0,H),3,3)}c.strokeStyle='#bdb8b1';c.lineWidth=8;for(let i=0;i<=2;i++){const p=i*W/2;c.beginPath();c.moveTo(p,0);c.lineTo(p,H);c.moveTo(0,p);c.lineTo(W,p);c.stroke()}};
const slats=(c,W,H)=>{for(let i=0;i<8;i++){const x=i*W/8,g=c.createLinearGradient(x,0,x+W/8,0);g.addColorStop(0,'#111');g.addColorStop(.28,'#111');g.addColorStop(.34,'#fff');g.addColorStop(.9,'#b5b5b5');g.addColorStop(1,'#555');c.fillStyle=g;c.fillRect(x,0,W/8+1,H)}};
const blackMarble=(c,W,H)=>{c.fillStyle='#17110f';c.fillRect(0,0,W,H);for(let i=0;i<60;i++){c.strokeStyle=`rgba(${pick(['190,150,110','230,220,205','120,90,70'])},${rnd(.08,.45)})`;c.lineWidth=rnd(.6,2.2);let x=rnd(0,W),y=rnd(0,H);c.beginPath();c.moveTo(x,y);for(let k=0;k<7;k++){x+=rnd(-45,45);y+=rnd(-38,38);c.lineTo(x,y)}c.stroke()}};
const marble=(bg,vein,n)=>(c,W,H)=>{c.fillStyle=bg;c.fillRect(0,0,W,H);for(let i=0;i<n;i++){let x=rnd(0,W),y=rnd(0,H);const a=rnd(.15,.5);for(let k=0;k<9;k++){c.strokeStyle=`rgba(${vein},${a*rnd(.4,1)})`;c.lineWidth=rnd(.6,4);c.beginPath();c.moveTo(x,y);x+=rnd(14,44);y-=rnd(2,34);c.lineTo(x,y);c.stroke()}}};
const clad=(c,W,H)=>{const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,'#fff');g.addColorStop(.45,'#d5d5d5');g.addColorStop(.6,'#777');g.addColorStop(.8,'#4a4a4a');g.addColorStop(1,'#fff');c.fillStyle=g;c.fillRect(0,0,W,H)};
const asphalt=(c,W,H)=>{c.fillStyle='#3b3d40';c.fillRect(0,0,W,H);for(let i=0;i<14000;i++){c.fillStyle=`rgba(${pick(['20,20,22','150,152,155'])},${rnd(.05,.35)})`;c.fillRect(rnd(0,W),rnd(0,H),2,2)}};
const leaves=(c,W,H)=>{c.fillStyle='#12240f';c.fillRect(0,0,W,H);for(let i=0;i<1500;i++){c.save();c.translate(rnd(0,W),rnd(0,H));c.rotate(rnd(0,6.28));c.fillStyle=`hsl(${rnd(92,135)},${rnd(30,58)}%,${rnd(14,42)}%)`;c.beginPath();c.ellipse(0,0,rnd(5,20),rnd(2,6),0,0,TAU);c.fill();c.restore()}};
const sky=(c,W,H)=>{ // ciel nuageux d'hiver, bruit continu sur les bords
 const R=[];for(let i=0;i<4096;i++)R.push(rnd());const sm=t=>t*t*(3-2*t),N=(x,y,p)=>{const X=Math.floor(x),Y=Math.floor(y),u=sm(x-X),v=sm(y-Y),h=(a,b)=>R[(((a%p)+p)%p*57+b*131)&4095];return(h(X,Y)*(1-u)+h(X+1,Y)*u)*(1-v)+(h(X,Y+1)*(1-u)+h(X+1,Y+1)*u)*v};
 const d=c.createImageData(W,H),D=d.data;for(let y=0;y<H;y++){const e=1-y/(H*.5);for(let x=0;x<W;x++){const i=(y*W+x)*4;if(e<=0){D[i]=92;D[i+1]=94;D[i+2]=95;D[i+3]=255;continue}
  const k=1/(e+.16);let n=0,a=.5,f=8;for(let o=0;o<5;o++){n+=a*N(x/W*f,k*f*.32+o*9,f);a*=.5;f*=2}const t=Math.min(1,Math.max(0,(n-.4)*4.2)),s=Math.min(1,Math.max(0,(n-.52)*3.4)),b=[118+60*(1-e),160+45*(1-e),206+20*(1-e)];for(let q=0;q<3;q++){const w=[236,238,241][q]-s*[92,88,80][q];D[i+q]=b[q]*(1-t)+w*t}D[i+3]=255}}c.putImageData(d,0,0)};
// motifs de tapis, 4 × 2 vignettes
const rugs=c=>{const P=[['#ece6dc','#4c4641'],['#e9e2d6','#a08d78'],['#c9bda9','#8b7a66'],['#7e8288','#d9dadb'],['#dfe1e2','#6b7077'],['#3f78a8','#e4c24a'],['#ddb9b4','#f1e4e0'],['#d9d0c4','#b39a6b']];
 P.forEach(([bg,fg],i)=>{const S=256,x=(i%4)*S,y=(i>>2)*S;c.save();c.beginPath();c.rect(x,y,S,S);c.clip();c.translate(x,y);c.fillStyle=bg;c.fillRect(0,0,S,S);c.strokeStyle=c.fillStyle=fg;
  if(i==0||i==1){c.lineWidth=i?9:3;const p=i?64:26;for(let k=-S;k<S*2;k+=p){c.beginPath();c.moveTo(k,0);c.lineTo(k+S,S);c.moveTo(k,0);c.lineTo(k-S,S);c.stroke()}}
  if(i==2){c.lineWidth=2;for(let k=0;k<S;k+=9){c.beginPath();c.moveTo(0,k);c.lineTo(S,k);c.stroke()}}
  if(i==3||i==4){for(let k=0;k<380;k++){c.globalAlpha=rnd(.1,.6);c.fillRect(rnd(0,S),rnd(0,S),rnd(3,26),rnd(2,7))}}
  if(i==5){for(let k=0;k<22;k++){c.beginPath();c.arc(rnd(0,S),rnd(0,S),rnd(2,7),0,TAU);c.fill()}c.beginPath();c.arc(64,56,30,0,TAU);c.fill()}
  if(i==6){c.lineWidth=3;for(let k=0;k<26;k++){c.globalAlpha=.5;c.beginPath();c.moveTo(0,rnd(0,S));c.lineTo(S,rnd(0,S));c.stroke()}}
  if(i==7){c.lineWidth=7;c.strokeRect(18,18,S-36,S-36);c.lineWidth=2;c.strokeRect(32,32,S-64,S-64);for(const r of[70,56,24]){c.beginPath();c.ellipse(S/2,S/2,r,r*1.2,0,0,TAU);c.stroke()}for(let k=0;k<24;k++){const a=k/24*TAU;c.beginPath();c.arc(S/2+Math.cos(a)*40,S/2+Math.sin(a)*48,4,0,TAU);c.fill()}}
  c.restore()})};
const travertine=(c,W,H)=>{c.fillStyle='#e9ddc9';c.fillRect(0,0,W,H);for(let i=0;i<150;i++){const y=rnd(0,H);c.strokeStyle=`rgba(${pick(['176,143,104','255,250,240','150,120,90'])},${rnd(.08,.3)})`;c.lineWidth=rnd(1,7);c.beginPath();c.moveTo(0,y);c.bezierCurveTo(W*.3,y+rnd(-14,14),W*.6,y+rnd(-14,14),W,y);c.stroke()}};
const grain=(c,W,H)=>{c.fillStyle='#e6e6e6';c.fillRect(0,0,W,H);for(let i=0;i<240;i++){const y=rnd(0,H);c.strokeStyle=`rgba(${pick(['70,50,40','255,255,255'])},${rnd(.05,.25)})`;c.lineWidth=rnd(.6,3);c.beginPath();c.moveTo(0,y);c.bezierCurveTo(W*.3,y+rnd(-7,7),W*.7,y+rnd(-7,7),W,y);c.stroke()}};
const weave=(c,W,H)=>{c.fillStyle='#ececec';c.fillRect(0,0,W,H);for(let i=0;i<9000;i++){c.fillStyle=`rgba(${pick(['40,40,40','255,255,255'])},${rnd(.03,.08)})`;const v=rnd()>.5;c.fillRect(rnd(0,W),rnd(0,H),v?2:rnd(3,8),v?rnd(3,8):2)}};
const rug=(c,W,H)=>{c.fillStyle='#b3a695';c.fillRect(0,0,W,H);for(let i=0;i<900;i++){c.strokeStyle=`rgba(${pick(['120,104,92','245,240,230','160,140,120'])},${rnd(.12,.4)})`;c.lineWidth=rnd(1,4);let x=rnd(0,W),y=rnd(0,H);c.beginPath();c.moveTo(x,y);for(let k=0;k<4;k++){x+=rnd(-30,30);y+=rnd(4,16);c.lineTo(x,y)}c.stroke()}c.strokeStyle='#7d7062';c.lineWidth=8;c.strokeRect(14,14,W-28,H-28)};
// emballages génériques, 4 × 4 vignettes ; le haut de chaque vignette sert de couvercle
const CELL=256;
const atlas=c=>{
 const P=[['#191516','pot','#c9c9cc'],['#b81f24','oven','#fff'],['#f2f0ee','micro','#b81f24'],['#eef2f6','micro','#1d58a8'],['#f3f1ee','bowls','#a9aaa8'],['#4a2624','bowls','#e9d8c8'],['#d9b7a4','pot','#7b6a62'],['#e6e2df','pots','#5b6a5e'],['#f3ece6','pack','#d2452f'],['#eef0ee','pack','#3864a5'],['#eeeae4','bottle','#f8f8f6'],['#b98a5b','bottle','#e4571c'],['#6d6b6e','jars','#e8e4de'],['#141214','moka','#b9b9bd'],['#ece8e2','lace','#b3a79b'],['#2c5a98','oven','#eef2f6']];
 P.forEach(([bg,k,fg],i)=>{const x=(i%4)*CELL,y=(i>>2)*CELL;c.save();c.beginPath();c.rect(x,y,CELL,CELL);c.clip();c.translate(x,y);c.fillStyle=bg;c.fillRect(0,0,CELL,CELL);c.translate(0,34);const S=CELL-34;c.fillStyle=c.strokeStyle=fg;c.lineWidth=4;
  const pot=(X,Y,w,col)=>{c.fillStyle=col;c.fillRect(X-w/2,Y,w,w*.5);c.beginPath();c.ellipse(X,Y,w/2,w*.17,0,Math.PI,0);c.fill();c.fillRect(X-w*.06,Y-w*.26,w*.12,w*.12);c.fillRect(X-w*.64,Y+w*.1,w*.16,w*.07);c.fillRect(X+w*.48,Y+w*.1,w*.16,w*.07)};
  const text=(X,Y,w)=>{c.fillRect(X,Y,w,9);c.globalAlpha=.55;c.fillRect(X,Y+17,w*.7,5);c.fillRect(X,Y+28,w*.85,5);c.globalAlpha=1};
  if(k=='pot'){pot(150,90,130,fg);c.fillStyle=fg;text(18,20,90);}
  if(k=='pots'){pot(80,70,90,'#8d3f35');pot(175,70,90,fg);pot(128,150,110,'#4b5a50');c.fillStyle='#444';text(18,16,70)}
  if(k=='micro'){c.fillStyle='#1a1a1c';c.fillRect(40,62,176,104);c.fillStyle='#4a5158';c.fillRect(50,72,118,84);c.fillStyle='#ddd';c.fillRect(180,78,26,8);c.fillStyle=fg;c.fillRect(0,0,S+34,38);c.fillStyle='#fff';c.fillRect(20,14,96,12);c.fillStyle=fg;c.fillRect(0,196,256,26)}
  if(k=='oven'){c.beginPath();c.ellipse(128,112,80,52,0,0,TAU);c.fill();c.fillStyle=bg;c.beginPath();c.ellipse(128,104,58,32,0,0,TAU);c.fill();c.fillStyle=fg;text(18,14,120)}
  if(k=='bowls'){for(let a=0;a<3;a++)for(let b=0;b<2;b++){c.beginPath();c.arc(64+a*64,86+b*64,24,0,Math.PI);c.fill()}text(18,18,110)}
  if(k=='pack'){for(let r=0;r<3;r++)for(let a=0;a<4;a++){c.fillStyle='#fffdf9';c.fillRect(a*64+3,r*74+3,58,68);c.fillStyle=fg;c.globalAlpha=.8;c.beginPath();c.ellipse(a*64+32,r*74+36,19,15,0,0,TAU);c.fill();c.globalAlpha=1;c.fillStyle='#fff';c.fillRect(a*64+20,r*74+33,24,5)}}
  if(k=='bottle'){c.fillStyle='rgba(60,50,40,.28)';c.fillRect(0,0,256,222);for(let r=0;r<2;r++)for(let a=0;a<6;a++){const X=a*42+6,Y=r*110+8;c.fillStyle=fg;c.fillRect(X,Y+22,32,78);c.fillRect(X+9,Y+6,14,18);c.fillStyle=pick(['#c84a7a','#3d7fb8','#5c9a56','#d8c23a']);c.fillRect(X+5,Y+46,22,28)}}
  if(k=='jars'){for(let r=0;r<2;r++)for(let a=0;a<3;a++){c.fillStyle=fg;c.fillRect(34+a*66,54+r*82,50,60);c.fillStyle='#9b7c5a';c.fillRect(34+a*66,48+r*82,50,10)}}
  if(k=='moka'){for(const X of[86,168]){c.beginPath();c.moveTo(X-30,180);c.lineTo(X-22,110);c.lineTo(X-30,54);c.lineTo(X+30,54);c.lineTo(X+22,110);c.lineTo(X+30,180);c.fill();c.fillStyle='#b81f24';c.fillRect(X-5,40,10,14);c.fillStyle=fg}text(18,10,80)}
  if(k=='lace'){c.globalAlpha=.7;for(let a=0;a<5;a++){c.beginPath();c.ellipse(140+a*14,120-a*9,44,12,-.5+a*.2,0,TAU);c.stroke()}c.globalAlpha=1;c.font='italic 34px Georgia,serif';c.fillText('Linge',24,60)}
  c.restore();
  c.strokeStyle='rgba(0,0,0,.28)';c.lineWidth=4;c.strokeRect(x+2,y+2,CELL-4,CELL-4)})};
const sign=(txt,sub)=>(c,W,H)=>{c.fillStyle='#1c4c9c';c.fillRect(0,0,W,H);c.fillStyle='#f3ea2c';c.textAlign='center';c.textBaseline='middle';
 const f=(s,max,y)=>{let z=s;do{c.font=`900 ${z}px Archivo,"Arial Black",sans-serif`;z-=4}while(c.measureText(txtNow).width>max);c.fillText(txtNow,W/2,y)};let txtNow=txt;f(sub?H*.46:H*.72,W*.72,sub?H*.36:H*.53);if(sub){txtNow=sub;f(H*.3,W*.72,H*.72)}
 for(const x of[W*.07,W*.93]){c.beginPath();c.arc(x,H*.5,H*.2,0,TAU);c.fill();c.strokeStyle='#1c4c9c';c.lineWidth=H*.045;c.beginPath();c.moveTo(x,H*.38);c.lineTo(x,H*.61);c.moveTo(x-H*.08,H*.53);c.lineTo(x,H*.61);c.lineTo(x+H*.08,H*.53);c.stroke()}};
const arches=(k)=>(c,W,H)=>{c.fillStyle='#e9e4dc';c.fillRect(0,0,W,H);const A=(x,y,r,col,ribs)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,Math.PI,0);c.lineTo(x+r,H);c.lineTo(x-r,H);c.fill();if(ribs){c.strokeStyle='rgba(0,0,0,.16)';c.lineWidth=2;for(let q=r-5;q>0;q-=8){c.beginPath();c.arc(x,y,q,Math.PI,0);c.lineTo(x+q,H);c.stroke()}}};
 if(k==0){A(W*.28,H*.35,W*.2,'#8f4a36',1);A(W*.74,H*.55,W*.24,'#a3543d',1);A(W*.5,H*.75,W*.18,'#c9c2b8',1);c.fillStyle='#b9b6b0';c.beginPath();c.arc(W*.6,0,W*.3,0,Math.PI);c.fill()}
 if(k==1){A(W*.3,H*.4,W*.19,'#cdbca8');A(W*.62,H*.28,W*.16,'#9a7c66');A(W*.8,H*.6,W*.2,'#f4f0ea',1);A(W*.12,H*.62,W*.14,'#ddd5ca',1)}
 if(k==2){c.strokeStyle='#b78a3e';for(let i=0;i<9;i++){c.lineWidth=2+i*.5;c.beginPath();c.arc(W/2,H/2,20+i*W*.045,i*.3,i*.3+5);c.stroke()}c.fillStyle='#c69a49';c.beginPath();c.ellipse(W/2,H/2,W*.1,W*.13,0,0,TAU);c.fill()}
 if(k==3){c.strokeStyle='rgba(120,105,90,.5)';c.lineWidth=2;for(let i=0;i<26;i++){c.beginPath();c.moveTo(0,i*H/24);c.bezierCurveTo(W*.4,i*H/24-60,W*.5,i*H/24+90,W,i*H/24-10);c.stroke()}c.fillStyle='#7d5430';c.beginPath();c.moveTo(0,H*.3);c.bezierCurveTo(W*.6,H*.4,W*.5,H*.8,W,H*.85);c.bezierCurveTo(W*.6,H*.75,W*.4,H*.5,0,H*.3);c.fill()}
 if(k==4){c.fillStyle='#e6ddcf';c.fillRect(0,0,W,H);c.strokeStyle='#a89782';for(let r=1;r<9;r++)for(let i=0;i<16;i++){const a=i/16*TAU;c.lineWidth=1.6;c.beginPath();c.ellipse(W/2+Math.cos(a)*r*W*.05,H/2+Math.sin(a)*r*W*.05,r*4,r*2,a,0,TAU);c.stroke()}}
 if(k==5){c.fillStyle='#8d97a3';c.fillRect(0,0,W,H);for(let i=0;i<900;i++){c.fillStyle=`rgba(${pick(['60,78,104','205,190,150','150,160,170'])},${rnd(.1,.4)})`;c.fillRect(rnd(0,W),rnd(0,H),rnd(4,26),rnd(3,12))}c.strokeStyle='rgba(205,182,120,.8)';c.lineWidth=5;for(let i=0;i<5;i++){c.beginPath();c.ellipse(W/2,H*.46,W*(.1+i*.045),H*(.08+i*.04),i*.6,0,4.6);c.stroke()}}
 if(k==6){c.fillStyle='#c4a78c';c.fillRect(0,0,W*.42,H);c.strokeStyle='rgba(0,0,0,.08)';for(let i=0;i<40;i++){c.beginPath();c.moveTo(W*.42+i*9,0);c.lineTo(W*.42+i*9,H);c.stroke()}c.strokeStyle='#c99a6a';c.lineWidth=4;for(let i=0;i<7;i++){c.beginPath();c.arc(W*.6,H*.5,W*(.06+i*.035),i*.8,i*.8+4.4);c.stroke()}}
 c.strokeStyle='#c9bfb0';c.lineWidth=8;c.strokeRect(0,0,W,H)};

// ---------- matières ----------
const M={},SCALE={};let clip;
function mats(){
 clip=new T.Plane(new T.Vector3(0,-1,0),1.2);
 const S=(n,o,s)=>{M[n]=new T.MeshStandardMaterial(Object.assign({vertexColors:true},o));M[n].name=n;SCALE[n]=s||0};
 const w=tex(256,256,weave,[1,1]),g=tex(512,256,grain,[1,1]);
 S('fabric',{map:w,roughness:.96,bumpMap:w,bumpScale:.002},.3);S('paint',{roughness:.72});S('gloss',{roughness:.22});S('metal',{metalness:.92,roughness:.24});
 S('wood',{map:g,roughness:.5},.8);S('stone',{map:tex(512,512,travertine,[1,1]),roughness:.34},1.2);
 S('pack',{map:tex(1024,1024,atlas),roughness:.62});M.pack.map.generateMipmaps=true;
 S('slat',{map:tex(128,32,slats,[1,1]),roughness:.75},.42);S('rug',{map:tex(512,512,rug),roughness:1});
 S('glass',{transparent:true,opacity:.2,roughness:.05,metalness:.1,depthWrite:false});S('amber',{transparent:true,opacity:.45,roughness:.08,depthWrite:false});
 M.glow=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});M.glow.name='glow';SCALE.glow=0;
 S('marb',{map:tex(512,512,marble('#e3e5e8','84,90,102',26),[1,1]),roughness:.2},1.5);S('clad',{map:tex(8,64,clad,[1,1]),roughness:.7},.3);S('leaf',{map:tex(512,512,leaves,[1,1]),roughness:.9},1.3);S('rugp',{map:tex(1024,512,rugs),roughness:.97});
 // murs : mêmes matières, coupées en vue maquette
 const C=(n,from,o)=>{M[n]=Object.assign(from.clone(),o||{});M[n].name=n;M[n].clippingPlanes=[clip];M[n].clipShadows=true;SCALE[n]=SCALE[from.name]};
 C('wPaint',M.paint);C('wSlat',M.slat);C('wGlass',M.glass);C('wFrame',M.gloss);C('wGlow',M.glow);C('wWood',M.wood);C('wMarb',M.marb);C('wLeaf',M.leaf);
 S('wMarble',{map:tex(512,512,blackMarble,[1,1]),roughness:.32},1.6);M.wMarble.clippingPlanes=[clip];M.wMarble.clipShadows=true;
 const F=(n,fn,rw,rh,W,H,r)=>{M[n]=new T.MeshStandardMaterial({map:tex(W,H,fn,[rw,rh]),roughness:r});M[n].name=n};
 F('floorOak',planks(31,24,39,9,'rgba(38,28,20,.8)'),4.8,2.4,2048,1024,.55);
 F('floorDark',planks(24,27,21,9,'rgba(14,8,5,.75)'),4.8,2.4,2048,1024,.42);
 F('floorTile',tiles([38,8,62],'#8d877e',1.8),2.4,1.2,1024,512,.3);F('floorSlate',tiles([220,4,17],'#0e0e10',1.4),2.4,1.2,1024,512,.35);
 F('floorGrey',marble('#77787a','205,205,205',22),2,2,512,512,.4);F('asphalt',asphalt,4,4,512,512,.95);
 F('ceilLines',ceilLines,2.4,2.4,1024,1024,.16);F('ceilPlain',ceilPlain,1.2,1.2,512,512,.9);
 for(const n in M)if(M[n].isMeshStandardMaterial)M[n].envMapIntensity=/metal/.test(n)?1.25:/gloss|stone|ceilLines|Marble/.test(n)?.6:.5;
}
const pic=(fn,w,h,clipped=true)=>{const m=new T.MeshStandardMaterial({map:tex(w,h,fn),roughness:.7,envMapIntensity:.5});if(clipped)m.clippingPlanes=[clip];return m};

// ---------- formes ----------
const G={};const get=(k,f)=>G[k]||(G[k]=f());
// boîte arrondie, avec gonflant facultatif pour les coussins
function rgeo(w,h,d,r,puff){r=Math.min(r,w/2.02,h/2.02,d/2.02);return get('r'+[w,h,d,r,puff].map(v=>(+v).toFixed(3)),()=>{
 const n=puff?6:5,g=new T.BoxGeometry(1,1,1,n,n,n),p=g.attributes.position,N=g.attributes.normal,ts=puff?[-.5,-.3,0,0,0,.3,.5]:null;
 const a=[w/2-r,h/2-r,d/2-r],v=[0,0,0],q=[0,0,0];
 for(let i=0;i<p.count;i++){v[0]=p.getX(i);v[1]=p.getY(i);v[2]=p.getZ(i);let o=[0,0,0],mid=[0,0,0];
  for(let k=0;k<3;k++){const t=Math.round((v[k]+.5)*n),s=puff?[-1,-1,-1,0,1,1,1][t]:(t<3?-1:1);q[k]=s*a[k];
   const e=puff?[1,.5,0,0,0,.5,1][t]:[1,.5,0,0,.5,1][t];o[k]=s*e;mid[k]=s===0||(puff&&(t==2||t==4))?1:0}
  let l=Math.hypot(...o)||1;const nx=o.map(x=>x/l);let b=0;if(puff){const c=[0,1,2].map(k=>1-Math.pow(Math.abs(q[k]/(a[k]||1))*.98,2));const ax=nx.map(Math.abs);const m=ax[0]>.9?c[1]*c[2]:ax[1]>.9?c[0]*c[2]:ax[2]>.9?c[0]*c[1]:0;b=puff*m}
  p.setXYZ(i,q[0]+nx[0]*(r+b),q[1]+nx[1]*(r+b),q[2]+nx[2]*(r+b));N.setXYZ(i,nx[0],nx[1],nx[2])}
 return g})}
function smooth(g,lim=.3){const P=g.attributes.position,N=g.attributes.normal,O=N.array.slice(),m={};for(let i=0;i<P.count;i++){const k=P.getX(i).toFixed(3)+P.getY(i).toFixed(3)+P.getZ(i).toFixed(3);(m[k]=m[k]||[]).push(i)}
 for(const k in m)for(const i of m[k]){let x=0,y=0,z=0;for(const j of m[k])if(O[i*3]*O[j*3]+O[i*3+1]*O[j*3+1]+O[i*3+2]*O[j*3+2]>lim){x+=O[j*3];y+=O[j*3+1];z+=O[j*3+2]}const l=Math.hypot(x,y,z)||1;N.setXYZ(i,x/l,y/l,z/l)}return g}
// forme vue de dessus, montée en hauteur avec bords arrondis
function slab(key,fn,h,r=.03,seg=20){return get('s'+key+h+r,()=>{const s=new T.Shape();fn(s);const g=new T.ExtrudeGeometry(s,{depth:Math.max(.001,h-2*r),bevelThickness:r,bevelSize:r,bevelOffset:-r,bevelSegments:r>.03?4:2,curveSegments:seg});g.translate(0,0,r);g.rotateX(-Math.PI/2);return smooth(g)})}
const ring=(R,r,a,b)=>s=>{const m=(R+r)/2,e=(R-r)/2;s.absarc(0,0,R,a,b,false);s.absarc(Math.cos(b)*m,Math.sin(b)*m,e,b,b+Math.PI,false);s.absarc(0,0,r,b,a,true);s.absarc(Math.cos(a)*m,Math.sin(a)*m,e,a+Math.PI,a+TAU,false)};
const squircle=(w,d,n)=>s=>{for(let i=0;i<=48;i++){const t=i/48*TAU,c=Math.cos(t),k=Math.sin(t),x=Math.sign(c)*Math.pow(Math.abs(c),2/n)*w/2,y=Math.sign(k)*Math.pow(Math.abs(k),2/n)*d/2;i?s.lineTo(x,y):s.moveTo(x,y)}};
const rugGeo=(i,cyl)=>get('rg'+i+cyl,()=>{const g=cyl?new T.CylinderGeometry(1,1,1,14):new T.BoxGeometry(1,1,1),u=g.attributes.uv,x=(i%4)/4,y=1-((i>>2)+1)/2;for(let k=0;k<u.count;k++)u.setXY(k,x+.004+u.getX(k)*.242,y+.006+u.getY(k)*.488);g.userData.keep=1;return g});
const lathe=(key,pts,n=24)=>get('l'+key,()=>new T.LatheGeometry(pts.map(p=>new T.Vector2(p[0],p[1])),n));
const unitBox=()=>get('box',()=>new T.BoxGeometry(1,1,1));
const packGeo=i=>get('pack'+i,()=>{const g=new T.BoxGeometry(1,1,1),u=g.attributes.uv,x=(i%4)/4,y=1-((i>>2)+1)/4,e=.004;for(let k=0;k<u.count;k++){const f=k>>2;const U=x+e+u.getX(k)*(.25-2*e);u.setXY(k,U,f==2||f==3?y+.225+u.getY(k)*.015:y+e+u.getY(k)*(.212-2*e))}g.userData.keep=1;return g});

// ---------- assemblage ----------
const feet=[]; // empreintes au sol : ombres de contact et obstacles
class Item{
 constructor(ref,o={}){this.ref=ref;this.o=o;this.b={};this.m=new T.Matrix4();this.st=[]}
 at(x,y,z,ry,fn){const s=this.m.clone();this.m.multiply(new T.Matrix4().makeRotationY(ry||0).setPosition(x,y,z));fn(this);this.m=s;return this}
 geo(g,mat,col,x,y,z,r,s){const q=new T.Quaternion();if(r)q.setFromEuler(new T.Euler(r[0]||0,r[1]||0,r[2]||0));
  const m=this.m.clone().multiply(new T.Matrix4().compose(new T.Vector3(x,y,z),q,s?new T.Vector3(...s):new T.Vector3(1,1,1)));
  (this.b[mat]=this.b[mat]||[]).push([g,m,lin(col)]);
  if(mat!='rug'&&!this.o.nofoot){if(!g.boundingBox)g.computeBoundingBox();const b=g.boundingBox.clone().applyMatrix4(m);if(b.min.y<.3&&b.max.y>.1)feet.push([b.min.x,b.min.z,b.max.x,b.max.z,b.max.y,this.ref])}return this}
 box(w,h,d,x,y,z,mat,col,r){return this.geo(unitBox(),mat,col,x,y+h/2,z,r,[w,h,d])}
 soft(w,h,d,x,y,z,col,o={}){return this.geo(rgeo(w,h,d,o.r||.06,o.puff||0),o.mat||'fabric',col,x,y+h/2,z,o.rot)}
 cyl(r,h,x,y,z,mat,col,r2=r,n=28,rot){return this.geo(get('c'+[(r2/r).toFixed(3),n],()=>new T.CylinderGeometry(1,r2/r,1,n)),mat,col,x,y+h/2,z,rot,[r,h,r])}
 ball(r,x,y,z,mat,col,s=[1,1,1]){return this.geo(get('ball',()=>new T.SphereGeometry(1,16,12)),mat,col,x,y,z,0,[r*s[0],r*s[1],r*s[2]])}
 pack(i,w,h,d,x,y,z,ry){return this.geo(packGeo(i),'pack',0xffffff,x,y+h/2,z,[0,ry||0,0],[w,h,d])}
 rug(w,d,x,z,ry){return this.geo(get('rug',()=>{const g=new T.BoxGeometry(1,1,1);g.userData.keep=1;return g}),'rug',0xffffff,x,.011,z,[0,ry||0,0],[w,.014,d])}
 build(scene){const g=new T.Group();g.userData.ref=this.ref;
  for(const mat in this.b){const L=this.b[mat];let nv=0,ni=0;for(const[q]of L){nv+=q.attributes.position.count;ni+=q.index?q.index.count:q.attributes.position.count}
   const P=new Float32Array(nv*3),N=new Float32Array(nv*3),U=new Float32Array(nv*2),C=new Float32Array(nv*3),I=nv>65535?new Uint32Array(ni):new Uint16Array(ni);let v=0,i=0;const a=new T.Vector3(),n=new T.Vector3(),nm=new T.Matrix3(),sc=SCALE[mat];
   for(const[q,m,c]of L){const p=q.attributes.position,no=q.attributes.normal,uv=q.attributes.uv,flip=m.determinant()<0;nm.getNormalMatrix(m);const sx=sc?Math.hypot(m.elements[0],m.elements[1],m.elements[2]):0,sy=sc?Math.hypot(m.elements[4],m.elements[5],m.elements[6]):0,sz=sc?Math.hypot(m.elements[8],m.elements[9],m.elements[10]):0;
    for(let k=0;k<p.count;k++){a.fromBufferAttribute(p,k);n.fromBufferAttribute(no,k);const w=(v+k);
     if(sc&&!q.userData.keep){const X=Math.abs(n.x),Y=Math.abs(n.y),Z=Math.abs(n.z);let s,t;if(Y>=X&&Y>=Z){s=a.x*sx;t=a.z*sz}else if(X>Z){s=a.z*sz;t=a.y*sy}else{s=a.x*sx;t=a.y*sy}U[w*2]=s/sc;U[w*2+1]=t/sc}else if(uv){U[w*2]=uv.getX(k);U[w*2+1]=uv.getY(k)}
     a.applyMatrix4(m);n.applyMatrix3(nm).normalize();P[w*3]=a.x;P[w*3+1]=a.y;P[w*3+2]=a.z;N[w*3]=n.x;N[w*3+1]=n.y;N[w*3+2]=n.z;C[w*3]=c.r;C[w*3+1]=c.g;C[w*3+2]=c.b}
    const cnt=q.index?q.index.count:p.count;for(let k=0;k<cnt;k++)I[i+k]=v+(q.index?q.index.getX(k):k);i+=cnt;v+=p.count}
   const B=new T.BufferGeometry();B.setAttribute('position',new T.BufferAttribute(P,3));B.setAttribute('normal',new T.BufferAttribute(N,3));B.setAttribute('uv',new T.BufferAttribute(U,2));B.setAttribute('color',new T.BufferAttribute(C,3));B.setIndex(new T.BufferAttribute(I,1));
   const me=new T.Mesh(B,M[mat]);me.castShadow=!this.o.noshadow&&!/glass|amber|glow|rug|Glass|Glow/.test(mat);me.receiveShadow=!/glow/i.test(mat);g.add(me)}
  scene.add(g);this.b=null;return g}
}
const shade=(c,k)=>{const q=new T.Color(c);q.offsetHSL(0,0,k);return q.getHex()};
return{rugGeo,skyTex:()=>tex(1024,512,sky),T,TAU,rnd,pick,lin,tex,canvas,mats,M,pic,sign,arches,slab,ring,squircle,lathe,Item,feet,shade,smooth,get,setCut:y=>{clip.constant=y}};
})();
