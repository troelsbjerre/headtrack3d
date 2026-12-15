import * as THREE from 'three';
import type { HologramExhibit } from './types';
import { VitrineChamber } from './shared/VitrineChamber';
import {
  createOpticalDustMaterial,
  createThinFilmDiffractionMaterial,
} from '../shaders/hologramShaders';

interface OrbitSatellite {
  mesh: THREE.Mesh;
  radiusX: number;
  radiusY: number;
  baseZ: number;
  depthAmp: number;
  speed: number;
  phase: number;
  protruding: boolean;
}

export class PrismRelicExhibit implements HologramExhibit {
  readonly id = 'prism' as const;
  readonly root = new THREE.Group();
  readonly backgroundColor = new THREE.Color('#090a0d');
  readonly exposure = 1.15;

  private readonly vitrine: VitrineChamber;
  private readonly knotMesh: THREE.Mesh;
  private readonly coreCrystal: THREE.Mesh;
  private readonly outerRing: THREE.Mesh;
  private readonly innerRing: THREE.Mesh;
  private readonly satellites: OrbitSatellite[] = [];
  private readonly shaderMats: THREE.ShaderMaterial[] = [];
  private readonly keySpot: THREE.SpotLight;
  private readonly headCoupledLight: THREE.PointLight;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    // Obsidian-graphite recessed vitrine framed by a stationary z = 0 matte aperture
    this.vitrine = new VitrineChamber({
      wallColor: '#191b22',
      floorColor: '#13151b',
      backWallColor: '#111319',
      matColor: '#121318',
      ribColor: '#4e4639',
      frontCollarColor: '#b99c6b',
      ribMetalness: 0.72,
      ribRoughness: 0.34,
      wallRoughness: 0.86,
      depth: 2.55,
      ribCount: 7,
      ribThickness: 0.013,
      apertureScaleX: 0.77,
      apertureScaleY: 0.74,
    });
    this.root.add(this.vitrine.group);

    // Matte display plinth resting cleanly on the recessed floor (y = -0.74)
    const plinthGeom = new THREE.CylinderGeometry(0.42, 0.52, 0.12, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#17191f',
      roughness: 0.55,
      metalness: 0.35,
    });
    const plinth = new THREE.Mesh(plinthGeom, plinthMat);
    plinth.position.set(0, -0.68, -0.68);
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.root.add(plinth);
    this.disposables.push(plinthGeom, plinthMat);

    const plinthTrimGeom = new THREE.TorusGeometry(0.43, 0.007, 12, 64);
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d8b87e',
      roughness: 0.24,
      metalness: 0.92,
    });
    const plinthTrim = new THREE.Mesh(plinthTrimGeom, brassMat);
    plinthTrim.rotation.x = Math.PI / 2;
    plinthTrim.position.set(0, -0.62, -0.68);
    this.root.add(plinthTrim);
    this.disposables.push(plinthTrimGeom, brassMat);

    // Centerpiece Sculpture: Thin-Film Bragg Diffraction Torus Knot emerging OUT past z = 0
    const knotGeom = new THREE.TorusKnotGeometry(0.28, 0.078, 190, 32, 2, 3);
    const knotMat = createThinFilmDiffractionMaterial({
      baseColor: '#1f222a',
      iridescenceStrength: 0.96,
      filmScale: 2.55,
      microGrooveFreq: 42.0,
      metalness: 0.88,
    });
    this.shaderMats.push(knotMat);
    this.knotMesh = new THREE.Mesh(knotGeom, knotMat);
    this.knotMesh.position.set(0, 0.02, 0.32);
    this.knotMesh.castShadow = true;
    this.root.add(this.knotMesh);
    this.disposables.push(knotGeom, knotMat);

    // Protruding Refractive Optical Crystal floating boldly IN FRONT of the glass (z ≈ +0.92)
    const crystalGeom = new THREE.IcosahedronGeometry(0.135, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: '#f8f5ef',
      roughness: 0.03,
      metalness: 0.0,
      transmission: 0.92,
      ior: 1.56,
      thickness: 0.7,
      iridescence: 1.0,
      iridescenceIOR: 1.4,
      iridescenceThicknessRange: [180, 580],
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    this.coreCrystal = new THREE.Mesh(crystalGeom, crystalMat);
    this.coreCrystal.position.set(0, 0.02, 0.92);
    this.coreCrystal.castShadow = true;
    this.root.add(this.coreCrystal);
    this.disposables.push(crystalGeom, crystalMat);

    // Dual Gimballed Rings slicing boldly out past the z = 0 brushed-brass aperture lip
    const outerRingGeom = new THREE.TorusGeometry(0.56, 0.011, 18, 96);
    this.outerRing = new THREE.Mesh(outerRingGeom, brassMat);
    this.outerRing.position.set(0, 0.02, 0.28);
    this.outerRing.rotation.set(0.52, 0.42, 0.2);
    this.outerRing.castShadow = true;
    this.root.add(this.outerRing);
    this.disposables.push(outerRingGeom);

    const innerRingGeom = new THREE.TorusGeometry(0.45, 0.0075, 14, 84);
    const silverMat = new THREE.MeshStandardMaterial({
      color: '#dce0e6',
      roughness: 0.2,
      metalness: 0.94,
    });
    this.innerRing = new THREE.Mesh(innerRingGeom, silverMat);
    this.innerRing.position.set(0, 0.02, 0.46);
    this.innerRing.rotation.set(-0.62, 0.3, -0.45);
    this.innerRing.castShadow = true;
    this.root.add(this.innerRing);
    this.disposables.push(innerRingGeom, silverMat);

    // 4 Orbiting Faceted Prisms:
    // Two float dramatically IN FRONT of the screen (z ≈ +1.18 & +0.95), sweeping OVER the
    // stationary z = 0 aperture frame; two orbit deep inside (z = -0.48 & -1.25) for depth contrast.
    const satGeom = new THREE.OctahedronGeometry(0.068, 0);
    const satMat = createThinFilmDiffractionMaterial({
      baseColor: '#2d313c',
      iridescenceStrength: 1.0,
      filmScale: 2.95,
      microGrooveFreq: 28.0,
      metalness: 0.92,
    });
    this.shaderMats.push(satMat);
    this.disposables.push(satGeom, satMat);

    const satSpecs: Array<Omit<OrbitSatellite, 'mesh'>> = [
      // Bold foreground frame-breaking satellites (cross over the z = 0 frame without hitting outer bezel)
      { radiusX: 0.52, radiusY: 0.34, baseZ: 1.14, depthAmp: 0.10, speed: 0.34, phase: 0.45, protruding: true },
      { radiusX: 0.48, radiusY: 0.32, baseZ: 0.94, depthAmp: 0.12, speed: -0.29, phase: 3.4, protruding: true },
      // Mid-recessed & deep-chamber satellites (visibly occluded behind the z = 0 mat!)
      { radiusX: 0.64, radiusY: 0.38, baseZ: -0.48, depthAmp: 0.2, speed: 0.25, phase: 1.9, protruding: false },
      { radiusX: 0.74, radiusY: 0.46, baseZ: -1.25, depthAmp: 0.24, speed: -0.21, phase: 4.7, protruding: false },
    ];

    for (const spec of satSpecs) {
      const mesh = new THREE.Mesh(satGeom, satMat);
      if (spec.protruding) {
        mesh.scale.setScalar(1.08);
      }
      mesh.castShadow = true;
      this.root.add(mesh);
      this.satellites.push({ mesh, ...spec });
    }

    // Floating Atmospheric Optical Dust Motes spanning from deep back wall out to z = +1.25!
    this.addDustField(150, 2.35, 1.25);

    // Museum Lighting Rig — spotlight positioned in front of protruding items so their
    // soft shadows fall directly onto BOTH the stationary z = 0 mat and the interior walls!
    const hemi = new THREE.HemisphereLight('#f2ece1', '#1a1d26', 0.62);
    this.root.add(hemi);

    this.keySpot = new THREE.SpotLight('#fff4e4', 34, 15, Math.PI * 0.42, 0.62, 1.25);
    this.keySpot.position.set(1.15, 1.55, 3.15);
    this.keySpot.target.position.set(0, -0.05, -0.45);
    this.keySpot.castShadow = true;
    this.keySpot.shadow.mapSize.set(2048, 2048);
    this.keySpot.shadow.camera.near = 0.5;
    this.keySpot.shadow.camera.far = 10.5;
    this.keySpot.shadow.bias = -0.0004;
    this.keySpot.shadow.radius = 3.5;
    this.root.add(this.keySpot, this.keySpot.target);

    const rimLight = new THREE.PointLight('#b8d6e8', 4.8, 6.8, 1.5);
    rimLight.position.set(-1.1, 0.4, -1.65);
    this.root.add(rimLight);

    const warmBackFill = new THREE.PointLight('#dfb97e', 3.6, 5.8, 1.5);
    warmBackFill.position.set(0.85, -0.45, -1.85);
    this.root.add(warmBackFill);

    this.headCoupledLight = new THREE.PointLight('#faf2e3', 2.8, 8.0, 1.5);
    this.headCoupledLight.position.set(0, 0.35, 2.8);
    this.root.add(this.headCoupledLight);
  }

  private addDustField(count: number, maxBackZ: number, maxFrontZ: number): void {
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const z = -maxBackZ + rand() * (maxBackZ + maxFrontZ);
      const spreadX = z > 0 ? 0.85 : 1.2;
      const spreadY = z > 0 ? 0.58 : 0.7;
      positions[i * 3] = (rand() - 0.5) * 2 * spreadX;
      positions[i * 3 + 1] = (rand() - 0.5) * 2 * spreadY;
      positions[i * 3 + 2] = z;
      scales[i] = z > 0.3 ? 0.85 + rand() * 1.15 : 0.6 + rand() * 0.95;
      phases[i] = rand() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = createOpticalDustMaterial('#e8d9be', 17.5);
    this.shaderMats.push(mat);
    const points = new THREE.Points(geom, mat);
    this.root.add(points);
    this.disposables.push(geom, mat);
  }

  onResize(aspect: number): void {
    this.vitrine.updateAspect(aspect);
  }

  update(timeSec: number, _dtSec: number, eyeWorld: THREE.Vector3, popOutScale: number): void {
    for (const mat of this.shaderMats) {
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = timeSec;
    }

    const floatY = 0.02 + Math.sin(timeSec * 0.85) * 0.022;

    this.knotMesh.rotation.x = timeSec * 0.22;
    this.knotMesh.rotation.y = timeSec * 0.31;
    this.knotMesh.position.set(0, floatY, 0.32 * popOutScale);

    this.coreCrystal.rotation.x = -timeSec * 0.42;
    this.coreCrystal.rotation.y = timeSec * 0.55;
    this.coreCrystal.position.set(0, floatY, 0.92 * popOutScale);

    this.outerRing.rotation.z = timeSec * 0.16;
    this.outerRing.rotation.x = 0.52 + Math.sin(timeSec * 0.32) * 0.18;
    this.outerRing.position.z = 0.28 * popOutScale;

    this.innerRing.rotation.y = -timeSec * 0.24;
    this.innerRing.rotation.x = -0.62 + Math.cos(timeSec * 0.28) * 0.16;
    this.innerRing.position.z = 0.46 * popOutScale;

    for (const sat of this.satellites) {
      const a = timeSec * sat.speed + sat.phase;
      const zPos = sat.protruding
        ? (sat.baseZ + Math.sin(a * 0.85) * sat.depthAmp) * popOutScale
        : sat.baseZ + Math.sin(a * 0.85) * sat.depthAmp;
      sat.mesh.position.set(
        Math.cos(a) * sat.radiusX,
        Math.sin(a * 1.15) * sat.radiusY,
        zPos,
      );
      sat.mesh.rotation.x = timeSec * 0.8 + sat.phase;
      sat.mesh.rotation.y = timeSec * 0.6 - sat.phase;
    }

    this.headCoupledLight.position.set(
      eyeWorld.x * 0.45,
      eyeWorld.y * 0.45 + 0.35,
      Math.max(1.8, eyeWorld.z * 0.72),
    );
  }

  dispose(): void {
    this.vitrine.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
