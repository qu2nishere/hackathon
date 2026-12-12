import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, IMAGE_QUALITY, MAX_IMAGES } from '@/lib/constants';
import type { ExtMessage, FetchImageReply } from '@/lib/messages';
import type { ImagePayload, ImageRef } from '@/lib/types';

const ALLOWED_MIME = new Set<ImagePayload['mime']>(['image/jpeg', 'image/png', 'image/webp']);

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Chuyển Blob ảnh (dùng cho blob: URL hoặc ảnh dán clipboard) thành ImagePayload gọn nhẹ. */
export async function encodeImageBlob(blob: Blob): Promise<ImagePayload | null> {
  const mime = (ALLOWED_MIME.has(blob.type as ImagePayload['mime']) ? blob.type : 'image/jpeg') as ImagePayload['mime'];
  if (blob.size <= IMAGE_MAX_BYTES) {
    try {
      const dataUrl = await blobToDataUrl(blob);
      const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (data && data.length * 0.75 <= IMAGE_MAX_BYTES) return { data, mime };
    } catch {
      return null;
    }
  }
  return null;
}

async function encodeViaCanvas(img: HTMLImageElement): Promise<ImagePayload | null> {
  if (!img.complete) await img.decode().catch(() => undefined);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
  const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
  if (data.length * 0.75 > IMAGE_MAX_BYTES) return null;
  return { data, mime: 'image/jpeg' };
}

async function encodeOne(ref: ImageRef): Promise<ImagePayload | null> {
  try {
    const viaCanvas = await encodeViaCanvas(ref.el);
    if (viaCanvas) return viaCanvas;
  } catch {
    // Canvas bị tainted do ảnh khác origin → thử các nhánh dự phòng bên dưới
  }

  const src = ref.src || ref.el.currentSrc || ref.el.src;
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
        type: 'FETCH_IMAGE',
        url: src,
      } satisfies ExtMessage)) as FetchImageReply | undefined;
      return reply?.ok ? reply.image : null;
    } catch {
      return null;
    }
  }

  return null;
}

export async function encodeImages(refs: ImageRef[]): Promise<ImagePayload[]> {
  const out: ImagePayload[] = [];
  for (const r of refs.slice(0, MAX_IMAGES)) {
    const p = await encodeOne(r);
    if (p) out.push(p);
  }
  return out;
}
