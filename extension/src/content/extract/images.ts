import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, IMAGE_QUALITY, MAX_IMAGES } from '@/lib/constants';
import type { ExtMessage, FetchImageReply } from '@/lib/messages';
import type { ImagePayload, ImageRef, Platform } from '@/lib/types';

const ALLOWED_MIME = new Set<ImagePayload['mime']>(['image/jpeg', 'image/png', 'image/webp']);

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Vẽ nguồn ảnh lên canvas, co về tối đa IMAGE_MAX_EDGE và nén JPEG ≤ IMAGE_MAX_BYTES. */
function drawAndCompress(source: CanvasImageSource, w: number, h: number): ImagePayload | null {
  if (!w || !h) return null;
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  for (const q of [IMAGE_QUALITY, 0.65, 0.5]) {
    const dataUrl = canvas.toDataURL('image/jpeg', q);
    const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
    if (data && data.length * 0.75 <= IMAGE_MAX_BYTES) {
      return { data, mime: 'image/jpeg' };
    }
  }
  return null;
}

/** Chuyển Blob ảnh (dùng cho blob: URL hoặc ảnh dán clipboard) thành ImagePayload gọn nhẹ. */
export async function encodeImageBlob(blob: Blob): Promise<ImagePayload | null> {
  const isAllowed = ALLOWED_MIME.has(blob.type as ImagePayload['mime']);
  if (isAllowed && blob.size <= IMAGE_MAX_BYTES) {
    try {
      const dataUrl = await blobToDataUrl(blob);
      const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (data && data.length * 0.75 <= IMAGE_MAX_BYTES) {
        return { data, mime: blob.type as ImagePayload['mime'] };
      }
    } catch {
      return null;
    }
  }

  // Ảnh lớn > 1.5MB hoặc định dạng lạ (vd. image/avif) → giải mã và nén lại thành JPEG
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      try {
        return drawAndCompress(bmp, bmp.width, bmp.height);
      } finally {
        bmp.close();
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function encodeViaCanvas(img: HTMLImageElement): Promise<ImagePayload | null> {
  if (!img.complete) await img.decode().catch(() => undefined);
  return drawAndCompress(img, img.naturalWidth, img.naturalHeight);
}

function isCrossOriginHttps(src: string): boolean {
  if (!src.startsWith('https://') || typeof window === 'undefined') return false;
  try {
    return new URL(src).origin !== window.location.origin;
  } catch {
    return false;
  }
}

async function encodeOne(ref: ImageRef, platform: Platform): Promise<ImagePayload | null> {
  const src = ref.src || ref.el?.currentSrc || ref.el?.src || '';
  // Skip synchronous canvas draw on cross-origin CDN images without CORS header: it always taints
  // and blocks the main thread before falling back to FETCH_IMAGE.
  const canReadCanvas = Boolean(ref.el) && (!isCrossOriginHttps(src) || Boolean(ref.el?.crossOrigin));
  if (ref.el && canReadCanvas) {
    try {
      const viaCanvas = await encodeViaCanvas(ref.el);
      if (viaCanvas) return viaCanvas;
    } catch {
      // Canvas bị tainted do ảnh khác origin → thử các nhánh dự phòng bên dưới
    }
  }

  if (!src) return null;

  if (src.startsWith('blob:') || src.startsWith('data:image/')) {
    try {
      const res = await fetch(src);
      if (!res.ok) return null;
      return await encodeImageBlob(await res.blob());
    } catch {
      return null;
    }
  }

  if (src.startsWith('https://')) {
    try {
      const reply = (await browser.runtime.sendMessage({
        type: 'FETCH_IMAGE', platform,
        url: src,
      } satisfies ExtMessage)) as FetchImageReply | undefined;
      return reply?.ok ? reply.image : null;
    } catch {
      return null;
    }
  }

  return null;
}

export async function encodeImages(refs: ImageRef[], platform: Platform): Promise<ImagePayload[]> {
  const results = await Promise.all(refs.slice(0, MAX_IMAGES).map((r) => encodeOne(r, platform)));
  return results.filter((p): p is ImagePayload => p !== null);
}
