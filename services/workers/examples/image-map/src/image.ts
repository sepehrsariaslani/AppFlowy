// Keep images small enough for a workspace text field and the browser bridge.
export async function compactImage(file: File): Promise<string> {
  if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error('invalid_image');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve(); image.onerror = reject; image.src = url;
    });
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
    if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error('invalid_image');
    let scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    for (let attempt = 0; attempt < 18; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', Math.max(.3, .88 - (attempt % 4) * .17));
      if (data.length <= 44000) return data;
      if (attempt % 4 === 3) scale *= .7;
    }
    throw new Error('invalid_image');
  } finally { URL.revokeObjectURL(url); }
}
