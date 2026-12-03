import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

process.env.PLAYWRIGHT_BROWSERS_PATH = '/Users/noah/Library/Caches/ms-playwright';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('/Users/noah/cg/web/node_modules/playwright'));
} catch {
  ({ chromium } = require('/Users/noah/cg/web/node_modules/@playwright/test'));
}

const ROOT = '/Users/noah/opencred';
const EXT_OUT = path.join(ROOT, 'extension/.output/chrome-mv3');
const AVATARS_DIR = path.join(ROOT, 'web/public/avatars');
const VERIFY_DIR = path.join(ROOT, '.verify');
const CONTENT_SCRIPT_PATH = path.join(EXT_OUT, 'content-scripts/content.js');

fs.mkdirSync(VERIFY_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function buildXFixtureHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Home / X</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #000000;
      color: #E7E9EA;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; text-decoration: none; }
    .x-layout {
      display: grid;
      grid-template-columns: 275px 600px 350px;
      justify-content: center;
      min-height: 100vh;
      max-width: 1265px;
      margin: 0 auto;
    }
    .x-left {
      padding: 12px 16px 0 24px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .x-logo {
      width: 46px;
      height: 46px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 6px;
    }
    .x-nav-item {
      display: flex;
      align-items: center;
      gap: 18px;
      padding: 11px 14px;
      border-radius: 999px;
      font-size: 19px;
      font-weight: 400;
      color: #E7E9EA;
    }
    .x-nav-item.active { font-weight: 700; }
    .x-post-btn {
      margin-top: 14px;
      width: 215px;
      height: 48px;
      border-radius: 999px;
      background: #EFF3F4;
      color: #0F1419;
      font-size: 16px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .x-center {
      border-left: 1px solid #2F3336;
      border-right: 1px solid #2F3336;
      min-height: 100vh;
    }
    .x-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      height: 53px;
      border-bottom: 1px solid #2F3336;
      position: sticky;
      top: 0;
      background: rgba(0, 0, 0, 0.85);
      backdrop-filter: blur(12px);
    }
    .x-tab {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      font-weight: 500;
      color: #71767B;
      position: relative;
    }
    .x-tab.active {
      color: #E7E9EA;
      font-weight: 700;
    }
    .x-tab.active::after {
      content: "";
      position: absolute;
      bottom: 0;
      width: 56px;
      height: 4px;
      border-radius: 999px;
      background: #1D9BF0;
    }
    .x-tweet {
      display: flex;
      gap: 12px;
      padding: 14px 16px;
      border-bottom: 1px solid #2F3336;
    }
    .x-avatar {
      width: 40px;
      height: 40px;
      border-radius: 999px;
      object-fit: cover;
      flex-shrink: 0;
      background: #16181C;
    }
    .x-tweet-body {
      flex: 1;
      min-width: 0;
    }
    .x-user-header {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: nowrap;
      line-height: 20px;
      font-size: 15px;
    }
    .x-name-group {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .x-rnw-col {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .x-name-link {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-weight: 700;
      color: #E7E9EA;
    }
    .x-handle-row {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: #71767B;
      font-size: 15px;
      margin-left: 3px;
    }
    .x-text {
      margin: 4px 0 10px;
      font-size: 15px;
      line-height: 21px;
      color: #E7E9EA;
      white-space: pre-line;
    }
    .x-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      max-width: 425px;
      color: #71767B;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      margin-top: 6px;
    }
    .x-action {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .x-right {
      padding: 10px 24px 0 28px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .x-search {
      height: 42px;
      border-radius: 999px;
      background: #202327;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 0 16px;
      color: #71767B;
      font-size: 15px;
    }
    .x-card {
      border: 1px solid #2F3336;
      border-radius: 16px;
      padding: 14px 16px;
    }
    .x-card h2 {
      margin: 0 0 12px;
      font-size: 19px;
      font-weight: 800;
      color: #E7E9EA;
    }
    .x-trend {
      padding: 9px 0;
    }
    .x-trend-meta {
      font-size: 13px;
      color: #71767B;
    }
    .x-trend-title {
      font-size: 15px;
      font-weight: 700;
      color: #E7E9EA;
      margin: 2px 0;
    }
  </style>
</head>
<body>
  <div class="x-layout">
    <aside class="x-left">
      <div class="x-logo">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="#E7E9EA"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
      </div>
      <div class="x-nav-item active">Home</div>
      <div class="x-nav-item">Explore</div>
      <div class="x-nav-item">Notifications</div>
      <div class="x-nav-item">Messages</div>
      <div class="x-nav-item">Bookmarks</div>
      <div class="x-nav-item">Profile</div>
      <div class="x-post-btn">Post</div>
    </aside>

    <main class="x-center">
      <div class="x-tabs">
        <div class="x-tab active">For you</div>
        <div class="x-tab">Following</div>
      </div>

      <article class="x-tweet" data-test-tweet="sam">
        <img class="x-avatar" src="/avatars/sam-altman.jpg" alt="Sam Altman" />
        <div class="x-tweet-body">
          <div class="x-user-header" data-testid="User-Name">
            <div class="x-name-group">
              <div class="x-rnw-col">
                <a class="x-name-link" href="/sama" role="link">
                  <span>Sam Altman</span>
                  <svg viewBox="0 0 22 22" width="16" height="16" fill="#1D9BF0" aria-label="Verified account"><path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>
                </a>
              </div>
            </div>
            <div class="x-handle-row">
              <a href="/sama" role="link"><span>@sama</span></a>
              <span>·</span>
              <a href="/sama/status/1901"><time>2h</time></a>
            </div>
          </div>
          <p class="x-text">Shipping faster inference across the API today. Reasoning models at a fraction of last year's latency unlock a totally different class of developer tools.</p>
          <div class="x-actions">
            <span class="x-action">1.2K</span>
            <span class="x-action">2.9K</span>
            <span class="x-action">23.4K</span>
            <span class="x-action">4.7M</span>
          </div>
        </div>
      </article>

      <article class="x-tweet" data-test-tweet="thiel">
        <img class="x-avatar" src="/avatars/peter-thiel.jpg" alt="Peter Thiel" />
        <div class="x-tweet-body">
          <div class="x-user-header" data-testid="User-Name">
            <div class="x-name-group">
              <div class="x-rnw-col">
                <a class="x-name-link" href="/peterthiel" role="link">
                  <span>Peter Thiel</span>
                  <svg viewBox="0 0 22 22" width="16" height="16" fill="#1D9BF0" aria-label="Verified account"><path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>
                </a>
              </div>
            </div>
            <div class="x-handle-row">
              <a href="/peterthiel" role="link"><span>@peterthiel</span></a>
              <span>·</span>
              <a href="/peterthiel/status/1902"><time>4h</time></a>
            </div>
          </div>
          <p class="x-text">Competition is for losers. Real progress comes from vertical breakthroughs that move from zero to one rather than copying what already works.</p>
          <div class="x-actions">
            <span class="x-action">642</span>
            <span class="x-action">1.4K</span>
            <span class="x-action">11.8K</span>
            <span class="x-action">1.9M</span>
          </div>
        </div>
      </article>

      <article class="x-tweet" data-test-tweet="cramer">
        <img class="x-avatar" src="/avatars/jim-cramer.jpg" alt="Jim Cramer" />
        <div class="x-tweet-body">
          <div class="x-user-header" data-testid="User-Name">
            <div class="x-name-group">
              <div class="x-rnw-col">
                <a class="x-name-link" href="/jimcramer" role="link">
                  <span>Jim Cramer</span>
                  <svg viewBox="0 0 22 22" width="16" height="16" fill="#1D9BF0" aria-label="Verified account"><path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>
                </a>
              </div>
            </div>
            <div class="x-handle-row">
              <a href="/jimcramer" role="link"><span>@jimcramer</span></a>
              <span>·</span>
              <a href="/jimcramer/status/1903"><time>5h</time></a>
            </div>
          </div>
          <p class="x-text">Semiconductor demand is broadening beyond hyperscalers right into the close. Watch the guidance numbers tonight on Mad Money.</p>
          <div class="x-actions">
            <span class="x-action">930</span>
            <span class="x-action">480</span>
            <span class="x-action">4.1K</span>
            <span class="x-action">812K</span>
          </div>
        </div>
      </article>

      <article class="x-tweet" data-test-tweet="elon">
        <img class="x-avatar" src="/avatars/elon-musk.jpg" alt="Elon Musk" />
        <div class="x-tweet-body">
          <div class="x-user-header" data-testid="User-Name">
            <div class="x-name-group">
              <div class="x-rnw-col">
                <a class="x-name-link" href="/elonmusk" role="link">
                  <span>Elon Musk</span>
                  <svg viewBox="0 0 22 22" width="16" height="16" fill="#1D9BF0" aria-label="Verified account"><path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>
                </a>
              </div>
            </div>
            <div class="x-handle-row">
              <a href="/elonmusk" role="link"><span>@elonmusk</span></a>
              <span>·</span>
              <a href="/elonmusk/status/1904"><time>6h</time></a>
            </div>
          </div>
          <p class="x-text">Unsupervised FSD rollout in Austin is scaling rapidly. Cybercab production line tooling is ahead of schedule for next year.</p>
          <div class="x-actions">
            <span class="x-action">8.4K</span>
            <span class="x-action">12.1K</span>
            <span class="x-action">94.6K</span>
            <span class="x-action">18.3M</span>
          </div>
        </div>
      </article>
    </main>

    <aside class="x-right">
      <div class="x-search">Search</div>
      <div class="x-card">
        <h2>What's happening</h2>
        <div class="x-trend">
          <div class="x-trend-meta">Technology · Trending</div>
          <div class="x-trend-title">Agent Evaluations</div>
          <div class="x-trend-meta">14.2K posts</div>
        </div>
        <div class="x-trend">
          <div class="x-trend-meta">Science · Trending</div>
          <div class="x-trend-title">Open Benchmarks</div>
          <div class="x-trend-meta">8,420 posts</div>
        </div>
        <div class="x-trend">
          <div class="x-trend-meta">Business · Trending</div>
          <div class="x-trend-title">Semiconductors</div>
          <div class="x-trend-meta">22.9K posts</div>
        </div>
      </div>
    </aside>
  </div>
</body>
</html>`;
}

function buildLinkedInFixtureHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Feed | LinkedIn</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #F4F2EE;
      color: rgba(0, 0, 0, 0.9);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; text-decoration: none; }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .li-nav {
      height: 52px;
      background: #FFFFFF;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08);
      display: flex;
      align-items: center;
      justify-content: center;
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .li-nav-inner {
      width: 1128px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .li-nav-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .li-logo {
      width: 34px;
      height: 34px;
      border-radius: 4px;
      background: #0A66C2;
      color: #FFFFFF;
      font-weight: 800;
      font-size: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      letter-spacing: -0.04em;
    }
    .li-search {
      width: 280px;
      height: 34px;
      border-radius: 4px;
      background: #EDF3F8;
      padding: 0 12px;
      display: flex;
      align-items: center;
      font-size: 13.5px;
      color: rgba(0, 0, 0, 0.6);
    }
    .li-nav-links {
      display: flex;
      align-items: center;
      gap: 28px;
      font-size: 12px;
      color: rgba(0, 0, 0, 0.6);
    }
    .li-nav-links .active {
      color: rgba(0, 0, 0, 0.9);
      font-weight: 600;
    }
    .li-grid {
      width: 1128px;
      margin: 22px auto 0;
      display: grid;
      grid-template-columns: 225px 555px 300px;
      gap: 24px;
      align-items: start;
    }
    .li-card {
      background: #FFFFFF;
      border: 1px solid rgba(0, 0, 0, 0.08);
      border-radius: 8px;
      overflow: hidden;
    }
    .li-profile-banner {
      height: 56px;
      background: linear-gradient(120deg, #A0B4B7 0%, #D9E5E7 100%);
    }
    .li-profile-body {
      padding: 14px 16px 16px;
    }
    .li-profile-name {
      font-size: 15px;
      font-weight: 600;
      color: rgba(0, 0, 0, 0.9);
    }
    .li-profile-sub {
      font-size: 12px;
      color: rgba(0, 0, 0, 0.6);
      margin-top: 3px;
    }
    .li-feed {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .li-post {
      background: #FFFFFF;
      border: 1px solid rgba(0, 0, 0, 0.08);
      border-radius: 8px;
      padding: 14px 16px 10px;
    }
    .update-components-actor__container {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .li-avatar {
      width: 48px;
      height: 48px;
      border-radius: 999px;
      object-fit: cover;
      flex-shrink: 0;
      background: #E9ECEF;
    }
    .li-avatar-initials {
      width: 48px;
      height: 48px;
      border-radius: 999px;
      flex-shrink: 0;
      background: #DCE6F1;
      color: #0A66C2;
      font-weight: 700;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .update-components-actor__meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .update-components-actor__title {
      display: inline-flex;
      align-items: center;
      font-size: 14px;
      font-weight: 600;
      line-height: 20px;
      color: rgba(0, 0, 0, 0.9);
    }
    .update-components-actor__description {
      font-size: 12px;
      line-height: 16px;
      color: rgba(0, 0, 0, 0.6);
      margin-top: 1px;
    }
    .update-components-actor__sub-description {
      font-size: 12px;
      line-height: 16px;
      color: rgba(0, 0, 0, 0.6);
    }
    .li-post-body {
      margin: 12px 0 12px;
      font-size: 14px;
      line-height: 21px;
      color: rgba(0, 0, 0, 0.9);
    }
    .li-post-body a {
      color: #0A66C2;
      font-weight: 600;
    }
    .li-reactions {
      font-size: 12px;
      color: rgba(0, 0, 0, 0.6);
      padding-bottom: 8px;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08);
      display: flex;
      justify-content: space-between;
    }
    .li-post-actions {
      display: flex;
      justify-content: space-around;
      padding-top: 8px;
      font-size: 13px;
      font-weight: 600;
      color: rgba(0, 0, 0, 0.6);
    }
    .li-news {
      padding: 14px 16px;
    }
    .li-news h2 {
      margin: 0 0 10px;
      font-size: 15px;
      font-weight: 600;
    }
    .li-news-item {
      padding: 6px 0;
    }
    .li-news-title {
      font-size: 13px;
      font-weight: 600;
      color: rgba(0, 0, 0, 0.9);
    }
    .li-news-meta {
      font-size: 12px;
      color: rgba(0, 0, 0, 0.6);
      margin-top: 2px;
    }
  </style>
</head>
<body>
  <header class="li-nav">
    <div class="li-nav-inner">
      <div class="li-nav-left">
        <div class="li-logo">in</div>
        <div class="li-search">Search</div>
      </div>
      <nav class="li-nav-links">
        <span class="active">Home</span>
        <span>My Network</span>
        <span>Jobs</span>
        <span>Messaging</span>
        <span>Notifications</span>
      </nav>
    </div>
  </header>

  <div class="li-grid">
    <aside class="li-card">
      <div class="li-profile-banner"></div>
      <div class="li-profile-body">
        <div class="li-profile-name">Research Feed</div>
        <div class="li-profile-sub">San Francisco Bay Area</div>
      </div>
    </aside>

    <main class="li-feed">
      <article class="li-post" data-test-post="satya">
        <div class="update-components-actor__container">
          <a href="/in/satyanadella">
            <img class="li-avatar" src="/avatars/satya-nadella.jpg" alt="Satya Nadella" />
          </a>
          <div class="update-components-actor__meta">
            <a class="update-components-actor__meta-link" href="/in/satyanadella">
              <span class="update-components-actor__title">
                <span dir="ltr"><span aria-hidden="true">Satya Nadella</span><span class="visually-hidden">Satya Nadella</span></span>
              </span>
            </a>
            <span class="update-components-actor__description">Chairman and CEO at Microsoft</span>
            <span class="update-components-actor__sub-description">4h · Public</span>
          </div>
        </div>
        <p class="li-post-body">Every enterprise software stack is being rebuilt around reliable tool use and verifiable workflows. Excited to share new Azure infrastructure milestones with our engineering teams today.</p>
        <div class="li-reactions">
          <span>4,218 reactions</span>
          <span><a href="/in/satyanadella/overlay/contact-info/" data-test-sublink="contact">Contact info</a> · <a href="/in/satyanadella/details/experience/" data-test-sublink="experience">Experience</a></span>
        </div>
        <div class="li-post-actions">
          <span>Like</span>
          <span>Comment</span>
          <span>Repost</span>
          <span>Send</span>
        </div>
      </article>

      <article class="li-post" data-test-post="gary">
        <div class="update-components-actor__container">
          <a href="/in/gary-marcus-11357717">
            <img class="li-avatar" src="/avatars/gary-marcus.jpg" alt="Gary Marcus" />
          </a>
          <div class="update-components-actor__meta">
            <a class="update-components-actor__meta-link" href="/in/gary-marcus-11357717">
              <span class="update-components-actor__title">
                <span dir="ltr"><span aria-hidden="true">Gary Marcus</span><span class="visually-hidden">Gary Marcus</span></span>
              </span>
            </a>
            <span class="update-components-actor__description">Scientist, Author, and AI Researcher</span>
            <span class="update-components-actor__sub-description">6h · Public</span>
          </div>
        </div>
        <p class="li-post-body">We need independent, auditable evaluation of public forecasts in AI rather than grading our own homework. Great discussion with <a href="/in/satyanadella">Satya Nadella</a> on how tracking predictions over multiple years makes it obvious which frameworks generalize.</p>
        <div class="li-reactions">
          <span>1,642 reactions</span>
          <span>209 comments · 97 reposts</span>
        </div>
        <div class="li-post-actions">
          <span>Like</span>
          <span>Comment</span>
          <span>Repost</span>
          <span>Send</span>
        </div>
      </article>

      <article class="li-post" data-test-post="unmatched">
        <div class="update-components-actor__container">
          <a href="/in/jeff-bezos-local-architect-9912">
            <div class="li-avatar-initials">JB</div>
          </a>
          <div class="update-components-actor__meta">
            <a class="update-components-actor__meta-link" href="/in/jeff-bezos-local-architect-9912">
              <span class="update-components-actor__title">
                <span dir="ltr"><span aria-hidden="true">Jeff Bezos</span><span class="visually-hidden">Jeff Bezos</span></span>
              </span>
            </a>
            <span class="update-components-actor__description">Principal Landscape Architect</span>
            <span class="update-components-actor__sub-description">9h · Public</span>
          </div>
        </div>
        <p class="li-post-body">Wrapping up site drainage plans for the civic park expansion this week.</p>
        <div class="li-reactions">
          <span>84 reactions</span>
          <span>11 comments</span>
        </div>
        <div class="li-post-actions">
          <span>Like</span>
          <span>Comment</span>
          <span>Repost</span>
          <span>Send</span>
        </div>
      </article>
    </main>

    <aside class="li-card li-news">
      <h2>LinkedIn News</h2>
      <div class="li-news-item">
        <div class="li-news-title">Enterprise AI budgets shift to reliability</div>
        <div class="li-news-meta">2h ago · 12,480 readers</div>
      </div>
      <div class="li-news-item">
        <div class="li-news-title">Cloud capex forecasts climb in Q4</div>
        <div class="li-news-meta">5h ago · 8,910 readers</div>
      </div>
      <div class="li-news-item">
        <div class="li-news-title">Open source verification standards emerge</div>
        <div class="li-news-meta">8h ago · 5,340 readers</div>
      </div>
    </aside>
  </div>
</body>
</html>`;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];

      const rel = urlPath.replace(/^\/+/, '');
      const full = path.resolve(EXT_OUT, rel);
      if (full.startsWith(EXT_OUT) && fs.existsSync(full) && fs.statSync(full).isFile()) {
        const ext = path.extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(full).pipe(res);
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Verification failed: ${message}`);
  }
}

function getCdpAttr(node, name) {
  if (!Array.isArray(node.attributes)) return null;
  for (let i = 0; i < node.attributes.length; i += 2) {
    if (node.attributes[i] === name) return node.attributes[i + 1];
  }
  return null;
}

function findCdpNodes(node, predicate, out = []) {
  if (!node) return out;
  if (predicate(node)) out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) findCdpNodes(child, predicate, out);
  }
  if (Array.isArray(node.shadowRoots)) {
    for (const sr of node.shadowRoots) findCdpNodes(sr, predicate, out);
  }
  return out;
}

function collectCdpText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return node.nodeValue || '';
  let text = '';
  if (Array.isArray(node.children)) {
    for (const child of node.children) text += collectCdpText(child);
  }
  if (Array.isArray(node.shadowRoots)) {
    for (const sr of node.shadowRoots) text += collectCdpText(sr);
  }
  return text;
}

async function getPopoverCdpState(cdp) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const popovers = findCdpNodes(root, (n) => getCdpAttr(n, 'class') === 'oc-popover');
  if (popovers.length === 0) return null;
  const popover = popovers[0];
  const card = findCdpNodes(popover, (n) => getCdpAttr(n, 'class') === 'oc-card')[0] || null;
  const bridge = findCdpNodes(popover, (n) => getCdpAttr(n, 'class') === 'oc-bridge')[0] || null;
  const styleAttr = getCdpAttr(popover, 'style') || '';
  const isVisible = !styleAttr.includes('display: none');
  const isOpen = getCdpAttr(popover, 'data-open') === 'true';

  const links = card
    ? findCdpNodes(card, (n) => n.localName === 'a').map((a) => ({
        href: getCdpAttr(a, 'href'),
        className: getCdpAttr(a, 'class'),
        text: collectCdpText(a).trim(),
      }))
    : [];

  let cardBox = null;
  let bridgeBox = null;
  if (isVisible && card) {
    try {
      const { model } = await cdp.send('DOM.getBoxModel', { nodeId: card.nodeId });
      const q = model.border;
      cardBox = { x: q[0], y: q[1], width: q[2] - q[0], height: q[5] - q[1] };
    } catch {
      cardBox = null;
    }
  }
  if (isVisible && bridge) {
    try {
      const { model } = await cdp.send('DOM.getBoxModel', { nodeId: bridge.nodeId });
      const q = model.border;
      bridgeBox = { x: q[0], y: q[1], width: q[2] - q[0], height: q[5] - q[1] };
    } catch {
      bridgeBox = null;
    }
  }

  let cardBg = null;
  if (isVisible && card) {
    try {
      const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId: card.nodeId });
      const bgEntry = computedStyle.find((entry) => entry.name === 'background-color');
      cardBg = bgEntry ? bgEntry.value : null;
    } catch {
      cardBg = null;
    }
  }

  const segmentsCount = card
    ? findCdpNodes(card, (n) => (getCdpAttr(n, 'class') || '').includes('oc-seg')).length
    : 0;

  const intervalCount = card
    ? findCdpNodes(card, (n) => getCdpAttr(n, 'class') === 'oc-bar-interval').length
    : 0;

  const barLabels = card
    ? findCdpNodes(card, (n) => getCdpAttr(n, 'class') === 'oc-bar-label').map((el) =>
        collectCdpText(el).trim(),
      )
    : [];

  const scoreInline = card
    ? findCdpNodes(card, (n) => getCdpAttr(n, 'class') === 'oc-score-inline')[0] || null
    : null;
  const stageRing = scoreInline
    ? findCdpNodes(scoreInline, (n) => n.localName === 'circle' && getCdpAttr(n, 'r') === '5.5')[0] || null
    : null;
  const stageWedge = scoreInline
    ? findCdpNodes(scoreInline, (n) => n.localName === 'path' || (n.localName === 'circle' && getCdpAttr(n, 'r') === '3.5'))[0] || null
    : null;

  return {
    isVisible,
    isOpen,
    theme: card ? getCdpAttr(card, 'data-theme') : null,
    cardBg,
    text: card ? collectCdpText(card) : '',
    links,
    cardBox,
    bridgeBox,
    segmentsCount,
    intervalCount,
    barLabels,
    stageMarkDashArray: stageRing ? getCdpAttr(stageRing, 'stroke-dasharray') : null,
    stageMarkPathLength: stageRing ? getCdpAttr(stageRing, 'pathLength') : null,
    stageMarkDashOffset: stageRing ? getCdpAttr(stageRing, 'stroke-dashoffset') : null,
    stageMarkWedgeOpacity: stageWedge ? getCdpAttr(stageWedge, 'fill-opacity') : null,
  };
}

async function getInlineMarkSvgStates(cdp) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const tweets = findCdpNodes(root, (n) => n.localName === 'article' && getCdpAttr(n, 'data-test-tweet'));
  return tweets.map((tweet) => {
    const key = getCdpAttr(tweet, 'data-test-tweet');
    const buttons = findCdpNodes(tweet, (n) => n.localName === 'button' && getCdpAttr(n, 'aria-haspopup') === 'dialog');
    const button = buttons[0] || null;
    const ring = button
      ? findCdpNodes(button, (n) => n.localName === 'circle' && getCdpAttr(n, 'r') === '5.5')[0] || null
      : null;
    const wedge = button
      ? findCdpNodes(button, (n) => n.localName === 'path' || (n.localName === 'circle' && getCdpAttr(n, 'r') === '3.5'))[0] || null
      : null;
    return {
      key,
      markCount: buttons.length,
      ariaLabel: button ? getCdpAttr(button, 'aria-label') : null,
      dashArray: ring ? getCdpAttr(ring, 'stroke-dasharray') : null,
      pathLength: ring ? getCdpAttr(ring, 'pathLength') : null,
      dashOffset: ring ? getCdpAttr(ring, 'stroke-dashoffset') : null,
      wedgeOpacity: wedge ? getCdpAttr(wedge, 'fill-opacity') : null,
    };
  });
}

async function waitForPopoverOpen(cdp, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await getPopoverCdpState(cdp);
    if (state && state.isVisible && state.isOpen) return state;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('Timed out waiting for popover to open');
}

async function routeFixtureAndAvatars(page, pageUrl, html) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().url() === pageUrl) {
      await route.fulfill({ status: 200, contentType: MIME['.html'], body: html });
      return;
    }
    if (url.pathname.startsWith('/avatars/')) {
      const filename = path.basename(url.pathname);
      const full = path.join(AVATARS_DIR, filename);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        const ext = path.extname(full).toLowerCase();
        await route.fulfill({
          status: 200,
          contentType: MIME[ext] || 'application/octet-stream',
          body: fs.readFileSync(full),
        });
        return;
      }
    }
    await route.abort();
  });
}

async function run() {
  const { server, port } = await startServer();
  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Dark X Desktop Timeline (1280x820) at real https://x.com/home
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      await cdp.send('Accessibility.enable');

      const errors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

      await routeFixtureAndAvatars(page, 'https://x.com/home', buildXFixtureHtml());
      await page.goto('https://x.com/home', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });

      // Wait for high/medium marks (Sam, Peter Thiel, Elon) to mount cleanly, while Jim Cramer (low) mounts 0 marks.
      await page.waitForFunction(() => {
        const sam = document.querySelector('[data-test-tweet="sam"] [data-testid="User-Name"] > span');
        const thiel = document.querySelector('[data-test-tweet="thiel"] [data-testid="User-Name"] > span');
        const elon = document.querySelector('[data-test-tweet="elon"] [data-testid="User-Name"] > span');
        return Boolean(sam && thiel && elon);
      }, { timeout: 5000 });
      await page.waitForTimeout(120);

      const xAudit = await page.evaluate(() => {
        const MARK_PX = 15;
        const RING_INSET = (0.75 / 14) * MARK_PX;
        const tweets = Array.from(document.querySelectorAll('article[data-test-tweet]'));
        const attrStamped = document.querySelectorAll('[data-opencred-mark], [data-opencred-mounted], [data-opencred-slug]').length;
        const perTweet = tweets.map((tweet) => {
          const key = tweet.getAttribute('data-test-tweet');
          const el = tweet.querySelector('[data-testid="User-Name"]');
          const anchor = el.querySelector('.x-name-link');
          const nameSpan = anchor?.querySelector('span');
          const checkSvg = anchor?.querySelector('svg');
          const nameGroup = el.querySelector('.x-name-group');
          const handleAnchor = el.querySelector('.x-handle-row a');
          const markInsideColumnWrapper = nameGroup ? nameGroup.querySelectorAll(`span[style*="${MARK_PX}px"]`).length : 0;
          const markInsideAnchor = anchor ? anchor.querySelectorAll(`:scope > span[style*="${MARK_PX}px"]`).length : 0;
          const directMarks = Array.from(el.querySelectorAll(':scope > span')).filter(
            (s) => s.style.width === `${MARK_PX}px` && s.style.height === `${MARK_PX}px`,
          );
          const nextEl = nameGroup?.nextElementSibling;
          const isMarkHost = Boolean(nextEl && nextEl.tagName === 'SPAN' && nextEl.style.width === `${MARK_PX}px`);
          const flexShrink = isMarkHost ? window.getComputedStyle(nextEl).flexShrink : null;
          const hasClosedShadow = isMarkHost ? nextEl.shadowRoot === null : false;
          const nameRect = nameSpan?.getBoundingClientRect();
          const checkRect = checkSvg?.getBoundingClientRect();
          const anchorRect = anchor?.getBoundingClientRect();
          const markRect = isMarkHost ? nextEl.getBoundingClientRect() : null;
          const handleRect = handleAnchor?.getBoundingClientRect();
          const checkCenterY = checkRect ? checkRect.top + checkRect.height / 2 : 0;
          const markCenterY = markRect ? markRect.top + markRect.height / 2 : 0;
          const round2 = (v) => Math.round(v * 100) / 100;
          const nameToCheckPx = nameRect && checkRect ? round2(checkRect.left - nameRect.right) : null;
          const checkToMarkPx = checkRect && markRect ? round2(markRect.left - checkRect.right) : null;
          const checkToRingPx = checkRect && markRect ? round2((markRect.left + RING_INSET) - checkRect.right) : null;
          const markToHandlePx = markRect && handleRect ? round2(handleRect.left - markRect.right) : null;
          const ringToHandlePx = markRect && handleRect ? round2(handleRect.left - (markRect.right - RING_INSET)) : null;
          const verticalCenterDeltaPx = checkRect && markRect ? round2(markCenterY - checkCenterY) : null;
          return {
            key,
            name: nameSpan?.textContent?.trim() ?? '',
            mountedCount: directMarks.length,
            isMarkHost,
            markInsideColumnWrapper,
            markInsideAnchor,
            flexShrink,
            hasClosedShadow,
            sameVerticalBand: verticalCenterDeltaPx !== null && Math.abs(verticalCenterDeltaPx) <= 0.5,
            horizontallyBeside: Boolean(anchorRect && markRect && markRect.left >= anchorRect.right - 1),
            nameToCheckPx,
            checkToMarkPx,
            checkToRingPx,
            markToHandlePx,
            ringToHandlePx,
            verticalCenterDeltaPx,
          };
        });
        return { attrStamped, perTweet };
      });

      assert(xAudit.attrStamped === 0, `Expected 0 data-opencred-* attrs in DOM, found ${xAudit.attrStamped}`);
      assert(xAudit.perTweet.length === 4, `Expected 4 tweets, got ${xAudit.perTweet.length}`);
      for (const row of xAudit.perTweet) {
        if (row.key === 'cramer') {
          console.log(`X MEASURE [${row.name}]: mountedCount=${row.mountedCount} (low confidence hidden)`);
          assert(row.mountedCount === 0, `Expected 0 marks mounted for low-confidence Jim Cramer, got ${row.mountedCount}`);
          assert(!row.isMarkHost, 'Jim Cramer must not mount a mark host');
          continue;
        }
        console.log(
          `X MEASURE [${row.name}]: nameToCheckPx=${row.nameToCheckPx} checkToMarkPx=${row.checkToMarkPx} checkToRingPx=${row.checkToRingPx} markToHandlePx=${row.markToHandlePx} ringToHandlePx=${row.ringToHandlePx} verticalCenterDeltaPx=${row.verticalCenterDeltaPx}`,
        );
        assert(row.mountedCount === 1 && row.isMarkHost, `Expected 1 mark mounted as direct sibling after RNW column wrapper for ${row.name}`);
        assert(row.markInsideColumnWrapper === 0, 'Mark must not mount inside RNW flex-direction: column wrapper');
        assert(row.markInsideAnchor === 0, 'Mark should not be mounted inside <a> on X');
        assert(row.flexShrink === '0', `Expected flex-shrink: 0 on X mark, got ${row.flexShrink}`);
        assert(row.hasClosedShadow, 'Expected closed Shadow DOM on mark host');
        assert(row.sameVerticalBand, `Expected X mark vertical center within 0.5px of blue check, got ${row.verticalCenterDeltaPx}px`);
        assert(row.horizontallyBeside, 'Expected X mark positioned horizontally beside display name');
        assert(
          row.checkToRingPx !== null && row.checkToRingPx >= 3.0 && row.checkToRingPx <= 4.0,
          `Expected checkToRingPx in 3.0..4.0px, got ${row.checkToRingPx}`,
        );
        assert(
          row.ringToHandlePx !== null && row.ringToHandlePx >= 4.0 && row.ringToHandlePx <= 5.1,
          `Expected ringToHandlePx in 4.0..5.1px, got ${row.ringToHandlePx}`,
        );
      }

      // Inspect closed Shadow DOM SVGs via CDP to verify high solid vs medium dashed vs low hidden
      const svgStates = await getInlineMarkSvgStates(cdp);
      const byTweetKey = Object.fromEntries(svgStates.map((s) => [s.key, s]));
      assert(byTweetKey.sam?.markCount === 1 && byTweetKey.sam.dashArray === null && byTweetKey.sam.wedgeOpacity === null, `Expected solid ring for Sam Altman, got ${JSON.stringify(byTweetKey.sam)}`);
      assert(
        byTweetKey.thiel?.markCount === 1 &&
          byTweetKey.thiel.pathLength === '16' &&
          byTweetKey.thiel.dashArray === '1.15 0.85' &&
          byTweetKey.thiel.dashOffset === '0.5' &&
          byTweetKey.thiel.wedgeOpacity === '0.82',
        `Expected dashed ring + 0.82 wedge opacity for Peter Thiel, got ${JSON.stringify(byTweetKey.thiel)}`,
      );
      assert(byTweetKey.cramer?.markCount === 0, `Expected 0 marks for Jim Cramer, got ${JSON.stringify(byTweetKey.cramer)}`);
      assert(byTweetKey.elon?.markCount === 1 && byTweetKey.elon.dashArray === null && byTweetKey.elon.wedgeOpacity === null, `Expected solid ring for Elon Musk, got ${JSON.stringify(byTweetKey.elon)}`);

      // Hover Peter Thiel (medium confidence) mark -> capture ext-x.png
      const thielMark = page.locator('[data-test-tweet="thiel"] [data-testid="User-Name"] .x-name-group + span').first();
      const thielBox = await thielMark.boundingBox();
      assert(thielBox, 'Could not find Peter Thiel mark bounding box');
      await page.mouse.move(thielBox.x + thielBox.width / 2, thielBox.y + thielBox.height / 2);

      const state = await waitForPopoverOpen(cdp);
      await page.waitForTimeout(200);

      assert(state.theme === 'dark', `Expected dark popover on X, got ${state.theme}`);
      assert(state.cardBg === 'rgb(17, 18, 21)', `Expected #111215 dark card background, got ${state.cardBg}`);
      assert(state.segmentsCount === 0, `Expected 0 redundant 10-tick segments in popover, got ${state.segmentsCount}`);
      assert(
        state.cardBox && state.cardBox.width >= 264 && state.cardBox.width <= 276,
        `Expected compact popover width (264-276px), got ${state.cardBox?.width}`,
      );
      assert(state.text.includes('Peter Thiel'), 'Thiel popover missing name');
      assert(state.text.includes('Co-founder, Founders Fund'), 'Thiel popover missing role');
      assert(state.text.includes('71.2'), 'Thiel popover missing 71.2 score');
      assert(state.text.includes('Medium · 55 claims'), `Thiel popover missing "Medium · 55 claims", got: ${state.text}`);
      assert(
        state.stageMarkPathLength === '16' &&
          state.stageMarkDashArray === '1.15 0.85' &&
          state.stageMarkDashOffset === '0.5' &&
          state.stageMarkWedgeOpacity === '0.82',
        `Expected dashed StageMark in Peter Thiel popover, got dash=${state.stageMarkDashArray} opacity=${state.stageMarkWedgeOpacity}`,
      );
      assert(JSON.stringify(state.barLabels) === JSON.stringify(['Factual']), `Expected [Factual] bar for Thiel, got ${JSON.stringify(state.barLabels)}`);
      assert(state.intervalCount === 1, `Expected 1 interval band in Peter Thiel popover, got ${state.intervalCount}`);
      assert(
        state.links.length === 1 &&
          state.links[0].href === 'https://opencred.ai/peter-thiel' &&
          state.links[0].text === 'View record',
        `Expected single View record link in Thiel popover, got ${JSON.stringify(state.links)}`,
      );

      await page.screenshot({ path: path.join(VERIFY_DIR, 'ext-x.png') });

      // Verify transparent hover bridge: move diagonally across the 6px gap onto bridge, then into card
      assert(state.cardBox && state.bridgeBox, 'Missing cardBox or bridgeBox for hover bridge check');
      await page.mouse.move(
        thielBox.x + thielBox.width / 2 + 24,
        thielBox.y + thielBox.height + 3,
        { steps: 4 },
      );
      await page.waitForTimeout(180);
      await page.mouse.move(
        state.cardBox.x + state.cardBox.width / 2,
        state.cardBox.y + 40,
        { steps: 4 },
      );
      await page.waitForTimeout(240);
      const afterBridge = await getPopoverCdpState(cdp);
      assert(afterBridge && afterBridge.isVisible, 'Popover dismissed while crossing hover bridge!');

      // Move mouse away to let hover close cleanly
      await page.mouse.move(10, 10);
      await page.waitForTimeout(300);
      const afterLeave = await getPopoverCdpState(cdp);
      assert(!afterLeave || !afterLeave.isVisible, 'Popover did not close after mouse leave');

      // Hover Elon Musk mark -> verify Factual, Predictions, Promises shown and low-confidence Guidance omitted
      const elonMark = page.locator('[data-test-tweet="elon"] [data-testid="User-Name"] .x-name-group + span').first();
      const elonBox = await elonMark.boundingBox();
      assert(elonBox, 'Could not find Elon Musk mark bounding box');
      await page.mouse.move(elonBox.x + elonBox.width / 2, elonBox.y + elonBox.height / 2);

      const elonState = await waitForPopoverOpen(cdp);
      await page.waitForTimeout(150);
      assert(elonState.text.includes('Elon Musk'), 'Elon popover missing name');
      assert(elonState.text.includes('57.6'), 'Elon popover missing 57.6 score');
      assert(elonState.text.includes('94 claims') && !elonState.text.includes('Medium ·'), `Expected quiet "94 claims" for high-confidence Elon, got: ${elonState.text}`);
      assert(elonState.stageMarkDashArray === null, 'Expected solid StageMark in high-confidence Elon popover');
      assert(
        JSON.stringify(elonState.barLabels) === JSON.stringify(['Factual', 'Predictions', 'Promises']),
        `Expected [Factual, Predictions, Promises] (omitting low-confidence Guidance) for Elon, got ${JSON.stringify(elonState.barLabels)}`,
      );
      assert(!elonState.text.includes('Guidance'), 'Elon popover must omit low-confidence Guidance sub-score');
      assert(elonState.intervalCount === 3, `Expected 3 interval bands in Elon popover, got ${elonState.intervalCount}`);

      await page.mouse.move(10, 10);
      await page.waitForTimeout(300);

      // Hover Sam Altman mark -> verify Factual shown and low-confidence Predictions/Promises omitted
      const samMark = page.locator('[data-test-tweet="sam"] [data-testid="User-Name"] .x-name-group + span').first();
      const samBox = await samMark.boundingBox();
      assert(samBox, 'Could not find Sam Altman mark bounding box');
      await page.mouse.move(samBox.x + samBox.width / 2, samBox.y + samBox.height / 2);

      const samState = await waitForPopoverOpen(cdp);
      await page.waitForTimeout(150);
      assert(samState.text.includes('Sam Altman'), 'Sam popover missing name');
      assert(samState.text.includes('87 claims') && !samState.text.includes('Medium ·'), `Expected quiet "87 claims" for high-confidence Sam, got: ${samState.text}`);
      assert(
        JSON.stringify(samState.barLabels) === JSON.stringify(['Factual']),
        `Expected [Factual] only (omitting low-confidence Predictions & Promises) for Sam, got ${JSON.stringify(samState.barLabels)}`,
      );
      assert(samState.intervalCount === 1, `Expected 1 interval band in Sam popover, got ${samState.intervalCount}`);

      await page.mouse.move(10, 10);
      await page.waitForTimeout(300);

      // Keyboard Tab test: focus mark -> popover opens -> Tab moves focus inside popover and stays open!
      await thielMark.focus();
      const focusedOpen = await waitForPopoverOpen(cdp);
      assert(focusedOpen.isVisible, 'Popover did not open on mark focus');
      await page.keyboard.press('Tab');
      await page.waitForTimeout(260);
      const afterTab = await getPopoverCdpState(cdp);
      assert(afterTab && afterTab.isVisible, 'Popover dismissed when pressing Tab from trigger!');

      // Verify focus actually landed on a link inside the popover
      const { nodes: axNodes } = await cdp.send('Accessibility.getFullAXTree');
      const focusedLinks = axNodes.filter(
        (n) =>
          n.role?.value === 'link' &&
          n.properties?.some((p) => p.name === 'focused' && p.value?.value === true),
      );
      assert(
        focusedLinks.length > 0,
        `Expected Tab focus on a popover link, focused nodes: ${JSON.stringify(
          axNodes
            .filter((n) => n.properties?.some((p) => p.name === 'focused' && p.value?.value === true))
            .map((n) => ({ role: n.role?.value, name: n.name?.value })),
        )}`,
      );

      // Press Escape -> dismisses popover
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      const afterEsc = await getPopoverCdpState(cdp);
      assert(!afterEsc || !afterEsc.isVisible, 'Popover did not close on Escape after Tab');

      assert(errors.length === 0, `X fixture errors: ${errors.join('; ')}`);

      await context.close();
      console.log('PASS X fixture: High solid (Sam, Elon), Medium dashed (Peter Thiel), Low hidden (Jim Cramer), sub-score filtering & interval bars verified, ext-x.png saved');
    }

    // 1a. High-DPI 3x Macro Crop of X inline marks (Sam High solid, Thiel Medium dashed, Cramer Low hidden, Elon High solid)
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 3 });
      const page = await context.newPage();
      await routeFixtureAndAvatars(page, 'https://x.com/home', buildXFixtureHtml());
      await page.goto('https://x.com/home', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });

      await page.waitForFunction(() => {
        const sam = document.querySelector('[data-test-tweet="sam"] [data-testid="User-Name"] > span');
        const thiel = document.querySelector('[data-test-tweet="thiel"] [data-testid="User-Name"] > span');
        const elon = document.querySelector('[data-test-tweet="elon"] [data-testid="User-Name"] > span');
        const cramer = document.querySelector('[data-test-tweet="cramer"] [data-testid="User-Name"] > span');
        return Boolean(sam && thiel && elon && !cramer);
      }, { timeout: 5000 });
      await page.waitForTimeout(100);

      // Hide tweet body/actions/tabs in the macro view so all 4 headers stack tightly for ultra-zoomed inspection
      await page.addStyleTag({
        content: `
          .x-tabs, .x-text, .x-actions { display: none !important; }
          .x-tweet { padding: 12px 14px !important; align-items: center !important; }
          .x-avatar { width: 32px !important; height: 32px !important; }
        `,
      });
      await page.waitForTimeout(60);

      const macroClip = await page.evaluate(() => {
        const headers = Array.from(document.querySelectorAll('[data-testid="User-Name"]'));
        const first = headers[0].getBoundingClientRect();
        const last = headers[headers.length - 1].getBoundingClientRect();
        const x = Math.max(0, Math.floor(first.left - 16));
        const y = Math.max(0, Math.floor(first.top - 16));
        const width = 340;
        const height = Math.ceil(last.bottom - first.top + 32);
        return { x, y, width, height };
      });

      await page.screenshot({
        path: path.join(VERIFY_DIR, 'ext-x-macro.png'),
        clip: macroClip,
      });

      await context.close();
      console.log('PASS X 3x macro crop saved: ext-x-macro.png');
    }

    // 1b. Real X Profile [data-testid="UserName"] inline display-name row + classic zero-gap X layout verification
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const profileHtml = `<!doctype html><html><body style="background:#000;color:#fff;font-family:-apple-system,sans-serif;padding:40px;">
        <div data-testid="UserName" style="display:flex;flex-direction:column;">
          <div style="display:flex;flex-direction:column;">
            <div class="profile-name-row" style="display:flex;flex-direction:row;align-items:center;gap:4px;">
              <div dir="ltr" style="display:flex;flex-direction:row;align-items:center;">
                <span class="profile-name-text" style="font-size:20px;font-weight:800;">Dario Amodei</span>
              </div>
            </div>
            <div style="display:flex;flex-direction:row;">
              <span style="color:#71767B;">@DarioAmodei</span>
            </div>
          </div>
        </div>
        <div data-testid="User-Name" class="classic-x" style="display:flex;flex-direction:row;align-items:stretch;margin-top:30px;font-size:15px;line-height:20px;">
          <div style="display:flex;flex-direction:column;">
            <a href="/elonmusk" style="display:inline-flex;align-items:center;gap:3px;color:#E7E9EA;font-weight:700;text-decoration:none;">
              <span>Elon Musk</span>
              <svg viewBox="0 0 22 22" width="16" height="16" fill="#1D9BF0" aria-label="Verified account"><circle cx="11" cy="11" r="9"/></svg>
            </a>
          </div>
          <div style="margin-left:4px;display:inline-flex;align-items:center;color:#71767B;">
            <a href="/elonmusk" style="color:inherit;text-decoration:none;"><span>@elonmusk</span></a>
          </div>
        </div>
      </body></html>`;
      await routeFixtureAndAvatars(page, 'https://x.com/DarioAmodei', profileHtml);
      await page.goto('https://x.com/DarioAmodei', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });

      await page.waitForFunction(() => {
        return (
          document.querySelectorAll('.profile-name-row > span[style*="15px"]').length === 1 &&
          document.querySelectorAll('.classic-x > span[style*="15px"]').length === 1
        );
      }, { timeout: 5000 });

      const profileAudit = await page.evaluate(() => {
        const nameText = document.querySelector('.profile-name-text');
        const mark = document.querySelector('.profile-name-row > span[style*="15px"]');
        const nameRect = nameText?.getBoundingClientRect();
        const markRect = mark?.getBoundingClientRect();
        const classicCheck = document.querySelector('.classic-x svg')?.getBoundingClientRect();
        const classicMark = document.querySelector('.classic-x > span[style*="15px"]')?.getBoundingClientRect();
        const classicHandle = document.querySelector('.classic-x div:last-child a')?.getBoundingClientRect();
        const round2 = (v) => Math.round(v * 100) / 100;
        return {
          inNameRow: Boolean(mark),
          sameBand: Boolean(
            nameRect &&
            markRect &&
            Math.abs((nameRect.top + nameRect.height / 2) - (markRect.top + markRect.height / 2)) <= 1,
          ),
          toRight: Boolean(nameRect && markRect && markRect.left >= nameRect.right - 1),
          classicCheckToMark: classicCheck && classicMark ? round2(classicMark.left - classicCheck.right) : null,
          classicMarkToHandle: classicMark && classicHandle ? round2(classicHandle.left - classicMark.right) : null,
          classicDeltaY: classicCheck && classicMark ? round2((classicMark.top + classicMark.height / 2) - (classicCheck.top + classicCheck.height / 2)) : null,
        };
      });

      assert(profileAudit.inNameRow, 'Expected X profile mark inside inner display-name flex row');
      assert(profileAudit.sameBand && profileAudit.toRight, 'Expected X profile mark inline beside display name');
      assert(
        profileAudit.classicCheckToMark >= 2.5 && profileAudit.classicCheckToMark <= 4.2,
        `Expected classic zero-gap X checkToMark in 2.5..4.2px, got ${profileAudit.classicCheckToMark}`,
      );
      assert(
        profileAudit.classicMarkToHandle >= 3.5 && profileAudit.classicMarkToHandle <= 5.2,
        `Expected classic zero-gap X markToHandle in 3.5..5.2px, got ${profileAudit.classicMarkToHandle}`,
      );
      assert(
        Math.abs(profileAudit.classicDeltaY) <= 0.5,
        `Expected classic zero-gap X vertical delta <= 0.5px, got ${profileAudit.classicDeltaY}`,
      );
      await context.close();
      console.log(
        `PASS X profile header & classic zero-gap layout: checkToMark=${profileAudit.classicCheckToMark}px markToHandle=${profileAudit.classicMarkToHandle}px deltaY=${profileAudit.classicDeltaY}px`,
      );
    }

    // 2. Light LinkedIn Desktop Feed (1280x820) at real https://www.linkedin.com/feed/
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');

      const errors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

      await routeFixtureAndAvatars(page, 'https://www.linkedin.com/feed/', buildLinkedInFixtureHtml());
      await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });

      await page.waitForFunction(() => {
        const satya = document.querySelector('[data-test-post="satya"] a.update-components-actor__meta-link + span[style*="15px"]');
        const gary = document.querySelector('[data-test-post="gary"] a.update-components-actor__meta-link + span[style*="15px"]');
        return Boolean(satya && gary);
      }, { timeout: 5000 });

      // Wait briefly to be sure no stray marks appear
      await page.waitForTimeout(150);

      const liAudit = await page.evaluate(() => {
        const MARK_PX = 15;
        const RING_INSET = (0.75 / 14) * MARK_PX;
        const round2 = (v) => Math.round(v * 100) / 100;
        const attrStamped = document.querySelectorAll('[data-opencred-mark], [data-opencred-mounted], [data-opencred-slug]').length;
        const findMarksIn = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return [];
          return Array.from(el.querySelectorAll('span')).filter(
            (s) => s.style.width === `${MARK_PX}px` && s.style.height === `${MARK_PX}px`,
          );
        };
        const satyaMarks = findMarksIn('[data-test-post="satya"]');
        const garyMarks = findMarksIn('[data-test-post="gary"]');
        const measureInline = (postSel, mark) => {
          const nameEl = document.querySelector(`${postSel} .update-components-actor__title span[aria-hidden="true"]`);
          if (!nameEl || !mark) return null;
          const n = nameEl.getBoundingClientRect();
          const m = mark.getBoundingClientRect();
          const nameToMarkPx = round2(m.left - n.right);
          const nameToRingPx = round2((m.left + RING_INSET) - n.right);
          const capHeightCenterY = n.top + n.height / 2 - 0.5;
          const verticalCenterDeltaPx = round2((m.top + m.height / 2) - capHeightCenterY);
          return {
            name: nameEl.textContent?.trim() ?? '',
            nameToMarkPx,
            nameToRingPx,
            verticalCenterDeltaPx,
            inline: m.left >= n.right - 1 && Math.abs(verticalCenterDeltaPx) <= 0.5,
          };
        };
        return {
          attrStamped,
          satyaTotal: satyaMarks.length,
          garyTotal: garyMarks.length,
          satyaOutsideAnchor: satyaMarks.every((m) => m.closest('a') === null),
          garyOutsideAnchor: garyMarks.every((m) => m.closest('a') === null),
          satyaMeasure: measureInline('[data-test-post="satya"]', satyaMarks[0]),
          garyMeasure: measureInline('[data-test-post="gary"]', garyMarks[0]),
          satyaSublinkMarks: findMarksIn('[data-test-post="satya"] .li-reactions').length,
          garyBodyMentionMarks: findMarksIn('[data-test-post="gary"] .li-post-body').length,
          unmatchedTotal: findMarksIn('[data-test-post="unmatched"]').length,
        };
      });

      assert(liAudit.attrStamped === 0, `Expected 0 data-opencred-* attrs in LinkedIn DOM, found ${liAudit.attrStamped}`);
      assert(liAudit.satyaTotal === 1, `Expected 1 mark on Satya post, got ${liAudit.satyaTotal}`);
      assert(liAudit.garyTotal === 1, `Expected 1 mark on Gary post, got ${liAudit.garyTotal}`);
      assert(liAudit.satyaOutsideAnchor, 'Satya feed mark must NOT be a descendant of <a>');
      assert(liAudit.garyOutsideAnchor, 'Gary feed mark must NOT be a descendant of <a>');
      for (const m of [liAudit.satyaMeasure, liAudit.garyMeasure]) {
        console.log(
          `LINKEDIN MEASURE [${m.name}]: nameToMarkPx=${m.nameToMarkPx} nameToRingPx=${m.nameToRingPx} verticalCenterDeltaPx=${m.verticalCenterDeltaPx}`,
        );
        assert(m.inline, `LinkedIn mark for ${m.name} not aligned: deltaY=${m.verticalCenterDeltaPx}px`);
        assert(
          m.nameToRingPx >= 4.6 && m.nameToRingPx <= 5.4,
          `Expected LinkedIn nameToRingPx in 4.6..5.4px for ${m.name}, got ${m.nameToRingPx}`,
        );
      }
      assert(liAudit.satyaSublinkMarks === 0, `Expected 0 marks on LinkedIn sub-links, got ${liAudit.satyaSublinkMarks}`);
      assert(liAudit.garyBodyMentionMarks === 0, `Expected 0 marks on post paragraph mention, got ${liAudit.garyBodyMentionMarks}`);
      assert(liAudit.unmatchedTotal === 0, `Expected 0 marks on unmatched Jeff Bezos non-slug post, got ${liAudit.unmatchedTotal}`);

      // Hover Gary Marcus mark -> crisp LIGHT #FFFFFF popover
      const garyMark = page.locator('[data-test-post="gary"] a.update-components-actor__meta-link + span[style*="15px"]');
      const garyBox = await garyMark.boundingBox();
      assert(garyBox, 'Could not find Gary Marcus mark bounding box');
      await page.mouse.move(garyBox.x + garyBox.width / 2, garyBox.y + garyBox.height / 2);

      const state = await waitForPopoverOpen(cdp);
      await page.waitForTimeout(200);

      assert(state.theme === 'light', `Expected light popover on LinkedIn, got ${state.theme}`);
      assert(state.cardBg === 'rgb(255, 255, 255)', `Expected #FFFFFF light card background, got ${state.cardBg}`);
      assert(
        state.cardBox && state.cardBox.width >= 264 && state.cardBox.width <= 276,
        `Expected compact LinkedIn popover width (264-276px), got ${state.cardBox?.width}`,
      );
      assert(state.text.includes('Gary Marcus'), 'Gary popover missing name');
      assert(state.text.includes('79.3'), 'Gary popover missing 79.3 score');
      assert(state.text.includes('102 claims'), 'Gary popover missing 102 claims count');
      assert(state.text.includes('Factual'), 'Gary popover missing Factual sub-score');
      assert(state.text.includes('Predictions'), 'Gary popover missing Predictions sub-score');
      assert(state.intervalCount === 2, `Expected 2 interval bands in Gary popover, got ${state.intervalCount}`);
      assert(!state.text.includes('afflict generative AI in 2025'), 'Gary popover must not include unrelated claim text');
      assert(!state.text.includes('garymarcus.substack.com'), 'Gary popover must not include claim source metadata');
      assert(
        state.links.length === 1 &&
          state.links[0].href === 'https://opencred.ai/gary-marcus' &&
          state.links[0].text === 'View record',
        `Expected single View record link in Gary popover, got ${JSON.stringify(state.links)}`,
      );

      await page.screenshot({ path: path.join(VERIFY_DIR, 'ext-linkedin.png') });
      assert(errors.length === 0, `LinkedIn fixture errors: ${errors.join('; ')}`);

      await context.close();
      console.log('PASS LinkedIn fixture: 2 non-nested marks (closest("a") === null), 0 sub-link/false-positive marks, light #FFFFFF popover verified, ext-linkedin.png saved');
    }

    // 2a. High-DPI 3x Macro Crop of LinkedIn inline marks (Satya Nadella & Gary Marcus)
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 3 });
      const page = await context.newPage();
      await routeFixtureAndAvatars(page, 'https://www.linkedin.com/feed/', buildLinkedInFixtureHtml());
      await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });

      await page.waitForFunction(() => {
        const satya = document.querySelector('[data-test-post="satya"] a.update-components-actor__meta-link + span[style*="15px"]');
        const gary = document.querySelector('[data-test-post="gary"] a.update-components-actor__meta-link + span[style*="15px"]');
        return Boolean(satya && gary);
      }, { timeout: 5000 });
      await page.waitForTimeout(80);

      await page.addStyleTag({
        content: `
          .li-post-body, .li-reactions, .li-post-actions, [data-test-post="unmatched"] { display: none !important; }
          .li-post { padding: 12px 16px !important; }
        `,
      });
      await page.waitForTimeout(60);

      const liClip = await page.evaluate(() => {
        const satya = document.querySelector('[data-test-post="satya"]').getBoundingClientRect();
        const gary = document.querySelector('[data-test-post="gary"]').getBoundingClientRect();
        return {
          x: Math.max(0, Math.floor(satya.left - 8)),
          y: Math.max(0, Math.floor(satya.top - 8)),
          width: 320,
          height: Math.ceil(gary.bottom - satya.top + 16),
        };
      });

      await page.screenshot({
        path: path.join(VERIFY_DIR, 'ext-linkedin-macro.png'),
        clip: liClip,
      });

      await context.close();
      console.log('PASS LinkedIn 3x macro crop saved: ext-linkedin-macro.png');
    }

    // 2b. LinkedIn sub-page (/details/experience/) gets 0 badges, and root profile wrapped <h1> gets exactly 1 non-nested badge
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
      const page = await context.newPage();

      const subPageHtml = `<!doctype html><html><body><main>
        <section class="pv-top-card">
          <h1>Experience</h1>
          <a href="/in/satyanadella/overlay/contact-info/">Contact info</a>
          <a href="/in/satyanadella/details/experience/">Experience</a>
          <a href="/in/satyanadella/recent-activity/all/">Activity</a>
        </section>
      </main></body></html>`;
      await routeFixtureAndAvatars(page, 'https://www.linkedin.com/in/satyanadella/details/experience/', subPageHtml);
      await page.goto('https://www.linkedin.com/in/satyanadella/details/experience/', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });
      await page.waitForTimeout(250);

      const subPageMarks = await page.evaluate(() =>
        Array.from(document.querySelectorAll('span')).filter(
          (s) => s.style.width === '15px' && s.style.height === '15px',
        ).length,
      );
      assert(subPageMarks === 0, `Expected 0 badges on LinkedIn sub-page, got ${subPageMarks}`);

      const rootProfileHtml = `<!doctype html><html><body><main>
        <div class="pv-top-card">
          <div style="display:flex;align-items:center;">
            <a href="/in/satyanadella"><h1>Satya Nadella</h1></a>
          </div>
          <a href="/in/satyanadella/overlay/contact-info/">Contact info</a>
        </div>
      </main></body></html>`;
      await routeFixtureAndAvatars(page, 'https://www.linkedin.com/in/satyanadella/', rootProfileHtml);
      await page.goto('https://www.linkedin.com/in/satyanadella/', { waitUntil: 'load' });
      await page.addScriptTag({ path: CONTENT_SCRIPT_PATH });
      await page.waitForTimeout(250);

      const rootAudit = await page.evaluate(() => {
        const marks = Array.from(document.querySelectorAll('span')).filter(
          (s) => s.style.width === '15px' && s.style.height === '15px',
        );
        return {
          count: marks.length,
          allOutsideAnchor: marks.every((m) => m.closest('a') === null),
        };
      });
      assert(rootAudit.count === 1, `Expected exactly 1 mark on root profile wrapped <h1>, got ${rootAudit.count}`);
      assert(rootAudit.allOutsideAnchor, 'Root profile mark must not be nested inside <a>');

      await context.close();
      console.log('PASS LinkedIn sub-page & profile h1: 0 badges on /details/experience/, 1 non-nested badge on root profile');
    }

    // 3. Built Extension Popup (300px wide, compact at-rest utility sheet + live search results)
    {
      const context = await browser.newContext({ viewport: { width: 300, height: 600 }, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const errors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

      await page.goto(`http://127.0.0.1:${port}/popup.html`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.popup-shell', { timeout: 5000 });

      const restAudit = await page.evaluate(() => {
        const shell = document.querySelector('.popup-shell');
        const shellRect = shell?.getBoundingClientRect();
        const rows = document.querySelectorAll('.popup-row').length;
        const resultsSection = document.querySelector('.popup-results');
        const headerSvgs = document.querySelectorAll('.popup-header .popup-brand svg').length;
        const toggleLabels = Array.from(document.querySelectorAll('.popup-toggle-label')).map((el) => el.textContent?.trim());
        const toggleHeights = Array.from(document.querySelectorAll('.popup-toggle')).map((el) => el.getBoundingClientRect().height);
        const footerLinks = Array.from(document.querySelectorAll('.popup-footer-link')).map((a) => ({
          text: a.textContent?.trim(),
          href: a.getAttribute('href'),
        }));
        const activeSwitch = document.querySelector('.popup-toggle[aria-checked="true"] .popup-switch');
        const switchBg = activeSwitch ? window.getComputedStyle(activeSwitch).backgroundColor : null;
        const isInputFocused = document.activeElement?.classList.contains('popup-search-input') ?? false;
        return {
          width: shellRect ? Math.round(shellRect.width) : 0,
          height: shellRect ? Math.round(shellRect.height) : 0,
          rows,
          hasResultsSection: Boolean(resultsSection),
          headerSvgs,
          toggleLabels,
          toggleHeights,
          footerLinks,
          switchBg,
          isInputFocused,
        };
      });

      console.log(`POPUP REST MEASURE: width=${restAudit.width}px height=${restAudit.height}px rows=${restAudit.rows} focused=${restAudit.isInputFocused}`);
      assert(restAudit.width === 300, `Expected 300px popup width, got ${restAudit.width}`);
      assert(restAudit.height >= 205 && restAudit.height <= 245, `Expected compact at-rest popup height (205-245px), got ${restAudit.height}px`);
      assert(restAudit.rows === 0 && !restAudit.hasResultsSection, `Expected 0 people rows at rest, got ${restAudit.rows}`);
      assert(restAudit.headerSvgs === 1, `Expected 1 StageMark SVG in header, found ${restAudit.headerSvgs}`);
      assert(restAudit.isInputFocused, 'Expected search input autofocused on popup open');
      assert(
        JSON.stringify(restAudit.toggleLabels) === JSON.stringify(['Show on X', 'Show on LinkedIn']),
        `Unexpected toggle labels: ${JSON.stringify(restAudit.toggleLabels)}`,
      );
      assert(
        restAudit.toggleHeights.every((h) => h === 40),
        `Expected 40px toggle row heights, got ${JSON.stringify(restAudit.toggleHeights)}`,
      );
      assert(restAudit.switchBg === 'rgb(82, 82, 91)', `Expected neutral #52525B active switch track, got ${restAudit.switchBg}`);
      assert(
        restAudit.footerLinks.length === 2 &&
          restAudit.footerLinks[0].text === 'Open index' &&
          restAudit.footerLinks[0].href === 'https://opencred.ai' &&
          restAudit.footerLinks[1].text === 'Connect an agent' &&
          restAudit.footerLinks[1].href === 'https://opencred.ai/#connect',
        `Unexpected footer links: ${JSON.stringify(restAudit.footerLinks)}`,
      );

      // Resize viewport to exact compact popup height and capture at-rest screenshot
      await page.setViewportSize({ width: 300, height: restAudit.height });
      await page.waitForTimeout(80);
      await page.screenshot({ path: path.join(VERIFY_DIR, 'ext-popup.png') });

      // Toggle X switch OFF and verify OFF colors, then back ON
      const xToggle = page.locator('.popup-toggle').first();
      await xToggle.click();
      await page.waitForTimeout(160);
      const offStyle = await page.evaluate(() => {
        const sw = document.querySelector('.popup-toggle[aria-checked="false"] .popup-switch');
        const thumb = document.querySelector('.popup-toggle[aria-checked="false"] .popup-switch-thumb');
        return {
          bg: sw ? window.getComputedStyle(sw).backgroundColor : null,
          thumbBg: thumb ? window.getComputedStyle(thumb).backgroundColor : null,
        };
      });
      assert(offStyle.bg === 'rgb(24, 24, 27)', `Expected #18181B OFF switch track, got ${offStyle.bg}`);
      assert(offStyle.thumbBg === 'rgb(113, 113, 122)', `Expected #71717A OFF switch thumb, got ${offStyle.thumbBg}`);
      await xToggle.click();
      await page.waitForTimeout(160);

      // Test search results: cap at 5, @handle matching, keyboard nav, empty state, and Escape clear
      await page.setViewportSize({ width: 300, height: 600 });
      await page.fill('.popup-search-input', 'a');
      const cappedCount = await page.locator('.popup-row').count();
      assert(cappedCount === 5, `Expected search results capped at 5, got ${cappedCount}`);

      await page.fill('.popup-search-input', '@sama');
      assert((await page.locator('.popup-row').count()) === 1, 'Expected 1 row for "@sama"');

      // Low confidence search ("cramer") shows quiet "Low confidence" label instead of bright green score bar
      await page.fill('.popup-search-input', 'cramer');
      await page.waitForSelector('.popup-row', { timeout: 3000 });
      const cramerAudit = await page.evaluate(() => {
        const row = document.querySelector('.popup-row');
        return {
          text: row?.textContent ?? '',
          segments: row?.querySelectorAll('.oc-segments').length ?? 0,
          scoreEl: row?.querySelectorAll('.popup-row-score').length ?? 0,
          lowConfText: row?.querySelector('.popup-row-low-confidence')?.textContent?.trim() ?? '',
        };
      });
      assert(cramerAudit.text.includes('Jim Cramer'), 'Expected Jim Cramer in search results for "cramer"');
      assert(cramerAudit.lowConfText === 'Low confidence', `Expected "Low confidence" label for Jim Cramer, got "${cramerAudit.lowConfText}"`);
      assert(cramerAudit.segments === 0 && cramerAudit.scoreEl === 0, `Expected 0 score bars/numbers for low-confidence Jim Cramer, got segments=${cramerAudit.segments} scoreEl=${cramerAudit.scoreEl}`);

      // Medium confidence search ("thiel") stays clean and accurate
      await page.fill('.popup-search-input', 'thiel');
      await page.waitForSelector('.popup-row', { timeout: 3000 });
      const thielAudit = await page.evaluate(() => {
        const row = document.querySelector('.popup-row');
        return {
          text: row?.textContent ?? '',
          segments: row?.querySelectorAll('.oc-segments').length ?? 0,
          scoreText: row?.querySelector('.popup-row-score')?.textContent?.trim() ?? '',
        };
      });
      assert(thielAudit.text.includes('Peter Thiel'), 'Expected Peter Thiel in search results for "thiel"');
      assert(thielAudit.segments === 1 && thielAudit.scoreText === '71.2', `Expected clean score 71.2 + segments for Peter Thiel, got segments=${thielAudit.segments} score="${thielAudit.scoreText}"`);

      await page.fill('.popup-search-input', 'nonexistentperson999');
      assert((await page.locator('.popup-empty').count()) === 1, 'Expected empty state for unmatched query');
      assert(
        (await page.locator('.popup-empty-text').textContent())?.trim() === 'No matching record',
        'Expected "No matching record" empty state text',
      );

      // Type "dario" for live search screenshot + verify discrete pills and keyboard nav
      await page.fill('.popup-search-input', 'dario');
      await page.waitForSelector('.popup-row', { timeout: 3000 });
      const searchAudit = await page.evaluate(() => {
        const shell = document.querySelector('.popup-shell');
        const rows = Array.from(document.querySelectorAll('.popup-row'));
        const segContainer = document.querySelector('.oc-segments');
        const sliverCount = document.querySelectorAll('.oc-segment-fill').length;
        const firstActive = rows[0]?.getAttribute('data-active') === 'true';
        const darioFilled = rows[0]?.querySelectorAll('.oc-segment[data-filled="true"]').length ?? 0;
        return {
          height: shell ? Math.round(shell.getBoundingClientRect().height) : 0,
          rowCount: rows.length,
          firstText: rows[0]?.textContent ?? '',
          segGap: segContainer ? window.getComputedStyle(segContainer).columnGap : null,
          sliverCount,
          firstActive,
          darioFilled,
        };
      });
      console.log(`POPUP SEARCH MEASURE ("dario"): height=${searchAudit.height}px rows=${searchAudit.rowCount} filled=${searchAudit.darioFilled}`);
      assert(searchAudit.rowCount === 1, `Expected 1 row for "dario", got ${searchAudit.rowCount}`);
      assert(searchAudit.firstText.includes('Dario Amodei'), 'Expected Dario Amodei in search result');
      assert(searchAudit.segGap === '2px', `Expected 2px segment gap, got ${searchAudit.segGap}`);
      assert(searchAudit.sliverCount === 0, `Expected 0 fractional slivers, got ${searchAudit.sliverCount}`);
      assert(searchAudit.firstActive, 'Expected first search result highlighted as active');

      await page.setViewportSize({ width: 300, height: searchAudit.height });
      await page.waitForTimeout(80);
      await page.screenshot({ path: path.join(VERIFY_DIR, 'ext-popup-search.png') });

      // Press Escape -> clears search and returns to compact at-rest state
      await page.locator('.popup-search-input').focus();
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelectorAll('.popup-row').length === 0);

      assert(errors.length === 0, `Popup errors: ${errors.join('; ')}`);

      await context.close();
      console.log('PASS Popup: compact at-rest sheet (no people list) + live search verified, ext-popup.png & ext-popup-search.png saved');
    }
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
