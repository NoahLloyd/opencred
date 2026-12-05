/* Timeline, scene graph, layout measurements, feed scrolling, camera and pointer paths. */

// ---------------------------------------------------------------- timeline (seconds; 100 BPM, one bar = 2.4 s)

const TL = {
  // hook: real claims; the promise; then how each turned out (receipts on the eighth notes)
  l1: 0.15,
  cards: [0.7, 0.84, 0.98, 1.12],
  l1Out: 2.95,
  l2: 3.25,
  receipts: [3.9, 4.2, 4.5, 4.8],
  pan: 6.6,
  // the X timeline
  xActive: 7.45,
  capFeed: [7.75, 10.2],
  scroll1: [8.45, 1.95],
  dolly: 9.7,
  cursorIn: 9.9,
  hoverWarren: 10.9,
  capHover: [11.1, 13.4],
  leaveWarren: 13.55,
  scroll2a: [13.75, 1.3],
  scroll2b: [14.7, 1.6],
  capRings: [14.0, 16.4],
  hoverElon: 16.5,
  toFactual: 17.85,
  clickFactual: 18.35,
  // Deep View
  capDeep: [18.55, 20.65],
  dvMacro: 20.1,
  toCite1: 20.6,
  capCite: [21.05, 23.6],
  clickCite1: 21.4,
  toCite2: 21.75,
  clickCite2: 22.5,
  toSpaceX: 23.15,
  clickSpaceX: 24.0,
  capOutcome: [24.3, 26.7],
  toClose: 26.55,
  clickClose: 27.3,
  // three platforms
  triptych: 27.65,
  narrow: [27.7, 28.95],
  slideIn: 27.9,
  sideActive: 28.8,
  capPlatforms: [28.45, 32.3],
  flicksB: [
    [29.5, 1.6],
    [31.0, 1.5],
  ],
  flicksL: [
    [29.9, 1.6],
    [31.4, 1.5],
  ],
  flicksX: [[30.3, 1.5]],
  // toolbar popup
  toPopup: 32.5,
  toExt: 32.65,
  clickExt: 33.5,
  capPopup: [33.1, 36.9],
  keys: [34.1, 34.26, 34.41, 34.57],
  toToggle: 34.95,
  toggleOff: 35.5,
  toggleOn: 36.4,
  clickAway: 37.0,
  // light → dark
  toWide: 37.1,
  capDark: [37.5, 40.4],
  sweep: [38.3, 39.9],
  // end card
  tilt: 40.8,
  endWord: 42.6,
  endTag: 43.0,
  endPills: 43.3,
  end: 47.4,
};
const DURATION = TL.end;
// World y of the horizon line the end card hangs from, above the windows.
const ANCHOR_Y = -300;
// Where a hovered ring sits: px below the top of the X feed.
const HOVER_CLIP_Y = 250;

// ---------------------------------------------------------------- scene graph
//
//  #frame
//    #bg                         light backdrop
//    #world > #world-in          camera → hook, light X / Bluesky / LinkedIn windows (+ inspectors, Deep View, popup)
//    light captions
//    #dark-layer                 screen-space wipe mask
//      #bg-dark, #bg-glow, #world-dark (dark copies of the three windows), dark copy of the theme caption
//    #world-top                  camera → pointer, click ring, end-card anchor
//    #endcard, #fade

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
  frame.append(S.bg, S.world);

  S.hook = buildHook();
  S.worldIn.appendChild(S.hook.el);

  S.bL = buildBskyWindow('light');
  S.xL = buildXWindow('light');
  S.lL = buildLinkedInWindow('light');
  S.worldIn.append(S.bL.root, S.xL.root, S.lL.root);
  S.bD = buildBskyWindow('dark');
  S.xD = buildXWindow('dark');
  S.lD = buildLinkedInWindow('dark');
  S.worldDarkIn.append(S.bD.root, S.xD.root, S.lD.root);
  for (const inst of [S.bL, S.lL, S.bD, S.lD]) inst.root.style.top = '0px';
  S.bL.root.style.left = S.bD.root.style.left = '-428px';
  S.lL.root.style.left = S.lD.root.style.left = '1020px';

  S.inspW = buildInspector(subject('warren-buffett'), 'light', S.xL.viewport);
  S.inspE = buildInspector(ELON, 'light', S.xL.viewport);
  S.dvSlot = h('div', 'dv-slot');
  S.xL.viewport.appendChild(S.dvSlot);
  S.dvA = buildDeepView(S.dvSlot, { category: 'factual' });
  S.dvB = buildDeepView(S.dvSlot, { category: 'factual', claimId: CLAIM_SPACEX, overlay: true });
  if (S.dvA.dv.selectedClaimId !== CLAIM_X) throw new Error(`Deep View opened on ${S.dvA.dv.selectedClaimId}`);
  S.popup = buildPopup(S.xL.root);

  S.caps = {};
  for (const [key, cfg] of Object.entries(CAPTIONS)) {
    const light = buildCaptionEl(cfg);
    frame.appendChild(light.el);
    let dark = null;
    if (cfg.dual) {
      dark = buildCaptionEl(cfg, 'on-dark');
      S.darkLayer.appendChild(dark.el);
    }
    S.caps[key] = { cfg, light, dark };
  }
  frame.append(S.darkLayer, S.worldTop);

  S.anchor = div('anchor');
  S.anchor.style.left = '640px';
  S.anchor.style.top = `${ANCHOR_Y}px`;
  S.clickRing = div('click-ring');
  S.cursor = div('cursor');
  S.cursor.innerHTML = ICON.cursor;
  S.cursorTip = div('cursor-tip');
  S.cursor.appendChild(S.cursorTip);
  S.worldTopIn.append(S.anchor, S.clickRing, S.cursor);

  S.end = buildEnd();
  frame.appendChild(S.end.el);
  S.fade = div('fade');
  frame.appendChild(S.fade);
}

// ---------------------------------------------------------------- window geometry

/** X narrows from a 1280 wide window to a 688 wide one (around x = 640) for the three-up shot. */
function xGeom(p) {
  return {
    left: lerp(0, 296, p),
    width: lerp(1280, 688, p),
    height: lerp(800, 960, p),
    pageX: lerp(114, 0, p),
    rail: 1 - clamp(p / 0.5),
  };
}
const narrowP = (t) => E.inOutCubic(inv(TL.narrow[0], TL.narrow[1], t));

function applyXGeom(inst, p) {
  const g = xGeom(p);
  const key = r3(p);
  if (inst.geomKey === key) return;
  inst.geomKey = key;
  inst.root.style.left = `${g.left.toFixed(3)}px`;
  inst.root.style.top = '0px';
  inst.root.style.width = `${g.width.toFixed(3)}px`;
  inst.root.style.height = `${g.height.toFixed(3)}px`;
  inst.page.style.transform = `translate(${g.pageX.toFixed(3)}px, 0px)`;
  setOpacity(inst.side, g.rail);
}

function clipH(key, t) {
  if (key === 'x') return xGeom(narrowP(t)).height - 52 - 53;
  if (key === 'bsky') return 960 - 52 - 50;
  return 960 - 52 - 54;
}

// ---------------------------------------------------------------- feed scrolling (trackpad flicks with momentum)

// A flick's velocity: a quick push, then a long glide that decays to rest.
const FLICK_N = 2000;
const FLICK_G = (() => {
  const g = (u) => (1 - Math.exp(-u / 0.05)) * Math.pow(1 - u, 2.4);
  const tab = new Float64Array(FLICK_N + 1);
  let acc = 0;
  for (let i = 1; i <= FLICK_N; i++) {
    acc += (g((i - 1) / FLICK_N) + g(i / FLICK_N)) / (2 * FLICK_N);
    tab[i] = acc;
  }
  for (let i = 0; i <= FLICK_N; i++) tab[i] /= acc;
  return tab;
})();
function flickG(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const x = u * FLICK_N;
  const i = Math.floor(x);
  return lerp(FLICK_G[i], FLICK_G[i + 1], x - i);
}

const FEED = {
  x: { active: TL.xActive, flicks: [], marks: [] },
  bsky: { active: TL.sideActive, flicks: [], marks: [] },
  li: { active: TL.sideActive, flicks: [], marks: [] },
};

function scrollAt(key, t) {
  let s = 0;
  for (const f of FEED[key].flicks) s += f.dist * flickG(inv(f.t0, f.t0 + f.dur, t));
  return s;
}

function setScroll(inst, s) {
  const v = Math.round(s * 1000) / 1000;
  if (inst.scrollKey === v) return;
  inst.scrollKey = v;
  inst.scroller.style.transform = v === 0 ? '' : `translate(0px, ${(-v).toFixed(3)}px)`;
}

function defineScrolls() {
  const X = FEED.x;
  const yW = X.marks.find((m) => m.slug === 'warren-buffett').y;
  const yE = X.marks.find((m) => m.slug === 'elon-musk').y;
  X.sW = Math.round(yW - HOVER_CLIP_Y);
  X.sE = Math.round(yE - HOVER_CLIP_Y);
  const d2 = X.sE - X.sW;
  const narrowClip = 960 - 52 - 53;
  const xMore = Math.max(0, Math.min(400, X.contentH - narrowClip - 40 - X.sE));
  X.flicks = [
    { t0: TL.scroll1[0], dur: TL.scroll1[1], dist: X.sW },
    { t0: TL.scroll2a[0], dur: TL.scroll2a[1], dist: d2 * 0.42 },
    { t0: TL.scroll2b[0], dur: TL.scroll2b[1], dist: d2 * 0.58 },
    { t0: TL.flicksX[0][0], dur: TL.flicksX[0][1], dist: xMore },
  ];
  for (const [key, list] of [
    ['bsky', TL.flicksB],
    ['li', TL.flicksL],
  ]) {
    const F = FEED[key];
    const max = Math.max(0, F.contentH - clipH(key, TL.end) - 24);
    const shares = [0.56, 0.44];
    F.flicks = list.map(([t0, dur], i) => ({ t0, dur, dist: Math.round(max * shares[i]) }));
  }
}

/** When each ring draws: as its page shows (staggered), or as it scrolls into view. */
function defineRings() {
  for (const key of ['x', 'bsky', 'li']) {
    const F = FEED[key];
    let k = 0;
    for (const m of F.marks) {
      const vis = (t) => {
        const y = m.y - scrollAt(key, t);
        return y > 6 && y < clipH(key, t) - 6;
      };
      if (vis(F.active)) {
        m.entry = F.active + 0.13 * k;
        k += 1;
        continue;
      }
      m.entry = Infinity;
      for (let t = F.active; t < TL.end; t += 1 / 240) {
        if (vis(t)) {
          m.entry = t;
          break;
        }
      }
    }
  }
  // "Show rings on X" off and on again: the rings in view come back in reading order.
  let j = 0;
  for (const m of FEED.x.marks) {
    const y = m.y - scrollAt('x', TL.toggleOn);
    m.onStagger = y > -20 && y < clipH('x', TL.toggleOn) + 20 ? 0.05 * j++ : 0;
  }
}

/** Seconds since a ring started drawing, and its fade (the X toggle). */
/** u: time since the ring's draw-in began; fade: its opacity; space: the room it takes in the line.
 *  With X switched off the marks leave the page, so the name closes up on the handle, as it does
 *  in the extension; switched back on, the room opens and the ring draws in again. */
function ringState(key, m, t) {
  if (key !== 'x') return { u: t - m.entry, fade: 1, space: 1 };
  const offT = TL.toggleOff + 0.05;
  const onT = TL.toggleOn + 0.07 + m.onStagger;
  const space = t < TL.toggleOn ? 1 - tw(t, offT + 0.06, 0.22, E.inOutCubic) : tw(t, onT - 0.2, 0.22, E.inOutCubic);
  if (t >= onT) return { u: t - Math.max(onT, m.entry), fade: 1, space };
  if (t >= offT) return { u: t - m.entry, fade: 1 - tw(t, offT, 0.2, E.inOutSine), space };
  return { u: t - m.entry, fade: 1, space };
}

function onPageAt(t) {
  const s = scrollAt('x', t);
  const ch = clipH('x', t);
  const out = [];
  for (const m of FEED.x.marks) {
    const y = m.y - s;
    if (y > 0 && y < ch && !out.includes(m.slug)) out.push(m.slug);
  }
  return out.slice(0, 4).map((slug) => SUBJECTS[slug]);
}

// ---------------------------------------------------------------- layout measurements (camera at identity)

const M = {};
const markOf = (inst, slug) => inst.marks.find((m) => m.slug === slug).mark;

function measure() {
  for (const w of [S.world, S.worldDark, S.worldTop, S.worldIn, S.worldDarkIn, S.worldTopIn]) w.style.transform = 'none';
  const REF = S.worldIn;
  applyXGeom(S.xL, 0);
  applyXGeom(S.xD, 1);

  for (const [key, inst] of [
    ['x', S.xL],
    ['bsky', S.bL],
    ['li', S.lL],
  ]) {
    setScroll(inst, 0);
    FEED[key].marks = inst.marks.map((m) => ({ slug: m.slug, y: rectIn(m.mark.el, inst.scroller).cy }));
    FEED[key].contentH = inst.scroller.getBoundingClientRect().height;
  }
  defineScrolls();
  defineRings();

  // the two hovers
  setScroll(S.xL, FEED.x.sW);
  M.ringW = rectIn(markOf(S.xL, 'warren-buffett').el, REF);
  M.inspW = placeInspector(S.inspW, markOf(S.xL, 'warren-buffett').el, S.xL.viewport);
  setScroll(S.xL, FEED.x.sE);
  M.ringE = rectIn(markOf(S.xL, 'elon-musk').el, REF);
  M.inspE = placeInspector(S.inspE, markOf(S.xL, 'elon-musk').el, S.xL.viewport);
  S.inspE.host.style.display = 'block';
  const rows = [...S.inspE.sr.querySelectorAll('.oc-insp-row')];
  M.rowFactual = rectIn(rows.find((r) => r.textContent.includes('Factual')), REF);
  M.inspEBox = rectIn(S.inspE.inspector, REF);
  S.inspE.host.style.display = 'none';
  setScroll(S.xL, 0);

  // Deep View
  for (const X of [S.dvA, S.dvB]) X.host.style.display = 'block';
  const A = S.dvA.sr;
  M.dvWin = rectIn(S.dvA.win, REF);
  const cites = [...A.querySelectorAll('.oc-inline-cite')];
  const cite = (n) => {
    const c = cites.find((k) => k.textContent.trim() === `[${n}]`);
    if (!c) throw new Error(`no citation [${n}] in the rationale`);
    return c;
  };
  M.cite1 = rectIn(cite(1), REF);
  M.cite2 = rectIn(cite(2), REF);
  M.src1 = rectIn(A.querySelector('[data-oc-evidence="1"]'), REF);
  M.src2 = rectIn(A.querySelector('[data-oc-evidence="2"]'), REF);
  const items = [...A.querySelectorAll('.oc-claim-item')];
  const spaceItem = items.find((i) => i.textContent.includes('Congrats to the SpaceX'));
  if (!spaceItem) throw new Error('SpaceX claim not in the factual list');
  M.itemSpaceX = rectIn(spaceItem, REF);
  M.close = rectIn(A.querySelector('[data-oc-close="1"]'), REF);
  const Bsr = S.dvB.sr;
  M.verdictB = rectIn(Bsr.querySelector('.oc-verdict-sec') || Bsr.querySelector('.oc-verdict-title'), REF);
  for (const X of [S.dvA, S.dvB]) X.host.style.display = 'none';

  // the toolbar popup, on the narrow X window
  applyXGeom(S.xL, 1);
  M.ext = rectIn(S.xL.extBtn, REF);
  M.onPage = onPageAt(TL.clickExt);
  M.popupH = {};
  const P = S.popup;
  for (let i = 0; i <= SEARCH_QUERY.length; i++) {
    const q = SEARCH_QUERY.slice(0, i);
    P.content.innerHTML = popupHtml(q, true, M.onPage);
    M.popupH[q] = P.content.firstElementChild.getBoundingClientRect().height + 2;
  }
  P.frame.style.height = `${M.popupH[SEARCH_QUERY]}px`;
  P.content.innerHTML = popupHtml(SEARCH_QUERY, true, M.onPage);
  M.popup = rectIn(P.frame, REF);
  M.toggleX = rectIn(P.content.querySelector('.popup-toggle[data-k="x"]'), REF);
  M.switchX = rectIn(P.content.querySelector('.popup-toggle[data-k="x"] .popup-switch'), REF);
  M.popupMaxH = Math.max(...Object.values(M.popupH));
  P.content.innerHTML = '';
  P.key = '';
  applyXGeom(S.xL, 0);

  M.hook = layoutHook(S.hook);
  for (const c of S.hook.cards) {
    c.box = rectIn(c.el, REF);
    c.ring = rectIn(c.mark.el, REF);
  }
}

function placeCaptions() {
  for (const c of Object.values(S.caps)) {
    for (const copy of [c.light, c.dark]) {
      if (!copy) continue;
      copy.el.style.left = '0px';
      copy.el.style.top = '0px';
      const r = copy.el.getBoundingClientRect();
      copy.el.style.left = `${Math.round((W - r.width) / 2)}px`;
      copy.el.style.top = `${Math.round(CAP_Y - r.height / 2)}px`;
    }
  }
}

// ---------------------------------------------------------------- camera (spring-damped follow of eased targets)

const CAM_KEYS = [];
function camKey(t, x, y, z, opts = {}) {
  CAM_KEYS.push({ t, x, y, z, rx: opts.rx ?? 0, ry: opts.ry ?? 0, rz: opts.rz ?? 0, d: opts.d ?? 0.5, f: opts.f ?? 1.5, zeta: opts.zeta ?? 0.92, cut: !!opts.cut, ease: opts.ease ?? E.inOutSine });
}
/** Camera centre that puts world point (bx, by) at screen point (sx, sy) at zoom z. */
const fr = (bx, by, sx, sy, z) => ({ x: bx - (sx - W / 2) / z, y: by - (sy - H / 2) / z });

function defineCamera() {
  CAM_KEYS.length = 0;
  sim = null;
  ckpts = [];
  // 1. The hook fills the frame; a slow push while it reads.
  camKey(0, HOOK_CX, HOOK_CY, 1.0, { cut: true });
  camKey(0.001, HOOK_CX, HOOK_CY + 4, 1.025, { d: 6.4, f: 0.7, zeta: 1, ease: E.inOutSine });
  // 2. Scroll down out of the hook into the X timeline, browser centred under the caption band.
  const est = fr(640, 0, 960, 160, 1.05);
  camKey(TL.pan, est.x, est.y, 1.05, { d: 1.05, f: 1.9, zeta: 0.98, ease: E.inOutCubic });
  // 3. Dolly in to reading distance; the window stays whole side to side.
  const mac = fr(640, 0, 960, 140, 1.4);
  camKey(TL.dolly, mac.x, mac.y, 1.4, { d: 1.15, f: 1.5, zeta: 0.97 });
  // 4. The Deep View opens: the whole window under the caption.
  const dvE = fr(640, 0, 960, 140, 1.08);
  camKey(TL.clickFactual + 0.05, dvE.x, dvE.y, 1.08, { d: 0.85, f: 1.6, zeta: 0.96, ease: E.outQuad });
  // 5. In close enough to read the rationale, its citations and the first sources together. The
  //    frame's lower edge falls between sources 2 and 3, never through a line of text.
  const macBottom = M.src2.y + M.src2.h + 6;
  const macZ = Math.min(1.5, (H - 132) / macBottom);
  const dvM = fr(640, macBottom, 960, H, macZ);
  camKey(TL.dvMacro, dvM.x, dvM.y, macZ, { d: 1.0, f: 1.5, zeta: 0.97 });
  // 6. Pull back as X makes room for Bluesky and LinkedIn.
  const tri = fr(640, 0, 960, 215, 0.843);
  camKey(TL.triptych, tri.x, tri.y, 0.843, { d: 1.35, f: 1.35, zeta: 0.98, ease: E.inOutCubic });
  // 7. Into the toolbar popup on the X window.
  const popCx = M.popup.cx - 120;
  camKey(TL.toPopup, popCx, 270, 1.45, { d: 0.95, f: 1.5, zeta: 0.97 });
  // 8. Back out for the theme sweep, then a slow push through it.
  camKey(TL.toWide, tri.x, tri.y, 0.843, { d: 1.0, f: 1.5, zeta: 0.98 });
  camKey(TL.sweep[0] - 0.3, tri.x, tri.y + 6, 0.858, { d: 2.4, f: 0.8, zeta: 1 });
  // 9. Tilt up into the sky: the end card hangs from ANCHOR_Y above the windows.
  camKey(TL.tilt, 660, ANCHOR_Y - 640, 0.92, { d: 1.4, f: 1.6, zeta: 1, rx: -4, ease: E.inOutSine });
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
  return { x: st.x, y: st.y, z: Math.exp(st.lz), rx: st.rx, ry: st.ry, rz: st.rz };
}

// Every shot stays a true 3D layer, rastered in its own space and moved as a whole, so text glides
// through slow camera settles instead of re-snapping to device pixels. TILT_BIAS keeps the rotation
// off zero (a perspective with no rotation is treated as flat), far below anything visible.
const TILT_BIAS = 0.08;
function camOuter(c) {
  return `translate(${W / 2}px, ${H / 2}px) perspective(2600px) rotateX(${(c.rx + TILT_BIAS).toFixed(4)}deg) rotateY(${(c.ry + TILT_BIAS).toFixed(4)}deg) rotateZ(${c.rz.toFixed(4)}deg)`;
}
function camInner(c) {
  return `scale(${c.z.toFixed(5)}) translate(${(-c.x).toFixed(3)}px, ${(-c.y).toFixed(3)}px)`;
}

// ---------------------------------------------------------------- pointer path (world space)

const CUR = [];
const CLICKS = [];
function curMove(t0, t1, x, y, curve = 0.12) {
  CUR.push({ t0, t1, to: [x, y], curve });
}

function defineCursor() {
  CUR.length = 0;
  CLICKS.length = 0;
  const rw = M.ringW;
  const re = M.ringE;
  CUR.start = [1060, 760];
  // Warren Buffett's ring, then aside (right edge of the column) while the feed scrolls
  curMove(TL.cursorIn, TL.hoverWarren, rw.cx + 1, rw.cy + 1, 0.14);
  const restX = 114 + 88 + 560;
  curMove(TL.leaveWarren, TL.leaveWarren + 0.65, restX, rw.cy + 150, -0.1);
  // Elon Musk's ring, then the Factual row of his inspector
  curMove(TL.hoverElon - 0.7, TL.hoverElon, re.cx + 1, re.cy + 1, 0.12);
  curMove(TL.toFactual, TL.clickFactual - 0.1, M.rowFactual.x + 46, M.rowFactual.cy + 1, -0.1);
  CLICKS.push(TL.clickFactual);
  // rest beside the canvas while the window settles, then citation [1] and [2]; the tip lands on
  // the chip's lower-right corner so the lit chip stays readable
  curMove(TL.clickFactual + 0.3, TL.clickFactual + 1.1, M.dvWin.x + M.dvWin.w - 70, M.cite1.cy + 150, 0.08);
  curMove(TL.toCite1, TL.clickCite1 - 0.14, M.cite1.x + M.cite1.w - 3, M.cite1.y + M.cite1.h - 2, 0.1);
  CLICKS.push(TL.clickCite1);
  curMove(TL.toCite2, TL.clickCite2 - 0.14, M.cite2.x + M.cite2.w - 3, M.cite2.y + M.cite2.h - 2, 0.06);
  CLICKS.push(TL.clickCite2);
  // the SpaceX claim in the list, then out of the way (left, off the window)
  curMove(TL.toSpaceX, TL.clickSpaceX - 0.12, M.itemSpaceX.x + 90, M.itemSpaceX.cy + 1, 0.12);
  CLICKS.push(TL.clickSpaceX);
  curMove(TL.clickSpaceX + 0.3, TL.clickSpaceX + 0.95, M.dvWin.x - 60, M.itemSpaceX.cy + 12, 0.05);
  curMove(TL.toClose, TL.clickClose - 0.1, M.close.cx, M.close.cy + 1, -0.12);
  CLICKS.push(TL.clickClose);
  // rest low on the X window while the windows rearrange
  curMove(TL.clickClose + 0.35, TL.clickClose + 1.5, 900, 830, 0.1);
  // the toolbar button, then aside while typing, then the X switch (off, on), then away
  curMove(TL.toExt, TL.clickExt - 0.1, M.ext.cx, M.ext.cy + 1, 0.12);
  CLICKS.push(TL.clickExt);
  curMove(TL.clickExt + 0.25, TL.keys[0] - 0.08, M.popup.x - 40, M.popup.y + 120, 0.08);
  // the tip rests on the switch's lower-right edge, so the thumb stays in view as it travels
  curMove(TL.toToggle, TL.toggleOff - 0.1, M.switchX.x + M.switchX.w - 3, M.switchX.y + M.switchX.h - 2, 0.1);
  CLICKS.push(TL.toggleOff, TL.toggleOn);
  curMove(TL.toggleOn + 0.2, TL.clickAway - 0.1, M.popup.x - 110, M.popup.y + 300, 0.1);
  CLICKS.push(TL.clickAway);
  curMove(TL.clickAway + 0.3, TL.clickAway + 1.4, 860, 860, 0.1);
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
