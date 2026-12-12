// Paste into DevTools (Console) on discord.com/channels/... with the channel open.
// For the last 10 messages, prints who sent them (you / someone else, no names) and which images ScamShield
// would see. No message text, no full image addresses.
(() => {
  const me = document.querySelector('section[aria-label] [class*="panelTitleContainer"]')?.textContent?.trim() || null;
  const items = [...document.querySelectorAll('ol[data-list-id="chat-messages"] li[id^="chat-messages-"]')].slice(-10);
  const authorOf = (li) => {
    for (let cur = li, i = 0; cur && i < 50; i++, cur = cur.previousElementSibling) {
      const u = cur.querySelector('[id^="message-username-"]');
      if (u) return u.textContent.trim();
    }
    return '';
  };
  const rows = items.map((li, i) => {
    const author = authorOf(li);
    const imgs = [...li.querySelectorAll('img')].map((img) => {
      const r = img.getBoundingClientRect();
      let where = '?';
      try {
        const u = new URL(img.currentSrc || img.src);
        where = u.host + u.pathname.split('/').slice(0, 2).join('/');
      } catch {}
      return `${where} ${Math.round(r.width)}x${Math.round(r.height)}${(img.currentSrc || img.src).includes('/attachments/') ? ' [attachments]' : ''}`;
    });
    const bg = [...li.querySelectorAll('[style*="background-image"]')].length;
    return {
      '#': i + 1,
      sender: !me ? 'account name not found' : !author ? 'unknown' : author === me ? 'you' : 'someone else',
      images: imgs.join(' | ') || '-',
      backgroundImages: bg,
    };
  });
  console.table(rows);
  copy(JSON.stringify({ meFound: Boolean(me), rows }));
  return 'ScamShield: copied (no message text, no names)';
})();
