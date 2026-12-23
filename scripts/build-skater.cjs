// Packs a Microsoft Rocketbox avatar (MIT) into public/assets/skater.bin: fewer bones, 16-bit positions.
// Usage: node scripts/build-skater.cjs path/to/Male_Adult_20.fbx   (needs Playwright)
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),fbx=path.resolve(process.argv[2]);
const page=`<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}<\/script>
<script type="module">
import * as THREE from 'three';import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
window.THREE=THREE;window.FBXLoader=FBXLoader;window.GLTFExporter=GLTFExporter;window.ready=1;<\/script>`.replaceAll('<\\/','</');
const serve=(roots)=>new Promise(r=>{const s=http.createServer((q,a)=>{const u=decodeURIComponent(q.url.split('?')[0]);for(const [p,d] of roots){if(u.startsWith(p)){const f=path.join(d,u.slice(p.length));if(fs.existsSync(f)&&fs.statSync(f).isFile()){a.writeHead(200,{'content-type':{'.js':'text/javascript','.html':'text/html','.wasm':'application/wasm'}[path.extname(f)]||'application/octet-stream'});return a.end(fs.readFileSync(f));}}}a.writeHead(404).end()});s.listen(0,()=>r(s))});

(async()=>{const s=await serve([['/three/',path.join(root,'node_modules/three/')],['/model/',path.dirname(fbx)+'/']]);
const b=await chromium.launch();const p=await b.newPage();p.on('console',m=>console.log(m.text().slice(0,300)));
const home=`http://localhost:${s.address().port}/`;await p.route(home,q=>q.fulfill({contentType:'text/html',body:page}));await p.goto(home);await p.waitForFunction(()=>window.ready);
const r=await p.evaluate(async(url)=>{const g=await new FBXLoader().loadAsync(url);g.updateMatrixWorld(true);
let m;g.traverse(o=>{if(o.isSkinnedMesh)m=o});
const keep=['Pelvis','Spine','Spine1','Spine2','Neck','Head'];for(const c of 'LR'){keep.push(`${c}_Clavicle`,`${c}_UpperArm`,`${c}_Forearm`,`${c}_Hand`,`${c}_Thigh`,`${c}_Calf`,`${c}_Foot`,`${c}_Toe0`);for(const f of [0,1,2,3,4])keep.push(`${c}_Finger${f}`,`${c}_Finger${f}1`,`${c}_Finger${f}2`)}
const bones=m.skeleton.bones,map=bones.map(o=>{while(o){const n=o.name.replace('Bip01_','');const i=keep.indexOf(n);if(i>=0)return i;o=o.parent;if(!o||!o.isBone)return 0}return 0});
const v=new THREE.Vector3();const info=keep.map(n=>{const o=bones.find(b=>b.name==='Bip01_'+n);let q=o.parent;while(q&&q.isBone&&!keep.includes(q.name.replace('Bip01_','')))q=q.parent;return{name:n,parent:q&&q.isBone?keep.indexOf(q.name.replace('Bip01_','')):-1,rest:o.getWorldPosition(v).toArray().map(x=>+(x/100).toFixed(5))}});
const G=m.geometry,P=G.attributes.position,U=G.attributes.uv,SI=G.attributes.skinIndex,SW=G.attributes.skinWeight,N=G.attributes.normal;
const matOf=new Uint8Array(P.count);G.groups.forEach(q=>{for(let i=q.start;i<q.start+q.count;i++)matOf[i]=q.materialIndex});
const verts=[],key=new Map(),idx=[[],[]];const n=new THREE.Vector3(),mat=new THREE.Matrix4(),nm=new THREE.Matrix3(),a=new THREE.Vector3(),tmp=new THREE.Vector3();
for(let i=0;i<P.count;i++){a.fromBufferAttribute(P,i);m.applyBoneTransform(i,a);a.applyMatrix4(m.matrixWorld).multiplyScalar(.01);
 n.fromBufferAttribute(N,i);tmp.fromBufferAttribute(P,i).add(n);m.applyBoneTransform(i,tmp);tmp.applyMatrix4(m.matrixWorld).multiplyScalar(.01);n.copy(tmp).sub(a).normalize();
 const w={};for(let k=0;k<4;k++){const x=SW.getComponent(i,k);if(x>0){const j=map[SI.getComponent(i,k)];w[j]=(w[j]||0)+x}}
 const e=Object.entries(w).sort((x,y)=>y[1]-x[1]).slice(0,4);const sum=e.reduce((s,x)=>s+x[1],0);const wi=[0,0,0,0],ww=[0,0,0,0];e.forEach((x,k)=>{wi[k]=+x[0];ww[k]=Math.round(x[1]/sum*255)});ww[0]+=255-ww.reduce((s,x)=>s+x,0);
 const rec=[a.x,a.y,a.z,n.x,n.y,n.z,U.getX(i),U.getY(i),...wi,...ww];const k=rec.map((x,q)=>q<8?x.toFixed(4):x).join()+matOf[i];
 let id=key.get(k);if(id===undefined){id=verts.length;key.set(k,id);verts.push(rec)}idx[matOf[i]].push(id)}
return{info,verts,idx}},'/model/'+path.basename(fbx));
await b.close();s.close();
const V=r.verts.length;console.log(V,r.idx.map(x=>x.length/3));const pos=[0,1,2].map(c=>r.verts.map(v=>v[c]));const mn=pos.map(a=>Math.min(...a)),mx=pos.map(a=>Math.max(...a));console.log(mn,mx);
const uvr=[6,7].map(c=>[Math.min(...r.verts.map(v=>v[c])),Math.max(...r.verts.map(v=>v[c]))]);console.log(uvr);
const head=Buffer.from(JSON.stringify({v:V,body:r.idx[0].length,head:r.idx[1].length,min:mn,max:mx,bones:r.info}));
const pad=Buffer.alloc((4-(head.length%4))%4,32);const H=Buffer.concat([head,pad]);const L=Buffer.alloc(4);L.writeUInt32LE(H.length);
const pq=new Uint16Array(V*4),nq=new Int8Array(V*4),uq=new Uint16Array(V*2),si=new Uint8Array(V*4),sw=new Uint8Array(V*4);
r.verts.forEach((v,i)=>{for(let c=0;c<3;c++){pq[i*4+c]=Math.round((v[c]-mn[c])/(mx[c]-mn[c])*65535);nq[i*4+c]=Math.round(v[3+c]*127)}uq[i*2]=Math.round(Math.min(1,Math.max(0,v[6]))*65535);uq[i*2+1]=Math.round(Math.min(1,Math.max(0,v[7]))*65535);for(let c=0;c<4;c++){si[i*4+c]=v[8+c];sw[i*4+c]=v[12+c]}});
const ix=new Uint16Array([...r.idx[0],...r.idx[1]]);const out=Buffer.concat([L,H,...[pq,uq,nq,si,sw,ix].map(a=>Buffer.from(a.buffer))]);
fs.mkdirSync(path.join(root,'public/assets'),{recursive:true});fs.writeFileSync(path.join(root,'public/assets/skater.bin'),out);console.log(out.length)})()
