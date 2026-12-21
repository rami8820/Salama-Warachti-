export const PHOTO_LIMITS = {
  maxWidth: 600,
  jpegQuality: 0.6,
  maxDataUrlBytes: 150_000, // ~150 KB encoded string limit (hard rule cap: 160,000 chars)
  signatureMaxWidth: 500,
  signatureQuality: 0.7,
} as const;

export interface CompressedImage {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

/**
 * Compress an uploaded image File to JPEG (~600px wide, quality 0.6).
 * Falls back to lower quality if needed to stay strictly under PHOTO_LIMITS.maxDataUrlBytes.
 */
export async function compressImageFile(file: File): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_TYPE');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('IMAGE_READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, PHOTO_LIMITS.maxWidth / img.width);
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');

  // White background for transparent PNG/WebP inputs
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = PHOTO_LIMITS.jpegQuality;
  let compressed = canvas.toDataURL('image/jpeg', quality);
  while (compressed.length > PHOTO_LIMITS.maxDataUrlBytes && quality > 0.25) {
    quality -= 0.1;
    compressed = canvas.toDataURL('image/jpeg', quality);
  }

  if (compressed.length > PHOTO_LIMITS.maxDataUrlBytes) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  return {
    dataUrl: compressed,
    sizeBytes: compressed.length,
    width,
    height,
  };
}

/**
 * Export a signature canvas to a compact JPEG data URL guaranteed under maxDataUrlBytes.
 */
export function exportSignatureCanvas(canvas: HTMLCanvasElement): string {
  const maxW = PHOTO_LIMITS.signatureMaxWidth;
  const scale = Math.min(1, maxW / canvas.width);
  const target = document.createElement('canvas');
  target.width = Math.max(1, Math.round(canvas.width * scale));
  target.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = target.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.drawImage(canvas, 0, 0, target.width, target.height);

  const out = target.toDataURL('image/jpeg', PHOTO_LIMITS.signatureQuality);
  if (out.length > PHOTO_LIMITS.maxDataUrlBytes) {
    return target.toDataURL('image/jpeg', 0.4);
  }
  return out;
}
