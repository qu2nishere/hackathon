import { describe, expect, it } from 'vitest';
import { extractLinks, normalizeUrl } from '@/content/extract/links';

describe('links', () => {
  it('thêm https cho link trần', () => {
    expect(normalizeUrl('abc.xyz/login')).toBe('https://abc.xyz/login');
  });
  it('giải mã link bọc của Facebook', () => {
    const wrapped = 'https://l.facebook.com/l.php?u=' + encodeURIComponent('http://evil.top/a');
    expect(normalizeUrl(wrapped)).toBe('http://evil.top/a');
  });
  it('bỏ dấu câu cuối và email', () => {
    const div = document.createElement('div');
    expect(extractLinks(div, 'Vào shopee-qua.xyz. Mail: a@gmail.com')).toEqual(['https://shopee-qua.xyz/']);
  });
});
