import { afterEach, expect, it } from 'vitest';
import { ScanStartLine } from '@/content/ui/scanStartLine';

let line: ScanStartLine | undefined;
afterEach(() => {
  line?.hide();
  document.body.innerHTML = '';
});

function chat(outer: string, list: string) {
  document.body.innerHTML = `<div id="outer" style="${outer}"><div id="list" style="${list}">
    <div class="row" style="width:100%">a</div><div class="row" style="width:100%">b</div></div></div>`;
  const container = document.getElementById('list')!;
  line = new ScanStartLine({ onDrop: () => undefined });
  line.show(container.querySelectorAll<HTMLElement>('.row')[1]!, container, 1);
  return document.querySelector<HTMLElement>('[data-scamshield-scan-line="start"]')!;
}

it('stays transparent over a plain background (Zalo: no white box)', () => {
  const host = chat('background-color: rgb(238, 240, 241)', 'background-color: rgb(255, 255, 255)');
  expect(host.style.getPropertyValue('background')).toBe('transparent');
  expect(host.style.getPropertyPriority('background')).toBe('important');
});

it('masks a gradient with the colour behind it (Messenger themes)', () => {
  const host = chat('background-color: rgb(1, 2, 3)', 'background-image: linear-gradient(red, blue)');
  expect(host.style.getPropertyValue('background')).toBe('rgb(1, 2, 3)');
});

it("resets the chat app's styling of the host (card background, padding, shadow)", () => {
  const host = chat('', '');
  for (const p of ['padding', 'border-radius', 'box-shadow', 'margin']) {
    expect(host.style.getPropertyPriority(p)).toBe('important');
  }
});
