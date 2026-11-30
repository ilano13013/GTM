// Formats des données générées par tools/data/*.py (voir ARCHITECTURE.md).
// Coordonnées monde : x = est (m), y = altitude NGF (m), z = -nord (m). Origine : Vieux-Port.

export interface Landmark {
  key: string; name: string; x: number; z: number; y: number; matched: boolean; height: number | null;
  /** emprise IGN : rectangle orienté (longueur, largeur, cap du grand axe), centroïde */
  len?: number; wid?: number; ang?: number; cx?: number; cz?: number;
}
export interface Poi { name: string; cat: string; nature: string; x: number; z: number }
export interface Service { k: 'charge' | 'parking' | 'metro'; name: string | null; x: number; z: number; under: boolean }
export interface District { name: string; nature: string; x: number; z: number }

export interface WorldMeta {
  zone: string;
  label: string;
  origin: { lat: number; lon: number };
  proj: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  chunkSize: number;
  chunkRange: [number, number, number, number];
  chunks: [number, number, number, number][];
  generated: string;
  attribution: string;
  stats: Record<string, number>;
  landmarks: Landmark[];
  pois: Poi[];
  services: Service[];
  /** plages, calanques, belvédères (toponymes IGN) */
  sites?: { k: 'plage' | 'calanque' | 'belvedere'; name: string; x: number; z: number }[];
  districts: District[];
  arrondissements: { name: string; insee: string; p: number[] }[];
  sea: { p: number[]; h: number[][] }[];
  coarse: { x0: number; z0: number; step: number; w: number; h: number; data: string };
}

/** Bâtiment : p = contour [x,z]* en dm ; h = hauteur (m) ; y = altitude du sol (m) ; s = style ; u = usage abrégé. */
export interface ChunkBuilding { p: number[]; h: number; y: number; s: string; u: string; /** cours intérieures */ hl?: number[][] }
/** Route : e = index d'arc du graphe ; k = rd|st|fp ; w = largeur ; sw = trottoir ; br = pont ; pts = [x dm, z dm, y cm]*. */
export interface ChunkRoad {
  e: number; k: 'rd' | 'st' | 'fp'; w: number; sw: number; br: number; pts: number[];
  /** abscisse du début du morceau le long de l'arc, longueur de l'arc */
  o: number; L: number;
  /** degré et largeur max aux nœuds a et b ; tw = double sens */
  da: number; db: number; wa: number; wb: number; tw: number;
}
export interface ChunkArea { k: 'wood' | 'hedge' | 'scrub' | 'sport' | 'basin' | 'sand'; p: number[] }
export interface ChunkRail { k: 'tram' | 'train'; pts: number[] }

export interface ChunkData {
  i: number;
  j: number;
  size: number;
  hmN: number;
  /** relief (dm), hmN × hmN au pas de 2 m, ligne = z croissant : hp = résidus 8 bits d'une prédiction 2D (base64), hx = échappements [index, valeur] ; hm = ancien format Int16 */
  hp?: string; hx?: number[][];
  hm?: string;
  sea: number;
  b?: ChunkBuilding[];
  r?: ChunkRoad[];
  a?: ChunkArea[];
  t?: number[]; // arbres : [x dm, z dm, y cm, espèce, échelle %]*
  jn?: number[][];
  rail?: ChunkRail[];
  /** trait de côte : polylignes [x dm, z dm]* */
  coast?: number[][];
  // carrefours : [x dm, z dm, y cm, largeur max, nœud]*
  [key: string]: unknown;
}

export interface GraphData {
  nodes: [number, number, number][]; // x, z, y (m)
  names: string[];
  signals: number[];
  edges: [number, number, number, number, number, number, number, number, number[]][];
}

export const EdgeFlag = {
  Car: 1, Ped: 2, OneWay: 4, Bridge: 8, Tunnel: 16, Bus: 32, Stairs: 64, Roundabout: 128,
} as const;

export interface TransitRoute { id: string; short: string; long: string; type: 'metro' | 'tram' | 'bus' | 'ferry'; color: string; text: string }
export interface TransitStop { name: string; x: number; z: number; inZone: boolean }
export interface TransitPattern {
  route: string; dir: number; headsign: string; stops: string[]; offsets: number[];
  deps: Record<string, number[]>; shape: number[];
}
export interface TransitData {
  source: string;
  feed: { start: string; end: string; version: string };
  refDays: Record<string, string>;
  routes: Record<string, TransitRoute>;
  stops: Record<string, TransitStop>;
  patterns: TransitPattern[];
}
