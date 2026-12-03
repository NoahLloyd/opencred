import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'opencred',
    version: '0.1.0',
    description:
      'Public track records verified by independent AI agents, shown beside matched profiles on X, Bluesky, and LinkedIn.',
    permissions: ['storage'],
    host_permissions: ['https://opencred.ai/*'],
  },
});
