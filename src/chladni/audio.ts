import type { PlateMaterialId } from './types';

/**
 * Pure Web Audio API harmonic synthesizer representing the resonant tone of
 * the vibrating Chladni plate (muted by default, safe fade-in/out).
 */
export class AcousticSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private primaryOsc: OscillatorNode | null = null;
  private harmonicOsc: OscillatorNode | null = null;
  private harmonicGain: GainNode | null = null;
  private enabled = false;

  public start(freqHz: number, material: PlateMaterialId): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);

      this.primaryOsc = this.ctx.createOscillator();
      this.primaryOsc.type = 'sine';
      this.primaryOsc.connect(this.masterGain);

      this.harmonicGain = this.ctx.createGain();
      this.harmonicGain.gain.value = 0.14;
      this.harmonicGain.connect(this.masterGain);

      this.harmonicOsc = this.ctx.createOscillator();
      this.harmonicOsc.type = 'triangle';
      this.harmonicOsc.connect(this.harmonicGain);

      this.primaryOsc.start();
      this.harmonicOsc.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    this.enabled = true;
    this.update(freqHz, material, 0.7);
  }

  public update(freqHz: number, material: PlateMaterialId, amplitude: number): void {
    if (!this.ctx || !this.masterGain || !this.primaryOsc || !this.harmonicOsc || !this.harmonicGain) {
      return;
    }
    const now = this.ctx.currentTime;
    // Clamp audible frequency into a pleasant resonant acoustic range
    const safeFreq = Math.max(85, Math.min(2400, freqHz));
    const overtoneRatio =
      material === 'brass' ? 2.0 : material === 'steel' ? 2.41 : material === 'glass' ? 2.75 : 1.5;

    this.primaryOsc.frequency.setTargetAtTime(safeFreq, now, 0.04);
    this.harmonicOsc.frequency.setTargetAtTime(Math.min(4800, safeFreq * overtoneRatio), now, 0.04);
    this.harmonicGain.gain.setTargetAtTime(
      material === 'glass' ? 0.09 : material === 'brass' ? 0.16 : 0.12,
      now,
      0.06
    );
    const targetGain = this.enabled ? Math.min(0.14, 0.04 + amplitude * 0.07) : 0;
    this.masterGain.gain.setTargetAtTime(targetGain, now, 0.05);
  }

  public stop(): void {
    this.enabled = false;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  public dispose(): void {
    this.stop();
    if (this.primaryOsc) {
      try {
        this.primaryOsc.stop();
      } catch {
        // ignore if already stopped
      }
      this.primaryOsc.disconnect();
      this.primaryOsc = null;
    }
    if (this.harmonicOsc) {
      try {
        this.harmonicOsc.stop();
      } catch {
        // ignore if already stopped
      }
      this.harmonicOsc.disconnect();
      this.harmonicOsc = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
