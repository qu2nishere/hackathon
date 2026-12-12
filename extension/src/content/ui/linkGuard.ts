import { normalizeUrl } from '@/content/extract/links';

export function highlightDanger(el: HTMLElement): void {
  el.style.outline = '2px solid #dc2626';
  el.style.outlineOffset = '2px';
  el.style.borderRadius = '8px';
}

/** Chặn click vào link bị gắn cờ, yêu cầu xác nhận. */
export function guardLinks(el: HTMLElement, flaggedUrls: string[]): void {
  const flagged = new Set(flaggedUrls.map((u) => normalizeUrl(u)).filter(Boolean));
  el.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    if (a.dataset.scamshieldGuarded || !flagged.has(normalizeUrl(a.href))) return;
    a.dataset.scamshieldGuarded = '1';
    a.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        // TODO(P1): thay confirm() bằng hộp thoại tự vẽ trong Shadow DOM cho đẹp hơn
        if (window.confirm('ScamShield: Link này có dấu hiệu lừa đảo. Bạn vẫn muốn mở?')) {
          window.open(a.href, '_blank', 'noopener,noreferrer');
        }
      },
      { capture: true },
    );
  });
}
