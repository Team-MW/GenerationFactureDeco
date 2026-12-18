// Les trois salles, en mètres. x vers la droite (est), z vers le fond (sud). Façade vitrée au nord.
// Salle 2 : positions relevées sur le plan dessiné (50 px = 1 m). Salles 1 et 3 : estimées d'après les photos.
var Salles=(()=>{
const WA=0x6a3d2b,{Item,rnd,pick,TAU,M,sign,arches,pic,T,feet,slab,squircle}=Kit,F=Meubles,PI=Math.PI;
const N=-10.44,S1={x0:-29.5,x1:-12,z0:N,z1:5.2},S2={x0:-7.94,x1:7.94,z0:N,z1:10.44},S3={x0:-26.4,x1:0,z0:10.44,z1:21.04},EN={x0:-12,x1:-7.94,z0:N,z1:-4.7};
// espace sous la mezzanine, entre le passage vers la salle 3 et l'escalier
const ME={x0:-11.9,x1:-6.8,z0:1.3,z1:10.44},MH=5.2;
const R4={x0:-27.4,x1:-14.5,z0:5.2,z1:10.44},AL={x0:-14.4,x1:-12.1,z0:5.2,z1:7.9};
const rooms=[{id:1,n:'Bazar',c:[-20.7,-3.2],b:S1},{id:2,n:'Canapés et salle à manger',c:[-2,0],b:{x0:-12,x1:7.94,z0:N,z1:10.44}},{id:3,n:'Literie et canapés',c:[-13,15.9],b:S3},{id:4,n:'Tapis',c:[-20.5,7.8],b:R4}];
const items=[],decor=[],caps=[];
const add=(ref,room,cat,name,x,z,ry,fn,o={})=>{const it=new Item(ref);it.at(x,0,z,ry,fn);Object.assign(it,{room,cat,name,photo:o.photo||[],note:o.note||''});items.push(it);return it};
const obj=(n,room,name,fn)=>add('X'+n,room,'x',name,0,0,0,fn);
const deco=(o,fn)=>{const it=new Item('',o);fn(it);decor.push(it);return it};

// ======================= murs =======================
function murs(){const g=new Item('',{});decor.push(g);
 const wall=(x0,z0,x1,z1,y0=0,y1=3.4,mat='wPaint',c=0xf4f1ec)=>{g.box(x1-x0,y1-y0,z1-z0,(x0+x1)/2,y0,(z0+z1)/2,mat,c);if(y0<1.2&&y1>1.2)caps.push([x0,z0,x1,z1,mat=='wFrame'?1:0])};
 const t=.1;
 // façade vitrée de la salle 1 : 4 travées
 const bay=(x0,x1,H,top,door,mc=0x18181a)=>{const z=N;for(const x of[x0,x1])wall(x-.08,z-.1,x+.08,z+.1,0,H,'wFrame',0x18181a);const n=4,w=(x1-x0)/n;
  for(let i=1;i<n;i++)if(!door||i!=2)wall(x0+i*w-.03,z-.05,x0+i*w+.03,z+.05,0,top,'wFrame',mc);for(const y of top>4?[0,2.85,4,top-.05]:[0,top-.5,top-.05])g.box(x1-x0,.06,.1,(x0+x1)/2,y,z,'wFrame',mc);if(door)g.box(w*2,.06,.12,(x0+x1)/2,2.02,z,'wFrame',0x18181a);
  if(door){for(const k of[.5,3.5])g.box(w,top,.02,x0+k*w,0,z,'wGlass',0xa9cfe6);g.box(w*2,.3,.02,(x0+x1)/2,2.05,z,'wGlass',0xa9cfe6)}else g.box(x1-x0,top,.02,(x0+x1)/2,0,z,'wGlass',0xa9cfe6)};
 const bw=(S1.x1-S1.x0)/4;for(let i=0;i<4;i++){const a=S1.x0+i*bw,b=a+bw;bay(a,b,3.4,2.35,i==2);wall(a,N-.1,b,N+.1,2.35,3.4,'wSlat',0x5b3a2c);g.box(bw-1.1,.8,.03,(a+b)/2,2.5,N+.115,'wMarble',0xffffff);for(const s of[-1,1])g.box(.03,1,.03,(a+b)/2+s*(bw/2-.45),2.4,N+.13,'wGlow',0xffe9a8)}
 wall(S1.x0-t,N,S1.x0+t,S1.z1,0,2,'wPaint',0x2d2522);wall(S1.x0-t,N,S1.x0+t,S1.z1,2,3.4,'wSlat',0x5b3a2c);
 for(const z of[-6.4,-1])
 {g.box(.03,.62,3.8,S1.x0+.12,2.05,z,'wMarble',0xffffff);g.box(.03,.03,3.9,S1.x0+.14,2.69,z,'wGlow',0xffe9a8);for(const s of[-1,1])g.box(.03,.65,.03,S1.x0+.14,2.05,z+s*1.95,'wGlow',0xffe9a8);g.box(.03,.7,.03,S1.x0+.14,2.7,z+.9,'wGlow',0xffe9a8)}
 const B=S1.z1,bk=(a,b,y0=0,y1=3.4)=>wall(a,B-t,b,B+t,y0,y1,'wPaint',0xe3dccf);bk(-28.15,-18.9);bk(-17.5,-14.4);bk(-12.2,-12);bk(-29.5,-28.15,2.9);bk(-18.9,-17.5,2.15);bk(-14.4,-12.2,2.35);
 const f=B-t-.02,dz=(x0,x1,y0,y1,m,c=0xffffff)=>g.box(x1-x0,y1-y0,.04,(x0+x1)/2,y0,f,m,c);dz(-28.3,-27.9,0,2.9,'wMarble');dz(-21.9,-18.95,0,3.05,'wMarble');dz(-17.45,-16.75,0,2.1,'wMarb');dz(-17.45,-16.75,2.1,3.1,'wSlat',0x5b3a2c);dz(-18.9,-17.5,2.75,3.4,'wSlat',0x5b3a2c);dz(-16.75,-15.2,0,3.1,'wMarble');dz(-15.9,-15.5,0,3.1,'wSlat',0x6b4432);dz(-15.2,-14.45,0,3.4,'wMarble');dz(-14.4,-12.2,2.9,3.4,'wMarble');
 g.box(6.8,.36,.26,-15.5,3.04,f-.1,'wLeaf',0xffffff);g.box(.8,1.1,.2,-14.75,2.2,f-.08,'wLeaf',0xffffff);g.box(2.5,.4,.26,-13.3,2.3,f-.1,'wLeaf',0xffffff);
 for(const x of[-18.7,-18.3,-17.9])g.box(.025,.6,.02,x,2.78,f-.04,'wGlow',0xffe9a8);
 // cage d'escalier
 wall(-29.6,B,-29.4,9.2,0,3.4,'wSlat',0x6b4432);wall(-28.15,B+t,-27.95,9.2,0,3.4,'wSlat',0x3a2a22);wall(-29.4,9.1,-28.15,9.25,0,3.4,'wPaint',0x1f2a44);
 // salle des tapis : murs en marbre blanc
 wall(R4.x0-t,B,R4.x0+t,R4.z1,0,2.6,'wMarb',0xffffff);wall(R4.x1-t,B+t,R4.x1,R4.z1,0,2.6,'wMarb',0xffffff);g.box(8.5,2.6,.03,-23.15,0,B+t+.02,'wMarb',0xffffff);g.box(2.9,2.6,.03,-16.05,0,B+t+.02,'wMarb',0xffffff);g.box(2.9,2.6,.03,-25.95,0,R4.z1-t-.02,'wMarb',0xffffff);g.box(8.4,2.6,.03,-18.7,0,R4.z1-t-.02,'wMarb',0xffffff);wall(-17.4,B+t,-16.6,6.2,0,2.6,'wMarb',0xffffff);
 for(const x of[-24.6,-22.8])g.box(.2,2.3,.5,x,0,R4.z1-.05,'wSlat',0x3a3b40);g.box(2,.12,.6,-23.7,2.25,R4.z1-.05,'wSlat',0x9d958a);
 // niche en marbre noir
 wall(AL.x0-.04,B+t,AL.x0+.06,AL.z1,0,2.35,'wMarble',0xffffff);wall(AL.x1-.06,B+t,AL.x1+.1,AL.z1,0,2.35,'wMarble',0xffffff);wall(AL.x0,AL.z1-.06,AL.x1,AL.z1+.1,0,2.35,'wMarble',0xffffff);
 // mur de la porte « Canapé & salle à manger »
 const d0=-8.05,d1=-6.25;wall(-12.1,N,-11.9,d0);wall(-12.1,d1,-11.9,S1.z1);wall(-12.1,d0,-11.9,d1,2.25,3.4);
 const wx=-12.125;g.box(.04,3.4,d0-N,wx,0,(N+d0)/2,'wSlat',0x5b3a2c);g.box(.04,3.4,S1.z1-d1,wx,0,(d1+S1.z1)/2,'wSlat',0x5b3a2c);g.box(.04,1.15,d1-d0,wx,2.25,(d0+d1)/2,'wSlat',0x5b3a2c);
 g.box(.03,.72,4.6,wx-.035,2.2,-7.9,'wMarble',0xffffff);const L=(z0,z1,y0,y1)=>g.box(.03,y1-y0,z1-z0,wx-.06,y0,(z0+z1)/2,'wGlow',0xffe9a8);
 L(-10.2,-5.6,2.93,2.96);L(-10.2,-10.17,2.2,2.96);L(-5.63,-5.6,1.9,2.96);L(d0-.04,d0,0,2.28);L(d1,d1+.04,0,2.28);L(d0,d1,2.26,2.29);L(-8.6,-8.57,2.96,3.4);L(-6.4,-6.37,2.96,3.4);
 g.box(.03,.62,5.4,wx-.035,2.2,-1.2,'wMarble',0xffffff);L(-3.95,1.55,2.84,2.87);L(-3.95,-3.92,2.2,2.87);L(1.52,1.55,2.2,2.87);L(-1.8,-1.77,2.87,3.4);
 // entrée basse et salle 2
 wall(-12,N-t,S2.x0,N+t,0,MH);wall(-12,EN.z1-t,-7.1,EN.z1+t,0,2.65);
 const gx=(S2.x1-S2.x0)/4;for(let i=0;i<4;i++)bay(S2.x0+i*gx,S2.x0+(i+1)*gx,MH,MH-.1,0,0xb9bdc0);
 // vitrine le long d'un axe : côté route, et au fond de la salle 2
 const vitre=(a,b,fixe,axe,ext)=>{const X=(u,w,v,e)=>axe=='z'?[fixe+v-w/2,u-e/2,fixe+v+w/2,u+e/2]:[u-e/2,fixe+v-w/2,u+e/2,fixe+v+w/2],bx=(u,w,v,e,y,h,m,c)=>{const q=X(u,w,v,e);g.box(q[2]-q[0],h,q[3]-q[1],(q[0]+q[2])/2,y,(q[1]+q[3])/2,m,c)};
  for(const u of[a,b]){wall(...X(u,.2,0,.18),0,MH,'wFrame',0x2b3038);bx(u,.06,ext*.12,.22,0,MH,'wFrame',0xc9ccce)}for(let k=1;k<3;k++)wall(...X(a+(b-a)*k/3,.13,0,.08),0,MH-.1,'wFrame',0xb9bdc0);for(const y of[0,4,MH-.1])bx((a+b)/2,.14,0,b-a,y,.07,'wFrame',0xb9bdc0);bx((a+b)/2,.16,0,b-a,2.78,.2,'wFrame',0x2b3038);bx((a+b)/2,.02,0,b-a,0,MH-.1,'wGlass',0xa9cfe6)};
 const gz=(S2.z1-N)/3;for(let i=0;i<3;i++)vitre(N+i*gz,N+(i+1)*gz,S2.x1,'z',1);
 const o0=-6.2,o1=-1.46,gs=(S2.x1-o1)/2;for(let i=0;i<2;i++)vitre(o1+i*gs,o1+(i+1)*gs,S2.z1,'x',1);
 // mur ouest, au-dessus du bazar et derrière la mezzanine
 wall(-12.1,N,-11.9,S1.z1,3.4,MH);wall(-12.1,S1.z1,-11.9,S2.z1,0,MH);
 // bloc fermé entre l'entrée et l'espace sous la mezzanine
 wall(ME.x0,ME.z0-.2,-7.1,ME.z0,0,2.7);wall(-7.3,EN.z1,-7.1,ME.z0,0,2.7);
 // passage vers la salle 3
 const p0=-24.5,p1=-22.9,zt=[S2.z1-t,S2.z1+t];wall(S3.x0,zt[0],p0,zt[1],0,2.95);wall(p1,zt[0],-11.9,zt[1],0,2.95);wall(p0,zt[0],p1,zt[1],2.25,2.95);wall(-12.1,zt[0],o0,zt[1],0,MH);wall(o0,zt[0],o1,zt[1],2.75,MH);
 // montant blanc Decoshop entre le passage et la mezzanine
 wall(-6.75,8.9,-6.55,S2.z1,0,2.7);
 wall(S3.x0-t,S3.z0,S3.x0+t,S3.z1,0,2.95,'wPaint',0xefe4c9);wall(S3.x0,S3.z1-t,S3.x1,S3.z1+t,0,2.95,'wPaint',0xefe4c9);
 wall(S3.x1-t,S3.z0,S3.x1+t,11.3);wall(S3.x1-t,13.3,S3.x1+t,S3.z1);wall(S3.x1-t,11.3,S3.x1+t,13.3,2.3,2.95);
 for(const z of[11.3,12.3,13.3])wall(S3.x1-.06,z-.05,S3.x1+.06,z+.05,0,2.3,'wFrame',0x2a3138);g.box(.02,2.3,2,S3.x1,0,12.3,'wGlass',0xa9cfe6);
 for(const x of[-5.6,-10.9])wall(x-.22,16.55,x+.22,16.99,0,2.95,'wPaint',0xffffff);
 // panneaux noirs repliés à gauche du passage, cloison Decoshop à droite
 for(let i=0;i<7;i++)g.box(.05,2.5,.62,-1.7-i*.07,0,10.85,'slat',0x3a3c44,[0,i%2?.14:-.14,0]);
 // panneaux signalétiques et tableaux
 g.extra=[];const P=(fn,tw,th,w,h,x,y,z,ry)=>g.extra.push([pic(fn,tw,th),w,h,x,y,z,ry]);
 P(sign('CANAPÉ &','SALLE À MANGER'),1024,256,2.3,.58,wx-.085,2.58,(d0+d1)/2,-PI/2);P(sign('TAPIS &','BAZAR'),1024,420,1.42,.58,-18.2,2.44,S1.z1-.17,PI);P(sign('BAZAR'),1024,256,2.3,.58,-3.83,3.28,S2.z1-.12,PI);
 P(arches(5),384,512,.92,1.25,-3.85,4.4,S2.z1-.12,PI);P(arches(4),384,512,.92,1.25,-4.88,4.4,S2.z1-.13,PI);P(arches(2),384,512,.92,1.25,-5.92,4.4,S2.z1-.12,PI);P(arches(3),384,512,.92,.95,-5.92,3.2,S2.z1-.12,PI);P(arches(6),384,512,.84,1.15,-1.98,3.4,S2.z1-.12,PI);
 P(arches(1),640,400,1.6,.95,-10.9,1.9,N+.14,0);P(arches(1),640,400,1.3,.8,-9.1,1.85,N+.14,0);P(arches(2),400,400,1.05,1.05,-8.2,1.6,EN.z1-.14,PI);P(arches(0),512,640,1.15,1.35,-9.6,1.65,EN.z1-.14,PI);
 return g}

// ======================= salle 1 : bazar =======================
function bazar(){
 add('B1',1,'r','Ustensiles et cuisine',-29.13,-3.4,PI/2,g=>{F.shelf(g,11.6,.5,2.05,[.12,.5,.88,1.26,1.64],0xefece5);
  for(let k=0;k<5;k++){const y=.15+k*.38;let x=-5.7;while(x<5.6){const w=rnd(.18,.36),h=rnd(.18,.32);const t=rnd();if(k==0&&t<.5)g.at(x+w/2,y,0,0,g=>F.pot(g,.14,.13,0x24242a,'gloss'));else if(t<.16)g.at(x+w/2,y,.02,0,g=>F.pot(g,.1,.1,0x9fa3a9));else{const c=pick([0,4,7,12,12,13,13,15]);g.pack(c,w,h,.32,x+w/2,y,.02);if(h<.2&&k<4&&rnd()<.5)g.pack(c,w,.12,.3,x+w/2,y+h,.02)}x+=w+.02}}});
 add('B2',1,'r','Micro-ondes et électroménager',-27.9,-9.85,0,g=>{g.at(-.75,0,0,0,g=>F.stack(g,2,.52,.32,.4,1,5));g.at(-.2,0,0,0,g=>F.stack(g,3,.54,.32,.4,1,4));g.at(-.2,1.28,0,0,g=>F.stack(g,2,.54,.32,.4,1,1));g.at(.55,0,0,0,g=>F.stack(g,1,.4,.29,.38,2,5));g.at(1.2,0,0,0,g=>F.stack(g,15,.46,.31,.4,1,4));g.at(.1,0,.5,0,g=>F.stack(g,1,.42,.3,.36,2,2))});
 add('B3',1,'r','Lots de papier',-24.75,-9.8,0,g=>{g.at(-.75,0,0,0,g=>{F.pallet(g,1.5,.8,0xb14a36);g.at(0,.14,0,0,g=>F.stack(g,8,.36,.21,.4,4,8,2))});g.at(.85,0,0,0,g=>{F.pallet(g,1.3,.8,0x3c5f94);g.at(0,.14,0,0,g=>F.stack(g,9,.32,.22,.4,4,7,2,.03))})});
 add('B4',1,'r',"Produits d'entretien",-21.95,-9.8,0,g=>{g.at(-.55,0,0,0,g=>{F.pallet(g,1.3,.75,0xb14a36);g.at(0,.14,0,0,g=>{g.box(1.24,.4,.7,0,0,0,'paint',0xf1eeea);g.at(0,.4,0,0,g=>F.stack(g,10,.42,.36,.35,3,3,2))})});g.at(.65,0,0,0,g=>{F.pallet(g,1,.75,0xb14a36);g.at(0,.14,0,0,g=>{g.box(.94,.42,.7,0,0,0,'paint',0xb98a5b);g.at(0,.42,0,0,g=>F.stack(g,11,.47,.37,.35,2,3,2))})})});
 // îlot 1 : cocottes sur palettes
 add('B5',1,'r','Cocottes et marmites',-26.9,-2.9,0,g=>{for(let i=0;i<6;i++)g.at(0,0,-2.95+i*1.08,0,g=>F.pallet(g,1.3,1.1,i%3?0xa98558:0xa63a2c));
  for(let i=0;i<11;i++){const z=-3.2+i*.6,top=[];for(const s of[-1,1]){const c=i>6?(s<0?0:i%2?0:13):s<0?pick([0,0,13,7]):pick([1,0,0,13]),n=i>8?3:pick([2,3,3]),h=.3;g.at(s*.33,.13,z,0,g=>F.stack(g,c,.62,h,.57,1,n));top.push(.13+n*h)}
   for(const[k,s]of[[0,-1],[1,1]]){const y=top[k];if(i>7)g.at(s*.33,y,z,rnd(0,3),g=>i==9&&s>0?F.couscous(g,.19):F.pot(g,.25,.22,0x9fa3a9));else if((i+k)%3==0)g.at(s*.33,y,z,rnd(0,3),g=>{F.pot(g,.23,.14,0x26262b,'gloss');g.at(0,.2,0,.5,g=>F.pot(g,.2,.13,0x26262b,'gloss'));if(i%2)g.at(0,.38,0,1,g=>F.pot(g,.17,.12,0x26262b,'gloss'))});else if((i+k)%3==1)g.at(s*.33,y,z,0,g=>i<5?F.tajine(g,.2,pick([0x1f2026,0x8e3b24,0x1f2026])):F.couscous(g,.17));else g.pack(pick([0,13]),.4,.26,.4,s*.33,y,z)}}
  F.tag(g,.34,1.35,3.15,0)});
 // îlot 2 : table nappée
 const nap=(g,w,d,h=.74)=>{F.cloth(g,w,h,d);for(let i=0;i<Math.floor(d/1.2);i++)g.at(0,0,-d/2+.6+i*1.2,0,g=>F.pallet(g,w-.1,1.1,0x2f5f8f))};
 add('B6',1,'r','Plateaux en bois, saladiers, verrerie',-24.3,-3.2,0,g=>{nap(g,1.1,6.1);const y=.745;for(let i=0;i<3;i++)g.at(-.22+i*.06,y,2.65-i*.58,0,g=>F.tray(g,.29-i*.02,4-i));
  g.box(.5,.03,.36,.27,y,2.5,'gloss',0x17171a);for(const[a,b,w,d]of[[0,.18,.5,.02],[0,-.18,.5,.02],[.25,0,.02,.36],[-.25,0,.02,.36]])g.box(w,.2,d,.27+a,y,2.5+b,'gloss',0x17171a);for(let i=0;i<14;i++)g.box(.03,.02,.2,.1+rnd(0,.34),y+.08+rnd(0,.08),2.5+rnd(-.06,.06),'metal',0x9fa3a9,[0,rnd(-1,1),rnd(-.4,.4)]);
  for(let i=0;i<3;i++)g.cyl(.2,.02,.28,y+i*.03,1.9,'gloss',0x202126);for(const[x,z]of[[-.15,.75],[.25,1.05],[-.2,.25]])g.at(x,y,z,0,g=>{F.bowl(g,.26);F.bowl(g.o?g:g,.2)});
  for(let i=0;i<6;i++){const c=i%2?0xe2b03a:0xd9541f,z=-.2-(i>>1)*.42,x=i%2?.25:-.25,n=pick([3,4,5]);for(let k=0;k<n;k++)g.box(.4,.065,.36,x,y+k*.07,z,'paint',c);for(let k=0;k<6;k++)g.cyl(.045,.06,x-.13+(k%3)*.13,y+n*.07,z-.08+(k>>1>1?1:k%2)*.16,'glass',0xffffff)}
  for(let i=0;i<10;i++)g.at(-.3+(i%3)*.3,y,-1.55-Math.floor(i/3)*.4,rnd(0,3),g=>F.plates(g,.15,5,0xd8dce2))});
 add('B7',1,'r','Vaisselle et services de table',-21.9,-3.1,0,g=>{nap(g,1.2,5.3);const y=.745;for(let i=0;i<24;i++)g.at(-.42+(i%4)*.28,y,-2.45+Math.floor(i/4)*.46,rnd(0,3),g=>F.plates(g,.145,4+i%5));
  g.at(-.25,y,.75,0,g=>F.stack(g,0,.4,.3,.36,1,2));g.at(.28,y,.8,0,g=>F.stack(g,5,.5,.24,.4,1,3));g.at(-.2,y,1.45,0,g=>F.stack(g,5,.5,.2,.4,1,3));for(let i=0;i<4;i++)g.at(.3,y,1.25+i*.28,0,g=>F.plates(g,.14,6));
  g.at(.05,0,2.95,0,g=>{F.stack(g,4,.42,.2,.42,3,5);for(let i=0;i<3;i++)g.at(-.42+i*.42,1,0,0,g=>{g.box(.38,.03,.38,0,0,0,'paint',0xfafafa);F.plates(g,.13,4)})});g.cyl(.22,.6,-.85,0,2.9,'fabric',0xf0ebdf,.22,30)});
 add('B8',1,'r','Tapis et jetés',-18.6,-5.1,0,g=>{nap(g,1.7,2.4);let y=.745;for(const x of[-.45,.4]){let h=y;for(let i=0;i<6;i++){g.soft(.8,.045,2.1,x+rnd(-.02,.02),h,rnd(-.04,.04),pick([0x6d4d86,0xb9a0cf,0x2f4a78,0x8a4a3a,0x58727a]),{r:.02});h+=.042}}F.tag(g,-.4,1.05,1.05)});
 add('B9',1,'r','Batteries de cuisine',-18.6,-1.4,0,g=>{nap(g,1.7,4.6);const y=.745;for(let i=0;i<5;i++)g.at(-.4,y+i*.1,-1.9,0,g=>F.pot(g,.2-i*.018,.07,0x232327,'gloss'));g.at(.35,y,-1.8,0,g=>F.stack(g,12,.4,.22,.4,2,2));
  g.at(-.1,y,-.9,0,g=>F.stack(g,6,.42,.33,.42,3,2,2));g.at(-.35,y+.66,-.9,0,g=>F.stack(g,6,.42,.33,.42,1,1));for(let i=0;i<8;i++){const x=-.6+(i%4)*.4,z=i<4?.5:1.1;g.at(x,y,z,0,g=>F.stack(g,7,.4,.3,.5,1,2));g.at(x,y+.6,z,rnd(0,3),g=>F.pot(g,.18,.12,pick([0x2a2b30,0x8c2430,0xe6e0d6,0x4c5a50]),'gloss'))}
  for(let i=0;i<4;i++){const x=-.6+i*.4;g.at(x,y,1.85,0,g=>F.stack(g,7,.4,.32,.55,1,2));g.at(x,y+.64,1.85,rnd(0,3),g=>F.pot(g,.19,.13,pick([0x2a2b30,0x8c2430,0x2a2b30]),'gloss'))}});
 const couv=(g,w,d,cols,band)=>{const nx=Math.round(w/.46),nz=Math.round(d/.4);for(let i=0;i<nx;i++)for(let k=0;k<nz;k++){const c=cols(i,k);if(c!==null)g.at(-w/2+(i+.5)*w/nx,.745,-d/2+(k+.5)*d/nz,0,g=>F.plaids(g,w/nx-.02,d/nz-.02,pick([3,4,4,5]),c,band&&k>nz*.45))}};
 add('B10',1,'r','Plaids et couvertures',-15.95,-2.2,0,g=>{nap(g,1.45,7.2);couv(g,1.4,7,(i,k)=>k>13?pick([0xf0ead9,0x1f3d86,0x8d1c2b]):pick([0xd9c7a4,0xe9dfd0,0xb9bec8,0x5b5f69,0xa8472f,0x2d3650,0xf0ead9,0xc08d95]),1);
  g.at(-.3,0,3.9,0,g=>{for(let i=0;i<14;i++)g.pack(14,.42,.085,.4,rnd(-.01,.01),i*.087,rnd(-.01,.01))});g.at(.2,0,3.95,0,g=>F.stack(g,14,.44,.17,.42,1,7));g.cyl(.36,.02,.1,1.22,3.9,'gloss',0x2d3236,.36,40);g.geo(new T.TorusGeometry(.27,.014,6,40),'metal',0xc8ccd0,.1,1.245,3.9,[PI/2,0,0]);
  g.box(.02,.7,.02,0,1.2,-1,'paint',0xdddddd);g.geo(slab('star',s=>{for(let i=0;i<24;i++){const a=i/24*TAU,r=i%2?.17:.23;i?s.lineTo(Math.cos(a)*r*1.3,Math.sin(a)*r):s.moveTo(Math.cos(a)*r*1.3,Math.sin(a)*r)}},.01,.001),'paint',0xd8281c,0,1.95,-1,[PI/2,0,0])});
 add('B11',1,'r','Serviettes et linge de bain',-14.2,-2,0,g=>{nap(g,1.3,6.4);couv(g,1.25,6.2,(i,k)=>k<3?[0xd8d8da,0x2a2b30][i%2&&k?1:0]:[0x7f8aa6,0x7fa7d6,0xe9dfc5,0x5b5f69,0xc7a6b8,0x2f63a8,0xd6b06a,0xdcc7b0][(k>>1)%8],0);g.at(0,0,3.5,0,g=>F.stack(g,14,.42,.2,.5,2,5));g.at(0,1,3.5,0,g=>F.plaids(g,.8,.45,2,0xe6d5c2));
  for(let i=0;i<9;i++)g.box(.006,.22,.006,-.6+i*.15,.745,-3.15,'metal',0x8e9196);for(const y of[.82,.95])g.box(1.25,.006,.006,0,y,-3.15,'metal',0x8e9196)});
 add('B12',1,'r','Rideaux et voilages',-12.36,-1.75,-PI/2,g=>{g.box(7.6,2.1,.05,0,.05,-.1,'paint',0xeeebe6);g.box(7.6,.14,.42,0,.05,.1,'paint',0xe4e0d8);for(let i=0;i<19;i++)for(let k=0;k<3;k++){const x=-3.6+i*.4,y=1.5-k*.5;if(k==2&&i%3==0)continue;const c=pick([0xd9d6d0,0x6e7178,0xf4f2ee,0x2c3450,0xb9b4aa,0xcfc3b4]),n=3;for(let q=0;q<n;q++)g.box(.27,.4,.035,x,y,.02+q*.055,'gloss',c);g.box(.27,.13,.037,x,y+.28,.02+(n-1)*.055,'paint',0x24407c);g.box(.012,.012,.3,x,y+.43,.05,'metal',0xb8babd)}
  for(let i=0;i<7;i++)g.at(-3+i*1,.19,.12,0,g=>F.plaids(g,.5,.34,2,pick([0x1f2026,0xc08d95,0x5d6b2f,0xe9dfd0])))});
 add('B13',1,'r','Coffrets cadeaux',-12.42,-9.2,-PI/2,g=>{for(const x of[-.5,.5]){for(const a of[-.47,.47])for(const b of[-.17,.17])g.box(.03,1.95,.03,x+a,0,b,'paint',0x17171a);for(let k=0;k<5;k++){const y=.15+k*.42;g.box(.96,.025,.36,x,y,0,'paint',0x1f1f22);for(let i=0;i<5;i++)g.pack(x<0?pick([13,0,15]):pick([1,14,5,1]),.17,rnd(.2,.34),.26,x-.38+i*.19,y+.025,0)}}g.at(0,1.86,0,0,g=>F.stack(g,14,.5,.3,.34,2,1))});
 add('B14',1,'r','Parfums et cosmétiques',-14.35,-10.05,0,g=>{for(const x of[-.95,.95]){g.box(1.8,1.35,.03,x,0,-.17,'paint',0xf6f4f1);for(let i=0;i<=4;i++)g.box(.03,1.35,.36,x-.9+i*.45,0,0,'paint',0xf6f4f1);for(let k=0;k<4;k++){const y=.06+k*.42;g.box(1.8,.03,.36,x,y,0,'paint',0xf6f4f1);for(let i=0;i<12;i++){const h=rnd(.12,.24),c=pick([0xc84a7a,0xe8c7d2,0xd1a955,0x7b2740,0xf3e3d2,0x9c6bb0,0x2b2b30,0xbcd6cf]);if(i%4==3)continue;g.box(.09,h,.09,x-.8+i*.146,y+.03,.05,pick(['gloss','paint']),c);g.cyl(.018,.04,x-.8+i*.146,y+.03+h,.05,'metal',0xc99a4b,.018,8)}}}});
 add('B15',1,'r','Caisse',-15.55,-8.55,0,g=>{g.box(1.9,1,.6,-.2,0,0,'slat',0xe9d9d2);g.box(2.05,.05,.72,-.2,1,0,'paint',0xfbfaf8);g.box(.05,1.05,.72,.82,0,0,'paint',0xfbfaf8);g.at(-.55,1.05,0,2.6,g=>{g.box(.3,.05,.24,0,0,0,'gloss',0xf2f2f2);g.box(.38,.26,.03,0,.07,0,'gloss',0xf2f2f2,[-.35,0,0]);g.box(.33,.21,.005,0,.09,.018,'gloss',0x15181d,[-.35,0,0])});F.vase(g,.35,1.05,-.1,.11,0xd88aa0);
  g.at(1.75,0,-.05,0,g=>{g.box(1.5,.04,.7,0,.74,0,'paint',0x1f3f78);for(const x of[-.7,.7])for(const z of[-.3,.3])g.cyl(.015,.74,x,0,z,'metal',0xb8babd,.015,8);for(let i=0;i<15;i++)g.box(.2,.004,.26,-.55+(i%6)*.22,.782,(i/6|0)*.22-.2,'paint',pick([0xf3e22b,0x15181d,0x2d63b8,0xe9e6df]),[0,rnd(-.15,.15),0]);g.pack(14,.6,.5,.5,-.2,0,0)})});
 add('B16',1,'r','Tableaux décoratifs',-29.05,3.2,0,g=>{g.cyl(.08,.42,.1,0,.75,'gloss',0xc01a1f,.08,18);g.cyl(.03,.1,.1,.42,.75,'gloss',0x17171a,.05,10)});
  add('B17',1,'r','Grand présentoir à tapis',-24.95,4.5,PI,g=>{F.rack(g,5.7,3,[0,0,2]);for(let i=0;i<15;i++){F.pouf(g,-2.6+i*.37,2.53,-.15+(i%2)*.1,pick([0xe9e1d3,0xe3d8c6,0xd9cdb9,0x5c5a5a,0x2d3e66,0x5a3a30]));if(i%5!=3)F.pouf(g,-2.6+i*.37,2.95,-.15,pick([0xe9e1d3,0xe3d8c6,0xefe8db,0x55504e]))}});
 add('B18',1,'r','Petit présentoir à tapis',-15.95,4.5,PI,g=>{F.rack(g,1.75,2,[1,3]);for(let i=0;i<9;i++)g.geo(Kit.rugGeo(pick([0,3,4]),1),'rugp',0xffffff,-.8+i*.2,2.62+(i%2)*.12,0,[PI/2,0,0],[.09,.95,.09])});
 add('B19',1,'r','Niche à tapis',-13.25,6.6,PI,g=>{g.at(0,0,-1.15,0,g=>{F.rolls(g,.9,5,{c:[3,4,3]});for(const y of[.45,.85])g.box(.8,.03,.4,.1,y,.25,'metal',0xb9bcc0)});g.at(1.02,0,.1,-PI/2,g=>F.rolls(g,2,12,{c:[3,4,7,4]}));g.at(-1,0,-.5,PI/2,g=>F.rolls(g,1,5,{c:[1,7,3]}));g.geo(Kit.rugGeo(7),'rugp',0xffffff,0,.02,-.2,0,[1.2,.01,1.4]);for(let i=0;i<3;i++)g.box(.2,1.15,.2,-.95,0,.95+i*.22,'paint',0xb07c4b);g.box(.32,1,.32,.9,0,1.7,'paint',0xb07c4b);for(let i=0;i<7;i++)g.cyl(.014,1.9,.82+(i%3)*.08,.06,1.6+(i%2)*.14,'metal',0xb9a98f,.014,6,[rnd(-.08,.08),0,rnd(-.08,.08)])});
 add('B20',1,'r',"Escalier vers l'étage",-28.78,6.1,0,g=>{for(let i=0;i<14;i++)g.box(1.2,.18*(i+1),.3,0,0,-1.6+i*.3,'wood',i%2?0x6f4226:0x7a4a2b)});
 obj(1,1,'Table de pliage',g=>{g.box(1.5,.04,.7,-19.9,.74,4.6,'paint',0xdfe1e3);for(const x of[-20.55,-19.25])g.box(.03,.74,.5,x,0,4.6,'metal',0x9fa3a9);for(let i=0;i<5;i++)g.soft(.95,.05,.6,-19.9,.78+i*.045,4.6,pick([0xb9ab97,0x9aa0a8,0xd8cdbb]),{r:.02})});
 obj(2,1,'Barrière',g=>{for(let i=0;i<9;i++)g.cyl(.012,1,-17.1,0,-10+i*.14,'metal',0x1c1c1f,.012,8);g.box(.03,.03,1.2,-17.1,1,-9.45,'metal',0x1c1c1f)});
}

// ======================= salle 2 : showroom (plan) =======================
function showroom(){const X=p=>(p-409)/50,Z=p=>(p-542)/50,C2=[6,3];
 const ang=(r,n,b,f,side,c,o={})=>add(r,2,'a',n,X((b[0]+b[2])/2),Z((b[1]+b[3])/2),f=='n'?PI:0,g=>{const w=(b[2]-b[0])/50,D=(b[3]-b[1])/50;F.corner(g,w,D,o.d||.86,.84,side,c,o);if(o.more)o.more(g)},{photo:/[ABDE]/.test(r)?[9]:[]});
 ang('A','Stella',[65,23,173,113],'s',1,0xe3dacb,{pillow:0xc9b79d,more:g=>{g.rug(2,1.3,-.2,1.35);g.at(-.35,0,.95,0,g=>F.round(g,.36,.4,'stone',0xffffff))}});
 ang('B','Teddy',[194,23,302,113],'s',-1,0xd9d5ce,{pillow:0x37363a,more:g=>g.at(.4,0,.9,0,g=>F.round(g,.34,.38,'gloss',0xf7f5f1))});
 ang('C','Teddy',[319,23,423,113],'s',1,0xece7de,{pillow:0xcdbfae});
 ang('D','Alya',[172,212,252,305],'n',-1,0x5a4b49,{d:.8,pillow:0xd8cdbd,tuft:0});
 ang('E','Marbella',[80,230,161,306],'n',-1,0xcdbfac,{d:.76,pillow:0xe9dfcf,more:g=>{g.rug(1.6,1.3,.35,1.05);g.at(.3,0,.75,0,g=>F.square(g,.72,0x5d3526,0xcdbfac));g.cyl(.18,.42,.95,0,1.2,'fabric',0xe6dfd2,.18,28)}});
 ang('M','Odessa angle',[360,616,438,691],'s',1,0xbfb6a8,{d:.76,pillow:0x8d8378,more:g=>g.soft(.5,.4,.5,-.3,0,.72,0xcfc7ba,{r:.12,puff:.02})});
 ang('N','Odessa',[110,545,244,646],'n',1,0xb3a89a,{d:.86,arm:1,more:g=>{g.rug(1.9,1.1,-.3,.75);g.at(-.5,0,.62,.3,g=>F.oval(g,1.05,.6));g.at(.2,0,1.2,-.4,g=>F.oval(g,.85,.55));for(const[x,z,r]of[[-.75,-.42,.1],[.62,-.1,-1.4]])g.at(x,.52,z,r,g=>{g.soft(.48,.3,.13,0,0,0,0xa8482c,{r:.05,puff:.04,rot:[-.3,0,0]});for(let k=0;k<5;k++)for(const y of[.08,.19])for(const q of[-1,1])g.box(.055,.022,.012,-.18+k*.09+q*.02,y,.075-(y-.15)*.3,'fabric',0xf1e8db,[-.3,0,q*.6])});for(const x of[-1.18,-1.2])g.box(.05,.02,.8,x,.3,-.58,'wood',0x5d3526);F.tag(g,.75,.8,-.82)}});
 const sal=(r,n,b,one,two,c)=>add(r,2,'s',n,0,0,0,g=>{g.at(X(b[2])-.42,0,Z((b[1]+b[3])/2),-PI/2,g=>F.sofa(g,(b[3]-b[1])/50,.86,3,c,{pillow:0xcbb9a2}));g.at(X(one[0]-3),0,Z(one[1]),0,g=>F.sofa(g,.76,.72,1,c));g.at(X(two[0]-4),0,Z(two[1]),PI,g=>F.sofa(g,1.24,.72,2,c))});
 sal('F','Pola Cremona',[507,199,543,307],[473,211],[471,300],0xe9e4da);sal('G','Grande KR',[508,354,546,452],[475,375],[473,447],0xbcb2a6);sal('H','West',[512,490,547,575],[478,512],[477,568],0x8b8c8f);sal('I','Grande Cremona',[519,609,553,683],[491,623],[490,678],0xe4ddd0);
 sal('J','Monza',[396,200,433,308],[362,211],[354,302],0xd6cfc4);sal('K','Monza',[396,357,434,455],[363,376],[355,449],0x77726f);sal('L','Loris',[396,499,434,578],[361,516],[355,570],0xcdb99c);
 add('O',2,'s','Lucas',0,0,0,g=>{g.at(X(178),0,Z(681),0,g=>F.sofa(g,2.7,.84,3,0xdcd6cc,{pillow:0x9a8d80}));g.at(X(183),0,Z(781),PI,g=>F.sofa(g,2.65,.84,3,0xdcd6cc));g.at(X(101),0,Z(731),PI/2,g=>F.sofa(g,.76,.72,1,0xdcd6cc));g.at(X(170),0,Z(728),0,g=>F.duo(g))});
 add('P',2,'b','Buffet Oriano',X(487),Z(36),0,g=>F.buffet(g,1.82,0x6a3d2b));add('Q',2,'b','Buffet Ambre',X(595),Z(36),0,g=>F.buffet(g,1.7,0xb07b48));add('R',2,'b','Buffet Calypso',X(696),Z(36),0,g=>F.buffet(g,1.64,0xf0ebe3,3));
 [[1,705,131],[2,703,224],[3,703,295],[4,700,360],[6,702,428],[5,703,497],[7,703,566],[8,703,637],[9,703,706],[10,703,779],[11,761,938,1],[12,671,940,1],[13,584,940,1],[14,498,940,1],[15,415,942,1],[16,332,942,1],[17,0,0,0,-9.3,8.35,0x66703a],[18,0,0,0,-9.35,6.3,0x8a6a4f],[19,0,0,0,-8.4,4.2,0xd9d2c8],[20,241,424,1]].forEach((t,i)=>add(''+t[0],2,'t','Table',t[4]||X(t[1]),t[5]||Z(t[2]),t[3]?PI/2:0,g=>F.diner(g,i,{w:t[3]?1.95:2.05,d:t[3]?.95:t[4]?.9:.72,c:t[6]}),{photo:[10,11].slice(0,t[3]&&t[0]<20?2:0)}));
 add('V1',2,'v','Escalier en colimaçon',X(127),Z(396),0,g=>F.spiral(g));
 add('V2',2,'v','Bureau de vente',-10.4,-9.3,0,g=>{g.rug(2.9,2.1,.1,.2);g.geo(slab('dk',squircle(1.9,.9,3.2),.05,.014),'stone',0xf0dcc0,0,.71,0);for(const x of[-.5,.5])g.geo(slab('dl',squircle(.5,.34,4),.7,.02),'wood',0x9a5a35,x,.01,0);for(const x of[-.45,.45])g.at(x,0,-.68,0,g=>F.chair(g,0x8d8274,0x6a3d2b));g.at(-.3,0,.75,PI,g=>F.chair(g,0xb9aea0,0x6a3d2b));
  g.box(.34,.05,.26,-.6,.76,-.1,'gloss',0x17171a);g.box(.28,.004,.2,.1,.765,.05,'paint',0xffffff,[0,.3,0]);g.cyl(.04,.1,.6,.76,-.1,'gloss',0x17171a,.04,14)});
 add('V3',2,'v','Échantillons de tissus',-8.25,-9.2,0,g=>{for(const x of[-.6,.6]){g.cyl(.014,1.5,x,0,0,'metal',0xb8a890,.014,8);g.box(.03,.02,.5,x,0,0,'metal',0xb8a890)}g.box(1.22,.03,.03,0,1.49,0,'metal',0xb8a890);for(let i=0;i<24;i++)for(let k=0;k<9;k++)g.box(.04,.1,.07,-.55+i*.048,1.38-k*.105,rnd(-.02,.02),'fabric',pick([0x2a2523,0x8c7a66,0xd9cfc0,0x5d6068,0x7b3a32,0xb8a88f,0x3a4660,0xe9e3d8]))});
 add('V4',2,'v','Coin enfants',-10.9,-5.65,0,g=>{g.rug(1.9,1.4,.1,0);g.geo(slab('kid',squircle(1.05,.65,2.6),.045,.015),'gloss',0x7fb2c6,0,.42,0);for(const x of[-.36,.36])for(const z of[-.18,.18])g.cyl(.045,.42,x*1.05,0,z*1.05,'gloss',0x7fb2c6,.06,14);for(let i=0;i<5;i++)g.box(.21,.003,.29,rnd(-.3,.3),.466+i*.001,rnd(-.12,.12),'paint',0xffffff,[0,rnd(-1,1),0]);g.cyl(.17,.04,.85,.28,-.25,'gloss',0xf2c413,.16,24);for(const a of[0,2.1,4.2])g.cyl(.028,.28,.85+Math.cos(a)*.11,0,-.25+Math.sin(a)*.11,'gloss',0xf2c413,.035,12)});
 obj(3,2,'Buste de couture',g=>{g.cyl(.02,1.75,-9.1,0,-10.05,'metal',0xb8923f,.02,10);g.soft(.5,.95,.26,-9.1,.62,-10.02,0x1b1d24,{r:.1})});
  // près de l'escalier : palmier en pot bronze, orchidées roses, vase doré
  obj(4,2,'Grand palmier',g=>g.at(-5.15,0,-1.5,0,g=>F.palm(g,1.25,0x7a5530)));[[-4.55,-1.85,.2],[-5.75,-1.75,.17]].forEach(([x,z,q],i)=>obj(5+i,2,'Orchidées roses',g=>{g.cyl(.14,.42,x,0,z,'gloss',0xf3f1ec,.1,20);F.fleurs(g,x,.4,z,q,0xe99ab4,0xf6cfdb)}));
  // monstera au pied du montant, palmier près de l'escalier
  obj(7,2,'Monstera en pot doré',g=>{g.cyl(.24,.62,-7.15,0,9.55,'metal',0xc99a4b,.17,24);g.cyl(.04,1.5,-7.15,.5,9.55,'wood',0x4d3b28,.05,8);for(let k=0;k<22;k++)g.geo(slab('leaf',s=>{s.moveTo(0,0);s.quadraticCurveTo(.24,.16,0,.5);s.quadraticCurveTo(-.24,.16,0,0)},.006,.001),'gloss',k%3?0x1f4a2c:0x2d6238,-7.15+Math.cos(k*2.4)*.1,1.3+k*.05,9.55+Math.sin(k*2.4)*.1,[.5+(k%3)*.35,k*2.4,0])});
  [[6.9,9.75,.3],[2.6,9.8,.34],[-.9,9.6,.3]].forEach(([x,z,q],i)=>obj(8+i,2,'Vase de fleurs blanches',g=>{g.cyl(.2,.55,x,0,z,'gloss',0xf3f1ec,.15,24);F.vase(g,x,.5,z,q,0xffffff)}));
 for(let i=0;i<11;i++)obj(11+i,2,i%3==1?'Grand vase blanc':'Palmes séchées',g=>{const z=-9.6+i*1.75;if(i%3==1)g.geo(Kit.lathe('urne',[[0,0],[.55,0],[.6,.1],[.35,.3],[.75,.9],[1,1.6],[.95,1.65]]),'gloss',0xf3f2ee,7.6,0,z,0,[.2,.5,.2]);else{g.cyl(.1,.2,7.6,0,z,'paint',0xe8e4da,.08,16);for(let k=0;k<9;k++)g.geo(Kit.slab('palmd',q=>{q.moveTo(0,0);q.quadraticCurveTo(.1,.4,0,.85);q.quadraticCurveTo(-.1,.4,0,0)},.006,.001),'paint',k%2?0xb08a4e:0x9a7440,7.6,.2+k*.03,z,[.2+(k%3)*.16,k*2.4,0])}});
 deco({nofoot:1},g=>{g.box(4.74,.012,.34,-3.83,0,10.4,'paint',0x4c4a47)});
 const CH=[[0xe8e2d8,WA],[0xd9cfc2,0x1d1a19],[0xcfc4b6,WA],[0x8a5a3a,WA],[0xc2b29e,0xb08a62],[0xe9e4da,0xc99a4b],[0x9d8b7c,0x8d9197],[0xd5c9ba,0xb08a62]];
 add('V5',2,'v','Mur de chaises',0,0,0,g=>{g.at(-11.59,0,6.35,PI/2,g=>F.niches(g,7,6,CH));g.at(-9.3,0,10.03,PI,g=>F.niches(g,4.1,4,CH))});
 add('V6',2,'t','Table marbre et noyer',-8.75,2.45,0,g=>F.diner(g,0,{w:1.7,d:.9}));
}

// ======================= salle 3 : literie et canapés =======================
function literie(){
 const L=add;
 L('K1',3,'a',"Canapé d'angle clair",-3.7,14.75,PI,g=>{F.corner(g,3.1,2.4,1,1,1,0xdcd6cd,{relax:1,arm:1,pillow:0x8f9a86});g.at(-.1,0,1.25,0,g=>F.duo(g,0xf0e6d6,0xd9cdb9));F.tag(g,-.5,1,-1.1,PI)});
 L('K2',3,'a',"Canapé d'angle gris",-8.1,15.5,PI,g=>{F.corner(g,3.1,2.5,1,1,1,0x55585d,{relax:1,arm:1});g.at(-.1,0,1.3,0,g=>F.duo(g,0x1b1b1e,0x1b1b1e))});
 L('K3',3,'a',"Canapé d'angle Bodrum",-8.35,12.75,PI/2,g=>{F.arc(g,0xf1ebdf);F.tag(g,1.2,.82,-1,0)});
 L('K4',3,'a','Canapé capitonné beige',-12,15.3,0,g=>{F.corner(g,2.9,2.3,.95,.95,1,0xc9b9a4,{tuft:1,pillow:0x8d7d6c});g.at(-.2,0,.75,0,g=>{g.cyl(.4,.025,0,.42,0,'stone',0xffffff,.4,36);g.geo(new T.TorusGeometry(.3,.012,8,36),'metal',0xc99a4b,0,.03,0,[PI/2,0,0]);for(const a of[0,2.1,4.2])g.cyl(.01,.42,Math.cos(a)*.3,0,Math.sin(a)*.3,'metal',0xc99a4b,.01,8)})});
 const relax=(g,c)=>{g.rug(2.2,1.7,0,1.2);F.sofa(g,2.2,1,3,c,{h:.95});g.at(-1.55,0,1.25,PI/2,g=>F.sofa(g,1.5,1,2,c,{h:.95}))};
 L('K5',3,'s','Canapés relax taupe',-15.6,14.5,0,g=>{relax(g,0x75604f);g.at(.1,0,1.25,0,g=>F.square(g,.85,0x7a5036))});L('K6',3,'s','Canapés relax crème',-19.3,14.5,0,g=>{relax(g,0xefe7d8);g.at(-.2,0,1.1,0,g=>F.square(g,.8,0x5d3526));g.at(.55,0,1.55,0,g=>F.square(g,.75,0x5d3526));g.cyl(.19,.46,-1.4,0,2.4,'wMarble',0xffffff,.19,28)});
 L('K7',3,'s','Fauteuils capitonnés',-22.9,14.3,PI/2,g=>{g.at(-.5,0,0,.3,g=>F.armchair(g,0xe9e1d4));g.at(.5,0,.1,-.2,g=>F.armchair(g,0xb9ab9c))});
 L('C1',3,'d','Table basse Eclipse',-2.5,12.2,0,g=>F.duo(g));L('C2',3,'d','Table basse Marbella',-3.95,11.75,.15,g=>F.square(g,1.05,0xffffff,0xd9d3ca,'stone'));
 L('C3',3,'d','Table basse ronde noyer',-8.05,13,0,g=>{g.cyl(.48,.045,0,.36,0,'wood',0x6a3d2b,.47,40);for(const a of[0,2.1,4.2])g.box(.28,.36,.1,Math.cos(a)*.2,0,-Math.sin(a)*.2,'wood',0x5a3325,[0,a,0])});
 L('C4',3,'d','Table basse carrée noyer',-1.35,14.6,0,g=>F.square(g,.8,0x6a3d2b));
 L('C5',3,'d','Coiffeuse ronde lilas',-10.95,11.45,-PI/2,g=>{g.box(1.2,.16,.42,0,.6,0,'wood',0x6b4c3c);g.box(1.1,.12,.01,0,.62,.215,'paint',0xc2b0cf);for(const x of[-.52,.52])g.box(.07,.6,.38,x,0,0,'wood',0x6b4c3c);g.cyl(.44,.03,0,1.14,-.12,'paint',0xc2b0cf,.44,44,[PI/2,0,0]);g.cyl(.4,.032,0,1.14,-.116,'metal',0xe8ecef,.4,44,[PI/2,0,0]);g.cyl(.2,.42,0,0,.55,'fabric',0xc2b0cf,.18,26)});
 [[-1.6,17.75,3],[-3.75,17.75,0],[-7.4,17.75,5],[-9.35,17.75,4],[-12.5,17.75,0],[-14.7,17.75,3],[-16.9,17.75,5],[-19.1,17.75,1],[-21.6,17.6,2]].forEach(([x,z,k],i)=>L('D'+(i+1),3,'t','Table à manger',x,z,0,g=>F.diner(g,k,{w:1.55,d:.8,round:k==4})));
 const st=[['puffy',0xd8cfc2],['led',0xd5cdc1],['cannele',0xcdbfac],['droite',0xcfc3b2],['cannele',0xd9d1c5],['arche',0xb9aa97],['droite',0xc2b4a2],['cannele',0xbfb1a0],['droite',0x3a3a40],['capitonne',0xe6dfd3],['cannele',0xc9bba8],['capitonne',0xd6ccbf]];
 const lit=(i,n,x,z,ry,w,s,c,o={},ph=[14])=>L('L'+i,3,'l',n,x,z,ry,g=>F.bed(g,w,s,c,o),{photo:ph});
 st.forEach(([s,c],i)=>lit(i+1,i?'Lit':'Lit Puffy',-1.15-i*1.85,19.95,PI,1.6,s,c,{grey:i%2,throw:i%4==3?0xb7a793:0},i<6?[12,13,19]:[18,14]));
 lit(13,'Lit Rivoli',-23.35,19.95,PI,1.6,'cannele',0xdfdad2,{},[18]);lit(14,'Lit',-25.25,19.95,PI,1.65,'capitonne',0x77797d,{},[18]);
 [['Lit','arche',0xcdb9a0],['Lit','droite',0xd9cfc0],['Lit','or',0xb3a68d],['Lit Athena','capitonne',0xe2d8cf,1],['Lit Lightberry','led',0x6c6e73],['Lit Lightberry','led',0xe0d5c9]].forEach(([n,s,c,b],i)=>lit(15+i,n,-25.3,17.9-i*1.27,PI/2,n=='Lit Lightberry'?.8:.98,s,c,{blue:b?0x1f86ad:i?0x3b4a66:0},[18,20]));
 [['Lit Aristo','arche',0xc0b09a],['Lit','capitonne',0xb9aa9d],['Lit','droite',0xb0a497],['Lit','cannele',0x2f3a3f],['Lit','cannele',0xe4ddd2],['Lit','droite',0x33353a],['Lit','droite',0xd2c6b6]].forEach(([n,s,c],i)=>lit(21+i,n,-21.75+i*1.42,11.65,0,1.3,s,c,{grey:i==5},[19]));
 obj(22,3,'Cartons à plat',g=>{for(const[x,z,w,d,y,r]of[[-22.7,15.9,1.9,.8,0,.1],[-22.75,15.9,1.8,.7,.1,.25],[-22.6,15.95,1.6,.6,.2,.05],[-22.6,15.9,1.1,.45,.3,.3]])g.pack(14,w,.1,d,x,y,z,r)});obj(23,3,'Carton',g=>g.pack(14,.6,.45,.55,-23.95,0,16.1,.1));obj(24,3,'Miroir sur pied',g=>{g.box(.5,1.6,.02,-26.05,.05,18.85,'metal',0xdfe5e8,[0,PI/4,0]);g.box(.58,1.7,.015,-26.07,0,18.87,'metal',0xc99a4b,[0,PI/4,0])});
 obj(25,3,'Buffet noyer',g=>g.at(-.34,0,15.9,-PI/2,g=>F.buffet(g,1.7,0x6a3d2b)));obj(26,3,'Vase',g=>F.vase(g,-.45,0,14.2,.28));
  // diable
  obj(27,3,'Diable',g=>g.at(-1.2,0,11.9,.5,g=>{for(const x of[-.16,.16]){g.box(.025,1.1,.025,x,.1,0,'metal',0x9a9da2,[-.12,0,0]);g.cyl(.1,.05,x*1.5,.0,-.12,'gloss',0x17171a,.1,22,[0,0,PI/2])}g.box(.4,.02,.34,0,.03,.2,'metal',0xb4b7bb);for(const y of[.4,.8])g.box(.34,.025,.02,0,y,-.04,'metal',0x9a9da2);g.box(.4,.035,.035,0,1.2,-.13,'gloss',0x17171a)}));
  // plumeau rose, armoire technique
  obj(28,3,'Plumeau rose',g=>{g.cyl(.17,.4,-10.4,0,10.95,'gloss',0xd9b98f,.13,20);g.cyl(.025,1.1,-10.4,.35,10.95,'wood',0x3a2c24,.02,8);for(let i=0;i<16;i++){const a=i*2.4,r=.22*Math.sqrt(i/16);g.ball(.13,-10.4+Math.cos(a)*r,1.6+rnd(-.12,.16),10.95+Math.sin(a)*r,'fabric',0xd9a59b)}});
  obj(29,3,'Armoire technique',g=>{g.box(1.1,2,.35,-12.1,0,10.72,'paint',0xd5d2cd);g.box(.9,1.5,.02,-12.1,.4,10.9,'paint',0xefedea)});obj(30,3,'Herbe en pot',g=>g.at(-6.45,0,11.5,0,g=>{g.cyl(.11,.2,0,0,0,'fabric',0xc9a878,.1,18);for(let i=0;i<16;i++)g.cyl(.007,rnd(.4,.65),rnd(-.07,.07),.18,rnd(-.07,.07),'paint',0x5c8a3a,.004,5,[rnd(-.35,.35),0,rnd(-.35,.35)])}));
 // murs : miroirs, panneaux, climatisation
 deco({nofoot:1,haut:1},g=>{g.box(3.6,.04,.2,-1.85,1.5,20.82,'paint',0xf1ede6);for(let i=0;i<4;i++)g.cyl(.2,.02,-.45-i*.42,1.75,20.86,'metal',i%2?0xe4e9ec:0xc99a4b,.2,30,[PI/2,0,0]);for(let i=0;i<11;i++)g.cyl(.16,.02,-2.2-(i%5)*.3-((i/5|0)%2)*.15,1.72+(i/5|0)*.27,20.9,'metal',0xe4e9ec,.16,6,[PI/2,0,0]);
  g.box(2,1.3,.04,-4.9,1.35,20.9,'slat',0xb9b0a6);g.box(.5,1.3,.05,-5.15,1.35,20.89,'slat',0x2b2b2e);for(let i=0;i<4;i++){const x=-7-i*.95;g.box(.88,.88,.03,x,1.6,20.91,'paint',0xe9e3d8);g.box(.72,.72,.035,x,1.68,20.905,'paint',0xf3eee5)}g.box(.95,.6,.03,-11.2,1.75,20.9,'metal',0xe4e9ec);
  for(const z of[16.2,17.3])g.box(.04,1.3,.75,-.14,1.15,z,'metal',0xdfe5e8);for(const z of[16.2,17.3])g.box(.03,1.42,.87,-.12,1.09,z,'wood',0x33261e)});
}

// ======================= plafonds (visite seulement) =======================
function plafond(){const g=new Item('',{nofoot:1,noshadow:1});
 const pan=(x,z,y,on=1)=>g.box(1.15,.02,.58,x,y-.012,z,'glow',on?0xffffff:0xbdb8ae);
 for(const x of[-27.4,-22.6,-17.8,-13.4])for(const z of[-8.6,-4.2,.3,3.6])pan(x,z,3.4,(Math.round(x+z)%3)!=0);
 for(const x of[-25.6,-20.2,-15])for(const z of[-6.6,-1.8,2.4])g.at(x,3.38,z,x*z,g=>F.lustre(g));
 for(const z of[-8.2,-4])g.at(-12.55,2.95,z,-PI/2,g=>{g.soft(1.5,.26,.55,0,0,0,0xeeece8,{r:.08,mat:'paint'});g.box(1.3,.05,.02,0,.04,.28,'paint',0x26262a)});
 for(let x=-1.6;x>-26;x-=2.9)for(const z of[12.2,15.3,18.6])pan(x,z,2.95);
 for(const x of[-7.5,-18])g.at(x,2.6,20.6,PI,g=>g.soft(1.3,.26,.4,0,0,0,0xf2f0ec,{r:.06,mat:'paint'}));
 // salle 2 : grande hauteur et mezzanine
 for(const x of[-4.5,0,4.5])for(const z of[-7,-2,3,8])pan(x,z,MH);
 // mezzanine : plancher, poutre gris-bleu, claustra noir, étagère des motos
 g.box(5.1,.16,20.7,-9.35,2.7,-.02,'paint',0xe9e6e1);g.box(.16,.42,20.7,-6.78,2.66,-.02,'paint',0x4a5160);const clo=(a,b)=>g.box(.08,1.15,b-a,-6.72,3.08,(a+b)/2,'slat',0x3a3c44);clo(N+.15,-3.75);clo(-2.1,10.3);for(const z of[-6.9,1.3,4.7])g.box(.16,2.7,.16,-6.78,0,z,'paint',0x2b3038);
 g.box(.62,.04,7.2,-6.4,3.08,6.6,'paint',0xf7f6f4);for(let i=0;i<8;i++)g.box(.5,.03,.04,-6.45,2.98,3.3+i*.95,'paint',0xf0efec,[0,0,.35]);
 [[9.35,0xe2521f,0xe9ebee],[8.1,0xf1f1f3,0xd8432a],[6.8,0x1f3d30],[5.45,0x2f6f7c],[3.95,0xe8721c,0xe8721c]].forEach(([z,c,f],i)=>g.at(-6.4,3.12,z,PI,g=>{const k=[.75,.9,.95,1.05,1.15][i];g.m.scale(new T.Vector3(k,k,k));F.moto(g,c,{f:f||0x1b1c20,h:i==1?.7:.5})}));g.box(.4,.55,.4,-6.4,3.12,3.2,'paint',0xb98a5b);
 g.box(.95,.5,1.2,-7.6,3.7,9.6,'paint',0xf6f5f3);g.at(-7.5,4.2,9.6,PI/2,g=>F.quad(g,0xd8437f));
 for(const[x,z,k,L]of[[2.2,.4,0,1.5],[4.6,3.2,1,1.9],[1.6,5.2,3,2.5],[-.3,3.6,2,1.4],[5.8,-1.5,4,.5],[-2.6,6.2,4,.5],[-1.2,-4.6,1,1.6],[3.4,-5.4,3,2],[5.4,6.6,0,1.7]])g.at(x,MH,z,x,g=>F.susp(g,k,L));
 for(const[x,z]of[[-9.3,8.4],[-9.4,6.3],[-8.5,4.2]])g.at(x,2.7,z,0,g=>F.susp(g,5,.35));for(const[x,z]of[[-10.4,5.2],[-8,7.4],[-10.3,2.6]])g.cyl(.1,.02,x,2.67,z,'glow',0xffffff,.1,20);
 for(const[x,z,r]of[[-10.2,-7.9,.4],[-8.6,-6.1,.28]]){g.cyl(r,.09,x,2.58,z,'glow',0xfff3dc,r,40);g.cyl(r*1.04,.02,x,2.665,z,'metal',0xd9dadd,r,40)}
 g.at(-3.8,2.62,11,0,g=>{g.cyl(.02,.2,0,-.05,0,'metal',0xc99a4b,.02,8);for(let i=0;i<16;i++){const a=i/16*TAU;g.cyl(.022,.22,Math.cos(a)*.2,-.3,Math.sin(a)*.2,i%2?'gloss':'metal',i%2?0x17171a:0xc99a4b,.022,8)}g.ball(.1,0,-.28,0,'glow',0xfff0cc)});
 // salle des tapis, niche, cage d'escalier
 g.box(1.7,.05,4.2,-28.8,3.4,7.2,'paint',0x2a211c);
 g.box(13,.05,5.2,-20.95,2.6,7.82,'paint',0xf1efec);g.box(2.3,.05,2.6,-13.25,2.35,6.6,'paint',0x9b9a98);for(const x of[-26,-23,-20,-17.7,-15.4])for(const z of[6.5,9])g.cyl(.11,.015,x,2.585,z,'glow',0xffffff,.11,24);
 return g}

// ======================= salle des tapis =======================
function tapis(){
 add('T1',4,'r','Tapis roulés, mur du fond',-18.15,10.28,PI,g=>{F.rolls(g,6.2,36);g.at(0,0,.16,0,g=>F.rolls(g,6,19,{c:[1,2,4,0]}));g.box(.75,.5,.01,.4,1.75,.07,'paint',0xf3e22b)});
 add('T2',4,'r','Tapis roulés, mur du bazar',-15.75,5.4,0,g=>{F.rolls(g,1.6,12,{c:[2,1,0,7,5,6]});g.at(0,0,.2,0,g=>F.rolls(g,1.4,6,{c:[5,1,6]}))});
 add('T3',4,'v','Nacelle de travail',-15.6,7.9,-PI/2,g=>{const B=0x1f5fb5,G=0xa3a7ab;g.box(.7,.18,1.15,0,.14,0,'gloss',B);for(const x of[-.36,.36])for(const z of[-.48,.48])g.cyl(.1,.07,x,.06,z,'paint',0x2b2c30,.1,18,[0,0,PI/2]);for(const x of[-.13,.13])g.box(.1,1.75,.16,x,.3,-.1,'metal',0x777b80);g.box(.3,1.1,.1,0,.9,-.02,'gloss',B);g.box(.34,.5,.22,0,1.1,.14,'paint',0x8c9196);g.box(.6,.2,.5,0,.4,-.5,'paint',0x85898d);for(const x of[-.28,.28])for(const z of[-.28,-.74])g.cyl(.018,1.1,x,.5,z,'metal',G,.018,8);for(const y of[1.1,1.58]){for(const x of[-.28,.28])g.box(.03,.03,.48,x,y,-.51,'metal',G);g.box(.58,.03,.03,0,y,-.74,'metal',G)}});
 add('T4',4,'r','Tapis près du passage',-22.2,10.28,PI,g=>F.rolls(g,1.1,7,{c:[5,5,1,6,2]}));
 add('T5',4,'v','Rangement',-26.65,8.6,PI/2,g=>{g.at(-.6,0,-.2,0,g=>{g.box(.55,.45,.5,0,0,0,'paint',0xb98a5b);g.box(.55,.4,.5,0,.46,0,'paint',0xb08050);g.box(.5,.3,.45,0,.87,0,'paint',0x2f5f9a);g.box(.62,.48,.45,0,1.18,0,'paint',0xe9e9e9);g.box(.4,.28,.46,.1,1.18,.005,'paint',0xb81f24)});g.soft(.5,1.2,.4,.1,0,0,0xe6dfd0,{r:.16,rot:[-.15,0,.12]});g.soft(.3,1.4,.3,.45,0,-.05,0x17171a,{r:.12});g.soft(.7,.5,.45,1.2,0,.1,0x26262a,{r:.1});g.box(1.1,1.1,.12,1.3,0,-.4,'wood',0xa98558);g.soft(.9,1.95,.2,2.1,.04,0,0xb3a798,{r:.05,rot:[-.22,0,.1]})});
 add('T6',4,'r','Tapis pliés',-20.6,6,0,g=>{for(let i=0;i<7;i++)g.geo(Kit.rugGeo(i%2?1:0),'rugp',0xffffff,rnd(-.03,.03),.05+i*.07,rnd(-.03,.03),[0,rnd(-.05,.05),0],[1.5,.07,.8]);for(const z of[.5,.62]){for(const x of[-1.5,1.5])g.box(.05,.04,.04,0,0,0,'metal',0xa3a7ab);for(let i=0;i<9;i++)g.box(.04,.02,.4,-1.2+i*.3,.56,.2,'metal',0xa3a7ab)}for(const z of[0,.4])g.box(2.9,.05,.04,0,.55,z,'metal',0xb4b8bc)});
}

// ======================= extérieur =======================
function facade(){const z=N-.16,ex=[];
 // terrasse couverte, visible aussi sur la maquette
 deco({},g=>{const z1=-13.7;g.box(18.6,.3,3.1,-20.8,-.32,(N-.1+z1)/2,'paint',0xa7a49e);const P=0x2c2320;for(const x of[-30,-26.8,-23.4,-20.4,-17.2,-14.4,-11.6])g.box(.1,x<-20||x>-18?2.7:2.7,.1,x,0,z1+.1,'paint',P);for(const[a,b]of[[-30,-20.4],[-17.2,-11.6]])for(const y of[.3,.62,.94])g.box(b-a,.09,.05,(a+b)/2,y,z1+.1,'paint',0x1c1a1a);
  g.at(-12.5,0,-12.9,0,g=>F.stack(g,9,.4,.28,.4,2,5,2));g.at(-14.9,0,-12.7,0,g=>{g.box(2.6,.04,.8,0,.72,0,'paint',0xdfe1e3);for(const x of[-1.2,1.2])g.box(.04,.72,.6,x,0,0,'metal',0x9fa3a9);for(let i=0;i<7;i++)g.geo(Kit.rugGeo(i%2),'rugp',0xffffff,-.6+i*.02,.8+i*.06,0,0,[1.4,.06,.85]);g.geo(Kit.rugGeo(0),'rugp',0xffffff,-.5,.9,-.42,0,[1.5,.75,.03])});
  g.at(-16.5,0,-12.5,0,g=>{g.box(.4,.5,.3,.2,0,0,'gloss',0xe3a3b5);g.box(.36,.28,.28,.2,.52,0,'gloss',0xe3a3b5);g.box(.6,.35,.45,-.35,0,0,'gloss',0x1c1c1f);g.box(.64,.07,.48,-.35,.35,0,'gloss',0xc01a1f)});
  g.at(-21,0,-13,0,g=>F.palm(g,1.1));
  for(let i=0;i<5;i++)g.soft(1.45,1.95,.2,-24.6-(i>2?1.5:0),0,-12.9+(i%3)*.24,i>2?0xb9bcc2:0xf2f0ec,{r:.07,rot:[.05,0,0]});g.at(-27.4,0,-12.7,0,g=>{g.box(1.1,.6,.4,0,0,0,'paint',0xb07c4b);for(let i=0;i<16;i++)g.cyl(.015,1.5,-.5+i*.066,.2,rnd(-.1,.1),'metal',0xc9b98f,.015,6)});g.at(-28.9,0,-12.7,0,g=>F.stack(g,3,.5,.3,.4,1,5));
  for(const[x,q]of[[-20.2,-14.4],[-20.2,-15.6],[-17.4,-14.4],[-17.4,-15.6]]){g.cyl(.16,.03,x,-.3,q,'metal',0xc99a4b,.16,24);g.cyl(.022,.95,x,-.3,q,'metal',0xc99a4b,.022,10);g.ball(.04,x,.68,q,'metal',0xc99a4b)}for(const x of[-20.2,-17.4])for(let i=0;i<6;i++){const u=(i+.5)/6*2-1;g.box(.035,.035,.22,x,.32+u*u*.22,-15+u*.6,'fabric',0xb3122c,[-u*.6,0,0])}
  g.box(2,.02,1.1,-18.8,-.01,-13,'fabric',0x1b1b1d)});
 deco({haut:1,noshadow:1},g=>{const S=0x3c4650,A=0x6e737a;
  g.box(17.7,3.9,.12,-20.75,2.75,z,'clad',S);g.box(18.8,.16,3.4,-20.8,2.72,-12.2,'paint',0xe9eaeb);g.box(18.6,.04,3.2,-20.8,2.68,-12.2,'paint',0x2a2726);
  g.box(4.16,6.9,.12,-9.97,0,z,'paint',A);for(const y of[1.1,2.2,3.3,4.4,5.5])g.box(4.17,.02,.13,-9.97,y,z-.002,'paint',0x5b6067);g.box(1.7,1.3,.1,-10.6,3.1,z-.05,'gloss',0x1b232c);g.box(1.8,.08,.14,-10.6,3.04,z-.06,'paint',0xe3e5e7);g.box(.06,1.3,.14,-10.6,3.1,z-.06,'paint',0xe3e5e7);
  g.box(15.9,1.4,.2,0,MH,z,'paint',A);g.box(16,.1,.5,0,6.58,z,'paint',0x4d5259);
  for(const[x,y]of[[-26,5.9],[-21,5.9],[-15,5.9],[-10,6.2],[-2,6.8]])g.box(.5,.1,.25,x,y,z-.2,'paint',0x2a2d31)});
 const P=(fn,tw,th,w,h,x,y,zz,ry)=>ex.push([pic(fn,tw,th,false),w,h,x,y,zz,ry]);
 const plain=(bg,fg,txt,sub,o={})=>(c,W,H)=>{c.fillStyle=bg;c.fillRect(0,0,W,H);c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';let s=H*.62;do{c.font=`900 ${s}px Archivo,"Arial Black",sans-serif`;s-=3}while(c.measureText(txt).width>W*(o.m||.78));c.fillText(txt,W/2,H*(sub?.4:.53));if(sub){c.fillStyle=o.sub||'#fff';c.font=`600 ${H*.17}px Archivo,Arial,sans-serif`;c.fillText(sub,W/2,H*.8)}};
 P(plain('#2360b5','#f3ea2c','LITERIESHOP','À chaque rêve, son lit'),1200,300,6,1.5,-20.75,4.9,z-.09,PI);
 P(plain('#17151f','#d8c28a','LINDIEN.PARFUMERIE','',{m:.86}),1024,260,4,1.02,-9.97,5.3,z-.08,PI);
 return ex}
return{ME,MH,deco,tapis,facade,R4,AL,rooms,items,decor,caps,S1,S2,S3,EN,N,murs,bazar,showroom,literie,plafond}})();
