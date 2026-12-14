/**
 * assets/raw/*.glb → public/assets/models/*.glb
 * Tekstury WebP (maks. 1024 px), kwantyzacja i kompresja Meshopt. Węzły part_* zostają osobne,
 * bo aplikacja nimi porusza. Uruchom: npm run assets:optimize
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { Document } from '@gltf-transform/core';
import { EXTTextureWebP, KHRTextureTransform } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { createIO } from './io.ts';

const RAW = 'assets/raw';
const OUT = 'public/assets/models';
const TEXTURE_SIZE = 1024;

interface TextureSet {
  folder: string;
  baseColor: string;
  normal: string;
  roughness: string;
  metresPerTile: number;
}
const textureSets = JSON.parse(readFileSync('assets/textures/textures.json', 'utf8')) as Record<string, TextureSet>;

async function applyTextures(document: Document): Promise<void> {
  for (const material of document.getRoot().listMaterials()) {
    const set = textureSets[material.getName()];
    if (!set) continue;
    const folder = `assets/textures/${set.folder}`;
    const add = (name: string, image: Uint8Array, mime: string) =>
      document.createTexture(`${material.getName()}_${name}`).setImage(image).setMimeType(mime);
    // glTF trzyma szorstkość w kanale G, a metaliczność w B.
    const rough = await sharp(`${folder}/${set.roughness}`).greyscale().raw().toBuffer({ resolveWithObject: true });
    const orm = Buffer.alloc(rough.info.width * rough.info.height * 3);
    for (let i = 0; i < rough.info.width * rough.info.height; i++)
      orm[i * 3 + 1] = rough.data[i * rough.info.channels] ?? 255;
    const ormPng = await sharp(orm, { raw: { width: rough.info.width, height: rough.info.height, channels: 3 } })
      .png()
      .toBuffer();

    material
      .setBaseColorTexture(add('color', readFileSync(`${folder}/${set.baseColor}`), 'image/jpeg'))
      .setNormalTexture(add('normal', readFileSync(`${folder}/${set.normal}`), 'image/jpeg'))
      .setMetallicRoughnessTexture(add('orm', ormPng, 'image/png'))
      .setBaseColorFactor([1, 1, 1, 1])
      .setRoughnessFactor(1);
    const transform = document.createExtension(KHRTextureTransform);
    for (const info of [
      material.getBaseColorTextureInfo(),
      material.getNormalTextureInfo(),
      material.getMetallicRoughnessTextureInfo(),
    ]) {
      info?.setWrapS(10497).setWrapT(10497); // REPEAT
      info?.setExtension(
        'KHR_texture_transform',
        transform.createTransform().setScale([1 / set.metresPerTile, 1 / set.metresPerTile]),
      );
    }
  }
}

const io = await createIO();
const report = [];
for (const file of readdirSync(RAW).filter((f) => f.endsWith('.glb'))) {
  const document = await io.read(`${RAW}/${file}`);
  await applyTextures(document);
  document.createExtension(EXTTextureWebP).setRequired(true);
  await document.transform(
    dedup(),
    prune({ keepAttributes: false, keepExtras: true }),
    weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEXTURE_SIZE, TEXTURE_SIZE], quality: 82 }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }),
  );
  await io.write(`${OUT}/${file}`, document);
  const before = statSync(`${RAW}/${file}`).size;
  const after = statSync(`${OUT}/${file}`).size;
  report.push({ id: file.replace('.glb', ''), rawBytes: before, optimizedBytes: after });
  console.log(`${file}: ${(before / 1024).toFixed(1)} kB → ${(after / 1024).toFixed(1)} kB`);
}
writeFileSync('reports/asset-optimize.json', JSON.stringify(report, null, 2) + '\n');
