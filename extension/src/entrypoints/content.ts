import { pickAdapter } from '@/content/adapters';
import { startObserver } from '@/content/observer';
import { processMessage } from '@/content/pipeline';
import { PLATFORM_MATCHES } from '@/lib/constants';
import { getSettings, onSettingsChanged } from '@/lib/settings';

export default defineContentScript({
  matches: PLATFORM_MATCHES,
  runAt: 'document_idle',
  async main(ctx) {
    const adapter = pickAdapter(window.location);
    if (!adapter) return;

    let settings = await getSettings();
    onSettingsChanged((s) => (settings = s));

    startObserver(adapter, ctx, {
      isActive: () => settings.consentGiven && settings.enabled && settings.platforms[adapter.platform],
      includeOwn: () => settings.scanOwnMessages,
      onMessages: (msgs) => msgs.forEach((m) => void processMessage(m, () => settings, adapter)),
    });
  },
});
