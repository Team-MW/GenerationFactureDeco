// Affichage, caméras, visite à pied et panneau latéral.
{
const $=i=>document.getElementById(i),T=window.THREE,mob=matchMedia('(max-width:820px)'),still=matchMedia('(prefers-reduced-motion:reduce)');
const TOUR=[[18.6,-2.5,270,'La grande vitrine Decoshop, côté route.'],[-18.8,-21.5,180,'Vous arrivez par le parking : Literieshop à droite, Decoshop à gauche.'],[-18.6,-8.3,200,"Salle 1 : le bazar. Vous entrez par la façade vitrée."],[-20.4,.9,0,'Allée centrale : vaisselle à gauche, tapis et batteries de cuisine à droite.'],[-28.3,1.6,8,'Le rayonnage des ustensiles et les cocottes sur palettes.'],[-23.1,2.6,170,'Au fond : les présentoirs à tapis et, à droite, l\'escalier.'],[-17.15,2.6,20,'Plaids, couvertures et linge de bain.'],[-13.6,-7.2,90,'Passage « Canapé & salle à manger » vers la salle 2.'],[-9.6,-7.2,96,"L'entrée du showroom : bureau de vente et échantillons de tissus."],[-4.6,-4.3,125,"Canapés d'angle, salons et escalier en colimaçon."],[2.95,-6.5,170,'Les salons au centre, les tables le long de la vitrine.'],[-5.2,6.4,262,'Sous la mezzanine : le mur de chaises et les tables à manger.'],[-3.4,6.2,180,'Au fond, le passage vers la salle 3.'],[-5.4,12.4,225,"Salle 3 : canapés d'angle et tables basses."],[-12.9,13.2,250,'Canapés relax et tables à manger.'],[-20.2,16.5,200,'La literie, le long des murs.'],[-23.4,12.9,100,'La rangée de lits côté bazar.'],[-22.4,7.6,78,'La salle des tapis, derrière le bazar.'],[-18.2,3.2,0,'Retour au bazar. Fin de la visite.']];
const CAT={r:'Rayons',a:"Canapés d'angle",s:'Salons',b:'Buffets',t:'Tables à manger',l:'Lits',d:'Tables basses et décoration',v:'Espaces',x:'Décoration et plantes'};
const fail=()=>{$('load').innerHTML="<p>La maquette 3D n'a pas pu se charger. Vérifiez la connexion, puis rechargez la page.</p>"};
const wait=()=>new Promise(r=>setTimeout(r,16)),prog=(v,t)=>{$('pb').style.width=v+'%';$('pt').textContent=t};
// ---------- plan enregistré ----------
// Ce qui a changé par rapport au magasin dessiné : items = { repère : [x, z, rotation] }, edits = { repère : { n nom, p prix, t note, c couleur, h retiré } },
// titles = { r1 titre de salle, b1 nom du bouton, v0 texte de visite }, added = [[repère, modèle]]. Le repère sert d'identifiant : ne jamais renuméroter un meuble.
// Dans le logiciel de gestion, window.MAGASIN_API donne l'adresse d'enregistrement ; sinon, le plan reste sur l'appareil.
const API=window.MAGASIN_API||'',LOCAL='magasin-plan';let planVersion=0;const VIDE=()=>({items:{},edits:{},titles:{},added:[]});
async function loadPlan(){try{let d;if(API){const r=await fetch(API,{cache:'no-store',signal:AbortSignal.timeout(7000)});if(!r.ok)throw 0;d=await r.json();planVersion=d.version||0}else{d=JSON.parse(localStorage.getItem(LOCAL)||'{}');if(!d.items)d={items:d}}return Object.assign(VIDE(),d)}catch(e){return Object.assign(VIDE(),{error:!!API})}}
async function savePlan(plan){if(!API){try{localStorage.setItem(LOCAL,JSON.stringify(plan));return{ok:1,text:'Magasin enregistré sur cet appareil.'}}catch(e){return{text:"Cet appareil n'autorise pas l'enregistrement."}}}
 try{const r=await fetch(API,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:planVersion,...plan}),signal:AbortSignal.timeout(16000)}),d=await r.json().catch(()=>({}));if(r.ok){planVersion=d.version;return{ok:1,text:"Magasin enregistré pour toute l'équipe."}}return{text:d.error||"Le plan n'a pas pu être enregistré."}}catch(e){return{text:'Pas de connexion : vos changements sont toujours là, réessayez.'}}}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
async function start(){
 if(!T||!T.OrbitControls)return fail();let R;try{R=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})}catch(e){return fail()}
 const stage=$('stage'),scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.1,600);
 R.setPixelRatio(Math.min(devicePixelRatio,mob.matches?1.6:2));R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.02;R.localClippingEnabled=true;
 R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.shadowMap.autoUpdate=false;stage.prepend(R.domElement);
 try{await Promise.race([document.fonts.load('900 60px Archivo'),new Promise(r=>setTimeout(r,1500))])}catch(e){}
 const saved=loadPlan();prog(8,'Matières et sols');await wait();Kit.mats();const{M,Item}=Kit;
 // reflets : petit studio lumineux
 {const env=new T.Scene();env.background=new T.Color(0x4c4946);const q=(w,h,x,y,z,c,k)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(k),side:2}));m.position.set(x,y,z);m.lookAt(0,0,0);env.add(m)};
  q(9,5,0,1.5,-8,0xdcebff,4.2);q(5,5,8,2,2,0xdcebff,2);q(4,2,-3,7,2,0xfff1dc,5);q(4,2,4,7,-2,0xfff1dc,5);q(30,30,0,-6,0,0x8a7360,.55);const pm=new T.PMREMGenerator(R);scene.environment=pm.fromScene(env,.04).texture;pm.dispose()}
 const hemi=new T.HemisphereLight(0xffffff,0xd8cec2,.22);scene.add(hemi);const sun=new T.DirectionalLight(0xfff2de,1.35);sun.position.set(-34,42,-22);sun.target.position.set(-10.8,0,5.3);scene.add(sun,sun.target);sun.castShadow=true;
 const ms=mob.matches?2048:4096;sun.shadow.mapSize.set(ms,ms);Object.assign(sun.shadow.camera,{left:-25,right:25,top:22,bottom:-22,near:5,far:110});sun.shadow.bias=-.0004;sun.shadow.normalBias=.035;sun.shadow.radius=3;
 const W=Salles;
 prog(16,'Murs et vitrines');await wait();const walls=W.murs();
 for(const[i,f,t]of[[1,'bazar','Salle 1 : bazar'],[2,'showroom','Salle 2 : canapés et salle à manger'],[3,'literie','Salle 3 : literie et canapés'],[4,'tapis','Salle des tapis']]){prog(8+i*17,t);await wait();W[f]()}
 prog(80,'Façade et parking');await wait();const outside=W.facade().concat(Exterieur());
 prog(86,'Assemblage');await wait();
 const pickables=[],by={};const ceil=new T.Group();scene.add(ceil);for(const d of W.decor){const g=d.build(d.o.haut?ceil:scene);if(d.o.devant)W.devant=g}
 for(const it of W.items){it.g=it.build(scene);pickables.push(it.g);by[it.ref]=it;const b=it.box=new T.Box3().setFromObject(it.g);it.ctr=b.getCenter(new T.Vector3())}
 const extra=(m,w,h,x,y,z,r,tilt)=>{const e=new T.Mesh(new T.PlaneGeometry(w,h),m);e.position.set(x,y,z);e.rotation.set(tilt||0,r,0,'YXZ');e.receiveShadow=true;scene.add(e);const b=new T.Mesh(new T.BoxGeometry(w+.03,h+.03,.03),new T.MeshStandardMaterial({color:0xe7e0d5,clippingPlanes:m.clippingPlanes}));b.position.z=-.018;e.add(b);return e};
 for(const a of walls.extra)extra(...a);
 {const it=by.B16;[[0,1.15,1.5,-29.1,.78,3.25,Math.PI/2]].forEach(([k,w,h,x,y,z,r])=>{const e=extra(Kit.pic(Kit.arches(k),512,640,false),w,h,x,y,z,r,-.16);e.castShadow=true;it.g.attach(e)});it.box=new T.Box3().setFromObject(it.g);it.ctr=it.box.getCenter(new T.Vector3())}
 for(const it of W.items){it.home=[it.ctr.x,it.ctr.z,0];it.nom0=it.name;it.prix='';it.base=it.g.children.map(m=>m.material);it.pos=it.home.slice();it.size=it.box.getSize(new T.Vector3());it.feet=[];it.room0=it.room}
 const FS=[];for(const f of Kit.feet){const o=by[f[5]];o?o.feet.push(f):FS.push(f)}
 // place un objet : centre en x, z et rotation autour de son centre
 const place=(o,p,lift=0)=>{const[x,z,r]=p,c=Math.cos(r),s=Math.sin(r),[a,b]=o.home;o.pos=[x,z,r];o.g.rotation.y=r;o.g.position.set(x-(c*a+s*b),lift,z-(-s*a+c*b));o.g.updateMatrixWorld(true);o.box.setFromObject(o.g);o.ctr.set(x,(o.box.min.y+o.box.max.y)/2,z);o.room=rm(x,z)||o.room0};
 const quad=(o,f)=>{const[x,z,r]=o.pos,c=Math.cos(r),s=Math.sin(r),a=(f[0]+f[2])/2-o.home[0],b=(f[1]+f[3])/2-o.home[1];return[x+c*a+s*b,z-s*a+c*b,(f[2]-f[0])/2,(f[3]-f[1])/2,r]};
 // sols
 const ground=(m,x0,z0,x1,z1,y=0)=>{const g=new T.PlaneGeometry(x1-x0,z1-z0),u=g.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,x0+u.getX(i)*(x1-x0)+50,z0+(1-u.getY(i))*(z1-z0)+50);const p=new T.Mesh(g,M[m]);p.rotation.x=-Math.PI/2;p.position.set((x0+x1)/2,y,(z0+z1)/2);p.receiveShadow=true;scene.add(p);return p};
 const e=.1;ground('floorOak',W.S1.x0,W.N,W.S1.x1,W.S1.z1);ground('floorTile',W.S2.x0,W.N,W.S2.x1,W.S2.z1);ground('floorTile',-12,W.EN.z1,W.S2.x0,W.S2.z1);ground('floorSlate',W.EN.x0,W.N,-6.7,W.EN.z1,.004);ground('floorDark',W.S3.x0,W.S3.z0,W.S3.x1,W.S3.z1);ground('floorOak',W.R4.x0,W.R4.z0,W.R4.x1,W.R4.z1);ground('floorGrey',W.AL.x0,W.AL.z0,W.AL.x1,W.AL.z1);
 const base=new Item('',{nofoot:1});for(const b of[[W.S1.x0,W.N,-12,W.S1.z1],[-12,W.N,W.S2.x0,W.EN.z1],[W.S2.x0,W.N,W.S2.x1,W.S2.z1],[-12,W.EN.z1,W.S2.x0,W.S2.z1],[W.S3.x0,W.S3.z0,W.S3.x1,W.S3.z1],[W.R4.x0,W.R4.z0,W.R4.x1,W.R4.z1],[W.AL.x0,W.AL.z0,W.AL.x1,W.AL.z1],[-29.5,5.2,-28.05,9.2]])base.box(b[2]-b[0]+.2,.35,b[3]-b[1]+.2,(b[0]+b[2])/2,-.37,(b[1]+b[3])/2,'paint',0xf2ede4);base.build(scene);
 // tranche des murs coupés
 const capG=new T.Group();{const a=new Item('',{nofoot:1,noshadow:1});for(const[x0,z0,x1,z1,d]of W.caps)a.box(x1-x0,.004,z1-z0,(x0+x1)/2,1.195,(z0+z1)/2,'paint',d?0x18181a:0xffffff);capG.add(a.build(scene));scene.add(capG)}
 // ombres de contact
 const BX=-34,BZ=-26,BW=47,BH=49,AK=mob.matches?36:52,aoC=document.createElement('canvas'),aoT=new T.CanvasTexture(aoC);aoC.width=BW*AK;aoC.height=BH*AK;
 function ombres(){const x=aoC.getContext('2d'),k=AK;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,aoC.width,aoC.height);x.fillStyle='#000';x.shadowColor='rgba(25,12,4,.85)';x.shadowBlur=k*.26;x.shadowOffsetX=1e4;
  for(const[a,b,c,d]of FS)if(b>-13.9&&c<8.2&&d<21.3&&a>-30.4&&!(a>0&&b>10.6))x.fillRect((a-BX)*k-1e4,(b-BZ)*k,(c-a)*k,(d-b)*k);
  for(const o of W.items)if(!o.off)for(const f of o.feet){const[X,Z,w,h,r]=quad(o,f);x.setTransform(1,0,0,1,(X-BX)*k-1e4,(Z-BZ)*k);x.rotate(-r);x.fillRect(-w*k,-h*k,2*w*k,2*h*k)}aoT.needsUpdate=true}
 {const p=new T.Mesh(new T.PlaneGeometry(BW,BH),new T.MeshBasicMaterial({map:aoT,transparent:true,opacity:.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));p.rotation.x=-Math.PI/2;p.position.set(BX+BW/2,.007,BZ+BH/2);p.renderOrder=1;scene.add(p)}
 // plafonds
 ceil.add(W.plafond().build(scene));const top=(m,x0,z0,x1,z1,y)=>{const p=ground(m,x0,z0,x1,z1,y);p.rotation.x=Math.PI/2;p.receiveShadow=false;ceil.add(p)};
 top('ceilLines',W.S1.x0,W.N,-12,W.S1.z1,3.4);top('ceilPlain',W.S3.x0,W.S3.z0,W.S3.x1,W.S3.z1,2.95);top('ceilPlain',-12,W.N,W.S2.x1,W.S2.z1,W.MH);
 const out=new T.Group();out.visible=false;scene.add(out);{const p=ground('asphalt',-200,-200,200,200,-.31);out.add(p);const s=new T.Mesh(new T.SphereGeometry(260,48,24),new T.MeshBasicMaterial({map:Kit.skyTex(),side:T.BackSide,toneMapped:false}));s.position.set(-11,0,0);out.add(s)}
 for(const a of outside)ceil.add(extra(...a));
 const halo=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color:0xffd60a,transparent:true,opacity:.85,toneMapped:false}));halo.rotation.x=-Math.PI/2;halo.position.y=.013;halo.visible=false;halo.renderOrder=2;scene.add(halo);
 const spot=new T.Mesh(new T.RingGeometry(.2,.27,40),new T.MeshBasicMaterial({color:0xffd60a,toneMapped:false,transparent:true}));spot.rotation.x=-Math.PI/2;spot.position.y=.02;spot.visible=false;scene.add(spot);
 prog(94,'Derniers réglages');await wait();

 // ---------- panneau ----------
 const isNum=o=>/^(\d+|L\d+)$/.test(o.ref)&&o.name==o.nom0,salle=r=>r?W.rooms[r-1].court:'Dehors',tags=$('tags');let rt=[],els=[];
 W.rooms.forEach(r=>{r.n0=r.n;r.court0=r.court=r.id<4?'Salle '+r.id:'Tapis'});const VISITE0=TOUR.map(s=>s[3]);
 function panneau(){let html='';const ordre=(p,q)=>p.ref.localeCompare(q.ref,'fr',{numeric:true});
  for(const r of W.rooms){html+=`<section data-room="${r.id}"><h2><b>${r.id}</b>${esc(r.n)}</h2>`;for(const c in CAT){const L=W.items.filter(i=>!i.off&&i.room==r.id&&i.cat==c);if(!L.length)continue;if(r.id>1||c!='r')html+=`<h3>${CAT[c]}</h3>`;const N=L.filter(isNum).sort(ordre),M=L.filter(o=>!isNum(o));
   if(M.length)html+=`<div class="l">${M.map(o=>`<button data-r="${o.ref}"><b>${o.ref}</b><span>${esc(o.name)}${o.prix?`<small>${esc(o.prix)}</small>`:''}</span></button>`).join('')}</div>`;if(N.length)html+=`<div class="n">${N.map(o=>`<button data-r="${o.ref}" aria-label="${esc(o.name)} ${o.ref}">${o.ref}</button>`).join('')}</div>`}html+='</section>'}
  $('items').innerHTML=html;$('rooms').innerHTML=`<button data-room="0">Tout</button>`+W.rooms.map(r=>`<button data-room="${r.id}">${esc(r.court)}</button>`).join('');
  tags.innerHTML=W.rooms.map(r=>`<button class="rm" tabindex="-1" data-room="${r.id}"><b>${r.id}</b><span>${esc(r.n)}</span><em>${esc(r.court)}</em><u hidden></u></button>`).join('')+W.items.map(o=>`<button tabindex="-1" data-r="${o.ref}"><b>${o.ref}</b>${isNum(o)?'':`<span>${esc(o.name)}</span>`}</button>`).join('');
  rt=W.rooms.map((r,i)=>({e:tags.children[i],r}));els=W.items.map((o,i)=>({e:tags.children[i+W.rooms.length],o}));direct&&direct.salles();press();marqueSel()}

 // ---------- état et caméras ----------
 let direct=null;const ctl=new T.OrbitControls(cam,R.domElement);ctl.maxPolarAngle=1.35;ctl.minDistance=2;ctl.maxDistance=200;ctl.screenSpacePanning=false;ctl.enableDamping=false;
 let mode='3d',room=0,sel=null,show=true,dirty=true,anim=null;const walk={x:0,z:0,yaw:0,pitch:0,y:1.62,fov:72,path:null};const v=new T.Vector3();
 const draw=()=>{dirty=true};ctl.addEventListener('change',draw);R.domElement.addEventListener('pointerdown',()=>{anim=null});
 const c2=new T.PerspectiveCamera();
 function fit(dir,t,pts,m=[.93,.84,.78]){c2.copy(cam);dir=dir.clone().normalize();for(let d=3;d<200;d+=.5){c2.position.copy(t).addScaledVector(dir,d);c2.lookAt(t);c2.updateMatrixWorld();if(pts.every(p=>{v.copy(p).project(c2);return v.z<1&&Math.abs(v.x)<m[0]&&v.y<m[1]&&v.y>-m[2]}))break}return c2.position.clone()}
 function frame(dir,t,P){t=t.clone();let p=fit(dir,t,P);for(let k=0;k<3;k++){c2.copy(cam);c2.position.copy(p);c2.lookAt(t);c2.updateMatrixWorld();let a=9,b=-9,c=9,d=-9;for(const q of P){v.copy(q).project(c2);a=Math.min(a,v.x);b=Math.max(b,v.x);c=Math.min(c,v.y);d=Math.max(d,v.y)}
  v.set((a+b)/2,(c+d)/2-.03,.5).unproject(c2).sub(p);const s=-p.y/v.y;t.set(p.x+v.x*s,0,p.z+v.z*s);p=fit(dir,t,P)}return[p,t]}
 const pts=(b,h=1.2)=>{const a=[];for(const x of[b.x0,b.x1])for(const z of[b.z0,b.z1])for(const y of[0,h])a.push(new T.Vector3(x,y,z));return a};
 const ALL=[...pts({x0:-30.2,x1:-11.6,z0:-13.7,z1:-11},1),...pts(W.S1),...pts(W.S2),...pts(W.S3)];
 const QUAI=pts({x0:-10.4,x1:10,z0:-21.2,z1:-11},3.4),HAUT=[new T.Vector3(-25,5,-13.7),new T.Vector3(-2,9,-20)];
 function fly(p,t,now){if(now||still.matches){cam.position.copy(p);ctl.target.copy(t);ctl.update();draw();return}const p0=cam.position.clone(),t0=ctl.target.clone(),s=performance.now();anim=n=>{const k=Math.min(1,(n-s)/900),q=k*k*(3-2*k);cam.position.lerpVectors(p0,p,q);ctl.target.lerpVectors(t0,t,q);ctl.update();draw();if(k>=1)anim=null}}
 function setWalk(on){if(direct)direct.taille(on);const was=mode=='walk';if(on==was&&ceil.visible==on)return;ceil.visible=out.visible=on;capG.visible=!on;Kit.setCut(on?99:1.2);sun.intensity=on?.28:1.5;hemi.intensity=on?.5:.3;R.toneMappingExposure=on?.94:1.04;ctl.enabled=!on;document.body.classList.toggle('walking',on);R.shadowMap.needsUpdate=true}
 const press=()=>{for(const[i,k]of[['v3d','3d'],['vtop','top'],['vwalk','walk']])$(i).setAttribute('aria-pressed',k==mode);document.querySelectorAll('#rooms [data-room]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.room==room));document.querySelectorAll('#items section').forEach(s=>s.hidden=room&&+s.dataset.room!=room)};const marqueSel=()=>document.querySelectorAll('#items [data-r]').forEach(b=>{const on=b.dataset.r===sel;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 function view(m,r=room,now){endTour();setWalk(false);mode=m;room=r;cam.fov=32;cam.updateProjectionMatrix();press();const o=r&&W.rooms[r-1],b=o?o.b:null,t=b?new T.Vector3((b.x0+b.x1)/2,0,(b.z0+b.z1)/2+(m=='3d'?.6:0)):new T.Vector3(-10.8,0,m=='3d'?6:5.3),port=cam.aspect<.95;
  fly(...frame(m=='top'?new T.Vector3(0,1,.001):new T.Vector3(port?-.1:.14,1,port?.55:.62),t,b?pts(b):direct&&direct.on?ALL.concat(QUAI,m=='3d'?HAUT:[]):ALL),now)}
 // obstacles et chemins
 const gs=.1,GX=-46,GZ=-42,gw=700,gh=780,occ=new Uint8Array(gw*gh),occ0=new Uint8Array(gw*gh).fill(1),mur=new Uint8Array(gw*gh).fill(1);
 const marque=(A,[X,Z,w,h,r],m,fn)=>{w+=m;h+=m;const c=Math.cos(r),s=Math.sin(r),ex=Math.abs(c)*w+Math.abs(s)*h,ez=Math.abs(s)*w+Math.abs(c)*h;for(let j=Math.max(0,Math.ceil((Z-ez-GZ)/gs));j<=Math.min(gh-1,(Z+ez-GZ)/gs);j++)for(let i=Math.max(0,Math.ceil((X-ex-GX)/gs));i<=Math.min(gw-1,(X+ex-GX)/gs);i++){const x=GX+i*gs-X,z=GZ+j*gs-Z;if(Math.abs(c*x-s*z)<=w+1e-6&&Math.abs(s*x+c*z)<=h+1e-6)fn?fn(A[j*gw+i]):A[j*gw+i]=1}};
 {const N0=W.N-.35,dans=(x,z,R0,dehors)=>{const inB=(b)=>x>b.x0+R0&&x<b.x1-R0&&z>b.z0+R0&&z<b.z1-R0;return inB(W.S1)||inB({x0:-12.5,x1:-7,z0:W.N,z1:W.EN.z1})||inB(W.S2)||inB({x0:W.ME.x0,x1:-7,z0:W.ME.z0,z1:W.ME.z1})||inB(W.S3)||inB(W.R4)||inB(W.AL)||(x>-18.75&&x<-17.65&&z>4.8&&z<5.8)||(x>-14.2&&x<-12.4&&z>4.8&&z<5.6)||(x>-24.3&&x<-23.1&&z>10&&z<11)||(x>-6&&x<-1.65&&z>10&&z<11)||dehors&&((x>-45&&x<22.5&&z>-41&&z<N0)||(x>8.6&&x<22.5&&z>-41&&z<34)||(x>.45&&x<22.5&&z>10.9&&z<21.5)||(x>-19.5&&x<-17.65&&z>-12&&z<-9.8))};
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const x=GX+i*gs,z=GZ+j*gs;if(dans(x,z,.13,1))occ0[j*gw+i]=0;if(dans(x,z,0))mur[j*gw+i]=0}
  for(const[a,b,c,d,h]of FS)if(h>=.14){const q=[(a+c)/2,(b+d)/2,(c-a)/2,(d-b)/2,0];marque(occ0,q,.13);marque(mur,q,0)}}
 function obstacles(){occ.set(occ0);for(const o of W.items)if(!o.off)for(const f of o.feet)if(f[4]>=.14)marque(occ,quad(o,f),.13);if(direct)for(const q of direct.quads())marque(occ,q,.13)}
 const dansMur=o=>{let n=0;for(const f of o.feet)marque(mur,quad(o,f),0,v=>{n+=v});return n};for(const o of W.items)o.mur0=dansMur(o);
 // deux empreintes se touchent-elles ? (axes séparateurs, avec 6 cm de tolérance)
 const touche=(p,q)=>{const t=.06;for(const r of[p[4],q[4]])for(const a of[r,r+Math.PI/2]){const ux=Math.cos(a),uz=-Math.sin(a),e=m=>Math.max(0,m[2]-t/2)*Math.abs(ux*Math.cos(m[4])-uz*Math.sin(m[4]))+Math.max(0,m[3]-t/2)*Math.abs(ux*Math.sin(m[4])+uz*Math.cos(m[4]));if(Math.abs((p[0]-q[0])*ux+(p[1]-q[1])*uz)>=e(p)+e(q))return false}return true};
 const gene=o=>{const A=o.feet.map(f=>quad(o,f));for(const k of W.items){if(k===o||k.off||!k.feet.length||k.box.min.x>o.box.max.x||k.box.max.x<o.box.min.x||k.box.min.z>o.box.max.z||k.box.max.z<o.box.min.z)continue;if(k.feet.some(f=>{const q=quad(k,f);return A.some(p=>touche(p,q))}))return k}return null};
 const refait=()=>{ombres();obstacles();R.shadowMap.needsUpdate=true;draw()};
 const cell=(x,z)=>[Math.round((x-GX)/gs),Math.round((z-GZ)/gs)],free=(x,z)=>{const[i,j]=cell(x,z);return i>=0&&j>=0&&i<gw&&j<gh&&!occ[j*gw+i]};
 const near=(x,z)=>{if(free(x,z))return[x,z];for(let r=1;r<40;r++)for(let a=0;a<24;a++){const X=x+Math.cos(a/24*6.283)*r*.12,Z=z+Math.sin(a/24*6.283)*r*.12;if(free(X,Z))return[X,Z]}return null};
 const clear=(a,b)=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(d/.07);for(let i=1;i<n;i++)if(!free(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n))return false;return true};
 function route(x0,z0,x1,z1){const A=near(x0,z0),B=near(x1,z1);if(!A||!B)return null;const[ai,aj]=cell(...A),[bi,bj]=cell(...B),S=aj*gw+ai,E=bj*gw+bi,D=new Float32Array(gw*gh).fill(1e9),P=new Int32Array(gw*gh).fill(-1),H=[[0,S]];D[S]=0;
  const up=q=>{H.push(q);let i=H.length-1;while(i){const p=(i-1)>>1;if(H[p][0]<=H[i][0])break;[H[p],H[i]]=[H[i],H[p]];i=p}},pop=()=>{const t=H[0],l=H.pop();if(H.length){H[0]=l;let i=0;for(;;){let k=2*i+1;if(k>=H.length)break;if(k+1<H.length&&H[k+1][0]<H[k][0])k++;if(H[i][0]<=H[k][0])break;[H[i],H[k]]=[H[k],H[i]];i=k}}return t};
  while(H.length){const[,n]=pop();if(n==E)break;const i=n%gw,j=(n/gw)|0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){if(!a&&!b)continue;const I=i+a,J=j+b,m=J*gw+I;if(I<0||J<0||I>=gw||J>=gh||occ[m]||(a&&b&&(occ[j*gw+I]||occ[J*gw+i])))continue;const d=D[n]+Math.hypot(a,b);if(d<D[m]-1e-4){D[m]=d;P[m]=n;up([d+Math.hypot(I-bi,J-bj),m])}}}
  if(P[E]<0&&S!=E)return null;const L=[B];for(let n=E;n!=S&&n>=0;n=P[n])L.push([GX+(n%gw)*gs,GZ+((n/gw)|0)*gs]);L.push([x0,z0]);L.reverse();const O=[L[0]];let i=0;while(i<L.length-1){let k=Math.min(L.length-1,i+130);while(k>i+1&&!clear(L[i],L[k]))k--;O.push(L[k]);i=k}return O}
 function enter(x,z,yaw,pitch=-4,fov){anim=null;setWalk(true);mode='walk';Object.assign(walk,{x,z,yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,path:null,turn:null,fov:fov||(cam.aspect<.8?82:68)});halo.visible=false;press();draw()}
 function walkTo(x,z,done,speed=2.4){const p=route(walk.x,walk.z,x,z);if(!p){if(done)done();return false}walk.path={p,i:1,speed,done};return true}

 // ---------- visite guidée ----------
 let tour=null;function endTour(){if(!tour)return;clearTimeout(tour.t);tour=null;walk.path=null;walk.turn=null;$('cap').hidden=true;$('vtour').textContent='Visite guidée'}
 function nextStop(){if(!tour)return;const s=TOUR[tour.i];if(!s){endTour();return}$('cap').hidden=false;$('cap').textContent=s[3];const look=()=>{if(!tour)return;walk.turn=s[2]*Math.PI/180;tour.t=setTimeout(()=>{if(tour){tour.i++;nextStop()}},still.matches?3500:3800)};
  if(tour.i==0||still.matches){Object.assign(walk,{x:s[0],z:s[1],yaw:s[2]*Math.PI/180,pitch:-.07});draw();look()}else walkTo(s[0],s[1],look,2.3)}
 $('vtour').onclick=()=>{if(tour)return endTour();select(null);enter(TOUR[0][0],TOUR[0][1],TOUR[0][2]);tour={i:0};$('vtour').textContent='Arrêter';nextStop()};

 // ---------- sélection ----------
 const cadre=o=>{halo.position.set(o.pos[0],.013,o.pos[1]);halo.rotation.set(-Math.PI/2,0,o.pos[2]);halo.scale.set(o.size.x+.3,o.size.z+.3,1);halo.material.color.setHex(edit&&(gene(o)||dansMur(o)>o.mur0+6)?0xff3b30:0xffd60a)};
 const nom=o=>isNum(o)&&o.name=='Table'||o.name=='Lit'?o.name+' '+o.ref:o.name;const m2=v=>v.toFixed(2).replace('.',',');
 function fiche(o){$('cn').textContent=nom(o);$('cr').textContent=`${o.room?salle(o.room):'Dehors'}, repère ${o.ref} · ${m2(o.size.x)} × ${m2(o.size.z)} m`;$('cp').textContent=edit?'':o.prix;$('ct').textContent=edit?'':o.note;$('cp').hidden=edit||!o.prix;$('ct').hidden=edit||!o.note}
 function select(r,move){champFini();sel=r;const o=r&&by[r];marqueSel();halo.visible=!!o&&mode!='walk';$('card').hidden=!o;if(o&&direct)direct.ferme();
  if(o){const s=o.box.getSize(new T.Vector3());cadre(o);fiche(o);$('outils').hidden=!edit;if(edit){$('fn').value=o.name;$('fp').value=o.prix;$('ft').value=o.note;$('fc').value=o.teinte||couleur(o);$('fc0').disabled=!o.teinte}
   if(move){endTour();setWalk(false);if(edit)mode='top';else if(mode!='top')mode='3d';cam.fov=32;cam.updateProjectionMatrix();if(room&&room!=o.room)room=o.room;press();halo.visible=true;const t=o.ctr.clone();t.y=.4;fly(fit(edit?new T.Vector3(0,1,.001):new T.Vector3(o.room==2&&(o.cat=='s')?-.7:.3,1.05,o.room==3&&/K[123]/.test(r)?-.85:.85),t,pts((m=>({x0:t.x-s.x/2-m,x1:t.x+s.x/2+m,z0:t.z-s.z/2-m,z1:t.z+s.z/2+m}))(edit?3.5:1.3))),t)}}draw()}
 $('cx').onclick=()=>select(null);$('cw').onclick=()=>{const o=by[sel];if(!o)return;let best=null;for(let a=0;a<32;a++){const q=a/32*6.283,s=o.box.getSize(new T.Vector3()),d=Math.max(s.x,s.z)/2+1.5;for(const k of[1,.8,.65]){const x=o.ctr.x+Math.cos(q)*d*k,z=o.ctr.z+Math.sin(q)*d*k;if(free(x,z)&&rm(x,z)==o.room){const sc=k;if(!best||sc>best[2])best=[x,z,sc]}}}if(best){endTour();enter(best[0],best[1],Math.atan2(o.ctr.x-best[0],-(o.ctr.z-best[1]))*180/Math.PI,-12)}};
 const rm=(x,z)=>z<W.N||x>8||x>.1&&z>10.5?0:z>10.44?3:z>5.2&&x<-14.4?4:x<-12?1:2;
 $('items').addEventListener('click',e=>{const b=e.target.closest('[data-r]');if(b){select(b.dataset.r,true);if(mob.matches)scrollTo({top:0,behavior:'smooth'})}});
 tags.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.room)view(edit?'top':'3d',+b.dataset.room);else select(b.dataset.r)});
 $('rooms').onclick=e=>{const b=e.target.closest('[data-room]');if(!b)return;const r=+b.dataset.room;select(null);if(direct)direct.ferme();if(mode=='walk'&&r){endTour();const s=[[-18.6,-8.3,190],[-9.6,-7.2,96],[-5,11.2,215],[-18.3,6.3,215]][r-1];room=r;enter(...s)}else view(mode=='top'?'top':'3d',r)};
 $('v3d').onclick=()=>{view('3d');select(null)};$('vtop').onclick=()=>{view('top');select(null)};$('vwalk').onclick=()=>{endTour();select(null);const s=[[-13.6,-7.2,90],[-18.6,-8.3,190],[-9.6,-7.2,96],[-5,11.2,215],[-18.3,6.3,215]][room];enter(...s)};
 $('vout').onclick=()=>{endTour();select(null);room=0;enter(-19.5,-24.2,172,9)};
 $('lab').onclick=()=>{show=!show;$('lab').setAttribute('aria-pressed',show);draw()};

 // ---------- modifier le magasin ----------
 var edit=false;let hist=[],enCours=null,ref0='',tm=0,avantChamp=null;
 // couleur : la matière principale du meuble est teintée, le reste ne change pas
 const couleur=(()=>{const P={fabric:6,wood:2,paint:1.6,gloss:1.2,stone:1.2,slat:1,metal:.6,marb:.6,pack:.1};return o=>{if(!o.moy){let best=0;o.mp=-1;o.g.children.forEach((m,i)=>{const c=m.geometry&&m.geometry.attributes.color;if(!c||!o.base[i])return;const k=c.count*(P[o.base[i].name]||0);if(k>best){best=k;o.mp=i}});const c=o.mp<0?null:o.g.children[o.mp].geometry.attributes.color,s=[0,0,0];if(c)for(let i=0;i<c.count;i++){s[0]+=c.getX(i);s[1]+=c.getY(i);s[2]+=c.getZ(i)}o.moy=s.map(v=>Math.max(.015,v/(c?c.count:1)))}return'#'+new T.Color(...o.moy).convertLinearToSRGB().getHexString()}})();
 const teinte=(o,c)=>{c=c||'';if((o.teinte||'')===c)return;couleur(o);if(o.mp<0)return;const m=o.g.children[o.mp];if(o.teinte)m.material.dispose();o.teinte=c;if(!c){m.material=o.base[o.mp];return}m.material=o.base[o.mp].clone();m.material.clippingPlanes=o.base[o.mp].clippingPlanes;const t=new T.Color(c).convertSRGBToLinear();m.material.color.setRGB(t.r/o.moy[0],t.g/o.moy[1],t.b/o.moy[2])};
 // copie d'un meuble : mêmes formes, place et fiche à lui
 const copie=(ref,de)=>{const s=by[de];if(!s)return null;const o={ref,copie:true,de:s.copie?s.de:s.ref,cat:s.cat,room:s.room,room0:s.room0,nom0:s.nom0,name:s.nom0,prix:'',note:'',home:s.home.slice(),size:s.size,feet:s.feet,mur0:s.mur0,base:s.base,box:new T.Box3(),ctr:new T.Vector3()};o.g=s.g.clone();o.g.userData.ref=ref;o.g.children.forEach((m,i)=>{if(s.base[i])m.material=s.base[i]});scene.add(o.g);W.items.push(o);by[ref]=o;pickables.push(o.g);place(o,o.home);return o};
 const etat=()=>{const p=VIDE();for(const o of W.items){if(o.copie){if(o.off)continue;p.added.push([o.ref,o.de])}if(o.copie||o.pos.some((v,i)=>Math.abs(v-o.home[i])>.004))p.items[o.ref]=o.pos.map(v=>Math.round(v*1e3)/1e3);const e={};if(o.name!=o.nom0)e.n=o.name;if(o.prix)e.p=o.prix;if(o.note)e.t=o.note;if(o.teinte)e.c=o.teinte;if(o.off)e.h=1;if(Object.keys(e).length)p.edits[o.ref]=e}
  for(const r of W.rooms){if(r.n!=r.n0)p.titles['r'+r.id]=r.n;if(r.court!=r.court0)p.titles['b'+r.id]=r.court}TOUR.forEach((s,i)=>{if(s[3]!=VISITE0[i])p.titles['v'+i]=s[3]});return p},change=()=>JSON.stringify(etat())!==ref0;
 const applique=q=>{const p=Object.assign(VIDE(),q),la=new Set(p.added.map(a=>a[0]));for(const[r,de]of p.added)if(!by[r])copie(r,de);
  for(const o of W.items){const e=p.edits[o.ref]||{};o.off=!!e.h||!!o.copie&&!la.has(o.ref);o.g.visible=!o.off;o.name=e.n||o.nom0;o.prix=e.p||'';o.note=e.t||'';teinte(o,e.c);place(o,Array.isArray(p.items[o.ref])?p.items[o.ref]:o.home);if(!o.off&&dansMur(o)>o.mur0+6)place(o,o.home)}
  for(const r of W.rooms){r.n=p.titles['r'+r.id]||r.n0;r.court=p.titles['b'+r.id]||r.court0}TOUR.forEach((s,i)=>{s[3]=p.titles['v'+i]||VISITE0[i]});if(sel&&(!by[sel]||by[sel].off))sel=null;panneau();if(sel)select(sel);else{$('card').hidden=true;halo.visible=false}};
 const dire=(t,ms=3200)=>{clearTimeout(tm);$('toast').textContent=t;$('toast').hidden=false;tm=setTimeout(()=>$('toast').hidden=true,ms)};
 const vierge=JSON.stringify(VIDE()),boutons=()=>{$('undo').disabled=!hist.length;$('reset').disabled=JSON.stringify(etat())==vierge;$('save').disabled=!change()};
 const garde=()=>{hist.push(etat());if(hist.length>60)hist.shift()};
 const fini=o=>{refait();if(sel){cadre(by[sel]);fiche(by[sel])}boutons();const k=o&&gene(o);if(k)dire(`Attention, ça touche « ${nom(k)} » (${k.ref}).`)};
 function bouge(o,p){const av=o.pos.slice(),r=o.room;garde();place(o,p);if(dansMur(o)>o.mur0+6){place(o,av);hist.pop();dire('Il y a un mur ici, ça ne passe pas.');cadre(o);draw();return}if(o.room!=r)panneau();fini(o)}
 // champs de la fiche : un seul « Annuler » par champ modifié
 const champ=(id,fn)=>{const c=$(id);c.addEventListener('focus',()=>{avantChamp=etat()});c.addEventListener('input',()=>{const o=by[sel];if(!o)return;if(!avantChamp)avantChamp=etat();fn(o,c.value);panneau();fiche(o);$('fc0').disabled=!o.teinte;boutons();draw()});for(const t of['blur','change'])c.addEventListener(t,()=>champFini())};
 function champFini(){if(avantChamp&&JSON.stringify(avantChamp)!=JSON.stringify(etat())){hist.push(avantChamp);boutons()}avantChamp=null}
 const net=v=>v.replace(/\s+/g,' ').trim();
 champ('fn',(o,v)=>o.name=net(v)||o.nom0);champ('fp',(o,v)=>o.prix=net(v));champ('ft',(o,v)=>o.note=net(v));champ('fc',(o,v)=>teinte(o,v));
 $('fc0').onclick=()=>{const o=by[sel];if(!o||!o.teinte)return;garde();teinte(o,'');$('fc').value=couleur(o);$('fc0').disabled=true;boutons();draw()};
 $('plusf').onclick=()=>{const h=$('champs').hidden;$('champs').hidden=!h;$('plusf').setAttribute('aria-expanded',h)};
 const libre=(o,x,z)=>{for(let k=0;k<420;k++){const a=k*2.4,d=.16*Math.sqrt(k)*1.6,X=Math.round((x+Math.cos(a)*d)*20)/20,Z=Math.round((z+Math.sin(a)*d)*20)/20;if(!rm(X,Z))continue;place(o,[X,Z,o.pos[2]]);if(dansMur(o)<=2&&!gene(o))return true}place(o,[x,z,o.pos[2]]);return false};
 function ajoute(de,x,z,s){const n=1+Math.max(0,...W.items.filter(o=>o.copie).map(o=>+o.ref.slice(1)));if(n>999)return;const av=etat(),o=copie('Z'+n,de);if(!o)return;if(s){o.name=s.name;o.prix=s.prix;o.note=s.note;teinte(o,s.teinte);o.pos[2]=s.pos[2]}const ok=libre(o,x,z);if(!ok&&dansMur(o)>2){o.off=true;o.g.visible=false;dire("Il n'y a pas la place ici. Allez dans une salle plus dégagée, puis recommencez.",4500);return}hist.push(av);panneau();select(o.ref,true);refait();boutons();dire(ok?`« ${nom(o)} » ajouté. Glissez-le où vous voulez.`:`« ${nom(o)} » est ajouté, mais il touche un autre meuble : déplacez-le.`,4200)}
 $('dup').onclick=()=>{const o=by[sel];if(o)ajoute(o.ref,o.pos[0]+o.size.x*.5+.5,o.pos[1],o)};
 $('sup').onclick=()=>{const o=by[sel];if(!o)return;garde();o.off=true;o.g.visible=false;const t=nom(o);select(null);panneau();fini();dire(`« ${t} » est retiré. « Annuler » pour le remettre.`,4500)};
 // fenêtres : ajouter un meuble, changer les titres
 const MODELES=[["Canapés",['A','N','D','K3','K4','F','O','K5','K7']],["Tables et buffets",['1','2','D1','D4','V6','P','Q','R']],["Lits",['L1','L3','L6','L10','L26']],["Tables basses",['C1','C2','C3','C4']],["Décoration",['X4','X7','X8','X11','X12','X24','X26','X27']],["Bazar et tapis",['B3','B5','B8','B10','B14','T1','T6']],["Espaces",['V2','V3','V4','C5']]];
 const MN={'1':'Table marbre blanc','2':'Table noyer',D1:'Table bois, pied noir',D4:'Table ronde blanche',L1:'Lit Puffy',L3:'Lit cannelé',L6:'Lit tête arrondie',L10:'Lit capitonné',L26:'Lit anthracite'};
 const ferme=()=>{$('dlg').hidden=true;$('dlgc').innerHTML=''},ouvre=(t,h)=>{select(null);$('dlgt').textContent=t;$('dlgc').innerHTML=h;$('dlg').hidden=false;$('dlgx').focus()};$('dlgx').onclick=ferme;$('dlg').onclick=e=>{if(e.target===$('dlg'))ferme()};
 $('add').onclick=()=>{const L=W.items.filter(o=>o.off&&!o.copie);ouvre('Ajouter un meuble',(L.length?`<h3>Retirés, à remettre</h3><div class="mo">${L.map(o=>`<button data-remet="${o.ref}">${esc(nom(o))} (${o.ref})</button>`).join('')}</div>`:'')+MODELES.map(([t,R])=>`<h3>${t}</h3><div class="mo">${R.filter(r=>by[r]).map(r=>`<button data-de="${r}">${esc(MN[r]||by[r].nom0)}</button>`).join('')}</div>`).join('')+"<p>Pour un autre modèle : touchez le meuble dans le magasin, puis « Dupliquer ».</p>")};
 $('dlgc').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.de){ferme();const c=room?W.rooms[room-1].c:[ctl.target.x,ctl.target.z];ajoute(b.dataset.de,...(rm(ctl.target.x,ctl.target.z)==room&&room?[ctl.target.x,ctl.target.z]:c))}if(b.dataset.remet){ferme();const o=by[b.dataset.remet];garde();o.off=false;o.g.visible=true;panneau();select(o.ref,true);fini(o)}});
 $('tit').onclick=()=>{const c=(k,l,v,n)=>`<label>${l}<input data-k="${k}" value="${esc(v)}" maxlength="${n}"></label>`;ouvre('Titres et textes',`<form id="ftit">${W.rooms.map(r=>`<fieldset><legend>${r.id}. ${esc(r.n0)}</legend>${c('r'+r.id,'Titre',r.n,60)}${c('b'+r.id,'Nom court du bouton',r.court,24)}</fieldset>`).join('')}<fieldset><legend>Textes de la visite guidée</legend>${TOUR.map((s,i)=>c('v'+i,'Étape '+(i+1),s[3],200)).join('')}</fieldset><div class="fin"><button type="submit">Valider</button></div></form>`);
  $('ftit').onsubmit=e=>{e.preventDefault();const p=etat(),av=etat();p.titles={};for(const i of $('ftit').querySelectorAll('input')){const v=net(i.value),k=i.dataset.k,n=+k.slice(1),d=k[0]=='r'?W.rooms[n-1].n0:k[0]=='b'?W.rooms[n-1].court0:VISITE0[n];if(v&&v!=d)p.titles[k]=v}ferme();if(JSON.stringify(p)!=JSON.stringify(av)){hist.push(av);applique(p);fini();dire('Titres changés. Pensez à enregistrer.')}}};
 const tourne=d=>{const o=by[sel];if(o)bouge(o,[o.pos[0],o.pos[1],((o.pos[2]+d*Math.PI/180)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)])};
 function edition(on){endTour();if(on&&direct)direct.ouvre(false);select(null);edit=on;ferme();document.body.classList.toggle('editing',on);$('ebar').hidden=!on;$('bar').hidden=on;$('ask').hidden=true;ctl.enableRotate=!on;ctl.mouseButtons.LEFT=on?T.MOUSE.PAN:T.MOUSE.ROTATE;ctl.touches.ONE=on?T.TOUCH.PAN:T.TOUCH.ROTATE;ctl.touches.TWO=T.TOUCH.DOLLY_PAN;view(on?'top':'3d');if(on){hist=[];ref0=JSON.stringify(etat());boutons();$('champs').hidden=mob.matches;$('plusf').setAttribute('aria-expanded',!mob.matches);dire('Glissez un meuble pour le déplacer. Touchez-le pour changer son nom, son prix ou sa couleur.',6000)}}
 async function enregistre(){$('save').disabled=true;$('save').textContent='Enregistrement…';const p=etat(),r=await savePlan(p);$('save').textContent='Enregistrer';if(r.ok)ref0=JSON.stringify(p);boutons();dire(r.text,r.ok?3200:6500);return r.ok}
 $('vedit').onclick=()=>edition(true);$('save').onclick=()=>{champFini();enregistre()};$('undo').onclick=()=>{champFini();if(!hist.length)return;applique(hist.pop());fini()};$('reset').onclick=()=>{garde();applique(VIDE());fini();dire("Le magasin est revenu comme au départ. « Annuler » pour revenir en arrière.",5000)};
 $('done').onclick=()=>{champFini();if(change())$('ask').hidden=false;else edition(false)};$('asks').onclick=async()=>{if(await enregistre())edition(false);else $('ask').hidden=true};$('askn').onclick=()=>{applique(JSON.parse(ref0));refait();edition(false)};$('askc').onclick=()=>$('ask').hidden=true;
 $('tl').onclick=()=>tourne(15);$('tr').onclick=()=>tourne(-15);$('tq').onclick=()=>tourne(90);$('th').onclick=()=>{const o=by[sel];if(o)bouge(o,o.home)};
 addEventListener('beforeunload',e=>{if(edit&&change()){e.preventDefault();e.returnValue=''}});
 const touche_=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()=='z'){$('undo').click();e.preventDefault();return true}const o=sel&&by[sel],d={ArrowUp:[0,-.05],ArrowDown:[0,.05],ArrowLeft:[-.05,0],ArrowRight:[.05,0]}[e.key];if(o&&d){const k=e.shiftKey?5:1;bouge(o,[o.pos[0]+d[0]*k,o.pos[1]+d[1]*k,o.pos[2]]);e.preventDefault();return true}if(o&&e.key.toLowerCase()=='r'){tourne(e.shiftKey?-15:15);return true}return false};
 const sol=e=>{cast(e);const q=ray.ray,t=-q.origin.y/q.direction.y;return[q.origin.x+q.direction.x*t,q.origin.z+q.direction.z*t]};
 stage.addEventListener('pointerdown',e=>{if(!edit||e.button||!$('dlg').hidden)return;if(enCours){if(e.pointerId!=enCours.id){const m=enCours;enCours=null;if(m.go){place(m.o,m.av);hist.pop();fini()}ctl.enabled=true}return}const b=e.target.closest('#tags [data-r]');let r=b&&b.dataset.r;if(!r){if(e.target!==R.domElement)return;cast(e);const h=hitItem();r=h&&h.ref}if(!r)return;const o=by[r];if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
  e.preventDefault();e.stopPropagation();ctl.enabled=false;const s=sol(e);enCours={o,id:e.pointerId,x:e.clientX,y:e.clientY,d:[o.pos[0]-s[0],o.pos[1]-s[1]],av:o.pos.slice(),salle:o.room,go:false};if(sel!==r)select(r)},true);
 addEventListener('pointermove',e=>{const m=enCours;if(!m||e.pointerId!=m.id)return;if(!m.go&&Math.hypot(e.clientX-m.x,e.clientY-m.y)<5)return;if(!m.go){m.go=true;garde()}const s=sol(e),q=v=>Math.round(v*20)/20;place(m.o,[q(s[0]+m.d[0]),q(s[1]+m.d[1]),m.av[2]],.12);cadre(m.o);draw()});
 const lache=e=>{const m=enCours;if(!m||e.pointerId!=m.id)return;enCours=null;setTimeout(()=>{ctl.enabled=mode!='walk'},0);if(!m.go)return;if(e.type=='pointercancel'||dansMur(m.o)>m.o.mur0+6){place(m.o,m.av);hist.pop();if(e.type!='pointercancel')dire('Il y a un mur ici, le meuble est revenu à sa place.')}else place(m.o,m.o.pos);if(m.o.room!=m.salle)panneau();fini(m.o)};
 addEventListener('pointerup',lache);addEventListener('pointercancel',lache);

 // ---------- souris, doigt, clavier ----------
 const ray=new T.Raycaster(),nd=new T.Vector2();const cast=e=>{const b=R.domElement.getBoundingClientRect();nd.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);cam.updateMatrixWorld();ray.setFromCamera(nd,cam)};
 const hitItem=()=>{const L=pickables.filter(g=>g.visible&&ray.ray.intersectsBox(by[g.userData.ref].box)),h=ray.intersectObjects(L,true)[0];if(!h)return null;let o=h.object;while(o&&!o.userData.ref)o=o.parent;return o&&{ref:o.userData.ref,d:h.distance}};
 let dn=null,moved=0;const el=R.domElement;
 el.addEventListener('pointerdown',e=>{if(dn&&e.pointerId!=dn.id){moved=99;return}dn={id:e.pointerId,x:e.clientX,y:e.clientY};moved=0;if(mode=='walk'){try{el.setPointerCapture(e.pointerId)}catch(_){}}});
 el.addEventListener('pointermove',e=>{if(!dn||e.pointerId!=dn.id)return;const dx=e.clientX-dn.x,dy=e.clientY-dn.y;moved+=Math.abs(dx)+Math.abs(dy);dn.x=e.clientX;dn.y=e.clientY;if(mode=='walk'&&moved>6){if(tour)endTour();walk.turn=null;const k=cam.fov/57.3/stage.clientHeight*1.25;walk.yaw-=dx*k;walk.pitch=Math.max(-1.2,Math.min(1.1,walk.pitch+dy*k));draw()}});
 el.addEventListener('pointercancel',()=>dn=null);
 el.addEventListener('pointerup',e=>{if(!dn)return;dn=null;if(moved>7)return;cast(e);if(direct&&direct.touche())return;const h=hitItem();if(mode=='walk'){const t=-ray.ray.origin.y/ray.ray.direction.y;if(t>0&&t<26&&(!h||h.d>t)){const x=ray.ray.origin.x+ray.ray.direction.x*t,z=ray.ray.origin.z+ray.ray.direction.z*t,q=near(x,z);if(q&&Math.hypot(q[0]-x,q[1]-z)<1.2){if(tour)endTour();spot.position.set(q[0],.02,q[1]);spot.visible=true;walk.turn=null;walkTo(q[0],q[1],()=>{spot.visible=false;draw()},3.2)||(spot.visible=false);draw();return}}}
  select(h?h.ref:null)});
 el.addEventListener('wheel',e=>{if(mode!='walk')return;e.preventDefault();walk.fov=Math.max(35,Math.min(92,walk.fov+e.deltaY*.03));draw()},{passive:false});
 const keys={},KM={ArrowUp:'f',KeyW:'f',ArrowDown:'b',KeyS:'b',ArrowLeft:'l',ArrowRight:'r',KeyA:'sl',KeyD:'sr'};
 addEventListener('keydown',e=>{if(/INPUT|TEXTAREA/.test(e.target.tagName))return;if(edit&&touche_(e))return;if(e.key=='Escape'){if(!$('dlg').hidden)ferme();else if(direct&&direct.ferme());else if(sel)select(null);else if(mode=='walk')view('3d')}if(mode=='walk'&&KM[e.code]){keys[KM[e.code]]=1;if(tour)endTour();walk.path=null;spot.visible=false;e.preventDefault();draw()}});
 addEventListener('keyup',e=>{if(KM[e.code])keys[KM[e.code]]=0});addEventListener('blur',()=>{for(const k in keys)keys[k]=0});
 document.querySelectorAll('#pad button').forEach(b=>{const k=b.dataset.k,on=e=>{e.preventDefault();keys[k]=1;if(tour)endTour();walk.path=null;spot.visible=false;draw()},off=()=>keys[k]=0;b.addEventListener('pointerdown',on);for(const t of['pointerup','pointerleave','pointercancel'])b.addEventListener(t,off);b.addEventListener('contextmenu',e=>e.preventDefault())});

 // ---------- étiquettes ----------
 function drawTags(){const w=stage.clientWidth,h=stage.clientHeight,P=[],far=mode!='walk'&&cam.position.distanceTo(ctl.target)/Math.min(1,cam.aspect*1.1)>33;
  for(const{e,r}of rt){let on=show&&far&&!room&&!sel&&mode!='walk';if(on){v.set(r.c[0],2.2,r.c[1]-(direct&&direct.on?2.6:0)).project(cam);e.style.transform=`translate(${(v.x+1)/2*w}px,${(1-v.y)/2*h}px) translate(-50%,-50%)`}e.style.display=on?'':'none'}
  for(const{e,o}of els){const on=o.ref===sel;let vis=!o.off&&(on||show&&!(direct&&direct.on)&&(o.cat!='x'||edit));if(vis&&!on)vis=mode=='walk'?rm(walk.x,walk.z)==o.room:(room?o.room==room:!far);
   if(vis){v.set(o.ctr.x,Math.min(o.box.max.y,1.7)+.14,o.ctr.z);const dist=v.distanceTo(cam.position);v.project(cam);vis=v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1&&!(mode=='walk'&&dist>(on?30:8.5));if(vis)P.push({e,o,on,dist,x:(v.x+1)/2*w,y:(1-v.y)/2*h,k:15,num:isNum(o)})}
   if(!vis)e.style.display='none'}
  P.sort((a,b)=>b.on-a.on||a.dist-b.dist);const K=[];for(const q of P){const hit=k=>K.some(u=>Math.abs(u.x-q.x)<u.k+k&&Math.abs(u.y-q.y)<25);if(!q.on&&hit(15)){q.e.style.display='none';continue}K.push(q);q.e.style.display=''}
  for(const q of K){const full=q.num?15:(q.o.name.length*7.3+46)/2,wide=!q.num&&(q.on||!K.some(u=>u!==q&&Math.abs(u.x-q.x)<u.k+full&&Math.abs(u.y-q.y)<25));if(wide)q.k=full;q.e.className=(q.on?'on':'')+(wide?'':' s');q.e.style.transform=`translate(${q.x}px,${q.y}px) translate(-50%,-50%)`;q.e.style.zIndex=q.on?99:1}
  if(direct)direct.etiquettes(w,h,far);
 }
 // ---------- boucle ----------
 let last=performance.now();function step(n){const dt=Math.min(.05,(n-last)/1000);last=n;if(anim)anim(n);if(direct)direct.pas(n);
  if(mode=='walk'){const t=walk;const go=(dx,dz)=>{if(free(t.x+dx,t.z+dz)||!free(t.x,t.z)){t.x+=dx;t.z+=dz}else if(free(t.x+dx,t.z))t.x+=dx;else if(free(t.x,t.z+dz))t.z+=dz;draw()};
   const f=(keys.f?1:0)-(keys.b?1:0),s=(keys.sr?1:0)-(keys.sl?1:0),r=(keys.r?1:0)-(keys.l?1:0);if(r){t.yaw+=r*1.7*dt;draw()}if(f||s){const k=2.6*dt/Math.hypot(f,s);go((Math.sin(t.yaw)*f+Math.cos(t.yaw)*s)*k,(-Math.cos(t.yaw)*f+Math.sin(t.yaw)*s)*k)}
   const turn=(a,k)=>{let d=((a-t.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;t.yaw+=d*Math.min(1,k*dt);return Math.abs(d)};
   if(t.path){const p=t.path,q=p.p[p.i];if(!q){const d=p.done;t.path=null;if(d)d()}else{const dx=q[0]-t.x,dz=q[1]-t.z,d=Math.hypot(dx,dz),m=p.speed*dt;if(d<=m){t.x=q[0];t.z=q[1];p.i++}else{t.x+=dx/d*m;t.z+=dz/d*m}if(tour&&d>.3){turn(Math.atan2(dx,-dz),2.6);t.pitch+=(-.07-t.pitch)*dt*2}}draw()}
   else if(t.turn!=null){if(turn(t.turn,2.4)<.004)t.turn=null;draw()}
   cam.position.set(t.x,t.y,t.z);cam.rotation.set(t.pitch,-t.yaw,0,'YXZ');if(cam.fov!=t.fov){cam.fov=t.fov;cam.updateProjectionMatrix()}}
  if(dirty){dirty=false;R.render(scene,cam);drawTags()}}
 let lw=0;const ro=new ResizeObserver(()=>{const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;R.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();if(Math.abs(w-lw)>2&&mode!='walk'&&!sel)view(mode,room,true);lw=w;draw()});ro.observe(stage);
 {const p=await saved;applique(p);if(p.error)dire("Le plan enregistré n'a pas pu être lu : voici la disposition d'origine.",6000)}refait();ref0=JSON.stringify(etat());
 direct=Direct({T,Kit,$,API,scene,cam,ctl,R,stage,W,draw,near,rm,obstacles,salle,esc,dire,cast,ray,sol,still,mob,by,fly,fit,pts,setWalk,endTour,press,etatVue:()=>({mode,room,tour}),vue:(m,r)=>{view(m,r)},choisit:()=>select(null),sort3d:()=>{if(mode=='walk')view('3d',0)},pose:m=>{mode=m;press()}});
 ceil.visible=false;R.shadowMap.needsUpdate=true;view('3d',0,true);R.setAnimationLoop(step);prog(100,'');setTimeout(()=>{$('load').remove();document.body.classList.add('ready')},60);
}
start().catch(e=>{console.error(e);if($('load'))fail()});
}
