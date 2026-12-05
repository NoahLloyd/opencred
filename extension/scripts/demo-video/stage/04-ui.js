/* The extension's own UI (hover inspector, Deep View, toolbar popup), captions, hook and end card. */

// ---------------------------------------------------------------- real hover inspector (cloned, no listeners)

// Nothing inside the world may ask for its own compositor layer: under the camera's perspective such
// a layer is rasterised at a fallback scale and looks soft when zoomed. The extension resets its
// host with `all: initial`, which also resets visibility to visible: inherit it again.
// The extension's shadow roots reset everything (all: initial), which turns hinting back on: glyph
// advances snap to whole CSS pixels and the spacing goes uneven once the camera zooms in. The page
// itself renders with geometricPrecision; the overlays must match it.
const UNHINTED = `*, *::before, *::after { text-rendering: geometricPrecision !important; }`;

const INSPECTOR_OVERRIDES = `
  :host { visibility: inherit !important; }
  ${UNHINTED}
  .oc-inspector-wrap, .oc-inspector-wrap[data-open="true"] { transition: none !important; will-change: auto !important; }
  *:focus-visible { box-shadow: none !important; }
`;

function buildInspector(subj, surface, parent) {
  const pc = new OC.PopoverController();
  pc.ensureMounted();
  pc.populateInspector(subj, surface);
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
  host.style.display = 'none';
  return { host, sr, wrap, inspector: wrap.querySelector('.oc-inspector') };
}

/** Places an inspector the way PopoverController.positionInspector does: above the ring when it
 *  fits, its own ring on the same vertical axis as the inline mark. */
function placeInspector(insp, markEl, viewportEl) {
  insp.host.style.display = 'block';
  const vr = viewportEl.getBoundingClientRect();
  const mr = markEl.getBoundingClientRect();
  insp.wrap.style.left = '0px';
  insp.wrap.style.top = '0px';
  const wr = insp.wrap.getBoundingClientRect();
  const ringSvg = insp.inspector.querySelector('.oc-insp-head-left svg');
  const innerOffset = ringSvg ? ringSvg.getBoundingClientRect().left - wr.left : 13;
  const inspH = wr.height;
  const top = mr.top - vr.top - inspH - 8;
  if (top < 12) throw new Error('inspector would not fit above its ring');
  const left = mr.left - vr.left - innerOffset;
  insp.wrap.style.left = `${left}px`;
  insp.wrap.style.top = `${top}px`;
  insp.host.style.display = 'none';
  return { left, top, width: wr.width, height: inspH };
}

// ---------------------------------------------------------------- real Deep View

const DEEP_OVERRIDES = `
  :host { visibility: inherit !important; }
  ${UNHINTED}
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
  host.style.display = 'none';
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

const SEARCH_QUERY = 'nate';

function matchRank(subj, rawQuery) {
  const q = rawQuery.toLowerCase();
  const handleQuery = q.startsWith('@') ? q.slice(1) : q;
  const name = subj.name.toLowerCase();
  const handle = subj.x_handle?.toLowerCase() ?? '';
  const bskyHandle = subj.bluesky_handle?.toLowerCase() ?? '';
  const slug = subj.slug.toLowerCase();
  const role = subj.role.toLowerCase();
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
  for (const s of OC.SUBJECTS) {
    const rank = matchRank(s, trimmed);
    if (rank > 0) ranked.push({ subject: s, rank });
  }
  const shown = (s) => (OC.scoreDisplay(s).kind === 'score' ? s.score : -1);
  ranked.sort((a, b) => a.rank - b.rank || shown(b.subject) - shown(a.subject));
  return ranked.slice(0, 5).map((e) => e.subject);
}

function stageMarkHtml(score, size, surface, confidence, colorOverride) {
  return OC.createStageMarkSvg(score, size, surface, confidence, colorOverride).outerHTML;
}

function rowScoreHtml(s) {
  const d = OC.scoreDisplay(s);
  if (d.kind !== 'score') return `<span class="popup-row-low">${esc(d.label)}</span>`;
  return `${stageMarkHtml(s.score, 14, 'light', d.confidence)}<span class="popup-row-score">${esc(d.text)}</span>`;
}

const TOGGLE = (label, key) =>
  `<button type="button" role="switch" aria-checked="true" class="popup-toggle" data-k="${key}"><span class="popup-toggle-label">${label}</span><span class="popup-switch" aria-hidden="true"><span class="popup-switch-thumb"></span></span></button>`;

/** onPage: the people the content script found on the current tab (MAX_ON_PAGE = 4). */
function popupHtml(query, caretOn, onPage) {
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
    list = `<section class="popup-onpage"><div class="popup-sec-label">On this page</div>${onPage
      .map(
        (s) =>
          `<button type="button" class="popup-row popup-row--compact"><span class="popup-row-name">${esc(s.name)}</span><span class="popup-row-right">${rowScoreHtml(s)}</span></button>`,
      )
      .join('')}</section>`;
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
    <section class="popup-controls">${TOGGLE('Show rings on X', 'x')}${TOGGLE('Show rings on LinkedIn', 'li')}${TOGGLE('Show rings on Bluesky', 'bsky')}</section>
    <footer class="popup-footer"><a class="popup-footer-link">opencred.ai</a><a class="popup-footer-link">Send your agent</a></footer>
  </div>`;
}

function buildPopup(parent) {
  const frame = h('div', 'popup-frame');
  const pr = frame.attachShadow({ mode: 'open' });
  pr.innerHTML = `<style>${window.__DEMO.popupCss}
    :host { font-family: "Inter", system-ui, sans-serif; font-feature-settings: "cv02","cv03","cv04","cv11"; -webkit-font-smoothing: antialiased; display:block; }
    * { transition: none !important; }
    ${UNHINTED}
    .popup-shell { width: 308px; }
    .popup-search-input { line-height: 33px; white-space: pre; overflow: hidden; display:flex; align-items:center; }
    .caret { display:inline-block; width:1.5px; height:15px; margin-left:1px; background:#1C1C1C; }
    .ph { color: var(--ink-4); }
    .popup-row-score { color: var(--ink-1); }
  </style><div id="pc"></div>`;
  parent.appendChild(frame);
  return { frame, content: pr.getElementById('pc'), key: '' };
}

// ---------------------------------------------------------------- captions (one line, top centre)

const CAP_Y = 88;
const CAPTIONS = {
  feed: { text: 'Check the record while you scroll.', at: 'capFeed' },
  hover: { text: 'Hover any ring for the breakdown.', at: 'capHover' },
  rings: { text: 'Rings mark public figures with a track record.', at: 'capRings' },
  deep: { text: 'Every score opens to the receipts.', at: 'capDeep' },
  cite: { text: 'Checked against public evidence.', at: 'capCite' },
  outcome: { text: 'Every claim gets its own verdict.', at: 'capOutcome' },
  platforms: { text: 'Works on X, Bluesky, and LinkedIn.', at: 'capPlatforms' },
  popup: { text: 'Search any record. Toggle any site.', at: 'capPopup' },
  dark: { text: 'At home in light and dark.', at: 'capDark', dual: true },
};

function buildCaptionEl(cfg, cls = '') {
  const el = h('div', `cap ${cls}`);
  const words = [];
  const head = h('div', 'h');
  const l = h('span', 'line');
  cfg.text.split(' ').forEach((w, i, arr) => {
    const s = h('span', 'w');
    s.textContent = w + (i < arr.length - 1 ? ' ' : '');
    l.appendChild(s);
    words.push(s);
  });
  head.appendChild(l);
  el.appendChild(head);
  return { el, words };
}

function animateWords(words, el, t, tin, tout) {
  if (t < tin - 0.05 || t > tout + 0.75) {
    el.style.visibility = 'hidden';
    return;
  }
  el.style.visibility = 'visible';
  words.forEach((w, i) => {
    const a = tin + i * 0.045;
    const pin = spring(t - a, 2.3, 0.86);
    const pout = tw(t, tout + i * 0.02, 0.34, E.inCubic);
    const y = (1 - pin) * 108 - pout * 70;
    w.style.transform = `translate(0px, ${y.toFixed(2)}%)`;
    w.style.opacity = String(r3(clamp(Math.min(tw(t, a, 0.18), 1 - pout))));
  });
}

// ---------------------------------------------------------------- hook (world space, above the X window)

const HOOK_CX = 640;
const HOOK_CY = -660;

function buildHook() {
  const hook = div('hook');
  hook.style.left = `${HOOK_CX - W / 2}px`;
  hook.style.top = `${HOOK_CY - H / 2}px`;
  const mkLine = (text) => {
    const hl = h('div', 'hl');
    const line = h('span', 'line');
    const words = [];
    text.split(' ').forEach((w, i, arr) => {
      const s = h('span', 'w');
      s.textContent = w + (i < arr.length - 1 ? ' ' : '');
      line.appendChild(s);
      words.push(s);
    });
    hl.appendChild(line);
    hook.appendChild(hl);
    return { el: hl, words };
  };
  const l1 = mkLine('Everyone makes claims online.');
  const l2 = mkLine('Now you can see how they turned out.');
  const cards = HOOK_CARDS.map((c) => {
    const meta = OC.outcomeMeta(c.outcome, 'light');
    const el = h('div', 'hcard');
    el.innerHTML = `<div class="post">
        <div class="ph"><span class="avslot"></span><div><div class="pn"><span>${esc(c.subject.name)}</span><span class="mk"></span></div><div class="pm">@${esc(c.subject.x_handle)} · ${esc(c.date)}</div></div></div>
        <div class="px">${ICON.xlogo(22)}</div>
        <div class="pq">${richText(c.quote)}</div>
      </div>
      <div class="rc-clip"><div class="rc"><span class="v">${OC.createOutcomeMarkSvg(c.outcome, 21, 'light').outerHTML}<span style="color:${meta.textColor}">${esc(meta.label)}</span></span><span class="s">${c.sources} sources</span></div></div>`;
    mountAvatar(el, c, 52);
    const mark = mountMark(el, c, 'light', 20);
    hook.appendChild(el);
    return { el, mark, post: el.querySelector('.post'), rc: el.querySelector('.rc'), spec: c };
  });
  return { el: hook, l1, l2, cards };
}

function layoutHook(hk) {
  // cards: 2 x 2 grid, 720 wide, 32 apart; the headline above, the block centred in the frame
  const cw = 720;
  const gap = 32;
  const x0 = (W - (2 * cw + gap)) / 2;
  // the two cards in a row share one height, so their receipt strips line up
  const postH = hk.cards.map((c) => c.post.getBoundingClientRect().height);
  hk.cards.forEach((c, i) => {
    const j = i % 2 === 0 ? i + 1 : i - 1;
    c.post.style.minHeight = `${Math.max(postH[i], postH[j])}px`;
  });
  const heights = hk.cards.map((c) => c.el.getBoundingClientRect().height);
  const row1 = Math.max(heights[0], heights[1]);
  const row2 = Math.max(heights[2], heights[3]);
  const headH = 80;
  const headGap = 54;
  const block = headH + headGap + row1 + 28 + row2;
  const top = Math.round((H - block) / 2) - 8;
  for (const l of [hk.l1, hk.l2]) l.el.style.top = `${top}px`;
  const gy = top + headH + headGap;
  hk.cards.forEach((c, i) => {
    c.el.style.left = `${x0 + (i % 2) * (cw + gap)}px`;
    c.el.style.top = `${gy + (i < 2 ? 0 : row1 + 28)}px`;
  });
  return { top, gy };
}

// ---------------------------------------------------------------- end card

function buildEnd() {
  const end = div('endcard');
  end.innerHTML = `<div id="sky" style="background-image:url(${window.__DEMO.sky})"></div><div id="horizon"></div>
    <div id="end-content">
      <div id="end-word"><span class="line"><span class="w"><span class="elogo">${ICON.logo('rgba(255,255,255,0.96)')}</span>opencred</span></span></div>
      <div id="end-tag">Public track records, verified by open agents.</div>
      <div id="end-pills"><span class="pill-chrome">${ICON.chrome}<span>Add to Chrome</span></span><span class="pill-site">opencred.ai</span></div>
    </div>`;
  return {
    el: end,
    sky: end.querySelector('#sky'),
    word: end.querySelector('#end-word .w'),
    tag: end.querySelector('#end-tag'),
    pills: end.querySelector('#end-pills'),
  };
}
