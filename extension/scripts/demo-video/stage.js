/* opencred launch film: stage script.
 *
 * Everything on screen is a pure function of the time t (seconds) passed to window.__seek(t),
 * so any frame can be rendered by any worker in any order. The extension UI is the real thing:
 * the Deep View and the hover inspector come from src/content/*.ts (bundled as window.OC), and
 * every post, score, claim, date and source comes from web/src/app/featured-posts.ts and
 * web/src/data/subjects.json. Nothing on screen is typed in by hand except the captions, which
 * reuse opencred's own site, manifest and store copy.
 */
(() => {
  'use strict';

  const OC = window.OC;
  const W = 1920;
  const H = 1080;
  /** 180° shutter at 60 fps; the renderer averages samples across the same window. */
  const SHUTTER = 0.5 / 60;

  // ---------------------------------------------------------------- data (verbatim from the repo)

  const SUBJECTS = Object.fromEntries(OC.SUBJECTS.map((s) => [s.slug, s]));
  // The storage stub that replaces src/lib/storage serves Deep View records from here, so the
  // Deep View opens on a full cached record and never starts an async fetch.
  globalThis.__OC_SUBJECTS = SUBJECTS;
  const POST_ORDER = ['warren-buffett', 'dario-amodei', 'elon-musk', 'nassim-taleb'];
  const POSTS = POST_ORDER.map((slug) => {
    const post = OC.FEATURED_X_POSTS.find((p) => p.slug === slug);
    if (!post) throw new Error(`missing featured post ${slug}`);
    return { ...post, subject: SUBJECTS[slug] };
  });
  const ELON = SUBJECTS['elon-musk'];
  const DARIO = SUBJECTS['dario-amodei'];
  const CLAIM_X = 'c_ba4031f93ee0'; // "𝕏 is the number 1 source of news on Earth." (mostly_false)
  const CLAIM_SPACEX = 'c_bffe90f2ab15'; // "Congrats to the SpaceX team on achieving 96 launches in 2023!" (true)
  for (const id of [CLAIM_X, CLAIM_SPACEX]) {
    if (!ELON.claims.some((c) => c.id === id)) throw new Error(`missing claim ${id}`);
  }
  const SEARCH_QUERY = 'sam';

  // ---------------------------------------------------------------- timeline (seconds)
  // 100 BPM: one bar is 2.4 s. The cut out of the hook lands on bar 1, the wordmark on bar 10 beat 2.

  const TL = {
    hookWords: [-0.3, -0.2, -0.1],
    hookLine2: [0.5, 0.56, 0.63, 0.72, 0.81],
    hookLogo: 1.12,
    zoomStart: 1.74,
    cut: 2.4,
    rings: { 'warren-buffett': 2.36, 'dario-amodei': 3.0, 'elon-musk': 3.18, 'nassim-taleb': 3.36 },
    capFeed: [3.45, 5.2],
    cursorIn: 4.95,
    hoverRing: 6.25,
    inspOpen: 6.35,
    reframeHover: 6.95,
    capHover: [7.15, 8.25],
    toFactual: 7.35,
    clickFactual: 8.4,
    capDeep: [8.9, 10.15],
    zoomVerdict: 10.1,
    toCite: 11.0,
    clickCite: 11.65,
    flash: [11.72, 12.85],
    capCite: [11.9, 12.95],
    toSidebar: 13.15,
    clickSpaceX: 13.85,
    zoomTrue: 14.0,
    toClose: 15.45,
    clickClose: 15.95,
    toToolbar: 16.15,
    clickToolbar: 16.85,
    capPopup: [17.25, 19.25],
    keys: [17.6, 17.8, 17.97],
    popupClose: 19.4,
    toWide: 19.4,
    hoverDario: 20.25,
    sweep: [20.75, 21.65],
    capDark: [21.35, 22.65],
    tilt: 22.85,
    endWord: 24.6,
    endTag: 25.05,
    endPills: 25.35,
    end: 30.0,
  };
  const DURATION = TL.end;
  // World y (browser px) of the horizon line the end card hangs from, above the browser.
  const ANCHOR_Y = -300;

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
    outQuart: (t) => 1 - Math.pow(1 - t, 4),
    outQuint: (t) => 1 - Math.pow(1 - t, 5),
    // shifted so it starts at exactly 0 (the textbook form jumps to 2^-10 at t = 0+)
    inExpo: (t) => (t <= 0 ? 0 : (Math.pow(2, 10 * t - 10) - 1 / 1024) / (1 - 1 / 1024)),
    inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    outSine: (t) => Math.sin((t * Math.PI) / 2),
    minJerk: (t) => t * t * t * (10 - 15 * t + 6 * t * t),
  };
  const tw = (t, t0, dur, ease = E.outCubic) => ease(inv(t0, t0 + dur, t));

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
  const setOpacity = (el, o) => {
    const v = clamp(o);
    el.style.opacity = String(Math.round(v * 10000) / 10000);
    el.style.visibility = v <= 0.0005 ? 'hidden' : 'visible';
  };
  const avatarUrl = (slug) => `https://opencred.ai/avatars/${slug}.jpg`;

  // ---------------------------------------------------------------- icons

  const ICON = {
    lock: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none"><rect x="2.25" y="5.25" width="7.5" height="5.5" rx="1.4" stroke="currentColor" stroke-width="1.2"/><path d="M4 5.25V3.9a2 2 0 0 1 4 0v1.35" stroke="currentColor" stroke-width="1.2"/></svg>',
    xlogo: (s) =>
      `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" fill="currentColor"/></svg>`,
    home: '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M21.591 7.146L12.52 1.157c-.316-.21-.724-.21-1.04 0l-9.071 5.99c-.26.173-.409.456-.409.757v13.183c0 .502.418.913.929.913H9.14c.51 0 .929-.41.929-.913v-7.075h3.909v7.075c0 .502.417.913.928.913h6.165c.511 0 .929-.41.929-.913V7.904c0-.301-.158-.584-.408-.758z" fill="currentColor"/></svg>',
    search: (s = 26) =>
      `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.75" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    bell: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M6 10.5a6 6 0 0 1 12 0v3.7l1.7 3.05H4.3L6 14.2z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.6 19.6a2.6 2.6 0 0 0 4.8 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    mail: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><rect x="2.9" y="4.9" width="18.2" height="14.2" rx="2.4" stroke="currentColor" stroke-width="1.9"/><path d="M3.5 7l8.5 6 8.5-6" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    bookmark: (s = 26) =>
      `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M6 3.9h12v16.6l-6-4.2-6 4.2z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
    person: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="4.1" stroke="currentColor" stroke-width="1.9"/><path d="M4 20.6c.8-4 4-6.1 8-6.1s7.2 2.1 8 6.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    more: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.9"/><circle cx="7.6" cy="12" r="1.25" fill="currentColor"/><circle cx="12" cy="12" r="1.25" fill="currentColor"/><circle cx="16.4" cy="12" r="1.25" fill="currentColor"/></svg>',
    feather: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M5 19.5c3-9 8-14 15-15-1 7-6 12-15 15z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M5 19.5l7-7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    reply: '<svg width="18.75" height="18.75" viewBox="0 0 24 24" fill="none"><path d="M4.5 11.2c0-4 3.4-6.9 7.6-6.9h.5c4.2 0 7.4 3 7.4 6.9 0 3.6-2.9 6.6-6.9 6.9l-5.3 2.9v-3.6c-2-1.2-3.3-3.6-3.3-6.2z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/></svg>',
    repost: '<svg width="18.75" height="18.75" viewBox="0 0 24 24" fill="none"><path d="M4.5 9V7.5A2.5 2.5 0 0 1 7 5h11.2M15.6 2.4L18.2 5l-2.6 2.6M19.5 15v1.5a2.5 2.5 0 0 1-2.5 2.5H5.8M8.4 21.6L5.8 19l2.6-2.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    like: '<svg width="18.75" height="18.75" viewBox="0 0 24 24" fill="none"><path d="M12 20.2s-7.6-4.6-8.6-9.6C2.7 7 5 4.4 8 4.4c1.8 0 3.2 1 4 2.4.8-1.4 2.2-2.4 4-2.4 3 0 5.3 2.6 4.6 6.2-1 5-8.6 9.6-8.6 9.6z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/></svg>',
    views: '<svg width="18.75" height="18.75" viewBox="0 0 24 24" fill="none"><path d="M5 20V13M10 20V4M15 20V9M20 20v-6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>',
    share: '<svg width="18.75" height="18.75" viewBox="0 0 24 24" fill="none"><path d="M12 3.5v11.5M7.6 7.6L12 3.2l4.4 4.4M4.5 14v4.6a1.9 1.9 0 0 0 1.9 1.9h11.2a1.9 1.9 0 0 0 1.9-1.9V14" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    dots: '<svg width="18.75" height="18.75" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>',
    chrome: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="5.455" fill="#FFFFFF"/><path d="M12 6.545H22.688A12 12 0 0 0 1.932 5.472L7.276 14.728A5.455 5.455 0 0 1 12 6.545Z" fill="#EA4335"/><path d="M1.932 5.472A12 12 0 0 0 11.38 23.984L16.724 14.728A5.455 5.455 0 0 1 7.276 14.728Z" fill="#34A853"/><path d="M11.38 23.984A12 12 0 0 0 22.688 6.545H12A5.455 5.455 0 0 1 16.724 14.728Z" fill="#FBBC05"/><circle cx="12" cy="12" r="4.364" fill="#4285F4"/></svg>`,
    // X wordmark as drawn on opencred.ai (web/src/components/opencred-icons.tsx, XWordmarkIcon)
    xword:
      '<svg viewBox="0 0 24 24" fill="none" width="100%" height="100%"><path d="M18.2 2.25h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9.1L.9 2.25h7l4.8 6.4 5.5-6.4Zm-1.2 18h1.9L7.1 4.15H5.1l11.9 16.1Z" fill="currentColor"/></svg>',
    cursor:
      '<svg width="24" height="30" viewBox="0 0 24 30"><path d="M3 2.2v21.3l5.3-5.1 3.4 8.1 3.6-1.5-3.4-7.9h7.4z" fill="#101010" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>',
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

  function buildMark(score, surface) {
    const color = OC.scoreColor(score, surface);
    const el = h('span', 'ocmark');
    el.innerHTML = `<span class="halo"></span><svg width="15" height="15" viewBox="0 0 14 14" fill="none" aria-hidden="true"><circle class="r" cx="7" cy="7" r="5.5" fill="none" stroke="${color}" stroke-width="1.5" transform="rotate(-90 7 7)" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/><path class="wd" d="${wedgePath(score / 100)}" fill="${color}"/></svg>`;
    return {
      el,
      share: score / 100,
      svg: el.querySelector('svg'),
      ring: el.querySelector('.r'),
      wedge: el.querySelector('.wd'),
      halo: el.querySelector('.halo'),
      surface,
      lastDraw: -1,
      lastSweep: -1,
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

  function drawMark(m, t, t0) {
    const u = t - t0;
    const { scale, draw, sweep } = markPose(u);
    m.svg.style.transform = u >= 1.2 ? '' : `scale(${scale.toFixed(4)})`;
    m.svg.style.opacity = String(clamp(u / 0.08));
    const d = Math.round(draw * 1000) / 1000;
    if (d !== m.lastDraw) {
      m.ring.setAttribute('stroke-dashoffset', String(RING_C * (1 - d)));
      m.lastDraw = d;
    }
    const s = Math.round(sweep * 1000) / 1000;
    if (s !== m.lastSweep) {
      m.wedge.setAttribute('d', wedgePath(m.share * s));
      m.lastSweep = s;
    }
  }

  function setHalo(m, amount) {
    const color = m.surface === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(28, 28, 28, 0.09)';
    m.halo.style.boxShadow = amount > 0.001 ? `0 0 0 ${(3 * amount).toFixed(3)}px ${color}` : 'none';
  }

  // ---------------------------------------------------------------- browser + X page

  function buildBrowser(theme) {
    const surface = theme === 'dark' ? 'dark' : 'light';
    const root = h('div', `browser ${theme}`);
    const chrome = h('div', 'chrome');
    chrome.innerHTML = `<div class="lights"><i></i><i></i><i></i></div>
      <div class="url">${ICON.lock}<span>x.com/home</span></div>
      <div class="ext-btn"><div class="ext-hover"></div><img src="${window.__DEMO.icon128}" alt=""></div>`;
    root.appendChild(chrome);
    const viewport = h('div', 'viewport');
    root.appendChild(viewport);

    const page = h('div', 'xpage');
    viewport.appendChild(page);

    page.appendChild(
      h(
        'div',
        'xnav',
        `<div class="ni">${ICON.xlogo(30)}</div><div class="ni">${ICON.home}</div><div class="ni">${ICON.search()}</div><div class="ni">${ICON.bell}</div><div class="ni">${ICON.mail}</div><div class="ni">${ICON.bookmark()}</div><div class="ni">${ICON.person}</div><div class="ni">${ICON.more}</div><div class="post-btn">${ICON.feather}</div>`,
      ),
    );

    const main = h('div', 'xmain');
    main.appendChild(h('div', 'xtabs', '<div class="xtab on">For you</div><div class="xtab">Following</div>'));
    const feed = h('div', 'xfeed');
    main.appendChild(feed);
    page.appendChild(main);

    page.appendChild(
      h(
        'div',
        'xside',
        `<div class="xsearch">${ICON.search(18)}<span>Search</span></div>
         <div class="xfooter"><span>Terms of Service</span><span>Privacy Policy</span><span>Cookie Policy</span><span>Accessibility</span><span>Ads info</span><span>More ···</span><span>© 2026 X Corp.</span></div>`,
      ),
    );

    const posts = {};
    for (const p of POSTS) {
      const s = p.subject;
      const art = h('article', 'xpost');
      art.innerHTML = `<div class="xavatar"><img src="${avatarUrl(p.slug)}" alt=""></div>
        <div class="xbody">
          <div class="xhead"><span class="xname">${esc(s.name)}</span><span class="mk"></span><span class="xhandle">@${esc(s.x_handle)}</span><span class="xdot">·</span><span class="xdate">${esc(p.date)}</span><span class="xmore">${ICON.dots}</span></div>
          <div class="xtext">${esc(p.body)}</div>
          <div class="xactions">
            <span class="xact">${ICON.reply}<span>${esc(p.replies)}</span></span>
            <span class="xact">${ICON.repost}<span>${esc(p.reposts)}</span></span>
            <span class="xact">${ICON.like}<span>${esc(p.likes)}</span></span>
            <span class="xact">${ICON.views}<span>${esc(p.views)}</span></span>
            <span class="xact-right">${ICON.bookmark(18.75)}${ICON.share}</span>
          </div>
        </div>`;
      const mark = buildMark(s.score, surface);
      art.querySelector('.mk').replaceWith(mark.el);
      feed.appendChild(art);
      posts[p.slug] = { el: art, mark };
    }

    return { root, chrome, viewport, page, posts, extBtn: chrome.querySelector('.ext-btn'), surface };
  }

  // ---------------------------------------------------------------- real hover inspector (cloned, no listeners)

  // Nothing inside the world may ask for its own compositor layer (see camOuter): under the
  // camera's perspective such a layer is rasterised at a fallback scale and looks soft when zoomed.
  // The extension resets its host with `all: initial`, which also resets visibility to visible: a
  // hidden world would still show its inspectors. Inherit it again.
  const INSPECTOR_OVERRIDES = `
    :host { visibility: inherit !important; }
    .oc-inspector-wrap, .oc-inspector-wrap[data-open="true"] { transition: none !important; will-change: auto !important; }
    *:focus-visible { box-shadow: none !important; }
  `;

  function buildInspector(subject, surface, parent) {
    const pc = new OC.PopoverController();
    pc.ensureMounted();
    pc.populateInspector(subject, surface);
    const styleText = pc.shadow.querySelector('style').textContent;
    const wrap = pc.inspectorWrap.cloneNode(true);
    pc.host.remove();
    if (typeof pc.unbindGlobalListeners === 'function') pc.unbindGlobalListeners();

    const host = h('div', 'insp-host');
    const sr = host.attachShadow({ mode: 'open' });
    const st = document.createElement('style');
    st.textContent = styleText + INSPECTOR_OVERRIDES;
    sr.appendChild(st);
    wrap.style.display = 'block';
    wrap.setAttribute('data-open', 'true');
    wrap.setAttribute('data-placement', 'top');
    sr.appendChild(wrap);
    parent.appendChild(host);
    return { host, sr, wrap, inspector: wrap.querySelector('.oc-inspector') };
  }

  /** Places an inspector the way PopoverController.positionInspector does: above the ring, its
   *  own ring on the same vertical axis as the inline mark. */
  function placeInspector(insp, markEl, viewportEl) {
    const vr = viewportEl.getBoundingClientRect();
    const mr = markEl.getBoundingClientRect();
    insp.wrap.style.left = '0px';
    insp.wrap.style.top = '0px';
    const wr = insp.wrap.getBoundingClientRect();
    const ringSvg = insp.inspector.querySelector('.oc-insp-head-left svg');
    const innerOffset = ringSvg ? ringSvg.getBoundingClientRect().left - wr.left : 13;
    const inspH = wr.height;
    const top = mr.top - vr.top - inspH - 8;
    const left = mr.left - vr.left - innerOffset;
    insp.wrap.style.left = `${left}px`;
    insp.wrap.style.top = `${top}px`;
    return { left, top, width: wr.width, height: inspH };
  }

  // ---------------------------------------------------------------- real Deep View

  const DEEP_OVERRIDES = `
    :host { visibility: inherit !important; }
    *, *::before, *::after { transition: none !important; animation: none !important; will-change: auto !important; }
    .oc-backdrop, .oc-backdrop[data-open="true"] { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
    .oc-claim-list, .oc-canvas-body { overflow: hidden !important; }
    *:focus-visible { box-shadow: none !important; outline: none !important; }
    .oc-source-row[data-flash="true"] { box-shadow: none; }
  `;

  function buildDeepView(slot, { category, claimId, surface = 'light', overlay = false }) {
    const dv = new OC.DeepViewController();
    dv.open({ subject: ELON, surface, initialCategory: category });
    if (claimId && dv.selectedClaimId !== claimId) {
      dv.selectedClaimId = claimId;
      dv.render();
    }
    const host = dv.host;
    slot.appendChild(host);
    const st = document.createElement('style');
    st.textContent = DEEP_OVERRIDES;
    host.shadowRoot.appendChild(st);
    dv.backdrop.setAttribute('data-open', 'true');
    if (overlay) dv.backdrop.style.background = 'transparent';
    return {
      dv,
      host,
      sr: host.shadowRoot,
      backdrop: dv.backdrop,
      win: dv.windowEl,
      body: () => host.shadowRoot.querySelector('.oc-canvas-body'),
    };
  }

  // ---------------------------------------------------------------- toolbar popup (entrypoints/popup/App.tsx markup + style.css)

  function matchRank(subject, rawQuery) {
    const q = rawQuery.toLowerCase();
    const handleQuery = q.startsWith('@') ? q.slice(1) : q;
    const name = subject.name.toLowerCase();
    const handle = subject.x_handle?.toLowerCase() ?? '';
    const bskyHandle = subject.bluesky_handle?.toLowerCase() ?? '';
    const slug = subject.slug.toLowerCase();
    const role = subject.role.toLowerCase();
    if (handleQuery && (handle === handleQuery || bskyHandle === handleQuery)) return 1;
    if (name.startsWith(q)) return 2;
    if (handleQuery && ((handle && handle.startsWith(handleQuery)) || (bskyHandle && bskyHandle.startsWith(handleQuery)))) return 3;
    if (name.includes(q)) return 4;
    if (handleQuery && ((handle && handle.includes(handleQuery)) || (bskyHandle && bskyHandle.includes(handleQuery)))) return 5;
    if (slug.includes(handleQuery)) return 6;
    if (role.includes(q)) return 7;
    return 0;
  }

  function searchResults(query) {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const ranked = [];
    for (const subject of OC.SUBJECTS) {
      const rank = matchRank(subject, trimmed);
      if (rank > 0) ranked.push({ subject, rank });
    }
    const shown = (s) => (OC.scoreDisplay(s).kind === 'score' ? s.score : -1);
    ranked.sort((a, b) => a.rank - b.rank || shown(b.subject) - shown(a.subject));
    return ranked.slice(0, 5).map((e) => e.subject);
  }

  function stageMarkHtml(score, size, surface, confidence, colorOverride) {
    const svg = OC.createStageMarkSvg(score, size, surface, confidence, colorOverride);
    return svg.outerHTML;
  }

  function rowScoreHtml(subject) {
    const d = OC.scoreDisplay(subject);
    if (d.kind !== 'score') return `<span class="popup-row-low">${esc(d.label)}</span>`;
    return `${stageMarkHtml(subject.score, 14, 'light', d.confidence)}<span class="popup-row-score">${esc(d.text)}</span>`;
  }

  const TOGGLE = (label) =>
    `<button type="button" role="switch" aria-checked="true" class="popup-toggle"><span class="popup-toggle-label">${label}</span><span class="popup-switch" aria-hidden="true"><span class="popup-switch-thumb"></span></span></button>`;

  function popupHtml(query, caretOn) {
    const results = searchResults(query);
    const isSearching = query.trim().length > 0;
    const input = query
      ? `${esc(query)}${caretOn ? '<span class="caret"></span>' : ''}`
      : `${caretOn ? '<span class="caret" style="margin-left:0;margin-right:1px"></span>' : ''}<span class="ph">Search ${OC.SUBJECTS.length} records</span>`;
    let list;
    if (isSearching) {
      list = `<section class="popup-results">${results
        .map(
          (s, i) =>
            `<button type="button" class="popup-row" data-active="${i === 0}"><span class="popup-row-left"><span class="popup-row-name">${esc(s.name)}</span>${s.role ? `<span class="popup-row-role">${esc(s.role)}</span>` : ''}</span><span class="popup-row-right">${rowScoreHtml(s)}</span></button>`,
        )
        .join('')}</section>`;
    } else {
      list = `<section class="popup-onpage"><div class="popup-sec-label">On this page</div>${POSTS.map(
        (p) =>
          `<button type="button" class="popup-row popup-row--compact"><span class="popup-row-name">${esc(p.subject.name)}</span><span class="popup-row-right">${rowScoreHtml(p.subject)}</span></button>`,
      ).join('')}</section>`;
    }
    return `<div class="popup-shell" data-theme="light">
      <header class="popup-header">
        <div class="popup-brand">${stageMarkHtml(75, 15, 'light', 'high', '#1C1C1C')}<span class="popup-wordmark">opencred</span></div>
        <span class="popup-status"><span class="popup-status-dot"></span><span>Active on x.com</span></span>
      </header>
      <div class="popup-search-wrap"><div class="popup-search-box" style="border-color: var(--ink-4)">
        <svg class="popup-search-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.75" stroke="currentColor" stroke-width="1.5"/><path d="M10.75 10.75L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
        <div class="popup-search-input">${input}</div>
        ${query ? '<button type="button" class="popup-search-clear"><svg viewBox="0 0 12 12" width="11" height="11" fill="none"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>' : ''}
      </div></div>
      ${list}
      <section class="popup-controls">${TOGGLE('Show rings on X')}${TOGGLE('Show rings on LinkedIn')}${TOGGLE('Show rings on Bluesky')}</section>
      <footer class="popup-footer"><a class="popup-footer-link">opencred.ai</a><a class="popup-footer-link">Send your agent</a></footer>
    </div>`;
  }

  // ---------------------------------------------------------------- captions (site, manifest and store copy)

  const CAP_LEFT = 112;
  const CAPTIONS = {
    feed: { lines: ['Check anyone', 'while you scroll'], sub: 'Public track records beside names on X, Bluesky, and LinkedIn.', x: CAP_LEFT, cy: 548, at: 'capFeed' },
    hover: { lines: ['Hover any ring', 'for the breakdown'], x: CAP_LEFT, cy: 540, at: 'capHover' },
    deep: { lines: ['Every score opens', 'to the receipts'], x: CAP_LEFT, cy: 540, at: 'capDeep' },
    cite: { lines: ['Checked against', 'primary sources'], x: 1318, cy: 540, at: 'capCite' },
    popup: { lines: ['Search anyone.', 'Toggle any site.'], x: 1108, cy: 540, at: 'capPopup' },
    dark: { lines: ['At home in', 'light and dark'], x: CAP_LEFT, cy: 540, at: 'capDark', cls: 'on-dark' },
  };

  function buildCaption(cfg) {
    const el = h('div', `cap ${cfg.cls ?? ''}`);
    const words = [];
    const head = h('div', 'h');
    for (const line of cfg.lines) {
      const l = h('span', 'line');
      line.split(' ').forEach((w, i, arr) => {
        const s = h('span', 'w');
        s.textContent = w + (i < arr.length - 1 ? ' ' : '');
        l.appendChild(s);
        words.push(s);
      });
      head.appendChild(l);
    }
    el.appendChild(head);
    let subEl = null;
    if (cfg.sub) {
      subEl = h('div', 's');
      subEl.textContent = cfg.sub;
      el.appendChild(subEl);
    }
    return { el, words, sub: subEl, cfg };
  }

  function animateCaption(c, t, tin, tout) {
    if (t < tin - 0.05 || t > tout + 0.6) {
      c.el.style.visibility = 'hidden';
      return;
    }
    c.el.style.visibility = 'visible';
    c.words.forEach((w, i) => {
      const a = tin + i * 0.045;
      const pin = spring(t - a, 2.3, 0.86);
      const pout = tw(t, tout + i * 0.018, 0.32, E.inCubic);
      const y = (1 - pin) * 108 - pout * 60;
      w.style.transform = `translate(0px, ${y.toFixed(2)}%)`;
      w.style.opacity = String(clamp(Math.min(tw(t, a, 0.18), 1 - pout)));
    });
    if (c.sub) {
      const a = tin + 0.32;
      const p = tw(t, a, 0.6, E.outQuint);
      const pout = tw(t, tout, 0.3, E.inCubic);
      c.sub.style.transform = `translate(0px, ${((1 - p) * 14 - pout * 10).toFixed(2)}px)`;
      c.sub.style.opacity = String(clamp(Math.min(p, 1 - pout)));
    }
  }

  // ---------------------------------------------------------------- scene graph
  //
  //  #frame
  //    #bg                       light backdrop
  //    #world                    camera → light browser (feed, inspectors, Deep View, popup)
  //    #dark-layer               screen-space wipe mask
  //      #bg-dark, #bg-glow
  //      #world-dark             camera → dark browser
  //    #world-top                camera → pointer, click ring, end-card anchor
  //    #dof                      depth of field (backdrop blur, masked)
  //    #focus-pull               the cut's focus pull (backdrop blur, whole frame)
  //    captions, #flash, #hook, #endcard, #fade

  const S = {};

  function build() {
    const frame = document.getElementById('frame');
    frame.innerHTML = '';
    S.frame = frame;
    S.bg = div('bg');
    S.world = div('world');
    S.worldIn = div('world-in');
    S.world.appendChild(S.worldIn);
    S.darkLayer = div('dark-layer');
    S.bgDark = div('bg-dark');
    S.bgGlow = div('bg-glow');
    S.worldDark = div('world-dark');
    S.worldDarkIn = div('world-dark-in');
    S.worldDark.appendChild(S.worldDarkIn);
    S.darkLayer.append(S.bgDark, S.bgGlow, S.worldDark);
    S.worldTop = div('world-top');
    S.worldTopIn = div('world-top-in');
    S.worldTop.appendChild(S.worldTopIn);
    frame.append(S.bg, S.world, S.darkLayer, S.worldTop);

    S.light = buildBrowser('light');
    S.dark = buildBrowser('dark');
    S.worldIn.appendChild(S.light.root);
    S.worldDarkIn.appendChild(S.dark.root);

    // overlays inside the viewports
    S.inspElon = buildInspector(ELON, 'light', S.light.viewport);
    S.inspDario = buildInspector(DARIO, 'light', S.light.viewport);
    S.inspDarioDark = buildInspector(DARIO, 'dark', S.dark.viewport);

    S.dvSlot = h('div', 'dv-slot');
    S.light.viewport.appendChild(S.dvSlot);
    S.dvA = buildDeepView(S.dvSlot, { category: 'factual' });
    S.dvB = buildDeepView(S.dvSlot, { category: 'factual', claimId: CLAIM_SPACEX, overlay: true });
    if (S.dvA.dv.selectedClaimId !== CLAIM_X) throw new Error(`Deep View opened on ${S.dvA.dv.selectedClaimId}`);

    // popup (shadow root keeps entrypoints/popup/style.css scoped)
    S.popupFrame = h('div', 'popup-frame');
    const pr = S.popupFrame.attachShadow({ mode: 'open' });
    pr.innerHTML = `<style>${window.__DEMO.popupCss}
      :host { font-family: "Inter", system-ui, sans-serif; font-feature-settings: "cv02","cv03","cv04","cv11"; -webkit-font-smoothing: antialiased; display:block; }
      * { transition: none !important; }
      .popup-shell { width: 308px; }
      .popup-search-input { line-height: 33px; white-space: pre; overflow: hidden; display:flex; align-items:center; }
      .caret { display:inline-block; width:1.5px; height:15px; margin-left:1px; background:#1C1C1C; }
      .ph { color: var(--ink-4); }
      .popup-row-score { color: var(--ink-1); }
    </style><div id="pc"></div>`;
    S.popupContent = pr.getElementById('pc');
    S.light.root.appendChild(S.popupFrame);
    S.popupKey = '';

    // pointer layer (world space: it scales with the camera like a real pointer on a zoomed screen)
    S.anchor = div('anchor');
    S.anchor.style.left = '640px';
    S.anchor.style.top = `${ANCHOR_Y}px`;
    S.clickRing = div('click-ring');
    S.cursor = div('cursor');
    S.cursor.innerHTML = ICON.cursor;
    S.cursorTip = div('cursor-tip');
    S.cursor.appendChild(S.cursorTip);
    S.worldTopIn.append(S.anchor, S.clickRing, S.cursor);

    // screen-space layers
    S.dof = div('dof');
    S.pull = div('focus-pull');
    frame.append(S.dof, S.pull);
    S.caps = {};
    for (const [key, cfg] of Object.entries(CAPTIONS)) {
      S.caps[key] = buildCaption(cfg);
      frame.appendChild(S.caps[key].el);
    }
    S.flash = div('flash');
    frame.appendChild(S.flash);
    buildHook(frame);
    buildEnd(frame);
    S.fade = div('fade');
    frame.appendChild(S.fade);
  }

  function buildHook(frame) {
    const hook = div('hook');
    const block = h('div', 'block');
    const l1 = h('div', 'line');
    const l2 = h('div', 'line');
    const words1 = [];
    const words2 = [];
    for (const [i, w] of ['Everyone', 'on', 'X'].entries()) {
      const s = h('span', 'w');
      if (w === 'X') {
        s.innerHTML = `<span class="xmark">${ICON.xword}</span>`;
      } else {
        s.textContent = `${w} `;
      }
      l1.appendChild(s);
      words1.push(s);
      if (i === 2) s.style.marginLeft = '0.02em';
    }
    for (const [i, w] of ['has', 'a', 'track', 'record', 'now'].entries()) {
      const s = h('span', 'w');
      s.textContent = i < 4 ? `${w} ` : w;
      l2.appendChild(s);
      words2.push(s);
    }
    const logo = h('span', 'logo');
    logo.innerHTML = `<svg viewBox="0 0 20 20" width="100%" height="100%" fill="none" style="overflow:visible"><circle class="lr" cx="10" cy="10" r="8.25" fill="none" stroke="#1C1C1C" stroke-width="1.65" transform="rotate(-90 10 10)" stroke-dasharray="${2 * Math.PI * 8.25}" stroke-dashoffset="0"/><path class="lw" d="" fill="#1C1C1C"/></svg>`;
    l2.appendChild(logo);
    block.append(l1, l2);
    hook.appendChild(block);
    frame.appendChild(hook);
    S.hook = { el: hook, block, words1, words2, logo, lr: logo.querySelector('.lr'), lw: logo.querySelector('.lw') };
  }

  function buildEnd(frame) {
    const end = div('endcard');
    end.innerHTML = `<div id="sky" style="background-image:url(${window.__DEMO.sky})"></div><div id="horizon"></div>
      <div id="end-content">
        <div id="end-word"><span class="line"><span class="w">opencred</span></span></div>
        <div id="end-right">
          <div id="end-tag">Public track records,<br>verified by open agents.</div>
          <div id="end-pills"><span class="pill-chrome">${ICON.chrome}<span>Add to Chrome</span></span><span class="pill-site">opencred.ai</span></div>
        </div>
      </div>`;
    frame.appendChild(end);
    S.end = {
      el: end,
      sky: end.querySelector('#sky'),
      word: end.querySelector('#end-word .w'),
      tag: end.querySelector('#end-tag'),
      pills: end.querySelector('#end-pills'),
    };
  }

  // ---------------------------------------------------------------- layout measurements (camera at identity)

  const M = {};

  function rectIn(el, ref) {
    const r = el.getBoundingClientRect();
    const b = ref.getBoundingClientRect();
    return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height, cx: r.left - b.left + r.width / 2, cy: r.top - b.top + r.height / 2 };
  }

  function measure() {
    for (const w of [S.world, S.worldDark, S.worldTop, S.worldIn, S.worldDarkIn, S.worldTopIn]) w.style.transform = 'none';
    const B = S.light.root;
    for (const slug of POST_ORDER) {
      M[`ring_${slug}`] = rectIn(S.light.posts[slug].mark.el, B);
      M[`post_${slug}`] = rectIn(S.light.posts[slug].el, B);
    }
    M.inspElon = placeInspector(S.inspElon, S.light.posts['elon-musk'].mark.el, S.light.viewport);
    M.inspDario = placeInspector(S.inspDario, S.light.posts['dario-amodei'].mark.el, S.light.viewport);
    placeInspector(S.inspDarioDark, S.dark.posts['dario-amodei'].mark.el, S.dark.viewport);
    const rows = [...S.inspElon.sr.querySelectorAll('.oc-insp-row')];
    M.rowFactual = rectIn(rows.find((r) => r.textContent.includes('Factual')), B);
    M.inspElonBox = rectIn(S.inspElon.inspector, B);
    M.inspDarioBox = rectIn(S.inspDario.inspector, B);

    const A = S.dvA.sr;
    M.dvWin = rectIn(S.dvA.win, B);
    M.cite1 = rectIn(A.querySelector('.oc-inline-cite'), B);
    M.src1 = rectIn(A.querySelector('[data-oc-evidence="1"]'), B);
    M.verdictA = rectIn(A.querySelector('.oc-verdict-sec') || A.querySelector('.oc-verdict-title'), B);
    M.trayA = rectIn(A.querySelector('.oc-claim-tray'), B);
    const items = [...A.querySelectorAll('.oc-claim-item')];
    const spaceItem = items.find((i) => i.textContent.includes('Congrats to the SpaceX'));
    if (!spaceItem) throw new Error('SpaceX claim not in the factual list');
    M.itemSpaceX = rectIn(spaceItem, B);
    M.close = rectIn(A.querySelector('[data-oc-close="1"]'), B);
    const Bsr = S.dvB.sr;
    M.verdictB = rectIn(Bsr.querySelector('.oc-verdict-sec') || Bsr.querySelector('.oc-verdict-title'), B);
    M.trayB = rectIn(Bsr.querySelector('.oc-claim-tray'), B);
    M.ext = rectIn(S.light.extBtn, B);

    // popup heights for each typed state (Chrome sizes the popup window to its content)
    M.popupH = {};
    for (let i = 0; i <= SEARCH_QUERY.length; i++) {
      const q = SEARCH_QUERY.slice(0, i);
      S.popupContent.innerHTML = popupHtml(q, true);
      M.popupH[q] = S.popupContent.firstElementChild.getBoundingClientRect().height + 2;
    }
    S.popupContent.innerHTML = popupHtml('', true);
    S.popupFrame.style.height = `${M.popupH['']}px`;
    M.popup = rectIn(S.popupFrame, B);
  }

  function placeCaptions() {
    for (const [key, c] of Object.entries(S.caps)) {
      c.el.style.left = '0px';
      c.el.style.top = '0px';
      const r = c.el.getBoundingClientRect();
      const top = Math.round(c.cfg.cy - r.height / 2);
      c.el.style.left = `${c.cfg.x}px`;
      c.el.style.top = `${top}px`;
      M[`cap_${key}`] = { x: c.cfg.x, y: top, w: r.width, h: r.height, right: c.cfg.x + r.width };
    }
  }

  // ---------------------------------------------------------------- camera (spring-damped follow of eased targets)

  const CAM_KEYS = [];
  function camKey(t, x, y, z, opts = {}) {
    CAM_KEYS.push({ t, x, y, z, rx: opts.rx ?? 0, ry: opts.ry ?? 0, rz: opts.rz ?? 0, d: opts.d ?? 0.5, f: opts.f ?? 1.5, zeta: opts.zeta ?? 0.92, cut: !!opts.cut, ease: opts.ease ?? E.inOutSine });
  }
  /** Camera centre that puts browser point (bx, by) at screen point (sx, sy) at zoom z. */
  const fr = (bx, by, sx, sy, z) => ({ x: bx - (sx - W / 2) / z, y: by - (sy - H / 2) / z });

  function defineCamera() {
    CAM_KEYS.length = 0;
    sim = null;
    ckpts = [];
    const rw = M['ring_warren-buffett'];
    const re = M['ring_elon-musk'];
    const box = M.inspElonBox;

    // 1. Match cut out of the hook: macro on Warren Buffett's ring as it draws itself.
    camKey(TL.cut, rw.cx - 1, rw.cy, 10, { cut: true });
    camKey(TL.cut + 0.001, rw.cx + 1, rw.cy, 10.8, { d: 0.5, f: 2.2, zeta: 1, ease: E.outQuad });
    // 2. Pull back to the feed: browser on the right, bleeding off frame; caption on the left.
    const feed = fr(0, 400, 712, 548, 1.1);
    camKey(TL.cut + 0.34, feed.x, feed.y, 1.1, { d: 0.95, f: 1.75, zeta: 0.97, ry: 3.5, rx: 2, ease: E.outCubic });
    camKey(3.7, feed.x - 10, feed.y + 2, 1.135, { d: 1.5, f: 0.9, zeta: 1, ry: 2.5, rx: 1.5 });
    // 3. Dolly in onto Elon Musk's ring; the inspector springs open in macro.
    const macroX = box.cx;
    const macroY = (box.y + re.y + re.h) / 2;
    camKey(TL.cursorIn + 0.2, macroX, macroY + 14, 2.3, { d: 1.15, f: 1.45, zeta: 0.95, ry: -1.2, rx: 0.4, ease: E.inOutSine });
    camKey(TL.inspOpen, macroX, macroY, 2.4, { d: 0.6, f: 1.4, zeta: 1, ease: E.outQuad });
    // 4. Reframe: inspector on the right third, the caption gets the clean left side.
    const hov = fr(box.cx, box.cy, 1470, 522, 1.45);
    camKey(TL.reframeHover, hov.x, hov.y, 1.45, { d: 0.8, f: 1.5, zeta: 0.95, ry: 3, rx: 1.5 });
    // 5. The Deep View opens: window on the right, caption on the left.
    const dv = fr(M.dvWin.x, M.dvWin.cy, 886, 540, 0.98);
    camKey(TL.clickFactual + 0.02, dv.x, dv.y, 0.98, { d: 0.8, f: 1.6, zeta: 0.93, ry: 3, rx: 1.5, ease: E.outQuad });
    camKey(9.3, dv.x - 6, dv.y, 1.0, { d: 0.8, f: 1.0, zeta: 1, ry: 2.4, rx: 1.2 });
    // 6. Macro on the claim card and the "Mostly false" verdict.
    const vA = M.verdictA;
    const tA = M.trayA;
    camKey(TL.zoomVerdict, tA.cx, (tA.y + vA.y + vA.h) / 2 + 4, 1.9, { d: 0.85, f: 1.5, zeta: 0.94 });
    // 7. Canvas on the left with the citation and its source; caption on the right.
    // the left frame edge falls on the divider between the claim list and the canvas
    const cite = fr(448, 500, 0, 540, 1.4);
    camKey(TL.toCite, cite.x, cite.y, 1.4, { d: 0.75, f: 1.6, zeta: 0.94, ry: -3, rx: 1 });
    // 8. Back out to the claim list.
    camKey(TL.toSidebar - 0.03, M.dvWin.cx, M.dvWin.cy + 4, 1.2, { d: 0.5, f: 2.1, zeta: 0.95 });
    // 9. Macro on "Resolved true".
    const vB = M.verdictB;
    const tB = M.trayB;
    camKey(TL.zoomTrue, tB.cx, (tB.y + vB.y + vB.h) / 2 + 4, 1.9, { d: 0.7, f: 1.7, zeta: 0.94 });
    // 10. Toward the close button.
    camKey(TL.toClose, 850, 330, 1.35, { d: 0.6, f: 1.7, zeta: 0.95 });
    // 11. Toolbar popup on the left of frame; caption on the right.
    const pop = fr(1280, 240, 1000, 540, 1.5);
    camKey(TL.toToolbar, pop.x, pop.y, 1.5, { d: 0.85, f: 1.6, zeta: 0.94, ry: -3, rx: 1 });
    // 12. Wide hero angle for the theme sweep, browser on the right.
    const wide = fr(0, 400, 724, 540, 1.06);
    camKey(TL.toWide, wide.x, wide.y, 1.06, { d: 1.0, f: 1.35, zeta: 0.94, ry: 6, rx: 4 });
    camKey(TL.sweep[0], wide.x - 10, wide.y + 4, 1.09, { d: 2.3, f: 0.8, zeta: 1, ry: 4, rx: 3 });
    // 13. Tilt up into the sky: the end card hangs from ANCHOR_Y above the browser.
    camKey(TL.tilt, wide.x + 30, ANCHOR_Y - 640, 0.92, { d: 1.4, f: 1.6, zeta: 1, ry: 0, rx: -4, ease: E.inOutSine });
    CAM_KEYS.sort((a, b) => a.t - b.t);
  }

  const CH = ['x', 'y', 'lz', 'rx', 'ry', 'rz'];
  function keyVal(k, c) {
    return c === 'lz' ? Math.log(k.z) : k[c];
  }

  /** Target for each channel at time t: eased ramp from the previous target to the active key. */
  function camTargetAt(t) {
    const out = {};
    let i = -1;
    for (let j = 0; j < CAM_KEYS.length; j++) {
      if (CAM_KEYS[j].t <= t) i = j;
    }
    if (i < 0) {
      const k = CAM_KEYS[0];
      for (const c of CH) out[c] = keyVal(k, c);
      return { v: out, k };
    }
    const k = CAM_KEYS[i];
    if (i === 0 || k.cut) {
      for (const c of CH) out[c] = keyVal(k, c);
      return { v: out, k };
    }
    const prev = camTargetAt(k.t - 1e-6).v;
    const p = k.ease(inv(k.t, k.t + k.d, t));
    for (const c of CH) out[c] = lerp(prev[c], keyVal(k, c), p);
    return { v: out, k };
  }

  // Fixed-step simulation on a grid anchored at the first key, so every render worker computes
  // exactly the same camera for the same t no matter where its shard starts.
  const CAM_DT = 1 / 600;
  let sim = null;
  // Saved states every CKPT steps: a seek backwards (every shutter sample does one) resumes from
  // the nearest one instead of re-running the whole film. Same steps, so the same numbers.
  const CKPT = 120;
  let ckpts = [];
  function simStep(st, vel, t0, dt) {
    const next = t0 + dt;
    for (const k of CAM_KEYS) {
      if (k.cut && k.t > t0 && k.t <= next + 1e-9) {
        const tv = camTargetAt(k.t).v;
        for (const c of CH) {
          st[c] = tv[c];
          vel[c] = 0;
        }
        return;
      }
    }
    const { v, k } = camTargetAt(next);
    const w = 2 * Math.PI * k.f;
    for (const c of CH) {
      const a = w * w * (v[c] - st[c]) - 2 * k.zeta * w * vel[c];
      vel[c] += a * dt;
      st[c] += vel[c] * dt;
    }
  }
  function camAt(t) {
    const t0 = CAM_KEYS[0].t;
    const target = Math.max(t, t0);
    const n = Math.floor((target - t0) / CAM_DT + 1e-6);
    if (!sim || sim.i > n) {
      const j = Math.min(Math.floor(n / CKPT), ckpts.length - 1);
      if (j >= 0) sim = { i: j * CKPT, st: { ...ckpts[j].st }, vel: { ...ckpts[j].vel } };
      else {
        const first = camTargetAt(t0).v;
        sim = { i: 0, st: { ...first }, vel: Object.fromEntries(CH.map((c) => [c, 0])) };
        ckpts = [{ st: { ...sim.st }, vel: { ...sim.vel } }];
      }
    }
    while (sim.i < n) {
      simStep(sim.st, sim.vel, t0 + sim.i * CAM_DT, CAM_DT);
      sim.i += 1;
      if (sim.i % CKPT === 0 && sim.i / CKPT === ckpts.length) ckpts.push({ st: { ...sim.st }, vel: { ...sim.vel } });
    }
    let st = sim.st;
    const rem = target - (t0 + n * CAM_DT);
    if (rem > 1e-7) {
      st = { ...sim.st };
      simStep(st, { ...sim.vel }, t0 + n * CAM_DT, rem);
    }
    const z = Math.exp(st.lz);
    // Chrome caps the raster scale of any layer drawn under perspective at about five tiles
    // across the layer, so the tilt only comes in once the camera is back under ~3.4x: macro
    // shots stay flat and sharp, wider shots get the 3D lean.
    const g = 1 - E.inOutSine(inv(2.5, 3.4, z));
    return { x: st.x, y: st.y, z, rx: st.rx * g, ry: st.ry * g, rz: st.rz };
  }

  // Rotation on the outer element, zoom on the inner one. Macro shots (3.4x and up) get no
  // perspective at all, so the world is painted straight into the page at full resolution. Every
  // wider shot stays a true 3D layer, rastered in its own space and moved as a whole, so text
  // glides through slow camera settles. Painted flat, or under a perspective with no rotation
  // (which Chrome treats as flat), glyphs re-snap to device pixels as the zoom creeps and visibly
  // tick. TILT_BIAS keeps the rotation off zero, far below anything visible.
  const TILT_BIAS = 0.08;
  function camOuter(c) {
    const rot = c.z < 3.4 ? ` perspective(2600px) rotateX(${(c.rx + TILT_BIAS).toFixed(4)}deg) rotateY(${(c.ry + TILT_BIAS).toFixed(4)}deg)` : '';
    return `translate(${W / 2}px, ${H / 2}px)${rot} rotateZ(${c.rz.toFixed(4)}deg)`;
  }
  function camInner(c) {
    return `scale(${c.z.toFixed(5)}) translate(${(-c.x).toFixed(3)}px, ${(-c.y).toFixed(3)}px)`;
  }

  // ---------------------------------------------------------------- pointer path

  const CUR = [];
  const CLICKS = [];
  function curMove(t0, t1, x, y, curve = 0.12) {
    CUR.push({ t0, t1, to: [x, y], curve });
  }

  function defineCursor() {
    const rel = M['ring_elon-musk'];
    const rda = M['ring_dario-amodei'];
    CUR.length = 0;
    CLICKS.length = 0;
    CUR.start = [rel.cx + 560, rel.cy + 390];
    curMove(TL.cursorIn, TL.hoverRing, rel.cx + 1, rel.cy + 1, 0.16);
    curMove(TL.toFactual, TL.clickFactual - 0.12, M.rowFactual.x + 46, M.rowFactual.cy + 1, -0.1);
    CLICKS.push(TL.clickFactual);
    // rest below the rationale while the camera reads the verdict, then click citation [1]
    curMove(TL.clickFactual + 0.35, TL.clickFactual + 1.35, M.verdictA.x + M.verdictA.w + 18, M.verdictA.y + M.verdictA.h - 8, 0.1);
    curMove(TL.toCite + 0.05, TL.clickCite - 0.1, M.cite1.cx, M.cite1.cy + 1, 0.08);
    CLICKS.push(TL.clickCite);
    curMove(TL.clickCite + 0.25, TL.clickCite + 0.85, M.src1.x + 170, M.src1.cy + 1, -0.12);
    curMove(TL.toSidebar, TL.clickSpaceX - 0.1, M.itemSpaceX.x + 90, M.itemSpaceX.cy + 1, 0.14);
    CLICKS.push(TL.clickSpaceX);
    // out of the macro's way (straight left, off frame) while "Resolved true" is on screen; a
    // path down the list would light up every row it crossed
    curMove(TL.clickSpaceX + 0.3, TL.clickSpaceX + 0.95, M.dvWin.x - 70, M.itemSpaceX.cy + 14, 0.06);
    curMove(TL.toClose, TL.clickClose - 0.08, M.close.cx, M.close.cy + 1, -0.12);
    CLICKS.push(TL.clickClose);
    curMove(TL.toToolbar, TL.clickToolbar - 0.1, M.ext.cx, M.ext.cy + 1, 0.12);
    CLICKS.push(TL.clickToolbar);
    curMove(TL.clickToolbar + 0.25, TL.keys[0] - 0.12, M.popup.x - 40, M.popup.y + 150, 0.1);
    curMove(TL.toWide + 0.1, TL.hoverDario, rda.cx + 1, rda.cy + 1, 0.12);
  }

  function cursorAt(t) {
    let pos = CUR.start;
    for (const seg of CUR) {
      if (t <= seg.t0) break;
      const from = pos;
      const p = E.minJerk(inv(seg.t0, seg.t1, t));
      const dx = seg.to[0] - from[0];
      const dy = seg.to[1] - from[1];
      const c = [from[0] + dx / 2 - dy * seg.curve, from[1] + dy / 2 + dx * seg.curve];
      if (t >= seg.t1) {
        pos = seg.to;
      } else {
        pos = quadBezier(from, seg.to, c, p);
        break;
      }
    }
    return pos;
  }

  // ---------------------------------------------------------------- audio cues (same clock as the picture)

  function buildCues() {
    const cues = [];
    const add = (t, type, extra = {}) => cues.push({ t: Math.round(t * 1000) / 1000, type, ...extra });
    add(0, 'hook_hit');
    add(TL.hookLine2[0], 'soft_tick', { pitch: 0 });
    add(TL.hookLogo, 'logo_draw');
    add(TL.zoomStart, 'zoom_riser', { dur: TL.cut - TL.zoomStart });
    add(TL.cut, 'cut_impact');
    const notes = { 'warren-buffett': 0, 'dario-amodei': 1, 'elon-musk': 2, 'nassim-taleb': 3 };
    for (const [slug, t] of Object.entries(TL.rings)) add(Math.max(t, TL.cut), 'ring_pop', { note: notes[slug] });
    add(TL.cut + 0.34, 'whoosh', { dur: 0.95, pan: [0.15, -0.2], gain: 0.5 });
    add(TL.cursorIn + 0.2, 'whoosh', { dur: 1.1, pan: [-0.25, 0.1], gain: 0.5 });
    add(TL.hoverRing, 'hover_tick');
    add(TL.inspOpen, 'pop_open');
    add(TL.reframeHover, 'whoosh', { dur: 0.8, pan: [0.0, 0.3], gain: 0.3 });
    for (const t of CLICKS) add(t, 'click');
    add(TL.clickFactual + 0.02, 'modal_open');
    add(TL.zoomVerdict, 'whoosh', { dur: 0.85, pan: [0.2, 0.0], gain: 0.4 });
    add(TL.toCite, 'whoosh', { dur: 0.75, pan: [0.0, -0.3], gain: 0.3 });
    add(TL.flash[0], 'glass_ping');
    add(TL.toSidebar - 0.05, 'whoosh', { dur: 0.7, pan: [-0.2, 0.1], gain: 0.36 });
    add(TL.clickSpaceX + 0.02, 'swap');
    add(TL.zoomTrue, 'whoosh', { dur: 0.8, pan: [0.1, 0.25], gain: 0.4 });
    add(TL.clickClose + 0.02, 'modal_close');
    add(TL.toToolbar, 'whoosh', { dur: 0.85, pan: [0.1, 0.45], gain: 0.46 });
    add(TL.clickToolbar + 0.02, 'pop_open', { bright: 1 });
    TL.keys.forEach((t, i) => add(t, 'key', { i }));
    add(TL.popupClose, 'pop_close');
    add(TL.toWide + 0.02, 'whoosh', { dur: 1.0, pan: [0.45, -0.15], gain: 0.55 });
    add(TL.hoverDario, 'hover_tick');
    add(TL.hoverDario + 0.08, 'pop_open');
    add(TL.sweep[0], 'sweep', { dur: TL.sweep[1] - TL.sweep[0] + 0.4 });
    add(TL.tilt, 'rise', { dur: TL.endWord - TL.tilt });
    add(TL.endWord, 'end_hit');
    cues.sort((a, b) => a.t - b.t);
    return { bpm: 100, duration: DURATION, cues, sections: { drumsIn: TL.cut, drumsOut: TL.tilt + 0.2, endChord: TL.endWord } };
  }

  // ---------------------------------------------------------------- per-frame update

  function updateHook(t) {
    const hk = S.hook;
    if (t >= TL.cut) {
      hk.el.style.visibility = 'hidden';
      return;
    }
    hk.el.style.visibility = 'visible';
    const wordIn = (w, a) => {
      const p = spring(t - a, 2.1, 0.84);
      w.style.transform = `translate(0px, ${((1 - p) * 104).toFixed(2)}%)`;
      w.style.opacity = String(clamp((t - a) / 0.12));
    };
    hk.words1.forEach((w, i) => wordIn(w, TL.hookWords[i]));
    hk.words2.forEach((w, i) => wordIn(w, TL.hookLine2[i]));
    // logo: ring draws, wedge sweeps to 75% (the opencred mark)
    const d = tw(t, TL.hookLogo, 0.5, E.outCubic);
    const sw = tw(t, TL.hookLogo + 0.1, 0.55, E.inOutCubic);
    const circ = 2 * Math.PI * 8.25;
    hk.lr.setAttribute('stroke-dashoffset', String(circ * (1 - d)));
    hk.lr.style.opacity = t >= TL.hookLogo ? '1' : '0';
    const share = 0.75 * sw;
    if (share <= 0.001) hk.lw.setAttribute('d', '');
    else {
      const a = share * 2 * Math.PI;
      const x = 10 + 5.5 * Math.sin(a);
      const y = 10 - 5.5 * Math.cos(a);
      hk.lw.setAttribute('d', `M10 10V4.5A5.5 5.5 0 ${share > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}Z`);
    }
    const ls = t < TL.hookLogo ? 0 : 0.4 + 0.6 * spring(t - TL.hookLogo, 2.6, 0.55);
    hk.logo.style.transform = `scale(${ls.toFixed(4)})`;

    // zoom through the empty quarter of the mark, drifting that point to the frame centre
    const zp = inv(TL.zoomStart, TL.cut, t);
    const f = S.hook.focus;
    if (zp <= 0) {
      hk.block.style.transform = '';
      hk.el.style.filter = 'none';
      return;
    }
    const zs = hookScale(t);
    const pull = E.inOutCubic(clamp(zp * 1.15));
    const dx = (W / 2 - f.x) * pull;
    const dy = (H / 2 - f.y) * pull;
    hk.block.style.transformOrigin = `${f.lx.toFixed(3)}px ${f.ly.toFixed(3)}px`;
    hk.block.style.transform = `translate(${dx.toFixed(3)}px, ${dy.toFixed(3)}px) scale(${zs.toFixed(4)})`;
    const bl = E.inCubic(inv(0.45, 1, zp)) * 10;
    hk.el.style.filter = bl > 0.02 ? `blur(${bl.toFixed(2)}px)` : 'none';
  }

  function layoutHook() {
    const b = S.hook.block;
    b.style.left = '0px';
    b.style.top = '0px';
    const r = b.getBoundingClientRect();
    const left = Math.round((W - r.width) / 2 - 6);
    const top = Math.round((H - r.height) / 2 - 10);
    b.style.left = `${left}px`;
    b.style.top = `${top}px`;
    // focus point: inside the empty quarter of the logo (top-left, radius 3.5 of 20 units)
    const lr = S.hook.logo.getBoundingClientRect();
    const x = lr.left + lr.width * 0.3765;
    const y = lr.top + lr.height * 0.3765;
    S.hook.focus = { x, y, lx: x - left, ly: y - top };
  }

  function updateMarks(t) {
    for (const slug of POST_ORDER) {
      drawMark(S.light.posts[slug].mark, t, TL.rings[slug]);
    }
    // halos: Elon's ring while the pointer is on it, Dario's ring in the theme beat
    const elonHalo = t < TL.hoverRing ? 0 : spring(t - TL.hoverRing, 3.2, 0.55) * (1 - tw(t, TL.toFactual + 0.12, 0.12, E.linear));
    setHalo(S.light.posts['elon-musk'].mark, elonHalo);
    const darioHalo = t < TL.hoverDario ? 0 : spring(t - TL.hoverDario, 3.2, 0.55);
    setHalo(S.light.posts['dario-amodei'].mark, darioHalo);
    setHalo(S.dark.posts['dario-amodei'].mark, darioHalo);
  }

  function inspectorState(insp, t, tOpen, tClose) {
    if (t < tOpen || (tClose != null && t > tClose + 0.2)) {
      insp.host.style.display = 'none';
      return;
    }
    insp.host.style.display = 'block';
    const p = spring(t - tOpen, 3.0, 0.6);
    const o = clamp((t - tOpen) / 0.13);
    const oc = tClose != null ? 1 - tw(t, tClose, 0.16, E.inCubic) : 1;
    const y = (1 - p) * 12;
    const sc = 0.93 + 0.07 * p;
    insp.wrap.style.transform = `translate(0px, ${y.toFixed(3)}px) scale(${sc.toFixed(4)})`;
    insp.wrap.style.opacity = String(clamp(o * oc));
  }

  function updateInspectors(t) {
    inspectorState(S.inspElon, t, TL.inspOpen, TL.clickFactual + 0.06);
    inspectorState(S.inspDario, t, TL.hoverDario + 0.08, null);
    inspectorState(S.inspDarioDark, t, TL.hoverDario + 0.08, null);
  }

  function updateDeepView(t) {
    const tOpen = TL.clickFactual + 0.03;
    const tClose = TL.clickClose + 0.04;
    const A = S.dvA;
    const B = S.dvB;
    const vis = t >= tOpen && t < tClose + 0.45;
    A.host.style.display = vis ? 'block' : 'none';
    if (!vis) S.light.page.style.filter = '';
    const swap = inv(TL.clickSpaceX + 0.04, TL.clickSpaceX + 0.4, t);
    B.host.style.display = vis && t >= TL.clickSpaceX + 0.04 ? 'block' : 'none';
    if (!vis) return;
    // backdrop
    const bo = tw(t, tOpen, 0.28, E.outCubic) * (1 - tw(t, tClose, 0.26, E.inOutSine));
    A.backdrop.style.opacity = String(bo);
    S.light.page.style.filter = bo > 0.002 ? `blur(${(2.5 * bo).toFixed(3)}px)` : '';
    B.backdrop.style.opacity = '1';
    // window
    const p = spring(t - tOpen, 2.4, 0.78);
    const q = tw(t, tClose, 0.3, E.inCubic);
    const scale = (0.955 + 0.045 * p) * (1 - 0.03 * q);
    const y = (1 - p) * 18 + q * 10;
    const winT = `translate(0px, ${y.toFixed(3)}px) scale(${scale.toFixed(5)})`;
    const wo = clamp((t - tOpen) / 0.16) * (1 - q);
    for (const X of [A, B]) X.win.style.transform = winT;
    A.win.style.opacity = String(wo);
    const sp = E.outCubic(swap);
    B.win.style.opacity = String(clamp(sp * wo));
    const bodyB = B.body();
    if (bodyB) bodyB.style.transform = `translate(0px, ${((1 - sp) * 14).toFixed(3)}px)`;
    const bodyA = A.body();
    if (bodyA) {
      bodyA.style.transform = `translate(0px, ${(-sp * 8).toFixed(3)}px)`;
      bodyA.style.opacity = String(1 - sp);
    }
    // citation [1] → its source row flashes the way flashEvidenceCard does (2px ink ring)
    const src = A.sr.querySelector('[data-oc-evidence="1"]');
    if (src) {
      const f = tw(t, TL.flash[0], 0.18, E.outCubic) * (1 - tw(t, TL.flash[1] - 0.18, 0.18, E.inOutSine));
      src.style.boxShadow = f > 0.001 ? `0 0 0 ${(2 * f).toFixed(3)}px rgba(28, 28, 28, ${(0.16 * f).toFixed(4)})` : '';
    }
  }

  function updatePopup(t) {
    const tOpen = TL.clickToolbar + 0.04;
    const tClose = TL.popupClose;
    const f = S.popupFrame;
    if (t < tOpen || t > tClose + 0.25) {
      f.style.visibility = 'hidden';
      S.light.extBtn.querySelector('.ext-hover').style.opacity = '';
      return;
    }
    f.style.visibility = 'visible';
    S.light.extBtn.querySelector('.ext-hover').style.opacity = '1';
    const p = spring(t - tOpen, 2.8, 0.7);
    const q = tw(t, tClose, 0.2, E.inCubic);
    f.style.opacity = String(clamp((t - tOpen) / 0.1) * (1 - q));
    f.style.transform = `translate(0px, ${((1 - p) * -8 - q * 4).toFixed(3)}px) scale(${(0.965 + 0.035 * p - 0.02 * q).toFixed(5)})`;
    // typing
    let n = 0;
    let lastKey = tOpen;
    TL.keys.forEach((k) => {
      if (t >= k) {
        n += 1;
        lastKey = k;
      }
    });
    const q2 = SEARCH_QUERY.slice(0, n);
    const since = t - lastKey;
    const caretOn = since < 0.5 || Math.floor((since - 0.5) / 0.53) % 2 === 1;
    const key = `${q2}|${caretOn}`;
    if (key !== S.popupKey) {
      S.popupContent.innerHTML = popupHtml(q2, caretOn);
      S.popupKey = key;
    }
    const prevQ = SEARCH_QUERY.slice(0, Math.max(0, n - 1));
    const hp = n === 0 ? 1 : tw(t, lastKey, 0.2, E.outCubic);
    f.style.height = `${lerp(M.popupH[prevQ], M.popupH[q2], hp).toFixed(3)}px`;
    const rows = S.popupContent.querySelectorAll('.popup-results .popup-row');
    rows.forEach((r, i) => {
      const a = lastKey + 0.02 * i;
      const o = n === 0 ? 1 : tw(t, a, 0.16, E.outCubic);
      r.style.opacity = String(o);
      r.style.transform = `translate(0px, ${((1 - o) * 4).toFixed(2)}px)`;
    });
  }

  function updateCursor(t) {
    const visible = t >= TL.cursorIn - 0.1 && t < TL.tilt + 0.4;
    if (!visible) {
      S.cursor.style.visibility = 'hidden';
      S.clickRing.style.visibility = 'hidden';
      return null;
    }
    const [x, y] = cursorAt(t);
    let press = 1;
    let ring = null;
    for (const c of CLICKS) {
      if (t >= c - 0.07 && t < c + 0.4) {
        const down = tw(t, c - 0.07, 0.07, E.outQuad);
        const up = t >= c ? spring(t - c, 4, 0.5) : 0;
        press = 1 - 0.16 * down + 0.16 * up;
      }
      if (t >= c && t < c + 0.42) ring = { c, p: (t - c) / 0.42 };
    }
    const fadeOut = 1 - tw(t, TL.tilt, 0.3, E.linear);
    S.cursor.style.visibility = 'visible';
    S.cursor.style.opacity = String(clamp((t - TL.cursorIn + 0.1) / 0.25) * fadeOut);
    S.cursor.style.transform = `translate(${(x - 3).toFixed(3)}px, ${(y - 2).toFixed(3)}px) scale(${press.toFixed(4)})`;
    if (ring) {
      S.clickRing.style.visibility = 'visible';
      const e = E.outCubic(ring.p);
      S.clickRing.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(0.35 + 0.75 * e).toFixed(4)})`;
      S.clickRing.style.opacity = String((1 - ring.p) * 0.9);
    } else {
      S.clickRing.style.visibility = 'hidden';
    }
    return S.cursorTip;
  }

  function updateCaptions(t) {
    for (const c of Object.values(S.caps)) {
      const [tin, tout] = TL[c.cfg.at];
      animateCaption(c, t, tin, tout);
    }
  }

  function sweepProgress(t) {
    return E.inOutCubic(inv(TL.sweep[0], TL.sweep[1], t));
  }

  function updateTheme(t) {
    // A hard diagonal wipe in screen space reveals the dark copy of the whole shot.
    const active = t >= TL.sweep[0] - 0.01;
    S.darkLayer.style.visibility = active ? 'visible' : 'hidden';
    if (!active) {
      S.world.style.visibility = t >= TL.cut ? 'visible' : 'hidden';
      return;
    }
    const p = sweepProgress(t);
    // The wipe edge carries its own motion blur: its feather widens by the distance it travels
    // while the shutter is open, which is what averaging many samples would give, at no cost.
    const ea = lerp(-0.32, 1.32, sweepProgress(t - SHUTTER / 2)) * 100;
    const eb = lerp(-0.32, 1.32, sweepProgress(t + SHUTTER / 2)) * 100;
    const edge = (ea + eb) / 2;
    const soft = 0.22 + Math.abs(eb - ea) / 2;
    const mask = p >= 1 ? 'none' : `linear-gradient(105deg, #000 ${(edge - soft).toFixed(3)}%, transparent ${(edge + soft).toFixed(3)}%)`;
    S.darkLayer.style.maskImage = mask;
    S.darkLayer.style.webkitMaskImage = mask;
    // once the wipe is through, the light world is fully covered
    S.world.style.visibility = p >= 1 ? 'hidden' : 'visible';
    // the glow behind the browser fades as the camera tilts up to the sky
    S.bgGlow.style.opacity = String(1 - tw(t, TL.tilt, 0.9, E.inOutSine));
  }

  // The camera comes to rest 38 px past the point where the card covers the frame. Clamping the
  // card there stops it dead while the camera still moves; instead it follows the camera (y = d)
  // until LAND px before that point, then eases off it and settles at exactly 0 once d = LAND,
  // around 24.58 s, with no sub-pixel creep after (the blend matches position and velocity at
  // both ends). LAND must stay below the camera's rest overshoot. Below the card is the same #151C25.
  const LAND = 32;
  function landCard(d) {
    if (d <= -LAND) return d;
    if (d >= LAND) return 0;
    return -((LAND - d) ** 2) / (4 * LAND);
  }

  function updateEnd(t) {
    const en = S.end;
    if (t < TL.tilt) {
      en.el.style.visibility = 'hidden';
      return false;
    }
    // The end card hangs from a point in world space above the browser, so it arrives with the
    // camera's own tilt instead of sliding on its own curve.
    const ay = S.anchor.getBoundingClientRect().top;
    if (ay <= 0) {
      en.el.style.visibility = 'hidden';
      return false;
    }
    en.el.style.visibility = 'visible';
    const y = landCard(ay - H);
    en.el.style.transform = `translate3d(0, ${y.toFixed(3)}px, 0)`;
    const p = clamp((y + H) / H);
    // The sky drifts only while the card arrives and is still once the wordmark lands: a dither
    // pattern under slow sub-pixel motion shimmers.
    const drift = inv(TL.tilt, TL.end, Math.min(t, TL.endWord));
    en.sky.style.transform = `translate3d(${(-14 * drift).toFixed(2)}px, ${(70 * (1 - E.outSine(p))).toFixed(2)}px, 0) scale(${(1.08 - 0.06 * E.outSine(drift)).toFixed(5)})`;
    // wordmark + copy
    const wp = spring(t - TL.endWord, 1.7, 0.9);
    en.word.style.transform = `translate3d(0, ${((1 - wp) * 105).toFixed(2)}%, 0)`;
    en.word.style.opacity = String(clamp((t - TL.endWord) / 0.15));
    const tp = tw(t, TL.endTag, 0.7, E.outQuint);
    en.tag.style.opacity = String(tp);
    en.tag.style.transform = `translate3d(0, ${((1 - tp) * 16).toFixed(2)}px, 0)`;
    const pp = tw(t, TL.endPills, 0.7, E.outQuint);
    en.pills.style.opacity = String(pp);
    en.pills.style.transform = `translate3d(0, ${((1 - pp) * 16).toFixed(2)}px, 0)`;
    return y >= 0;
  }

  function updateWorld(t, cam) {
    const outer = camOuter(cam);
    const inner = camInner(cam);
    for (const [o, i] of [[S.world, S.worldIn], [S.worldDark, S.worldDarkIn], [S.worldTop, S.worldTopIn]]) {
      o.style.transform = outer;
      i.style.transform = inner;
    }
    S.worldTop.style.visibility = t >= TL.cut ? 'visible' : 'hidden';
    // a short dissolve out of the white of the hook
    const fl = 1 - tw(t, TL.cut, 0.1, E.outQuad);
    setOpacity(S.flash, t >= TL.cut ? fl : 0);
  }

  function setBlur(el, px) {
    if (px < 0.05) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.style.backdropFilter = `blur(${px.toFixed(3)}px)`;
    el.style.webkitBackdropFilter = el.style.backdropFilter;
  }

  function updateDof(t, cam) {
    const after = t >= TL.cut ? 1 : 0;
    // Shallow focus on macro shots only, where the UI fills the frame: blur falls off away from
    // the centre (the mask is in stage.css). Wide shots stay sharp; a masked backdrop blur over
    // the smooth background gradients leaves faint horizontal bands.
    setBlur(S.dof, clamp((cam.z - 1.6) / 0.7) * 2.2 * after);
    // The cut lands out of focus and pulls in across the whole frame. It has a layer of its own,
    // so the centre sharpens continuously while the macro's edges stay soft.
    setBlur(S.pull, (1 - tw(t, TL.cut, 0.18, E.outCubic)) * 3 * after);
  }

  function seek(t) {
    const cam = camAt(Math.max(t, TL.cut));
    updateHook(t);
    updateWorld(t, cam);
    updateMarks(t);
    updateInspectors(t);
    updateDeepView(t);
    updatePopup(t);
    updateTheme(t);
    updateCaptions(t);
    updateDof(t, cam);
    const covered = updateEnd(t);
    if (covered) {
      // the sky covers the frame: nothing underneath needs drawing
      S.world.style.visibility = 'hidden';
      S.darkLayer.style.visibility = 'hidden';
      S.dof.style.display = 'none';
    }
    const tip = updateCursor(t);
    if (!tip || t < TL.cut || covered) return { mouse: null };
    const r = tip.getBoundingClientRect();
    return { mouse: { x: r.left, y: r.top } };
  }

  // ---------------------------------------------------------------- motion blur sampling
  // The renderer averages several sub-frames across a 180° shutter wherever things move fast
  // enough to strobe at 60 fps. motionPx estimates the on-screen travel during the shutter.

  const PROBES = [];
  for (const px of [0, W / 2, W]) for (const py of [0, H / 2, H]) PROBES.push([px, py]);

  function hookScale(t) {
    const zp = inv(TL.zoomStart, TL.cut, t);
    return Math.exp(Math.log(150) * E.inExpo(zp)) * (1 + 0.05 * E.inOutSine(clamp(zp * 2.5)));
  }

  const within = (t, a, b) => t >= a && t <= b;

  function motionPx(t, s) {
    const a = t - s / 2;
    const b = t + s / 2;
    let m = 0;
    if (t >= TL.cut) {
      const c = camAt(t);
      const ca = camAt(Math.max(a, TL.cut));
      const cb = camAt(b);
      for (const [px, py] of PROBES) {
        const wx = (px - W / 2) / c.z + c.x;
        const wy = (py - H / 2) / c.z + c.y;
        const dx = (wx - cb.x) * cb.z - (wx - ca.x) * ca.z;
        const dy = (wy - cb.y) * cb.z - (wy - ca.y) * ca.z;
        m = Math.max(m, Math.hypot(dx, dy));
      }
      m += (Math.abs(cb.rx - ca.rx) + Math.abs(cb.ry - ca.ry)) * 18;
      if (t >= TL.cursorIn - 0.1 && t < TL.tilt + 0.4) {
        const p1 = cursorAt(Math.max(a, TL.cut));
        const p2 = cursorAt(b);
        m = Math.max(m, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * c.z);
      }
      // Ring pop-ins: on-screen travel of the arc's tip and the wedge's edge (15 px svg, 14-unit
      // viewBox). Under the 10.8x macro after the cut they cover 10-20 px per shutter, and two
      // samples would leave a stepped double tip.
      for (const slug of POST_ORDER) {
        const t0 = TL.rings[slug];
        if (!within(t, t0, t0 + 0.7)) continue;
        const share = S.light.posts[slug].mark.share;
        const A = markPose(Math.max(a, TL.cut) - t0);
        const B = markPose(b - t0);
        const k = (15 / 14) * c.z;
        const at = (r, turn, sc) => [r * sc * k * Math.sin(turn * 2 * Math.PI), -r * sc * k * Math.cos(turn * 2 * Math.PI)];
        const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
        m = Math.max(m, dist(at(5.5, A.draw, A.scale), at(5.5, B.draw, B.scale)), dist(at(3.5, share * A.sweep, A.scale), at(3.5, share * B.sweep, B.scale)));
      }
      const springs = [TL.inspOpen, TL.clickFactual, TL.clickSpaceX, TL.clickClose, TL.clickToolbar, TL.popupClose, TL.hoverDario + 0.08, ...TL.keys, ...Object.values(TL.rings)];
      // UI springs and caption reveals travel a few px per shutter at most; thick strokes, so
      // two samples already read as a smear
      if (springs.some((k) => within(t, k, k + 0.35))) m = Math.max(m, 2);
      for (const c2 of Object.values(S.caps)) {
        const [tin, tout] = TL[c2.cfg.at];
        if (within(t, tin, tin + 0.75) || within(t, tout, tout + 0.6)) m = Math.max(m, 2);
      }
      if (within(t, TL.endWord, TL.endWord + 0.7) || within(t, TL.endTag, TL.endPills + 0.6)) m = Math.max(m, 4);
    } else {
      if (b > TL.zoomStart) {
        const za = hookScale(a);
        const zb = hookScale(Math.min(b, TL.cut - 1e-4));
        m = Math.max(m, 1000 * Math.abs(zb / za - 1));
      }
      const starts = [...TL.hookWords, ...TL.hookLine2, TL.hookLogo];
      if (starts.some((k) => within(t, k, k + 0.45))) m = Math.max(m, 4);
    }
    return m;
  }

  /**
   * Shutter samples for frame t, never across the cut: about one per px of on-screen travel
   * (sparser samples leave thin text strokes as separate copies instead of a smear), at most `max`.
   */
  function subTimes(t, shutter, max = 32) {
    const m = motionPx(t, shutter);
    const n = m < 1.5 ? 1 : Math.min(max, Math.ceil(m));
    return sampleTimes(t, shutter, n);
  }
  function sampleTimes(t, shutter, n) {
    if (n === 1) return [t];
    const out = [];
    for (let k = 0; k < n; k++) {
      let st = t + ((k + 0.5) / n - 0.5) * shutter;
      if (t >= TL.cut && st < TL.cut) st = TL.cut;
      if (t < TL.cut && st >= TL.cut) st = TL.cut - 1e-4;
      out.push(st);
    }
    return out;
  }

  // ---------------------------------------------------------------- boot

  async function ready() {
    build();
    await document.fonts.ready;
    const imgs = [...document.images];
    for (const sr of [S.dvA.sr, S.dvB.sr]) imgs.push(...sr.querySelectorAll('img'));
    await Promise.all(
      imgs.map((im) =>
        im.complete && im.naturalWidth
          ? im.decode().catch(() => {})
          : new Promise((res) => {
              im.addEventListener('load', () => im.decode().then(res, res), { once: true });
              im.addEventListener('error', res, { once: true });
            }),
      ),
    );
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    for (const sr of [S.dvA.sr, S.dvB.sr]) sr.activeElement?.blur?.();
    measure();
    layoutHook();
    placeCaptions();
    defineCamera();
    defineCursor();
    return { duration: DURATION, fps: 60 };
  }

  window.__ready = ready;
  window.__seek = seek;
  window.__cues = buildCues;
  window.__TL = TL;
  window.__M = M;
  window.__cam = (t) => camAt(t);
  window.__subTimes = subTimes;
  window.__motionPx = motionPx;
})();
