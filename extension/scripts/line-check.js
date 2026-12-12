// Paste into DevTools (Console) on the chat tab while the green ScamShield line is showing.
// Copies to the clipboard WHERE the line sits and what is around it: sizes, colours and layout only,
// no message text, no names, no image addresses.
(() => {
  const host = document.querySelector('[data-scamshield-scan-line]');
  if (!host) return console.log('Không thấy vạch xanh ScamShield trên trang này.');
  const r = (el) => {
    const b = el.getBoundingClientRect();
    return `${Math.round(b.top)}/${Math.round(b.height)}h/${Math.round(b.width)}w`;
  };
  const cs = (el) => getComputedStyle(el);
  const info = (el) => {
    const s = cs(el);
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') || undefined,
      box: r(el),
      display: s.display,
      flex: s.display.includes('flex') ? s.flexDirection : undefined,
      position: s.position !== 'static' ? s.position : undefined,
      bg: s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? s.backgroundColor : undefined,
      bgImage: s.backgroundImage !== 'none' ? s.backgroundImage.slice(0, 40) : undefined,
      kids: el.children.length,
      marks: el.querySelectorAll('[data-scamshield-mark]').length || undefined,
      textLen: (el.textContent || '').trim().length,
    };
  };
  const parent = host.parentElement;
  const sibs = [...parent.children];
  const i = sibs.indexOf(host);
  const around = sibs.slice(Math.max(0, i - 3), i + 4).map((el) => (el === host ? 'LINE' : info(el)));

  // The ticked message nearest the top = where the line should be.
  const marks = [...document.querySelectorAll('[data-scamshield-mark]')]
    .map((m) => ({ m, top: m.getBoundingClientRect().top }))
    .sort((a, b) => a.top - b.top);
  const ticked = marks.find(({ m }) => {
    const btn = m.shadowRoot && m.shadowRoot.querySelector('button');
    return btn ? btn.getAttribute('aria-checked') === 'true' : true;
  });
  const chain = [];
  if (ticked) {
    for (let cur = ticked.m.parentElement, d = 0; cur && cur !== document.body && d < 25; cur = cur.parentElement, d++) {
      const x = info(cur);
      x.containsLine = cur.contains(host) || undefined;
      x.isLineParent = cur === parent || undefined;
      chain.push(x);
      if (cur === parent) break;
    }
  }
  const out = {
    url: location.host,
    line: { box: r(host), bg: cs(host).backgroundColor, indexInParent: `${i}/${sibs.length}` },
    lineParent: info(parent),
    lineParentParent: parent.parentElement ? info(parent.parentElement) : null,
    around,
    firstTickedTop: ticked ? Math.round(ticked.top) : null,
    tickedChain: chain,
  };
  const json = JSON.stringify(out, null, 1);
  copy(json);
  console.log(`Đã copy ${json.length} ký tự vào clipboard, dán vào chat với Claude.`);
})();
