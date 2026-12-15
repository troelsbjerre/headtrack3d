import {
  DEFAULT_OPTICS_SETTINGS,
  EXHIBITS,
  type ExhibitId,
  type OpticsSettings,
  type TrackingTelemetry,
} from '../core/types';

export interface StudioHUDCallbacks {
  onSelectExhibit: (id: ExhibitId) => void;
  onToggleCamera: () => void;
  onEnableCamera: () => void;
  onRecenter: () => void;
  onPipVisibilityChange: (visible: boolean) => void;
  onSettingsChange: (next: OpticsSettings) => void;
}

function requireEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

export class StudioHUD {
  private readonly callbacks: StudioHUDCallbacks;
  private settings: OpticsSettings;
  private pipVisible = false;
  private opticsOpen = false;
  private zenMode = false;
  private lastTelemetryDrawMs = 0;

  // DOM References
  private readonly viewportShell = requireEl<HTMLElement>('viewport-shell');
  private readonly exhibitActiveTitle = requireEl<HTMLElement>('exhibit-active-title');
  private readonly statusDot = requireEl<HTMLElement>('tracking-status-dot');
  private readonly statusText = requireEl<HTMLElement>('tracking-status-text');
  private readonly telemetryReadout = requireEl<HTMLElement>('telemetry-readout');

  private readonly btnRecenter = requireEl<HTMLButtonElement>('btn-recenter');
  private readonly btnPipToggle = requireEl<HTMLButtonElement>('btn-pip-toggle');
  private readonly btnOpticsToggle = requireEl<HTMLButtonElement>('btn-optics-toggle');
  private readonly btnZenToggle = requireEl<HTMLButtonElement>('btn-zen-toggle');
  private readonly btnZenExit = requireEl<HTMLButtonElement>('btn-zen-exit');

  private readonly pipMonitor = requireEl<HTMLElement>('pip-monitor');
  private readonly pipOfflineState = requireEl<HTMLElement>('pip-offline-state');
  private readonly pipFpsReadout = requireEl<HTMLElement>('pip-fps-readout');
  private readonly pipPoseReadout = requireEl<HTMLElement>('pip-pose-readout');

  private readonly opticsDrawer = requireEl<HTMLElement>('optics-drawer');
  private readonly btnOpticsClose = requireEl<HTMLButtonElement>('btn-optics-close');
  private readonly btnResetOptics = requireEl<HTMLButtonElement>('btn-reset-optics');

  private readonly sliderParallax = requireEl<HTMLInputElement>('slider-parallax');
  private readonly valParallax = requireEl<HTMLOutputElement>('val-parallax');
  private readonly sliderPopOut = requireEl<HTMLInputElement>('slider-popout');
  private readonly valPopOut = requireEl<HTMLOutputElement>('val-popout');
  private readonly sliderSmoothing = requireEl<HTMLInputElement>('slider-smoothing');
  private readonly valSmoothing = requireEl<HTMLOutputElement>('val-smoothing');
  private readonly sliderScreenSize = requireEl<HTMLInputElement>('slider-screen-size');
  private readonly valScreenSize = requireEl<HTMLOutputElement>('val-screen-size');
  private readonly sliderCameraOffset = requireEl<HTMLInputElement>('slider-camera-offset');
  private readonly valCameraOffset = requireEl<HTMLOutputElement>('val-camera-offset');

  private readonly toggleReferencePlane = requireEl<HTMLInputElement>('toggle-reference-plane');
  private readonly toggleInvertX = requireEl<HTMLInputElement>('toggle-invert-x');
  private readonly toggleAmbientDrift = requireEl<HTMLInputElement>('toggle-ambient-drift');

  private readonly promptCard = requireEl<HTMLElement>('camera-prompt-card');
  private readonly btnEnableCamera = requireEl<HTMLButtonElement>('btn-enable-camera');
  private readonly btnDismissPrompt = requireEl<HTMLButtonElement>('btn-dismiss-prompt');

  private readonly errorToast = requireEl<HTMLElement>('camera-error-toast');
  private readonly errorMessage = requireEl<HTMLElement>('camera-error-message');
  private readonly btnDismissError = requireEl<HTMLButtonElement>('btn-dismiss-error');

  private readonly btnCameraDock = requireEl<HTMLButtonElement>('btn-camera-dock');
  private readonly cameraDockLabel = requireEl<HTMLElement>('camera-dock-label');
  private readonly exhibitTabs: HTMLButtonElement[];

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(initialSettings: OpticsSettings, callbacks: StudioHUDCallbacks) {
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.exhibitTabs = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.exhibit-tab[data-exhibit]'),
    );

    this.syncControlsFromSettings();
    this.bindEvents();

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  hidePrompt(): void {
    this.promptCard.classList.add('is-hidden');
  }

  setPromptBusy(busy: boolean): void {
    this.btnEnableCamera.disabled = busy;
    const span = this.btnEnableCamera.querySelector('span');
    if (span) {
      span.textContent = busy ? 'Initializing Vision…' : 'Enable Head Tracking';
    }
  }

  showError(message: string): void {
    this.errorMessage.textContent = message;
    this.errorToast.classList.remove('is-hidden');
  }

  hideError(): void {
    this.errorToast.classList.add('is-hidden');
  }

  setActiveExhibit(id: ExhibitId): void {
    const meta = EXHIBITS.find((e) => e.id === id);
    if (meta) {
      this.exhibitActiveTitle.textContent = meta.name;
    }

    for (const tab of this.exhibitTabs) {
      const isSelected = tab.dataset.exhibit === id;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    }
  }

  setPipVisible(visible: boolean): void {
    this.pipVisible = visible;
    this.pipMonitor.classList.toggle('is-hidden', !visible);
    this.btnPipToggle.setAttribute('aria-pressed', String(visible));
    if (visible && this.opticsOpen) {
      this.setOpticsOpen(false);
    }
    this.callbacks.onPipVisibilityChange(visible);
  }

  setOpticsOpen(open: boolean): void {
    this.opticsOpen = open;
    this.opticsDrawer.classList.toggle('is-hidden', !open);
    this.btnOpticsToggle.setAttribute('aria-expanded', String(open));
    if (open && this.pipVisible) {
      this.setPipVisible(false);
    }
  }

  setZenMode(enabled: boolean): void {
    this.zenMode = enabled;
    this.viewportShell.classList.toggle('is-zen', enabled);
    this.btnZenExit.classList.toggle('is-hidden', !enabled);
    if (enabled) {
      this.setOpticsOpen(false);
    }
  }

  updateTelemetry(telemetry: TrackingTelemetry, nowMs: number, cameraActive: boolean): void {
    // Immediate state updates when tracking mode changes
    this.statusDot.className = `status-dot status-dot--${telemetry.state}`;

    switch (telemetry.state) {
      case 'locked':
        this.statusText.textContent = 'Head Locked';
        break;
      case 'searching':
        this.statusText.textContent = 'Searching for Face…';
        break;
      case 'initializing':
        this.statusText.textContent = telemetry.message || 'Initializing Vision…';
        break;
      case 'error':
        this.statusText.textContent = 'Pointer Preview';
        break;
      case 'pointer':
      default:
        this.statusText.textContent = 'Pointer Preview';
        break;
    }

    this.btnCameraDock.classList.toggle('is-tracking', cameraActive);
    this.cameraDockLabel.textContent =
      telemetry.state === 'initializing'
        ? 'Starting…'
        : cameraActive
          ? 'Stop Tracking'
          : 'Start Tracking';

    this.pipOfflineState.classList.toggle('is-hidden', cameraActive);

    // Throttle numeric telemetry text updates to ~12 Hz so DOM layout never contends with WebGL
    if (nowMs - this.lastTelemetryDrawMs < 82) return;
    this.lastTelemetryDrawMs = nowMs;

    const { x, y, z } = telemetry.poseCm;
    const fmt = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}`;
    this.telemetryReadout.textContent = `X ${fmt(x)} · Y ${fmt(y)} · Z ${Math.round(z)} cm`;

    if (this.pipVisible) {
      this.pipFpsReadout.textContent = cameraActive ? `${telemetry.fps} fps` : 'Standby';
      this.pipPoseReadout.textContent = telemetry.faceDetected
        ? `Z ${Math.round(z)} cm · Locked`
        : cameraActive
          ? 'Align face in view'
          : 'Camera off';
    }
  }

  private bindEvents(): void {
    for (const tab of this.exhibitTabs) {
      tab.addEventListener('click', () => {
        const id = tab.dataset.exhibit as ExhibitId | undefined;
        if (id) {
          this.setActiveExhibit(id);
          this.callbacks.onSelectExhibit(id);
        }
      });
    }

    this.btnEnableCamera.addEventListener('click', () => {
      this.hideError();
      this.callbacks.onEnableCamera();
    });

    this.btnDismissPrompt.addEventListener('click', () => {
      this.hidePrompt();
    });

    this.btnCameraDock.addEventListener('click', () => {
      this.hideError();
      this.callbacks.onToggleCamera();
    });

    this.btnDismissError.addEventListener('click', () => {
      this.hideError();
    });

    this.btnRecenter.addEventListener('click', () => {
      this.callbacks.onRecenter();
      this.flashRecenter();
    });

    this.btnPipToggle.addEventListener('click', () => {
      this.setPipVisible(!this.pipVisible);
    });

    this.btnOpticsToggle.addEventListener('click', () => {
      this.setOpticsOpen(!this.opticsOpen);
    });

    this.btnOpticsClose.addEventListener('click', () => {
      this.setOpticsOpen(false);
    });

    this.btnZenToggle.addEventListener('click', () => {
      this.setZenMode(true);
    });

    this.btnZenExit.addEventListener('click', () => {
      this.setZenMode(false);
    });

    // Calibration Sliders & Toggles
    this.sliderParallax.addEventListener('input', () => {
      this.updateSettings({ parallaxGain: parseFloat(this.sliderParallax.value) });
    });

    this.sliderPopOut.addEventListener('input', () => {
      this.updateSettings({ popOutScale: parseFloat(this.sliderPopOut.value) });
    });

    this.sliderSmoothing.addEventListener('input', () => {
      this.updateSettings({ smoothing: parseFloat(this.sliderSmoothing.value) });
    });

    this.sliderScreenSize.addEventListener('input', () => {
      this.updateSettings({ screenHeightCm: parseFloat(this.sliderScreenSize.value) });
    });

    this.sliderCameraOffset.addEventListener('input', () => {
      this.updateSettings({ cameraOffsetYCm: parseFloat(this.sliderCameraOffset.value) });
    });

    this.toggleReferencePlane.addEventListener('change', () => {
      this.updateSettings({ showReferencePlane: this.toggleReferencePlane.checked });
    });

    this.toggleInvertX.addEventListener('change', () => {
      this.updateSettings({ invertX: this.toggleInvertX.checked });
    });

    this.toggleAmbientDrift.addEventListener('change', () => {
      this.updateSettings({ ambientDrift: this.toggleAmbientDrift.checked });
    });

    this.btnResetOptics.addEventListener('click', () => {
      this.settings = { ...DEFAULT_OPTICS_SETTINGS };
      this.syncControlsFromSettings();
      this.callbacks.onSettingsChange({ ...this.settings });
    });
  }

  private updateSettings(patch: Partial<OpticsSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.syncControlsFromSettings();
    this.callbacks.onSettingsChange({ ...this.settings });
  }

  private syncControlsFromSettings(): void {
    this.sliderParallax.value = String(this.settings.parallaxGain);
    this.valParallax.textContent = `${this.settings.parallaxGain.toFixed(2)}×`;

    this.sliderPopOut.value = String(this.settings.popOutScale);
    this.valPopOut.textContent = `${this.settings.popOutScale.toFixed(2)}×`;

    this.sliderSmoothing.value = String(this.settings.smoothing);
    this.valSmoothing.textContent = this.formatSmoothingLabel(this.settings.smoothing);

    this.sliderScreenSize.value = String(this.settings.screenHeightCm);
    this.valScreenSize.textContent = `${Math.round(this.settings.screenHeightCm)} cm`;

    this.sliderCameraOffset.value = String(this.settings.cameraOffsetYCm);
    const off = Math.round(this.settings.cameraOffsetYCm);
    this.valCameraOffset.textContent = `${off >= 0 ? '+' : ''}${off} cm`;

    this.toggleReferencePlane.checked = this.settings.showReferencePlane;
    this.toggleInvertX.checked = this.settings.invertX;
    this.toggleAmbientDrift.checked = this.settings.ambientDrift;
  }

  private formatSmoothingLabel(value: number): string {
    if (value <= 0.2) return 'Ultra Crisp';
    if (value <= 0.42) return 'Responsive';
    if (value <= 0.68) return 'Balanced';
    return 'Silky Steady';
  }

  private flashRecenter(): void {
    const label = this.btnRecenter.querySelector('.btn-label');
    if (!label) return;
    const prev = label.textContent;
    label.textContent = 'Centered';
    window.setTimeout(() => {
      label.textContent = prev || 'Recenter';
    }, 900);
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
      return;
    }

    if (event.code === 'Space') {
      event.preventDefault();
      this.callbacks.onRecenter();
      this.flashRecenter();
      return;
    }

    const key = event.key.toLowerCase();
    if (key === 'h') {
      this.setZenMode(!this.zenMode);
    } else if (key === 'escape') {
      if (this.zenMode) this.setZenMode(false);
      else if (this.opticsOpen) this.setOpticsOpen(false);
    } else if (key === 'c') {
      this.setPipVisible(!this.pipVisible);
    } else if (key === 'o') {
      this.setOpticsOpen(!this.opticsOpen);
    } else if (key === '1') {
      this.setActiveExhibit('prism');
      this.callbacks.onSelectExhibit('prism');
    } else if (key === '2') {
      this.setActiveExhibit('chamber');
      this.callbacks.onSelectExhibit('chamber');
    } else if (key === '3') {
      this.setActiveExhibit('foil');
      this.callbacks.onSelectExhibit('foil');
    } else if (key === '4') {
      this.setActiveExhibit('monolith');
      this.callbacks.onSelectExhibit('monolith');
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
  }
}
