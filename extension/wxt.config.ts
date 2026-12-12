import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'ScamShield - Cảnh báo lừa đảo',
    description:
      'Cảnh báo tin nhắn, hình ảnh và đường link lừa đảo trên Zalo, Messenger, Telegram, Discord.',
    permissions: ['storage'],
    host_permissions: [
      'https://chat.zalo.me/*',
      'https://www.facebook.com/*',
      'https://www.messenger.com/*',
      'https://web.telegram.org/*',
      'https://discord.com/*',
      'http://localhost:8000/*',
      'https://*.hf.space/*', // VERIFY: đổi thành domain server thật khi deploy
    ],
  },
});
