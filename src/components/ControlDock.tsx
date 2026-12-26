import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ImagePlus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatHz,
  PLATE_MATERIALS,
  SAND_PRESETS,
  sanitizePresetName,
} from '../chladni/physics';
import type {
  ChladniParams,
  ChladniPreset,
  PlateMaterialId,
  PlateShape,
  SandConfig,
  ViewMode,
} from '../chladni/types';

type DockTab = 'onde' | 'sable' | 'figures';

interface ControlDockProps {
  params: ChladniParams;
  viewMode: ViewMode;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onUpdateParams: (patch: Partial<ChladniParams>) => void;
  onFrequencyChange: (freqHz: number) => void;
  onShapeChange: (shape: PlateShape) => void;
  onSandChange: (patch: Partial<SandConfig>) => void;
  onSelectSandPreset: (sand: SandConfig) => void;
  presets: ChladniPreset[];
  activePresetId: string | null;
  onApplyPreset: (preset: ChladniPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onResetDefaults: () => void;
}

const PLATE_MAT_LIST: PlateMaterialId[] = ['anodized', 'brass', 'steel', 'glass'];

export function ControlDock({
  params,
  viewMode,
  collapsed,
  onToggleCollapsed,
  onUpdateParams,
  onFrequencyChange,
  onShapeChange,
  onSandChange,
  onSelectSandPreset,
  presets,
  activePresetId,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onResetDefaults,
}: ControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('onde');
  const [newPresetName, setNewPresetName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePresetName(newPresetName);
    if (!cleaned) {
      setFormError('Indiquez un nom de figure.');
      return;
    }
    setFormError(null);
    onSavePreset(cleaned);
    setNewPresetName('');
  };

  const handleCustomTextureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Choisissez un fichier image valide.');
      return;
    }
    setFormError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSandChange({
          presetId: 'custom',
          name: file.name.replace(/\.[^.]+$/, '').slice(0, 20) || 'Texture perso',
          pattern: 'custom',
          customImageUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] sm:px-5 sm:pb-4 ${
        collapsed ? 'translate-y-[calc(100%-36px)]' : 'translate-y-0'
      }`}
    >
      {/* Collapse / Expand Handle attached cleanly to top edge of dock */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Afficher les contrôles' : 'Masquer les contrôles'}
        className="pointer-events-auto mb-0 flex items-center gap-1.5 rounded-t-md border border-b-0 border-white/14 bg-[#0c1017]/92 px-3.5 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span className="whitespace-nowrap">
          {collapsed ? 'Afficher les contrôles' : 'Masquer'}
        </span>
      </button>

      {/* Main Solid Dock Surface (no backdrop-filter over WebGL) */}
      <section
        aria-label="Panneau de contrôle acoustique"
        className="pointer-events-auto w-full max-w-[min(920px,96vw)] rounded-lg rounded-t-none border border-white/14 bg-[#0c1017]/94 text-[#ECEFF4] shadow-2xl sm:rounded-t-lg"
      >
        {/* Tab Row + Quick Reset */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2 sm:px-4">
          <div role="tablist" aria-label="Catégories de réglages" className="flex items-center gap-1">
            {(
              [
                { id: 'onde', label: 'Onde et plaque' },
                { id: 'sable', label: 'Texture du sable' },
                { id: 'figures', label: 'Figures' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#E2A23F] ${
                  activeTab === tab.id
                    ? 'bg-[#E2A23F]/18 text-[#F4BE63]'
                    : 'text-[#9AA5B4] hover:bg-white/6 hover:text-[#ECEFF4]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onResetDefaults}
            aria-label="Réinitialiser les paramètres"
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-xs text-[#9AA5B4] transition-colors hover:bg-white/6 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Réinitialiser</span>
          </button>
        </div>

        {/* Active Tab Content */}
        <div className="dock-scroll max-h-[34vh] overflow-y-auto px-3 py-3 sm:max-h-[210px] sm:px-4">
          {activeTab === 'onde' && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-12">
              {/* Primary Frequency & Plate Controls */}
              <div className="flex flex-col gap-2.5 sm:col-span-5">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="slider-freq" className="text-xs font-medium text-[#CBD5E1]">
                      Fréquence excitatrice
                    </label>
                    <span className="font-mono text-xs tabular-nums text-[#F4BE63]">
                      {formatHz(params.frequencyHz)}
                    </span>
                  </div>
                  <input
                    id="slider-freq"
                    type="range"
                    min={80}
                    max={4200}
                    step={1}
                    value={params.frequencyHz}
                    onChange={(e) => onFrequencyChange(Number(e.target.value))}
                    className="cymatic-slider mt-1"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded">
                    {(
                      [
                        { id: 'square', label: 'Carrée' },
                        { id: 'circular', label: 'Circulaire' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onShapeChange(s.id)}
                        className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#E2A23F] ${
                          params.shape === s.id
                            ? 'bg-white/14 text-white'
                            : 'text-[#9AA5B4] hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5" role="group" aria-label="Matériau de la plaque">
                    {PLATE_MAT_LIST.map((matId) => {
                      const spec = PLATE_MATERIALS[matId];
                      const active = params.plateMaterial === matId;
                      return (
                        <button
                          key={matId}
                          type="button"
                          title={spec.label}
                          aria-label={`Plaque en ${spec.label}`}
                          aria-pressed={active}
                          onClick={() => onUpdateParams({ plateMaterial: matId })}
                          className={`h-6 w-6 rounded-full border transition-transform focus-visible:outline-2 focus-visible:outline-[#E2A23F] ${
                            active ? 'scale-110 border-[#F4BE63]' : 'border-white/25 hover:scale-105'
                          }`}
                          style={{ backgroundColor: spec.color }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Modal Indices n, m, k & Symmetry */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:col-span-4">
                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-n" className="text-[#9AA5B4]">
                      Mode n
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {params.shape === 'circular' ? Math.round(params.modeN) : params.modeN.toFixed(1)}
                    </span>
                  </div>
                  <input
                    id="slider-n"
                    type="range"
                    min={0}
                    max={7}
                    step={params.shape === 'circular' ? 1 : 0.05}
                    value={params.modeN}
                    onChange={(e) => onUpdateParams({ modeN: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-m" className="text-[#9AA5B4]">
                      Mode m
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {params.shape === 'circular' ? Math.round(params.modeM) : params.modeM.toFixed(1)}
                    </span>
                  </div>
                  <input
                    id="slider-m"
                    type="range"
                    min={1}
                    max={params.shape === 'circular' ? 5 : 7}
                    step={params.shape === 'circular' ? 1 : 0.05}
                    value={params.modeM}
                    onChange={(e) => onUpdateParams({ modeM: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-k" className="text-[#9AA5B4]">
                      Mode 3D k
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {params.modeK.toFixed(1)}
                    </span>
                  </div>
                  <input
                    id="slider-k"
                    type="range"
                    min={0}
                    max={6}
                    step={0.1}
                    value={params.modeK}
                    onChange={(e) => onUpdateParams({ modeK: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-sym" className="text-[#9AA5B4]">
                      Symétrie
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {params.symmetry.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-sym"
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={params.symmetry}
                    onChange={(e) => onUpdateParams({ symmetry: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>
              </div>

              {/* Amplitude, Damping & Slice Z */}
              <div className="flex flex-col gap-2 sm:col-span-3">
                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-amp" className="text-[#9AA5B4]">
                      Amplitude
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {Math.round(params.amplitude * 100)}%
                    </span>
                  </div>
                  <input
                    id="slider-amp"
                    type="range"
                    min={0}
                    max={1.4}
                    step={0.02}
                    value={params.amplitude}
                    onChange={(e) => onUpdateParams({ amplitude: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-slice" className="text-[#9AA5B4]">
                      {viewMode === 'flat' ? 'Finesse nodale' : 'Coupe verticale'}
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {viewMode === 'flat'
                        ? `${Math.round((1 - params.damping) * 100)}%`
                        : `${Math.round(((params.sliceZ + 1) / 2) * 100)}%`}
                    </span>
                  </div>
                  {viewMode === 'flat' ? (
                    <input
                      id="slider-slice"
                      type="range"
                      min={0.08}
                      max={0.8}
                      step={0.01}
                      value={params.damping}
                      onChange={(e) => onUpdateParams({ damping: Number(e.target.value) })}
                      className="cymatic-slider"
                    />
                  ) : (
                    <input
                      id="slider-slice"
                      type="range"
                      min={-0.85}
                      max={1.0}
                      step={0.02}
                      value={params.sliceZ}
                      onChange={(e) => onUpdateParams({ sliceZ: Number(e.target.value) })}
                      className="cymatic-slider"
                    />
                  )}
                </div>
              </div>

              {/* Layer Toggles Row */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/8 pt-2.5 sm:col-span-12">
                <span className="text-xs text-[#6F7C8E]">Couches :</span>
                {(
                  [
                    { key: 'showPlateWave', label: 'Onde sur plaque' },
                    { key: 'showVolumeSlices', label: 'Couches 3D' },
                    { key: 'showVolumeParticles', label: 'Nuage nodal 3D' },
                    { key: 'showMembrane', label: 'Membrane' },
                    { key: 'showChamberFrame', label: 'Cadre acoustique' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center gap-1.5 text-xs text-[#CBD5E1] hover:text-white"
                  >
                    <input
                      type="checkbox"
                      checked={params[item.key]}
                      onChange={(e) => onUpdateParams({ [item.key]: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#E2A23F]"
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'sable' && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-12">
              {/* Presets & Upload */}
              <div className="flex flex-col gap-2.5 sm:col-span-6">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {SAND_PRESETS.map((preset) => {
                    const active = params.sand.presetId === preset.presetId;
                    return (
                      <button
                        key={preset.presetId}
                        type="button"
                        onClick={() => onSelectSandPreset(preset)}
                        className={`flex items-center gap-2 rounded border px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-[#E2A23F] ${
                          active
                            ? 'border-[#E2A23F] bg-[#E2A23F]/14 text-white'
                            : 'border-white/10 bg-white/4 text-[#CBD5E1] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                          style={{
                            background: `linear-gradient(135deg, ${preset.primaryColor}, ${preset.secondaryColor})`,
                          }}
                        />
                        <span className="truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <label className="flex items-center gap-1.5 text-xs text-[#9AA5B4]">
                    <span>Clair</span>
                    <input
                      type="color"
                      aria-label="Couleur principale du sable"
                      value={params.sand.primaryColor}
                      onChange={(e) => onSandChange({ primaryColor: e.target.value, presetId: 'custom' })}
                      className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-[#9AA5B4]">
                    <span>Ombre</span>
                    <input
                      type="color"
                      aria-label="Couleur secondaire du sable"
                      value={params.sand.secondaryColor}
                      onChange={(e) => onSandChange({ secondaryColor: e.target.value, presetId: 'custom' })}
                      className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                  </label>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleCustomTextureUpload}
                    className="hidden"
                    aria-label="Importer une image de texture de sable"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded border border-white/16 bg-white/6 px-2.5 py-1 text-xs text-[#ECEFF4] transition-colors hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span className="whitespace-nowrap">Importer une texture</span>
                  </button>
                  {params.sand.customImageUrl && (
                    <button
                      type="button"
                      onClick={() => onSelectSandPreset(SAND_PRESETS[0])}
                      aria-label="Retirer la texture importée"
                      className="flex items-center gap-1 text-xs text-[#9AA5B4] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Retirer</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Granular Texture Sliders */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:col-span-6">
                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-grain" className="text-[#9AA5B4]">
                      Taille des grains
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {params.sand.grainSize.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-grain"
                    type="range"
                    min={0.5}
                    max={2.6}
                    step={0.05}
                    value={params.sand.grainSize}
                    onChange={(e) => onSandChange({ grainSize: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-density" className="text-[#9AA5B4]">
                      Quantité de sable
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {Math.round(params.sand.density * 100)}%
                    </span>
                  </div>
                  <input
                    id="slider-density"
                    type="range"
                    min={0.25}
                    max={1.0}
                    step={0.05}
                    value={params.sand.density}
                    onChange={(e) => onSandChange({ density: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-sparkle" className="text-[#9AA5B4]">
                      Éclat minéral
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {Math.round(params.sand.sparkle * 100)}%
                    </span>
                  </div>
                  <input
                    id="slider-sparkle"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={params.sand.sparkle}
                    onChange={(e) => onSandChange({ sparkle: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-glow" className="text-[#9AA5B4]">
                      Intensité volumétrique
                    </label>
                    <span className="font-mono tabular-nums text-[#ECEFF4]">
                      {Math.round(params.volumeDensity * 100)}%
                    </span>
                  </div>
                  <input
                    id="slider-glow"
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={params.volumeDensity}
                    onChange={(e) => onUpdateParams({ volumeDensity: Number(e.target.value) })}
                    className="cymatic-slider"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs text-[#F59E0B] sm:col-span-12" role="alert">
                  {formError}
                </p>
              )}
            </div>
          )}

          {activeTab === 'figures' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {presets.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`group flex items-start justify-between gap-2 rounded border px-3 py-2 transition-colors ${
                        active
                          ? 'border-[#E2A23F] bg-[#E2A23F]/14'
                          : 'border-white/10 bg-white/4 hover:border-white/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className="flex min-w-0 flex-1 flex-col items-start text-left focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
                      >
                        <span className="truncate text-xs font-medium text-[#ECEFF4]">
                          {preset.name}
                        </span>
                        <span className="mt-0.5 font-mono text-[11px] tabular-nums text-[#9AA5B4]">
                          {formatHz(preset.params.frequencyHz)} · ({preset.params.modeN}, {preset.params.modeM}, {preset.params.modeK})
                        </span>
                      </button>
                      {preset.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeletePreset(preset.id)}
                          aria-label={`Supprimer la figure ${preset.name}`}
                          className="shrink-0 p-1 text-[#6F7C8E] hover:text-rose-400 focus-visible:outline-2 focus-visible:outline-[#E2A23F]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSaveSubmit} className="flex flex-wrap items-center gap-2 border-t border-white/8 pt-2.5">
                <label htmlFor="preset-name-input" className="sr-only">
                  Nom de la nouvelle figure
                </label>
                <input
                  id="preset-name-input"
                  type="text"
                  value={newPresetName}
                  onChange={(e) => {
                    setNewPresetName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Nommer la figure actuelle…"
                  className="min-w-[180px] flex-1 rounded border border-white/16 bg-white/6 px-3 py-1.5 text-xs text-[#ECEFF4] placeholder-[#6F7C8E] focus:border-[#E2A23F] focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-[#E2A23F] px-3.5 py-1.5 text-xs font-medium text-[#0B0E14] transition-colors hover:bg-[#F4BE63] focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Enregistrer</span>
                </button>
                {formError && (
                  <p className="w-full text-xs text-[#F59E0B]" role="alert">
                    {formError}
                  </p>
                )}
              </form>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
