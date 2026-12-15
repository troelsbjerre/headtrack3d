import type { HeadPoseCm, OpticsSettings } from '../core/types';

/**
 * Interactive Pointer, Touch & Ambient Drift Controller
 *
 * Keeps the off-axis holographic window alive and responsive immediately on load
 * and whenever webcam head tracking is inactive or unavailable.
 */
export class PointerFallback {
  private target: HeadPoseCm = { x: 0, y: 0, z: 54 };
  private current: HeadPoseCm = { x: 0, y: 0, z: 54 };
  private lastPointerInteractionMs = -10_000;
  private wheelZCm = 54;
  private boundTarget: HTMLElement;

  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;

  constructor(canvasElement: HTMLElement) {
    this.boundTarget = canvasElement;
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);

    window.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });
    this.boundTarget.addEventListener('wheel', this.onWheelBound, { passive: true });
  }

  recenter(): void {
    this.wheelZCm = 54;
    this.target = { x: 0, y: 0, z: 54 };
    this.lastPointerInteractionMs = performance.now();
  }

  update(nowMs: number, settings: OpticsSettings): HeadPoseCm {
    const idleMs = nowMs - this.lastPointerInteractionMs;

    if (settings.ambientDrift && idleMs > 2200) {
      const t = nowMs * 0.00058;
      // Organic slow figure-eight sweep showcasing full horizontal, vertical, and depth parallax
      const driftX = Math.sin(t) * 12.5 + Math.sin(t * 0.43) * 3.5;
      const driftY = Math.sin(t * 1.45 + 0.7) * 5.8;
      const driftZ = 54 + Math.cos(t * 0.72) * 5.5;
      this.target.x = driftX;
      this.target.y = driftY;
      this.target.z = driftZ;
    }

    // Critically damped silky interpolation
    const alpha = 1 - Math.exp(-0.0085 * 16.67 * (1.35 - settings.smoothing * 0.7));
    this.current.x += (this.target.x - this.current.x) * alpha;
    this.current.y += (this.target.y - this.current.y) * alpha;
    this.current.z += (this.target.z - this.current.z) * alpha;

    return this.current;
  }

  private handlePointerMove(event: PointerEvent): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const nx = (event.clientX / w) * 2 - 1; // [-1, +1]
    const ny = 1 - (event.clientY / h) * 2; // [+1 top, -1 bottom]

    this.target.x = nx * 21;
    this.target.y = ny * 13.5;
    this.target.z = this.wheelZCm;
    this.lastPointerInteractionMs = performance.now();
  }

  private handleWheel(event: WheelEvent): void {
    this.wheelZCm = Math.max(32, Math.min(84, this.wheelZCm + event.deltaY * 0.035));
    this.target.z = this.wheelZCm;
    this.lastPointerInteractionMs = performance.now();
  }

  dispose(): void {
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    this.boundTarget.removeEventListener('wheel', this.onWheelBound);
  }
}
