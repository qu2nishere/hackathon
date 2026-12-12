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

async function encodeOne(ref: ImageRef, platform: Platform): Promise<ImagePayload | null> {
  if (ref.el) {
    try {
      const viaCanvas = await encodeViaCanvas(ref.el);
      if (viaCanvas) return viaCanvas;
    } catch {
      // Canvas bị tainted do ảnh khác origin → thử các nhánh dự phòng bên dưới
    }
  }

  const src = ref.src || ref.el?.currentSrc || ref.el?.src;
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
  const out: ImagePayload[] = [];
  for (const r of refs.slice(0, MAX_IMAGES)) {
    const p = await encodeOne(r, platform);
    if (p) out.push(p);
  }
  return out;
}
