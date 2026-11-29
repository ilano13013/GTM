// Optimise les modèles 3D CC0 pour le web : déduplication, soudure, quantification, compression meshopt.
// Usage : node tools/assets/build_models.mjs   (après tools/assets/fetch_sources.sh)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SRC = path.join(ROOT, 'data_raw/assets_src');
const DST = path.join(ROOT, 'public/assets/models');
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const KEEP_ANIMS = ['A_TPose', 'Idle_Loop', 'Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Jump_Start', 'Jump_Loop', 'Jump_Land',
  'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Driving_Loop', 'Sitting_Enter', 'Sitting_Exit', 'Sitting_Idle_Loop',
  'Sitting_Talking_Loop', 'Idle_Talking_Loop', 'Punch_Jab', 'Punch_Cross', 'Roll', 'Hit_Chest', 'Hit_Head', 'Death01', 'Interact', 'PickUp_Table',
  'Pistol_Idle_Loop', 'Pistol_Aim_Neutral', 'Pistol_Shoot', 'Pistol_Reload', 'Dance_Loop', 'Push_Loop', 'Fixing_Kneeling'];

const jobs = [];
for (const n of ['Casual', 'Casual2', 'Beach', 'Suit', 'Worker', 'Punk']) jobs.push([`qs/public/glb/modular_men/${n}.glb`, `chars/m_${n.toLowerCase()}.glb`, 'char']);
for (const n of ['Casual', 'Formal', 'Suit', 'Worker', 'Punk']) jobs.push([`qs/public/glb/modular_women/${n}.glb`, `chars/f_${n.toLowerCase()}.glb`, 'char']);
jobs.push(['UAL1_Standard.glb', 'anims/ual1.glb', 'anims']);
for (const n of ['sedan', 'sedanSports', 'hatchbackSports', 'suv', 'suvLuxury', 'taxi', 'van', 'delivery', 'truck', 'police', 'ambulance', 'firetruck', 'race'])
  jobs.push([`kck/assets/kenney_car_kit/${n}.glb`, `cars/${n}.glb`, 'car']);
for (const n of ['wheelDefault', 'wheelDark', 'wheelRacing', 'wheelTruck']) jobs.push([`kck/assets/kenney_car_kit/${n}.glb`, `cars/${n}.glb`, 'car']);
for (const n of ['Boat', 'Lifeboat', 'BoatWSail']) jobs.push([`qs/public/glb/ships_pack/${n}.glb`, `boats/${n.toLowerCase()}.glb`, 'static']);

let total = 0;
for (const [src, dst, kind] of jobs) {
  const doc = await io.read(path.join(SRC, src));
  const root = doc.getRoot();
  if (kind === 'anims') {
    for (const a of root.listAnimations()) if (!KEEP_ANIMS.includes(a.getName())) a.dispose();
    // le mannequin n'est pas utilisé : on retire maillages et peau, on garde le squelette
    for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
    for (const m of root.listMeshes()) m.dispose();
    for (const s of root.listSkins()) s.dispose();
    await doc.transform(prune(), resample({ tolerance: 1e-4 }));
  } else {
    await doc.transform(dedup(), weld(), prune());
  }
  await doc.transform(kind === 'anims' ? prune() : meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(DST, dst);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await io.write(out, doc);
  const sz = fs.statSync(out).size; total += sz;
  console.log(dst.padEnd(28), (sz / 1024).toFixed(0), 'Ko', kind === 'anims' ? `(${root.listAnimations().length} animations)` : '');
}
console.log('Total', (total / 1e6).toFixed(2), 'Mo');
