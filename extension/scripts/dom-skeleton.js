// Paste into DevTools (Console) on a chat page (chat.zalo.me, messenger.com, instagram.com/direct, discord.com)
// with a conversation open.
// Copies the STRUCTURE of the last messages to the clipboard: no message text, no image addresses.
(() => {
  const SHORT_CODE = /^[/:;\-a-z()<>|]{2,12}$/i; // reaction codes such as /-strong, :>, :-((
  const TIME = /^\d{1,2}:\d{2}$/;
  const keepAttr = (n) => n === 'class' || n === 'role' || n === 'id' || n.startsWith('data-') || n.startsWith('aria-') || n === 'title' || n === 'alt';
  const mask = (v) => v.replace(/\d{4,}/g, '#').slice(0, 80);
  const textOf = (t) => {
    const s = t.trim();
    if (!s) return null;
    if (TIME.test(s)) return '[TIME]';
    if (SHORT_CODE.test(s)) return `[CODE:${s}]`;
    return `[T:${s.length}]`;
  };
  function walk(el, depth) {
    if (depth > 30) return '…';
    if (el.nodeType === 3) return textOf(el.textContent);
    if (el.nodeType !== 1) return null;
    const node = { tag: el.tagName.toLowerCase() };
    for (const a of el.attributes) {
      if (!keepAttr(a.name)) continue;
      node[a.name] = a.name.startsWith('aria-') || a.name === 'title' || a.name === 'alt'
        ? (SHORT_CODE.test(a.value) ? `[CODE:${a.value}]` : `[T:${a.value.length}]`) : mask(a.value);
    }
    if (el.tagName === 'IMG') {
      const r = el.getBoundingClientRect();
      try { node.src = new URL(el.currentSrc || el.src).host || 'blob'; } catch { node.src = '?'; }
      node.box = `${Math.round(r.width)}x${Math.round(r.height)}`;
    }
    const bg = getComputedStyle(el).backgroundImage;
    if (bg && bg !== 'none') node.bg = bg.startsWith('url') ? 'url' : 'gradient';
    const kids = [...el.childNodes].map((c) => walk(c, depth + 1)).filter(Boolean);
    if (kids.length) node.kids = kids;
    return node;
  }
  const grids = [...document.querySelectorAll('[role="main"] [role="grid"], [role="grid"]')];
  const scroll = document.querySelector('#messageViewScroll') // Zalo
    || document.querySelector('ol[data-list-id="chat-messages"]') // Discord
    || grids[grids.length - 1] // Messenger, Instagram Direct
    || document.querySelector('[id*="messageView"]');
  // Fallback (Instagram and unknown layouts): the biggest scrolling area on the right side of the page
  const scrollers = [...document.querySelectorAll('div')].filter((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 50 && r.left >= innerWidth * 0.25 && r.width > 200;
  }).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
  const root = scroll || scrollers[0] || document.querySelector('[role="main"]') || document.body;
  // Landmarks around the chat: role / aria-label / data-* of every ancestor
  const ancestors = [];
  for (let a = root; a && a !== document.body; a = a.parentElement) {
    const info = { tag: a.tagName.toLowerCase() };
    for (const n of ['role', 'aria-label', 'data-pagelet', 'data-testid', 'id']) {
      const v = a.getAttribute(n);
      if (v) info[n] = n === 'aria-label' ? (SHORT_CODE.test(v) ? v : `[T:${v.length}]`) : mask(v);
    }
    ancestors.push(info);
  }
  const allGrids = [...document.querySelectorAll('[role="grid"]')].map((g) => ({ inRoot: root.contains(g), rows: g.querySelectorAll('[role="row"]').length }));
  // The last items of the message list (walk down to the element that has many children)
  let list = root;
  for (let i = 0; i < 8 && list.children.length === 1; i++) list = list.children[0];
  const items = [...list.children].slice(-10);
  const out = {
    url: location.host,
    container: scroll ? { tag: scroll.tagName, id: mask(scroll.id), cls: mask(String(scroll.className)), role: scroll.getAttribute('role') } : null,
    listChildren: list.children.length,
    rootIsScroller: root === scrollers[0],
    ancestors,
    grids: allGrids,
    mains: document.querySelectorAll('[role="main"]').length,
    items: items.map((it) => walk(it, 0)),
  };
  const json = JSON.stringify(out);
  copy(json);
  console.log(`ScamShield: copied ${json.length} characters (structure only). Paste it into the chat with Claude.`);
})();
