import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  outDirTemplate: '',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'ScamShield - Cảnh báo lừa đảo',
    description:
      'Cảnh báo tin nhắn, hình ảnh và đường link lừa đảo trên Zalo, Messenger, Instagram, Discord.',
    permissions: ['storage', 'sidePanel', 'scripting'],
    action: {
      default_title: 'ScamShield — Mở bảng bảo vệ',
    },
    host_permissions: [
      'https://chat.zalo.me/*',
      'https://*.facebook.com/*',
      'https://messenger.com/*',
      'https://*.messenger.com/*',
      'https://www.instagram.com/*',
      'https://discord.com/*',
      'https://*.fbcdn.net/*',
      'https://*.fbsbx.com/*',
      'https://*.cdninstagram.com/*',
      'https://cdn.discordapp.com/*',
      'https://media.discordapp.net/*',
      'https://*.zdn.vn/*',
      'http://localhost:8000/*',
      'https://*.hf.space/*', // VERIFY: đổi thành domain server thật khi deploy
    ],
  },
});
