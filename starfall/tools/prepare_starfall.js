// Offline conversion of the user's Lua configuration and textual KV2 data.
// Does not execute addon Lua or read binary PCF files.
const fs = require('fs'), path = require('path');
const root = process.argv[2] && path.resolve(process.argv[2]);
if (!root) {
  console.error('Uso: node tools/prepare_starfall.js <raíz-del-addon> [destino]');
  process.exit(1);
}
const out = process.argv[3] ? path.resolve(process.argv[3]) : path.resolve(__dirname, '..');
const data = path.join(out, 'data');
fs.mkdirSync(data, {recursive:true});
const read = p => fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const models = JSON.parse(read(root+'/repo/models/models.json'));
const particles = JSON.parse(read(root+'/repo/particles/particles.json'));
const norm = s => String(s).replace(/\\/g,'/').replace(/^\/+|\/+$/g,'').toLowerCase();
const quote = s => '"'+String(s).replace(/[\\"\x00-\x1f\x7f]/g,c => c==='\\'?'\\\\':c==='"'?'\\"':'\\'+String(c.charCodeAt(0)).padStart(3,'0'))+'"';
function lua(v) {
  if (v===null || v===undefined) return 'nil';
  if (typeof v==='string') return quote(v);
  if (typeof v==='number') return Number.isFinite(v)?String(v):'nil';
  if (typeof v==='boolean') return String(v);
  if (Array.isArray(v)) return '{'+v.map(lua).join(',')+'}';
  return '{'+Object.entries(v).filter(([,x])=>x!==undefined&&x!==null).map(([k,x])=>'['+quote(k)+']='+lua(x)).join(',')+'}';
}
function moduleFile(name, value) {fs.writeFileSync(path.join(data,name+'.txt'),'return '+lua(value)+'\n','utf8');}
function unquote(s) {return s.replace(/\\([\\"nrt])/g,(_,c)=>({n:'\n',r:'\r',t:'\t'}[c]||c));}
function strings(s) {return [...s.matchAll(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g)].map(m=>unquote(m[1]??m[2]));}
function field(s,k) {const m=s.match(new RegExp('^\\s*ENT\\.'+k+'\\s*=\\s*([^\\r\\n]+)','m'));return m?m[1].split(/\s+--|\s+\/\//)[0].trim():'';}
function num(s,k,def) {const t=field(s,k);return /^-?\d+(?:\.\d+)?$/.test(t)?Number(t):def;}
function str(s,k) {return strings(field(s,k))[0]||'';}
function blockEnd(s,start) {
  let depth=0, quoted=false, escaped=false;
  for(let i=start;i<s.length;i++) {const c=s[i]; if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;} if(c==='"'){quoted=true;continue;} if(c==='{')depth++;else if(c==='}'&&--depth===0)return i+1;}
  return start;
}
function sequences(s) {
  const result=[];
  for(const m of s.matchAll(/PlaySequence(?:AndMove)?\s*\(\s*"([^"]+)"(?:\s*\.\.\s*math\.random\(\s*(\d+)\s*,\s*(\d+)\s*\))?/g)) {
    if(m[2]) {const a=Number(m[2]),b=Number(m[3]); if(b>=a&&b-a<12) for(let i=a;i<=b;i++)result.push(m[1]+i);}
    else result.push(m[1]);
  }
  return [...new Set(result)];
}
const modelMap={}, zipMap={};
for(const [name,z] of Object.entries({...models.zipFiles,...particles.zipFiles})) zipMap[name]={url:z.url,cacheId:z.cacheId,sha256:z.sha256};
for(const [name,rs] of Object.entries(models.models)) {
  modelMap[norm(name)]=rs.filter(r=>r.modelPath&&zipMap[r.zip]).sort((a,b)=>(a.cacheWarnings?.length||0)-(b.cacheWarnings?.length||0)||(a.unresolvedDependencies?.length||0)-(b.unresolvedDependencies?.length||0)).map(r=>({zip:r.zip,path:r.modelPath,unresolved:r.unresolvedDependencies?.length||0,warnings:r.cacheWarnings?.length||0}));
}
const materialMap={}; for(const [k,v] of Object.entries(particles.materialFiles)) materialMap[norm(k).replace(/\.vmt$/,'')]={zip:v.zip,path:v.materialPath};
const names={}, recipeFiles=[], recipeIds={}; let definitions=0, recipesWithMaterial=0;
let pcfNum=0;
for(const [pcf,s] of Object.entries(particles.files)) {
  pcfNum++; const recipes={}; const re=/"DmeParticleSystemDefinition"\s*\{/g; let m;
  while((m=re.exec(s))) {
    const start=s.indexOf('{',m.index), end=blockEnd(s,start); if(end<=start)continue;
    const body=s.slice(start,end); re.lastIndex=end;
    const kv={}; for(const f of body.matchAll(/"([^"\r\n]+)"\s+"([^"\r\n]+)"\s+"((?:\\.|[^"\\])*)"/g)) {const k=norm(f[1]); if(!(k in kv))kv[k]=unquote(f[3]);}
    const id=kv.id, name=kv.name; if(!id||!name)continue;
    const material=norm(kv.material||'').replace(/\.vmt$/,''); const mat=materialMap[material];
    const n=(keys,d)=>{for(const k of keys){const x=Number(kv[k]);if(kv[k]!==undefined&&Number.isFinite(x))return x;}return d;};
    const recipe={material:material||undefined,rate:n(['emission_rate'],0),burst:n(['num_to_emit','number to emit','count'],0),life:n(['lifetime_max','lifetime_min','lifetime'],1),size:n(['radius_max','radius_min','radius'],8),alpha:n(['alpha_max','alpha_min'],255),children:/"children"\s+"element_array"\s*\[\s*[^\s\]]/.test(body)};
    recipes[id]=recipe; definitions++; if(mat)recipesWithMaterial++;
    const idx=norm(name); (names[idx]??=[]).push({pcf:pcfNum,id,name});
  }
  recipeIds[pcf]=new Set(Object.keys(recipes));
  recipeFiles.push('pcf_'+String(pcfNum).padStart(3,'0')); moduleFile(recipeFiles.at(-1),recipes);
}
const particleMap={}; for(const [name,rs] of Object.entries(particles.particleIndex)) {
  particleMap[norm(name)]=rs.map(r=>({pcf:r.pcf,id:r.id,zips:r.zips||[],modelZips:r.modelZips||[],missing:r.unresolvedMaterials?.length||0}));
}
const pcfLookup=Object.fromEntries(Object.keys(particles.files).map((k,i)=>[k,i+1]));
const profiles=[]; const audit=[];
const entityDir=root+'/lua/entities';
for(const f of fs.readdirSync(entityDir).filter(f=>/^npc_drg_.*\.lua$/i.test(f)).sort()) {
  const s=read(entityDir+'/'+f), raw=field(s,'Models');
  let modelText=raw;
  const mi=s.search(/^\s*ENT\.Models\s*=/m); if(mi>=0){const b=s.indexOf('{',mi);if(b>=0&&b-mi<35)modelText=s.slice(b,blockEnd(s,b));}
  const ms=strings(modelText).map(norm).filter(x=>x.endsWith('.mdl'));
  const effects=[...new Set(strings(s).map(norm).filter(x=>particleMap[x]))];
  const binds={}, animations={};
  const bindMatches=[...s.matchAll(/\[\s*(IN_ATTACK2|IN_ATTACK|IN_RELOAD|IN_JUMP)\s*\]/g)];
  for(const key of ['IN_ATTACK','IN_ATTACK2','IN_RELOAD','IN_JUMP']) {
    const j=bindMatches.findIndex(m=>m[1]===key); binds[key]=j>=0;
    if(j>=0) animations[key]=sequences(s.slice(bindMatches[j].index,bindMatches[j+1]?.index||Math.min(s.length,bindMatches[j].index+5000))).slice(0,12);
  }
  const hooks=[...s.matchAll(/function\s+ENT:(\w+)/g)].map(m=>m[1]);
  const prof={class:f.replace(/\.lua$/i,''),name:str(s,'PrintName')||f.replace(/\.lua$/i,''),models:ms,effects,melee:num(s,'MeleeAttackRange',70),range:num(s,'RangeAttackRange',600),reach:num(s,'ReachEnemyRange',35),scale:num(s,'ModelScale',1),sight:num(s,'SightRange',2000),binds,animations,custom:hooks.filter(x=>!['HPPERC','EatableENTSizeChecker'].includes(x))};
  profiles.push(prof); audit.push({class:prof.class,models:ms.length,matchedModels:ms.filter(x=>modelMap[x]?.length).length,effects:effects.length,customHooks:prof.custom.length});
}
moduleFile('profiles',profiles); moduleFile('resources',{models:modelMap,particles:particleMap,zips:zipMap,materials:materialMap,pcfs:pcfLookup});
const imageDir=path.join(root,'materials','entities');
if(fs.existsSync(imageDir)) {
  const images=new Map();
  for(const name of fs.readdirSync(imageDir).sort()) {
    const match=name.match(/^(.+)\.(png|jpg|jpeg)$/i);
    if(match)images.set(norm(match[1]),name);
  }
  const menuImages={};
  for(const p of profiles)if(images.has(norm(p.class)))menuImages[p.class]=images.get(norm(p.class));
  moduleFile('menu_images',menuImages);
}
// The runtime downloads this compact catalog rather than the full KV2 index.
// Bind it to the recipes bundled in the chip so incompatible updates are rejected.
const recipeHash=require('crypto').createHash('sha256');
for(const name of recipeFiles) {
  recipeHash.update(name+'\0');
  recipeHash.update(fs.readFileSync(path.join(data,name+'.txt')));
}
const revision=recipeHash.digest('hex');
moduleFile('catalog_revision',revision);
const catalog={format:'shkibidi_starfall_catalog',version:1,revision,
  models:modelMap,particles:particleMap,zips:zipMap,materials:materialMap,pcfs:pcfLookup};
fs.writeFileSync(path.join(out,'catalog.json'),JSON.stringify(catalog),'utf8');
const missingRecipes=[];
for(const [name,rs] of Object.entries(particles.particleIndex)) for(const r of rs) {
  if(!recipeIds[r.pcf]?.has(r.id))missingRecipes.push({name,pcf:r.pcf,id:r.id});
}
const report={classes:profiles.length,definitions,recipesWithMaterial,pcfFiles:pcfNum,
  classesWithModels:profiles.filter(p=>p.models.some(m=>modelMap[m]?.length)).length,
  classesWithEffects:profiles.filter(p=>p.effects.length).length,missingRecipes,profiles:audit};
fs.writeFileSync(path.join(out,'audit.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({classes:profiles.length,definitions,recipesWithMaterial,pcfFiles:pcfNum,models:Object.keys(modelMap).length,classesWithModels:profiles.filter(p=>p.models.some(m=>modelMap[m]?.length)).length,classesWithEffects:profiles.filter(p=>p.effects.length).length}));
