import * as THREE from 'three';
import type { HologramExhibit } from './types';
import { VitrineChamber } from './shared/VitrineChamber';
import {
  createEmbossedGratingMaterial,
  createOpticalDustMaterial,
  createThinFilmDiffractionMaterial,
} from '../shaders/hologramShaders';

interface AstrolabeLayer {
  group: THREE.Group;
  baseZ: number;
  protruding: boolean;
  rotSpeedZ: number;
  wobbleAmp: number;
  phase: number;
}

/**
 * Exhibit 03 — Diffraction Foil
 *
 * Authentic embossed silver-halide / laser-diffraction hologram plate.
 * Seven discrete Z-depth strata stretch from deep inside the recessed chamber
 * (z = -1.75) boldly OUT IN FRONT of the stationary z = 0 aperture frame up to
 * z = +1.26, combining dramatic counter-parallax pop-out with angle-dependent
 * radial & concentric Bragg grating dispersion.
 */
export class DiffractionFoilExhibit implements HologramExhibit {
  readonly id = 'foil' as const;
  readonly root = new THREE.Group();
  readonly backgroundColor = new THREE.Color('#08090c');
  readonly exposure = 1.15;

  private readonly vitrine: VitrineChamber;
  private readonly layers: AstrolabeLayer[] = [];
  private readonly shaderMats: THREE.ShaderMaterial[] = [];
  private readonly frontGem: THREE.Mesh;
  private readonly caliperNeedle: THREE.Group;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.vitrine = new VitrineChamber({
      wallColor: '#14161c',
      floorColor: '#101217',
      backWallColor: '#0e1015',
      matColor: '#111318',
      ribColor: '#4e545e',
      frontCollarColor: '#a2a8b2',
      ribMetalness: 0.82,
      ribRoughness: 0.28,
      wallRoughness: 0.9,
      depth: 2.3,
      ribCount: 6,
      ribThickness: 0.011,
      apertureScaleX: 0.77,
      apertureScaleY: 0.74,
    });
    this.root.add(this.vitrine.group);

    const concentricFoil = createEmbossedGratingMaterial({
      baseTint: '#c8cdd6',
      grooveDensity: 115.0,
      radialMode: 0,
    });
    const radialFoil = createEmbossedGratingMaterial({
      baseTint: '#d6d2c7',
      grooveDensity: 84.0,
      radialMode: 1,
    });
    const crossFoil = createEmbossedGratingMaterial({
      baseTint: '#bfc7d1',
      grooveDensity: 96.0,
      radialMode: 2,
    });
    const prismThinFilm = createThinFilmDiffractionMaterial({
      baseColor: '#252932',
      iridescenceStrength: 1.0,
      filmScale: 2.8,
      microGrooveFreq: 52.0,
    });
    this.shaderMats.push(concentricFoil, radialFoil, crossFoil, prismThinFilm);

    const brushedSilver = new THREE.MeshStandardMaterial({
      color: '#d4d9e2',
      roughness: 0.22,
      metalness: 0.94,
    });
    const darkSteel = new THREE.MeshStandardMaterial({
      color: '#1b1d23',
      roughness: 0.38,
      metalness: 0.85,
    });
    this.disposables.push(
      concentricFoil,
      radialFoil,
      crossFoil,
      prismThinFilm,
      brushedSilver,
      darkSteel,
    );

    // Stratum 1 (z = -1.75): Recessed embossed silver-halide holographic backplate
    const backDiscGeom = new THREE.RingGeometry(0.18, 0.92, 96);
    const backDisc = new THREE.Mesh(backDiscGeom, concentricFoil);
    backDisc.position.set(0, 0, -1.75);
    this.root.add(backDisc);
    this.disposables.push(backDiscGeom);

    const backCollarGeom = new THREE.TorusGeometry(0.92, 0.014, 14, 96);
    const backCollar = new THREE.Mesh(backCollarGeom, darkSteel);
    backCollar.position.set(0, 0, -1.75);
    this.root.add(backCollar);
    this.disposables.push(backCollarGeom);

    // Stratum 2 (z = -1.16): Deep radial diffraction annulus (occluded behind z = 0 mat when swaying!)
    const layer2 = new THREE.Group();
    layer2.position.set(0, 0, -1.16);
    const ring2Geom = new THREE.RingGeometry(0.58, 0.76, 96);
    layer2.add(new THREE.Mesh(ring2Geom, radialFoil));
    this.addTickMarks(layer2, 0.77, 36, 0.034, brushedSilver);
    this.root.add(layer2);
    this.layers.push({
      group: layer2,
      baseZ: -1.16,
      protruding: false,
      rotSpeedZ: 0.06,
      wobbleAmp: 0.03,
      phase: 0.2,
    });
    this.disposables.push(ring2Geom);

    // Stratum 3 (z = -0.56): Split cross-etched meridian arcs inside vitrine
    const layer3 = new THREE.Group();
    layer3.position.set(0, 0, -0.56);
    const arc3aGeom = new THREE.RingGeometry(0.44, 0.56, 64, 1, 0.25, Math.PI * 0.72);
    const arc3bGeom = new THREE.RingGeometry(0.44, 0.56, 64, 1, Math.PI + 0.25, Math.PI * 0.72);
    layer3.add(new THREE.Mesh(arc3aGeom, crossFoil));
    layer3.add(new THREE.Mesh(arc3bGeom, crossFoil));
    const wire3Geom = new THREE.TorusGeometry(0.565, 0.006, 12, 84);
    layer3.add(new THREE.Mesh(wire3Geom, brushedSilver));
    this.root.add(layer3);
    this.layers.push({
      group: layer3,
      baseZ: -0.56,
      protruding: false,
      rotSpeedZ: -0.11,
      wobbleAmp: 0.045,
      phase: 1.4,
    });
    this.disposables.push(arc3aGeom, arc3bGeom, wire3Geom);

    // Stratum 4 (z = 0.0 — flush on the display glass plane): Crisp steel calibration ring
    const glassRingGeom = new THREE.TorusGeometry(0.52, 0.005, 12, 96);
    const glassRing = new THREE.Mesh(glassRingGeom, brushedSilver);
    glassRing.position.set(0, 0, 0.0);
    this.root.add(glassRing);
    this.disposables.push(glassRingGeom);

    // Stratum 5 (z = +0.52 — PROTRUDING IN FRONT OF GLASS!): Concentric rainbow diffraction dial
    const layer5 = new THREE.Group();
    layer5.position.set(0, 0, 0.52);
    const ring5Geom = new THREE.RingGeometry(0.32, 0.42, 84);
    const ring5Mesh = new THREE.Mesh(ring5Geom, concentricFoil);
    ring5Mesh.castShadow = true;
    layer5.add(ring5Mesh);
    this.addTickMarks(layer5, 0.43, 24, 0.024, brushedSilver);
    this.root.add(layer5);
    this.layers.push({
      group: layer5,
      baseZ: 0.52,
      protruding: true,
      rotSpeedZ: 0.14,
      wobbleAmp: 0.045,
      phase: 2.8,
    });
    this.disposables.push(ring5Geom);

    // Stratum 6 (z = +0.92 — BOLDLY POPPING OUT!): Floating split rainbow arcs crossing the frame
    const layer6 = new THREE.Group();
    layer6.position.set(0, 0, 0.92);
    const arc6aGeom = new THREE.RingGeometry(0.19, 0.27, 64, 1, -0.4, Math.PI * 0.64);
    const arc6bGeom = new THREE.RingGeometry(0.19, 0.27, 64, 1, Math.PI - 0.4, Math.PI * 0.64);
    const a6a = new THREE.Mesh(arc6aGeom, radialFoil);
    const a6b = new THREE.Mesh(arc6bGeom, radialFoil);
    a6a.castShadow = true;
    a6b.castShadow = true;
    layer6.add(a6a, a6b);
    const rim6Geom = new THREE.TorusGeometry(0.275, 0.0055, 12, 72);
    const rim6 = new THREE.Mesh(rim6Geom, brushedSilver);
    rim6.castShadow = true;
    layer6.add(rim6);
    this.root.add(layer6);
    this.layers.push({
      group: layer6,
      baseZ: 0.92,
      protruding: true,
      rotSpeedZ: -0.19,
      wobbleAmp: 0.055,
      phase: 4.1,
    });
    this.disposables.push(arc6aGeom, arc6bGeom, rim6Geom);

    // Stratum 7 (z = +1.26 — FLOATING FAR OUT IN FRONT OF SCREEN!):
    // Faceted thin-film octahedron + precision steel meridian caliper casting shadow onto z = 0 mat
    const gemGeom = new THREE.OctahedronGeometry(0.095, 0);
    this.frontGem = new THREE.Mesh(gemGeom, prismThinFilm);
    this.frontGem.position.set(0, 0, 1.24);
    this.frontGem.castShadow = true;
    this.root.add(this.frontGem);
    this.disposables.push(gemGeom);

    this.caliperNeedle = new THREE.Group();
    this.caliperNeedle.position.set(0, 0, 1.27);
    const needleGeom = new THREE.BoxGeometry(0.005, 0.30, 0.005);
    const crossGeom = new THREE.BoxGeometry(0.30, 0.005, 0.005);
    const nV = new THREE.Mesh(needleGeom, brushedSilver);
    const nH = new THREE.Mesh(crossGeom, brushedSilver);
    const collarGeom = new THREE.TorusGeometry(0.14, 0.004, 10, 64);
    const collar = new THREE.Mesh(collarGeom, brushedSilver);
    nV.castShadow = true;
    nH.castShadow = true;
    collar.castShadow = true;
    this.caliperNeedle.add(nV, nH, collar);
    this.root.add(this.caliperNeedle);
    this.disposables.push(needleGeom, crossGeom, collarGeom);

    this.addOpticalDust();

    // Precision Gallery Lighting + shadow-casting spot illuminating the z = 0 matte surround
    const hemi = new THREE.HemisphereLight('#eef2f8', '#151720', 0.72);
    this.root.add(hemi);

    const keySpot = new THREE.SpotLight('#fff8ee', 30, 15, Math.PI * 0.44, 0.6, 1.2);
    keySpot.position.set(1.1, 1.5, 3.25);
    keySpot.target.position.set(0, 0, -0.5);
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.camera.near = 0.5;
    keySpot.shadow.camera.far = 10.0;
    keySpot.shadow.bias = -0.0005;
    keySpot.shadow.radius = 3.5;
    this.root.add(keySpot, keySpot.target);

    const coolAccent = new THREE.PointLight('#c6dcf2', 4.2, 7.5, 1.5);
    coolAccent.position.set(-1.1, -0.4, 1.1);
    this.root.add(coolAccent);

    const deepAccent = new THREE.PointLight('#e0caa2', 3.4, 7.0, 1.5);
    deepAccent.position.set(0.9, 0.7, -1.4);
    this.root.add(deepAccent);
  }

  private addTickMarks(
    parent: THREE.Group,
    radius: number,
    count: number,
    length: number,
    mat: THREE.Material,
  ): void {
    const geom = new THREE.BoxGeometry(0.0045, length, 0.0045);
    this.disposables.push(geom);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const tick = new THREE.Mesh(geom, mat);
      tick.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      tick.rotation.z = angle - Math.PI / 2;
      if (i % 3 === 0) {
        tick.scale.set(1.4, 1.5, 1.0);
      }
      parent.add(tick);
    }
  }

  private addOpticalDust(): void {
    const count = 115;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    let seed = 9173;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const z = -2.0 + rand() * 3.25;
      const sx = z > 0 ? 0.8 : 1.15;
      const sy = z > 0 ? 0.54 : 0.68;
      positions[i * 3] = (rand() - 0.5) * 2 * sx;
      positions[i * 3 + 1] = (rand() - 0.5) * 2 * sy;
      positions[i * 3 + 2] = z;
      scales[i] = z > 0.3 ? 0.75 + rand() * 1.05 : 0.5 + rand() * 0.9;
      phases[i] = rand() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = createOpticalDustMaterial('#dce6f2', 15.5);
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

    for (const layer of this.layers) {
      layer.group.rotation.z = timeSec * layer.rotSpeedZ;
      layer.group.rotation.x = Math.sin(timeSec * 0.42 + layer.phase) * layer.wobbleAmp;
      layer.group.rotation.y = Math.cos(timeSec * 0.36 + layer.phase) * layer.wobbleAmp;
      if (layer.protruding) {
        layer.group.position.z = layer.baseZ * popOutScale;
      }
    }

    this.frontGem.position.z = 1.24 * popOutScale;
    this.frontGem.rotation.x = timeSec * 0.48;
    this.frontGem.rotation.y = timeSec * 0.62;

    this.caliperNeedle.position.z = 1.27 * popOutScale;
    this.caliperNeedle.rotation.z = -timeSec * 0.14;
  }

  dispose(): void {
    this.vitrine.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
