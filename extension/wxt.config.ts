import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'opencred',
    version: '0.1.0',
    description:
      "Shows a person's opencred public track record beside their name on X, Bluesky and LinkedIn.",
    // No host permissions: the content script runs only on the four sites listed in
    // entrypoints/content.ts, and the opencred.ai API allows any origin (CORS), so the service
    // worker can read it without one.
    permissions: ['storage'],
  },
});
