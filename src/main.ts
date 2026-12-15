import './style.css';
import {
  DEFAULT_OPTICS_SETTINGS,
  type HeadPoseCm,
  type OpticsSettings,
  type TrackingState,
} from './core/types';
import { HologramEngine } from './engine/HologramEngine';
import { HeadTracker } from './tracking/HeadTracker';
import { PointerFallback } from './tracking/PointerFallback';
import { StudioHUD } from './ui/StudioHUD';

function bootstrap(): void {
  const canvas = document.getElementById('hologram-canvas') as HTMLCanvasElement | null;
  const video = document.getElementById('webcam-video') as HTMLVideoElement | null;
  const overlayCanvas = document.getElementById(
    'tracking-overlay-canvas',
  ) as HTMLCanvasElement | null;

  if (!canvas || !video || !overlayCanvas) {
    throw new Error('Required holographic canvas or webcam elements are missing.');
  }

  let settings: OpticsSettings = { ...DEFAULT_OPTICS_SETTINGS };
  let trackingState: TrackingState = 'pointer';
  let statusMessage: string | undefined;

  const engine = new HologramEngine(canvas);
  const pointerFallback = new PointerFallback(canvas);

  const headTracker = new HeadTracker(video, overlayCanvas, {
    onStateChange: (nextState, message) => {
      trackingState = nextState;
      statusMessage = message;
      hud.setPromptBusy(nextState === 'initializing');

      if (nextState === 'locked' || nextState === 'searching') {
        hud.hidePrompt();
      } else if (nextState === 'error' && message) {
        hud.showError(message);
      }
    },
  });

  const startWebcamTracking = async (): Promise<void> => {
    hud.setPromptBusy(true);
    const ok = await headTracker.start(settings);
    hud.setPromptBusy(false);
    if (ok) {
      hud.hidePrompt();
      // Reveal the PiP monitor automatically the first time tracking starts
      // so the user immediately sees their iris lock and optical crosshair
      hud.setPipVisible(true);
    }
  };

  const hud = new StudioHUD(settings, {
    onSelectExhibit: (id) => {
      engine.setExhibit(id);
    },
    onEnableCamera: () => {
      void startWebcamTracking();
    },
    onToggleCamera: () => {
      if (headTracker.isActive() || headTracker.isInitializing()) {
        headTracker.stop();
        hud.setPipVisible(false);
      } else {
        void startWebcamTracking();
      }
    },
    onRecenter: () => {
      if (headTracker.isActive()) {
        headTracker.recenter(settings);
      } else {
        pointerFallback.recenter();
      }
    },
    onPipVisibilityChange: (visible) => {
      headTracker.setPipVisible(visible);
    },
    onSettingsChange: (next) => {
      settings = next;
      headTracker.applySettings(settings);
      engine.setReferencePlaneVisible(settings.showReferencePlane);
    },
  });

  // If the user has already granted camera permission previously, engage automatically
  if (navigator.permissions && typeof navigator.permissions.query === 'function') {
    navigator.permissions
      .query({ name: 'camera' as PermissionName })
      .then((perm) => {
        if (perm.state === 'granted') {
          void startWebcamTracking();
        }
      })
      .catch(() => {
        // Browsers like Safari may not support camera permission query; keep clean prompt
      });
  }

  // Smooth continuous 60+ fps optical render loop
  let lastFrameMs = performance.now();
  const startMs = lastFrameMs;
  let rafId = 0;

  const tick = (nowMs: number) => {
    rafId = window.requestAnimationFrame(tick);

    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) * 0.001));
    lastFrameMs = nowMs;
    const elapsedSec = (nowMs - startMs) * 0.001;

    let poseCm: HeadPoseCm;
    if (headTracker.isActive()) {
      const tracked = headTracker.update(nowMs, settings);
      // If webcam is active and actively tracking a face, use true head pose;
      // while searching without a face in frame, keep pointer preview responsive.
      poseCm =
        headTracker.isFaceDetected() && tracked
          ? tracked
          : pointerFallback.update(nowMs, settings);
    } else {
      poseCm = pointerFallback.update(nowMs, settings);
    }

    engine.renderFrame(elapsedSec, dtSec, poseCm, settings);

    hud.updateTelemetry(
      {
        state: trackingState,
        poseCm,
        fps: headTracker.getFps(),
        faceDetected: headTracker.isFaceDetected(),
        message: statusMessage,
      },
      nowMs,
      headTracker.isActive(),
    );
  };

  rafId = window.requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    headTracker.dispose();
    pointerFallback.dispose();
    hud.dispose();
    engine.dispose();
  });
}

bootstrap();
