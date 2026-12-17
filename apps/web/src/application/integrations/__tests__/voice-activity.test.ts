import { getFloat32InputLevel } from '../voice-activity';

describe('microphone volume normalization', () => {
  it('returns zero for silence and empty audio frames', () => {
    expect(getFloat32InputLevel(new Float32Array())).toBe(0);
    expect(getFloat32InputLevel(new Float32Array([0, 0, 0]))).toBe(0);
  });

  it('normalizes microphone RMS into the orb volume range', () => {
    expect(getFloat32InputLevel(new Float32Array([0.1, 0.1, 0.1, 0.1]))).toBeCloseTo(0.5);
    expect(getFloat32InputLevel(new Float32Array([1, 1]))).toBe(1);
  });
});
