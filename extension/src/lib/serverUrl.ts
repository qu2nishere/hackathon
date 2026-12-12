export function isValidServerUrl(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.username || u.password || u.search || u.hash || value.includes('?') || value.includes('#')) return false;
    return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost');
  } catch {
    return false;
  }
}
