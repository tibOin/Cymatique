import type {
  ChladniParams,
  ChladniPreset,
  MusicalNoteInfo,
  PlateMaterialId,
  PlateMaterialSpec,
  PlateShape,
  SandConfig,
} from './types';

export const PLATE_MATERIALS: Record<PlateMaterialId, PlateMaterialSpec> = {
  brass: {
    id: 'brass',
    label: 'Laiton brossé',
    color: '#c29958',
    metalness: 0.9,
    roughness: 0.28,
    stiffnessFactor: 0.92,
    accentRing: '#e2b870',
  },
  anodized: {
    id: 'anodized',
    label: 'Aluminium noir',
    color: '#1b2028',
    metalness: 0.72,
    roughness: 0.36,
    stiffnessFactor: 1.0,
    accentRing: '#7c8ba1',
  },
  steel: {
    id: 'steel',
    label: 'Acier satiné',
    color: '#8f98a3',
    metalness: 0.94,
    roughness: 0.22,
    stiffnessFactor: 1.08,
    accentRing: '#cbd5e1',
  },
  glass: {
    id: 'glass',
    label: 'Verre optique',
    color: '#7da5b8',
    metalness: 0.08,
    roughness: 0.08,
    stiffnessFactor: 1.15,
    accentRing: '#bae6fd',
  },
};

export const SAND_PRESETS: SandConfig[] = [
  {
    presetId: 'silica-gold',
    name: 'Silice dorée',
    pattern: 'silica',
    primaryColor: '#e8c27a',
    secondaryColor: '#a67432',
    grainSize: 1.25,
    roughness: 0.72,
    sparkle: 0.45,
    density: 0.9,
    emissiveGlow: 0.14,
  },
  {
    presetId: 'quartz-white',
    name: 'Quartz blanc',
    pattern: 'quartz',
    primaryColor: '#f1f4f8',
    secondaryColor: '#9fb4c7',
    grainSize: 1.1,
    roughness: 0.35,
    sparkle: 0.85,
    density: 0.95,
    emissiveGlow: 0.22,
  },
  {
    presetId: 'basalt-dark',
    name: 'Basalte cuivré',
    pattern: 'basalt',
    primaryColor: '#4c4641',
    secondaryColor: '#b56e3f',
    grainSize: 1.5,
    roughness: 0.88,
    sparkle: 0.2,
    density: 0.88,
    emissiveGlow: 0.05,
  },
  {
    presetId: 'brass-dust',
    name: 'Poudre de laiton',
    pattern: 'metallic',
    primaryColor: '#e5b85b',
    secondaryColor: '#8c5d19',
    grainSize: 1.05,
    roughness: 0.2,
    sparkle: 0.95,
    density: 0.92,
    emissiveGlow: 0.18,
  },
  {
    presetId: 'uv-cyan',
    name: 'Phosphore cyan',
    pattern: 'crystalline',
    primaryColor: '#67e8f9',
    secondaryColor: '#1d4ed8',
    grainSize: 1.35,
    roughness: 0.28,
    sparkle: 0.75,
    density: 0.92,
    emissiveGlow: 0.78,
  },
  {
    presetId: 'salt-fine',
    name: 'Sel cristallin',
    pattern: 'quartz',
    primaryColor: '#dce3eb',
    secondaryColor: '#7e90a6',
    grainSize: 0.85,
    roughness: 0.45,
    sparkle: 0.65,
    density: 1.0,
    emissiveGlow: 0.1,
  },
];

// First positive zeros alpha_{n, m} of Bessel function J_n(x) for n = 0..7, m = 1..5
export const BESSEL_ZEROS: ReadonlyArray<ReadonlyArray<number>> = [
  [2.4048, 5.5201, 8.6537, 11.7915, 14.9309], // n=0
  [3.8317, 7.0156, 10.1735, 13.3237, 16.4706], // n=1
  [5.1356, 8.4172, 11.6198, 14.796, 17.9598], // n=2
  [6.3802, 9.761, 13.0152, 16.2235, 19.4094], // n=3
  [7.5883, 11.0647, 14.3725, 17.616, 20.8269], // n=4
  [8.7715, 12.3386, 15.7002, 18.9801, 22.2178], // n=5
  [9.9361, 13.5893, 17.0038, 20.3208, 23.5861], // n=6
  [11.0864, 14.8213, 18.2876, 21.6415, 24.9349], // n=7
];

/**
 * Evaluate Bessel function of the first kind J_n(x) using alternating power series
 * (accurate for integer n >= 0 and |x| <= 24).
 */
export function besselJ(n: number, x: number): number {
  const order = Math.max(0, Math.round(n));
  if (x === 0) return order === 0 ? 1 : 0;

  // For larger x, use Miller/recurrence stability or extended series with double precision
  const halfX = x * 0.5;
  const negQuarterX2 = -halfX * halfX;

  let term = Math.pow(halfX, order);
  for (let i = 1; i <= order; i++) {
    term /= i;
  }

  let sum = term;
  // Series converges rapidly once k > |x|/2
  const maxIter = 50;
  for (let k = 1; k <= maxIter; k++) {
    term *= negQuarterX2 / (k * (k + order));
    sum += term;
    if (Math.abs(term) < 1e-12 * Math.max(1, Math.abs(sum))) {
      break;
    }
  }
  return sum;
}

export function getBesselZero(n: number, m: number): number {
  const nIdx = Math.max(0, Math.min(BESSEL_ZEROS.length - 1, Math.round(n)));
  const mIdx = Math.max(0, Math.min(BESSEL_ZEROS[nIdx].length - 1, Math.round(m) - 1));
  return BESSEL_ZEROS[nIdx][mIdx];
}

/**
 * Evaluates the classic 2D Chladni plate standing wave amplitude f(x, y) in [-1, 1]^2.
 * Nodal lines occur where f(x, y) == 0.
 */
export function evaluateChladni2D(
  x: number,
  y: number,
  params: Pick<ChladniParams, 'shape' | 'modeN' | 'modeM' | 'symmetry'>
): number {
  const { shape, modeN, modeM, symmetry } = params;

  if (shape === 'circular') {
    const r = Math.hypot(x, y);
    if (r > 1.0001) return 1;
    const theta = Math.atan2(y, x);
    const nInt = Math.max(0, Math.round(modeN));
    const mInt = Math.max(1, Math.min(5, Math.round(modeM)));
    const alpha = getBesselZero(nInt, mInt);
    const radial = besselJ(nInt, alpha * r);
    const angularMix = Math.cos(nInt * theta) + symmetry * Math.sin(nInt * theta) * 0.25;
    // Normalize roughly into [-1, 1]
    return Math.max(-1.2, Math.min(1.2, radial * angularMix * (nInt === 0 ? 1 : 1.35)));
  }

  // Square plate (free edge Ritz eigenmode approximation)
  // Using coordinates centered at 0 in [-1, 1]: shift to [0, 1] for cos(n*pi*u)
  const u = (x + 1) * 0.5;
  const v = (y + 1) * 0.5;
  const pi = Math.PI;
  const a = Math.cos(modeN * pi * u) * Math.cos(modeM * pi * v);
  const b = Math.cos(modeM * pi * u) * Math.cos(modeN * pi * v);
  const norm = 1 / (1 + Math.abs(symmetry) * 0.65);
  return (a + symmetry * b) * norm;
}

/**
 * Evaluates the 3D volumetric Chladni standing wave field f(x, y, z) in [-1, 1]^3.
 * Nodal surfaces occur where f(x, y, z) == 0.
 */
export function evaluateChladni3D(
  x: number,
  y: number,
  z: number,
  params: Pick<ChladniParams, 'shape' | 'modeN' | 'modeM' | 'modeK' | 'symmetry'>
): number {
  const { shape, modeN, modeM, modeK, symmetry } = params;
  const pi = Math.PI;

  if (shape === 'circular') {
    const r = Math.hypot(x, y);
    if (r > 1.0001) return 1;
    const theta = Math.atan2(y, x);
    const nInt = Math.max(0, Math.round(modeN));
    const mInt = Math.max(1, Math.min(5, Math.round(modeM)));
    const alpha = getBesselZero(nInt, mInt);
    const radial = besselJ(nInt, alpha * r);
    const angular = Math.cos(nInt * theta);
    const vertical = Math.cos(modeK * pi * (z + 1) * 0.5);
    const harmonic =
      besselJ(nInt, alpha * 0.65 * r) * Math.cos(nInt * theta + pi * 0.25) * Math.sin(modeK * pi * z * 0.5);
    return radial * angular * vertical * (nInt === 0 ? 1 : 1.35) + symmetry * 0.22 * harmonic;
  }

  // Square/cubic 3D acoustic cavity standing wave with cyclic mode coupling
  const u = (x + 1) * 0.5;
  const v = (y + 1) * 0.5;
  const w = (z + 1) * 0.5;

  const t1 = Math.cos(modeN * pi * u) * Math.cos(modeM * pi * v) * Math.cos(modeK * pi * w);
  const t2 = Math.cos(modeM * pi * u) * Math.cos(modeK * pi * v) * Math.cos(modeN * pi * w);
  const t3 = Math.cos(modeK * pi * u) * Math.cos(modeN * pi * v) * Math.cos(modeM * pi * w);

  return (t1 + symmetry * (t2 + t3) * 0.5) / (1 + Math.abs(symmetry));
}

export function computeResonantFrequency(
  n: number,
  m: number,
  k: number,
  shape: PlateShape,
  materialId: PlateMaterialId
): number {
  const mat = PLATE_MATERIALS[materialId] ?? PLATE_MATERIALS.anodized;
  if (shape === 'circular') {
    const alpha = getBesselZero(n, m);
    const raw = 68 * (alpha * alpha * 0.14 + k * k * 0.72) * mat.stiffnessFactor;
    return Math.round(clamp(raw, 80, 4200));
  }
  const raw = 58 * (n * n + m * m + 0.58 * k * k) * mat.stiffnessFactor;
  return Math.round(clamp(raw, 80, 4200));
}

interface ModeCandidate {
  n: number;
  m: number;
  k: number;
  symmetry: number;
  freq: number;
}

const SQUARE_MODE_TABLE: ReadonlyArray<readonly [number, number, number, number]> = [
  [1, 2, 1, -1],
  [2, 2, 1, 1],
  [1, 3, 2, -1],
  [2, 3, 2, 1],
  [1, 4, 2, -1],
  [3, 3, 2, -1],
  [2, 4, 3, 1],
  [1, 5, 2, -1],
  [3, 4, 3, -1],
  [2, 5, 3, 1],
  [3, 5, 4, -1],
  [4, 5, 3, 1],
  [2, 6, 4, -1],
  [4, 6, 4, 1],
  [3, 7, 5, -1],
  [5, 6, 4, -1],
  [4, 7, 5, 1],
  [5, 7, 5, -1],
  [6, 7, 6, 1],
];

const CIRCULAR_MODE_TABLE: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 1, 1, 1],
  [1, 1, 1, 0],
  [2, 1, 2, 0.5],
  [0, 2, 2, -1],
  [3, 1, 2, 0],
  [1, 2, 2, -0.5],
  [4, 1, 3, 0.5],
  [2, 2, 3, -0.5],
  [0, 3, 3, 1],
  [5, 1, 3, 0],
  [3, 2, 3, -0.5],
  [1, 3, 4, 0.5],
  [6, 1, 4, 0.5],
  [4, 2, 4, -0.5],
  [2, 3, 4, 0],
  [7, 1, 5, 0],
  [5, 2, 5, -0.5],
  [3, 3, 5, 0.5],
  [4, 4, 5, -1],
];

export function getModeTable(shape: PlateShape, materialId: PlateMaterialId): ModeCandidate[] {
  const rawTable = shape === 'circular' ? CIRCULAR_MODE_TABLE : SQUARE_MODE_TABLE;
  return rawTable
    .map(([n, m, k, symmetry]) => ({
      n,
      m,
      k,
      symmetry,
      freq: computeResonantFrequency(n, m, k, shape, materialId),
    }))
    .sort((a, b) => a.freq - b.freq);
}

/**
 * Maps an arbitrary frequency in Hz smoothly to resonant Chladni modal indices (n, m, k)
 * with continuous interpolation between adjacent eigenmodes.
 */
export function mapFrequencyToMode(
  freqHz: number,
  shape: PlateShape,
  materialId: PlateMaterialId
): { modeN: number; modeM: number; modeK: number; symmetry: number } {
  const f = clamp(freqHz, 80, 4200);
  const table = getModeTable(shape, materialId);

  if (f <= table[0].freq) {
    return {
      modeN: table[0].n,
      modeM: table[0].m,
      modeK: table[0].k,
      symmetry: table[0].symmetry,
    };
  }
  const last = table[table.length - 1];
  if (f >= last.freq) {
    return {
      modeN: last.n,
      modeM: last.m,
      modeK: last.k,
      symmetry: last.symmetry,
    };
  }

  // Smoothly interpolate within the nearest resonant interval (keeping circular orders integer-snapped)
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i];
    const b = table[i + 1];
    if (f >= a.freq && f <= b.freq) {
      const t = (f - a.freq) / Math.max(1, b.freq - a.freq);
      if (shape === 'circular') {
        const pick = t < 0.5 ? a : b;
        return {
          modeN: pick.n,
          modeM: pick.m,
          modeK: round2(lerp(a.k, b.k, t)),
          symmetry: round2(lerp(a.symmetry, b.symmetry, t)),
        };
      }
      return {
        modeN: round2(lerp(a.n, b.n, t)),
        modeM: round2(lerp(a.m, b.m, t)),
        modeK: round2(lerp(a.k, b.k, t)),
        symmetry: round2(lerp(a.symmetry, b.symmetry, t)),
      };
    }
  }

  return { modeN: 3, modeM: 5, modeK: 2, symmetry: -1 };
}

const NOTE_NAMES = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

export function frequencyToMusicalNote(freqHz: number): MusicalNoteInfo {
  const safeHz = Math.max(20, freqHz);
  const midiFloat = 69 + 12 * Math.log2(safeHz / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const noteIdx = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return {
    note: NOTE_NAMES[noteIdx],
    octave,
    cents,
  };
}

export function formatHz(freqHz: number): string {
  if (freqHz >= 1000) {
    return `${Math.round(freqHz).toLocaleString('fr-FR')} Hz`;
  }
  return `${Math.round(freqHz)} Hz`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sanitizePresetName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 32);
}

export function clampParams(params: ChladniParams): ChladniParams {
  return {
    ...params,
    frequencyHz: clamp(params.frequencyHz, 80, 4200),
    modeN: clamp(params.modeN, 0, 8),
    modeM: clamp(params.modeM, 1, 8),
    modeK: clamp(params.modeK, 0, 8),
    symmetry: clamp(params.symmetry, -1, 1),
    amplitude: clamp(params.amplitude, 0, 1.5),
    damping: clamp(params.damping, 0.08, 1.0),
    phaseSpeed: clamp(params.phaseSpeed, 0, 2),
    volumeDensity: clamp(params.volumeDensity, 0.1, 1),
    sliceZ: clamp(params.sliceZ, -0.85, 1.0),
    sand: {
      ...params.sand,
      grainSize: clamp(params.sand.grainSize, 0.5, 3.0),
      roughness: clamp(params.sand.roughness, 0.05, 1.0),
      sparkle: clamp(params.sand.sparkle, 0, 1),
      density: clamp(params.sand.density, 0.25, 1),
      emissiveGlow: clamp(params.sand.emissiveGlow, 0, 1),
    },
  };
}

export const DEFAULT_PRESETS: ChladniPreset[] = [
  {
    id: 'croix-harmonique',
    name: 'Croix harmonique',
    description: 'Mode classique carré (2, 5, 2) très net sur plaque en aluminium noir.',
    params: {
      shape: 'square',
      plateMaterial: 'anodized',
      frequencyHz: 1756,
      modeN: 2,
      modeM: 5,
      modeK: 2,
      symmetry: -1,
      amplitude: 0.65,
      damping: 0.26,
      volumeDensity: 0.72,
      sandPresetId: 'silica-gold',
      preferredView: 'hybrid',
    },
  },
  {
    id: 'etoile-cubique',
    name: 'Étoile cubique 3D',
    description: 'Surface nodale tridimensionnelle symétrique (3, 5, 3) dans la cavité acoustique.',
    params: {
      shape: 'square',
      plateMaterial: 'anodized',
      frequencyHz: 2274,
      modeN: 3,
      modeM: 5,
      modeK: 3,
      symmetry: -1,
      amplitude: 0.75,
      damping: 0.24,
      volumeDensity: 0.85,
      sandPresetId: 'uv-cyan',
      preferredView: 'volume3d',
    },
  },
  {
    id: 'rosace-circulaire',
    name: 'Rosace circulaire',
    description: 'Harmonique radiale de Bessel (4, 2, 3) sur disque de laiton brossé.',
    params: {
      shape: 'circular',
      plateMaterial: 'brass',
      frequencyHz: 1479,
      modeN: 4,
      modeM: 2,
      modeK: 3,
      symmetry: 0,
      amplitude: 0.6,
      damping: 0.28,
      volumeDensity: 0.78,
      sandPresetId: 'quartz-white',
      preferredView: 'hybrid',
    },
  },
  {
    id: 'cathédrale-nodale',
    name: 'Lattice nodal',
    description: 'Maillage acoustique haute fréquence (4, 6, 4) révélant les poches de pression.',
    params: {
      shape: 'square',
      plateMaterial: 'steel',
      frequencyHz: 3840,
      modeN: 4,
      modeM: 6,
      modeK: 4,
      symmetry: 1,
      amplitude: 0.55,
      damping: 0.2,
      volumeDensity: 0.82,
      sandPresetId: 'brass-dust',
      preferredView: 'volume3d',
    },
  },
  {
    id: 'onde-diagonale',
    name: 'Diagonale pure',
    description: 'Basse fréquence fondamentale (1, 3, 1) à larges lignes nodales.',
    params: {
      shape: 'square',
      plateMaterial: 'brass',
      frequencyHz: 564,
      modeN: 1,
      modeM: 3,
      modeK: 1,
      symmetry: -1,
      amplitude: 0.85,
      damping: 0.34,
      volumeDensity: 0.65,
      sandPresetId: 'basalt-dark',
      preferredView: 'flat',
    },
  },
  {
    id: 'corolle-verre',
    name: 'Corolle optique',
    description: 'Mode circulaire délicat (3, 3, 2) sur plateau en verre optique.',
    params: {
      shape: 'circular',
      plateMaterial: 'glass',
      frequencyHz: 2075,
      modeN: 3,
      modeM: 3,
      modeK: 2,
      symmetry: 0.25,
      amplitude: 0.7,
      damping: 0.25,
      volumeDensity: 0.8,
      sandPresetId: 'salt-fine',
      preferredView: 'hybrid',
    },
  },
];

export const INITIAL_PARAMS: ChladniParams = {
  shape: 'square',
  plateMaterial: 'anodized',
  frequencyHz: 1756,
  modeN: 2,
  modeM: 5,
  modeK: 2,
  symmetry: -1,
  amplitude: 0.65,
  damping: 0.26,
  phaseSpeed: 0.85,
  volumeDensity: 0.75,
  sliceZ: 1.0,
  showPlateWave: true,
  showMembrane: false,
  showVolumeSlices: true,
  showVolumeParticles: true,
  showChamberFrame: true,
  sand: { ...SAND_PRESETS[0] },
};
