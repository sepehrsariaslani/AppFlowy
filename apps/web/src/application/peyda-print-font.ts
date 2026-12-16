let peydaFontPromise: Promise<Uint8Array> | undefined;

export function loadPeydaPrintFont(): Promise<Uint8Array> {
  if (!peydaFontPromise) {
    peydaFontPromise = fetch('/fonts/peyda/Peyda-Regular.ttf', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Peyda print font could not be loaded');
        return new Uint8Array(await response.arrayBuffer());
      })
      .catch((error: unknown) => {
        peydaFontPromise = undefined;
        throw error;
      });
  }

  return peydaFontPromise;
}
