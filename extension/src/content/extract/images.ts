import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, IMAGE_QUALITY, MAX_IMAGES } from '@/lib/constants';
import type { ImagePayload, ImageRef } from '@/lib/types';

async function encodeOne(ref: ImageRef): Promise<ImagePayload | null> {
  const img = ref.el;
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
  try {
    const dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
    const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
    if (data.length * 0.75 > IMAGE_MAX_BYTES) return null;
    return { data, mime: 'image/jpeg' };
  } catch {
    // Canvas bị "tainted" do ảnh khác origin không có CORS. TODO(P1): fetch qua service worker.
    return null;
  }
}

export async function encodeImages(refs: ImageRef[]): Promise<ImagePayload[]> {
  const out: ImagePayload[] = [];
  for (const r of refs.slice(0, MAX_IMAGES)) {
    const p = await encodeOne(r);
    if (p) out.push(p);
  }
  return out;
}
