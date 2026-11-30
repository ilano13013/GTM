// Interface commune aux véhicules pilotables (voitures Rapier, deux-roues et bateaux arcade) :
// utilisée par la caméra, l'interface, l'audio et l'IA.
import type * as THREE from 'three';

export interface Mount {
  root: THREE.Group;
  halfExtents: THREE.Vector3;
  seatOffset: THREE.Vector3;
  spec: { label: string };
  forward(out: THREE.Vector3): THREE.Vector3;
  readonly heading: number;
  readonly speed: number;
  readonly forwardSpeed: number;
  rpm: number;
  throttle: number;
  skid: number;
  horn: boolean;
  health: number;
  fuel: number;
  gear: number;
  /** type de monture (pour le son, la caméra et le GPS) */
  kind?: 'voiture' | 'scooter' | 'moto' | 'velo' | 'pointu' | 'semirigide';
}
