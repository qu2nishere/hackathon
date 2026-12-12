import { afterEach, describe, expect, it } from 'vitest';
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

it('stays transparent over an opaque gradient theme too: the same thin line as on other platforms', () => {
  const host = chat('background-color: rgb(1, 2, 3)', 'background-image: linear-gradient(red, blue)');
  expect(host.style.getPropertyValue('background')).toBe('transparent');
});

it("resets the chat app's styling of the host (card background, padding, shadow)", () => {
  const host = chat('', '');
  for (const p of ['padding', 'border-radius', 'box-shadow', 'margin']) {
    expect(host.style.getPropertyPriority(p)).toBe('important');
  }
});

it('never inserts the scan line inside a horizontal flex-row (Instagram avatar + bubble layout)', () => {
  document.body.innerHTML = `
    <div id="list" style="display: flex; flex-direction: column;">
      <div id="msg-item" style="display: block;">
        <div id="flex-row" style="display: flex; flex-direction: row; align-items: flex-end;">
          <div id="avatar"></div>
          <div id="bubble-col"><div id="article" role="article">hay ác</div></div>
        </div>
      </div>
    </div>`;
  const box = (width: number, height = 40) =>
    () => ({ left: 0, top: 0, right: width, bottom: height, width, height, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  const list = document.getElementById('list')!;
  const msgItem = document.getElementById('msg-item')!;
  const flexRow = document.getElementById('flex-row')!;
  const bubbleCol = document.getElementById('bubble-col')!;
  const article = document.getElementById('article')!;
  list.getBoundingClientRect = box(900, 600);
  msgItem.getBoundingClientRect = box(900, 120);
  flexRow.getBoundingClientRect = box(900, 120);
  // bubbleCol spans >= 78% of container width, yet lives inside a horizontal flex-row
  bubbleCol.getBoundingClientRect = box(840, 120);
  article.getBoundingClientRect = box(100, 36);

  line = new ScanStartLine({ onDrop: () => undefined });
  line.show(article, list, 3);

  const host = document.querySelector<HTMLElement>('[data-scamshield-scan-line="start"]')!;
  expect(host.parentElement).not.toBe(flexRow);
  expect(host.parentElement).toBe(msgItem);
  expect(host.nextElementSibling).toBe(flexRow);
});

it('stays transparent over Messenger wallpaper photo themes (url or translucent gradient overlay)', () => {
  const hostPhoto = chat('background-color: rgb(255, 255, 255)', 'background-image: url("https://scontent.fbcdn.net/avatar-theme.jpg")');
  expect(hostPhoto.style.getPropertyValue('background')).toBe('transparent');

  line?.hide();
  const hostOverlay = chat('background-color: rgb(255, 255, 255)', 'background-image: linear-gradient(to bottom, rgba(200, 230, 201, 0.8), transparent)');
  expect(hostOverlay.style.getPropertyValue('background')).toBe('transparent');
});

it('moves 1 row up cleanly onto the previous sibling instead of treating it as already in place', () => {
  document.body.innerHTML = `<div id="list"><div id="r1" style="width:100%">1</div><div id="r2" style="width:100%">2</div></div>`;
  const list = document.getElementById('list')!;
  const r1 = document.getElementById('r1')!;
  const r2 = document.getElementById('r2')!;
  line = new ScanStartLine({ onDrop: () => undefined });
  line.show(r2, list, 1);
  const host = document.querySelector<HTMLElement>('[data-scamshield-scan-line="start"]')!;
  expect(host.nextElementSibling).toBe(r2);
  expect(host.previousElementSibling).toBe(r1);

  // Move 1 row UP to r1: must move BEFORE r1, not stay below r1
  line.show(r1, list, 2);
  expect(host.nextElementSibling).toBe(r1);
});

it('takes the colour of an opaque message row over a gradient theme (Messenger: no purple band)', () => {
  document.body.innerHTML = `<div id="outer" style="background-image: linear-gradient(purple, blue)"><div id="list">
    <div class="row" style="width:100%;background-color: rgb(255, 255, 255)">a</div>
    <div class="row" style="width:100%;background-color: rgb(255, 255, 255)">b</div></div></div>`;
  const container = document.getElementById('list')!;
  line = new ScanStartLine({ onDrop: () => undefined });
  line.show(container.querySelectorAll<HTMLElement>('.row')[1]!, container, 1);
  const host = document.querySelector<HTMLElement>('[data-scamshield-scan-line="start"]')!;
  expect(host.style.getPropertyValue('background')).toBe('rgb(255, 255, 255)');
});

it('stays see-through next to see-through rows, whatever the list or page background is', () => {
  const host = chat('background-color: rgb(255, 255, 255)', 'background-image: url("https://scontent.fbcdn.net/theme.jpg")');
  expect(host.style.getPropertyValue('background')).toBe('transparent');
});

describe('ScanStartLine stays above its row', () => {
  it('moves back above its row when the app slides other rows in between', async () => {
    document.body.innerHTML = '';
    const list = document.createElement('div');
    const rows = ['a', 'b', 'c'].map((id) => {
      const r = document.createElement('div');
      r.dataset.id = id;
      list.appendChild(r);
      return r;
    });
    document.body.appendChild(list);
    const line = new ScanStartLine({ onDrop: () => undefined });
    line.show(rows[2]!, list, 1);
    const host = list.querySelector('[data-scamshield-scan-line]')!;
    expect(host.nextElementSibling).toBe(rows[2]);
    // React re-orders: row "b" is re-inserted between the line and row "c"
    list.insertBefore(rows[1]!, rows[2]!);
    expect(host.nextElementSibling).toBe(rows[1]);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    await new Promise((r) => setTimeout(r, 0));
    expect(host.nextElementSibling).toBe(rows[2]);
    line.hide();
  });
});
