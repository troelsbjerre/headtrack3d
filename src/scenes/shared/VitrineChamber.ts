import * as THREE from 'three';

export interface VitrineStyle {
  wallColor: THREE.ColorRepresentation;
  floorColor?: THREE.ColorRepresentation;
  backWallColor?: THREE.ColorRepresentation;
  matColor?: THREE.ColorRepresentation;
  ribColor: THREE.ColorRepresentation;
  ribMetalness?: number;
  ribRoughness?: number;
  wallRoughness?: number;
  depth: number;
  ribCount: number;
  includeFloor?: boolean;
  ribThickness?: number;
  frontCollarColor?: THREE.ColorRepresentation;
  /** Fraction of viewport width occupied by the recessed inner aperture at z = 0 */
  apertureScaleX?: number;
  /** Fraction of viewport height occupied by the recessed inner aperture at z = 0 */
  apertureScaleY?: number;
}

/**
 * Generates a subtle procedural matte architectural grain texture so recessed
 * walls and the stationary z = 0 window surround have crisp micro-surface tactility.
 */
export function createArchitecturalGrainTexture(
  baseHex: string,
  grainAmount = 14,
  size = 256,
  addPanelSeam = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < data.length; i += 4) {
      const n = (rand() - 0.5) * grainAmount * 2;
      data[i] = Math.max(0, Math.min(255, data[i] + n));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);

    if (addPanelSeam) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RibFrame {
  top: THREE.Mesh;
  bottom: THREE.Mesh | null;
  left: THREE.Mesh;
  right: THREE.Mesh;
  z: number;
  thickness: number;
}

/**
 * Aspect-Ratio-Locked Architectural Recessed Vitrine + Stationary z = 0 Window Mat
 *
 * The inner display opening is cleanly inset on the z = 0 glass plane and surrounded
 * by a real shadow-receiving matte aperture frame locked pixel-for-pixel to the monitor:
 *   - Objects at z < 0 recede behind the frame and are occluded by the matte surround.
 *   - Objects at z > 0 visibly emerge PAST the metallic aperture lip, cross in front
 *     of the stationary z = 0 surround, and cast shadows directly onto it — creating
 *     an unmistakable physical "in-front-of-the-screen" pop-out illusion!
 */
export class VitrineChamber {
  readonly group = new THREE.Group();
  readonly apertureScaleX: number;
  readonly apertureScaleY: number;

  private readonly depth: number;
  private readonly wallMat: THREE.MeshStandardMaterial;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly backMat: THREE.MeshStandardMaterial;
  private readonly matSurroundMat: THREE.MeshStandardMaterial;
  private readonly ribMat: THREE.MeshStandardMaterial;
  private readonly frontCollarMat: THREE.MeshStandardMaterial;
  private readonly grainTex: THREE.CanvasTexture;
  private readonly matGrainTex: THREE.CanvasTexture;

  private readonly leftWall: THREE.Mesh;
  private readonly rightWall: THREE.Mesh;
  private readonly ceilingWall: THREE.Mesh;
  private readonly floorWall: THREE.Mesh | null;
  private readonly backWall: THREE.Mesh;

  // Four stationary z = 0 matte aperture panels (receive shadows from protruding z > 0 objects!)
  private readonly matTop: THREE.Mesh;
  private readonly matBottom: THREE.Mesh;
  private readonly matLeft: THREE.Mesh;
  private readonly matRight: THREE.Mesh;

  private readonly ribs: RibFrame[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(style: VitrineStyle) {
    this.depth = style.depth;
    this.apertureScaleX = style.apertureScaleX ?? 0.77;
    this.apertureScaleY = style.apertureScaleY ?? 0.74;

    const wallHex = '#' + new THREE.Color(style.wallColor).getHexString();
    this.grainTex = createArchitecturalGrainTexture(wallHex, 10, 256);

    const matHex = '#' + new THREE.Color(style.matColor ?? '#0d0e12').getHexString();
    this.matGrainTex = createArchitecturalGrainTexture(matHex, 6, 256, false);

    const wallRoughness = style.wallRoughness ?? 0.88;
    this.wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.grainTex,
      roughness: wallRoughness,
      metalness: 0.06,
    });

    this.floorMat = new THREE.MeshStandardMaterial({
      color: style.floorColor ?? style.wallColor,
      map: this.grainTex,
      roughness: Math.max(0.35, wallRoughness - 0.14),
      metalness: 0.12,
    });

    this.backMat = new THREE.MeshStandardMaterial({
      color: style.backWallColor ?? style.wallColor,
      map: this.grainTex,
      roughness: wallRoughness,
      metalness: 0.08,
    });

    this.matSurroundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.matGrainTex,
      roughness: 0.86,
      metalness: 0.08,
    });

    this.ribMat = new THREE.MeshStandardMaterial({
      color: style.ribColor,
      roughness: style.ribRoughness ?? 0.42,
      metalness: style.ribMetalness ?? 0.65,
    });

    this.frontCollarMat = new THREE.MeshStandardMaterial({
      color: style.frontCollarColor ?? style.ribColor,
      roughness: 0.28,
      metalness: 0.82,
    });

    const unitPlane = new THREE.PlaneGeometry(1, 1);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(unitPlane, unitBox);

    this.leftWall = new THREE.Mesh(unitPlane, this.wallMat);
    this.leftWall.rotation.y = Math.PI / 2;
    this.leftWall.receiveShadow = true;

    this.rightWall = new THREE.Mesh(unitPlane, this.wallMat);
    this.rightWall.rotation.y = -Math.PI / 2;
    this.rightWall.receiveShadow = true;

    this.ceilingWall = new THREE.Mesh(unitPlane, this.wallMat);
    this.ceilingWall.rotation.x = Math.PI / 2;
    this.ceilingWall.receiveShadow = true;

    this.backWall = new THREE.Mesh(unitPlane, this.backMat);
    this.backWall.receiveShadow = true;

    this.group.add(this.leftWall, this.rightWall, this.ceilingWall, this.backWall);

    if (style.includeFloor !== false) {
      this.floorWall = new THREE.Mesh(unitPlane, this.floorMat);
      this.floorWall.rotation.x = -Math.PI / 2;
      this.floorWall.receiveShadow = true;
      this.group.add(this.floorWall);
    } else {
      this.floorWall = null;
    }

    // Stationary z = 0 matte passe-partout frame around the recessed opening
    this.matTop = new THREE.Mesh(unitPlane, this.matSurroundMat);
    this.matBottom = new THREE.Mesh(unitPlane, this.matSurroundMat);
    this.matLeft = new THREE.Mesh(unitPlane, this.matSurroundMat);
    this.matRight = new THREE.Mesh(unitPlane, this.matSurroundMat);
    for (const m of [this.matTop, this.matBottom, this.matLeft, this.matRight]) {
      m.receiveShadow = true;
      this.group.add(m);
    }

    // Recessed architectural ribs + crisp metallic z = 0 front aperture collar
    const baseThickness = style.ribThickness ?? 0.013;
    const totalFrames = Math.max(2, style.ribCount);

    for (let i = 0; i < totalFrames; i++) {
      const t = i / (totalFrames - 1);
      const isFront = i === 0;
      const z = isFront ? 0.0 : -0.04 - t * (this.depth - 0.08);
      const mat = isFront ? this.frontCollarMat : this.ribMat;
      const thick = isFront ? baseThickness * 1.45 : baseThickness;

      const top = new THREE.Mesh(unitBox, mat);
      const bottom =
        isFront || style.includeFloor !== false ? new THREE.Mesh(unitBox, mat) : null;
      const left = new THREE.Mesh(unitBox, mat);
      const right = new THREE.Mesh(unitBox, mat);

      top.receiveShadow = true;
      left.receiveShadow = true;
      right.receiveShadow = true;

      this.group.add(top, left, right);
      if (bottom) {
        bottom.receiveShadow = true;
        this.group.add(bottom);
      }
      this.ribs.push({ top, bottom, left, right, z, thickness: thick });
    }

    this.updateAspect(16 / 9);
  }

  getApertureHalfSize(aspect: number): { halfW: number; halfH: number } {
    const outerHalfW = Math.max(0.45, aspect);
    return {
      halfW: outerHalfW * this.apertureScaleX,
      halfH: this.apertureScaleY,
    };
  }

  updateAspect(aspect: number): void {
    const outerHalfW = Math.max(0.45, aspect);
    const halfW = outerHalfW * this.apertureScaleX;
    const halfH = this.apertureScaleY;
    const fullW = halfW * 2;
    const fullH = halfH * 2;
    const d = this.depth;
    const pad = 0.015;

    // Recessed interior chamber walls aligned cleanly to the inner aperture
    this.leftWall.scale.set(d + pad, fullH + pad, 1);
    this.leftWall.position.set(-halfW, 0, -d * 0.5);

    this.rightWall.scale.set(d + pad, fullH + pad, 1);
    this.rightWall.position.set(halfW, 0, -d * 0.5);

    this.ceilingWall.scale.set(fullW + pad, d + pad, 1);
    this.ceilingWall.position.set(0, halfH, -d * 0.5);

    if (this.floorWall) {
      this.floorWall.scale.set(fullW + pad, d + pad, 1);
      this.floorWall.position.set(0, -halfH, -d * 0.5);
    }

    this.backWall.scale.set(fullW + pad, fullH + pad, 1);
    this.backWall.position.set(0, 0, -d);

    // Oversized z = 0 matte surround panels (guaranteed to cover viewport at any head angle)
    const matZ = -0.002;
    const extraW = outerHalfW * 2.2;
    const extraH = 2.4;
    const totalMatW = (outerHalfW + extraW) * 2;
    const topStripH = 1.0 - halfH + extraH;
    const sideStripW = outerHalfW - halfW + extraW;

    this.matTop.scale.set(totalMatW, topStripH, 1);
    this.matTop.position.set(0, halfH + topStripH * 0.5, matZ);

    this.matBottom.scale.set(totalMatW, topStripH, 1);
    this.matBottom.position.set(0, -halfH - topStripH * 0.5, matZ);

    this.matLeft.scale.set(sideStripW, fullH + 0.004, 1);
    this.matLeft.position.set(-halfW - sideStripW * 0.5, 0, matZ);

    this.matRight.scale.set(sideStripW, fullH + 0.004, 1);
    this.matRight.position.set(halfW + sideStripW * 0.5, 0, matZ);

    // Update depth ribs + crisp z = 0 front aperture collar
    for (let i = 0; i < this.ribs.length; i++) {
      const rib = this.ribs[i];
      const th = rib.thickness;
      const depthBar = i === 0 ? th * 1.15 : th * 1.45;
      const offsetOut = i === 0 ? th * 0.45 : -th * 0.5;

      rib.top.scale.set(fullW + (i === 0 ? th * 1.9 : 0), th, depthBar);
      rib.top.position.set(0, halfH + offsetOut, rib.z);

      if (rib.bottom) {
        rib.bottom.scale.set(fullW + (i === 0 ? th * 1.9 : 0), th, depthBar);
        rib.bottom.position.set(0, -halfH - offsetOut, rib.z);
      }

      rib.left.scale.set(th, fullH + (i === 0 ? th * 1.9 : 0), depthBar);
      rib.left.position.set(-halfW - offsetOut, 0, rib.z);

      rib.right.scale.set(th, fullH + (i === 0 ? th * 1.9 : 0), depthBar);
      rib.right.position.set(halfW + offsetOut, 0, rib.z);
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.wallMat.dispose();
    this.floorMat.dispose();
    this.backMat.dispose();
    this.matSurroundMat.dispose();
    this.ribMat.dispose();
    this.frontCollarMat.dispose();
    this.grainTex.dispose();
    this.matGrainTex.dispose();
  }
}

/**
 * Optional z = 0 Screen-Plane Calibration Frame
 * Draws razor-thin optical registration brackets & axis ticks right at z = 0
 * around the screen glass and inner aperture so the viewer can visually verify
 * zero-parallax lock on the monitor surface.
 */
export class ReferencePlaneFrame {
  readonly group = new THREE.Group();
  private readonly lineSegments: THREE.LineSegments;
  private readonly material: THREE.LineBasicMaterial;

  constructor() {
    this.material = new THREE.LineBasicMaterial({
      color: 0xd6b882,
      transparent: true,
      opacity: 0.65,
      depthTest: true,
    });
    const geom = new THREE.BufferGeometry();
    this.lineSegments = new THREE.LineSegments(geom, this.material);
    this.group.add(this.lineSegments);
    this.group.visible = false;
    this.updateAspect(16 / 9);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  updateAspect(aspect: number): void {
    const hw = Math.max(0.45, aspect) * 0.965;
    const hh = 0.965;
    const ihw = Math.max(0.45, aspect) * 0.77;
    const ihh = 0.74;
    const c = 0.11;
    const z = 0.012; // Right on the z = 0 screen plane
    const pts: number[] = [];

    const seg = (x1: number, y1: number, x2: number, y2: number) => {
      pts.push(x1, y1, z, x2, y2, z);
    };

    // Outer display corner brackets
    seg(-hw, hh, -hw + c, hh);
    seg(-hw, hh, -hw, hh - c);
    seg(hw, hh, hw - c, hh);
    seg(hw, hh, hw, hh - c);
    seg(-hw, -hh, -hw + c, -hh);
    seg(-hw, -hh, -hw, -hh + c);
    seg(hw, -hh, hw - c, -hh);
    seg(hw, -hh, hw, -hh + c);

    // Inner aperture z = 0 reference rectangle & hairline ticks
    seg(-ihw, ihh, ihw, ihh);
    seg(-ihw, -ihh, ihw, -ihh);
    seg(-ihw, -ihh, -ihw, ihh);
    seg(ihw, -ihh, ihw, ihh);

    const tick = 0.032;
    for (let i = -3; i <= 3; i++) {
      const tx = (i / 4) * ihw;
      seg(tx, ihh, tx, ihh + tick);
      seg(tx, -ihh, tx, -ihh - tick);
    }
    for (let i = -2; i <= 2; i++) {
      const ty = (i / 3) * ihh;
      seg(-ihw, ty, -ihw - tick, ty);
      seg(ihw, ty, ihw + tick, ty);
    }

    // Center reticle
    const r = 0.045;
    seg(-r, 0, -r * 0.35, 0);
    seg(r * 0.35, 0, r, 0);
    seg(0, -r, 0, -r * 0.35);
    seg(0, r * 0.35, 0, r);

    const oldGeom = this.lineSegments.geometry;
    const newGeom = new THREE.BufferGeometry();
    newGeom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.lineSegments.geometry = newGeom;
    oldGeom.dispose();
  }

  dispose(): void {
    this.lineSegments.geometry.dispose();
    this.material.dispose();
  }
}
