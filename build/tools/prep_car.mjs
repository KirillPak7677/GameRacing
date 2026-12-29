import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, weld, simplify, prune, textureCompress, metalRough, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [,, inp, out, target = '60000'] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
const root = doc.getRoot();
const drop = /shadow|numberplate|carbadge/i;
let removed = 0;
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  const m = prim.getMaterial();
  if (m && drop.test(m.getName())) { prim.dispose(); removed++; }
}
for (const n of root.listNodes()) if (/shadow/i.test(n.getName()) && n.getMesh() && !n.getMesh().listPrimitives().length) n.setMesh(null);
const tris = () => root.listMeshes().reduce((s, me) => s + me.listPrimitives().reduce((a, p) => a + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const t0 = tris();
const tasks = [metalRough(), dedup(), weld()];
const T = +target;
if (t0 > T) { await MeshoptSimplifier.ready; tasks.push(simplify({ simplifier: MeshoptSimplifier, ratio: T / t0, error: 0.0015 })); }
tasks.push(prune());
tasks.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }));
await doc.transform(...tasks);
console.log(inp.split('/').pop(), 'removed prims', removed, 'tris', Math.round(t0), '->', Math.round(tris()));
await io.write(out, doc);
