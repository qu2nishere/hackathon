export async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function contentHash(payload: import('./types').AnalyzeRequest): Promise<string> {
  const images = await Promise.all(payload.images.map(async i => [i.mime, await sha256(i.data)]));
  return sha256(JSON.stringify([payload.platform, payload.text, payload.links, images]));
}
