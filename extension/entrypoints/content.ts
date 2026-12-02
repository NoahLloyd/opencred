// Runs on X and LinkedIn. Will add a small opencred mark next to names.
export default defineContentScript({
  matches: ['*://x.com/*', '*://*.linkedin.com/*'],
  main() {},
});
