/* opencred launch film v2: stage core.
 *
 * The stage is split into numbered files that render-demo-video-v2.mjs concatenates, in order,
 * into one closure. Everything on screen is a pure function of the time t passed to __seek(t), so
 * any frame can be rendered by any worker in any order.
 *
 * Data rules: every tracked person's post text and date comes verbatim from
 * web/src/data/subjects.json (a claim whose source is that X post) or web/src/app/featured-posts.ts.
 * Scores, verdicts and sources come from the same records through the extension's own code.
 * The everyday accounts are fictional ordinary people and never get a ring.
 */

const OC = window.OC;
const W = 1920;
const H = 1080;
/** 180° shutter at 60 fps; the renderer averages samples across the same window. */
const SHUTTER = 0.5 / 60;

// ---------------------------------------------------------------- math

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, x) => clamp((x - a) / (b - a));
const E = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  outQuint: (t) => 1 - Math.pow(1 - t, 5),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outSine: (t) => Math.sin((t * Math.PI) / 2),
  minJerk: (t) => t * t * t * (10 - 15 * t + 6 * t * t),
};
/** CSS cubic-bezier(x1, y1, x2, y2) as an easing function of u in [0, 1]. */
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (s) => ((ax * s + bx) * s + cx) * s;
  const sy = (s) => ((ay * s + by) * s + cy) * s;
  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let s = u;
    for (let i = 0; i < 40; i++) {
      const v = sx(s);
      if (Math.abs(v - u) < 1e-7) break;
      if (v < u) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return sy(s);
  };
}
// The extension's own curves (deep-view.ts, popover.ts): opening, and closing.
E.ocIn = cubicBezier(0.16, 1, 0.3, 1);
E.ocOut = cubicBezier(0.32, 0.72, 0, 1);

const tw = (t, t0, dur, ease = E.outCubic) => ease(inv(t0, t0 + dur, t));
const within = (t, a, b) => t >= a && t <= b;

/** Step response of a damped spring (0 → 1), f in Hz, z = damping ratio. */
function spring(u, f = 2.4, z = 0.72) {
  if (u <= 0) return 0;
  const w = 2 * Math.PI * f;
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * u) * (Math.cos(wd * u) + ((z * w) / wd) * Math.sin(wd * u));
  }
  return 1 - Math.exp(-w * u) * (1 + w * u);
}

function quadBezier(p0, p1, c, s) {
  const a = (1 - s) * (1 - s);
  const b = 2 * (1 - s) * s;
  const d = s * s;
  return [a * p0[0] + b * c[0] + d * p1[0], a * p0[1] + b * c[1] + d * p1[1]];
}

const r3 = (x) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- tiny DOM helpers

const h = (tag, cls, html) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html != null) el.innerHTML = html;
  return el;
};
const div = (id) => {
  const el = document.createElement('div');
  el.id = id;
  return el;
};
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escapes post text and colours @mentions and links the way each platform does. */
const richText = (s) => esc(s).replace(/(^|[\s(])(@[A-Za-z0-9_.]+[A-Za-z0-9_])/g, '$1<span class="lnk">$2</span>');
const setOpacity = (el, o) => {
  const v = clamp(o);
  el.style.opacity = String(Math.round(v * 10000) / 10000);
  el.style.visibility = v <= 0.0005 ? 'hidden' : 'visible';
};
const setVis = (el, on) => {
  el.style.visibility = on ? 'visible' : 'hidden';
};
const avatarUrl = (slug) => `https://opencred.ai/avatars/${slug}.jpg`;

/** Rect of el relative to ref (both measured with the camera at identity). */
function rectIn(el, ref) {
  const r = el.getBoundingClientRect();
  const b = ref.getBoundingClientRect();
  return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height, cx: r.left - b.left + r.width / 2, cy: r.top - b.top + r.height / 2 };
}

// ---------------------------------------------------------------- icons

const ICON = {
  lock: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none"><rect x="2.25" y="5.25" width="7.5" height="5.5" rx="1.4" stroke="currentColor" stroke-width="1.2"/><path d="M4 5.25V3.9a2 2 0 0 1 4 0v1.35" stroke="currentColor" stroke-width="1.2"/></svg>',
  // X logo as drawn on opencred.ai (XPlatformIcon)
  xlogo: (s) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" fill="currentColor"/></svg>`,
  bsky: (s) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 01-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z" fill="currentColor"/></svg>`,
  linkedin: (s) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" fill="currentColor"/></svg>`,
  home: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M21.591 7.146L12.52 1.157c-.316-.21-.724-.21-1.04 0l-9.071 5.99c-.26.173-.409.456-.409.757v13.183c0 .502.418.913.929.913H9.14c.51 0 .929-.41.929-.913v-7.075h3.909v7.075c0 .502.417.913.928.913h6.165c.511 0 .929-.41.929-.913V7.904c0-.301-.158-.584-.408-.758z" fill="currentColor"/></svg>`,
  homeLine: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M3.5 10.2L12 3.6l8.5 6.6V20a.9.9 0 0 1-.9.9h-4.9v-6.2H9.3v6.2H4.4a.9.9 0 0 1-.9-.9z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  search: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.75" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  bell: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M6 10.5a6 6 0 0 1 12 0v3.7l1.7 3.05H4.3L6 14.2z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.6 19.6a2.6 2.6 0 0 0 4.8 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  mail: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><rect x="2.9" y="4.9" width="18.2" height="14.2" rx="2.4" stroke="currentColor" stroke-width="1.9"/><path d="M3.5 7l8.5 6 8.5-6" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  chat: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M4 6.2A2.2 2.2 0 0 1 6.2 4h11.6A2.2 2.2 0 0 1 20 6.2v8.6a2.2 2.2 0 0 1-2.2 2.2H10l-4.6 3.4V17H6.2A2.2 2.2 0 0 1 4 14.8z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  hash: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M9.5 3.5L7.5 20.5M16.5 3.5l-2 17M4 8.5h16.5M3.5 15.5H20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  list: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="4.4" cy="6.5" r="1.3" fill="currentColor"/><circle cx="4.4" cy="12" r="1.3" fill="currentColor"/><circle cx="4.4" cy="17.5" r="1.3" fill="currentColor"/></svg>`,
  gear: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.9"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  bookmark: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M6 3.9h12v16.6l-6-4.2-6 4.2z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  person: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="4.1" stroke="currentColor" stroke-width="1.9"/><path d="M4 20.6c.8-4 4-6.1 8-6.1s7.2 2.1 8 6.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  people: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><circle cx="8.5" cy="8" r="3.4"/><path d="M2.5 19.2c.5-3.6 2.9-5.6 6-5.6s5.5 2 6 5.6z"/><circle cx="16.6" cy="9" r="2.8"/><path d="M15.6 13.9c.4-.1.8-.1 1.1-.1 2.6 0 4.6 1.7 5 4.8h-4.9c-.2-1.9-.6-3.4-1.2-4.7z"/></svg>`,
  briefcase: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="M9 4.2h6a1.6 1.6 0 0 1 1.6 1.6V7H20a1.9 1.9 0 0 1 1.9 1.9v9.4A1.9 1.9 0 0 1 20 20.2H4a1.9 1.9 0 0 1-1.9-1.9V8.9A1.9 1.9 0 0 1 4 7h3.4V5.8A1.6 1.6 0 0 1 9 4.2zm0 1.7V7h6V5.9z"/></svg>`,
  bubbleFill: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="M5.2 3.8h13.6a2.4 2.4 0 0 1 2.4 2.4v8.6a2.4 2.4 0 0 1-2.4 2.4H10l-5 3.8v-3.8a2.4 2.4 0 0 1-2.2-2.4V6.2a2.4 2.4 0 0 1 2.4-2.4z"/></svg>`,
  bellFill: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8a6.4 6.4 0 0 1 6.4 6.4v4.4l1.8 3.3H3.8l1.8-3.3V9.2A6.4 6.4 0 0 1 12 2.8zM9.3 18.4h5.4a2.7 2.7 0 0 1-5.4 0z"/></svg>`,
  homeFill: (s = 24) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l9.2 7.3v10.2a1 1 0 0 1-1 1h-5.6v-6.6H9.4v6.6H3.8a1 1 0 0 1-1-1V10.1z"/></svg>`,
  more: (s = 26) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.9"/><circle cx="7.6" cy="12" r="1.25" fill="currentColor"/><circle cx="12" cy="12" r="1.25" fill="currentColor"/><circle cx="16.4" cy="12" r="1.25" fill="currentColor"/></svg>`,
  feather: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M5 19.5c3-9 8-14 15-15-1 7-6 12-15 15z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M5 19.5l7-7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pencil: (s = 22) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M4.5 19.5l1-4.2L16 4.8a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14.2 6.6l3.2 3.2" stroke="currentColor" stroke-width="2"/></svg>`,
  reply: (s = 18.75) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M4.5 11.2c0-4 3.4-6.9 7.6-6.9h.5c4.2 0 7.4 3 7.4 6.9 0 3.6-2.9 6.6-6.9 6.9l-5.3 2.9v-3.6c-2-1.2-3.3-3.6-3.3-6.2z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/></svg>`,
  repost: (s = 18.75) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M4.5 9V7.5A2.5 2.5 0 0 1 7 5h11.2M15.6 2.4L18.2 5l-2.6 2.6M19.5 15v1.5a2.5 2.5 0 0 1-2.5 2.5H5.8M8.4 21.6L5.8 19l2.6-2.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  like: (s = 18.75) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M12 20.2s-7.6-4.6-8.6-9.6C2.7 7 5 4.4 8 4.4c1.8 0 3.2 1 4 2.4.8-1.4 2.2-2.4 4-2.4 3 0 5.3 2.6 4.6 6.2-1 5-8.6 9.6-8.6 9.6z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/></svg>`,
  views: (s = 18.75) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M5 20V13M10 20V4M15 20V9M20 20v-6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>`,
  share: (s = 18.75) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M12 3.5v11.5M7.6 7.6L12 3.2l4.4 4.4M4.5 14v4.6a1.9 1.9 0 0 0 1.9 1.9h11.2a1.9 1.9 0 0 0 1.9-1.9V14" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  dots: (s = 18.75) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>`,
  image: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.6" stroke="currentColor" stroke-width="1.9"/><circle cx="8.6" cy="9.4" r="1.7" fill="currentColor"/><path d="M4 17.5l5.2-4.6 3.4 3 3.6-3.6 4 4.2" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  gif: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><rect x="3" y="4.5" width="18" height="15" rx="2.6" stroke="currentColor" stroke-width="1.9"/><path d="M10 10.1H8.4a1.4 1.4 0 0 0-1.4 1.4v1a1.4 1.4 0 0 0 1.4 1.4H10v-2h-1M12.6 10v4M15.4 14v-4h2.4M15.4 12h1.9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  poll: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M5 6.5h9M5 12h14M5 17.5h6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  smile: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.6" stroke="currentColor" stroke-width="1.9"/><circle cx="9" cy="10" r="1.2" fill="currentColor"/><circle cx="15" cy="10" r="1.2" fill="currentColor"/><path d="M8.4 14.2a4.4 4.4 0 0 0 7.2 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  calendar: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><rect x="3.6" y="5" width="16.8" height="15" rx="2.4" stroke="currentColor" stroke-width="1.9"/><path d="M3.6 9.6h16.8M8.2 3.2v3.4M15.8 3.2v3.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  pin: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M12 21s-6.4-6.1-6.4-11.1a6.4 6.4 0 0 1 12.8 0C18.4 14.9 12 21 12 21z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="2.3" stroke="currentColor" stroke-width="1.9"/></svg>`,
  globe: (s = 12) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.3"/><path d="M1.8 8h12.4M8 1.8c1.8 1.7 2.7 3.8 2.7 6.2S9.8 12.5 8 14.2C6.2 12.5 5.3 10.4 5.3 8S6.2 3.5 8 1.8z" stroke="currentColor" stroke-width="1.3"/></svg>`,
  thumb: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M7.6 10.4l3.6-6.2c.3-.5.8-.7 1.3-.6 1 .2 1.6 1.2 1.3 2.2l-.9 3.4h5.2a2 2 0 0 1 2 2.3l-1.2 6.6a2.4 2.4 0 0 1-2.4 2H7.6zM3.4 10.4h4.2v9.7H3.4z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`,
  comment: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M4 5.6A1.8 1.8 0 0 1 5.8 3.8h12.4A1.8 1.8 0 0 1 20 5.6v9.2a1.8 1.8 0 0 1-1.8 1.8H11l-4.8 3.6v-3.6h-.4A1.8 1.8 0 0 1 4 14.8z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 9h8M8 12.4h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  send: (s = 20) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M20.5 3.5L3.6 10.2l6.6 3 3 6.6z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M20.5 3.5l-10.3 9.7" stroke="currentColor" stroke-width="1.7"/></svg>`,
  video: (s = 22) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><rect x="2.5" y="5" width="14" height="14" rx="2.4" fill="#5f9b41"/><path d="M17.5 10l4-2.6v9.2l-4-2.6z" fill="#5f9b41"/><path d="M8 9.4v5.2l4.4-2.6z" fill="#fff"/></svg>`,
  photo: (s = 22) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><rect x="2.5" y="3.5" width="19" height="17" rx="2.6" fill="#378fe9"/><circle cx="8.4" cy="9" r="2" fill="#fff"/><path d="M4.6 18l5-5 3.2 3 3.4-3.6 3.8 5.6z" fill="#fff"/></svg>`,
  article: (s = 22) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><rect x="3.5" y="2.5" width="17" height="19" rx="2.4" fill="#e06847"/><path d="M7.2 7.4h9.6M7.2 11h9.6M7.2 14.6h6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  rxLike: (s = 16) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#378fe9"/><path d="M5.2 7.4h1.5v4.3H5.2zM7.3 11.7V7.5l1.6-2.8c.2-.3.7-.3.9 0 .2.3.2.6.1.9l-.4 1.3h2.2c.6 0 1 .5.9 1.1l-.5 2.6c-.1.6-.6 1.1-1.2 1.1z" fill="#fff"/></svg>`,
  rxClap: (s = 16) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#44a05a"/><path d="M5.6 9.8l2.6-4.4c.3-.5.9-.6 1.3-.3.4.3.5.8.3 1.2l-.6 1.1 1.6-2.4c.3-.4.8-.5 1.2-.2.4.3.5.8.2 1.2l-2.3 3.6c-.7 1.2-2.2 1.8-3.5 1.2-.7-.3-1-.9-.8-1z" fill="#fff"/></svg>`,
  rxHeart: (s = 16) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#df704d"/><path d="M8 11.8S4.4 9.6 4.4 7.3c0-1.2.9-2.1 2-2.1.7 0 1.3.4 1.6 1 .3-.6.9-1 1.6-1 1.1 0 2 .9 2 2.1 0 2.3-3.6 4.5-3.6 4.5z" fill="#fff"/></svg>`,
  plus: (s = 16) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  chevronDown: (s = 12) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 12 12" fill="none"><path d="M2.6 4.4L6 7.8l3.4-3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chrome: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="5.455" fill="#FFFFFF"/><path d="M12 6.545H22.688A12 12 0 0 0 1.932 5.472L7.276 14.728A5.455 5.455 0 0 1 12 6.545Z" fill="#EA4335"/><path d="M1.932 5.472A12 12 0 0 0 11.38 23.984L16.724 14.728A5.455 5.455 0 0 1 7.276 14.728Z" fill="#34A853"/><path d="M11.38 23.984A12 12 0 0 0 22.688 6.545H12A5.455 5.455 0 0 1 16.724 14.728Z" fill="#FBBC05"/><circle cx="12" cy="12" r="4.364" fill="#4285F4"/></svg>`,
  cursor:
    '<svg width="24" height="30" viewBox="0 0 24 30"><path d="M3 2.2v21.3l5.3-5.1 3.4 8.1 3.6-1.5-3.4-7.9h7.4z" fill="#101010" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  // the opencred mark (web/src/components/opencred-icons.tsx, OpencredLogoMark)
  logo: (color) =>
    `<svg viewBox="0 0 20 20" width="100%" height="100%" fill="none"><circle cx="10" cy="10" r="8.25" fill="none" stroke="${color}" stroke-width="1.6"/><path d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z" fill="${color}"/></svg>`,
};

// ---------------------------------------------------------------- the opencred ring (geometry of createStageMarkSvg)

const RING_C = 2 * Math.PI * 5.5;
function wedgePath(share) {
  const c = clamp(share);
  if (c <= 0.0005) return '';
  if (c >= 0.9995) return 'M7 3.5A3.5 3.5 0 1 1 6.9999 3.5Z';
  const a = c * 2 * Math.PI;
  const x = 7 + 3.5 * Math.sin(a);
  const y = 7 - 3.5 * Math.cos(a);
  return `M7 7V3.5A3.5 3.5 0 ${c > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}Z`;
}

/** The inline mark src/content/mark.ts mounts beside a name, drawn so it can animate in. */
function buildMark(score, surface, size = 15) {
  const color = OC.scoreColor(score, surface);
  const el = h('span', 'ocmark');
  if (size !== 15) {
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
  }
  el.innerHTML = `<span class="halo"></span><svg width="${size}" height="${size}" viewBox="0 0 14 14" fill="none" aria-hidden="true"><circle class="r" cx="7" cy="7" r="5.5" fill="none" stroke="${color}" stroke-width="1.5" transform="rotate(-90 7 7)" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/><path class="wd" d="${wedgePath(score / 100)}" fill="${color}"/></svg>`;
  return {
    el,
    size,
    share: score / 100,
    svg: el.querySelector('svg'),
    ring: el.querySelector('.r'),
    wedge: el.querySelector('.wd'),
    halo: el.querySelector('.halo'),
    surface,
    lastDraw: -1,
    lastSweep: -1,
    lastKey: '',
  };
}

/** Pop-in: spring scale, ring stroke draws clockwise from 12 o'clock, wedge sweeps to the score. */
function markPose(u) {
  return {
    scale: u <= 0 ? 0 : 0.35 + 0.65 * spring(u, 3.1, 0.5),
    draw: tw(u, 0, 0.42, E.outCubic),
    sweep: tw(u, 0.08, 0.5, E.inOutCubic),
  };
}

/** u = seconds since the mark started drawing (negative: not there yet); fade multiplies opacity. */
function poseMark(m, u, fade = 1) {
  const { scale, draw, sweep } = markPose(u);
  const op = clamp(u / 0.08) * fade;
  const sc = u >= 1.2 ? 1 : scale;
  const s = r3(sc * (0.7 + 0.3 * fade));
  const key = `${s}|${r3(op)}`;
  if (key !== m.lastKey) {
    m.svg.style.transform = s === 1 ? '' : `scale(${s})`;
    m.svg.style.opacity = String(r3(op));
    m.lastKey = key;
  }
  const d = r3(draw);
  if (d !== m.lastDraw) {
    m.ring.setAttribute('stroke-dashoffset', String(RING_C * (1 - d)));
    m.lastDraw = d;
  }
  const sw = r3(sweep);
  if (sw !== m.lastSweep) {
    m.wedge.setAttribute('d', wedgePath(m.share * sw));
    m.lastSweep = sw;
  }
}

function setHalo(m, amount) {
  const color = m.surface === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(28, 28, 28, 0.09)';
  m.halo.style.boxShadow = amount > 0.001 ? `0 0 0 ${(3 * amount).toFixed(3)}px ${color}` : 'none';
}

// ---------------------------------------------------------------- data (verbatim from the repo)

const SUBJECTS = Object.fromEntries(OC.SUBJECTS.map((s) => [s.slug, s]));
// The storage stub that replaces src/lib/storage serves Deep View records from here, so the
// Deep View opens on a full cached record and never starts an async fetch.
globalThis.__OC_SUBJECTS = SUBJECTS;

function subject(slug) {
  const s = SUBJECTS[slug];
  if (!s) throw new Error(`missing subject ${slug}`);
  if (!OC.shouldShowInlineMark(s)) throw new Error(`${slug} would not get an inline mark`);
  return s;
}
function claimOf(slug, id) {
  const c = subject(slug).claims.find((k) => k.id === id);
  if (!c) throw new Error(`missing claim ${slug} ${id}`);
  return c;
}
function featured(list, slug) {
  const p = list.find((k) => k.slug === slug);
  if (!p) throw new Error(`missing featured post ${slug}`);
  return p;
}

const ELON = subject('elon-musk');
const CLAIM_X = 'c_ba4031f93ee0'; // "𝕏 is the number 1 source of news on Earth." (mostly_false)
const CLAIM_SPACEX = 'c_bffe90f2ab15'; // "Congrats to the SpaceX team on achieving 96 launches in 2023!" (true)
claimOf('elon-musk', CLAIM_X);
claimOf('elon-musk', CLAIM_SPACEX);

// The film's "today": recent posts get relative times, older ones the platform's date format.
const TODAY = new Date(Date.UTC(2026, 11, 5));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}
/** X and Bluesky: "Sep 12" this year, "Dec 5, 2024" before. */
function socialDate(iso) {
  const { y, m, d } = parseIso(iso);
  return y === TODAY.getUTCFullYear() ? `${MON[m - 1]} ${d}` : `${MON[m - 1]} ${d}, ${y}`;
}
/** Featured posts carry display dates like "Dec 31, 2024"; drop the year for this year's posts. */
function socialDateFromDisplay(s) {
  const m = s.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (m && Number(m[3]) === TODAY.getUTCFullYear()) return `${m[1]} ${m[2]}`;
  return s;
}
/** LinkedIn shows age: "1w", "8mo", "4yr". */
function linkedinAge(display) {
  let y;
  let mo;
  let d = 1;
  let m = display.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (m) {
    mo = MON.indexOf(m[1]);
    d = Number(m[2]);
    y = Number(m[3]);
  } else {
    m = display.match(/^([A-Z][a-z]{2}) (\d{4})$/);
    if (!m) throw new Error(`unparsed LinkedIn date ${display}`);
    mo = MON.indexOf(m[1]);
    y = Number(m[2]);
  }
  const days = Math.floor((TODAY - Date.UTC(y, mo, d)) / 86400000);
  if (days < 7) return `${Math.max(1, days)}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  const months = (TODAY.getUTCFullYear() - y) * 12 + (TODAY.getUTCMonth() - mo) - (TODAY.getUTCDate() < d ? 1 : 0);
  if (months < 12) return `${Math.max(1, months)}mo`;
  return `${Math.floor(months / 12)}yr`;
}

// ---------------------------------------------------------------- everyday avatars (flat illustrations)

const AVATARS = {
  viewer:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#CFD9DE"/><circle cx="20" cy="16" r="7" fill="#fff"/><path d="M6.5 38c1.6-7.4 6.8-11.2 13.5-11.2S31.9 30.6 33.5 38z" fill="#fff"/></svg>',
  peaks:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#F3E3CF"/><circle cx="27.5" cy="13" r="5" fill="#D9822B"/><path d="M-2 34L12 16l8 10 6-6 16 14v8H-2z" fill="#2F6F73"/><path d="M-2 40l14-12 9 6 7-4 14 10z" fill="#24515A"/></svg>',
  bauhaus:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#EFE6D6"/><circle cx="15" cy="17" r="9" fill="#C8553D"/><rect x="24" y="8" width="6" height="25" fill="#24364B"/><rect x="8" y="29" width="16" height="4" fill="#D9A441"/></svg>',
  sea:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#BCD4E6"/><circle cx="20" cy="23" r="7" fill="#F2C14E"/><rect y="23" width="40" height="17" fill="#2B5A7A"/><path d="M6 28h9M22 31h12M10 35h8" stroke="#BCD4E6" stroke-width="1.4" stroke-linecap="round"/></svg>',
  leaf:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#DDE8D2"/><path d="M10 31C10 18 19 9 31 9c0 13-9 22-21 22z" fill="#5E8C4E"/><path d="M11 30L27 13" stroke="#DDE8D2" stroke-width="1.6" stroke-linecap="round"/></svg>',
  topo:
    '<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" fill="#EDE3D1"/><path d="M4 30c6-3 9-10 16-10s10 6 17 4M2 22c7-3 9-11 17-11s12 6 19 3M6 37c6-2 9-7 15-7s10 4 17 3" stroke="#9C7A54" stroke-width="1.6" stroke-linecap="round"/><circle cx="20" cy="20" r="2.2" fill="#9C7A54"/></svg>',
  sunflower:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#F5EBD3"/><g fill="#E3A82B">' +
    Array.from({ length: 10 }, (_, i) => `<ellipse cx="20" cy="9.6" rx="3.2" ry="6.4" transform="rotate(${i * 36} 20 20)"/>`).join('') +
    '</g><circle cx="20" cy="20" r="6.2" fill="#6B4A2B"/></svg>',
  books:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#E9E2D6"/><rect x="9" y="11" width="6" height="21" rx="1" fill="#9E3B2F"/><rect x="16" y="8" width="6" height="24" rx="1" fill="#2F6F73"/><rect x="23.5" y="12" width="6" height="20" rx="1" fill="#D9A441" transform="rotate(8 26.5 22)"/><rect x="6" y="32" width="28" height="2" fill="#6B5B45"/></svg>',
  pinmap:
    '<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" fill="#DCE6EC"/><path d="M2 30c8-4 12 2 20-2s10-8 16-6M2 16c7 2 11-4 18-2s11 6 18 2" stroke="#9FB4C2" stroke-width="1.5"/><path d="M20 31s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z" fill="#C8553D"/><circle cx="20" cy="19" r="2.6" fill="#DCE6EC"/></svg>',
  kale:
    '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#E4ECD9"/><path d="M20 33c-7-3-11-10-9-18 5 1 8 5 9 10 1-6 4-10 9-11 2 8-2 16-9 19z" fill="#4F7A45"/><path d="M20 33V17" stroke="#E4ECD9" stroke-width="1.4" stroke-linecap="round"/></svg>',
  nodes:
    '<svg viewBox="0 0 40 40" fill="none"><rect width="40" height="40" fill="#E1E7EE"/><path d="M11 13l9 14 9-14" stroke="#24364B" stroke-width="2"/><circle cx="11" cy="13" r="4" fill="#24364B"/><circle cx="29" cy="13" r="4" fill="#24364B"/><circle cx="20" cy="27" r="4.6" fill="#D9822B"/></svg>',
  initials: (text, bg) =>
    `<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="${bg}"/><text x="20" y="25.2" text-anchor="middle" font-family="Inter, sans-serif" font-size="14" font-weight="600" fill="#ffffff" letter-spacing="0.2">${text}</text></svg>`,
};

/** Avatar element for a tracked subject (real photo) or an everyday account (illustration). */
function avatarEl(spec, size) {
  const el = h('div', 'av');
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  if (spec.slug) el.innerHTML = `<img src="${avatarUrl(spec.slug)}" alt="">`;
  else el.innerHTML = spec.avatarSvg;
  return el;
}
