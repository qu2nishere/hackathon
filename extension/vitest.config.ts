import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing';

export default defineConfig({
  plugins: [WxtVitest({ dev: { server: { port: 3000, strictPort: true } } })],
  test: { environment: 'jsdom' },
});
