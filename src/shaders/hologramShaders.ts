import * as THREE from 'three';

const SPECTRAL_GLSL = /* glsl */ `
  // Smooth physically-inspired optical spectrum (thin-film / Bragg grating dispersion)
  vec3 opticalSpectrum(float t) {
    // Cosine palette calibrated to silver-halide & soap-film interference orders
    vec3 a = vec3(0.52, 0.50, 0.48);
    vec3 b = vec3(0.46, 0.44, 0.42);
    vec3 c = vec3(1.00, 1.00, 1.00);
    vec3 d = vec3(0.02, 0.34, 0.67);
    return clamp(a + b * cos(6.2831853 * (c * t + d)), 0.0, 1.0);
  }
`;

export interface ThinFilmOptions {
  baseColor?: THREE.ColorRepresentation;
  iridescenceStrength?: number;
  filmScale?: number;
  microGrooveFreq?: number;
  metalness?: number;
}

/**
 * View-dependent Thin-Film Interference & Micro-Grating Diffraction Material.
 * Computes exact viewing vector V = normalize(cameraPosition - vWorldPos)
 * so head movement sweeps authentic spectral interference bands across the sculpture.
 */
export function createThinFilmDiffractionMaterial(
  options: ThinFilmOptions = {},
): THREE.ShaderMaterial {
  const baseColor = new THREE.Color(options.baseColor ?? '#1b1d22');

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: baseColor },
      uIridescence: { value: options.iridescenceStrength ?? 0.92 },
      uFilmScale: { value: options.filmScale ?? 2.35 },
      uGrooveFreq: { value: options.microGrooveFreq ?? 38.0 },
      uMetalness: { value: options.metalness ?? 0.85 },
      uKeyLightDir: { value: new THREE.Vector3(0.55, 0.72, 0.65).normalize() },
      uFillLightDir: { value: new THREE.Vector3(-0.68, -0.25, 0.55).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform float uIridescence;
      uniform float uFilmScale;
      uniform float uGrooveFreq;
      uniform float uMetalness;
      uniform vec3 uKeyLightDir;
      uniform vec3 uFillLightDir;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      ${SPECTRAL_GLSL}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - NdotV, 3.2);

        // Micro-groove optical modulation driven by local curvature + subtle surface etch
        float groove = sin(vLocalPos.x * uGrooveFreq + vLocalPos.y * (uGrooveFreq * 0.65) + vLocalPos.z * 18.0);
        float fineEtch = 0.5 + 0.5 * groove;

        // Thin-film optical path difference: strongly coupled to viewer angle V
        vec3 Hkey = normalize(uKeyLightDir + V);
        vec3 Hfill = normalize(uFillLightDir + V);
        float specKey = pow(max(dot(N, Hkey), 0.0), 54.0);
        float specFill = pow(max(dot(N, Hfill), 0.0), 28.0);

        float diffKey = max(dot(N, uKeyLightDir), 0.0);
        float diffFill = max(dot(N, uFillLightDir), 0.0);

        // View-angle & head-position dependent Bragg phase
        float viewPhase = (1.0 - NdotV) * uFilmScale
          + dot(V, vec3(0.55, 0.35, 0.0)) * 1.15
          + dot(N, Hkey) * 0.55
          + fineEtch * 0.08;

        vec3 spectrum = opticalSpectrum(viewPhase);
        vec3 secondarySpectrum = opticalSpectrum(viewPhase + 0.22 + groove * 0.06);

        // Warm archival studio illumination + metallic base
        vec3 ambient = uBaseColor * (0.42 + 0.35 * (N.y * 0.5 + 0.5));
        vec3 diffuse = uBaseColor * (diffKey * 0.85 + diffFill * 0.32);

        // Iridescent reflective sheen concentrated along curves, specular bands & Fresnel rim
        float iridMask = mix(0.26, 1.0, fresnel * 0.85 + specKey * 0.9 + specFill * 0.45);
        vec3 iridColor = mix(spectrum, secondarySpectrum, fineEtch * 0.45);

        vec3 specular = vec3(1.0, 0.97, 0.92) * specKey * 0.72
          + mix(vec3(0.85, 0.88, 0.95), iridColor, 0.8) * specFill * 0.42;

        // Rim glow emphasizes 3D protrusion past the z = 0 glass plane
        float protrusionBoost = smoothstep(-0.2, 0.55, vWorldPos.z) * 0.22;
        vec3 rim = iridColor * fresnel * (0.68 + protrusionBoost);

        vec3 finalColor = mix(ambient + diffuse, ambient * 0.45 + iridColor * (0.58 + diffKey * 0.52), uMetalness * uIridescence * iridMask * 0.78);
        finalColor += specular + rim * uIridescence * 1.15;

        // Subtle machined hairline micro-texture
        finalColor *= 0.95 + 0.05 * fineEtch;

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
  });
}

export interface EmbossedGratingOptions {
  baseTint?: THREE.ColorRepresentation;
  grooveDensity?: number;
  radialMode?: number; // 0 = concentric circles, 1 = radial sunburst, 2 = cross-etched astrolabe
  opacity?: number;
}

/**
 * Embossed Silver-Halide Holographic Diffraction Grating Material.
 * Evaluates true tangent-aligned Bragg grating dispersion driven by the viewer's head vector.
 */
export function createEmbossedGratingMaterial(
  options: EmbossedGratingOptions = {},
): THREE.ShaderMaterial {
  const baseTint = new THREE.Color(options.baseTint ?? '#c8ccd2');
  const opacity = options.opacity ?? 1.0;

  return new THREE.ShaderMaterial({
    transparent: opacity < 1.0,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uBaseTint: { value: baseTint },
      uGrooveDensity: { value: options.grooveDensity ?? 90.0 },
      uRadialMode: { value: options.radialMode ?? 0.0 },
      uOpacity: { value: opacity },
      uLightA: { value: new THREE.Vector3(0.45, 0.75, 0.75).normalize() },
      uLightB: { value: new THREE.Vector3(-0.65, 0.25, 0.72).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldAxisX;
      varying vec3 vWorldAxisY;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        mat3 rotMat = mat3(modelMatrix);
        vWorldNormal = normalize(rotMat * normal);
        vWorldAxisX = normalize(rotMat * vec3(1.0, 0.0, 0.0));
        vWorldAxisY = normalize(rotMat * vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseTint;
      uniform float uGrooveDensity;
      uniform float uRadialMode;
      uniform float uOpacity;
      uniform vec3 uLightA;
      uniform vec3 uLightB;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldAxisX;
      varying vec3 vWorldAxisY;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      ${SPECTRAL_GLSL}

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);

        // Local planar coordinates for concentric / radial optical micro-grooves
        vec2 p = vLocalPos.xy;
        float radius = length(p);
        float angle = atan(p.y, p.x);

        // Anisotropic groove tangent in world space (using vertex-transformed basis vectors)
        vec2 radialDir = radius > 0.0001 ? p / radius : vec2(1.0, 0.0);
        vec2 circDir = vec2(-radialDir.y, radialDir.x);
        vec2 dir2D = uRadialMode < 0.5 ? radialDir : (uRadialMode < 1.5 ? circDir : normalize(radialDir + circDir * 0.5));
        vec3 grooveNormal = normalize(vWorldAxisX * dir2D.x + vWorldAxisY * dir2D.y);

        // Bragg diffraction equation: phase depends directly on dot(grooveNormal, V + L)
        vec3 halfA = normalize(V + uLightA);
        vec3 halfB = normalize(V + uLightB);
        float braggA = dot(grooveNormal, halfA);
        float braggB = dot(grooveNormal, halfB);

        // Micro-etched groove interference pattern
        float microLines = sin(radius * uGrooveDensity + angle * (uRadialMode > 0.5 ? 24.0 : 0.0));
        float etchDetail = 0.84 + 0.16 * smoothstep(-0.3, 0.8, microLines);

        // Sharp anisotropic spectral ribbons sweeping as the viewer moves their head
        float intensityA = exp(-pow(abs(dot(N, halfA) - 0.88) * 4.2, 2.0)) + pow(max(dot(N, halfA), 0.0), 16.0);
        float intensityB = pow(max(dot(N, halfB), 0.0), 12.0);

        vec3 specColorA = opticalSpectrum(braggA * 1.55 + radius * 0.38 + (1.0 - NdotV) * 0.72);
        vec3 specColorB = opticalSpectrum(braggB * 1.42 - angle * 0.16 + 0.42);

        // Brushed silver-foil metallic substrate
        float baseLight = 0.28 + 0.52 * max(dot(N, uLightA), 0.0) + 0.24 * max(dot(N, uLightB), 0.0);
        vec3 foilBase = uBaseTint * baseLight * 0.48;

        // Combine embossed foil base + blazing angle-coupled spectral diffraction
        vec3 diffraction = specColorA * (0.42 + intensityA * 0.88) + specColorB * (0.22 + intensityB * 0.58);
        float fresnel = pow(1.0 - NdotV, 2.5);

        vec3 color = (foilBase + diffraction * 0.76) * etchDetail;
        color += mix(vec3(0.95, 0.93, 0.88), specColorA, 0.55) * fresnel * 0.45;

        // Subtle engraved degree ticks near outer rings
        float degreeTick = smoothstep(0.94, 0.99, cos(angle * 36.0)) * smoothstep(0.25, 0.95, radius);
        color += vec3(0.96, 0.92, 0.84) * degreeTick * 0.14;

        gl_FragColor = vec4(color, uOpacity);
      }
    `,
  });
}

/**
 * Architectural Reflecting Pool / Water Caustic Floor for Exhibit 04 (Sunlit Monolith).
 */
export function createCausticWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.85, 0.32).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;

      varying vec3 vWorldPos;
      varying vec2 vUv;

      float waveHeight(vec2 p, float t) {
        float w = 0.0;
        w += sin(p.x * 5.2 + t * 0.85 + cos(p.y * 3.8 - t * 0.6)) * 0.45;
        w += sin(p.y * 7.4 - t * 1.05 + p.x * 2.4) * 0.30;
        w += cos((p.x - p.y) * 9.5 + t * 0.72) * 0.25;
        return w;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.025;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, eps), uTime);

        vec3 N = normalize(vec3((hC - hX) * 0.18, 1.0, (hC - hZ) * 0.18));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - NdotV, 3.6);

        // Deep mineral slate pool base
        vec3 deepWater = vec3(0.045, 0.058, 0.068);
        vec3 reflectedSky = vec3(0.76, 0.66, 0.52);

        // Crisp sun specular glints + warm diagonal sunlight band across courtyard floor
        vec3 H = normalize(uSunDir + V);
        float sunSpec = pow(max(dot(N, H), 0.0), 110.0);

        float sunBeam = smoothstep(-0.95, 0.55, vWorldPos.x * 0.65 - vWorldPos.z * 0.42)
          * smoothstep(-3.1, -0.35, vWorldPos.z);

        float caustic = pow(clamp(0.5 + 0.5 * waveHeight(p * 1.45, uTime * 1.15), 0.0, 1.0), 4.0);

        vec3 color = mix(deepWater, reflectedSky * 0.58, fresnel * 0.72);
        color += vec3(0.95, 0.80, 0.56) * caustic * sunBeam * 0.24;
        color += vec3(1.0, 0.93, 0.78) * sunSpec * (0.45 + sunBeam * 0.9);

        // Soft depth darkening near back wall
        float depthFade = smoothstep(-3.4, -0.1, vWorldPos.z);
        color *= 0.45 + 0.55 * depthFade;

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/**
 * Luminous Optical Dust Motes (Depth-attenuated atmospheric particles).
 */
export function createOpticalDustMaterial(
  color: THREE.ColorRepresentation = '#e8dcc4',
  baseSize = 18.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uBaseSize: { value: baseSize },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      attribute float aPhase;
      uniform float uBaseSize;
      uniform float uTime;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        pos.y += sin(uTime * 0.45 + aPhase) * 0.025;
        pos.x += cos(uTime * 0.35 + aPhase * 1.3) * 0.018;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.6, -mvPosition.z);
        gl_PointSize = clamp((uBaseSize * aScale) / dist, 1.5, 22.0);

        // Soft shimmer & gentle fade near extreme back wall
        vAlpha = (0.35 + 0.4 * sin(uTime * 0.8 + aPhase)) * smoothstep(-3.4, -0.2, pos.z);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.04, d);
        gl_FragColor = vec4(uColor, glow * glow * vAlpha * 0.72);
      }
    `,
  });
}
