import * as THREE from 'three';
import type { HologramExhibit } from './types';
import { createArchitecturalGrainTexture, VitrineChamber } from './shared/VitrineChamber';
import {
  createCausticWaterMaterial,
  createOpticalDustMaterial,
} from '../shaders/hologramShaders';

interface PortalArch {
  top: THREE.Mesh;
  left: THREE.Mesh;
  right: THREE.Mesh;
  z: number;
  openingScale: number;
  depthThick: number;
}

/**
 * Exhibit 04 — Sunlit Monolith
 *
 * A warm, daylight-drenched minimalist concrete architectural pavilion framed
 * by a stationary z = 0 sunlit cast-concrete portal surround. Concrete arches
 * recede deeply behind the glass over a seamless caustic water reflecting pool,
 * while a sculpted brushed-brass & optical glass centerpiece emerges boldly OUT
 * THROUGH the doorway (up to z = +1.26) casting crisp afternoon sunlight shadows
 * right onto the stationary z = 0 concrete surround!
 */
export class SunlitMonolithExhibit implements HologramExhibit {
  readonly id = 'monolith' as const;
  readonly root = new THREE.Group();
  readonly backgroundColor = new THREE.Color('#191714');
  readonly exposure = 1.04;

  private readonly vitrine: VitrineChamber;
  private readonly waterMesh: THREE.Mesh;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly arches: PortalArch[] = [];
  private readonly sculptureGroup = new THREE.Group();
  private readonly outerBrassArc: THREE.Mesh;
  private readonly floatingSphere: THREE.Mesh;
  private readonly frontLensRing: THREE.Mesh;
  private readonly orbitOrbA: THREE.Mesh;
  private readonly orbitOrbB: THREE.Mesh;
  private readonly dustMat: THREE.ShaderMaterial;
  private readonly disposables: Array<{ dispose(): void }> = [];

  private static readonly COURTYARD_DEPTH = 3.1;

  constructor() {
    this.vitrine = new VitrineChamber({
      wallColor: '#beb6a8',
      backWallColor: '#a89f90',
      matColor: '#b7aea0',
      ribColor: '#8d8578',
      frontCollarColor: '#8f8474',
      ribMetalness: 0.14,
      ribRoughness: 0.76,
      wallRoughness: 0.92,
      depth: SunlitMonolithExhibit.COURTYARD_DEPTH,
      ribCount: 5,
      includeFloor: false,
      ribThickness: 0.013,
      apertureScaleX: 0.77,
      apertureScaleY: 0.74,
    });
    this.root.add(this.vitrine.group);

    // Seamless Animated Reflecting Water Pool Floor right at y = -0.74 (bottom of aperture)
    const waterGeom = new THREE.PlaneGeometry(1, 1);
    this.waterMat = createCausticWaterMaterial();
    this.waterMesh = new THREE.Mesh(waterGeom, this.waterMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.set(0, -0.74, -SunlitMonolithExhibit.COURTYARD_DEPTH * 0.5);
    this.root.add(this.waterMesh);
    this.disposables.push(waterGeom, this.waterMat);

    // Cast-concrete monumental portal arches stepping deeper into the pavilion
    const concreteTex = createArchitecturalGrainTexture('#c4bcb0', 14, 256);
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteTex,
      roughness: 0.9,
      metalness: 0.04,
    });
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.disposables.push(concreteTex, concreteMat, unitBox);

    const archSpecs = [
      { z: -0.62, openingScale: 0.84, depthThick: 0.12 },
      { z: -1.32, openingScale: 0.74, depthThick: 0.14 },
      { z: -2.02, openingScale: 0.64, depthThick: 0.15 },
      { z: -2.66, openingScale: 0.54, depthThick: 0.16 },
    ];

    for (const spec of archSpecs) {
      const top = new THREE.Mesh(unitBox, concreteMat);
      const left = new THREE.Mesh(unitBox, concreteMat);
      const right = new THREE.Mesh(unitBox, concreteMat);
      top.castShadow = true;
      top.receiveShadow = true;
      left.castShadow = true;
      left.receiveShadow = true;
      right.castShadow = true;
      right.receiveShadow = true;
      this.root.add(top, left, right);
      this.arches.push({ top, left, right, ...spec });
    }

    // Back Sunlit Oculus Aperture on far monolith wall
    const oculusMat = new THREE.MeshBasicMaterial({ color: '#fff4dc' });
    const oculusGeom = new THREE.CircleGeometry(0.36, 64);
    const oculus = new THREE.Mesh(oculusGeom, oculusMat);
    oculus.position.set(0, 0.06, -SunlitMonolithExhibit.COURTYARD_DEPTH + 0.03);
    this.root.add(oculus);

    const oculusFrameGeom = new THREE.TorusGeometry(0.37, 0.022, 16, 64);
    const oculusFrame = new THREE.Mesh(oculusFrameGeom, concreteMat);
    oculusFrame.position.set(0, 0.06, -SunlitMonolithExhibit.COURTYARD_DEPTH + 0.04);
    oculusFrame.castShadow = true;
    this.root.add(oculusFrame);
    this.disposables.push(oculusMat, oculusGeom, oculusFrameGeom);

    // Stepping stone plinth rising gently out of the reflecting water basin
    const stepGeom = new THREE.BoxGeometry(0.76, 0.11, 0.78);
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: '#3c3935',
      roughness: 0.68,
      metalness: 0.08,
    });
    const step = new THREE.Mesh(stepGeom, darkStoneMat);
    step.position.set(0, -0.69, -0.78);
    step.receiveShadow = true;
    step.castShadow = true;
    this.root.add(step);
    this.disposables.push(stepGeom, darkStoneMat);

    // Protruding Kinetic Brass & Glass Centerpiece emerging boldly OUT THROUGH the z = 0 doorway!
    const brushedBrass = new THREE.MeshStandardMaterial({
      color: '#d8b473',
      roughness: 0.24,
      metalness: 0.92,
    });
    const burnishedBronze = new THREE.MeshStandardMaterial({
      color: '#6b563a',
      roughness: 0.36,
      metalness: 0.84,
    });
    const opticGlass = new THREE.MeshPhysicalMaterial({
      color: '#fffbf2',
      roughness: 0.04,
      metalness: 0.0,
      transmission: 0.9,
      ior: 1.5,
      thickness: 0.5,
      clearcoat: 1.0,
    });
    this.disposables.push(brushedBrass, burnishedBronze, opticGlass);

    const arcGeom = new THREE.TorusGeometry(0.38, 0.021, 24, 96, Math.PI * 1.48);
    this.outerBrassArc = new THREE.Mesh(arcGeom, brushedBrass);
    this.outerBrassArc.castShadow = true;
    this.outerBrassArc.receiveShadow = true;
    this.sculptureGroup.add(this.outerBrassArc);

    const barGeom = new THREE.CylinderGeometry(0.01, 0.01, 0.82, 18);
    const bar = new THREE.Mesh(barGeom, burnishedBronze);
    bar.rotation.z = 0.28;
    bar.castShadow = true;
    this.sculptureGroup.add(bar);

    const sphereGeom = new THREE.SphereGeometry(0.14, 36, 36);
    this.floatingSphere = new THREE.Mesh(sphereGeom, opticGlass);
    this.floatingSphere.position.set(0, 0.01, 0.30);
    this.floatingSphere.castShadow = true;
    this.sculptureGroup.add(this.floatingSphere);

    const frontRingGeom = new THREE.TorusGeometry(0.20, 0.011, 18, 72);
    this.frontLensRing = new THREE.Mesh(frontRingGeom, brushedBrass);
    this.frontLensRing.position.set(0, 0.01, 0.56);
    this.frontLensRing.castShadow = true;
    this.sculptureGroup.add(this.frontLensRing);

    this.sculptureGroup.position.set(0, 0.02, 0.56);
    this.root.add(this.sculptureGroup);

    // Pair of sunlit kinetic brass counterweights orbiting boldly OUT IN FRONT of the doorway
    // (z ≈ +1.22), visibly crossing over the front sunlit concrete surround & casting shadows!
    const orbGeom = new THREE.SphereGeometry(0.056, 28, 28);
    this.orbitOrbA = new THREE.Mesh(orbGeom, brushedBrass);
    this.orbitOrbB = new THREE.Mesh(orbGeom, burnishedBronze);
    this.orbitOrbA.castShadow = true;
    this.orbitOrbB.castShadow = true;
    this.root.add(this.orbitOrbA, this.orbitOrbB);
    this.disposables.push(arcGeom, barGeom, sphereGeom, frontRingGeom, orbGeom);

    this.dustMat = this.addSunlitDust();

    // Golden Afternoon Sunlight Rig positioned in front of z = +1.3 so protruding brass
    // casts real architectural shadows onto BOTH the z = 0 concrete surround AND inner arches!
    const skyHemi = new THREE.HemisphereLight('#fff5e4', '#5b5247', 0.86);
    this.root.add(skyHemi);

    const sunDir = new THREE.DirectionalLight('#ffecd0', 2.95);
    sunDir.position.set(1.75, 2.35, 3.6);
    sunDir.castShadow = true;
    sunDir.shadow.mapSize.set(2048, 2048);
    sunDir.shadow.camera.near = 0.4;
    sunDir.shadow.camera.far = 11.5;
    sunDir.shadow.camera.left = -3.0;
    sunDir.shadow.camera.right = 3.0;
    sunDir.shadow.camera.top = 2.4;
    sunDir.shadow.camera.bottom = -2.4;
    sunDir.shadow.bias = -0.0005;
    sunDir.shadow.radius = 3.5;
    this.root.add(sunDir);

    const oculusGlow = new THREE.PointLight('#ffe0ae', 6.5, 6.2, 1.45);
    oculusGlow.position.set(0, 0.08, -2.7);
    this.root.add(oculusGlow);

    this.onResize(16 / 9);
  }

  private addSunlitDust(): THREE.ShaderMaterial {
    const count = 100;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    let seed = 3109;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const z = -2.8 + rand() * 4.05;
      const sx = z > 0 ? 0.82 : 1.08;
      const sy = z > 0 ? 0.54 : 0.65;
      positions[i * 3] = (rand() - 0.5) * 2 * sx;
      positions[i * 3 + 1] = (rand() - 0.5) * 2 * sy;
      positions[i * 3 + 2] = z;
      scales[i] = z > 0.3 ? 0.75 + rand() * 1.0 : 0.55 + rand() * 0.9;
      phases[i] = rand() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = createOpticalDustMaterial('#ffebc4', 15.5);
    this.root.add(new THREE.Points(geom, mat));
    this.disposables.push(geom, mat);
    return mat;
  }

  onResize(aspect: number): void {
    this.vitrine.updateAspect(aspect);
    const { halfW, halfH } = this.vitrine.getApertureHalfSize(aspect);
    const fullW = halfW * 2;
    const fullH = halfH * 2;

    this.waterMesh.scale.set(fullW + 0.04, SunlitMonolithExhibit.COURTYARD_DEPTH + 0.04, 1);
    this.waterMesh.position.y = -halfH;

    for (const arch of this.arches) {
      const openHalfW = halfW * arch.openingScale;
      const sideColW = Math.max(0.08, halfW - openHalfW);
      const topBeamH = Math.max(0.08, halfH * (1.0 - arch.openingScale * 0.9));

      arch.left.scale.set(sideColW, fullH, arch.depthThick);
      arch.left.position.set(-halfW + sideColW * 0.5, 0, arch.z);

      arch.right.scale.set(sideColW, fullH, arch.depthThick);
      arch.right.position.set(halfW - sideColW * 0.5, 0, arch.z);

      arch.top.scale.set(fullW, topBeamH, arch.depthThick);
      arch.top.position.set(0, halfH - topBeamH * 0.5, arch.z);
    }
  }

  update(timeSec: number, _dtSec: number, _eyeWorld: THREE.Vector3, popOutScale: number): void {
    this.waterMat.uniforms.uTime.value = timeSec;
    this.dustMat.uniforms.uTime.value = timeSec;

    this.sculptureGroup.position.set(
      0,
      0.02 + Math.sin(timeSec * 0.72) * 0.022,
      0.56 * popOutScale,
    );
    this.outerBrassArc.rotation.y = timeSec * 0.24;
    this.outerBrassArc.rotation.z = Math.sin(timeSec * 0.35) * 0.22;

    this.floatingSphere.position.set(
      0,
      0.01 + Math.cos(timeSec * 0.9) * 0.016,
      0.30 * popOutScale,
    );

    this.frontLensRing.position.z = 0.58 * popOutScale;
    this.frontLensRing.rotation.x = Math.sin(timeSec * 0.45) * 0.32;
    this.frontLensRing.rotation.y = -timeSec * 0.3;

    // Wide frame-breaking sunlit brass counterweights floating way out at z ≈ +1.14
    const a = timeSec * 0.38;
    this.orbitOrbA.position.set(
      Math.cos(a) * 0.52,
      Math.sin(a * 1.15) * 0.32,
      (1.14 + Math.sin(a * 0.9) * 0.08) * popOutScale,
    );
    this.orbitOrbB.position.set(
      Math.cos(a + Math.PI) * 0.48,
      Math.sin((a + Math.PI) * 1.15) * 0.28,
      (1.00 + Math.cos(a * 0.85) * 0.10) * popOutScale,
    );
  }

  dispose(): void {
    this.vitrine.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
