// hashSync.ts — hash nhanh không bảo mật (FNV-1a), chỉ dùng làm ID khi DOM không có ID
export function sha256Sync(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}
