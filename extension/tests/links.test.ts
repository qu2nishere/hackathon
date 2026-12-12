import { expect, it } from 'vitest';
import { extractLinks, normalizeUrl } from '@/content/extract/links';

it('ignores plain text and non-web links', () => {
  const el = document.createElement('div');
  el.innerHTML = 'vietcombаnk.com <a href="mailto:user@example.com">mail</a>';
  expect(extractLinks(el)).toEqual([]);
});

it('unwraps Facebook, preserves paths and deduplicates up to five hrefs', () => {
  const el = document.createElement('div');
  for (const href of ['https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.org%2Fa!', 'https://example.org/a!',
    ...Array.from({ length: 6 }, (_, i) => 'https://example.org/' + i)]) {
    el.appendChild(document.createElement('a')).href = href;
  }
  expect(extractLinks(el)).toEqual(['a!', '0', '1', '2', '3'].map(p => 'https://example.org/' + p));
  expect(normalizeUrl('javascript:alert(1)')).toBeNull();
});
