import type * as THREE from 'three';
import type { ExhibitId } from '../core/types';

export interface HologramExhibit {
  readonly id: ExhibitId;
  readonly root: THREE.Group;
  readonly backgroundColor: THREE.Color;
  readonly exposure: number;
  onResize(aspect: number): void;
  update(timeSec: number, dtSec: number, eyeWorld: THREE.Vector3, popOutScale: number): void;
  dispose(): void;
}
