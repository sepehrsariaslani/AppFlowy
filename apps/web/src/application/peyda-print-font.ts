let peydaFontPromise: Promise<Uint8Array> | undefined;
let peydaWeightsPromise: Promise<{ medium: Uint8Array; semibold: Uint8Array; bold: Uint8Array }> | undefined;

export function loadPeydaPrintWeights(): Promise<{ medium: Uint8Array; semibold: Uint8Array; bold: Uint8Array }> {
  if (!peydaWeightsPromise) {
    peydaWeightsPromise = Promise.all(['Medium', 'SemiBold', 'Bold'].map(async (weight) => {
      const response = await fetch(`/fonts/peyda/Peyda-${weight}.ttf`, { credentials: 'same-origin' });

      if (!response.ok) throw new Error('Peyda print font could not be loaded');
      return new Uint8Array(await response.arrayBuffer());
    })).then(([medium, semibold, bold]) => ({ medium, semibold, bold })).catch((error: unknown) => {
      peydaWeightsPromise = undefined;
      throw error;
    });
  }

  return peydaWeightsPromise;
}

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
