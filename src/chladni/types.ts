export type PlateShape = 'square' | 'circular';

export type ViewMode = 'flat' | 'hybrid' | 'volume3d';

export type PlateMaterialId = 'brass' | 'anodized' | 'steel' | 'glass';

export type SandTexturePattern = 'silica' | 'quartz' | 'crystalline' | 'metallic' | 'basalt' | 'custom';

export interface SandConfig {
  presetId: string;
  name: string;
  pattern: SandTexturePattern;
  primaryColor: string;
  secondaryColor: string;
  grainSize: number; // 0.5 to 3.0
  roughness: number; // 0.05 to 1.0
  sparkle: number; // 0.0 to 1.0
  density: number; // 0.3 to 1.0 (fraction of allocated particles shown)
  emissiveGlow: number; // 0.0 to 1.0
  customImageUrl?: string | null;
}

export interface ChladniParams {
  shape: PlateShape;
  plateMaterial: PlateMaterialId;
  frequencyHz: number;
  modeN: number;
  modeM: number;
  modeK: number;
  symmetry: number; // -1 (antisymmetric) to +1 (symmetric)
  amplitude: number; // 0.0 to 1.5
  damping: number; // 0.05 to 1.0 (controls nodal band crispness)
  phaseSpeed: number; // 0.0 to 2.0
  volumeDensity: number; // 0.1 to 1.0 (3D wave opacity/intensity)
  sliceZ: number; // -1.0 to +1.0 (upper cross-section clip in 3D mode)
  showPlateWave: boolean;
  showMembrane: boolean;
  showVolumeSlices: boolean;
  showVolumeParticles: boolean;
  showChamberFrame: boolean;
  sand: SandConfig;
}

export interface ChladniPreset {
  id: string;
  name: string;
  description: string;
  isCustom?: boolean;
  params: Pick<
    ChladniParams,
    | 'shape'
    | 'frequencyHz'
    | 'modeN'
    | 'modeM'
    | 'modeK'
    | 'symmetry'
    | 'amplitude'
    | 'damping'
    | 'volumeDensity'
    | 'plateMaterial'
  > & {
    sandPresetId?: string;
    preferredView?: ViewMode;
  };
}

export interface PlateMaterialSpec {
  id: PlateMaterialId;
  label: string;
  color: string;
  metalness: number;
  roughness: number;
  stiffnessFactor: number; // Used in resonant frequency calculation
  accentRing: string;
}

export interface MusicalNoteInfo {
  note: string;
  octave: number;
  cents: number;
}
