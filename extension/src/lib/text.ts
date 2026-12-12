export function removeDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** Chữ thường + bỏ dấu + gộp khoảng trắng — dùng để so khớp từ khoá. */
export function normalizeForMatch(s: string): string {
  return removeDiacritics(s.toLowerCase()).replace(/\s+/g, ' ').trim();
}

export function textOf(el: Element): string {
  const t = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return t.replace(/\s+\n/g, '\n').trim();
}
