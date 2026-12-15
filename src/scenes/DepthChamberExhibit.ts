import * as THREE from 'three';
import type { HologramExhibit } from './types';
import { VitrineChamber } from './shared/VitrineChamber';
import {
  createOpticalDustMaterial,
  createThinFilmDiffractionMaterial,
} from '../shaders/hologramShaders';

interface TargetNode {
  group: THREE.Group;
  ring: THREE.Mesh;
  rod: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  protruding: boolean;
}

interface TargetSpec {
  x: number;
  y: number;
  z: number;
  radius: number;
  accent: 'brass' | 'ceramic' | 'diffraction';
}

/**
 * Exhibit 02 — Depth Chamber
 *
 * Architectural homage to Johnny Chung Lee's landmark head-tracked pop-out study.
 * Slender machined tension rods anchor to the deep back wall (z = -2.65) and push
 * sculpted brass, ceramic, and iridescent targets boldly OUT PAST the stationary
 * z = 0 aperture frame up to z = +1.30 in front of your display — visibly crossing
 * over the window border and casting crisp shadows onto the front mat surround.
 */
export class DepthChamberExhibit implements HologramExhibit {
  readonly id = 'chamber' as const;
  readonly root = new THREE.Group();
  readonly backgroundColor = new THREE.Color('#0c0d10');
  readonly exposure = 1.14;

  private readonly vitrine: VitrineChamber;
  private readonly targets: TargetNode[] = [];
  private readonly shaderMats: THREE.ShaderMaterial[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly heroHalo: THREE.Mesh;

  private static readonly CHAMBER_DEPTH = 2.65;

  constructor() {
    this.vitrine = new VitrineChamber({
      wallColor: '#21242b',
      floorColor: '#1b1d23',
      backWallColor: '#181b21',
      matColor: '#14161b',
      ribColor: '#6b707a',
      frontCollarColor: '#c9ad7c',
      ribMetalness: 0.62,
      ribRoughness: 0.38,
      wallRoughness: 0.88,
      depth: DepthChamberExhibit.CHAMBER_DEPTH,
      ribCount: 9,
      ribThickness: 0.012,
      apertureScaleX: 0.77,
      apertureScaleY: 0.74,
    });
    this.root.add(this.vitrine.group);

    const rodMat = new THREE.MeshStandardMaterial({
      color: '#5a5f69',
      roughness: 0.36,
      metalness: 0.84,
    });
    const ceramicMat = new THREE.MeshStandardMaterial({
      color: '#eee9df',
      roughness: 0.32,
      metalness: 0.06,
    });
    const darkAnodizedMat = new THREE.MeshStandardMaterial({
      color: '#191b20',
      roughness: 0.42,
      metalness: 0.78,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#dbb97e',
      roughness: 0.24,
      metalness: 0.92,
    });
    const diffractionMat = createThinFilmDiffractionMaterial({
      baseColor: '#23262e',
      iridescenceStrength: 0.96,
      filmScale: 2.65,
      microGrooveFreq: 34.0,
    });
    this.shaderMats.push(diffractionMat);
    this.disposables.push(rodMat, ceramicMat, darkAnodizedMat, brassMat, diffractionMat);

    // Sculptural targets arranged from deep interior (z = -1.9) out to dramatic
    // in-front-of-screen pop-out (z = +1.28) that cross right over the z = 0 window mat!
    const specs: TargetSpec[] = [
      // Hero foreground protruding center target (z = +1.28 — dramatically pops out toward viewer!)
      { x: 0.0, y: 0.02, z: 1.28, radius: 0.125, accent: 'diffraction' },

      // Frame-breaking protruding foreground cluster (z = +0.84 to +1.08)
      // Tuned so head movement sweeps them boldly OVER the inner z = 0 frame without clipping outer screen edges!
      { x: -0.38, y: 0.28, z: 1.02, radius: 0.102, accent: 'brass' },
      { x: 0.40, y: -0.26, z: 1.08, radius: 0.105, accent: 'ceramic' },
      { x: 0.36, y: 0.30, z: 0.84, radius: 0.094, accent: 'brass' },
      { x: -0.38, y: -0.28, z: 0.90, radius: 0.098, accent: 'diffraction' },

      // Flush on the z = 0 glass plane (zero-parallax benchmarks right inside the aperture!)
      { x: -0.78, y: -0.02, z: 0.0, radius: 0.095, accent: 'ceramic' },
      { x: 0.78, y: 0.06, z: 0.0, radius: 0.095, accent: 'brass' },

      // Deep recessed interior targets (partially occluded behind the z = 0 frame as you sway!)
      { x: -0.24, y: 0.44, z: -0.68, radius: 0.11, accent: 'ceramic' },
      { x: 0.22, y: -0.42, z: -0.88, radius: 0.115, accent: 'brass' },
      { x: -0.62, y: -0.36, z: -1.35, radius: 0.125, accent: 'diffraction' },
      { x: 0.60, y: 0.36, z: -1.55, radius: 0.13, accent: 'ceramic' },
      { x: 0.02, y: -0.02, z: -1.92, radius: 0.16, accent: 'brass' },
    ];

    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 14);
    const unitSphere = new THREE.SphereGeometry(1, 28, 28);
    const unitTorus = new THREE.TorusGeometry(1, 0.13, 18, 56);
    const unitInnerTorus = new THREE.TorusGeometry(0.62, 0.09, 14, 48);
    this.disposables.push(unitCyl, unitSphere, unitTorus, unitInnerTorus);

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const rodLength = s.z + DepthChamberExhibit.CHAMBER_DEPTH;

      const rod = new THREE.Mesh(unitCyl, rodMat);
      rod.rotation.x = Math.PI / 2;
      rod.scale.set(0.0052, rodLength, 0.0052);
      rod.position.set(s.x, s.y, -DepthChamberExhibit.CHAMBER_DEPTH + rodLength * 0.5);
      rod.castShadow = true;
      rod.receiveShadow = true;
      this.root.add(rod);

      const flange = new THREE.Mesh(unitCyl, darkAnodizedMat);
      flange.rotation.x = Math.PI / 2;
      flange.scale.set(0.03, 0.024, 0.03);
      flange.position.set(s.x, s.y, -DepthChamberExhibit.CHAMBER_DEPTH + 0.012);
      this.root.add(flange);

      const head = new THREE.Group();
      head.position.set(s.x, s.y, s.z);

      const outerMat =
        s.accent === 'brass'
          ? brassMat
          : s.accent === 'ceramic'
            ? ceramicMat
            : diffractionMat;

      const outerRing = new THREE.Mesh(unitTorus, outerMat);
      outerRing.scale.setScalar(s.radius);
      outerRing.castShadow = true;
      outerRing.receiveShadow = true;
      head.add(outerRing);

      const midRing = new THREE.Mesh(
        unitInnerTorus,
        s.accent === 'ceramic' ? darkAnodizedMat : ceramicMat,
      );
      midRing.scale.setScalar(s.radius);
      midRing.castShadow = true;
      head.add(midRing);

      const core = new THREE.Mesh(
        unitSphere,
        s.accent === 'diffraction' ? diffractionMat : brassMat,
      );
      core.scale.setScalar(s.radius * 0.34);
      core.castShadow = true;
      head.add(core);

      this.root.add(head);
      this.targets.push({
        group: head,
        ring: outerRing,
        rod,
        baseX: s.x,
        baseY: s.y,
        baseZ: s.z,
        phase: i * 0.72,
        protruding: s.z > 0.05,
      });
    }

    // Floating precision brass meridian halo hovering around the hero target at z = +1.34
    const haloGeom = new THREE.TorusGeometry(0.21, 0.0045, 12, 72);
    this.heroHalo = new THREE.Mesh(haloGeom, brassMat);
    this.heroHalo.position.set(0, 0.02, 1.32);
    this.heroHalo.castShadow = true;
    this.root.add(this.heroHalo);
    this.disposables.push(haloGeom);

    this.addDepthMotes();

    // Gallery lighting positioned in front of all protruding targets so crisp soft shadows
    // fall onto BOTH the stationary z = 0 aperture frame AND the recessed walls!
    const hemi = new THREE.HemisphereLight('#f5efe6', '#1c202a', 0.68);
    this.root.add(hemi);

    const mainSpot = new THREE.SpotLight('#fff6e8', 38, 16, Math.PI * 0.45, 0.55, 1.15);
    mainSpot.position.set(1.15, 1.55, 3.35);
    mainSpot.target.position.set(0, -0.05, -0.8);
    mainSpot.castShadow = true;
    mainSpot.shadow.mapSize.set(2048, 2048);
    mainSpot.shadow.camera.near = 0.5;
    mainSpot.shadow.camera.far = 11.0;
    mainSpot.shadow.bias = -0.0004;
    mainSpot.shadow.radius = 3;
    this.root.add(mainSpot, mainSpot.target);

    const coolSideFill = new THREE.PointLight('#b7cde0', 4.6, 8.5, 1.4);
    coolSideFill.position.set(-1.3, 0.35, -0.75);
    this.root.add(coolSideFill);

    const warmDeepBounce = new THREE.PointLight('#d8b882', 3.8, 7.5, 1.5);
    warmDeepBounce.position.set(0.9, -0.55, -2.0);
    this.root.add(warmDeepBounce);
  }

  private addDepthMotes(): void {
    const count = 95;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    let seed = 8821;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const z = -2.4 + rand() * 3.65;
      const sx = z > 0 ? 0.85 : 1.15;
      const sy = z > 0 ? 0.56 : 0.68;
      positions[i * 3] = (rand() - 0.5) * 2 * sx;
      positions[i * 3 + 1] = (rand() - 0.5) * 2 * sy;
      positions[i * 3 + 2] = z;
      scales[i] = z > 0.3 ? 0.75 + rand() * 1.0 : 0.5 + rand() * 0.85;
      phases[i] = rand() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = createOpticalDustMaterial('#e6dfd2', 14.5);
    this.shaderMats.push(mat);
    this.root.add(new THREE.Points(geom, mat));
    this.disposables.push(geom, mat);
  }

  onResize(aspect: number): void {
    this.vitrine.updateAspect(aspect);
  }

  update(timeSec: number, _dtSec: number, _eyeWorld: THREE.Vector3, popOutScale: number): void {
    for (const mat of this.shaderMats) {
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = timeSec;
    }

    for (const node of this.targets) {
      node.ring.rotation.x = Math.sin(timeSec * 0.55 + node.phase) * 0.14;
      node.ring.rotation.y = Math.cos(timeSec * 0.45 + node.phase) * 0.14;

      if (node.protruding) {
        const z = node.baseZ * popOutScale;
        const rodLen = z + DepthChamberExhibit.CHAMBER_DEPTH;
        node.group.position.set(
          node.baseX,
          node.baseY + Math.sin(timeSec * 0.75 + node.phase) * 0.008,
          z,
        );
        node.rod.scale.y = rodLen;
        node.rod.position.z = -DepthChamberExhibit.CHAMBER_DEPTH + rodLen * 0.5;
      }
    }

    this.heroHalo.position.z = 1.32 * popOutScale;
    this.heroHalo.rotation.x = Math.sin(timeSec * 0.48) * 0.35;
    this.heroHalo.rotation.y = timeSec * 0.34;
  }

  dispose(): void {
    this.vitrine.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
