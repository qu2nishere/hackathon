/**
 * Dragging the green start line (content/ui/scanStartLine.ts).
 * Bug 12/12/2026: Messenger re-rendered the list during the edge auto-scroll and removed the label, the
 * release never reached it, and the chat kept scrolling up forever.
 */
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest';
import { ScanStartLine } from '@/content/ui/scanStartLine';

const attach = HTMLElement.prototype.attachShadow;
let onDrop: Mock<(clientY: number) => void>;
let line: ScanStartLine;
let container: HTMLElement;
let rows: HTMLElement[];
let now = 0;

function pointer(type: string, y: number, buttons = 1): Event {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, clientY: y, button: 0, buttons });
  Object.defineProperty(e, 'pointerId', { value: 7 });
  Object.defineProperty(e, 'pointerType', { value: 'mouse' });
  return e;
}

const lineHost = () => container.querySelector<HTMLElement>('[data-scamshield-scan-line="start"]')!;
const label = () => lineHost().shadowRoot!.querySelector<HTMLElement>('.label')!;
const ghost = () => document.querySelector<HTMLElement>('[data-scamshield-scan-line="overlay"]')!
  .shadowRoot!.querySelector<HTMLElement>('.ghost')!;
const dragging = () => ghost().style.display === 'flex';

async function startDrag(): Promise<void> {
  label().dispatchEvent(pointer('pointerdown', 300));
  label().dispatchEvent(pointer('pointermove', 20)); // dragged to the top edge
  await vi.advanceTimersByTimeAsync(50);
  expect(dragging()).toBe(true);
}

beforeEach(() => {
  vi.useFakeTimers();
  now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  // Closed shadow roots in production; open them so the test can reach the label.
  vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement, init) {
    return attach.call(this, { ...init, mode: 'open' });
  });
  container = document.createElement('div');
  rows = [0, 1, 2].map((i) => {
    const r = document.createElement('div');
    r.textContent = `tin ${i}`;
    container.append(r);
    return r;
  });
  document.body.append(container);
  onDrop = vi.fn<(clientY: number) => void>();
  line = new ScanStartLine({ onDrop });
  line.show(rows[1]!, container, 2);
});

afterEach(() => {
  line.hide();
  container.remove();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('ends the drag on a release outside the label, even after the chat app removed the label', async () => {
  await startDrag();
  lineHost().remove(); // Messenger re-rendered the list while auto-scrolling
  window.dispatchEvent(pointer('pointerup', 20, 0));
  expect(dragging()).toBe(false);
  expect(onDrop).toHaveBeenCalledWith(20);
});

it('ends the drag when a mouse move shows that no button is held (release was missed)', async () => {
  await startDrag();
  window.dispatchEvent(pointer('pointermove', 400, 0));
  expect(dragging()).toBe(false);
  expect(onDrop).toHaveBeenCalledTimes(1);
});

it('Escape, leaving the tab or the window cancel the drag without moving the start', async () => {
  await startDrag();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(dragging()).toBe(false);
  await startDrag();
  window.dispatchEvent(new Event('blur'));
  expect(dragging()).toBe(false);
  expect(onDrop).not.toHaveBeenCalled();
});

it('stops by itself when no pointer event arrives for a long time', async () => {
  await startDrag();
  now += 7000;
  await vi.advanceTimersByTimeAsync(100);
  expect(dragging()).toBe(false);
  expect(onDrop).not.toHaveBeenCalled();
});

it('no longer listens to the window after the drag', async () => {
  await startDrag();
  window.dispatchEvent(pointer('pointerup', 20, 0));
  window.dispatchEvent(pointer('pointermove', 500, 1));
  window.dispatchEvent(pointer('pointerup', 500, 0));
  expect(dragging()).toBe(false);
  expect(onDrop).toHaveBeenCalledTimes(1);
});

it('does not move the line while it is being dragged', async () => {
  await startDrag();
  line.show(rows[2]!, container, 1); // the observer runs during the drag
  expect(lineHost().nextElementSibling).toBe(rows[1]);
  window.dispatchEvent(pointer('pointerup', 20, 0));
  line.show(rows[2]!, container, 1);
  expect(lineHost().nextElementSibling).toBe(rows[2]);
});
