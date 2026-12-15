import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OffAxisCamera } from '../core/OffAxisCamera';
import type { ExhibitId, HeadPoseCm, OpticsSettings } from '../core/types';
import type { HologramExhibit } from '../scenes/types';
import { ReferencePlaneFrame } from '../scenes/shared/VitrineChamber';
import { PrismRelicExhibit } from '../scenes/PrismRelicExhibit';
import { DepthChamberExhibit } from '../scenes/DepthChamberExhibit';
import { DiffractionFoilExhibit } from '../scenes/DiffractionFoilExhibit';
import { SunlitMonolithExhibit } from '../scenes/SunlitMonolithExhibit';

export class HologramEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly offAxisCamera: OffAxisCamera;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private readonly referencePlane: ReferencePlaneFrame;

  private readonly exhibitCache = new Map<ExhibitId, HologramExhibit>();
  private activeExhibit: HologramExhibit | null = null;
  private aspect = 16 / 9;

  private readonly onResizeBound: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Studio IBL environment map for crisp metallic brass, silver, and refractive glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.65;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(1, canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, canvas.clientHeight || window.innerHeight);
    this.aspect = width / height;
    this.offAxisCamera = new OffAxisCamera(this.aspect);

    this.referencePlane = new ReferencePlaneFrame();
    this.scene.add(this.referencePlane.group);

    this.handleResize();
    this.setExhibit('prism');

    this.onResizeBound = this.handleResize.bind(this);
    window.addEventListener('resize', this.onResizeBound);
  }

  getActiveExhibitId(): ExhibitId {
    return this.activeExhibit?.id ?? 'prism';
  }

  setExhibit(id: ExhibitId): void {
    if (this.activeExhibit?.id === id) return;

    if (this.activeExhibit) {
      this.activeExhibit.root.visible = false;
    }

    let next = this.exhibitCache.get(id);
    if (!next) {
      next = this.createExhibit(id);
      this.exhibitCache.set(id, next);
      this.scene.add(next.root);
    }

    next.root.visible = true;
    next.onResize(this.aspect);
    this.scene.background = next.backgroundColor;
    this.renderer.toneMappingExposure = next.exposure;
    this.activeExhibit = next;
  }

  setReferencePlaneVisible(visible: boolean): void {
    this.referencePlane.setVisible(visible);
  }

  renderFrame(
    timeSec: number,
    dtSec: number,
    poseCm: HeadPoseCm,
    settings: OpticsSettings,
  ): void {
    this.offAxisCamera.updateFromPose(poseCm, settings);
    this.referencePlane.setVisible(settings.showReferencePlane);

    if (this.activeExhibit) {
      this.activeExhibit.update(
        timeSec,
        dtSec,
        this.offAxisCamera.eyeWorld,
        settings.popOutScale,
      );
    }

    this.renderer.render(this.scene, this.offAxisCamera.camera);
  }

  handleResize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    this.aspect = width / height;
    this.offAxisCamera.setAspect(this.aspect);
    this.referencePlane.updateAspect(this.aspect);

    if (this.activeExhibit) {
      this.activeExhibit.onResize(this.aspect);
    }
  }

  private createExhibit(id: ExhibitId): HologramExhibit {
    switch (id) {
      case 'prism':
        return new PrismRelicExhibit();
      case 'chamber':
        return new DepthChamberExhibit();
      case 'foil':
        return new DiffractionFoilExhibit();
      case 'monolith':
        return new SunlitMonolithExhibit();
    }
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResizeBound);
    for (const exhibit of this.exhibitCache.values()) {
      this.scene.remove(exhibit.root);
      exhibit.dispose();
    }
    this.exhibitCache.clear();
    this.referencePlane.dispose();
    this.envTarget.dispose();
    this.renderer.dispose();
    // Avoid unused warning on canvas reference
    void this.canvas;
  }
}
