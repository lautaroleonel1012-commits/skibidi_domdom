// Extracts conservative, static hints. It never executes the original addon.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const addon = path.resolve(process.argv[2]), output = path.resolve(process.argv[3]);
const repo = path.join(addon, 'repo');
const tracked = cp.execFileSync('git', ['-C', repo, '-c', 'core.quotepath=false', 'ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', 'sound'], {encoding:'utf8', maxBuffer:16*1024*1024})
  .split('\0').filter(Boolean).map(p => p.slice(6));
const soundPaths = new Map(tracked.map(p => [p.toLowerCase(), p]));
const quote = s => '"' + String(s).replace(/[\\"\x00-\x1f\x7f]/g, c => c === '\\' ? '\\\\' : c === '"' ? '\\"' : '\\' + String(c.charCodeAt(0)).padStart(3,'0')) + '"';
function lua(v) {
  if (typeof v === 'string') return quote(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return '{' + v.map(lua).join(',') + '}';
  return '{' + Object.entries(v).map(([k,x]) => '[' + quote(k) + ']=' + lua(x)).join(',') + '}';
}
const clean = s => s.split(/\r?\n/).filter(l => !/^\s*(?:--|\/\/)/.test(l))
  .map(l => l.replace(/\s+(?:--|\/\/).*$/, '')).join('\n');
function pathsIn(s) {
  const result = [];
  // Expand the common "prefix"..math.random(a,b).."suffix.wav" form.
  for (const m of s.matchAll(/"([^"\r\n]*)"\s*\.\.\s*math\.random\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*\.\.\s*"([^"\r\n]*)"/g)) {
    const a=+m[2], b=+m[3];
    if (b >= a && b-a < 12) for(let n=a;n<=b;n++) result.push(m[1]+n+m[4]);
  }
  for (const m of s.matchAll(/["']([^"'\r\n]+\.(?:wav|mp3|ogg))["']/gi)) result.push(m[1]);
  return result;
}
function aliasesIn(text) {
  const aliases = new Map();
  for (const m of text.matchAll(/sound\.Add\s*\(\s*\{/g)) {
    let depth=1, quoteChar='', escaped=false, i=m.index+m[0].length;
    const start=i;
    for (;i<text.length && depth;i++) {
      const c=text[i];
      if (quoteChar) {
        if (escaped) escaped=false;
        else if (c==='\\') escaped=true;
        else if (c===quoteChar) quoteChar='';
      } else if (c==='"' || c==="'") quoteChar=c;
      else if (c==='{') depth++;
      else if (c==='}') depth--;
    }
    const block=text.slice(start,i-1), name=block.match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1];
    if (name) aliases.set(name.toLowerCase(),pathsIn(block));
  }
  return aliases;
}
const globalAliases = new Map();
const autorun = path.join(addon,'lua','autorun');
for (const f of fs.readdirSync(autorun,{withFileTypes:true})) {
  if (!f.isFile() || !f.name.endsWith('.lua')) continue;
  for (const [k,v] of aliasesIn(clean(fs.readFileSync(path.join(autorun,f.name),'utf8')))) globalAliases.set(k,v);
}
const entities = path.join(addon,'lua','entities'), rows = {}, audit = {};
let mapped=0, unresolved=0, actions=0;
for (const file of fs.readdirSync(entities).filter(f=>/^npc_drg_.*\.lua$/i.test(f)).sort()) {
  const text = clean(fs.readFileSync(path.join(entities,file),'utf8'));
  const aliases = new Map([...globalAliases,...aliasesIn(text)]);
  const sounds = {}, animations = {}, add = (event, raw) => {
    const expanded = pathsIn(raw);
    for (const m of raw.matchAll(/["']([^"'\r\n]+)["']/g)) {
      const alias = aliases.get(m[1].toLowerCase());
      if (alias) expanded.push(...alias);
    }
    for (let p of expanded) {
      p = p.replace(/\\/g,'/').replace(/^sound\//i,'');
      const real = soundPaths.get(p.toLowerCase());
      if (!real) { unresolved++; continue; }
      if (/theme|music|soundtrack/i.test(path.basename(real))) continue;
      const list = sounds[event] || (sounds[event]=[]);
      if (!list.includes(real)) { list.push(real); mapped++; }
    }
  };
  const fields = {OnSpawnSounds:'spawn',OnIdleSounds:'idle',OnDamageSounds:'hurt',OnDeathSounds:'death',Footsteps:'step'};
  for (const m of text.matchAll(/ENT\.(OnSpawnSounds|OnIdleSounds|OnDamageSounds|OnDeathSounds|Footsteps)\s*=\s*\{([^}]*?)\}/gs)) add(fields[m[1]],m[2]);
  let event = null;
  for (const line of text.split('\n')) {
    const fn = line.match(/function\s+ENT:(\w+)/);
    if (fn) {
      const f=fn[1].toLowerCase();
      event = /melee/.test(f) ? 'primary' : /range/.test(f) ? 'secondary'
        : /death/.test(f) ? 'death' : /damage|injur/.test(f) ? 'hurt'
        : /spawn|initialize/.test(f) ? 'spawn' : /idle/.test(f) ? 'idle' : /footstep|land/.test(f) ? 'step' : null;
    }
    const bind = line.match(/\[\s*(IN_ATTACK2|IN_ATTACK|IN_RELOAD)\s*\]/);
    if(bind) event = ({IN_ATTACK:'primary',IN_ATTACK2:'secondary',IN_RELOAD:'special'})[bind[1]];
    if(event && /:(?:EmitSound|PlaySound|StartLoopingSound)\s*\(/.test(line)) add(event,line);
    if (['primary','secondary','special'].includes(event)) {
      for (const m of line.matchAll(/:(?:PlaySequence(?:AndMove|AndWait)?|SetSequence)\s*\(\s*"([^"]+)"(?:\s*\.\.\s*math\.random\(\s*(\d+)\s*,\s*(\d+)\s*\))?/g)) {
        const list = animations[event] || (animations[event]=[]);
        const values = m[2] ? Array.from({length:Math.max(0,Math.min(8,+m[3]-+m[2]+1))},(_,i)=>m[1]+(+m[2]+i)) : [m[1]];
        for (const v of values) if (!list.includes(v) && list.length < 12) list.push(v);
      }
    }
  }
  // Some addons emit from custom Think handlers. Classify only recognizable names.
  for (const p of pathsIn(text)) {
    const real = soundPaths.get(p.replace(/^sound\//i,'').toLowerCase());
    if (!real || Object.values(sounds).some(list=>list.includes(real))) continue;
    const name = path.basename(real).toLowerCase();
    const e = /idle|ambient|engine|loop/.test(name) ? 'idle' : /death|die/.test(name) ? 'death'
      : /spawn|intro/.test(name) ? 'spawn' : /step|foot/.test(name) ? 'step'
      : /hurt|damage|pain/.test(name) ? 'hurt' : /laser|cannon|shoot|shot|fire/.test(name) ? 'secondary'
      : /attack|melee|slash|punch|kick|hit/.test(name) ? 'primary' : null;
    if (e) add(e, '"'+real+'"');
  }
  const has = re => re.test(text);
  const melee = has(/function\s+ENT:OnMeleeAttack\b/), ranged = has(/function\s+ENT:OnRangeAttack\b/);
  const b1 = has(/\[\s*IN_ATTACK\s*\]/), b2 = has(/\[\s*IN_ATTACK2\s*\]/), b3 = has(/\[\s*IN_RELOAD\s*\]/);
  const bindText = key => text.match(new RegExp('\\[\\s*'+key+'\\s*\\]([\\s\\S]*?)(?=\\[\\s*IN_|if SERVER then|$)'))?.[1] || '';
  const rangedHint = s => /laser|projectile|shoot|bullet|cannon|rangeattack/i.test(s);
  // These are hints for the adapted actions, not execution of original callbacks.
  const primary = melee ? 'melee' : rangedHint(bindText('IN_ATTACK')) || (ranged && !b1) ? 'ranged' : 'melee';
  const secondary = ranged || rangedHint(bindText('IN_ATTACK2')) ? 'ranged' : 'sweep';
  const special = b3 && rangedHint(bindText('IN_RELOAD')) ? 'ranged' : b3 ? 'special' : 'pulse';
  const factions = [...(text.match(/ENT\.Factions\s*=\s*\{([^}]*?)\}/s)?.[1] || '').matchAll(/["']([^"']+)["']/g)].map(m=>m[1]);
  const className = file.replace(/\.lua$/i,'');
  const hidden = /^npc_drg_(?:\s*pochitay|headcrab|testhuman|testnextbot|testsprite|test2dnextbot|zombie)$/i.test(className);
  rows[className] = {sounds, animations, factions, hidden, modes:[primary,secondary,special],
    explicit:[melee||b1,ranged||b2,b3]};
  const hooks = [...new Set([...text.matchAll(/function\s+ENT:(\w+)/g)].map(m=>m[1]))];
  audit[className] = {hidden, modes:rows[className].modes, explicit:rows[className].explicit,
    mappedSounds:new Set(Object.values(sounds).flat()).size,
    animationHints:Object.values(animations).flat().length,
    originalHooks:hooks.filter(h=>/^(On|Custom|Handle)/.test(h))};
  actions += Number(melee||b1)+Number(ranged||b2)+Number(b3);
}
fs.writeFileSync(output, 'return '+lua(rows)+'\n','utf8');
if (process.argv[4]) fs.writeFileSync(path.resolve(process.argv[4]), JSON.stringify({
  note:'Los hooks originales se enumeran para revisión. No implica que estén portados.',
  classes:audit
},null,2)+'\n','utf8');
console.log(JSON.stringify({classes:Object.keys(rows).length, soundReferences:mapped, unresolvedSoundReferences:unresolved, explicitActions:actions}));
