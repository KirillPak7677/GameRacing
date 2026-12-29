import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import sharp from 'sharp';
const [,, inp, out] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
const root = doc.getRoot();
// убрать номерной знак и эмблему руля (логотипы)
for (const n of root.listNodes()) {
  if (/^(License Plate|InteriorSteeringEmblem)$/.test(n.getName())) n.dispose();
}
// текстура с логотипом -> чёрная
const normals = new Set(root.listMaterials().map(m => m.getNormalTexture()).filter(Boolean));
for (const t of root.listTextures()) {
  const s = t.getSize();
  if (s && s[0] === 512 && s[1] === 128 && !normals.has(t)) {
    const black = await sharp({ create: { width: 64, height: 16, channels: 3, background: '#000' } }).webp().toBuffer();
    t.setImage(new Uint8Array(black)).setMimeType('image/webp');
    console.log('logo texture blanked');
  }
}
await doc.transform(prune());
await io.write(out, doc);
