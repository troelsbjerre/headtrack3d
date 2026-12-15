import * as THREE from 'three';
import type { HeadPoseCm, OpticsSettings } from './types';

/**
 * Generalized Off-Axis Perspective Projection Camera
 * Based on Kooima (2009) "Generalized Perspective Projection".
 *
 * The display screen acts as a fixed physical window in the z = 0 plane:
 *   x ∈ [-aspect, +aspect], y ∈ [-1, +1], z = 0.
 *
 * Objects at z = 0 stay locked pixel-for-pixel to the screen surface.
 * Objects at z < 0 recede behind the glass into a deep architectural chamber.
 * Objects at z > 0 float physically in front of the screen plane.
 */
export class OffAxisCamera {
  readonly camera: THREE.PerspectiveCamera;
  private aspect = 16 / 9;
  private readonly near = 0.08;
  private readonly far = 60.0;

  /** Current camera eye position in world units */
  readonly eyeWorld = new THREE.Vector3(0, 0, 3.9);

  constructor(aspect = 16 / 9) {
    this.aspect = Math.max(0.4, aspect);
    this.camera = new THREE.PerspectiveCamera(30, this.aspect, this.near, this.far);
    this.camera.matrixAutoUpdate = true;
    this.updateFromPose({ x: 0, y: 0, z: 55 }, {
      parallaxGain: 1.4,
      popOutScale: 1.0,
      smoothing: 0.45,
      screenHeightCm: 22,
      cameraOffsetYCm: 11,
      invertX: false,
      showReferencePlane: false,
      ambientDrift: true,
    });
  }

  setAspect(aspect: number): void {
    this.aspect = Math.max(0.4, aspect);
    this.camera.aspect = this.aspect;
  }

  getAspect(): number {
    return this.aspect;
  }

  /**
   * Computes asymmetric frustum bounds anchored to the screen window at z = 0
   * from the viewer's estimated physical head coordinates (in centimeters).
   */
  updateFromPose(poseCm: HeadPoseCm, settings: OpticsSettings): void {
    const worldPerCm = 2.0 / Math.max(10, settings.screenHeightCm);
    const gain = settings.parallaxGain;

    // Convert physical eye coordinates into screen-normalized world space
    const rawEx = poseCm.x * worldPerCm * gain;
    const rawEy = poseCm.y * worldPerCm * gain;
    // Calibrated virtual window distance (~3.55 at 55 cm) gives vivid counter-parallax
    // on objects projecting far out in front of z = 0 while keeping perspective distortion-free
    const rawEz = poseCm.z * worldPerCm * 0.71;

    const maxEx = this.aspect * 2.55;
    const maxEy = 2.25;
    const minSafeEz = Math.max(2.15, 1.38 * settings.popOutScale + 0.62);
    const ex = THREE.MathUtils.clamp(rawEx, -maxEx, maxEx);
    const ey = THREE.MathUtils.clamp(rawEy, -maxEy, maxEy);
    const ez = THREE.MathUtils.clamp(rawEz, minSafeEz, 10.5);

    this.eyeWorld.set(ex, ey, ez);

    // Camera stays parallel to the screen plane (looking down -Z, up = +Y)
    this.camera.position.set(ex, ey, ez);
    this.camera.quaternion.identity();
    this.camera.updateMatrixWorld();

    // Similar triangles projecting the z = 0 screen edges onto the near clipping plane
    const halfW = this.aspect;
    const halfH = 1.0;
    const nearOverEz = this.near / ez;

    const left = (-halfW - ex) * nearOverEz;
    const right = (halfW - ex) * nearOverEz;
    const bottom = (-halfH - ey) * nearOverEz;
    const top = (halfH - ey) * nearOverEz;

    this.camera.projectionMatrix.makePerspective(
      left,
      right,
      top,
      bottom,
      this.near,
      this.far,
    );
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
}
