import * as THREE from 'three';

/**
 * Shared GLSL Chladni 2D & 3D standing-wave equations.
 * Uses exact Ritz eigenmodes for square/cubic cavities and a fast accurate
 * power-series Bessel J_n(x) approximation for circular/cylindrical modes.
 */
const CHLADNI_GLSL_COMMON = /* glsl */ `
const float PI = 3.14159265359;

uniform float uShape;        // 0.0 = square, 1.0 = circular
uniform float uModeN;
uniform float uModeM;
uniform float uModeK;
uniform float uBesselAlpha;  // Precomputed zero alpha_{n,m}
uniform float uSymmetry;
uniform float uTime;
uniform float uAmplitude;
uniform float uDamping;
uniform float uPhaseSpeed;

float besselJApprox(float orderFloat, float x) {
  int order = int(clamp(floor(orderFloat + 0.5), 0.0, 7.0));
  if (x <= 0.0001) {
    return order == 0 ? 1.0 : 0.0;
  }
  float halfX = x * 0.5;
  float negQ = -(halfX * halfX);
  float term = 1.0;
  for (int i = 1; i <= 7; i++) {
    if (i <= order) {
      term *= halfX / float(i);
    }
  }
  float sum = term;
  for (int k = 1; k <= 18; k++) {
    term *= negQ / (float(k) * float(k + order));
    sum += term;
  }
  return sum;
}

float evalChladni2D(vec2 p) {
  if (uShape > 0.5) {
    float r = length(p);
    if (r > 1.02) return 1.0;
    float theta = atan(p.y, p.x);
    float nInt = floor(uModeN + 0.5);
    float radial = besselJApprox(nInt, uBesselAlpha * r);
    float angular = cos(nInt * theta) + uSymmetry * sin(nInt * theta) * 0.25;
    float scale = nInt < 0.5 ? 1.0 : 1.35;
    return clamp(radial * angular * scale, -1.2, 1.2);
  }
  float u = (p.x + 1.0) * 0.5;
  float v = (p.y + 1.0) * 0.5;
  float a = cos(uModeN * PI * u) * cos(uModeM * PI * v);
  float b = cos(uModeM * PI * u) * cos(uModeN * PI * v);
  return (a + uSymmetry * b) / (1.0 + abs(uSymmetry) * 0.65);
}

float evalChladni3D(vec3 p) {
  if (uShape > 0.5) {
    float r = length(p.xz);
    if (r > 1.02) return 1.0;
    float theta = atan(p.z, p.x);
    float nInt = floor(uModeN + 0.5);
    float radial = besselJApprox(nInt, uBesselAlpha * r);
    float angular = cos(nInt * theta);
    float vertical = cos(uModeK * PI * (p.y + 1.0) * 0.5);
    float harmonic = besselJApprox(nInt, uBesselAlpha * 0.65 * r)
      * cos(nInt * theta + PI * 0.25)
      * sin(uModeK * PI * p.y * 0.5);
    float scale = nInt < 0.5 ? 1.0 : 1.35;
    return radial * angular * vertical * scale + uSymmetry * 0.22 * harmonic;
  }
  float u = (p.x + 1.0) * 0.5;
  float v = (p.z + 1.0) * 0.5;
  float w = (p.y + 1.0) * 0.5;

  float t1 = cos(uModeN * PI * u) * cos(uModeM * PI * v) * cos(uModeK * PI * w);
  float t2 = cos(uModeM * PI * u) * cos(uModeK * PI * v) * cos(uModeN * PI * w);
  float t3 = cos(uModeK * PI * u) * cos(uModeN * PI * v) * cos(uModeM * PI * w);
  return (t1 + uSymmetry * (t2 + t3) * 0.5) / (1.0 + abs(uSymmetry));
}
`;

/**
 * GPU-driven sand particle shader.
 * Performs fast multi-step gradient descent directly in the vertex shader so
 * 22,000 grains continuously lock onto the exact Chladni nodal lines at 60 FPS.
 */
export function createSandParticlesMaterial(
  initialSprite: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uShape: { value: 0 },
      uModeN: { value: 2 },
      uModeM: { value: 5 },
      uModeK: { value: 2 },
      uBesselAlpha: { value: 8.4172 },
      uSymmetry: { value: -1 },
      uTime: { value: 0 },
      uAmplitude: { value: 0.65 },
      uDamping: { value: 0.26 },
      uPhaseSpeed: { value: 0.85 },
      uPlateHalfSize: { value: 2.35 },
      uGrainSize: { value: 1.25 },
      uDensity: { value: 0.9 },
      uPixelRatio: { value: 1.0 },
      uPrimaryColor: { value: new THREE.Color('#e8c27a') },
      uSecondaryColor: { value: new THREE.Color('#a67432') },
      uRoughness: { value: 0.72 },
      uSparkle: { value: 0.45 },
      uEmissiveGlow: { value: 0.14 },
      uOpacity: { value: 1.0 },
      uGrainMap: { value: initialSprite },
      uUseCustomMap: { value: 0.0 },
      uLightDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
    },
    vertexShader: /* glsl */ `
      ${CHLADNI_GLSL_COMMON}

      attribute vec3 aSeed;   // x: grain size var, y: color var, z: visibility/phase seed

      uniform float uPlateHalfSize;
      uniform float uGrainSize;
      uniform float uDensity;
      uniform float uPixelRatio;
      uniform float uAmplitudeScale;

      varying float vColorVar;
      varying float vNodeCloseness;
      varying float vSparkleSeed;
      varying float vVisible;
      varying float vHeightOffset;

      void main() {
        // Density gating (hides particles smoothly without rebuilding buffers)
        vVisible = step(aSeed.z, uDensity);
        if (vVisible < 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        // Start from home normalized coordinate in [-0.96, 0.96]^2
        vec2 p = position.xz;
        if (uShape > 0.5) {
          // Remap square home positions uniformly into a disc for circular plates
          float ang = atan(p.y, p.x);
          float maxC = max(abs(p.x), abs(p.y));
          float rNorm = length(p);
          if (rNorm > 0.0001) {
            p = vec2(cos(ang), sin(ang)) * clamp(maxC, 0.0, 0.96);
          }
        }

        // Multi-step GPU gradient descent toward nodal lines (|f(x,y)| = 0)
        float eps = 0.014;
        float stepBase = 0.088;
        // Per-grain convergence bias creates authentic dense ridges with soft feathered flanks
        // and a light dusting of bouncing grains near antinodes instead of artificial ropes.
        float settleFactor = smoothstep(0.0, 0.85, aSeed.x * 0.7 + (1.0 - aSeed.y) * 0.3);
        int maxSteps = aSeed.z < 0.06 ? 1 : (aSeed.z < 0.22 ? 3 : 6);
        float f = evalChladni2D(p);
        for (int i = 0; i < 6; i++) {
          if (i >= maxSteps) break;
          float af = abs(f);
          if (af < 0.008) break;
          float fx = abs(evalChladni2D(p + vec2(eps, 0.0)));
          float fy = abs(evalChladni2D(p + vec2(0.0, eps)));
          vec2 grad = vec2(fx - af, fy - af) / eps;
          float glen = length(grad);
          if (glen > 0.001) {
            float stepLen = min(stepBase * (1.0 - float(i) * 0.08), af / glen * 0.78);
            p -= (grad / glen) * stepLen;
            if (uShape > 0.5) {
              float rr = length(p);
              if (rr > 0.965) p *= 0.965 / rr;
            } else {
              p = clamp(p, vec2(-0.965), vec2(0.965));
            }
          }
          f = evalChladni2D(p);
        }

        // Natural granular spread around the nodal ridge
        float spreadAngle = aSeed.y * 62.8318 + aSeed.x * 19.3;
        float spreadRad = (aSeed.x - 0.15) * mix(0.018, 0.055, uDamping) * (1.0 + settleFactor * 0.45);
        p += vec2(cos(spreadAngle), sin(spreadAngle)) * max(0.0, spreadRad);
        if (uShape > 0.5) {
          float rr = length(p);
          if (rr > 0.97) p *= 0.97 / rr;
        } else {
          p = clamp(p, vec2(-0.97), vec2(0.97));
        }

        float absF = abs(f);
        float sharpness = mix(0.28, 0.05, 1.0 - uDamping);
        float nodeMask = exp(-(absF * absF) / max(0.0015, sharpness * sharpness));
        vNodeCloseness = nodeMask;

        // Subtle acoustic vibration jitter along antinodes (nodal lines stay crisp and calm)
        float phase = uTime * (4.0 + uPhaseSpeed * 11.0) + aSeed.z * 52.0;
        float jitterStrength = (1.0 - nodeMask) * uAmplitude * 0.024;
        vec2 microJitter = vec2(sin(phase), cos(phase * 1.13)) * jitterStrength;
        p += microJitter;

        // Vertical mound height along nodal ridges + slight hopping bounce off nodes
        float ridgeHeight = nodeMask * (0.012 + aSeed.x * 0.018);
        float waveBounce = (1.0 - nodeMask) * abs(sin(phase * 0.8)) * uAmplitude * 0.045;
        float plateFlex = f * sin(uTime * (2.5 + uPhaseSpeed * 4.5)) * uAmplitude * 0.032;
        vHeightOffset = ridgeHeight + waveBounce;

        vec3 worldLocal = vec3(
          p.x * uPlateHalfSize,
          0.014 + ridgeHeight + waveBounce + plateFlex,
          p.y * uPlateHalfSize
        );

        vec4 mvPosition = modelViewMatrix * vec4(worldLocal, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float distScale = 19.5 / max(2.2, -mvPosition.z);
        float grainScale = (0.58 + aSeed.x * 0.65) * (0.82 + nodeMask * 0.22);
        gl_PointSize = clamp(uGrainSize * grainScale * distScale * uPixelRatio * 1.55, 1.2, 13.0);

        vColorVar = aSeed.y;
        vSparkleSeed = aSeed.z;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform float uRoughness;
      uniform float uSparkle;
      uniform float uEmissiveGlow;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uUseCustomMap;
      uniform sampler2D uGrainMap;
      uniform vec3 uLightDir;

      varying float vColorVar;
      varying float vNodeCloseness;
      varying float vSparkleSeed;
      varying float vVisible;
      varying float vHeightOffset;

      void main() {
        if (vVisible < 0.5) discard;

        vec4 tex = texture2D(uGrainMap, gl_PointCoord);
        float alpha = uUseCustomMap > 0.5
          ? tex.a * (1.0 - smoothstep(0.36, 0.5, length(gl_PointCoord - vec2(0.5))))
          : tex.a;

        if (alpha < 0.1) discard;

        // Pseudo-normal on the sand grain sprite for directional PBR-like relief
        vec2 c = (gl_PointCoord - vec2(0.5)) * 2.0;
        float z = sqrt(max(0.0, 1.0 - dot(c, c)));
        vec3 n = normalize(vec3(c.x, z, c.y));
        float diff = 0.36 + 0.64 * max(0.0, dot(n, uLightDir));

        // Specular sparkle glint controlled by roughness + sparkle
        vec3 viewDir = vec3(0.0, 0.85, 0.52);
        vec3 halfVec = normalize(uLightDir + viewDir);
        float shininess = mix(52.0, 7.0, uRoughness);
        float spec = pow(max(0.0, dot(n, halfVec)), shininess) * uSparkle;
        float twinkle = 0.72 + 0.28 * sin(uTime * 3.8 + vSparkleSeed * 120.0);

        vec3 tint = mix(uSecondaryColor, uPrimaryColor, clamp(vColorVar * 0.82 + vNodeCloseness * 0.28, 0.0, 1.0));
        vec3 baseCol = uUseCustomMap > 0.5 ? tex.rgb * mix(vec3(1.0), tint, 0.45) : tint * tex.rgb;

        vec3 lit = baseCol * diff + vec3(1.0, 0.96, 0.88) * spec * twinkle * 0.78;
        lit += baseCol * uEmissiveGlow * (0.38 + vNodeCloseness * 0.48);

        float finalAlpha = alpha * uOpacity * mix(0.45, 0.96, vNodeCloseness);
        gl_FragColor = vec4(lit, finalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Subtle luminous standing-wave energy heatmap directly on top of the metal plate.
 */
export function createPlateWaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uShape: { value: 0 },
      uModeN: { value: 2 },
      uModeM: { value: 5 },
      uModeK: { value: 2 },
      uBesselAlpha: { value: 8.4172 },
      uSymmetry: { value: -1 },
      uTime: { value: 0 },
      uAmplitude: { value: 0.65 },
      uDamping: { value: 0.26 },
      uPhaseSpeed: { value: 0.85 },
      uPrimaryColor: { value: new THREE.Color('#e8c27a') },
      uAccentCyan: { value: new THREE.Color('#3ab8d6') },
      uOpacity: { value: 0.48 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPlanePos;
      void main() {
        // Invert V so UV-space aligns identically with XZ world coordinates after rotateX(-PI/2)
        vPlanePos = vec2(uv.x * 2.0 - 1.0, -(uv.y * 2.0 - 1.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${CHLADNI_GLSL_COMMON}

      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentCyan;
      uniform float uOpacity;
      varying vec2 vPlanePos;

      void main() {
        if (uShape > 0.5 && length(vPlanePos) > 0.995) discard;

        float f = evalChladni2D(vPlanePos);
        float absF = abs(f);
        float width = mix(0.16, 0.036, 1.0 - uDamping);
        float nodal = exp(-(absF * absF) / max(0.0008, width * width));

        float pulse = 0.5 + 0.5 * sin(uTime * (2.5 + uPhaseSpeed * 4.5));
        float antiNode = smoothstep(0.22, 0.9, absF) * (0.2 + 0.16 * pulse) * uAmplitude;

        // Nodal crest glows warm amber/sand; antinodal zones show subtle phase polarity
        vec3 polarityCol = f >= 0.0 ? uAccentCyan * 0.42 : vec3(0.1, 0.18, 0.34);
        vec3 col = mix(polarityCol * 0.48, uPrimaryColor * 0.92, nodal);

        float alpha = (nodal * 0.46 + antiNode * 0.24) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

/**
 * 3D Volumetric standing-wave iso-surface stack.
 * Renders stacked horizontal slices inside the 3D acoustic cavity; together they
 * materialize the glowing 3D Chladni nodal shells directly in volume!
 */
export function createVolumeSlicesMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uShape: { value: 0 },
      uModeN: { value: 2 },
      uModeM: { value: 5 },
      uModeK: { value: 2 },
      uBesselAlpha: { value: 8.4172 },
      uSymmetry: { value: -1 },
      uTime: { value: 0 },
      uAmplitude: { value: 0.65 },
      uDamping: { value: 0.26 },
      uPhaseSpeed: { value: 0.85 },
      uSliceZ: { value: 1.0 },
      uVolumeDensity: { value: 0.75 },
      uPrimaryColor: { value: new THREE.Color('#e8c27a') },
      uAccentCyan: { value: new THREE.Color('#3ab8d6') },
      uMasterOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalNorm;
      varying vec3 vWorldPos;
      attribute float aSliceHeight; // normalized in [-1, 1]

      void main() {
        vec2 xz = vec2(uv.x * 2.0 - 1.0, -(uv.y * 2.0 - 1.0));
        vLocalNorm = vec3(xz.x, aSliceHeight, xz.y);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      ${CHLADNI_GLSL_COMMON}

      uniform float uSliceZ;
      uniform float uVolumeDensity;
      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentCyan;
      uniform float uMasterOpacity;

      varying vec3 vLocalNorm;
      varying vec3 vWorldPos;

      void main() {
        // Respect cross-section slice clipping slider
        if (vLocalNorm.y > uSliceZ) discard;

        // Cylindrical clip for circular plates
        if (uShape > 0.5 && length(vLocalNorm.xz) > 0.99) discard;

        float f = evalChladni3D(vLocalNorm);
        float absF = abs(f);

        // Crisp sculptural iso-contour shells
        float sigma = mix(0.16, 0.042, 1.0 - uDamping);
        float nodal = exp(-(absF * absF) / max(0.0012, sigma * sigma));
        float fineCore = exp(-(absF * absF) / max(0.0004, sigma * sigma * 0.18));

        // Breathing harmonic modulation in 3D space
        float breath = 0.88 + 0.12 * sin(uTime * (2.0 + uPhaseSpeed * 3.8) + vLocalNorm.y * 3.14);

        // Soft edge vignette so the volumetric sculpture never shows hard box seams
        float edge = uShape > 0.5
          ? 1.0 - smoothstep(0.84, 0.99, length(vLocalNorm.xz))
          : 1.0 - smoothstep(0.88, 1.0, max(abs(vLocalNorm.x), abs(vLocalNorm.z)));

        // Smooth fade at top/bottom of volume cavity
        float vFade = smoothstep(-1.02, -0.82, vLocalNorm.y) * smoothstep(1.02, 0.84, vLocalNorm.y);
        // Highlight cross-section cut edge when user drags Coupe Z
        float cutHighlight = (uSliceZ < 0.98)
          ? exp(-pow((vLocalNorm.y - uSliceZ) / 0.055, 2.0)) * nodal * 1.55
          : 0.0;

        float hT = (vLocalNorm.y + 1.0) * 0.5;
        vec3 baseCol = mix(uPrimaryColor, uAccentCyan, smoothstep(0.12, 0.88, hT));
        vec3 polarityHint = f > 0.0 ? uAccentCyan * 0.2 : uPrimaryColor * 0.12;
        vec3 col = mix(polarityHint, baseCol, nodal) + vec3(1.0, 0.97, 0.92) * (fineCore * 0.28 + cutHighlight * 0.85);

        float alpha = (nodal * 0.115 * breath + fineCore * 0.07 + cutHighlight * 0.22)
          * edge
          * vFade
          * uVolumeDensity
          * uMasterOpacity;

        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.45));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * 3D Volumetric nodal particle cloud.
 * 14,000 suspended acoustic particles converge along 3D gradients directly onto
 * the volumetric Chladni nodal surfaces f_3D(x, y, z) = 0.
 */
export function createVolumeParticlesMaterial(
  initialSprite: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uShape: { value: 0 },
      uModeN: { value: 2 },
      uModeM: { value: 5 },
      uModeK: { value: 2 },
      uBesselAlpha: { value: 8.4172 },
      uSymmetry: { value: -1 },
      uTime: { value: 0 },
      uAmplitude: { value: 0.65 },
      uDamping: { value: 0.26 },
      uPhaseSpeed: { value: 0.85 },
      uSliceZ: { value: 1.0 },
      uVolumeDensity: { value: 0.75 },
      uHalfWidth: { value: 2.3 },
      uHalfHeight: { value: 1.45 },
      uGrainSize: { value: 1.25 },
      uPixelRatio: { value: 1.0 },
      uPrimaryColor: { value: new THREE.Color('#e8c27a') },
      uAccentCyan: { value: new THREE.Color('#3ab8d6') },
      uEmissiveGlow: { value: 0.25 },
      uMasterOpacity: { value: 1.0 },
      uGrainMap: { value: initialSprite },
    },
    vertexShader: /* glsl */ `
      ${CHLADNI_GLSL_COMMON}

      attribute vec3 aSeed; // x: size, y: color var, z: phase

      uniform float uSliceZ;
      uniform float uVolumeDensity;
      uniform float uHalfWidth;
      uniform float uHalfHeight;
      uniform float uGrainSize;
      uniform float uPixelRatio;

      varying float vHeightT;
      varying float vNode;
      varying float vAlpha;

      void main() {
        vec3 p = position; // in [-0.94, 0.94]^3
        if (uShape > 0.5) {
          float ang = atan(p.z, p.x);
          float maxC = max(abs(p.x), abs(p.z));
          p.x = cos(ang) * maxC;
          p.z = sin(ang) * maxC;
        }

        // 3D GPU gradient descent onto nodal surface f_3D(p) = 0
        float eps = 0.02;
        float f = evalChladni3D(p);
        for (int i = 0; i < 4; i++) {
          float af = abs(f);
          if (af < 0.015) break;
          float fx = abs(evalChladni3D(p + vec3(eps, 0.0, 0.0)));
          float fy = abs(evalChladni3D(p + vec3(0.0, eps, 0.0)));
          float fz = abs(evalChladni3D(p + vec3(0.0, 0.0, eps)));
          vec3 g = vec3(fx - af, fy - af, fz - af) / eps;
          float gl = length(g);
          if (gl > 0.002) {
            float stepL = min(0.11, af / gl * 0.78);
            p -= (g / gl) * stepL;
            p = clamp(p, vec3(-0.96), vec3(0.96));
            if (uShape > 0.5) {
              float rr = length(p.xz);
              if (rr > 0.96) p.xz *= 0.96 / rr;
            }
          }
          f = evalChladni3D(p);
        }

        if (p.y > uSliceZ) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          return;
        }

        float af = abs(f);
        float sigma = mix(0.2, 0.05, 1.0 - uDamping);
        float node = exp(-(af * af) / max(0.0018, sigma * sigma));

        // Gentle orbital acoustic drift
        float ph = uTime * (1.5 + uPhaseSpeed * 3.0) + aSeed.z * 62.8;
        p += vec3(sin(ph), cos(ph * 0.8), sin(ph * 1.17)) * (0.006 + (1.0 - node) * uAmplitude * 0.025);

        vec3 localPos = vec3(p.x * uHalfWidth, p.y * uHalfHeight, p.z * uHalfWidth);
        vec4 mvPos = modelViewMatrix * vec4(localPos, 1.0);
        gl_Position = projectionMatrix * mvPos;

        float distScale = 18.0 / max(2.6, -mvPos.z);
        gl_PointSize = clamp((0.55 + aSeed.x * 0.72) * uGrainSize * distScale * uPixelRatio * 1.2, 1.1, 9.5);

        vHeightT = (p.y + 1.0) * 0.5;
        vNode = node;
        vAlpha = node * uVolumeDensity * (0.32 + 0.42 * aSeed.y);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentCyan;
      uniform float uEmissiveGlow;
      uniform float uMasterOpacity;
      uniform sampler2D uGrainMap;

      varying float vHeightT;
      varying float vNode;
      varying float vAlpha;

      void main() {
        float texA = texture2D(uGrainMap, gl_PointCoord).a;
        if (texA < 0.12) discard;

        vec3 col = mix(uPrimaryColor, uAccentCyan, smoothstep(0.12, 0.9, vHeightT));
        col *= (0.72 + uEmissiveGlow * 0.35);

        float alpha = texA * vAlpha * uMasterOpacity * 0.52;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Animated 3D standing-wave membrane surface showing vertical amplitude peaks & troughs.
 */
export function createMembraneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uShape: { value: 0 },
      uModeN: { value: 2 },
      uModeM: { value: 5 },
      uModeK: { value: 2 },
      uBesselAlpha: { value: 8.4172 },
      uSymmetry: { value: -1 },
      uTime: { value: 0 },
      uAmplitude: { value: 0.65 },
      uDamping: { value: 0.26 },
      uPhaseSpeed: { value: 0.85 },
      uPrimaryColor: { value: new THREE.Color('#e8c27a') },
      uAccentCyan: { value: new THREE.Color('#3ab8d6') },
      uOpacity: { value: 0.42 },
    },
    vertexShader: /* glsl */ `
      ${CHLADNI_GLSL_COMMON}

      varying float vAmp;
      varying vec2 vPlanePos;

      void main() {
        vPlanePos = vec2(uv.x * 2.0 - 1.0, -(uv.y * 2.0 - 1.0));
        float f = evalChladni2D(vPlanePos);
        float osc = sin(uTime * (2.6 + uPhaseSpeed * 4.5));
        float disp = f * osc * uAmplitude * 0.62;
        vAmp = f * osc;
        vec3 displaced = position + vec3(0.0, disp, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uShape;
      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentCyan;
      uniform float uOpacity;

      varying float vAmp;
      varying vec2 vPlanePos;

      void main() {
        if (uShape > 0.5 && length(vPlanePos) > 0.995) discard;
        float nodal = exp(-pow(vAmp / 0.14, 2.0));
        vec3 crest = vAmp >= 0.0 ? uAccentCyan : uPrimaryColor;
        vec3 col = mix(crest, vec3(1.0, 0.96, 0.88), nodal * 0.7);
        gl_FragColor = vec4(col, (0.28 + abs(vAmp) * 0.45) * uOpacity);
      }
    `,
    transparent: true,
    wireframe: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
