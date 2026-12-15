import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { FaceLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { OneEuroFilter3D } from '../core/OneEuroFilter';
import type { HeadPoseCm, OpticsSettings, TrackingState } from '../core/types';

export interface HeadTrackerCallbacks {
  onStateChange: (state: TrackingState, message?: string) => void;
}

const LEFT_IRIS_IDX = 468;
const RIGHT_IRIS_IDX = 473;
const LEFT_EYE_OUTER = 33;
const LEFT_EYE_INNER = 133;
const RIGHT_EYE_INNER = 362;
const RIGHT_EYE_OUTER = 263;

/** Average human inter-pupillary distance in centimeters */
const AVG_IPD_CM = 6.3;
/** Typical laptop/USB webcam horizontal FOV in radians (~62 deg) */
const WEBCAM_HFOV_RAD = (62 * Math.PI) / 180;
const PINHOLE_FX = 1.0 / (2.0 * Math.tan(WEBCAM_HFOV_RAD / 2.0));

export class HeadTracker {
  private video: HTMLVideoElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D | null;
  private callbacks: HeadTrackerCallbacks;

  private landmarker: FaceLandmarker | null = null;
  private stream: MediaStream | null = null;
  private active = false;
  private initializing = false;
  private pipVisible = false;

  private filter = new OneEuroFilter3D(1.5, 0.045, 1.0);
  private lastVideoTime = -1;
  private lastFaceSeenMs = 0;
  private lockedFrames = 0;
  private autoCentered = false;

  private neutralRawX = 0;
  private neutralRawY = 0;
  private lastRawX = 0;
  private lastRawY = 0;
  private lastCameraOffsetYCm = 11;

  private currentPose: HeadPoseCm = { x: 0, y: 0, z: 55 };
  private faceDetected = false;
  private fps = 0;
  private fpsCounter = 0;
  private fpsWindowStart = performance.now();

  constructor(
    video: HTMLVideoElement,
    overlayCanvas: HTMLCanvasElement,
    callbacks: HeadTrackerCallbacks,
  ) {
    this.video = video;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.callbacks = callbacks;
  }

  isActive(): boolean {
    return this.active;
  }

  isInitializing(): boolean {
    return this.initializing;
  }

  isFaceDetected(): boolean {
    return this.active && this.faceDetected;
  }

  getFps(): number {
    return this.fps;
  }

  getPoseCm(): HeadPoseCm {
    return this.currentPose;
  }

  setPipVisible(visible: boolean): void {
    this.pipVisible = visible;
    if (!visible && this.overlayCtx) {
      this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }
  }

  applySettings(settings: OpticsSettings): void {
    this.filter.setSmoothing(settings.smoothing);
  }

  /**
   * Captures the viewer's current comfortable seated posture as the optical zero (0, 0).
   */
  recenter(settings: OpticsSettings): void {
    this.neutralRawX = this.lastRawX;
    this.neutralRawY = this.lastRawY;
    this.lastCameraOffsetYCm = settings.cameraOffsetYCm;
    this.autoCentered = true;
    this.filter.reset();
  }

  async start(settings: OpticsSettings): Promise<boolean> {
    if (this.active || this.initializing) return this.active;
    this.initializing = true;
    this.callbacks.onStateChange('initializing', 'Starting webcam & vision model…');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API unavailable in this browser context.');
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, min: 15 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.video.srcObject = this.stream;
      await this.waitForVideoReady();

      if (!this.landmarker) {
        this.callbacks.onStateChange('initializing', 'Loading on-device face landmarker…');
        this.landmarker = await this.createLandmarker();
      }

      this.applySettings(settings);
      this.filter.reset();
      this.lastVideoTime = -1;
      this.lockedFrames = 0;
      this.autoCentered = false;
      this.lastCameraOffsetYCm = settings.cameraOffsetYCm;
      this.faceDetected = false;
      this.active = true;
      this.initializing = false;
      this.fpsCounter = 0;
      this.fpsWindowStart = performance.now();

      this.callbacks.onStateChange('searching', 'Looking for face…');
      return true;
    } catch (err) {
      this.stopStreamOnly();
      this.initializing = false;
      this.active = false;
      const reason = this.formatErrorMessage(err);
      this.callbacks.onStateChange('error', reason);
      return false;
    }
  }

  stop(): void {
    this.active = false;
    this.initializing = false;
    this.faceDetected = false;
    this.fps = 0;
    this.stopStreamOnly();
    if (this.overlayCtx) {
      this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }
    this.callbacks.onStateChange('pointer', 'Pointer Preview');
  }

  dispose(): void {
    this.stop();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
  }

  /**
   * Called each animation frame. Runs FaceLandmarker only when a fresh video
   * frame has arrived, returning the latest filtered 3D eye coordinates in cm.
   */
  update(nowMs: number, settings: OpticsSettings): HeadPoseCm | null {
    if (!this.active || !this.landmarker || this.video.readyState < 2) {
      return null;
    }

    const videoTime = this.video.currentTime;
    if (videoTime !== this.lastVideoTime && this.video.videoWidth > 0) {
      this.lastVideoTime = videoTime;

      // Measure detector FPS
      this.fpsCounter += 1;
      const elapsed = nowMs - this.fpsWindowStart;
      if (elapsed >= 600) {
        this.fps = Math.round((this.fpsCounter * 1000) / elapsed);
        this.fpsCounter = 0;
        this.fpsWindowStart = nowMs;
      }

      let result: FaceLandmarkerResult | null = null;
      try {
        result = this.landmarker.detectForVideo(this.video, nowMs);
      } catch {
        return this.currentPose;
      }

      const landmarks = result?.faceLandmarks?.[0];
      if (landmarks && landmarks.length > RIGHT_EYE_OUTER) {
        const aspect = this.video.videoWidth / Math.max(1, this.video.videoHeight);
        const { leftEye, rightEye } = this.extractEyeCenters(landmarks);
        const midU = (leftEye.x + rightEye.x) * 0.5;
        const midV = (leftEye.y + rightEye.y) * 0.5;

        // Estimate Z distance in centimeters by fusing MediaPipe's metric
        // facial transformation matrix with pinhole IPD geometry.
        const zPinhole = this.estimateDepthFromIPD(leftEye, rightEye, aspect);
        const zMatrix = this.extractMatrixDepthCm(result);
        const zCmRaw = zMatrix !== null ? zMatrix * 0.72 + zPinhole * 0.28 : zPinhole;
        const zCm = Math.max(24, Math.min(135, zCmRaw));

        // Project cyclopean eye midpoint into physical centimeters via webcam pinhole model.
        // Moving right in front of the camera moves the face left in the unmirrored video frame (midU < 0.5).
        const fy = PINHOLE_FX * aspect;
        const xSign = settings.invertX ? -1 : 1;
        const rawX = xSign * (0.5 - midU) * (zCm / PINHOLE_FX);
        const rawY = (0.5 - midV) * (zCm / fy);

        this.lastRawX = rawX;
        this.lastRawY = rawY;
        this.lastFaceSeenMs = nowMs;
        this.lockedFrames += 1;

        // Gently auto-zero resting posture after initial lock settles (~6 frames)
        if (!this.autoCentered && this.lockedFrames >= 6) {
          this.neutralRawX = rawX;
          this.neutralRawY = rawY;
          this.lastCameraOffsetYCm = settings.cameraOffsetYCm;
          this.autoCentered = true;
        }

        const offsetDeltaY = settings.cameraOffsetYCm - this.lastCameraOffsetYCm;
        const calX = rawX - this.neutralRawX;
        const calY = rawY - this.neutralRawY + offsetDeltaY;

        const filtered = this.filter.filter(calX, calY, zCm, nowMs * 0.001);
        this.currentPose = {
          x: filtered.x,
          y: filtered.y,
          z: filtered.z,
        };

        if (!this.faceDetected) {
          this.faceDetected = true;
          this.callbacks.onStateChange('locked', 'Head Locked');
        }

        if (this.pipVisible) {
          this.drawTrackingOverlay(leftEye, rightEye, midU, midV, true);
        }
      } else {
        // Face temporarily out of frame: hold briefly, then glide smoothly back to neutral
        const lostDuration = nowMs - this.lastFaceSeenMs;
        if (lostDuration > 550) {
          if (this.faceDetected) {
            this.faceDetected = false;
            this.callbacks.onStateChange('searching', 'Searching for face…');
          }
          const glide = 0.04;
          this.currentPose = {
            x: this.currentPose.x * (1 - glide),
            y: this.currentPose.y * (1 - glide),
            z: this.currentPose.z + (56 - this.currentPose.z) * glide,
          };
        }
        if (this.pipVisible) {
          this.drawTrackingOverlay(null, null, 0.5, 0.5, false);
        }
      }
    }

    return this.currentPose;
  }

  private async createLandmarker(): Promise<FaceLandmarker> {
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
    const baseOptions = {
      modelAssetPath: '/mediapipe/face_landmarker.task',
    };

    try {
      return await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
        outputFaceBlendshapes: false,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      // Fallback transparently to CPU WASM delegate on GPUs without WebGL delegate support
      return await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
        outputFaceBlendshapes: false,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }
  }

  private waitForVideoReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        this.video
          .play()
          .then(() => resolve())
          .catch(reject);
      };
      const onError = () => {
        cleanup();
        reject(new Error('Unable to read frames from webcam stream.'));
      };
      const cleanup = () => {
        this.video.removeEventListener('loadedmetadata', onLoaded);
        this.video.removeEventListener('error', onError);
      };
      this.video.addEventListener('loadedmetadata', onLoaded);
      this.video.addEventListener('error', onError);
    });
  }

  private extractEyeCenters(landmarks: NormalizedLandmark[]): {
    leftEye: NormalizedLandmark;
    rightEye: NormalizedLandmark;
  } {
    if (landmarks.length > RIGHT_IRIS_IDX) {
      return {
        leftEye: landmarks[LEFT_IRIS_IDX],
        rightEye: landmarks[RIGHT_IRIS_IDX],
      };
    }

    const lo = landmarks[LEFT_EYE_OUTER];
    const li = landmarks[LEFT_EYE_INNER];
    const ri = landmarks[RIGHT_EYE_INNER];
    const ro = landmarks[RIGHT_EYE_OUTER];

    return {
      leftEye: {
        x: (lo.x + li.x) * 0.5,
        y: (lo.y + li.y) * 0.5,
        z: (lo.z + li.z) * 0.5,
        visibility: 1,
      },
      rightEye: {
        x: (ri.x + ro.x) * 0.5,
        y: (ri.y + ro.y) * 0.5,
        z: (ri.z + ro.z) * 0.5,
        visibility: 1,
      },
    };
  }

  private estimateDepthFromIPD(
    leftEye: NormalizedLandmark,
    rightEye: NormalizedLandmark,
    aspect: number,
  ): number {
    const dx = rightEye.x - leftEye.x;
    const dy = (rightEye.y - leftEye.y) / aspect;
    // Include normalized 3D z-difference so turning the head left/right doesn't falsely push Z back
    const dz = (rightEye.z - leftEye.z) * 0.85;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.015) return 60;
    return (AVG_IPD_CM * PINHOLE_FX) / dist;
  }

  private extractMatrixDepthCm(result: FaceLandmarkerResult): number | null {
    const mat = result.facialTransformationMatrixes?.[0];
    if (!mat || mat.data.length < 16) return null;
    // Column-major 4x4 transformation matrix; translation Z is index 14 (negative in front of camera)
    const tz = Math.abs(mat.data[14]);
    if (!Number.isFinite(tz) || tz < 16 || tz > 210) return null;
    return tz;
  }

  private drawTrackingOverlay(
    leftEye: NormalizedLandmark | null,
    rightEye: NormalizedLandmark | null,
    midU: number,
    midV: number,
    locked: boolean,
  ): void {
    const ctx = this.overlayCtx;
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.overlayCanvas.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (this.overlayCanvas.width !== targetW || this.overlayCanvas.height !== targetH) {
      this.overlayCanvas.width = targetW;
      this.overlayCanvas.height = targetH;
    }

    ctx.clearRect(0, 0, targetW, targetH);

    // Subtle optical center calibration ticks
    const cx = targetW * 0.5;
    const cy = targetH * 0.5;
    ctx.strokeStyle = 'rgba(242, 239, 233, 0.22)';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(cx - 8 * dpr, cy);
    ctx.lineTo(cx + 8 * dpr, cy);
    ctx.moveTo(cx, cy - 8 * dpr);
    ctx.lineTo(cx, cy + 8 * dpr);
    ctx.stroke();

    if (!locked || !leftEye || !rightEye) return;

    // Video preview is horizontally mirrored via CSS scaleX(-1), so mirror X here too
    const lx = (1 - leftEye.x) * targetW;
    const ly = leftEye.y * targetH;
    const rx = (1 - rightEye.x) * targetW;
    const ry = rightEye.y * targetH;
    const mx = (1 - midU) * targetW;
    const my = midV * targetH;

    // Inter-pupillary baseline segment
    ctx.strokeStyle = 'rgba(94, 209, 165, 0.65)';
    ctx.lineWidth = 1.25 * dpr;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    // Iris lock rings
    for (const [ex, ey] of [
      [lx, ly],
      [rx, ry],
    ]) {
      ctx.beginPath();
      ctx.arc(ex, ey, 4.2 * dpr, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(94, 209, 165, 0.92)';
      ctx.lineWidth = 1.3 * dpr;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey, 1.4 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#F2EFE9';
      ctx.fill();
    }

    // Cyclopean eye midpoint diamond
    const r = 4.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(mx, my - r);
    ctx.lineTo(mx + r, my);
    ctx.lineTo(mx, my + r);
    ctx.lineTo(mx - r, my);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(214, 184, 130, 0.95)';
    ctx.lineWidth = 1.3 * dpr;
    ctx.stroke();
  }

  private stopStreamOnly(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  private formatErrorMessage(err: unknown): string {
    if (err instanceof DOMException) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        return 'Camera permission was declined. Allow camera access in browser settings or continue in pointer mode.';
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        return 'No webcam was detected on this device. Continuing in interactive pointer preview mode.';
      }
      if (err.name === 'NotReadableError') {
        return 'Webcam is currently in use by another application.';
      }
    }
    return err instanceof Error
      ? err.message
      : 'Unable to start webcam head tracking. Continuing in pointer preview mode.';
  }
}
