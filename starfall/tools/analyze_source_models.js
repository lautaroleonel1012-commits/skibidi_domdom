// Read-only Source v48/v49 MDL locomotion analysis. Node.js 18+.
// Usage: node analyze_source_models.js <addon-root> <report-directory>
const fs = require("fs"), path = require("path");
const [rootArg, outArg] = process.argv.slice(2);
if (!rootArg || !outArg) {
  console.error("Uso: node analyze_source_models.js <raiz-addon> <directorio-informe>");
  process.exit(1);
}
const root = path.resolve(rootArg), out = path.resolve(outArg);
const add = (a,b) => a.map((v,i)=>v+b[i]);
const sub = (a,b) => a.map((v,i)=>v-b[i]);
const mul = (a,k) => a.map(v=>v*k);
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const norm = a => Math.sqrt(dot(a,a));
const qnorm = q => {const n=norm(q); return n>1e-9?mul(q,1/n):[0,0,0,1];};
function qmul(a,b) {
  const [x,y,z,w]=a,[X,Y,Z,W]=b;
  return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z];
}
function rotate(q,v) {
  const t=qmul(qmul(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]);
  return t.slice(0,3);
}
function eulerQ(a) {
  const [r,p,y]=a.map(v=>v/2), sr=Math.sin(r),cr=Math.cos(r),sp=Math.sin(p),cp=Math.cos(p),sy=Math.sin(y),cy=Math.cos(y);
  return qnorm([sr*cp*cy-cr*sp*sy,cr*sp*cy+sr*cp*sy,cr*cp*sy-sr*sp*cy,cr*cp*cy+sr*sp*sy]);
}
function angleBetween(a,b) {return 2*Math.acos(Math.min(1,Math.abs(dot(qnorm(a),qnorm(b)))))*180/Math.PI;}
function walkFiles(dir) {
  let list=[];
  for (const e of fs.readdirSync(dir,{withFileTypes:true})) {
    const f=path.join(dir,e.name);
    if(e.isDirectory()) list.push(...walkFiles(f));
    else if(e.isFile() && /\.mdl$/i.test(e.name)) list.push(f);
  }
  return list;
}
function inspect(file) {
  const b=fs.readFileSync(file);
  function range(o,n) {if(!Number.isInteger(o)||o<0||n<0||o+n>b.length)throw Error("offset fuera del MDL: "+o+"+"+n);}
  const i=o=>{range(o,4);return b.readInt32LE(o);};
  const f=o=>{range(o,4);let v=b.readFloatLE(o);if(!Number.isFinite(v)||Math.abs(v)>1e8)throw Error("float inválido");return v;};
  const u16=o=>{range(o,2);return b.readUInt16LE(o);};
  const i16=o=>{range(o,2);return b.readInt16LE(o);};
  const v3=o=>[f(o),f(o+4),f(o+8)];
  const cstr=o=>{range(o,1);let end=b.indexOf(0,o);if(end<o||end-o>1024)throw Error("cadena inválida");return b.toString("utf8",o,end);};
  const byte=o=>{range(o,1);return b[o];};
  const table=(n,o,stride,limit)=>{if(n<0||n>limit)throw Error("tabla inválida: "+n);if(n)range(o,n*stride);};
  if(b.toString("ascii",0,4)!=="IDST")throw Error("firma distinta de IDST");
  const version=i(4);
  if(version!==48&&version!==49)throw Error("versión no soportada "+version);
  const nb=i(156),bo=i(160),na=i(180),ao=i(184),ns=i(188),so=i(192);
  table(nb,bo,216,512);table(na,ao,100,8192);table(ns,so,212,8192);
  const bones=[];
  for(let k=0;k<nb;k++) {
    const o=bo+k*216, parent=i(o+4);
    if(parent>=nb||parent===k||parent< -1)throw Error("padre inválido");
    bones.push({name:cstr(o+i(o)),parent,pos:v3(o+32),q:qnorm([f(o+44),f(o+48),f(o+52),f(o+56)]),
      rot:v3(o+60),ps:v3(o+72),rs:v3(o+84)});
  }
  const legRe=/(thigh|calf|shin|foot|feet|toe|ankle|heel|knee|leg)/i;
  const distalRe=/(foot|feet|ankle|heel|toe)/i;
  const legs=bones.map((x,k)=>legRe.test(x.name)?k:-1).filter(k=>k>=0);
  const side=n=>/(left|(?:^|[_. -])l(?:[_. 0-9-]|$))/i.test(n)?"L":
    /(right|(?:^|[_. -])r(?:[_. 0-9-]|$))/i.test(n)?"R":"?";
  let feet=[];
  for(const s of ["L","R"]) {
    let candidates=legs.filter(k=>side(bones[k].name)===s&&distalRe.test(bones[k].name));
    if(!candidates.length)candidates=legs.filter(k=>side(bones[k].name)===s);
    candidates.sort((a,c)=>Number(/toe/i.test(bones[a].name))-Number(/toe/i.test(bones[c].name))||
      Number(!/foot|ankle/i.test(bones[a].name))-Number(!/foot|ankle/i.test(bones[c].name)));
    if(candidates.length)feet.push(candidates[0]);
  }
  if(!feet.length)feet=legs.filter(k=>distalRe.test(bones[k].name)).slice(0,4);
  const pelvis=bones.findIndex(x=>/pelvis|hips/i.test(x.name));
  const half=h=>{const sign=h&0x8000?-1:1,ex=(h>>10)&31,m=h&1023;
    return sign*(ex===0?m/1024*Math.pow(2,-14):(1+m/1024)*Math.pow(2,ex-15));};
  const implied=(x,y,z,neg)=>qnorm([x,y,z,(neg?-1:1)*Math.sqrt(Math.max(0,1-x*x-y*y-z*z))]);
  function rawQ48(o) {return implied((u16(o)-32768)/32768,(u16(o+2)-32768)/32768,
    ((u16(o+4)&32767)-16384)/16384,!!(u16(o+4)&32768));}
  function rawQ64(o) {range(o,8);const n=b.readBigUInt64LE(o),v=k=>Number((n>>BigInt(k))&0x1fffffn);
    return implied((v(0)-1048576)/1048576.5,(v(21)-1048576)/1048576.5,(v(42)-1048576)/1048576.5,!!(n>>63n));}
  function channel(o,frame) {
    let k=frame;
    for(let guard=0;guard<10000;guard++) {
      const valid=byte(o),total=byte(o+1);
      if(!total||!valid||valid>total)throw Error("canal comprimido inválido");
      if(k<total)return i16(o+2*Math.min(k+1,valid));
      k-=total;o+=2*(valid+1);
    }
    throw Error("canal demasiado largo");
  }
  function values(o,frame,scale) {
    return scale.map((v,k)=>{const offset=i16(o+k*2);return offset>0?channel(o+offset,frame)*v:0;});
  }
  function pose(desc,frame) {
    let start=desc+i(desc+56), local=frame;
    const block=i(desc+52), sectionFrames=i(desc+84), frames=i(desc+16);
    if(sectionFrames>0) {
      let section=Math.floor(frame/sectionFrames);
      if(frames>sectionFrames&&frame===frames-1){section=Math.floor(frames/sectionFrames)+1;local=0;}
      else local=frame-section*sectionFrames;
      const sec=desc+i(desc+80)+section*8;
      if(i(sec)!==0)throw Error("sección externa");
      start=desc+i(sec+4);
    } else if(block!==0)throw Error("bloque externo");
    const poses=bones.map(x=>({p:x.pos,q:x.q}));
    if(i(desc+12)&32)return poses;
    let at=start;
    for(let guard=0;guard<=nb&&at>0;guard++) {
      const k=byte(at),flags=byte(at+1),next=i16(at+2);
      if(k>=nb)break;
      const bone=bones[k],delta=!!(flags&16);
      if(delta)throw Error("pista delta sin pose base");
      let p=bone.pos,q=bone.q, data=at+4;
      if(flags&2)q=rawQ48(data);
      else if(flags&32)q=rawQ64(data);
      else if(flags&8)q=eulerQ(add(bone.rot,values(data,local,bone.rs)));
      if(flags&1) {
        const v=data+((flags&2)?6:0)+((flags&32)?8:0);
        p=[half(u16(v)),half(u16(v+2)),half(u16(v+4))];
      } else if(flags&4) p=add(bone.pos,values(data+((flags&8)?6:0),local,bone.ps));
      poses[k]={p,q};
      if(next<=0)break;
      at+=next;
      if(guard===nb)throw Error("bucle de pistas");
    }
    return poses;
  }
  function world(poses) {
    const cache=new Array(nb),visiting=new Set();
    function get(k) {
      if(cache[k])return cache[k];
      if(visiting.has(k))throw Error("ciclo de huesos");
      visiting.add(k);
      const x=poses[k],parent=bones[k].parent;
      if(parent<0)cache[k]=x;
      else {const p=get(parent);cache[k]={p:add(p.p,rotate(p.q,x.p)),q:qnorm(qmul(p.q,x.q))};}
      visiting.delete(k);return cache[k];
    }
    return get;
  }
  function rootSpeed(desc,duration) {
    const count=i(desc+20),off=i(desc+24);
    if(count<=0||!off||duration<=0)return 0;
    table(count,desc+off,44,4096);
    let prev=[0,0,0],distance=0;
    for(let k=0;k<count;k++) {
      const p=v3(desc+off+k*44+32);
      distance+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);prev=p;
    }
    return distance/duration;
  }
  const sequences=[];
  for(let k=0;k<ns;k++) {
    const o=so+k*212;
    let name,activity;
    try {name=cstr(o+i(o+4));activity=cstr(o+i(o+8));}catch(e){continue;}
    const label=(name+" "+activity).toLowerCase();
    if(!/(walk|run|jog|sprint|march)/.test(label)||/(attack|jump|death|fall|swim|fly|gesture|strafe|turn|aim|shoot|pose|crouch|back|left|right)/.test(label))continue;
    const type=/(run|jog|sprint)/.test(label)?"run":"walk";
    try {
      const gx=i(o+68),gy=i(o+72),aiOff=i(o+60);
      if(gx<1||gy<1||!aiOff)throw Error("mezcla sin animación");
      const ai=i16(o+aiOff);
      if(ai<0||ai>=na)throw Error("índice de animación externo");
      const desc=ao+ai*100, fps=f(desc+8),frames=i(desc+16),flags=i(desc+12);
      if(fps<=0||frames<3||frames>100000||flags&4)throw Error("duración o animación delta");
      const duration=(frames-1)/fps, root=rootSpeed(desc,duration);
      let travel=null,angular=null,legMotion=false;
      if(feet.length&&legs.length) {
        const paths=feet.map(()=>[]),angles=legs.map(()=>[]);
        const samples=Math.min(25,frames);
        for(let t=0;t<samples;t++) {
          const frame=Math.round(t*(frames-1)/(samples-1)),ps=pose(desc,frame),w=world(ps);
          const origin=pelvis>=0?w(pelvis).p:[0,0,0];
          feet.forEach((bone,j)=>paths[j].push(sub(w(bone).p,origin)));
          legs.forEach((bone,j)=>angles[j].push(ps[bone].q));
        }
        angular=Math.max(...angles.map(qs=>Math.max(...qs.map(q=>angleBetween(q,qs[0])))));
        // Principal horizontal axis of foot motion, centred separately per foot.
        let xx=0,xy=0,yy=0;
        for(const pts of paths) {
          const mean=mul(pts.reduce(add,[0,0,0]),1/pts.length);
          for(const p of pts){const d=sub(p,mean);xx+=d[0]*d[0];xy+=d[0]*d[1];yy+=d[1]*d[1];}
        }
        const theta=0.5*Math.atan2(2*xy,xx-yy),axis=[Math.cos(theta),Math.sin(theta),0];
        travel=Math.max(...paths.map(pts=>{let d=pts.map(p=>dot(p,axis));return Math.max(...d)-Math.min(...d);}));
        legMotion=angular>=5&&travel>=0.5;
      }
      const estimate=root>0.5?root:(legMotion?travel/(0.60*duration):null);
      const method=root>0.5?"root_motion":legMotion?"foot_excursion":"unavailable";
      const confidence=!legMotion||estimate===null?"low":root>0.5&&gx*gy===1&&feet.length===2?"high":"medium";
      sequences.push({name,activity,type,duration,fps,frames,blends:gx*gy,rootSpeed:root,
        legAngularDeg:angular,footTravel:travel,legMotion,speed:estimate,method,confidence});
    } catch(e) {sequences.push({name,activity,type,confidence:"low",error:e.message});}
  }
  const summarize=type=>{
    const good=sequences.filter(s=>s.type===type&&s.legMotion&&s.speed>0&&s.speed<3000);
    if(!good.length)return null;
    const preferred=good.filter(s=>s.confidence==="high");
    const rows=preferred.length?preferred:good;
    const speeds=rows.map(s=>s.speed).sort((a,b)=>a-b);
    const median=speeds.length%2?speeds[(speeds.length-1)/2]:(speeds[speeds.length/2-1]+speeds[speeds.length/2])/2;
    const representative=rows.reduce((a,b)=>Math.abs(a.speed-median)<=Math.abs(b.speed-median)?a:b);
    return {speed:median,name:representative.name,confidence:preferred.length?"high":"medium",sequences:rows.length};
  };
  return {path:path.relative(root,file).replace(/\\/g,"/").toLowerCase(),version,bones:nb,
    legBones:legs.map(k=>bones[k].name),footBones:feet.map(k=>bones[k].name),
    sequences,walk:summarize("walk"),run:summarize("run")};
}
const results=[];
for(const file of walkFiles(path.join(root,"models")).sort()) {
  try {results.push(inspect(file));}
  catch(e){results.push({path:path.relative(root,file).replace(/\\/g,"/").toLowerCase(),error:e.message});}
}
fs.mkdirSync(out,{recursive:true});
const report={format:"shkibidi_model_motion",version:1,
  notes:["Speeds are Source units per second at native animation rate.",
    "Foot-excursion estimates assume a 60% stance phase and are approximate.",
    "Only the first blend is sampled. Included models, layers, IK and procedural bones are not evaluated.",
    "Bone names and locomotion labels are heuristics; missing evidence does not prove absence of legs."],
  models:results};
fs.writeFileSync(path.join(out,"model_motion.json"),JSON.stringify(report,null,2));
const csvCell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
const rows=[["model","version","legBones","footBones","walkSpeed","walkConfidence","runSpeed","runConfidence","error"]];
for(const m of results)rows.push([m.path,m.version,m.legBones?.length,m.footBones?.length,
  m.walk?.speed?.toFixed(1),m.walk?.confidence,m.run?.speed?.toFixed(1),m.run?.confidence,m.error]);
fs.writeFileSync(path.join(out,"model_motion.csv"),rows.map(r=>r.map(csvCell).join(",")).join("\n")+"\n");
console.log(JSON.stringify({models:results.length,errors:results.filter(x=>x.error).length,
  withLegBones:results.filter(x=>x.legBones?.length).length,
  withWalk:results.filter(x=>x.walk).length,withRun:results.filter(x=>x.run).length,out}));
