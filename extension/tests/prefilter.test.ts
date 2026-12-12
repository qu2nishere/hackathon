import { describe, expect, it } from 'vitest';
import { prefilter } from '@/content/prefilter/rules';

describe('prefilter', () => {
  it('bắt tin lừa đảo có dấu', () => {
    const r = prefilter('Bạn cung cấp mã OTP gấp để nhận quà tặng nhé', false, false);
    expect(r.shouldSend).toBe(true);
    expect(r.hits).toEqual(expect.arrayContaining(['sensitive', 'urgency', 'reward_job']));
  });
  it('bắt tin không dấu', () => {
    expect(prefilter('ck gap cho minh 2tr vao stk nay', false, false).shouldSend).toBe(true);
  });
  it('không gửi tin bình thường', () => {
    expect(prefilter('Chiều nay 5h đi ăn lẩu không mày', false, false).shouldSend).toBe(false);
  });
  it('không bắt "ck" nằm trong từ khác', () => {
    expect(prefilter('check giúp mình bài này', false, false).hits).not.toContain('money');
  });
  it('luôn gửi khi có link hoặc ảnh', () => {
    expect(prefilter('xem nè', true, false).shouldSend).toBe(true);
  });
});
