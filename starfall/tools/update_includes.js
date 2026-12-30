// Refresh explicit Starfall includes after changing the data directory.
const fs = require('fs');
const path = require('path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const main = path.join(root, 'main.txt');
const data = path.join(root, 'data');
const begin = '-- SHKIBIDI INCLUDES BEGIN';
const end = '-- SHKIBIDI INCLUDES END';
const original = fs.readFileSync(main, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';
const source = original.replace(/\r\n/g, '\n');
const names = fs.readdirSync(data, {withFileTypes: true})
  .filter(e => e.isFile() && e.name.endsWith('.txt'))
  .map(e => e.name).sort();
if (!names.length || names.some(n => !/^[a-z0-9_]+\.txt$/.test(n))) {
  throw new Error('La carpeta data contiene nombres de scripts inesperados o está vacía');
}
const block = [begin, ...names.map(n => '--@include data/' + n), end].join('\n');
let updated;
if (source.includes(begin) && source.includes(end)) {
  const start = source.indexOf(begin), stop = source.indexOf(end, start) + end.length;
  updated = source.slice(0, start) + block + source.slice(stop);
} else {
  if (!source.includes('--@includedir data')) throw new Error('No se encontró la declaración anterior');
  updated = source.replace('--@includedir data', block);
}
if (process.argv.includes('--check')) {
  if (source !== updated) throw new Error('Las declaraciones de inclusión no están actualizadas');
} else {
  fs.writeFileSync(main, updated.replace(/\n/g, eol), 'utf8');
}
console.log(`${names.length} scripts declarados`);
