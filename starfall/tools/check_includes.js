// Resolve requires like StarfallEx SF.ChoosePath, with the chip in a subdirectory.
const fs = require('fs'), path = require('path').posix;
const root = process.argv[2] || require('path').resolve(__dirname, '..'), prefix = 'skibidi';
const read = p => fs.readFileSync(require('path').join(root, p), 'utf8');
const main = read('main.txt');
const files = new Map([[`${prefix}/main.txt`, main]]);
for (const m of main.matchAll(/^--@include\s+(\S+)\s*$/gm)) {
  const key = path.normalize(`${prefix}/${m[1]}`);
  if (files.has(key)) throw Error(`Duplicado: ${key}`);
  files.set(key, read(m[1]));
}
function resolve(from, target) {
  const relative = path.normalize(path.join(path.dirname(from), target));
  return files.has(relative) ? relative : files.has(target) ? target : null;
}
let count = 0, failures = [];
for (const [file, code] of files) {
  for (const m of code.matchAll(/\brequire\s*\(\s*["']([^"']+)["']\s*\)/g)) {
    count++;
    if (!resolve(file, m[1])) failures.push(`${file} -> ${m[1]}`);
  }
}
const recipes = fs.readdirSync(require('path').join(root, 'data')).filter(n => /^pcf_\d+\.txt$/.test(n));
for (const name of recipes) {
  const target = `data/${name}`;
  if (!resolve(`${prefix}/main.txt`, target)) failures.push(`Dinámico: ${target}`);
}
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`OK: ${count} referencias literales y ${recipes.length} recetas dinámicas resueltas en skibidi/`);
