import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AcousticSynth } from './chladni/audio';
import {
  clampParams,
  DEFAULT_PRESETS,
  formatHz,
  frequencyToMusicalNote,
  INITIAL_PARAMS,
  mapFrequencyToMode,
  SAND_PRESETS,
} from './chladni/physics';
import type { ChladniParams, ChladniPreset, PlateShape, SandConfig, ViewMode } from './chladni/types';
import { ChladniCanvas, type ChladniCanvasHandle } from './components/ChladniCanvas';
import { ControlDock } from './components/ControlDock';

const STORAGE_KEY = 'cymatique_custom_presets_v1';

function loadCustomPresets(): ChladniPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.params);
  } catch {
    return [];
  }
}

export default function App() {
  const canvasRef = useRef<ChladniCanvasHandle | null>(null);
  const synthRef = useRef<AcousticSynth | null>(null);

  const [params, setParams] = useState<ChladniParams>(INITIAL_PARAMS);
  const [viewMode, setViewMode] = useState<ViewMode>('hybrid');
  const [isPlaying, setIsPlaying] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [customPresets, setCustomPresets] = useState<ChladniPreset[]>(loadCustomPresets);
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESETS[0].id);

  const allPresets = useMemo(() => [...DEFAULT_PRESETS, ...customPresets], [customPresets]);
  const noteInfo = useMemo(() => frequencyToMusicalNote(params.frequencyHz), [params.frequencyHz]);

  useEffect(() => {
    synthRef.current = new AcousticSynth();
    return () => {
      synthRef.current?.dispose();
      synthRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (soundEnabled) {
      synthRef.current?.update(params.frequencyHz, params.plateMaterial, params.amplitude);
    }
  }, [soundEnabled, params.frequencyHz, params.plateMaterial, params.amplitude]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // ignore storage quota errors
    }
  }, [customPresets]);

  // Keyboard shortcuts: H toggle dock, Space play/pause, R reset camera, 1/2/3 view mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        canvasRef.current?.resetCamera();
      } else if (e.key === '1') {
        setViewMode('flat');
      } else if (e.key === '2') {
        setViewMode('hybrid');
      } else if (e.key === '3') {
        setViewMode('volume3d');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdateParams = useCallback((patch: Partial<ChladniParams>) => {
    setActivePresetId(null);
    setParams((prev) => clampParams({ ...prev, ...patch }));
  }, []);

  const handleFrequencyChange = useCallback((freqHz: number) => {
    setActivePresetId(null);
    setParams((prev) => {
      const mapped = mapFrequencyToMode(freqHz, prev.shape, prev.plateMaterial);
      return clampParams({
        ...prev,
        frequencyHz: freqHz,
        modeN: mapped.modeN,
        modeM: mapped.modeM,
        modeK: mapped.modeK,
        symmetry: mapped.symmetry,
      });
    });
  }, []);

  const handleShapeChange = useCallback((shape: PlateShape) => {
    setActivePresetId(null);
    setParams((prev) => {
      const mapped = mapFrequencyToMode(prev.frequencyHz, shape, prev.plateMaterial);
      return clampParams({
        ...prev,
        shape,
        modeN: mapped.modeN,
        modeM: mapped.modeM,
        modeK: mapped.modeK,
        symmetry: mapped.symmetry,
      });
    });
  }, []);

  const handleSandChange = useCallback((patch: Partial<SandConfig>) => {
    setParams((prev) => clampParams({ ...prev, sand: { ...prev.sand, ...patch } }));
  }, []);

  const handleSelectSandPreset = useCallback((sand: SandConfig) => {
    setParams((prev) => clampParams({ ...prev, sand: { ...sand, customImageUrl: null } }));
  }, []);

  const handleApplyPreset = useCallback((preset: ChladniPreset) => {
    setActivePresetId(preset.id);
    setParams((prev) => {
      const sandPreset = preset.params.sandPresetId
        ? SAND_PRESETS.find((s) => s.presetId === preset.params.sandPresetId)
        : null;
      return clampParams({
        ...prev,
        ...preset.params,
        sand: sandPreset ? { ...sandPreset, customImageUrl: null } : prev.sand,
      });
    });
    if (preset.params.preferredView) {
      setViewMode(preset.params.preferredView);
    }
  }, []);

  const handleSavePreset = useCallback(
    (name: string) => {
      const id = `custom-${Date.now()}`;
      const newPreset: ChladniPreset = {
        id,
        name,
        description: 'Figure personnalisée enregistrée localement.',
        isCustom: true,
        params: {
          shape: params.shape,
          plateMaterial: params.plateMaterial,
          frequencyHz: params.frequencyHz,
          modeN: params.modeN,
          modeM: params.modeM,
          modeK: params.modeK,
          symmetry: params.symmetry,
          amplitude: params.amplitude,
          damping: params.damping,
          volumeDensity: params.volumeDensity,
          sandPresetId: params.sand.presetId !== 'custom' ? params.sand.presetId : undefined,
          preferredView: viewMode,
        },
      };
      setCustomPresets((prev) => [newPreset, ...prev]);
      setActivePresetId(id);
    },
    [params, viewMode]
  );

  const handleDeletePreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleResetDefaults = useCallback(() => {
    setParams(INITIAL_PARAMS);
    setViewMode('hybrid');
    setActivePresetId(DEFAULT_PRESETS[0].id);
    canvasRef.current?.resetCamera();
  }, []);

  const handleToggleSound = () => {
    if (soundEnabled) {
      synthRef.current?.stop();
      setSoundEnabled(false);
    } else {
      synthRef.current?.start(params.frequencyHz, params.plateMaterial);
      setSoundEnabled(true);
    }
  };

  const handleCapturePng = () => {
    const dataUrl = canvasRef.current?.capturePng();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `chladni-${Math.round(params.frequencyHz)}hz-${viewMode}.png`;
    link.click();
  };

  const modeLabel =
    params.shape === 'circular'
      ? `(${Math.round(params.modeN)}, ${Math.round(params.modeM)}, ${params.modeK.toFixed(1)})`
      : `(${params.modeN.toFixed(1)}, ${params.modeM.toFixed(1)}, ${params.modeK.toFixed(1)})`;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080A0F]">
      {/* Full-viewport 3D GPU WebGL Stage */}
      <div className="absolute inset-0">
        <ChladniCanvas
          ref={canvasRef}
          params={params}
          viewMode={viewMode}
          isPlaying={isPlaying}
        />
      </div>

      {/* Minimal Top-Left Wordmark & Unboxed Frequency Readout */}
      <div className="pointer-events-none fixed left-4 top-4 z-10 flex flex-col gap-0.5 sm:left-6 sm:top-5">
        <h1 className="text-lg font-semibold tracking-tight text-[#ECEFF4] sm:text-xl">
          Cymatique
        </h1>
        <div
          aria-live="polite"
          className="flex flex-wrap items-center gap-x-2 text-xs text-[#9AA5B4]"
        >
          <span className="font-mono tabular-nums text-[#F4BE63]">
            {formatHz(params.frequencyHz)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {noteInfo.note}
            {noteInfo.octave}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Modes {modeLabel}
          </span>
        </div>
      </div>

      {/* Minimal Top-Right View Mode Switcher & Quick Utility Actions */}
      <div className="pointer-events-auto fixed right-4 top-4 z-10 flex items-center gap-2 sm:right-6 sm:top-5">
        <div
          role="group"
          aria-label="Mode de visualisation"
          className="flex items-center rounded-md border border-white/12 bg-[#0c1017]/90 p-0.5"
        >
          {(
            [
              { id: 'flat', label: 'À plat' },
              { id: 'hybrid', label: 'Hybride' },
              { id: 'volume3d', label: 'Volume 3D' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={viewMode === m.id}
              onClick={() => setViewMode(m.id)}
              className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#E2A23F] ${
                viewMode === m.id
                  ? 'bg-[#E2A23F] text-[#0B0E14]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="hidden items-center gap-1 rounded-md border border-white/12 bg-[#0c1017]/90 p-0.5 sm:flex">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Mettre en pause l’onde' : 'Relancer l’onde'}
            title={isPlaying ? 'Pause (Espace)' : 'Lecture (Espace)'}
            className="rounded p-1.5 text-[#CBD5E1] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Couper le son' : 'Activer la tonalité audio'}
            title={soundEnabled ? 'Couper le son' : 'Écouter la fréquence'}
            className={`rounded p-1.5 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#E2A23F] ${
              soundEnabled ? 'text-[#F4BE63]' : 'text-[#CBD5E1] hover:text-white'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => canvasRef.current?.resetCamera()}
            aria-label="Recentrer la caméra"
            title="Recentrer (R)"
            className="rounded p-1.5 text-[#CBD5E1] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCapturePng}
            aria-label="Exporter une capture PNG"
            title="Capturer en PNG"
            className="rounded p-1.5 text-[#CBD5E1] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
          >
            <Camera className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <ControlDock
        params={params}
        viewMode={viewMode}
        collapsed={dockCollapsed}
        onToggleCollapsed={() => setDockCollapsed((c) => !c)}
        onUpdateParams={handleUpdateParams}
        onFrequencyChange={handleFrequencyChange}
        onShapeChange={handleShapeChange}
        onSandChange={handleSandChange}
        onSelectSandPreset={handleSelectSandPreset}
        presets={allPresets}
        activePresetId={activePresetId}
        onApplyPreset={handleApplyPreset}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onResetDefaults={handleResetDefaults}
      />
    </main>
  );
}
