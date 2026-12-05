/* Browser windows and the three feeds (X, Bluesky, LinkedIn), each buildable light or dark. */

function buildWindow({ cls, url, theme, w, ht }) {
  const root = h('div', `win ${cls} ${theme}`);
  root.style.width = `${w}px`;
  root.style.height = `${ht}px`;
  const chrome = h(
    'div',
    'chrome',
    `<div class="lights"><i></i><i></i><i></i></div>
     <div class="url">${ICON.lock}<span>${esc(url)}</span></div>
     <div class="ext-btn"><div class="ext-hover"></div><img src="${window.__DEMO.icon128}" alt=""></div>`,
  );
  const viewport = h('div', 'viewport');
  root.append(chrome, viewport);
  return { root, chrome, viewport, extBtn: chrome.querySelector('.ext-btn'), extHover: chrome.querySelector('.ext-hover') };
}

/** Replaces the .mk placeholder inside el with a ring (tracked people) or removes it. */
function mountMark(el, spec, surface, size = 15) {
  const slot = el.querySelector('.mk');
  if (!spec.slug) {
    slot?.remove();
    return null;
  }
  const mark = buildMark(spec.subject.score, surface, size);
  slot.replaceWith(mark.el);
  return mark;
}

function mountAvatar(el, spec, size) {
  const slot = el.querySelector('.avslot');
  slot.replaceWith(avatarEl(spec, size));
}

// ---------------------------------------------------------------- media (images inside posts)

function chartSvg(width) {
  const vals = [18, 16, 24, 33, 41, 47, 52, 50, 44, 35, 24, 19];
  const months = 'JFMAMJJASOND';
  const ht = 300;
  const top = 92;
  const base = 252;
  const left = 48;
  const right = width - 24;
  const step = (right - left) / vals.length;
  const bw = step * 0.62;
  const max = 60;
  let bars = '';
  vals.forEach((v, i) => {
    const x = left + i * step + (step - bw) / 2;
    const y = base - ((base - top) * v) / max;
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y).toFixed(1)}" rx="2" fill="${i === 6 ? '#D9822B' : '#2F6F73'}"/>`;
    bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${base + 20}" text-anchor="middle" font-size="12" fill="#6b6b6b">${months[i]}</text>`;
  });
  let grid = '';
  for (const g of [0, 20, 40, 60]) {
    const y = base - ((base - top) * g) / max;
    grid += `<line x1="${left - 6}" x2="${right}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E4E1DA" stroke-width="1"/><text x="${left - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#8a8a8a">${g}</text>`;
  }
  return `<svg width="${width}" height="${ht}" viewBox="0 0 ${width} ${ht}" font-family="Inter, sans-serif"><rect width="${width}" height="${ht}" fill="#FBFAF7"/><text x="24" y="38" font-size="16" font-weight="600" fill="#1c1c1c" letter-spacing="-0.01em">Bike-share trips per month</text><text x="24" y="59" font-size="12.5" fill="#6b6b6b">2026, thousands of trips</text>${grid}${bars}</svg>`;
}

function calibrationSvg(width, ht) {
  const pad = 46;
  const x0 = width / 2 - 120;
  const y0 = ht - pad;
  const size = ht - pad * 2 + 10;
  const pts = [
    [0.1, 0.08],
    [0.2, 0.23],
    [0.3, 0.27],
    [0.4, 0.43],
    [0.5, 0.48],
    [0.6, 0.64],
    [0.7, 0.66],
    [0.8, 0.83],
    [0.9, 0.87],
  ];
  const dots = pts
    .map(([p, q]) => `<circle cx="${(x0 + p * size).toFixed(1)}" cy="${(y0 - q * size).toFixed(1)}" r="5.5" fill="#24364B"/>`)
    .join('');
  return `<svg width="${width}" height="${ht}" viewBox="0 0 ${width} ${ht}" font-family="Inter, sans-serif"><rect width="${width}" height="${ht}" fill="#EEF1EC"/><rect x="${x0}" y="${y0 - size}" width="${size}" height="${size}" fill="#F8F9F6" stroke="#C9D0C4"/><line x1="${x0}" y1="${y0}" x2="${x0 + size}" y2="${y0 - size}" stroke="#D9822B" stroke-width="2" stroke-dasharray="6 5"/>${dots}<text x="${x0 + size / 2}" y="${y0 + 26}" text-anchor="middle" font-size="12" fill="#5d6a5a">Forecast probability</text><text x="${x0 - 18}" y="${y0 - size / 2}" text-anchor="middle" font-size="12" fill="#5d6a5a" transform="rotate(-90 ${x0 - 18} ${y0 - size / 2})">Observed frequency</text></svg>`;
}

function hillshadeSvg(width, ht) {
  let lines = '';
  for (let i = 0; i < 9; i++) {
    const y = 26 + i * 27;
    const a = 14 + (i % 3) * 6;
    lines += `<path d="M-10 ${y} C ${width * 0.2} ${y - a}, ${width * 0.35} ${y + a}, ${width * 0.55} ${y - a * 0.4} S ${width * 0.85} ${y + a * 0.8}, ${width + 10} ${y - a * 0.2}" fill="none" stroke="#B9A98C" stroke-width="${i % 3 === 0 ? 1.8 : 1}" opacity="0.9"/>`;
  }
  return `<svg width="${width}" height="${ht}" viewBox="0 0 ${width} ${ht}"><rect width="${width}" height="${ht}" fill="#EFEBE2"/><ellipse cx="${width * 0.36}" cy="${ht * 0.42}" rx="${width * 0.22}" ry="${ht * 0.3}" fill="#E2DCCF"/><ellipse cx="${width * 0.72}" cy="${ht * 0.62}" rx="${width * 0.2}" ry="${ht * 0.26}" fill="#DCD5C6"/>${lines}<path d="M-10 ${ht * 0.78} C ${width * 0.25} ${ht * 0.7}, ${width * 0.45} ${ht * 0.95}, ${width * 0.7} ${ht * 0.8} S ${width} ${ht * 0.6}, ${width + 10} ${ht * 0.66}" fill="none" stroke="#7FA7C2" stroke-width="5" stroke-linecap="round"/><path d="M${width * 0.08} -10 L ${width * 0.3} ${ht * 0.5} L ${width * 0.26} ${ht + 10}" fill="none" stroke="#D9A441" stroke-width="2.4"/></svg>`;
}

function positionSvg(width, ht) {
  return `<svg width="${width}" height="${ht}" viewBox="0 0 ${width} ${ht}" font-family="Inter, sans-serif"><rect width="${width}" height="${ht}" fill="#E8F1EC"/><circle cx="${width / 2}" cy="${ht / 2 - 42}" r="34" fill="#2F6F73"/><g transform="translate(${width / 2 - 15} ${ht / 2 - 57}) scale(1.25)" fill="#E8F1EC"><path d="M9 4.2h6a1.6 1.6 0 0 1 1.6 1.6V7H20a1.9 1.9 0 0 1 1.9 1.9v9.4A1.9 1.9 0 0 1 20 20.2H4a1.9 1.9 0 0 1-1.9-1.9V8.9A1.9 1.9 0 0 1 4 7h3.4V5.8A1.6 1.6 0 0 1 9 4.2zm0 1.7V7h6V5.9z" transform="scale(1) translate(0 0)"/></g><text x="${width / 2}" y="${ht / 2 + 30}" text-anchor="middle" font-size="21" font-weight="600" fill="#191919" letter-spacing="-0.01em">Starting a New Position</text><text x="${width / 2}" y="${ht / 2 + 58}" text-anchor="middle" font-size="15" fill="#4a4a4a">Data Engineer at Fernway Labs</text></svg>`;
}

function pipelineSvg(width, ht) {
  const left = 120;
  const full = width - left - 70;
  return `<svg width="${width}" height="${ht}" viewBox="0 0 ${width} ${ht}" font-family="Inter, sans-serif"><rect width="${width}" height="${ht}" fill="#F3F5F7"/><text x="32" y="46" font-size="17" font-weight="600" fill="#191919" letter-spacing="-0.01em">Nightly pipeline runtime</text><text x="32" y="70" font-size="13" fill="#666">Same data, fewer steps</text><text x="32" y="124" font-size="14" fill="#444">Before</text><rect x="${left}" y="106" width="${full}" height="26" rx="4" fill="#A8B8C6"/><text x="${left + full + 10}" y="124" font-size="14" font-weight="600" fill="#191919">3h 04m</text><text x="32" y="178" font-size="14" fill="#444">After</text><rect x="${left}" y="160" width="${(full * 22) / 184}" height="26" rx="4" fill="#2F6F73"/><text x="${left + (full * 22) / 184 + 10}" y="178" font-size="14" font-weight="600" fill="#191919">22m</text></svg>`;
}

// ---------------------------------------------------------------- X

const X_BODY_W = 600 - 32 - 40 - 12; // main column minus padding, avatar and gap

function xActions(stats) {
  const [rp, rt, lk, vw] = stats;
  return `<div class="xactions"><span class="xact">${ICON.reply()}<span>${esc(rp)}</span></span><span class="xact">${ICON.repost()}<span>${esc(rt)}</span></span><span class="xact">${ICON.like()}<span>${esc(lk)}</span></span>${vw ? `<span class="xact">${ICON.views()}<span>${esc(vw)}</span></span>` : ''}<span class="xact-right">${ICON.bookmark(18.75)}${ICON.share()}</span></div>`;
}

function xMedia(spec) {
  if (spec.media === 'chart') return `<div class="xmedia">${chartSvg(X_BODY_W - 2)}</div>`;
  if (spec.media === 'link') {
    return `<div class="xmedia" style="position:relative">${calibrationSvg(X_BODY_W - 2, 270)}<span style="position:absolute;left:12px;bottom:12px;padding:1px 6px 2px;border-radius:4px;background:rgba(0,0,0,0.77);color:#fff;font-size:13px;line-height:18px">${esc(LINK_CARD.title)}</span></div><div class="xcard-from">From ${esc(LINK_CARD.domain)}</div>`;
  }
  if (spec.media === 'poll') {
    const best = Math.max(...POLL.options.map((o) => o[1]));
    const opts = POLL.options
      .map(([label, pct]) => `<div class="opt${pct === best ? ' lead' : ''}"><div class="bar" style="width:${pct}%"></div><span>${esc(label)}</span><span>${pct}%</span></div>`)
      .join('');
    return `<div class="xpoll">${opts}<div class="meta">${esc(POLL.meta)}</div></div>`;
  }
  if (spec.media === 'quote') {
    return `<div class="xquote"><div class="qhead"><span class="avslot-q"></span><span class="xname">${esc(QUOTED.name)}</span><span class="xhandle">@${esc(QUOTED.handle)}</span><span class="xdot">·</span><span class="xdate">${esc(QUOTED.date)}</span></div><div class="qtext">${richText(QUOTED.text)}</div></div>`;
  }
  return '';
}

function xPost(spec, surface) {
  const art = h('article', 'xpost');
  const social = spec.social ? `<div class="xsocial">${ICON.repost(16)}<span>${esc(spec.social)}</span></div>` : '';
  art.innerHTML = `${social}<div class="xrow"><span class="avslot"></span><div class="xbody">
      <div class="xhead"><span class="xname">${esc(spec.name)}</span><span class="mk"></span><span class="xhandle">@${esc(spec.handle)}</span><span class="xdot">·</span><span class="xdate">${esc(spec.date)}</span><span class="xmore">${ICON.dots()}</span></div>
      <div class="xtext">${richText(spec.text)}</div>${xMedia(spec)}${xActions(spec.stats)}</div></div>`;
  mountAvatar(art, spec, 40);
  const q = art.querySelector('.avslot-q');
  if (q) q.replaceWith(avatarEl(QUOTED, 20));
  const mark = mountMark(art, spec, surface);
  return { el: art, mark };
}

function buildXWindow(theme) {
  const surface = theme === 'dark' ? 'dark' : 'light';
  const win = buildWindow({ cls: 'xwin', url: 'x.com/home', theme, w: 1280, ht: 800 });
  const page = h('div', 'xpage');
  win.viewport.appendChild(page);
  page.appendChild(
    h(
      'div',
      'xnav',
      `<div class="ni">${ICON.xlogo(28)}</div><div class="ni">${ICON.home()}</div><div class="ni">${ICON.search()}</div><div class="ni">${ICON.bell()}</div><div class="ni">${ICON.mail()}</div><div class="ni">${ICON.bookmark()}</div><div class="ni">${ICON.person()}</div><div class="ni">${ICON.more()}</div><div class="post-btn">${ICON.feather}</div>`,
    ),
  );
  const main = h('div', 'xmain');
  main.appendChild(h('div', 'xtabs', '<div class="xtab on">For you</div><div class="xtab">Following</div>'));
  const clip = h('div', 'xfeed-clip');
  const scroller = h('div', 'feed-scroll');
  clip.appendChild(scroller);
  main.appendChild(clip);
  page.appendChild(main);

  const trends = [
    ['Trending in Technology', 'Open source', '18.2K posts'],
    ['Sports · Trending', 'Marathon season', '41K posts'],
    ['Trending', 'First snow', '9,312 posts'],
    ['Business & finance · Trending', 'Interest rates', '26.4K posts'],
  ]
    .map(([k, v, n]) => `<div class="xtrend"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="n">${esc(n)}</div></div>`)
    .join('');
  const side = h(
    'div',
    'xside',
    `<div class="xsearch">${ICON.search(18)}<span>Search</span></div>
     <div class="xbox"><h3>What's happening</h3>${trends}<div class="showall">Show more</div></div>
     <div class="xfooter"><span>Terms of Service</span><span>Privacy Policy</span><span>Cookie Policy</span><span>Accessibility</span><span>Ads info</span><span>More ···</span><span>© 2026 X Corp.</span></div>`,
  );
  page.appendChild(side);

  const composer = h(
    'div',
    'xcompose',
    `<span class="avslot"></span><div class="xc-body"><div class="xc-ph">What is happening?!</div><div class="xc-tools">${ICON.image()}${ICON.gif()}${ICON.poll()}${ICON.smile()}${ICON.calendar()}${ICON.pin()}<div class="xc-post">Post</div></div></div>`,
  );
  mountAvatar(composer, { avatarSvg: AVATARS.viewer }, 40);
  scroller.appendChild(composer);

  const posts = [];
  const marks = [];
  for (const spec of X_FEED) {
    const { el, mark } = xPost(spec, surface);
    scroller.appendChild(el);
    posts.push({ spec, el, mark });
    if (mark) marks.push({ slug: spec.slug, mark, el });
  }
  return { ...win, kind: 'x', surface, page, main, clip, scroller, side, posts, marks, clipTop: 53 };
}

// ---------------------------------------------------------------- Bluesky

const B_BODY_W = 600 - 32 - 42 - 10;

function bPost(spec, surface) {
  const el = h('div', 'bpost');
  const [rp, rt, lk] = spec.stats;
  const media = spec.media === 'hillshade' ? `<div class="bmedia">${hillshadeSvg(B_BODY_W - 2, 250)}</div>` : '';
  el.innerHTML = `<span class="avslot"></span><div class="bbody">
      <div class="bhead"><span class="bname">${esc(spec.name)}</span><span class="mk"></span><span class="bhandle">@${esc(spec.handle)}</span><span class="bdot">·</span><span class="bdate">${esc(spec.date)}</span></div>
      <div class="btext">${richText(spec.text)}</div>${media}
      <div class="bactions"><span class="bact">${ICON.reply(18)}<span>${esc(rp)}</span></span><span class="bact">${ICON.repost(18)}<span>${esc(rt)}</span></span><span class="bact">${ICON.like(18)}<span>${esc(lk)}</span></span><span class="bact">${ICON.dots(18)}</span></div>
    </div>`;
  mountAvatar(el, spec, 42);
  const mark = mountMark(el, spec, surface);
  return { el, mark };
}

function bSuggest(block, surface) {
  const el = h('div', 'bsugg');
  el.innerHTML = '<div class="shead"><span>Suggested for you</span><span>See more</span></div><div class="cards"></div>';
  const row = el.querySelector('.cards');
  const marks = [];
  for (const c of block.cards) {
    const spec = c.slug
      ? { slug: c.slug, subject: subject(c.slug), name: subject(c.slug).name, handle: subject(c.slug).bluesky_handle }
      : { ...EVERYDAY[c.everyday] };
    if (c.slug && !spec.handle) throw new Error(`${c.slug} has no Bluesky handle`);
    const card = h('div', 'bcard');
    card.innerHTML = `<span class="avslot"></span><div class="cname"><span>${esc(spec.name)}</span><span class="mk"></span></div><div class="chandle">@${esc(spec.handle)}</div><div class="follow">Follow</div>`;
    mountAvatar(card, spec, 48);
    const mark = mountMark(card, spec, surface);
    if (mark) marks.push({ slug: spec.slug, mark, el: card });
    row.appendChild(card);
  }
  return { el, marks };
}

function buildBskyWindow(theme) {
  const surface = theme === 'dark' ? 'dark' : 'light';
  const win = buildWindow({ cls: 'bsky', url: 'bsky.app', theme, w: 688, ht: 960 });
  const page = h('div', 'bpage');
  win.viewport.appendChild(page);
  page.appendChild(
    h(
      'div',
      'bnav',
      `<div class="logo">${ICON.bsky(30)}</div><div class="ni">${ICON.homeFill(24)}</div><div class="ni">${ICON.search(24)}</div><div class="ni">${ICON.chat(24)}</div><div class="ni">${ICON.bell(24)}</div><div class="ni">${ICON.hash(24)}</div><div class="ni">${ICON.list(24)}</div><div class="ni">${ICON.person(24)}</div><div class="ni">${ICON.gear(24)}</div><div class="newpost">${ICON.pencil(20)}</div>`,
    ),
  );
  const main = h('div', 'bmain');
  main.appendChild(h('div', 'btabs', '<div class="btab on">Discover</div><div class="btab">Following</div><div class="btab">Video</div>'));
  const clip = h('div', 'bfeed-clip');
  const scroller = h('div', 'feed-scroll');
  clip.appendChild(scroller);
  main.appendChild(clip);
  page.appendChild(main);
  const marks = [];
  for (const spec of BSKY_FEED) {
    if (spec.kind === 'suggest') {
      const s = bSuggest(spec, surface);
      scroller.appendChild(s.el);
      marks.push(...s.marks);
    } else {
      const { el, mark } = bPost(spec, surface);
      scroller.appendChild(el);
      if (mark) marks.push({ slug: spec.slug, mark, el });
    }
  }
  return { ...win, kind: 'bsky', surface, page, main, clip, scroller, marks, clipTop: 50 };
}

// ---------------------------------------------------------------- LinkedIn

const L_CARD_W = 640;

function lPost(spec, surface) {
  const el = h('div', 'lcard lpost');
  let media = '';
  if (spec.media === 'position') media = `<div class="lmedia">${positionSvg(L_CARD_W, 300)}</div>`;
  if (spec.media === 'pipeline') media = `<div class="lmedia">${pipelineSvg(L_CARD_W, 220)}</div>`;
  const [rx, rest] = spec.counts;
  const follow = spec.degree === '1st' ? '' : `<div class="lfollow">${ICON.plus(16)}<span>Follow</span></div>`;
  el.innerHTML = `<div class="lhead"><span class="avslot"></span><div class="lmeta">
      <div class="lname"><b>${esc(spec.name)}</b><span class="mk"></span><span class="deg">· ${esc(spec.degree)}</span></div>
      <div class="lheadline">${esc(spec.headline)}</div>
      <div class="ltime"><span>${esc(spec.age)} ·</span>${ICON.globe(12)}</div>
    </div>${follow}</div>
    <div class="ltext">${richText(spec.text)}</div>${media}
    <div class="lsocialcounts"><span class="rx"><span class="icons">${ICON.rxLike(16)}${ICON.rxClap(16)}${ICON.rxHeart(16)}</span><span style="margin-left:5px">${esc(rx)}</span></span><span>${esc(rest)}</span></div>
    <div class="lactions"><span>${ICON.thumb(20)}Like</span><span>${ICON.comment(20)}Comment</span><span>${ICON.repost(20)}Repost</span><span>${ICON.send(20)}Send</span></div>`;
  mountAvatar(el, spec, 48);
  const mark = mountMark(el, spec, surface);
  return { el, mark };
}

function buildLinkedInWindow(theme) {
  const surface = theme === 'dark' ? 'dark' : 'light';
  const win = buildWindow({ cls: 'li', url: 'linkedin.com/feed', theme, w: 688, ht: 960 });
  const page = h('div', 'lpage');
  win.viewport.appendChild(page);
  page.appendChild(
    h(
      'div',
      'lnav',
      `<div class="logo">${ICON.linkedin(34)}</div><div class="lsearch">${ICON.search(16)}<span>Search</span></div>
       <div class="icons"><div class="ni on">${ICON.homeFill(22)}<span>Home</span></div><div class="ni">${ICON.people(22)}<span>Network</span></div><div class="ni">${ICON.briefcase(22)}<span>Jobs</span></div><div class="ni">${ICON.bubbleFill(22)}<span>Messaging</span></div><div class="ni">${ICON.bellFill(22)}<span>Alerts</span></div></div>`,
    ),
  );
  const clip = h('div', 'lfeed-clip');
  const scroller = h('div', 'feed-scroll');
  const feed = h('div', 'lfeed');
  scroller.appendChild(feed);
  clip.appendChild(scroller);
  page.appendChild(clip);
  const marks = [];
  for (const spec of LI_FEED) {
    if (spec.kind === 'start') {
      const card = h(
        'div',
        'lcard lstart',
        `<div class="row1"><span class="avslot"></span><div class="pill">Start a post</div></div><div class="row2"><span>${ICON.video()}Video</span><span>${ICON.photo()}Photo</span><span>${ICON.article()}Write article</span></div>`,
      );
      mountAvatar(card, { avatarSvg: AVATARS.viewer }, 48);
      feed.appendChild(card);
    } else if (spec.kind === 'sort') {
      feed.appendChild(h('div', 'lsort', `<span>Sort by: <b>Top</b></span>${ICON.chevronDown(12)}`));
    } else {
      const { el, mark } = lPost(spec, surface);
      feed.appendChild(el);
      if (mark) marks.push({ slug: spec.slug, mark, el });
    }
  }
  return { ...win, kind: 'li', surface, page, clip, scroller, marks, clipTop: 54 };
}
