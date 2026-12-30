// Usage: node tools/validate_catalog.js [path-to-repo]
// Pass the repository root to also verify every ZIP's SHA-256.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.resolve(__dirname, "..");
const repo = process.argv[2] && path.resolve(process.argv[2]);
const base = "https://raw.githubusercontent.com/lautaroleonel1012-commits/skibidi_domdom/main/";
const errors = [];
function check(ok, message) { if (!ok) errors.push(message); }
async function fileSha(file) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
async function main() {
  const c = JSON.parse(fs.readFileSync(path.join(root, "catalog.json"), "utf8"));
  check(c.format === "shkibidi_starfall_catalog" && c.version === 1, "Formato inválido");
  const recipes = fs.readdirSync(path.join(root, "data")).filter(f => /^pcf_\d+\.txt$/.test(f)).sort();
  const hash = crypto.createHash("sha256");
  for (const f of recipes) {
    hash.update(f.slice(0, -4) + "\0");
    hash.update(fs.readFileSync(path.join(root, "data", f), "utf8").replace(/\r\n/g, "\n"));
  }
  const revision = hash.digest("hex");
  const bundled = fs.readFileSync(path.join(root, "data", "catalog_revision.txt"), "utf8").match(/return\s+"([a-f0-9]+)"/);
  check(c.revision === revision && bundled && bundled[1] === revision, "Revisión de recetas incompatible");
  for (const [name, zip] of Object.entries(c.zips)) {
    const relative = typeof zip.url === "string" && zip.url.startsWith(base) && zip.url.slice(base.length);
    check(relative && /^zips\/(models|particles)\/[\w.-]+\.zip$/.test(relative)
      && !relative.includes("..") && relative.split("/").pop() === name, "URL inválida: " + name);
    check(/^\d+$/.test(zip.cacheId) && /^[a-f0-9]{64}$/i.test(zip.sha256), "Metadatos inválidos: " + name);
    if (repo && relative) {
      const file = path.join(repo, ...relative.split("/"));
      try { check(await fileSha(file) === zip.sha256, "SHA-256 distinto: " + name); }
      catch (e) { errors.push("No se pudo leer " + name + ": " + e.message); }
    }
  }
  for (const [name, rows] of Object.entries(c.models)) for (const row of rows) {
    const id = row.path && row.path.match(/^models\/pac3_cache\/(\d+)\/.+\.mdl$/i);
    check(id && c.zips[row.zip] && id[1] === c.zips[row.zip].cacheId && !row.path.includes(".."), "Modelo inválido: " + name);
  }
  for (const [name, row] of Object.entries(c.materials)) {
    const id = row.path && row.path.match(/^pac3_cache\/(\d+)\/.+/i);
    check(id && c.zips[row.zip] && id[1] === c.zips[row.zip].cacheId && !row.path.includes(".."), "Material inválido: " + name);
  }
  for (const [name, rows] of Object.entries(c.particles)) for (const row of rows) {
    check(c.pcfs[row.pcf] && typeof row.id === "string", "Partícula inválida: " + name);
    for (const zip of [...row.zips, ...row.modelZips]) check(c.zips[zip], "ZIP ausente: " + zip);
  }
  if (errors.length) {
    console.error(errors.slice(0, 50).join("\n"));
    console.error(errors.length + " errores");
    process.exitCode = 1;
  } else {
    console.log("Catálogo válido · " + Object.keys(c.zips).length + " ZIP · " + recipes.length + " recetas"
      + (repo ? " · SHA-256 verificados" : ""));
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
