export type ExhibitId = 'prism' | 'chamber' | 'foil' | 'monolith';

export type TrackingState =
  | 'pointer'
  | 'initializing'
  | 'searching'
  | 'locked'
  | 'error';

export interface HeadPoseCm {
  /** Horizontal offset from display center in centimeters (+X = viewer's right) */
  x: number;
  /** Vertical offset from display center in centimeters (+Y = viewer's up) */
  y: number;
  /** Distance from the display plane in centimeters (+Z = in front of monitor) */
  z: number;
}

export interface OpticsSettings {
  /** Multiplier for lateral head-coupled parallax shift (default 1.35) */
  parallaxGain: number;
  /** Controls how far foreground sculptures protrude in front of the z = 0 screen plane */
  popOutScale: number;
  /** Normalized smoothing amount [0 = ultra crisp, 1 = silky smooth] */
  smoothing: number;
  /** Physical height of display in centimeters */
  screenHeightCm: number;
  /** Vertical webcam mount offset above screen center in cm */
  cameraOffsetYCm: number;
  /** Flip horizontal axis (useful for mirrored virtual cameras) */
  invertX: boolean;
  /** Display the z = 0 optical reference frame anchored to the screen glass */
  showReferencePlane: boolean;
  /** Enable subtle organic motion when webcam is inactive and pointer is idle */
  ambientDrift: boolean;
}

export const DEFAULT_OPTICS_SETTINGS: OpticsSettings = {
  parallaxGain: 1.4,
  popOutScale: 1.0,
  smoothing: 0.45,
  screenHeightCm: 22,
  cameraOffsetYCm: 11,
  invertX: false,
  showReferencePlane: false,
  ambientDrift: true,
};

export interface ExhibitMetadata {
  id: ExhibitId;
  index: string;
  name: string;
  subtitle: string;
}

export const EXHIBITS: readonly ExhibitMetadata[] = [
  {
    id: 'prism',
    index: '01',
    name: 'Prism Relic',
    subtitle: 'Thin-film Bragg diffraction & refractive sculpture',
  },
  {
    id: 'chamber',
    index: '02',
    name: 'Depth Chamber',
    subtitle: 'Architectural off-axis depth relief study',
  },
  {
    id: 'foil',
    index: '03',
    name: 'Diffraction Foil',
    subtitle: 'Embossed radial grating astrolabe plate',
  },
  {
    id: 'monolith',
    index: '04',
    name: 'Sunlit Monolith',
    subtitle: 'Daylit concrete portal with protruding brass core',
  },
] as const;

export interface TrackingTelemetry {
  state: TrackingState;
  poseCm: HeadPoseCm;
  fps: number;
  faceDetected: boolean;
  message?: string;
}
