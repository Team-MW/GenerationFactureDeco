// Affichage, caméras, visite à pied et panneau latéral.
{
const $=i=>document.getElementById(i),T=window.THREE,mob=matchMedia('(max-width:820px)'),still=matchMedia('(prefers-reduced-motion:reduce)');
const PHOTOS=[ // position et direction de chaque prise de vue (cap : 0 = façade, 90 = vers la salle 2)
 [1,-28.15,2.1,38,-8,"Vue d'ensemble du bazar"],[1,-28.3,1.9,4,-8,'Allée des ustensiles'],[1,-25.55,1.5,10,-8,'Entre cocottes et plateaux'],[1,-23.3,1.6,10,-8,'Plateaux et vaisselle'],[1,-20.5,1.3,8,-8,'Allée centrale'],[1,-17.15,2.1,12,-8,'Couvertures, vers la caisse'],[1,-17.45,2.55,46,-10,'Linge de maison'],[1,-17.3,-7.3,90,-3,'Passage vers les canapés'],
 [2,-11.75,-7.15,92,-9,'Entrée du showroom'],[2,3.7,6.8,174,4,'Passage vers la salle 3'],[2,3.2,6.3,178,2,'Passage, vue large'],[3,4.6,10.1,186,-8,'Salons et literie'],[3,4.7,10,216,-8,'Tables basses et salons'],[3,1.1,12.1,255,-4,'Canapé Bodrum et fond de salle'],
 [1,-27.5,1.1,190,-2,'Escalier du bazar'],[1,-23.15,-1.6,184,-2,'Fond du bazar et présentoirs'],[4,-18.2,4.2,186,-8,'Entrée de la salle des tapis'],[3,-19.8,9.9,184,-12,'De la salle des tapis à la literie'],[3,-19.2,13.1,96,-6,'Rangée de lits, côté bazar'],[4,-18.5,7.7,214,-8,'Passage vers la literie'],[0,-20.6,-22.8,180,9,'Façade Literieshop'],[4,-19.6,7.6,93,-6,'Salle des tapis'],[0,-18,-21.5,146,11,'Façade Decoshop'],[4,-16.3,7.4,256,-8,'Salle des tapis, vers le passage'],[1,-12.75,1.95,222,4,'Niche et présentoirs à tapis'],[1,-13.3,4.5,180,-4,'Niche à tapis'],
 [0,-20.8,-20.6,2,4,'Parking, vers la sortie'],[0,-17.2,-18.2,86,4,'Parking, côté Decoshop'],[0,19.8,-1.8,268,9,'Grande vitrine Decoshop'],[0,-22,-18,282,5,'Parking, côté camions']];
const TOUR=[[18.6,-2.5,270,'La grande vitrine Decoshop, côté route.'],[-18.8,-21.5,180,'Vous arrivez par le parking : Literieshop à droite, Decoshop à gauche.'],[-18.6,-8.3,200,"Salle 1 : le bazar. Vous entrez par la façade vitrée."],[-20.4,.9,0,'Allée centrale : vaisselle à gauche, tapis et batteries de cuisine à droite.'],[-28.3,1.6,8,'Le rayonnage des ustensiles et les cocottes sur palettes.'],[-23.1,2.6,170,'Au fond : les présentoirs à tapis et, à droite, l\'escalier.'],[-17.15,2.6,20,'Plaids, couvertures et linge de bain.'],[-13.6,-7.2,90,'Passage « Canapé & salle à manger » vers la salle 2.'],[-9.6,-7.2,96,"L'entrée du showroom : bureau de vente et échantillons de tissus."],[-4.6,-4.3,125,"Canapés d'angle, salons et escalier en colimaçon."],[2.95,-6.5,170,'Les salons au centre, les tables le long de la vitrine.'],[3,6.6,180,'Au fond, le passage vers la salle 3.'],[1.6,12.6,235,"Salle 3 : canapés d'angle et tables basses."],[-8,12.5,250,'Canapés relax et tables à manger.'],[-16.4,16.2,200,'La literie, le long des murs.'],[-19.6,13.1,100,'La rangée de lits côté bazar.'],[-19.6,7.6,60,'La salle des tapis, derrière le bazar.'],[-18.2,3.2,0,'Retour au bazar. Fin de la visite.']];
const CAT={r:'Rayons',a:"Canapés d'angle",s:'Salons',b:'Buffets',t:'Tables à manger',l:'Lits',d:'Tables basses et décoration',v:'Espaces'};
const fail=()=>{$('load').innerHTML="<p>La maquette 3D n'a pas pu se charger. Vérifiez la connexion, puis rechargez la page.</p>"};
const wait=()=>new Promise(r=>setTimeout(r,16)),prog=(v,t)=>{$('pb').style.width=v+'%';$('pt').textContent=t};
async function start(){
 if(!T||!T.OrbitControls)return fail();let R;try{R=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})}catch(e){return fail()}
 const stage=$('stage'),scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.1,600);
 R.setPixelRatio(Math.min(devicePixelRatio,mob.matches?1.6:2));R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.02;R.localClippingEnabled=true;
 R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.shadowMap.autoUpdate=false;stage.prepend(R.domElement);
 try{await Promise.race([document.fonts.load('900 60px Archivo'),new Promise(r=>setTimeout(r,1500))])}catch(e){}
 prog(8,'Matières et sols');await wait();Kit.mats();const{M,Item}=Kit;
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
 const pickables=[],by={};const ceil=new T.Group();scene.add(ceil);for(const d of W.decor)d.build(d.o.haut?ceil:scene);
 for(const it of W.items){it.g=it.build(scene);pickables.push(it.g);by[it.ref]=it;const b=it.box=new T.Box3().setFromObject(it.g);it.ctr=b.getCenter(new T.Vector3())}
 const extra=(m,w,h,x,y,z,r,tilt)=>{const e=new T.Mesh(new T.PlaneGeometry(w,h),m);e.position.set(x,y,z);e.rotation.set(tilt||0,r,0,'YXZ');e.receiveShadow=true;scene.add(e);const b=new T.Mesh(new T.BoxGeometry(w+.03,h+.03,.03),new T.MeshStandardMaterial({color:0xe7e0d5,clippingPlanes:m.clippingPlanes}));b.position.z=-.018;e.add(b);return e};
 for(const a of walls.extra)extra(...a);
 {const it=by.B16;[[0,1.15,1.5,-29.1,.78,3.25,Math.PI/2]].forEach(([k,w,h,x,y,z,r])=>{const e=extra(Kit.pic(Kit.arches(k),512,640,false),w,h,x,y,z,r,-.16);e.castShadow=true;it.g.attach(e)});it.box=new T.Box3().setFromObject(it.g);it.ctr=it.box.getCenter(new T.Vector3())}
 function PIe(d){return d*Math.PI/180}
 // sols
 const ground=(m,x0,z0,x1,z1,y=0)=>{const g=new T.PlaneGeometry(x1-x0,z1-z0),u=g.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,x0+u.getX(i)*(x1-x0)+50,z0+(1-u.getY(i))*(z1-z0)+50);const p=new T.Mesh(g,M[m]);p.rotation.x=-Math.PI/2;p.position.set((x0+x1)/2,y,(z0+z1)/2);p.receiveShadow=true;scene.add(p);return p};
 const e=.1;ground('floorOak',W.S1.x0,W.N,W.S1.x1,W.S1.z1);ground('floorTile',W.S2.x0,W.N,W.S2.x1,W.S2.z1);ground('floorSlate',W.EN.x0,W.N,-6.7,W.EN.z1,.004);ground('floorDark',W.S3.x0,W.S3.z0,W.S3.x1,W.S3.z1);ground('floorOak',W.R4.x0,W.R4.z0,W.R4.x1,W.R4.z1);ground('floorGrey',W.AL.x0,W.AL.z0,W.AL.x1,W.AL.z1);
 const base=new Item('',{nofoot:1});for(const b of[[W.S1.x0,W.N,-12,W.S1.z1],[-12,W.N,W.S2.x0,W.EN.z1],[W.S2.x0,W.N,W.S2.x1,W.S2.z1],[W.S3.x0,W.S3.z0,W.S3.x1,W.S3.z1],[W.R4.x0,W.R4.z0,W.R4.x1,W.R4.z1],[W.AL.x0,W.AL.z0,W.AL.x1,W.AL.z1],[-29.5,5.2,-28.05,9.2]])base.box(b[2]-b[0]+.2,.35,b[3]-b[1]+.2,(b[0]+b[2])/2,-.37,(b[1]+b[3])/2,'paint',0xf2ede4);base.build(scene);
 // tranche des murs coupés
 const capG=new T.Group();{const a=new Item('',{nofoot:1,noshadow:1});for(const[x0,z0,x1,z1,d]of W.caps)a.box(x1-x0,.004,z1-z0,(x0+x1)/2,1.195,(z0+z1)/2,'paint',d?0x18181a:0xffffff);capG.add(a.build(scene));scene.add(capG)}
 // ombres de contact
 const BX=-34,BZ=-26,BW=47,BH=49;{const k=mob.matches?36:52,c=Kit.canvas(BW*k,BH*k,x=>{x.fillStyle='#000';x.shadowColor='rgba(25,12,4,.85)';x.shadowBlur=k*.26;x.shadowOffsetX=1e4;for(const[a,b,c,d]of Kit.feet)if(b>-13.9&&c<8.2&&d<21.3&&a>-30.4)x.fillRect((a-BX)*k-1e4,(b-BZ)*k,(c-a)*k,(d-b)*k)});
  const t=new T.CanvasTexture(c),p=new T.Mesh(new T.PlaneGeometry(BW,BH),new T.MeshBasicMaterial({map:t,transparent:true,opacity:.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));p.rotation.x=-Math.PI/2;p.position.set(BX+BW/2,.007,BZ+BH/2);p.renderOrder=1;scene.add(p)}
 // plafonds
 ceil.add(W.plafond().build(scene));const top=(m,x0,z0,x1,z1,y)=>{const p=ground(m,x0,z0,x1,z1,y);p.rotation.x=Math.PI/2;p.receiveShadow=false;ceil.add(p)};
 top('ceilLines',W.S1.x0,W.N,-12,W.S1.z1,3.4);top('ceilPlain',W.S3.x0,W.S3.z0,W.S3.x1,W.S3.z1,2.95);top('ceilPlain',W.S2.x0,W.N,W.S2.x1,W.S2.z1,4.8);
 const out=new T.Group();out.visible=false;scene.add(out);{const p=ground('asphalt',-200,-200,200,200,-.31);out.add(p);const s=new T.Mesh(new T.SphereGeometry(260,48,24),new T.MeshBasicMaterial({map:Kit.skyTex(),side:T.BackSide,toneMapped:false}));s.position.set(-11,0,0);out.add(s)}
 for(const a of outside)ceil.add(extra(...a));
 const halo=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color:0xffd60a,transparent:true,opacity:.85,toneMapped:false}));halo.rotation.x=-Math.PI/2;halo.position.y=.013;halo.visible=false;halo.renderOrder=2;scene.add(halo);
 const spot=new T.Mesh(new T.RingGeometry(.2,.27,40),new T.MeshBasicMaterial({color:0xffd60a,toneMapped:false,transparent:true}));spot.rotation.x=-Math.PI/2;spot.position.y=.02;spot.visible=false;scene.add(spot);
 prog(94,'Derniers réglages');await wait();

 // ---------- panneau ----------
 const isNum=o=>o.cat=='t'&&o.room==2||o.cat=='l';let html='';for(const r of W.rooms){html+=`<section data-room="${r.id}"><h2><b>${r.id}</b>${r.n}</h2>`;for(const c in CAT){const L=W.items.filter(i=>i.room==r.id&&i.cat==c);if(!L.length)continue;if(r.id>1)html+=`<h3>${CAT[c]}</h3>`;if(isNum(L[0])){L.sort((a,b)=>parseInt(a.ref.replace(/\D/g,''))-parseInt(b.ref.replace(/\D/g,'')));html+=`<div class="n">${L.map(o=>`<button data-r="${o.ref}" aria-label="${o.name} ${o.ref}">${o.ref}</button>`).join('')}</div>`}else html+=`<div class="l">${L.map(o=>`<button data-r="${o.ref}"><b>${o.ref}</b><span>${o.name}</span></button>`).join('')}</div>`}html+='</section>'}
 $('items').innerHTML=html;$('photos').innerHTML=PHOTOS.map((p,i)=>`<button data-p="${i}"><img src="photos/${i+1}.jpg" alt="" loading="lazy"><span>${p[5]}</span></button>`).join('');
 // Sans les photos (dossier public/magasin/photos absent), l'onglet et les vignettes sont masqués.
 {const t=new Image();t.onerror=()=>{$('tabs').style.display='none';$('cp').style.display='none'};t.src='photos/1.jpg'}
 const tags=$('tags');tags.innerHTML=W.rooms.map(r=>`<button class="rm" tabindex="-1" data-room="${r.id}"><b>${r.id}</b><span>${r.n}</span><em>${r.id<4?'Salle '+r.id:r.n}</em></button>`).join('')+W.items.map(o=>`<button tabindex="-1" data-r="${o.ref}"><b>${o.ref}</b>${isNum(o)?'':`<span>${o.name}</span>`}</button>`).join('');
 const rt=W.rooms.map((r,i)=>({e:tags.children[i],r})),els=W.items.map((o,i)=>({e:tags.children[i+W.rooms.length],o}));

 // ---------- état et caméras ----------
 const ctl=new T.OrbitControls(cam,R.domElement);ctl.maxPolarAngle=1.35;ctl.minDistance=2;ctl.maxDistance=200;ctl.screenSpacePanning=false;ctl.enableDamping=false;
 let mode='3d',room=0,sel=null,show=true,dirty=true,anim=null;const walk={x:0,z:0,yaw:0,pitch:0,y:1.62,fov:72,path:null};const v=new T.Vector3();
 const draw=()=>{dirty=true};ctl.addEventListener('change',draw);R.domElement.addEventListener('pointerdown',()=>{anim=null});
 const c2=new T.PerspectiveCamera();
 function fit(dir,t,pts,m=[.93,.84,.78]){c2.copy(cam);dir=dir.clone().normalize();for(let d=3;d<200;d+=.5){c2.position.copy(t).addScaledVector(dir,d);c2.lookAt(t);c2.updateMatrixWorld();if(pts.every(p=>{v.copy(p).project(c2);return v.z<1&&Math.abs(v.x)<m[0]&&v.y<m[1]&&v.y>-m[2]}))break}return c2.position.clone()}
 function frame(dir,t,P){t=t.clone();let p=fit(dir,t,P);for(let k=0;k<3;k++){c2.copy(cam);c2.position.copy(p);c2.lookAt(t);c2.updateMatrixWorld();let a=9,b=-9,c=9,d=-9;for(const q of P){v.copy(q).project(c2);a=Math.min(a,v.x);b=Math.max(b,v.x);c=Math.min(c,v.y);d=Math.max(d,v.y)}
  v.set((a+b)/2,(c+d)/2-.03,.5).unproject(c2).sub(p);const s=-p.y/v.y;t.set(p.x+v.x*s,0,p.z+v.z*s);p=fit(dir,t,P)}return[p,t]}
 const pts=(b,h=1.2)=>{const a=[];for(const x of[b.x0,b.x1])for(const z of[b.z0,b.z1])for(const y of[0,h])a.push(new T.Vector3(x,y,z));return a};
 const ALL=[...pts({x0:-30.2,x1:-11.6,z0:-13.7,z1:-11},1),...pts(W.S1),...pts(W.S2),...pts(W.S3)];
 function fly(p,t,now){if(now||still.matches){cam.position.copy(p);ctl.target.copy(t);ctl.update();draw();return}const p0=cam.position.clone(),t0=ctl.target.clone(),s=performance.now();anim=n=>{const k=Math.min(1,(n-s)/900),q=k*k*(3-2*k);cam.position.lerpVectors(p0,p,q);ctl.target.lerpVectors(t0,t,q);ctl.update();draw();if(k>=1)anim=null}}
 function setWalk(on){const was=mode=='walk';if(on==was&&ceil.visible==on)return;ceil.visible=out.visible=on;capG.visible=!on;Kit.setCut(on?99:1.2);sun.intensity=on?.28:1.5;hemi.intensity=on?.5:.3;R.toneMappingExposure=on?.94:1.04;ctl.enabled=!on;document.body.classList.toggle('walking',on);R.shadowMap.needsUpdate=true}
 const press=()=>{for(const[i,k]of[['v3d','3d'],['vtop','top'],['vwalk','walk']])$(i).setAttribute('aria-pressed',k==mode);document.querySelectorAll('#rooms [data-room]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.room==room));document.querySelectorAll('#items section').forEach(s=>s.hidden=room&&+s.dataset.room!=room)};
 function view(m,r=room,now){endTour();closePhoto();setWalk(false);mode=m;room=r;cam.fov=32;cam.updateProjectionMatrix();press();const o=r&&W.rooms[r-1],b=o?o.b:null,t=b?new T.Vector3((b.x0+b.x1)/2,0,(b.z0+b.z1)/2+(m=='3d'?.6:0)):new T.Vector3(-10.8,0,m=='3d'?6:5.3),port=cam.aspect<.95;
  fly(...frame(m=='top'?new T.Vector3(0,1,.001):new T.Vector3(port?-.1:.14,1,port?.55:.62),t,b?pts(b):ALL),now)}
 // obstacles et chemins
 const gs=.1,GX=-46,GZ=-42,gw=700,gh=780,occ=new Uint8Array(gw*gh).fill(1);{const R0=.13,N0=W.N-.35,inB=(b,x,z)=>x>b.x0+R0&&x<b.x1-R0&&z>b.z0+R0&&z<b.z1-R0;
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const x=GX+i*gs,z=GZ+j*gs;if(inB(W.S1,x,z)||inB({x0:-12.5,x1:-7,z0:W.N,z1:W.EN.z1},x,z)||inB(W.S2,x,z)||inB(W.S3,x,z)||inB(W.R4,x,z)||inB(W.AL,x,z)||(x>-18.75&&x<-17.65&&z>4.8&&z<5.8)||(x>-14.2&&x<-12.4&&z>4.8&&z<5.6)||(x>-20.4&&x<-19.2&&z>10&&z<11)||(x>-45&&x<22.5&&z>-41&&z<N0)||(x>8.6&&x<22.5&&z>-41&&z<34)||(x>-19.5&&x<-17.65&&z>-12&&z<-9.8)||(x>-.35&&x<6.0&&z>10&&z<11))occ[j*gw+i]=0}
  for(const[a,b,c,d,h]of Kit.feet){if(h<.14)continue;for(let j=Math.max(0,Math.ceil((b-R0-GZ)/gs));j<=Math.min(gh-1,(d+R0-GZ)/gs);j++)for(let i=Math.max(0,Math.ceil((a-R0-GX)/gs));i<=Math.min(gw-1,(c+R0-GX)/gs);i++)occ[j*gw+i]=1}}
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
 $('vtour').onclick=()=>{if(tour)return endTour();closePhoto();select(null);enter(TOUR[0][0],TOUR[0][1],TOUR[0][2]);tour={i:0};$('vtour').textContent='Arrêter';nextStop()};

 // ---------- sélection, photos ----------
 function select(r,move){sel=r;const o=r&&by[r];document.querySelectorAll('#items [data-r]').forEach(b=>{const on=b.dataset.r===r;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});halo.visible=!!o&&mode!='walk';$('card').hidden=!o;
  if(o){const s=o.box.getSize(new T.Vector3());halo.position.set(o.ctr.x,.013,o.ctr.z);halo.scale.set(s.x+.3,s.z+.3,1);$('cn').textContent=(isNum(o)?o.name+' ':'')+(isNum(o)&&o.name!='Lit '.trim()&&o.cat=='l'?'':isNum(o)?o.ref:'')+(isNum(o)?'':o.name);$('cr').textContent=`${o.room==4?"Salle des tapis":"Salle "+o.room}, repère ${o.ref}`;$('cp').innerHTML=o.photo.slice(0,3).map(p=>`<button data-p="${p-1}"><img src="photos/${p}.jpg" alt="Photo ${p}"></button>`).join('');
   if(move){endTour();closePhoto();setWalk(false);if(mode!='top')mode='3d';cam.fov=32;cam.updateProjectionMatrix();if(room&&room!=o.room)room=o.room;press();halo.visible=true;const t=o.ctr.clone();t.y=.4;fly(fit(new T.Vector3(o.room==2&&(o.cat=='s')?-.7:.3,1.05,o.room==3&&/K[123]/.test(r)?-.85:.85),t,pts({x0:t.x-s.x/2-1.3,x1:t.x+s.x/2+1.3,z0:t.z-s.z/2-1.3,z1:t.z+s.z/2+1.3})),t)}}draw()}
 function photo(i){const p=PHOTOS[i];endTour();select(null);room=p[0];enter(p[1],p[2],p[3],p[4],cam.aspect<.8?92:78);$('ph').hidden=false;$('phi').src=`photos/${i+1}.jpg`;$('phi').alt=p[5];$('pht').textContent=p[5];$('ph').dataset.i=i;document.querySelectorAll('#photos [data-p]').forEach(b=>b.classList.toggle('on',+b.dataset.p==i));if(mob.matches)scrollTo({top:0,behavior:'smooth'})}
 function closePhoto(){$('ph').hidden=true;$('ph').classList.remove('big');document.querySelectorAll('#photos .on').forEach(b=>b.classList.remove('on'))}
 $('phx').onclick=closePhoto;$('phi').onclick=()=>$('ph').classList.toggle('big');$('php').onclick=()=>photo((+$('ph').dataset.i+PHOTOS.length-1)%PHOTOS.length);$('phn').onclick=()=>photo((+$('ph').dataset.i+1)%PHOTOS.length);
 $('cx').onclick=()=>select(null);$('cw').onclick=()=>{const o=by[sel];if(!o)return;let best=null;for(let a=0;a<32;a++){const q=a/32*6.283,s=o.box.getSize(new T.Vector3()),d=Math.max(s.x,s.z)/2+1.5;for(const k of[1,.8,.65]){const x=o.ctr.x+Math.cos(q)*d*k,z=o.ctr.z+Math.sin(q)*d*k;if(free(x,z)&&rm(x,z)==o.room){const sc=k;if(!best||sc>best[2])best=[x,z,sc]}}}if(best){endTour();closePhoto();enter(best[0],best[1],Math.atan2(o.ctr.x-best[0],-(o.ctr.z-best[1]))*180/Math.PI,-12)}};
 const rm=(x,z)=>z<W.N||x>8?0:z>10.44?3:z>5.2&&x<-14.4?4:x<-12?1:2;
 $('items').addEventListener('click',e=>{const b=e.target.closest('[data-r]');if(b){select(b.dataset.r,true);if(mob.matches)scrollTo({top:0,behavior:'smooth'})}});
 for(const i of['photos','cp'])$(i).addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(b)photo(+b.dataset.p)});
 tags.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.room)view('3d',+b.dataset.room);else select(b.dataset.r)});
 $('rooms').onclick=e=>{const b=e.target.closest('[data-room]');if(!b)return;const r=+b.dataset.room;select(null);if(mode=='walk'&&r){endTour();closePhoto();const s=[[-18.6,-8.3,190],[-9.6,-7.2,96],[2.6,11.3,215],[-18.3,6.3,215]][r-1];room=r;enter(...s)}else view(mode=='top'?'top':'3d',r)};
 $('v3d').onclick=()=>{view('3d');select(null)};$('vtop').onclick=()=>{view('top');select(null)};$('vwalk').onclick=()=>{endTour();closePhoto();select(null);const s=[[-13.6,-7.2,90],[-18.6,-8.3,190],[-9.6,-7.2,96],[2.6,11.3,215],[-18.3,6.3,215]][room];enter(...s)};
 $('vout').onclick=()=>{endTour();closePhoto();select(null);room=0;enter(-19.5,-24.2,172,9)};
 $('lab').onclick=()=>{show=!show;$('lab').setAttribute('aria-pressed',show);draw()};
 for(const[t,o]of[['tabi','tabp'],['tabp','tabi']])$(t).onclick=()=>{$(t).setAttribute('aria-pressed',true);$(o).setAttribute('aria-pressed',false);$('items').hidden=t!='tabi';$('photos').hidden=t!='tabp'};

 // ---------- souris, doigt, clavier ----------
 const ray=new T.Raycaster(),nd=new T.Vector2();const cast=e=>{const b=R.domElement.getBoundingClientRect();nd.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);cam.updateMatrixWorld();ray.setFromCamera(nd,cam)};
 const hitItem=()=>{const L=pickables.filter(g=>ray.ray.intersectsBox(by[g.userData.ref].box)),h=ray.intersectObjects(L,true)[0];if(!h)return null;let o=h.object;while(o&&!o.userData.ref)o=o.parent;return o&&{ref:o.userData.ref,d:h.distance}};
 let dn=null,moved=0;const el=R.domElement;
 el.addEventListener('pointerdown',e=>{if(dn&&e.pointerId!=dn.id){moved=99;return}dn={id:e.pointerId,x:e.clientX,y:e.clientY};moved=0;if(mode=='walk'){try{el.setPointerCapture(e.pointerId)}catch(_){}}});
 el.addEventListener('pointermove',e=>{if(!dn||e.pointerId!=dn.id)return;const dx=e.clientX-dn.x,dy=e.clientY-dn.y;moved+=Math.abs(dx)+Math.abs(dy);dn.x=e.clientX;dn.y=e.clientY;if(mode=='walk'&&moved>6){if(tour)endTour();walk.turn=null;const k=cam.fov/57.3/stage.clientHeight*1.25;walk.yaw-=dx*k;walk.pitch=Math.max(-1.2,Math.min(1.1,walk.pitch+dy*k));draw()}});
 el.addEventListener('pointercancel',()=>dn=null);
 el.addEventListener('pointerup',e=>{if(!dn)return;dn=null;if(moved>7)return;cast(e);const h=hitItem();if(mode=='walk'){const t=-ray.ray.origin.y/ray.ray.direction.y;if(t>0&&t<26&&(!h||h.d>t)){const x=ray.ray.origin.x+ray.ray.direction.x*t,z=ray.ray.origin.z+ray.ray.direction.z*t,q=near(x,z);if(q&&Math.hypot(q[0]-x,q[1]-z)<1.2){if(tour)endTour();spot.position.set(q[0],.02,q[1]);spot.visible=true;walk.turn=null;walkTo(q[0],q[1],()=>{spot.visible=false;draw()},3.2)||(spot.visible=false);draw();return}}}
  select(h?h.ref:null)});
 el.addEventListener('wheel',e=>{if(mode!='walk')return;e.preventDefault();walk.fov=Math.max(35,Math.min(92,walk.fov+e.deltaY*.03));draw()},{passive:false});
 const keys={},KM={ArrowUp:'f',KeyW:'f',ArrowDown:'b',KeyS:'b',ArrowLeft:'l',ArrowRight:'r',KeyA:'sl',KeyD:'sr'};
 addEventListener('keydown',e=>{if(/INPUT|TEXTAREA/.test(e.target.tagName))return;if(e.key=='Escape'){if($('ph').classList.contains('big'))$('ph').classList.remove('big');else if(!$('ph').hidden)closePhoto();else if(sel)select(null);else if(mode=='walk')view('3d')}if(mode=='walk'&&KM[e.code]){keys[KM[e.code]]=1;if(tour)endTour();walk.path=null;spot.visible=false;e.preventDefault();draw()}});
 addEventListener('keyup',e=>{if(KM[e.code])keys[KM[e.code]]=0});addEventListener('blur',()=>{for(const k in keys)keys[k]=0});
 document.querySelectorAll('#pad button').forEach(b=>{const k=b.dataset.k,on=e=>{e.preventDefault();keys[k]=1;if(tour)endTour();walk.path=null;spot.visible=false;draw()},off=()=>keys[k]=0;b.addEventListener('pointerdown',on);for(const t of['pointerup','pointerleave','pointercancel'])b.addEventListener(t,off);b.addEventListener('contextmenu',e=>e.preventDefault())});

 // ---------- étiquettes ----------
 function drawTags(){const w=stage.clientWidth,h=stage.clientHeight,P=[],far=mode!='walk'&&cam.position.distanceTo(ctl.target)/Math.min(1,cam.aspect*1.1)>33;
  for(const{e,r}of rt){let on=show&&far&&!room&&!sel&&mode!='walk';if(on){v.set(r.c[0],2.2,r.c[1]).project(cam);e.style.transform=`translate(${(v.x+1)/2*w}px,${(1-v.y)/2*h}px) translate(-50%,-50%)`}e.style.display=on?'':'none'}
  for(const{e,o}of els){const on=o.ref===sel;let vis=show||on;if(vis&&!on)vis=mode=='walk'?rm(walk.x,walk.z)==o.room:(room?o.room==room:!far);
   if(vis){v.set(o.ctr.x,Math.min(o.box.max.y,1.7)+.14,o.ctr.z);const dist=v.distanceTo(cam.position);v.project(cam);vis=v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1&&!(mode=='walk'&&dist>(on?30:8.5));if(vis)P.push({e,o,on,dist,x:(v.x+1)/2*w,y:(1-v.y)/2*h,k:15,num:isNum(o)})}
   if(!vis)e.style.display='none'}
  P.sort((a,b)=>b.on-a.on||a.dist-b.dist);const K=[];for(const q of P){const hit=k=>K.some(u=>Math.abs(u.x-q.x)<u.k+k&&Math.abs(u.y-q.y)<25);if(!q.on&&hit(15)){q.e.style.display='none';continue}K.push(q);q.e.style.display=''}
  for(const q of K){const full=q.num?15:(q.o.name.length*7.3+46)/2,wide=!q.num&&(q.on||!K.some(u=>u!==q&&Math.abs(u.x-q.x)<u.k+full&&Math.abs(u.y-q.y)<25));if(wide)q.k=full;q.e.className=(q.on?'on':'')+(wide?'':' s');q.e.style.transform=`translate(${q.x}px,${q.y}px) translate(-50%,-50%)`;q.e.style.zIndex=q.on?99:1}
 }
 // ---------- boucle ----------
 let last=performance.now();function step(n){const dt=Math.min(.05,(n-last)/1000);last=n;if(anim)anim(n);
  if(mode=='walk'){const t=walk;const go=(dx,dz)=>{if(free(t.x+dx,t.z+dz)||!free(t.x,t.z)){t.x+=dx;t.z+=dz}else if(free(t.x+dx,t.z))t.x+=dx;else if(free(t.x,t.z+dz))t.z+=dz;draw()};
   const f=(keys.f?1:0)-(keys.b?1:0),s=(keys.sr?1:0)-(keys.sl?1:0),r=(keys.r?1:0)-(keys.l?1:0);if(r){t.yaw+=r*1.7*dt;draw()}if(f||s){const k=2.6*dt/Math.hypot(f,s);go((Math.sin(t.yaw)*f+Math.cos(t.yaw)*s)*k,(-Math.cos(t.yaw)*f+Math.sin(t.yaw)*s)*k)}
   const turn=(a,k)=>{let d=((a-t.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;t.yaw+=d*Math.min(1,k*dt);return Math.abs(d)};
   if(t.path){const p=t.path,q=p.p[p.i];if(!q){const d=p.done;t.path=null;if(d)d()}else{const dx=q[0]-t.x,dz=q[1]-t.z,d=Math.hypot(dx,dz),m=p.speed*dt;if(d<=m){t.x=q[0];t.z=q[1];p.i++}else{t.x+=dx/d*m;t.z+=dz/d*m}if(tour&&d>.3){turn(Math.atan2(dx,-dz),2.6);t.pitch+=(-.07-t.pitch)*dt*2}}draw()}
   else if(t.turn!=null){if(turn(t.turn,2.4)<.004)t.turn=null;draw()}
   cam.position.set(t.x,t.y,t.z);cam.rotation.set(t.pitch,-t.yaw,0,'YXZ');if(cam.fov!=t.fov){cam.fov=t.fov;cam.updateProjectionMatrix()}}
  if(dirty){dirty=false;R.render(scene,cam);drawTags()}}
 let lw=0;const ro=new ResizeObserver(()=>{const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;R.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();if(Math.abs(w-lw)>2&&mode!='walk'&&!sel)view(mode,room,true);lw=w;draw()});ro.observe(stage);
 ceil.visible=false;R.shadowMap.needsUpdate=true;view('3d',0,true);R.setAnimationLoop(step);prog(100,'');setTimeout(()=>{$('load').remove();document.body.classList.add('ready')},60);
}
start().catch(e=>{console.error(e);if($('load'))fail()});
}
