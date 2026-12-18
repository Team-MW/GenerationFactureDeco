// Parking et alentours, d'après les photos prises dehors. Visible seulement en visite à pied.
var Exterieur=()=>{
const{rnd,pick,TAU,slab,tex,Item,T}=Kit,W=Salles,F=Meubles,N=W.N,G0=-.3,PI=Math.PI,out=[],A=0x6e737a;
const deco=(o,fn)=>W.deco(Object.assign({haut:1},o),fn),cache={};
const profil=(k,pts,w)=>cache[k+w]||(cache[k+w]=(()=>{const s=new T.Shape();pts.forEach((p,i)=>i?s.lineTo(p[0],p[1]):s.moveTo(p[0],p[1]));const b=.07,g=new T.ExtrudeGeometry(s,{depth:w-2*b,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:3});g.translate(0,0,-w/2+b);g.rotateY(-PI/2);return Kit.smooth(g,.55)})());
const roue=(g,x,z,r)=>{g.cyl(r,.24,x,r-.12,z,'paint',0x141517,r,24,[0,0,PI/2]);g.cyl(r*.62,.25,x,r-.125,z,'metal',0xa9adb2,r*.62,10,[0,0,PI/2])};
const auto=(g,c,o={})=>{const b=o.suv?.12:0;g.geo(profil('corps'+b,[[-2.08,.3],[-2.12,.8+b],[-1.95,1+b],[.95,.98+b],[1.8,.82+b],[2.12,.62+b],[2.08,.3]],1.8),'gloss',c,0,0,0);g.geo(profil('vitre'+b,[[-1.95,.96+b],[-1.5,1.46+b],[.15,1.5+b],[1.02,.95+b]],1.56),'gloss',0x141a20,0,0,0);g.geo(profil('toit'+b,[[-1.56,1.43+b],[-1.45,1.5+b],[.12,1.54+b],[.28,1.46+b]],1.5),'gloss',c,0,0,0);
 for(const x of[-.8,.8]){for(const z of[-1.28,1.3])roue(g,x,z,.33);g.geo(profil('mont',[[-.38,.95],[-.3,1.48],[-.2,1.48],[-.26,.95]],.06),'gloss',c,x*.985,b,0);g.soft(.16,.13,.1,x*1.2,.95+b,.78,0x17181a,{mat:'gloss',r:.04})}
 for(const x of[-.62,.62]){g.box(.36,.12,.05,x,.66+b,2.04,'gloss',0xeef3f6);g.box(.2,.2,.05,x*1.15,.78+b,-2.08,'gloss',0xa81a1f)}g.box(1.1,.16,.03,0,.42,2.1,'paint',0x17181a)};
const fourgon=(g,c=0xeceeef)=>{g.geo(profil('fourgon',[[-2.75,.35],[-2.78,2.35],[1.2,2.4],[1.9,1.35],[2.65,1.05],[2.75,.4]],2),'gloss',c,0,0,0);g.geo(profil('pare',[[1.12,2.2],[1.2,2.28],[1.93,1.36],[1.85,1.3]],1.7),'gloss',0x141a20,0,0,.03);for(const x of[-1.005,1.005])g.box(.02,.55,.75,x,1.4,1.05,'gloss',0x141a20);for(const x of[-.9,.9])for(const z of[-1.75,1.85])roue(g,x,z,.37);for(const x of[-.78,.78]){g.box(.26,.2,.05,x,.85,2.68,'gloss',0xeef3f6);g.box(.12,.5,.05,x*1.2,.8,-2.78,'gloss',0xa81a1f)}};
const camion=(g,L,H,c)=>{g.box(2.3,H,L,0,.85,-L/2+.4,'paint',c);g.box(2.1,.2,L,0,.6,-L/2+.4,'paint',0x222326);g.soft(2.2,H*.86,1.7,0,.5,1.35,0xeef0f1,{mat:'gloss',r:.14});g.box(1.95,.8,.04,0,H*.42+.55,2.2,'gloss',0x141a20);g.box(1.7,.4,.05,0,.75,2.2,'paint',0x2c2e32);for(const x of[-.95,.95])for(const z of[1.3,-L+1.4,-L+2.4])roue(g,x,z,.46)};
const arbre=(g,h,v)=>{const br=(x,y,z,a,b,l,r,n)=>{const dx=Math.sin(b)*Math.cos(a),dz=Math.sin(b)*Math.sin(a),dy=Math.cos(b),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(dx,dy,dz)),e=new T.Euler().setFromQuaternion(q);g.cyl(r,l,x+dx*l/2,y+dy*l/2-l/2,z+dz*l/2,'wood',0x4d4138,r*1.35,n>2?6:4,[e.x,e.y,e.z]);if(n>0)for(let i=0;i<3;i++)br(x+dx*l*rnd(.7,1),y+dy*l*rnd(.7,1),z+dz*l*rnd(.7,1),a+i*2.1+rnd(-.5,.5),Math.min(1.35,b+rnd(.1,.5)),l*rnd(.6,.86),r*.6,n-1)};br(0,0,0,rnd(0,6),.05,h*.26,h*.015,4);if(v)for(let i=0;i<9;i++)g.ball(h*rnd(.1,.16),rnd(-.2,.2)*h,h*rnd(.5,.9),rnd(-.2,.2)*h,'leaf',0xffffff)};
const mat=(g,h,k)=>{g.cyl(.06,h,0,0,0,'metal',0xb9bdc1,.1,10);if(k){for(const x of[-.5,.5])for(const z of[-.15,.2])g.box(.4,.3,.12,x,h-.1+z,z,'paint',0x2a2d31);g.box(1.2,.06,.06,0,h-.15,0,'metal',0xb9bdc1)}else{g.box(1.3,.06,.06,.6,h,0,'metal',0xb9bdc1);g.box(.6,.08,.2,1.2,h-.02,0,'paint',0x8d9196)}};
// ---------- devantures ----------
const enseigne=(c,w,h)=>{c.fillStyle='#0fa196';c.fillRect(0,0,w,h);const y='#eceb4a';c.fillStyle='#fff';c.textBaseline='middle';const t=(s,x,Y,z,al,col,wt=600)=>{c.textAlign=al;c.fillStyle=col||'#fff';c.font=`${wt} ${z}px Archivo,Arial,sans-serif`;c.fillText(s,x,Y)};
 ['Canapés','Literies','Meubles'].forEach((s,i)=>t(s,w*.022,h*(.24+i*.26),h*.17,'left'));['Luminaires','Décoration','Art de la table'].forEach((s,i)=>t(s,w*.978,h*(.24+i*.26),h*.19,'right'));
 const L=h*.33,X=w*.17;for(let a=0;a<2;a++)for(let b=0;b<2;b++){const x=X+a*(L+h*.03),Y=h*.13+b*(L+h*.03);c.fillStyle=y;c.fillRect(x,Y,L,L);c.strokeStyle='#0f6f68';c.lineWidth=h*.018;c.strokeRect(x+L*.2,Y+L*.42,L*.6,L*.28);c.beginPath();a!=b?c.arc(x+L/2,Y+L*.36,L*.14,0,TAU):(c.moveTo(x+L*.2,Y+L*.42),c.lineTo(x+L*.2,Y+L*.25),c.lineTo(x+L*.8,Y+L*.25),c.lineTo(x+L*.8,Y+L*.42));c.stroke()}
 let z=h*.8;do{c.font=`800 ${z}px Archivo,"Arial Black",sans-serif`;z-=2}while(c.measureText('DECOSHOP').width>w*.46);c.fillStyle=y;c.textAlign='left';c.fillText('DECOSHOP',w*.262,h*.46);t('Mobilier design et tendance',w*.48,h*.87,h*.14,'center')};
const P=(fn,tw,th,w,h,x,y,z,r)=>out.push([Kit.pic(fn,tw,th,false),w,h,x,y,z,r]);
P(enseigne,2048,230,14.4,1.4,.55,5.92,N-.29,PI);P(enseigne,2048,230,18.4,1.5,8.16,5.95,-1.15,PI/2);
const flamme=(c,w,h)=>{c.fillStyle='#d3263a';c.fillRect(0,0,w,h);c.save();c.translate(w/2,h*.45);c.rotate(-PI/2);c.fillStyle='#f3d62c';c.textAlign='center';c.textBaseline='middle';c.font=`900 ${w*.5}px Archivo,"Arial Black",sans-serif`;c.fillText('DECOSHOP',0,0);c.restore()};
for(const[x,z,r]of[[-12.3,-13.9,PI],[14,-33,PI/2],[10.2,17,PI/2]]){P(flamme,128,512,.75,2.9,x,2.3,z,r);P(flamme,128,512,.75,2.9,x-(r>2?0:.06),2.3,z-(r>2?-.06:0),r+PI)}
deco({noshadow:1},g=>{
 // habillage au-dessus de la vitrine, côté route, et cadre d'ancien panneau sur le toit
 g.box(.22,1.5,21,8.03,W.MH-.02,0,'paint',A);g.box(.5,.1,21.3,8.05,6.7,0,'paint',0x4d5259);for(const z of[-5,0,6])g.box(.35,.12,.5,8.3,6.35,z,'paint',0x2a2d31);
 const C=0xa7abaf;for(const z of[-9.6,-6.2,-2.8])g.box(.07,1.7,.07,7.6,6.7,z,'metal',C);g.box(.08,.08,6.9,7.6,8.3,-6.2,'metal',C);g.box(3.5,.08,.08,5.9,8.3,-9.6,'metal',C);g.box(.07,1.7,.07,4.2,6.7,-9.6,'metal',C);
 // mur de la salle 3, côté route
 g.box(.1,4.2,.8,.16,0,10.92,'wood',0x8a5a34);g.box(.1,4.2,7.8,.16,0,17.2,'clad',0xb0b4b9);g.box(.1,1.9,2.05,.16,2.3,12.3,'clad',0xb0b4b9);
 // au-dessus de la vitrine du fond, conduit, chaises empilées
 g.box(9.5,1.5,.2,3.2,W.MH-.02,10.6,'paint',A);g.cyl(.17,4.2,-.7,.6,10.95,'metal',0xb4b8bc,.17,16);for(let k=0;k<7;k++)g.box(.5,.04,.5,1.1,.2+k*.1,11.6,'paint',0xf3f3f1);g.box(.5,.5,.05,1.1,.8,11.85,'paint',0xf3f3f1);
 // bâtiments voisins, à droite du bazar
 g.box(4.4,7.1,.3,-31.8,G0,N-.1,'clad',0xb4b7bd);g.box(26,6.4,.3,-47,G0,N+.5,'clad',0xb4b7bd);g.box(12,2.5,.1,-40.5,G0,N+.3,'gloss',0x1e262d);for(let i=0;i<9;i++)g.box(.09,2.5,.16,-46.5+i*1.5,G0,N+.28,'paint',0x3a4148);g.box(14,.14,1.8,-41,2.75,N-.5,'paint',0x7b838b);for(let i=0;i<8;i++)g.box(.1,.3,1.8,-47.4+i*1.83,2.5,N-.5,'paint',0x6c747c)});
// étal voisin côté route
deco({},g=>{g.box(16,4.2,.3,0,G0,21.9,'clad',0xb0b4b9);g.box(.3,4.2,12,4.3,G0,27.9,'clad',0xb0b4b9);g.box(.1,2.5,5,4.5,G0,26,'paint',0x1d2023);g.box(1,.95,2.4,5.4,G0,26,'metal',0xb9bcc0);for(let i=0;i<10;i++)g.box(.5,.25,.4,5.6,G0+(i%3)*.26,29.3+(i/3|0)*.45,'paint',pick([0xe07b1f,0x5c9a3a,0xc8332c]))});
P((c,w,h)=>{c.fillStyle='#23201d';c.fillRect(0,0,w,h);for(let i=0;i<70;i++){c.fillStyle=pick(['#c8332c','#e08a24','#5c9a3a','#e3c43a']);c.beginPath();c.arc(i%2?rnd(0,w*.2):rnd(w*.8,w),rnd(0,h),h*rnd(.05,.12),0,TAU);c.fill()}c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.font=`800 ${h*.36}px Archivo,Arial`;c.fillText('Fruits et légumes',w/2,h/2)},512,160,3.4,.95,4.56,3.1,26,PI/2);
// ---------- marquage ----------
deco({nofoot:1,noshadow:1},g=>{const w=0xd9dadb,y=G0+.002,l=(a,b,x,z,r)=>g.box(a,.01,b,x,y,z,'paint',w,[0,r||0,0]);
 for(let x=-42;x<8;x+=2.65){l(.1,4.8,x,-24.4);l(.1,4.8,x,-29.4)}l(50,.1,-17.2,-26.9);for(let x=-11.5;x<8;x+=3.1)l(.1,4.4,x,-13);l(19,.1,-2.2,-15.2);for(let x=-42;x<16;x+=2.65)l(.1,4.6,x,-38.8);
 const f=(x,z,r)=>g.at(x,0,z,r,g=>{g.box(.18,.01,2.6,0,y,0,'paint',w);g.geo(slab('fleche',s=>{s.moveTo(-.45,0);s.lineTo(.45,0);s.lineTo(0,1.6)},.01,.001),'paint',w,0,y,-1.3)});f(-15,-19.3,PI/2);f(-26,-20.6,-PI/2);f(-2,-19.3,PI/2);f(-28,-34.5,PI/2);f(12.5,-5,0);f(15.5,5,PI);f(12.5,12,0);
 g.box(2.4,.008,3.6,-4,G0,-12.9,'paint',0x2a5ea3)});
// ---------- véhicules ----------
const cars=[[-40.6,-24.3,0,0x9aa0a7],[-35.3,-24.6,PI,0xe9ebed],[-24.7,-24.4,0,0x7f8d9b,1],[-22,-24.3,0,0xe6e8ea],[-14.1,-24.4,PI,0xb5babf],[-8.8,-24.5,0,0x3f454c,1],[-6.1,-24.4,0,0x1a1c20],[-3.5,-24.4,0,0x33383f],[-11.4,-29.3,PI,0xc3c7cb],[-19.4,-29.4,0,0x8f2028],[1.8,-29.3,PI,0xe9ebed],[-36.5,-12.9,PI/2,0xf1f2f3],[-42,-12.9,PI/2,0x2b3036],[12.2,-22,.1,0x16181c],[12.5,-16.5,0,0xdfe2e4],[7.4,15.6,.1,0xe9ebed],[4.9,16,-.05,0x8fb2d4],[2.5,15.8,.05,0xd9a520]];
// ces deux voitures laissent la place aux camions quand le direct est ouvert
deco({devant:1},g=>{g.at(-7.6,G0,-13,PI,g=>auto(g,0x4a5057,{suv:1}));g.at(4.8,G0,-13,PI,g=>auto(g,0x17191d))});
// ---------- quai des camions (direct) ----------
// la cabine regarde la route ; l'arrière du camion est à z = -12.9, devant la vitrine
const bache=(t,fond,encre)=>(c,w,h)=>{c.fillStyle=fond;c.fillRect(0,0,w,h);c.fillStyle=encre;c.textAlign='center';c.textBaseline='middle';let z=h*.42;do{c.font=`900 ${z}px Archivo,"Arial Black",sans-serif`;z-=3}while(c.measureText(t).width>w*.88&&z>12);c.fillText(t,w/2,h/2)};
W.camion=(sc,x,o)=>{const g=new Item('',{nofoot:1}),L=o.petit?5.5:o.long?7.2:6,z=o.petit?-15.68:-12.9-L+.4,q=new T.Group();g.at(x,G0,z,PI,g=>o.petit?fourgon(g,o.c):camion(g,L,o.long?2.7:2.45,o.c));q.add(g.build(sc));
 const w=o.petit?2.5:L-.5,h=o.petit?.62:1.2,m=Kit.pic(bache(o.t,o.f,o.e),512,Math.round(512*h/w),false);for(const s of[-1,1]){const p=new T.Mesh(new T.PlaneGeometry(w,h),m);p.position.set(x+s*(o.petit?1.022:1.162),G0+(o.petit?1.28:2.25),o.petit?-14.2:z+L/2-.4);p.rotation.y=s*PI/2;q.add(p)}
 sc.add(q);return{g:q,m,x,haut:o.petit?2.5:3.6,quad:(b=>[x,(-12.9+b)/2,1.17,(-12.9-b)/2,0])(o.petit?-18.4:z-2.25)}};
W.quai=sc=>{const g=new Item('',{nofoot:1}),Y=0xf0d21e;g.box(20.4,.3,10.6,-.2,G0-.3,-15.95,'paint',0x3d4147);for(const x of[-9.6,-5.5,-1.5,2.7,6.9])g.box(.12,.012,7.6,x,G0,-16.6,'paint',Y);g.box(16.6,.012,.12,-1.35,G0,-12.8,'paint',Y);return g.build(sc)};
deco({},g=>{for(const[x,z,r,c,s]of cars)g.at(x,G0,z,r,g=>auto(g,c,{suv:s}));
 g.at(-30,G0,-29.4,0,g=>fourgon(g));g.at(-38,G0,-29.6,PI,g=>fourgon(g));g.at(6.8,G0,-29.5,-PI/2,g=>fourgon(g));g.at(-41,G0,-35,PI/2,g=>camion(g,8,2.6,0xb9b7b0));g.at(4,G0,-36,PI/2,g=>camion(g,5,2.2,0xe9e7e0));g.at(-33,G0,-37,PI/2,g=>camion(g,4.4,2.2,0xeef0f1));
 // bac, chevalet, panneaux
 g.at(-31.2,G0,-13,0,g=>{g.box(1.2,1,.75,0,.15,0,'paint',0x24262a);g.box(1.26,.1,.8,0,1.15,0,'paint',0x3f8a3a);for(const x of[-.5,.5])for(const z of[-.3,.3])g.cyl(.09,.06,x,.02,z,'paint',0x111214,.09,12,[0,0,PI/2])});
 for(const[x,z]of[[-2,-11.6],[-6,-11.6]]){g.cyl(.03,2.3,x,G0,z,'metal',0xb4b8bc,.03,8);g.cyl(.25,.03,x,2.05,z,'paint',0x1f4fa0,.25,28,[PI/2,0,0]);g.cyl(.25,.028,x,2.05,z,'paint',0xc5202a,.25,28,[PI/2,0,0]);g.cyl(.2,.034,x,2.05,z,'paint',0x1f4fa0,.2,28,[PI/2,0,0]);g.box(.38,.04,.04,x,2.05,z,'paint',0xc5202a,[0,0,.78]);g.box(.38,.04,.04,x,2.05,z,'paint',0xc5202a,[0,0,-.78])}
 for(const[x,z,h,k]of[[-33.5,-33,8.5,1],[-21.5,-47,8,1],[-14,-43.5,7.5],[2,-43.5,8],[15.5,-39,8.5],[23,-18,7.5],[23,2,7.5],[23,22,7.5],[-50,-39,8,1]])g.at(x,G0,z,k?.4:PI/2,g=>mat(g,h,k));
 for(const[x,z]of[[-12.3,-13.9],[14,-33],[10.2,17]])g.cyl(.02,4.2,x,G0,z+.02,'metal',0x3a3d42,.03,8)});
// ---------- clôtures, talus, mur antibruit ----------
const ligne=(pts,fn)=>{for(let i=0;i<pts.length-1;i++){const[a,b]=pts[i],[c,d]=pts[i+1],L=Math.hypot(c-a,d-b);fn((a+c)/2,(b+d)/2,L,-Math.atan2(d-b,c-a))}};
deco({noshadow:1},g=>{const at=(x,z,r,f)=>g.at(x,G0,z,r,f);
 ligne([[-72,-45],[-34.5,-34.5],[-24,-58]],(x,z,L,r)=>at(x,z,r,g=>{g.box(L,.3,.22,0,0,0,'paint',0x8d8a85);g.box(L,1.9,.05,0,.25,0,'paint',0x1c1e22);for(let i=0;i<=L/2.5;i++)g.box(.07,2.05,.09,-L/2+i*2.5,.2,0,'paint',0x2b2e33)}));
 ligne([[-12,-58],[-9,-43],[16,-42],[24,-34],[25,34]],(x,z,L,r)=>at(x,z,r,g=>{g.box(L,.16,.3,0,0,.6,'paint',0xb3b0aa);for(let i=0;i<=L/2.5;i++)g.box(.06,1.5,.06,-L/2+i*2.5,0,0,'paint',0x24272b);for(const y of[.3,.75,1.2,1.48])g.box(L,.018,.018,0,y,0,'paint',0x2d3035)}));
 ligne([[-12,-62],[20,-49],[31,-38],[32,60]],(x,z,L,r)=>at(x,z,r,g=>g.box(L+5,.1,12,0,.0,0,'fabric',0x5d6146)));
 ligne([[-95,-75],[-20,-74],[30,-60],[48,-38],[50,80]],(x,z,L,r)=>at(x,z,r,g=>{g.box(L,3.2,.25,0,0,0,'paint',0xb98a82);for(let i=0;i<=L/4;i++)g.box(.2,3.35,.32,-L/2+i*4,0,0,'paint',0xa87a73)}));
 for(const[x,z,r]of[[-10,-69,.1],[6,-65,.35],[36,-43,.9],[41,-10,PI/2],[41,14,PI/2]])g.at(x,.1,z,r+PI/2,g=>auto(g,pick([0xe9ebed,0x30343a,0xb5babf])))});
// ---------- arbres et immeubles ----------
deco({noshadow:1,nofoot:1},g=>{for(const[x,z,h,v]of[[-40,-50,9],[-47,-54,10],[-54,-50,9],[-62,-55,10],[-33,-56,9],[-26,-66,10],[-14,-66,8],[-3,-60,8],[30,-52,7,1],[-76,-36,11],[-80,-24,10],[-74,-14,9,1],[-84,-46,12],[38,-30,7],[37,26,6,1]])g.at(x,G0,z,0,g=>arbre(g,h,v));
 for(let i=0;i<26;i++)g.ball(rnd(1.6,3),-64-rnd(0,9),rnd(.6,1.4),-36+i*1.9,'leaf',0xffffff,[1,rnd(.8,1.2),1]);
 // immeuble de bureaux aux étages ondulés
 const onde=(L,d,a)=>s=>{const n=40;for(let i=0;i<=n;i++){const x=-L/2+L*i/n,y=d/2+Math.sin(i/n*TAU*2.2)*a;i?s.lineTo(x,y):s.moveTo(x,y)}s.lineTo(L/2,-d/2);s.lineTo(-L/2,-d/2)};
 g.at(-72,G0,-82,-.62,g=>{for(let k=0;k<6;k++){g.geo(slab('onde',onde(58,16,1.6),1.5,.05),'paint',0x8c6f56,0,k*3.1,0,[0,PI,0]);g.geo(slab('ondev',onde(56.5,14.6,1.6),1.7,.02),'gloss',k%2?0x5f7077:0x4e5c63,0,k*3.1+1.45,0,[0,PI,0])}g.geo(slab('onde',onde(58,16,1.6),1.5,.05),'paint',0xa38a6f,0,18.6,0,[0,PI,0])});
 // immeubles d'habitation
 const imm=(x,z,L,n,r)=>g.at(x,G0,z,r,g=>{g.box(L,n*2.9,13,0,0,0,'paint',0xd8d8d6);for(let k=0;k<n;k++){g.box(L*.96,1.5,.1,0,k*2.9+1.1,6.55,'gloss',0x4a5358);g.box(L*.9,.9,1.2,0,k*2.9+.05,7,'paint',0xe6e5e2);g.box(L*.9,.12,1.24,0,k*2.9+.92,7,'paint',0x8a3b36);for(const z of[-3.5,0,3.5])for(const s of[-1,1])g.box(.06,1.2,1.1,s*L/2,k*2.9+1.2,z,'gloss',0x4a5358)}for(let i=0;i<4;i++)g.box(1.6,1.8,1.6,-L*.35+i*L*.22,n*2.9,0,'paint',0xb9b4ad)});
 g.at(18,G0,66,0,g=>{g.box(34,12,14,0,0,0,'paint',0x9fb4c6);for(let k=0;k<3;k++)g.box(32,1.5,.1,0,2+k*3.6,-7.05,'gloss',0x4d7f86);g.box(10,15,10,22,0,-4,'paint',0xc9302c)});for(let i=0;i<9;i++)g.ball(rnd(1.6,2.4),6+i*2.2,1.6+rnd(0,1),46,'leaf',0xffffff,[1,.9,1]);
 imm(98,-62,30,8,-1.15);imm(112,-34,26,7,-1.3);imm(122,4,30,7,-1.62);imm(128,44,28,8,-1.8);imm(60,-112,26,4,-.5);imm(20,-118,34,4,-.1);imm(-20,-122,30,4,0)});
return out};
