// Matériaux PBR du monde. Les textures sont des photographies CC0 (Poly Haven) ; les détails architecturaux
// (fenêtres, persiennes, corniches, devantures, éclairage nocturne) sont générés dans les shaders à partir
// des dimensions réelles des façades (longueur du mur, hauteur IGN du bâtiment).
import * as THREE from 'three';

export interface WorldUniforms {
  uTime: { value: number };
  uNight: { value: number }; // 0 jour … 1 nuit
  uWet: { value: number }; // 0 sec … 1 détrempé
  uWind: { value: number }; // 0 calme … 1 mistral
  uLitRatio: { value: number };
}

export const worldUniforms: WorldUniforms = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uWet: { value: 0 },
  uWind: { value: 0.2 },
  uLitRatio: { value: 0.3 },
};

const loader = new THREE.TextureLoader();
let maxAniso = 8;
export function setAnisotropy(n: number): void { maxAniso = n; }

function tex(name: string, srgb = true): THREE.Texture {
  const t = loader.load(`${import.meta.env.BASE_URL}assets/textures/${name}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface WorldMaterials {
  terrain: THREE.MeshStandardMaterial;
  walls: THREE.MeshStandardMaterial;
  roofs: THREE.MeshStandardMaterial;
  roads: THREE.MeshStandardMaterial;
  sidewalks: THREE.MeshStandardMaterial;
  rails: THREE.MeshStandardMaterial;
  quays: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  textures: Record<string, THREE.Texture>;
}

const COMMON_VERT_PARS = /* glsl */`
varying vec3 vWPos;
`;
const COMMON_VERT = /* glsl */`
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

function addUniforms(shader: THREE.WebGLProgramParametersWithUniforms, extra: Record<string, THREE.IUniform>): void {
  Object.assign(shader.uniforms, worldUniforms, extra);
}

export function createMaterials(): WorldMaterials {
  const T = {
    plaster: tex('plaster_col'), plasterN: tex('plaster_nor', false),
    stone: tex('stone_col'), stoneN: tex('stone_nor', false),
    fort: tex('fortwall_col'),
    roof: tex('roof_col'), roofN: tex('roof_nor', false),
    asphalt: tex('asphalt_col'), asphaltN: tex('asphalt_nor', false),
    sidewalk: tex('sidewalk_col'), sidewalkN: tex('sidewalk_nor', false),
    cobble: tex('cobble_col'),
    grass: tex('grass_col'), rock: tex('rock_col'), sand: tex('sand_col'), concrete: tex('concrete_col'),
  };

  // ---------------------------------------------------------------- terrain
  const terrain = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  terrain.onBeforeCompile = (sh) => {
    addUniforms(sh, { tGround: { value: T.sidewalk }, tGrass: { value: T.grass }, tRock: { value: T.rock }, tSand: { value: T.sand } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_VERT_PARS}\nattribute float aCover;\nvarying float vCover;\nvarying float vSlope;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${COMMON_VERT}\nvCover = aCover;\nvSlope = 1.0 - normal.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nvarying float vCover;\nvarying float vSlope;\nuniform sampler2D tGround, tGrass, tRock, tSand;\nuniform float uWet;`)
      .replace('#include <map_fragment>', /* glsl */`
        vec2 wuv = vWPos.xz;
        vec3 ground = texture2D(tGround, wuv * 0.55).rgb * vec3(0.95, 0.92, 0.86);
        vec3 grass = texture2D(tGrass, wuv * 0.22).rgb * vec3(0.9, 0.95, 0.75);
        vec3 rock = texture2D(tRock, wuv * 0.12).rgb * vec3(1.08, 1.05, 1.0);
        vec3 sand = texture2D(tSand, wuv * 0.2).rgb;
        float g = smoothstep(0.5, 1.0, vCover) * (1.0 - step(1.5, vCover));
        float scrub = smoothstep(2.5, 3.0, vCover) * (1.0 - step(3.5, vCover));
        float sport = smoothstep(1.5, 2.0, vCover) * (1.0 - step(2.5, vCover));
        float sea = smoothstep(3.5, 4.0, vCover) * (1.0 - step(4.5, vCover));
        float beach = smoothstep(4.5, 5.0, vCover);
        vec3 col = ground;
        col = mix(col, grass, g);
        col = mix(col, mix(grass, rock, 0.45), scrub);
        col = mix(col, vec3(0.32, 0.45, 0.3) * (0.8 + 0.4 * grass.g), sport);
        col = mix(col, rock, smoothstep(0.28, 0.5, vSlope));
        col = mix(col, sand * 0.7, sea);
        col = mix(col, sand * vec3(1.08, 1.02, 0.92), beach);
        col *= mix(1.0, 0.72, uWet * (1.0 - sea));
        diffuseColor.rgb *= col;
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, uWet * (1.0 - smoothstep(0.5, 1.0, vCover)));');
  };

  // ---------------------------------------------------------------- façades
  const walls = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, normalMap: T.plasterN });
  walls.normalMap!.repeat.set(0.33, 0.33);
  walls.normalScale.set(0.35, 0.35);
  walls.onBeforeCompile = (sh) => {
    addUniforms(sh, { tPlaster: { value: T.plaster }, tStone: { value: T.stone }, tFort: { value: T.fort } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_VERT_PARS}\nattribute vec4 aMeta;\nvarying vec4 vMeta;\nvarying vec2 vFac;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${COMMON_VERT}\nvMeta = aMeta;\nvFac = uv;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vWPos; varying vec4 vMeta; varying vec2 vFac;
        uniform sampler2D tPlaster, tStone, tFort;
        uniform float uNight, uLitRatio, uWet, uTime;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float box(vec2 p, vec2 lo, vec2 hi) { vec2 s = step(lo, p) * step(p, hi); return s.x * s.y; }
        float noise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        vec3 shutterColor(float s) {
          if (s < 0.25) return vec3(0.27, 0.38, 0.27);
          if (s < 0.45) return vec3(0.36, 0.46, 0.52);
          if (s < 0.6) return vec3(0.36, 0.25, 0.18);
          if (s < 0.8) return vec3(0.78, 0.76, 0.7);
          return vec3(0.28, 0.48, 0.48);
        }
        float facRough; float facMetal; vec3 facEmis; float facFlat;
      `)
      .replace('#include <map_fragment>', /* glsl */`
        float style = vMeta.x, seed = vMeta.y, len = vMeta.z, shop = vMeta.w;
        vec2 fu = vFac;
        float bH = 0.0; // hauteur estimée par la coordonnée v du sommet supérieur interpolée
        vec3 base = diffuseColor.rgb;
        vec3 tPl = texture2D(tPlaster, fu * 0.33).rgb;
        vec3 tSt = texture2D(tStone, fu * vec2(0.25, 0.25)).rgb;
        vec3 tFo = texture2D(tFort, fu * 0.2).rgb;
        float lumPl = dot(tPl, vec3(0.333));
        vec3 col = base * (0.5 + 0.45 * lumPl);
        facRough = 0.92; facMetal = 0.0; facEmis = vec3(0.0); facFlat = 0.0;
        // salissures et coulures (bas des murs, variations)
        float grime = noise2(fu * vec2(0.35, 0.9) + seed * 17.0);
        col *= 0.9 + 0.12 * grime;
        if (style > 2.5 && style < 3.5) col = tSt * base * 1.15;
        if (style > 3.5 && style < 4.5) col = tFo * base * 1.25;
        if (style > 4.5 && style < 5.5) col = mix(col, tSt * base, 0.5);
        if (style > 7.5 && style < 8.5) { // pierre bicolore (Major, Notre-Dame de la Garde : calcaire blanc et pierre verte de Florence)
          float band = step(0.5, fract(fu.y / 1.1));
          col = tSt * mix(vec3(0.55, 0.6, 0.5), vec3(1.05, 1.02, 0.95), band);
        }
        if (style > 6.5 && style < 7.5) { // résille de béton fibré (Mucem)
          vec2 q = fu * vec2(0.9, 0.9);
          float n = noise2(q * 1.3) * 0.6 + noise2(q * 2.9) * 0.4;
          float hole = smoothstep(0.52, 0.56, n);
          col = mix(vec3(0.28, 0.28, 0.29), vec3(0.06, 0.07, 0.08), hole);
          facRough = mix(0.85, 0.2, hole); facMetal = hole * 0.4;
        }
        if (style > 9.5) { // membrane blanche nervurée (Vélodrome)
          float rib = smoothstep(0.0, 0.08, abs(fract(fu.x / 4.0) - 0.5) - 0.42);
          float wave = 0.5 + 0.5 * sin(fu.x * 0.05 + fu.y * 0.02);
          col = vec3(0.92) * (0.88 + 0.12 * wave) * mix(1.0, 0.7, rib);
          facRough = 0.5; facFlat = 1.0;
          col *= mix(1.0, 0.55, step(fu.y, 6.0)); // soubassement sombre (accès)
        } else
        if (style > 8.5) { // mur-rideau de verre (tours d'Euroméditerranée)
          float fl = fract(fu.y / 3.6), pn = fract(fu.x / 1.5);
          float mull = max(step(pn, 0.04), step(fl, 0.06));
          vec3 glassC = base * 0.35 + vec3(0.02, 0.04, 0.06);
          col = mix(glassC, vec3(0.75, 0.77, 0.8), mull);
          facRough = mix(0.06, 0.4, mull); facMetal = mix(0.85, 0.6, mull); facFlat = 1.0;
          float lit = step(h21(vec2(floor(fu.x / 1.5) * 0.37 + seed, floor(fu.y / 3.6))), uLitRatio * 0.8) * uNight * (1.0 - mull);
          facEmis = vec3(0.95, 0.92, 0.85) * lit * 1.3;
        }
        float floorH = style < 0.5 ? 3.0 : style < 1.5 ? 3.5 : style < 2.5 ? 3.3 : style < 3.5 ? 5.5 : 4.8;
        float bayW = style < 0.5 ? 2.8 : style < 1.5 ? 3.2 : style < 2.5 ? 1.6 : style < 3.5 ? 4.2 : 3.8;
        bool hasWin = len > 1.6 && fu.y > 0.0 && (style < 3.5 || (style > 4.5 && style < 5.5) || (style > 7.5 && style < 8.5));
        // soubassement
        if (fu.y < 0.55 && style < 2.5) col *= 0.72;
        if (hasWin) {
          float nb = max(1.0, floor(len / bayW));
          float bx = fu.x / len * nb;
          float bi = floor(bx), fx = fract(bx);
          float fy = fu.y / floorH;
          float fi = floor(fy), ffy = fract(fy);
          float r = h21(vec2(bi + seed * 31.0, fi + seed * 7.0));
          bool ground = fi < 0.5;
          float ww = style < 0.5 ? 0.36 : style < 1.5 ? 0.42 : style < 2.5 ? 0.86 : 0.34;
          float wh = style < 0.5 ? 0.56 : style < 1.5 ? 0.62 : style < 2.5 ? 0.8 : 0.6;
          float x0 = 0.5 - ww * 0.5, x1 = 0.5 + ww * 0.5;
          float y0 = 0.28, y1 = 0.28 + wh;
          if (style > 1.5 && style < 2.5) { y0 = 0.1; y1 = 0.9; }
          bool storefront = ground && shop > 0.5;
          if (storefront) { x0 = 0.08; x1 = 0.92; y0 = 0.0; y1 = 0.78; }
          else if (ground && style < 1.5) { // rez-de-chaussée : portes et fenêtres à grilles
            if (r < 0.35) { x0 = 0.32; x1 = 0.68; y0 = 0.0; y1 = 0.78; }
          }
          float inWin = box(vec2(fx, ffy), vec2(x0, y0), vec2(x1, y1));
          // encadrement
          float frame = box(vec2(fx, ffy), vec2(x0 - 0.05, y0 - 0.04), vec2(x1 + 0.05, y1 + 0.03)) - inWin;
          if (style < 1.5 && !storefront) col = mix(col, col * 1.12 + 0.04, frame);
          // persiennes (immeubles anciens) : ouvertes de part et d'autre, ou fermées sur la fenêtre
          if (style < 1.5 && !ground) {
            vec3 sc = shutterColor(fract(seed * 13.7));
            float sw = ww * 0.5;
            float shutL = box(vec2(fx, ffy), vec2(x0 - sw, y0), vec2(x0, y1));
            float shutR = box(vec2(fx, ffy), vec2(x1, y0), vec2(x1 + sw, y1));
            float sl = ffy * floorH * 9.0; float slw = fwidth(sl);
            float slat = 0.75 + 0.25 * mix(smoothstep(0.5 - slw, 0.5 + slw, fract(sl)), 0.5, smoothstep(0.3, 0.8, slw));
            bool closed = r > 0.62;
            float onShut = closed ? inWin : max(shutL, shutR) * step(0.2, r);
            if (closed) { col = mix(col, sc * slat, inWin); inWin = 0.0; }
            else col = mix(col, sc * slat, onShut);
            facFlat = max(facFlat, onShut * 0.85);
          }
          // balcons filants et corniches (haussmannien)
          if (style > 0.5 && style < 1.5) {
            float corn = box(vec2(fx, ffy), vec2(-1.0, 0.0), vec2(2.0, 0.06));
            col = mix(col, col * 1.18, corn);
            if (mod(fi, 3.0) > 1.5 || fi == 1.0) {
              float rail = box(vec2(fx, ffy), vec2(x0 - 0.08, y0), vec2(x1 + 0.08, y0 + 0.14));
              float bars = step(0.5, fract(fx * 28.0));
              col = mix(col, vec3(0.06), rail * (0.55 + 0.45 * bars) * (1.0 - inWin * 0.0));
            }
          }
          if (inWin > 0.5) {
            float lit = step(r, uLitRatio) * uNight;
            vec3 glass = storefront ? vec3(0.05, 0.055, 0.06) : vec3(0.07, 0.08, 0.09);
            // reflets et rideaux
            float curtain = step(0.55, h21(vec2(bi * 3.1, fi * 1.7 + seed)));
            glass = mix(glass, vec3(0.42, 0.38, 0.32) * 0.35, curtain * 0.5 * (1.0 - lit));
            float depthShade = 1.0 - 0.55 * smoothstep(y1 - 0.12, y1, ffy) - 0.3 * smoothstep(x0 + 0.06, x0, fx);
            col = glass * depthShade;
            facRough = storefront ? 0.18 : 0.22; facMetal = 0.35; facFlat = 1.0;
            vec3 warm = mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.9, 1.0), step(0.85, r));
            float inner = 0.6 + 0.4 * noise2(vec2(fx, ffy) * 3.0 + r * 10.0);
            facEmis = warm * lit * inner * (storefront ? 1.6 : 0.9);
            if (storefront) facEmis += vec3(1.0, 0.85, 0.6) * 0.35 * smoothstep(0.2, 0.8, uNight + 0.15);
            // croisillons
            if (style < 1.5 && !storefront) {
              float mx = step(abs(fx - 0.5), 0.012);
              float my = step(abs(ffy - (y0 + y1) * 0.5), 0.012);
              col = mix(col, vec3(0.85), max(mx, my)); facEmis *= 1.0 - max(mx, my);
            }
          }
          if (storefront) { // bandeau d'enseigne et store
            float band = box(vec2(fx, ffy), vec2(0.0, 0.8), vec2(1.0, 0.92));
            vec3 awn = shutterColor(fract(seed * 5.3 + bi * 0.37));
            col = mix(col, awn * 0.9, band);
            facEmis += awn * band * uNight * 0.8 * step(0.4, h21(vec2(bi, seed)));
          }
        }
        // humidité : murs plus sombres en bas
        col *= 1.0 - uWet * 0.18 * (1.0 - smoothstep(0.0, 4.0, fu.y));
        // occlusion approximative au pied des murs
        col *= 0.75 + 0.25 * smoothstep(-0.2, 2.0, fu.y);
        diffuseColor.rgb = col;
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = facRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = facMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, facFlat));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += facEmis;');
  };

  // ---------------------------------------------------------------- toits
  const roofs = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  roofs.onBeforeCompile = (sh) => {
    addUniforms(sh, { tRoof: { value: T.roof }, tConcrete: { value: T.concrete } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aKind;\nvarying float vKind;\nvarying vec2 vRuv;`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvKind = aKind;\nvRuv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind; varying vec2 vRuv; uniform sampler2D tRoof, tConcrete; uniform float uWet;')
      .replace('#include <map_fragment>', /* glsl */`
        vec3 tiles = texture2D(tRoof, vRuv * 0.5).rgb;
        vec3 conc = texture2D(tConcrete, vRuv * 0.15).rgb;
        vec3 rc = vKind > 0.5 ? tiles * 1.25 * diffuseColor.rgb / vec3(0.78, 0.45, 0.33) : conc * diffuseColor.rgb * 1.3;
        diffuseColor.rgb = rc * (1.0 - uWet * 0.25);
      `);
  };

  // ---------------------------------------------------------------- routes
  const roads = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, normalMap: T.asphaltN, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  roads.normalScale.set(0.5, 0.5);
  roads.onBeforeCompile = (sh) => {
    addUniforms(sh, { tAsphalt: { value: T.asphalt }, tCobble: { value: T.cobble } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_VERT_PARS}\nattribute vec4 aRoad;\nattribute float aWidth;\nvarying vec4 vRoad;\nvarying float vW;\nvarying vec2 vRuv;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${COMMON_VERT}\nvRoad = aRoad;\nvW = aWidth;\nvRuv = uv;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vWPos; varying vec4 vRoad; varying float vW; varying vec2 vRuv;
        uniform sampler2D tAsphalt, tCobble; uniform float uWet;
        float rmark;`)
      .replace('#include <map_fragment>', /* glsl */`
        float kind = vRoad.x;
        vec3 asph = texture2D(tAsphalt, vWPos.xz * 0.22).rgb * 0.85;
        vec3 cob = texture2D(tCobble, vWPos.xz * 0.35).rgb;
        vec3 col = kind < 0.5 ? asph : kind < 1.5 ? cob * 1.05 : mix(cob, vec3(0.55, 0.5, 0.42), 0.5);
        rmark = 0.0;
        if (kind < 0.5 && vW >= 5.0) {
          float across = vRuv.x * vW;
          float dj = min(vRoad.z, vRoad.w);
          float center = step(abs(across - vW * 0.5), 0.07);
          float dash = step(fract(vRuv.y / 9.0), 0.35);
          if (vRoad.y > 0.5) rmark = max(rmark, center * dash * step(4.0, dj));
          else if (vW >= 7.5) rmark = max(rmark, center * dash * step(4.0, dj));
          // passages piétons à l'approche des carrefours
          float zebra = step(0.5, fract(across / 1.0)) * step(0.4, across) * step(across, vW - 0.4);
          float inZ = (step(0.6, vRoad.z) * step(vRoad.z, 3.4)) + (step(0.6, vRoad.w) * step(vRoad.w, 3.4));
          rmark = max(rmark, zebra * min(inZ, 1.0));
          // ligne d'arrêt
          rmark = max(rmark, step(abs(vRoad.w - 3.7), 0.18) * step(vW * 0.5, across) * vRoad.y);
        }
        float wear = texture2D(tAsphalt, vWPos.xz * 0.05).r;
        col = mix(col, vec3(0.86, 0.86, 0.82) * (0.75 + 0.25 * wear), rmark * 0.9);
        col *= mix(1.0, 0.55, uWet);
        diffuseColor.rgb = col;
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.88, 0.6, rmark), 0.12, uWet);');
  };

  const sidewalks = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, normalMap: T.sidewalkN, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  sidewalks.normalMap!.repeat.set(0.5, 0.5);
  sidewalks.onBeforeCompile = (sh) => {
    addUniforms(sh, { tSide: { value: T.sidewalk } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_VERT_PARS}\nvarying vec3 vWN;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${COMMON_VERT}\nvWN = normalize(mat3(modelMatrix) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; uniform sampler2D tSide; uniform float uWet;')
      .replace('#include <map_fragment>', `
        vec3 c = texture2D(tSide, vWPos.xz * 0.5).rgb * vec3(1.0, 0.97, 0.92);
        float curb = 1.0 - step(0.7, abs(vWN.y));
        c = mix(c, vec3(0.78, 0.76, 0.72), curb);
        diffuseColor.rgb = c * mix(1.0, 0.65, uWet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.85, 0.25, uWet);');
  };

  const quayMap = T.fort.clone();
  quayMap.needsUpdate = true;
  const quays = new THREE.MeshStandardMaterial({ map: quayMap, color: 0xd8cdb8, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const rails = new THREE.MeshStandardMaterial({ color: 0x9a9a9e, roughness: 0.3, metalness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

  // ---------------------------------------------------------------- mer
  const water = new THREE.MeshStandardMaterial({ color: 0x0f4a63, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.92 });
  water.onBeforeCompile = (sh) => {
    addUniforms(sh, {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_VERT_PARS}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${COMMON_VERT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vWPos; uniform float uTime, uWind;
        vec2 wgrad(vec2 p, float t) {
          vec2 g = vec2(0.0);
          float amp = 0.6 + uWind * 1.4;
          vec2 d1 = normalize(vec2(1.0, 0.35)), d2 = normalize(vec2(-0.4, 1.0)), d3 = normalize(vec2(0.8, -0.7)), d4 = normalize(vec2(-0.9, -0.2));
          g += d1 * cos(dot(p, d1) * 0.9 + t * 1.3) * 0.9;
          g += d2 * cos(dot(p, d2) * 1.7 + t * 1.9) * 0.55;
          g += d3 * cos(dot(p, d3) * 3.1 + t * 2.7) * 0.32;
          g += d4 * cos(dot(p, d4) * 6.3 + t * 3.9) * 0.18;
          return g * amp * 0.12;
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        vec2 wg = wgrad(vWPos.xz, uTime) + wgrad(vWPos.xz * 2.3 + 7.0, uTime * 1.3) * 0.5;
        vec3 wn = normalize(vec3(-wg.x, 1.0, -wg.y));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`)
      .replace('#include <map_fragment>', /* glsl */`
        float depthTint = 0.5 + 0.5 * sin(vWPos.x * 0.002) * cos(vWPos.z * 0.0023);
        diffuseColor.rgb = mix(vec3(0.03, 0.22, 0.3), vec3(0.06, 0.34, 0.38), depthTint);`);
  };

  return { terrain, walls, roofs, roads, sidewalks, rails, quays, water, textures: T };
}
