// Lieux réels de Marseille utilisés par le scénario (WGS84, approximations au mètre près ; les points sont
// ensuite recalés sur la rue, le trottoir ou la mer la plus proche). Les établissements nommés dans
// l'histoire (cantine, garage, club, entrepôt des Goélands, hôtel de police) sont fictifs.
import type { Pt } from './Script';

export const P = {
  panier: [5.36705, 43.29875], lenche: [5.36700, 43.29850], charite: [5.36850, 43.30030], major: [5.36330, 43.29950],
  mucem: [5.36050, 43.29650], fortSJ: [5.36250, 43.29580], ombriere: [5.37435, 43.29525], quaiPort: [5.37150, 43.29600],
  riveNeuve: [5.36930, 43.29280], mairie: [5.36960, 43.29630], belges: [5.37430, 43.29530], garage: [5.38295, 43.29355],
  coursJulien: [5.38300, 43.29400], noailles: [5.37950, 43.29530], canebiere: [5.37900, 43.29750], reformes: [5.38550, 43.29920],
  stCharles: [5.38030, 43.30270], porteAix: [5.37360, 43.30200], joliette: [5.36570, 43.30470], terrasses: [5.36400, 43.30500],
  cmacgm: [5.36576, 43.31507], silo: [5.36330, 43.31100], arenc: [5.36600, 43.31250], friche: [5.39050, 43.31050],
  longchamp: [5.39450, 43.30450], cinqAv: [5.39850, 43.30400], castellane: [5.38350, 43.28600], prefecture: [5.37900, 43.29000],
  ndg: [5.37130, 43.28400], velodrome: [5.39580, 43.26980], borely: [5.37800, 43.25950], prado: [5.37230, 43.26050],
  pharo: [5.36400, 43.29300], phareNoir: [5.36585, 43.29215], catalans: [5.35700, 43.28950], auffes: [5.34880, 43.28570],
  malmousque: [5.34700, 43.28150], kennedy: [5.35500, 43.28000], pointeRouge: [5.36720, 43.24470], goudes: [5.34450, 43.21480],
  callelongue: [5.35300, 43.21050], luminy: [5.43500, 43.23200], estaque: [5.31680, 43.36000], frioul: [5.30800, 43.28030],
  chateauIf: [5.32530, 43.27980], timone: [5.40050, 43.28950], stLoup: [5.42900, 43.27800], valentine: [5.48700, 43.31400],
  gombert: [5.44000, 43.35600], stBarnabe: [5.41800, 43.30300], j4: [5.36170, 43.29610], madrague: [5.35700, 43.22920],
  corderie: [5.36650, 43.29150], observatoire: [5.39200, 43.30500], bonneveine: [5.38500, 43.25000], sainteMarguerite: [5.40200, 43.26200],
  // lieux fictifs posés sur des rues réelles
  cantine: [5.37720, 43.29880], // cantine associative de Maman (fictive), quartier Belsunce
  hotelPolice: [5.38150, 43.29620], // hôtel de police fictif
  entrepot: [5.36700, 43.31350], // entrepôt fictif des Goélands, Arenc
  casse: [5.32050, 43.35780], // casse automobile fictive de l'Estaque
} satisfies Record<string, Pt>;
