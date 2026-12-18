// Modèles de meubles et de marchandises. L'avant d'un meuble regarde vers +z.
var Meubles=(()=>{
const{TAU,rnd,pick,slab,ring,squircle,lathe,shade,get,T}=Kit,INK=0x1d1a19,WAL=0x6a3d2b,OAK=0xb08a62,GOLD=0xc99a4b,STEEL=0x9fa3a9,BLK=0x1b1b1e;
const F={};
F.tag=(g,x,y,z,ry=0)=>g.at(x,y,z,ry,g=>{g.box(.15,.21,.008,0,0,0,'paint',0x14161c);g.box(.13,.05,.01,0,.12,.001,'paint',0xf3e22b);g.box(.09,.035,.01,0,.05,.001,'paint',0x2d63b8)});
F.sofa=(g,w,d,n,c,o={})=>{const a=n==1?.15:.2,s=shade(c,.025),h=o.h||.8;for(const i of[-1,1])for(const j of[-1,1])g.cyl(.025,.11,i*(w/2-.12),0,j*(d/2-.12),'wood',WAL,.018,10);
 g.soft(w,.27,d,0,.1,0,c,{r:.07});g.soft(w-.06,h-.14,.22,0,.13,-d/2+.11,c,{r:.1});for(const i of[-1,1])g.soft(a,.48,d-.02,i*(w/2-a/2),.12,.01,c,{r:.09});
 const cw=(w-2*a)/n;for(let i=0;i<n;i++){const x=-w/2+a+cw*(i+.5);g.soft(cw-.012,.18,d-.22,x,.33,.09,s,{r:.055,puff:.022});g.soft(cw-.03,.42,.18,x,.47,-d/2+.28,s,{r:.08,puff:.045,rot:[-.16,0,0]})}
 if(o.pillow)g.soft(.42,.4,.14,-w/2+a+.22,.51,-d/2+.44,o.pillow,{r:.06,puff:.05,rot:[-.32,.25,.12]})};
F.corner=(g,w,D,d,l,side,c,o={})=>{const s=shade(c,.025),sx=side*(w/2-l/2),q=o.relax?.06:0;
 for(const[x,z]of[[-side*(w/2-.12),-D/2+.12],[-side*(w/2-.12),-D/2+d-.12],[side*(w/2-.12),-D/2+.12],[side*(w/2-.12),D/2-.12],[side*(w/2-l+.12),D/2-.12]])g.cyl(.028,.11,x,0,z,'wood',INK,.02,10);
 g.soft(w,.28,d,0,.09,-D/2+d/2,c,{r:.08});g.soft(l,.28,D,sx,.09,0,c,{r:.08});g.soft(w-.04,.6+q,.22,0,.12,-D/2+.11,c,{r:.1});g.soft(.22,.6+q,D-.04,side*(w/2-.11),.12,0,c,{r:.1});
 g.soft(.22,.48,d-.02,-side*(w/2-.11),.12,-D/2+d/2,c,{r:.1});if(o.arm)g.soft(l-.04,.48,.22,sx,.12,D/2-.11,c,{r:.1});
 const run=w-l-.22,n=Math.max(1,Math.round(run/.78)),cw=run/n;for(let i=0;i<n;i++){const x=-side*(w/2-.22-cw*(i+.5));g.soft(cw-.012,.18,d-.24,x,.34,-D/2+d/2+.1,s,{r:.055,puff:.022});g.soft(cw-.03,.42+q,.19,x,.48,-D/2+.3,s,{r:.085,puff:.045,rot:[-.15,0,0]})}
 g.soft(l-.22,.18,d-.24,sx-side*.11,.34,-D/2+d/2+.1,s,{r:.055,puff:.02});g.soft(l-.36,.42+q,.19,sx-side*.15,.48,-D/2+.3,s,{r:.085,puff:.04,rot:[-.15,0,0]});
 const r=D-d-(o.arm?.2:0),m=Math.max(1,Math.round(r/.85)),rw=r/m;for(let i=0;i<m;i++){const z=-D/2+d+rw*(i+.5);g.soft(l-.22,.18,rw-.012,sx-side*.11,.34,z,s,{r:.055,puff:.022});g.soft(.19,.42+q,rw-.03,side*(w/2-.3),.48,z,s,{r:.085,puff:.045,rot:[0,0,side*.15]})}
 if(o.pillow){g.soft(.42,.38,.13,-side*(w/2-.5),.52,-D/2+.48,o.pillow,{r:.06,puff:.05,rot:[-.35,.2,.1]});g.soft(.42,.38,.13,side*(w/2-.6),.52,-D/2+.5,shade(o.pillow,.08),{r:.06,puff:.05,rot:[-.35,-side*.6,0]})}
 if(o.tuft)for(let i=0;i<5;i++)for(let j=0;j<3;j++)g.ball(.03,-side*(w/2-.004),.22+j*.13,-D/2+.15+i*(d-.3)/4,'fabric',shade(c,.03),[.5,1.5,1.5])};
F.arc=(g,c)=>{const a=-.15,b=Math.PI/2+.15; // canapé courbe, dossier à l'extérieur
 for(const t of[.1,.8,1.45])g.cyl(.04,.1,Math.cos(t)*1.35,0,-Math.sin(t)*1.35,'wood',0xa5673f,.03,12);
 g.geo(slab('arcS',ring(1.85,.85,a,b),.34,.07,26),'fabric',c,0,.09,0);g.geo(slab('arcB',ring(1.86,1.56,a+.35,b),.46,.065,26),'fabric',shade(c,.02),0,.4,0);
 for(const[t,k]of[[.55,0xe8e2d6],[.95,0x8b867f],[1.25,0x6f6a66]])g.soft(.42,.4,.15,Math.cos(t)*1.45,.45,-Math.sin(t)*1.45,k,{r:.06,puff:.05,rot:[-.3,t-Math.PI/2,0]})};
F.chair=(g,c,wd=INK)=>{for(const[x,z]of[[-.18,.18],[.18,.18],[-.17,-.17],[.17,-.17]])g.cyl(.014,.42,x,0,z,'wood',wd,.011,8);
 g.soft(.46,.1,.46,0,.4,0,c,{r:.045});g.geo(slab('chB',ring(.27,.215,-.35,Math.PI+.35),.34,.024,14),'fabric',c,0,.46,-.01)};
F.table=(g,w,d,k,o={})=>{const n=o.round?2:2.7,key='tb'+w+d+n,m=k.m;g.geo(slab(key,squircle(w,d,n),.045,.012),m,k.c,0,.71,0);
 if(o.round||k.ped){g.cyl(.2,.66,0,.04,0,k.b||'wood',k.l,.26,30);g.cyl(.34,.04,0,0,0,k.b||'wood',k.l,.36,36)}else for(const i of[-1,1]){g.geo(slab('leg',squircle(.42,.2,4),.68,.02),k.b||'wood',k.l,i*w*.24,.02,0,[0,i*.35,0])}};
F.diner=(g,i,o={})=>{const K=[{m:'stone',c:0xffffff,l:WAL},{m:'wood',c:WAL,l:WAL},{m:'stone',c:0xfff6ea,l:0xd8c7ae,b:'stone',ped:1},{m:'wood',c:0x7c4a34,l:INK,ped:1},{m:'gloss',c:0xf4f2ee,l:0xe6e1d9,b:'gloss',ped:1},{m:'stone',c:0xf6ead8,l:OAK}],k=K[i%K.length],w=o.w||2,d=o.d||.95,cs=o.c||[0xd9cfc2,0xeae5dc,0xb9aca0,0xcfc4b6][i%4];
 F.table(g,w,d,k,o);for(const s of[-1,1])for(const t of[-1,1])g.at(s*w*.27,0,t*(d/2-.07),t>0?Math.PI:0,g=>F.chair(g,cs,k.m=='wood'?WAL:pick([INK,WAL])));
 if(i%3==0)F.vase(g,0,.755,0,.1);else if(i%3==1){g.cyl(.12,.05,0,.755,0,'gloss',0xe9e2d6,.07);}};
F.vase=(g,x,y,z,s=.2,f=0xe8d9c6)=>{g.geo(lathe('vase',[[0,0],[.5,.02],[.85,.35],[.9,.7],[.6,1.1],[.32,1.35],[.42,1.5]]),'gloss',0xf1ece4,x,y,z,0,[s*.8,s*1.1,s*.8]);
 F.fleurs(g,x,y+s*1.4,z,s,f)};
// bouquet : branches fines et petites fleurs
F.fleurs=(g,x,y,z,s,f=0xe8d9c6,c=0xfaf4ea)=>{const fl=()=>{const q=new T.IcosahedronGeometry(1,1);return q};for(let i=0;i<11;i++){const a=i*2.4,t=.12+(i%4)*.17,L=s*rnd(2,2.9),dx=Math.sin(t)*Math.cos(a),dz=Math.sin(t)*Math.sin(a),dy=Math.cos(t);g.cyl(.005,L,x+dx*L/2,y+dy*L/2-L/2,z+dz*L/2,'paint',0x8d7350,.005,5,[dz*1.05,0,-dx*1.05]);
 for(let k=0;k<7;k++){const u=L*(.5+k*.085),r=s*rnd(.1,.19);g.geo(Kit.get('fleur',fl),'fabric',(i+k)%3?f:c,x+dx*u+rnd(-.16,.16)*s,y+dy*u+rnd(-.1,.1)*s,z+dz*u+rnd(-.16,.16)*s,[k,i,0],[r,r*.75,r])}}};
F.buffet=(g,w,c,n=4)=>{const m=c>0xd00000?'gloss':'wood';g.box(w-.16,.1,.34,0,0,0,'paint',INK);g.box(w,.7,.45,0,.1,0,m,c);const k=w/n;for(let i=0;i<n;i++){g.box(k-.02,.64,.02,-w/2+k*(i+.5),.13,.232,m,shade(c,.025));g.box(.016,.26,.026,-w/2+k*(i+.5)+(i%2?-1:1)*k*.4,.32,.246,'metal',GOLD)}g.box(w+.04,.035,.49,0,.8,0,c>0xd00000?'stone':m,c>0xd00000?0xffffff:shade(c,-.03));
 F.vase(g,-w*.28,.835,0,.2);g.cyl(.09,.16,w*.3,.835,0,'metal',GOLD,.05,20)};
F.round=(g,r,h,top,c,leg='gloss')=>{g.cyl(r,.035,0,h-.035,0,top=='wood'?'wood':top,c,r*.97,40);g.cyl(r*.5,h-.035,0,0,0,leg,leg=='gloss'?0xf1eee8:c,r*.5,32)};
F.oval=(g,w,d)=>{g.geo(slab('ov'+w,squircle(w,d,2.2),.045,.012),'wood',0x5d3526,0,.36,0);for(const i of[-1,1])g.geo(slab('ovp'+w,squircle(w*.2,d*.6,3),.36,.02),'wood',0x4e2c20,i*w*.24,0,0)};
F.duo=(g,c=0xf2e8d8,b=OAK)=>{g.cyl(.45,.06,0,.36,0,b==BLK?'gloss':'stone',b==BLK?BLK:c,.45,44);g.geo(slab('duo',ring(.44,.36,-.6,Math.PI+.6),.35,.008,28),b==BLK?'slat':'wood',b==BLK?0x55555a:b,0,0,0);g.cyl(.32,.05,.2,.26,.3,b==BLK?'gloss':'stone',b==BLK?BLK:c,.32,40);g.cyl(.3,.26,.2,0,.3,b==BLK?'slat':'wood',b==BLK?0x55555a:b,.3,40)};
F.square=(g,w,c,pouf,mat='wood')=>{g.geo(slab('sq'+w,squircle(w,w,4.5),.055,.015),mat,c,0,.38,0);if(pouf)for(const[x,z]of[[-1,-1],[1,-1],[-1,1],[1,1]])g.geo(slab('pf'+w,squircle(w*.42,w*.42,4.5),.36,.04),'fabric',pouf,x*w*.235,0,z*w*.235);else for(const i of[0,1,2,3])g.box(.04,.38,w*.36,Math.cos(i*TAU/4)*w*.16,0,Math.sin(i*TAU/4)*w*.16,'wood',c,[0,i*TAU/4+.6,0])};
// têtes de lit : arche, droite, cannelée, capitonnée, filets or, lumineuse
F.bed=(g,w,st,c,o={})=>{const L=2;g.soft(w,.3,L,0,.05,.06,c,{r:.04});g.soft(w-.02,.24,L-.03,0,.35,.06,0xf7f4ee,{r:.07,puff:.015});if(o.blue)g.soft(w+.02,.2,L-.01,0,.35,.06,o.blue,{r:.05});else g.box(w+.004,.035,L-.1,0,.46,.06,'fabric',0xd8d0c4);
 const z=-L/2-.02,hb=w+.1;
 if(st=='cannele'||st=='arche'){const n=8,k=hb/n;for(let i=0;i<n;i++){const u=(i+.5)/n*2-1,h=st=='arche'?.78+.5*Math.sqrt(1-u*u*.9):1.15;g.soft(k+.004,h,.11,-hb/2+k*(i+.5),.02,z,c,{r:.05})}}
 else if(st=='capitonne'){g.soft(hb,1.2,.11,0,.02,z,c,{r:.04});for(let i=0;i<9;i++)for(let j=0;j<4;j++)g.ball(.035,-hb/2+.1+i*(hb-.2)/8+(j%2?.04:-.04),.56+j*.17,z+.055,'fabric',shade(c,.03),[1.5,1.5,.5])}
 else if(st=='or'){g.soft(hb,1.2,.1,0,.02,z,c,{r:.03});for(const y of[.62,.78,1.02])g.box(hb-.02,.016,.01,0,y,z+.052,'metal',GOLD)}
 else if(st=='led'){g.soft(hb+.3,1.25,.12,0,.02,z,c,{r:.05});for(const i of[-1,1])g.box(.03,.85,.02,i*(hb/2+.07),.3,z+.06,'glow',0xfff0cf)}
 else if(st=='puffy'){g.geo(get('puffy',()=>{const s=new T.Shape(),q=.86;s.moveTo(-q,0);s.lineTo(-q,.7);s.quadraticCurveTo(-q,1.12,-q+.42,1.12);s.lineTo(q-.42,1.12);s.quadraticCurveTo(q,1.12,q,.7);s.lineTo(q,0);return new T.ExtrudeGeometry(s,{depth:.1,bevelThickness:.02,bevelSize:.02,bevelSegments:2})}),'fabric',c,0,.02,z-.05);
  for(const[x,y,w2,h2]of[[-.8,.55,.018,.4],[.8,.55,.018,.4],[0,1.06,.86,.018]])g.box(w2,h2,.02,x,y,z+.07,'glow',0xfff1c8);for(const i of[-1,1])g.box(.5,.018,.02,i*.62,1,z+.07,'glow',0xfff1c8,[0,0,-i*.35]);}
 else{g.soft(hb,1.12,.12,0,.02,z,c,{r:.06});g.box(.012,.9,.004,0,.15,z+.061,'paint',shade(c,-.12));}
 for(const i of[-1,1]){g.soft(w*.4,.15,.4,i*w*.23,.58,-L/2+.32,0xe4dccf,{r:.07,puff:.03,rot:[.32,0,0]});g.soft(.4,.13,.26,i*w*.2,.6,-L/2+.55,o.grey?0x55565c:0x8d8378,{r:.055,puff:.03,rot:[.5,0,0]})}
 if(o.throw)g.soft(w+.03,.02,.5,0,.585,.62,o.throw,{r:.009});F.tag(g,-hb/2+.2,.86,z+.07)};
// ---------- bazar ----------
F.cloth=(g,w,h,d,c=0x141214)=>{g.box(w,.03,d,0,h-.03,0,'fabric',c);g.geo(get('cl'+[w,d].map(v=>v.toFixed(2)),()=>{const P=[],U=[],I=[],per=2*(w+d),n=Math.round(per*9);for(let i=0;i<=n;i++){let t=i/n*per,x,z,nx=0,nz=0;if(t<w){x=-w/2+t;z=d/2;nz=1}else if(t<w+d){x=w/2;z=d/2-(t-w);nx=1}else if(t<2*w+d){x=w/2-(t-w-d);z=-d/2;nz=-1}else{x=-w/2;z=-d/2+(t-2*w-d);nx=-1}const k=.012+.02*Math.sin(i*1.9)+.012*Math.sin(i*.7);P.push(x+nx*.008,1,z+nz*.008,x+nx*(k+.02),0,z+nz*(k+.02));U.push(t,1,t,0);if(i<n){const a=i*2;I.push(a,a+1,a+2,a+2,a+1,a+3)}}
  const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(P,3));q.setAttribute('uv',new T.Float32BufferAttribute(U,2));q.setIndex(I);q.computeVertexNormals();return q}),'fabric',c,0,.02,0,0,[1,h-.03,1])};
F.pallet=(g,w,d,c)=>{for(let i=0;i<5;i++)g.box(w,.02,.12,0,.11,-d/2+.06+i*(d-.12)/4,'wood',c);for(const i of[-1,0,1])g.box(.1,.11,d,i*(w/2-.05),0,0,'wood',shade(c,-.05))};
F.pot=(g,r,h,c,mat='metal')=>{g.cyl(r,h,0,0,0,mat,c,r*.97,26);g.geo(lathe('lid',[[1.03,0],[1,.06],[.7,.2],[.25,.29],[0,.3]],26),mat=='metal'?'metal':'gloss',mat=='metal'?0xbfc3c8:0x3a3a3f,0,h,0,0,[r,r*.9,r]);g.cyl(r*.11,r*.16,0,h+r*.26,0,mat,mat=='metal'?STEEL:0x8c5a3a,r*.07,12);for(const i of[-1,1])g.geo(get('hdl',()=>new T.TorusGeometry(.3,.055,6,12,Math.PI)),mat,c,i*r*.95,h*.72,0,[Math.PI/2,0,-i*Math.PI/2],[r,r,r])};
F.couscous=(g,r)=>{g.cyl(r,r*1.1,0,0,0,'metal',STEEL,r*.82,24);g.cyl(r*1.06,r*.06,0,r*1.1,0,'metal',STEEL);g.at(0,r*1.14,0,0,g=>F.pot(g,r*.96,r*.85,STEEL))};
F.tajine=(g,r,c)=>{g.cyl(r,r*.22,0,0,0,'gloss',c,r*.7);g.geo(lathe('taj',[[.95,0],[.75,.22],[.35,.7],[.14,1.15],[.17,1.28],[0,1.36]],24),'gloss',c,0,r*.22,0,0,[r,r,r])};
F.plates=(g,r,n,c=0xf2efe9)=>{for(let i=0;i<n;i++)g.geo(lathe('plate',[[0,.0],[.6,.0],[1,.12],[1,.15],[.6,.04],[0,.03]],22),'gloss',i%3==2?0xcfd4da:c,rnd(-.01,.01),i*.016,rnd(-.01,.01),0,[r,.16,r]);g.soft(r*1.7,.012,r*1.5,0,n*.016+.016,0,0xfaf9f6,{r:.005,rot:[rnd(-.1,.1),rnd(0,3),rnd(-.1,.1)]})};
F.tray=(g,r,n)=>{for(let i=0;i<n;i++)g.geo(lathe('tray',[[0,0],[.72,0],[1,.2],[1.03,.2],[.74,-.03],[0,-.03]],32),'wood',i%2?0xb55f2c:0xc8713a,0,.02+i*.03,0,0,[r,.4,r])};
F.bowl=(g,r)=>g.geo(lathe('bowl',[[0,0],[.5,.0],[.9,.4],[1,.62],[1.07,.64],[1,.6],[.86,.36],[.46,.03],[0,.03]],28),'metal',STEEL,0,0,0,0,[r,r*.9,r]);
const PL=[0x284a8f,0x8d1c2b,0xf0ead9,0xd9c7a4,0x5b5f69,0x7fa7d6,0xc9a28e,0x2d3650,0xb9bec8,0xe9dfd0,0xa8472f,0x33405e];
F.plaids=(g,w,d,n,c,band)=>{let y=0;for(let i=0;i<n;i++){const h=rnd(.09,.13);g.soft(w*rnd(.92,1),h,d*rnd(.92,1),rnd(-.015,.015),y,rnd(-.015,.015),Array.isArray(c)?pick(c):shade(c,rnd(-.03,.03)),{r:.045,puff:.012});if(band)g.box(.09,h+.012,d+.02,0,y-.002,0,'fabric',0x1a1a1c);y+=h-.008}return y};
F.PL=PL;
F.shelf=(g,w,d,h,ys,c=0xf0ede6,back=1)=>{if(back)g.box(w,h,.03,0,0,-d/2,'paint',c);const n=Math.max(1,Math.round(w/1.25));for(let i=0;i<=n;i++)g.box(.035,h,.06,-w/2+i*w/n,0,-d/2+.03,'paint',shade(c,-.1));for(const y of ys)g.box(w,.03,d,0,y,0,'paint',c)};
F.stack=(g,cell,w,h,d,nx,ny,nz=1,j=.012)=>{for(let a=0;a<nx;a++)for(let c=0;c<nz;c++)for(let b=0;b<ny;b++)g.pack(cell,w-.006,h-.004,d-.006,(a-(nx-1)/2)*w+rnd(-j,j),b*h,(c-(nz-1)/2)*d+rnd(-j,j),rnd(-j,j)*2)};
// tapis roulé appuyé contre un mur situé en -z
F.roll=(g,x,z,h,a,c,o={})=>g.at(x,0,z,o.ry||0,g=>{const r=o.r||.085,s=Math.sin(a),k=Math.cos(a),side=o.side||0;g.geo(c<8?Kit.rugGeo(c,1):slab('rollc',squircle(2,2,2),1,.001),c<8?'rugp':'fabric',c<8?0xffffff:c,side*h*.2,c<8?h/2*k+.02:.02,-h/2*s*(c<8?1:0),[-a,0,-side*.4],[r,h,r])});
F.rolls=(g,w,n,o={})=>{for(let i=0;i<n;i++){const h=rnd(1.5,2.1),a=rnd(.13,.27);F.roll(g,-w/2+(i+.5)*w/n+rnd(-.04,.04),h*Math.sin(a)+.14,h,a,pick(o.c||[0,1,2,3,4,4,3,2,1]),{r:rnd(.07,.11),side:rnd(-.2,.2)})}};
F.pouf=(g,x,y,z,c)=>g.geo(slab('pouf',squircle(.42,.42,2),.42,.04),'fabric',c,x,y,z);
F.rack=(g,w,bays,cells)=>{const d=.95,h=2.3,W=0xf6f5f3,k=w/bays;for(let i=0;i<=bays;i++)for(const z of[-1,1])g.box(.11,h,.11,-w/2+i*k,0,z*(d/2-.05),'gloss',W);for(const z of[-1,1])g.box(w+.11,.22,.1,0,h,z*(d/2-.05),'gloss',W);for(const x of[-1,1])g.box(.1,.22,d,x*w/2,h,0,'gloss',W);g.box(w,.04,d,0,h+.18,0,'paint',W);
 for(let i=0;i<bays;i++){const x=-w/2+(i+.5)*k;for(let q=0;q<9;q++)g.geo(Kit.rugGeo((q+i*3)%8),'rugp',0xffffff,x-k*.42+q*k*.105,1.22,0,0,[.012,1.95,d*.8]);const c=cells[i];g.geo(Kit.rugGeo(c),'rugp',0xffffff,x+(i%2?.12:.0)*k,1.22,d/2-.12,0,[k*(i%2?.66:.86),1.96,.02])}};
F.armchair=(g,c)=>{for(const[x,z]of[[-.28,.28],[.28,.28],[-.26,-.28],[.26,-.28]])g.cyl(.02,.2,x,0,z,'metal',GOLD,.012,8);g.soft(.72,.2,.7,0,.18,0,c,{r:.07});g.soft(.5,.14,.54,0,.36,.06,shade(c,.02),{r:.05,puff:.02});g.soft(.7,.8,.16,0,.3,-.3,c,{r:.075,rot:[-.12,0,0]});for(const i of[-1,1])g.soft(.12,.36,.6,i*.31,.3,0,c,{r:.055})};
F.car=(g,c)=>{g.soft(1.78,.62,4.2,0,.28,0,c,{r:.24,mat:'gloss'});g.soft(1.5,.62,2.2,0,.82,-.15,0x1a2027,{r:.26,mat:'gloss'});g.soft(1.4,.06,1.5,0,1.41,-.15,c,{r:.028,mat:'gloss'});for(const x of[-.82,.82])for(const z of[-1.3,1.3]){g.cyl(.32,.22,x,.21,z,'paint',0x16171a,.32,22,[0,0,TAU/4]);g.cyl(.19,.23,x,.205,z,'metal',0xb4b7bb,.19,14,[0,0,TAU/4])}for(const x of[-.62,.62]){g.box(.34,.12,.04,x,.62,2.08,'gloss',0xeef2f5);g.box(.3,.12,.04,x,.66,-2.08,'gloss',0xa3161c)}};
F.palm=(g,s=1,pot=GOLD)=>{g.geo(lathe('pot',[[0,0],[.6,0],[.95,.5],[.9,1],[.75,1.05],[.75,.95],[0,.9]]),'metal',pot,0,0,0,0,[.34*s,.55*s,.34*s]);for(let i=0;i<5;i++)g.cyl(.022*s,(.75+i*.09)*s,Math.cos(i*1.3)*.05*s,.45*s,Math.sin(i*1.3)*.05*s,'wood',0x5a4630,.032*s,7,[Math.sin(i*1.3)*.1,0,-Math.cos(i*1.3)*.1]);
 // palmes plumeuses : nervure courbe et folioles
 const fo=slab('foliole',q=>{q.moveTo(0,0);q.quadraticCurveTo(.07,.5,0,1);q.quadraticCurveTo(-.07,.5,0,0)},.004,.0005,3);for(let i=0;i<15;i++)g.at(0,(1.15+(i%5)*.09)*s,0,i*2.4,g=>{let y=0,z=0,t=.25+(i%4)*.17;const c=i%3?0x2c5c33:0x47803f;for(let k=0;k<9;k++){const L=.1*s;g.cyl(.006*s,L,0,y+Math.cos(t)*L/2-L/2,z+Math.sin(t)*L/2,'paint',0x4c6b35,.007*s,4,[t,0,0]);y+=Math.cos(t)*L;z+=Math.sin(t)*L;const w=(.3-.022*Math.abs(k-3.5))*s;if(k)for(const q of[-1,1])g.geo(fo,'paint',c,0,y,z,[t*.75+.25,0,-q*1.02],[s*.75,w,s]);t+=.13}g.geo(fo,'paint',c,0,y,z,[t,0,0],[s*.75,.2*s,s])})};
// petite moto et quad électriques pour enfants
F.moto=(g,c,o={})=>{const B=0x17181b,h=o.h||.5;for(const z of[-.34,.36]){g.cyl(.17,.09,0,.125,z,'paint',B,.17,22,[0,0,TAU/4]);g.cyl(.1,.095,0,.1225,z,'metal',o.r||0x6c7076,.1,12,[0,0,TAU/4]);g.box(.1,.03,.26,0,.33,z*1.02,'gloss',o.f||c,[z>0?-.25:.25,0,0])}
 g.box(.12,.16,.3,0,.2,0,'metal',0x3a3c41);g.soft(.17,.15,.3,0,.4,.1,c,{r:.06,mat:'gloss'});g.soft(.16,.07,.34,0,.4,-.2,B,{r:.03});for(const x of[-.06,.06])g.cyl(.014,h,x,.2,.32-.02,'metal',0x2a2b30,.014,8,[-.32,0,0]);g.cyl(.012,.46,0,.2+h-.23,.2,'metal',B,.012,8,[0,0,TAU/4]);for(const x of[-.2,.2])g.cyl(.018,.1,x,.2+h-.05,.2,'paint',B,.018,8,[0,0,TAU/4]);g.ball(.06,0,.52,.34,'gloss',0xdfe4e8,[1,1,.7])};
F.quad=(g,c)=>{for(const x of[-.3,.3])for(const z of[-.36,.38]){g.cyl(.2,.16,x,.12,z,'paint',0x17181b,.2,20,[0,0,TAU/4]);g.cyl(.1,.17,x,.115,z,'gloss',c,.1,12,[0,0,TAU/4])}g.soft(.3,.16,.8,0,.3,0,0xf1f1f3,{r:.06,mat:'gloss'});g.soft(.62,.07,.3,0,.42,.34,c,{r:.03,mat:'gloss'});g.soft(.62,.07,.3,0,.42,-.32,c,{r:.03,mat:'gloss'});g.soft(.22,.08,.4,0,.46,-.08,0x17181b,{r:.035});g.cyl(.013,.32,0,.46,.22,'metal',0x17181b,.013,8,[-.3,0,0]);g.cyl(.014,.56,0,.5,.17,'metal',0x17181b,.014,8,[0,0,TAU/4])};
// suspensions dépareillées de la grande salle
F.susp=(g,k,L)=>{g.cyl(.006,L,0,-L,0,'paint',0x17181b,.006,5);g.at(0,-L,0,0,g=>{if(k==0){g.cyl(.02,.5,0,-.5,0,'metal',0xc9ccd0,.02,8);for(let i=0;i<5;i++){const a=i/5*TAU,x=Math.cos(a)*.42,z=Math.sin(a)*.42;g.cyl(.012,.46,x/2,-.5,z/2,'metal',0xc9ccd0,.012,6,[z*2.6,0,-x*2.6]);g.ball(.13,x,-.62,z,'metal',0x8d9197)}}
 if(k==1||k==2){const c=k==1?0x5a4632:0xc99a4b;g.cyl(.03,.6,0,-.62,0,'metal',c,.06,12);g.ball(.1,0,-.6,0,k==2?'glow':'metal',k==2?0xf6c25a:c,[1,.6,1]);for(let i=0;i<8;i++){const a=i/8*TAU,x=Math.cos(a)*.42,z=Math.sin(a)*.42;g.cyl(.013,.44,x/2,-.74,z/2,'metal',c,.013,6,[z*3.4,0,-x*3.4]);g.cyl(.05,.07,x,-.5,z,k==2?'glow':'metal',k==2?0xffe1a0:0xd9c9a8,.025,12);if(k==1)for(const q of[.62,.74])g.ball(.025,x*.9,-q,z*.9,'gloss',0xd9b98a)}}
 if(k==3){g.box(.95,.05,.07,0,-.1,0,'gloss',0x17181b);for(let i=0;i<22;i++)for(const s of[-1,1])g.box(.012,.3,.012,-.46+i*.0438,-.22,s*.06,'metal',0xe3e6e9,[s*.35,0,0])}
 if(k==4){g.cyl(.16,.05,0,-.05,0,'paint',0x17181b,.16,24);g.cyl(.11,.01,0,-.06,0,'glow',0xffffff,.11,24)}
 if(k==5){g.box(.9,.04,.16,0,-.04,0,'metal',GOLD);for(let i=0;i<15;i++)for(const s of[-1,1])g.cyl(.024,.22,-.42+i*.06,-.22,s*.07,'gloss',0x17181b,.024,8);for(let i=0;i<9;i++)g.ball(.028,-.36+i*.09,-.26,0,'glow',0xfff0cc)}})};
// présentoir blanc à niches, chaises exposées ; w de large, dos en -z
F.niches=(g,w,n,ch)=>{const H=2.45,d=.6,W=0xf6f5f3,k=w/n;g.box(w,H,.05,0,0,-d/2+.025,'paint',W);for(let i=0;i<=n;i++)g.box(.1,H,d,-w/2+i*k,0,0,'paint',W);for(const[y,h]of[[0,.08],[1.17,.1],[H-.22,.22]])g.box(w+.1,h,d,0,y,0,'paint',W);
 for(let i=0;i<n;i++)for(const y of[.08,1.27]){const m=k>1.05?2:1;for(let q=0;q<m;q++){const c=ch[(i*2+q+(y>1?3:0))%ch.length];g.at(-w/2+(i+.5)*k+(q-(m-1)/2)*.56,y,.05,rnd(-.45,.45),g=>F.chair(g,c[0],c[1]))}}};
F.lustre=(g)=>{g.cyl(.5,.03,0,-.03,0,'metal',GOLD,.5,36);const P=[[0,1.45],[-.2,1.1],[.2,1.1],[0,1.05],[-.34,.8],[.34,.8],[.1,.78],[-.14,.75],[.02,.62]];P.forEach(([x,y],i)=>{const z=[0,.14,-.12,.2,-.08,.1,-.28,.26,-.02][i];g.cyl(.005,y,x,-y,z,'metal',GOLD,.005,6);g.cyl(.022,.16,x,-y-.05,z,'metal',GOLD,.022,10);g.ball(.12,x,-y-.14,z,'amber',0xe9a94e,[1,.85,1]);g.ball(.045,x,-y-.14,z,'glow',0xffe3a6)})};
F.spiral=g=>{const n=15,H=2.85;g.cyl(.07,H+1,0,0,0,'metal',0x2a2b30,.07,16);g.cyl(.3,.02,0,0,0,'paint',BLK);const R=.92;const step=get('step',()=>{const s=new T.Shape();s.moveTo(.06,-.05);s.lineTo(R,-.2);s.absarc(0,0,R,-.21,.21,false);s.lineTo(.06,.05);const q=new T.ExtrudeGeometry(s,{depth:.04,bevelEnabled:false});q.rotateX(-Math.PI/2);return q});
 const pts=[],A=i=>-.3+i/n*TAU*.95;for(let i=0;i<n;i++){const a=A(i),y=(i+1)*H/(n+.5)-.04;g.geo(step,'paint',0x24252a,0,y,0,[0,a,0]);g.cyl(.011,.9,Math.cos(a)*R*.97,y+.04,-Math.sin(a)*R*.97,'metal',0x2a2b30,.011,6);pts.push(new T.Vector3(Math.cos(a)*R*.97,y+.95,-Math.sin(a)*R*.97))}
 g.geo(get('rail',()=>new T.TubeGeometry(new T.CatmullRomCurve3(pts),80,.02,8)),'metal',0x2a2b30,0,0,0)};
return F})();
