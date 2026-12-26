import test from 'node:test';
import assert from 'node:assert/strict';
import {
  besselJ,
  getBesselZero,
  evaluateChladni2D,
  evaluateChladni3D,
  computeResonantFrequency,
  mapFrequencyToMode,
  frequencyToMusicalNote,
  clampParams,
  sanitizePresetName,
  INITIAL_PARAMS,
} from './physics';

test('besselJ vanishes at tabulated Bessel zeros', () => {
  for (let n = 0; n <= 4; n++) {
    for (let m = 1; m <= 3; m++) {
      const z = getBesselZero(n, m);
      const val = besselJ(n, z);
      assert.ok(Math.abs(val) < 1e-3, `J_${n}(${z}) should be near 0, got ${val}`);
    }
  }
});

test('square Chladni 2D antisymmetric mode vanishes along the main diagonals', () => {
  const params = { shape: 'square' as const, modeN: 2, modeM: 5, symmetry: -1 };
  for (const t of [-0.8, -0.35, 0, 0.25, 0.75]) {
    const val = evaluateChladni2D(t, t, params);
    assert.ok(Math.abs(val) < 1e-9, `Diagonal nodal line broken at t=${t}: ${val}`);
  }
});

test('circular Chladni 2D vanishes at outer rim r = 1', () => {
  const params = { shape: 'circular' as const, modeN: 3, modeM: 2, symmetry: 0 };
  for (const angle of [0, Math.PI / 5, Math.PI / 2, Math.PI]) {
    const val = evaluateChladni2D(Math.cos(angle), Math.sin(angle), params);
    assert.ok(Math.abs(val) < 2e-3, `Rim boundary should vanish at angle=${angle}: ${val}`);
  }
});

test('3D Chladni cavity field stays bounded and exhibits nodal crossings', () => {
  const params = { shape: 'square' as const, modeN: 2, modeM: 4, modeK: 2, symmetry: -1 };
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = -4; i <= 4; i++) {
    const p = i / 4;
    const v = evaluateChladni3D(p, -p * 0.5, p * 0.75, params);
    assert.ok(Number.isFinite(v));
    minVal = Math.min(minVal, v);
    maxVal = Math.max(maxVal, v);
  }
  assert.ok(minVal < 0 && maxVal > 0, '3D standing wave should cross zero (nodal surfaces)');
  assert.ok(minVal >= -1.2 && maxVal <= 1.2, '3D field should stay normalized');
});

test('resonant frequency increases monotonically with higher mode indices', () => {
  const low = computeResonantFrequency(1, 2, 1, 'square', 'anodized');
  const mid = computeResonantFrequency(2, 4, 2, 'square', 'anodized');
  const high = computeResonantFrequency(4, 6, 4, 'square', 'anodized');
  assert.ok(low < mid && mid < high, `Expected ${low} < ${mid} < ${high}`);
});

test('mapFrequencyToMode maps low to high Hz within valid bounds', () => {
  const lowMode = mapFrequencyToMode(100, 'square', 'anodized');
  const highMode = mapFrequencyToMode(3900, 'square', 'anodized');
  assert.ok(lowMode.modeN + lowMode.modeM < highMode.modeN + highMode.modeM);
  const circMode = mapFrequencyToMode(1200, 'circular', 'brass');
  assert.equal(circMode.modeN, Math.round(circMode.modeN));
  assert.equal(circMode.modeM, Math.round(circMode.modeM));
});

test('frequencyToMusicalNote identifies concert pitch La4 at 440 Hz', () => {
  const info = frequencyToMusicalNote(440);
  assert.equal(info.note, 'La');
  assert.equal(info.octave, 4);
  assert.equal(info.cents, 0);
});

test('clampParams and sanitizePresetName enforce safe ranges', () => {
  const clamped = clampParams({
    ...INITIAL_PARAMS,
    frequencyHz: 99999,
    damping: -1,
    sliceZ: 5,
    sand: { ...INITIAL_PARAMS.sand, grainSize: 20, density: 0 },
  });
  assert.equal(clamped.frequencyHz, 4200);
  assert.equal(clamped.damping, 0.08);
  assert.equal(clamped.sliceZ, 1);
  assert.equal(clamped.sand.grainSize, 3);
  assert.equal(clamped.sand.density, 0.25);
  assert.equal(sanitizePresetName('   Ma   figure   test   '), 'Ma figure test');
});
