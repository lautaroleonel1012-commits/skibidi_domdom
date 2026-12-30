// Map measured model motion to the same first indexed model used by the chip.
// Usage: node build_motion_speeds.js <addon-root> <starfall-root> <motion-json>
const fs=require("fs"),path=require("path");
const [addon,starfall,motionFile]=process.argv.slice(2);
if(!addon||!starfall||!motionFile){console.error("Faltan las rutas de addon, Starfall e informe");process.exit(1);}
const read=p=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,"");
const report=JSON.parse(read(motionFile)),index=JSON.parse(read(path.join(addon,"repo/models/models.json")));
const profiles=read(path.join(starfall,"data/profiles.txt")),balance=read(path.join(starfall,"data/balance.txt"));
const normalize=s=>s.replace(/\\/g,"/").toLowerCase();
const byPath=new Map(report.models.map(m=>[normalize(m.path),m]));
const indexed=new Set(Object.keys(index.models).map(normalize));
const flyerBlock=balance.match(/local flyers = \{([\s\S]*?)\n\}/)?.[1]||"";
const flyers=new Set([...flyerBlock.matchAll(/(npc_drg_\w+)=true/g)].map(m=>m[1]));
const matches=[...profiles.matchAll(/\["class"\]="([^"]+)"/g)],suggestions={},audit=[];
for(let i=0;i<matches.length;i++){
  const c=matches[i][1],part=profiles.slice(matches[i].index,matches[i+1]?.index??profiles.length);
  const modelBlock=part.match(/\["models"\]=\{([^}]*)\}/)?.[1]||"";
  const models=[...modelBlock.matchAll(/"([^"]+\.mdl)"/gi)].map(m=>normalize(m[1]));
  const model=models.find(m=>indexed.has(m))||models.find(m=>byPath.has(m));
  const motion=byPath.get(model),scale=Math.max(.25,Math.min(4,Number(part.match(/\["scale"\]=([-\d.]+)/)?.[1]||1)));
  let row={class:c,model:model||null,scale,flight:flyers.has(c),status:"sin evidencia suficiente"};
  if(row.flight)row.status="vuelo, se conserva el balance aéreo";
  else if(motion&&(motion.walk||motion.run)){
    const entry={};
    for(const kind of ["walk","run"]){
      const m=motion[kind];
      if(m){
        entry[kind]=Math.round(m.speed*scale*10)/10;
        entry[kind+"Confidence"]=m.confidence;
        if(m.name)entry[kind+"Name"]=m.name;
      }
    }
    suggestions[c]=entry;row={...row,status:"estimación disponible",...entry};
  }
  audit.push(row);
}
const q=s=>'"'+s.replace(/\\/g,"\\\\").replace(/"/g,'\\"')+'"';
const lua=o=>typeof o==="string"?q(o):typeof o==="number"?String(o):
  "{"+Object.entries(o).map(([k,v])=>"["+q(k)+"]="+lua(v)).join(",")+"}";
fs.writeFileSync(path.join(starfall,"data/motion_speeds.txt"),
  "-- Generated from model_motion.json. Values are unbounded animation estimates.\nreturn "+lua(suggestions)+"\n");
fs.writeFileSync(path.join(path.dirname(motionFile),"npc_motion_mapping.json"),JSON.stringify(audit,null,2));
console.log(JSON.stringify({classes:audit.length,withEstimates:Object.keys(suggestions).length,
  flight:audit.filter(x=>x.flight).length,without:audit.filter(x=>x.status==="sin evidencia suficiente").length}));
