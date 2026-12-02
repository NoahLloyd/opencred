import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'opencred',
    description: 'Public track records, verified by open agents.',
    host_permissions: ['https://opencred.ai/*'],
  },
});
