export {}; // a module, for top-level await

/**
 * Entry point for the Railway cron service (railway.cron.json): calls the web service's
 * /api/cron/process once with the shared CRON_SECRET, prints the result and exits, so Railway
 * can start it again on the next schedule. CRON_TARGET_URL is the web service's base URL,
 * e.g. http://${{web.RAILWAY_PRIVATE_DOMAIN}}:${{web.PORT}} over Railway's private network.
 */
const base = process.env.CRON_TARGET_URL?.replace(/\/+$/, "");
const secret = process.env.CRON_SECRET;
if (!base || !secret) {
  console.error("Set CRON_TARGET_URL and CRON_SECRET on the cron service.");
  process.exit(1);
}

const response = await fetch(`${base}/api/cron/process`, {
  headers: { Authorization: `Bearer ${secret}` },
  signal: AbortSignal.timeout(10 * 60 * 1000),
});
console.log(`GET /api/cron/process -> ${response.status}`);
console.log(await response.text());
process.exit(response.ok ? 0 : 1);
