// Сборка игры: node build.mjs  (нужен Node.js; npm install в этой папке)
// 1) склеивает src/*.js и three.js в ../game.js
// 2) делает ../assets/embedded.js — копию моделей машин для запуска двойным щелчком
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
await build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, format: 'iife', minify: true, target: 'es2020', outfile: path.join(root, 'game.js'), legalComments: 'none', nodePaths: [path.join(root, 'build/node_modules')] });
// встроенные копии файлов для запуска двойным щелчком: assets/embedded/<имя>.js
const embDir = path.join(root, 'assets/embedded');
fs.rmSync(embDir, { recursive: true, force: true });
fs.mkdirSync(embDir, { recursive: true });
const oldSingle = path.join(root, 'assets/embedded.js');
if (fs.existsSync(oldSingle)) fs.rmSync(oldSingle);
let count = 0;
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'embedded') walk(p); continue; }
    if (!/\.(glb|jpg|jpeg|png)$/i.test(e.name)) continue;
    const rel = path.relative(root, p).split(path.sep).join('/');
    const key = rel.replace(/[^a-zA-Z0-9]/g, '_');
    fs.writeFileSync(path.join(embDir, key + '.js'), 'window.EMBEDDED_ASSETS=window.EMBEDDED_ASSETS||{};window.EMBEDDED_ASSETS[' + JSON.stringify(rel) + ']="' + fs.readFileSync(p).toString('base64') + '";\n');
    count++;
  }
}
walk(path.join(root, 'assets'));
console.log('ok:', count, 'files embedded');
