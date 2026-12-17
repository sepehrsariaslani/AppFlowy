/** Normalize microphone RMS into the 0–1 range used by the voice activity visualizer. */
export function getFloat32InputLevel(samples: Float32Array) {
  if (!samples.length) return 0;

  let sumSquares = 0;

  for (const sample of samples) sumSquares += sample * sample;

  return Math.min(1, Math.sqrt(sumSquares / samples.length) * 5);
}
