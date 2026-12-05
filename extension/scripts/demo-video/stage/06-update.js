/* Per-frame updates, motion-blur sampling, audio cues and boot. */

function updateHook(t) {
  const hk = S.hook;
  const vis = t < TL.pan + 1.3;
  setVis(hk.el, vis);
  if (!vis) return;
  hk.l1.words.forEach((w, i) => {
    const a = TL.l1 + i * 0.07;
    const pin = spring(t - a, 2.1, 0.84);
    const pout = tw(t, TL.l1Out + i * 0.03, 0.34, E.inCubic);
    w.style.transform = `translate(0px, ${((1 - pin) * 104 - pout * 70).toFixed(2)}%)`;
    w.style.opacity = String(r3(clamp(Math.min((t - a) / 0.12, 1 - pout))));
  });
  hk.l2.words.forEach((w, i) => {
    const a = TL.l2 + i * 0.055;
    const pin = spring(t - a, 2.1, 0.84);
    w.style.transform = `translate(0px, ${((1 - pin) * 104).toFixed(2)}%)`;
    w.style.opacity = String(r3(clamp((t - a) / 0.12)));
  });
  hk.cards.forEach((c, i) => {
    const a = TL.cards[i];
    const p = spring(t - a, 1.9, 0.88);
    c.el.style.transform = p >= 0.99995 ? '' : `translate(0px, ${((1 - p) * 56).toFixed(3)}px)`;
    c.el.style.opacity = String(r3(clamp((t - a) / 0.3)));
    const b = TL.receipts[i];
    const q = spring(t - b, 2.4, 0.86);
    c.rc.style.transform = q >= 0.99995 ? '' : `translate(0px, ${((1 - q) * -84).toFixed(3)}px)`;
    poseMark(c.mark, t - b);
  });
}

/** Bluesky and LinkedIn ride X's edges as it narrows, 36 px out from it the whole way, so the
 *  windows never cross and never need to fade: they enter the frame as the camera pulls back. */
function sideSlide(t) {
  return { off: 296 * (1 - narrowP(t)), op: 1 };
}
const popupDim = (t) => tw(t, TL.toPopup, 0.6, E.inOutSine) * (1 - tw(t, TL.clickAway, 0.6, E.inOutSine));
const darkOn = (t) => t >= TL.sweep[0] - 0.01;

function updateFeedInstance(key, inst, t) {
  setScroll(inst, scrollAt(key, t));
  const marks = FEED[key].marks;
  for (let i = 0; i < marks.length; i++) {
    const st = ringState(key, marks[i], t);
    const mk = inst.marks[i].mark;
    poseMark(mk, st.u, st.fade);
    const sp = r3(st.space);
    if (sp !== mk.lastSpace) {
      mk.el.style.width = sp === 1 ? '' : `${(mk.size * sp).toFixed(3)}px`;
      mk.el.style.marginLeft = sp === 1 ? '' : `${(4.5 * sp).toFixed(3)}px`;
      mk.lastSpace = sp;
    }
  }
}

function updateWindows(t) {
  const xVis = t >= TL.pan - 0.05;
  setVis(S.xL.root, xVis);
  applyXGeom(S.xL, narrowP(t));
  const sideVis = t >= TL.narrow[0];
  const { off, op } = sideSlide(t);
  const dim = popupDim(t);
  for (const [inst, dir] of [
    [S.bL, -1],
    [S.lL, 1],
  ]) {
    setVis(inst.root, sideVis);
    if (!sideVis) continue;
    inst.root.style.transform = off > 0.005 ? `translate(${(dir * off).toFixed(3)}px, 0px)` : '';
    inst.root.style.opacity = String(r3(op * (1 - 0.55 * dim)));
    inst.root.style.filter = dim > 0.002 ? `blur(${(2.4 * dim).toFixed(3)}px)` : '';
  }
  if (xVis) updateFeedInstance('x', S.xL, t);
  if (sideVis) {
    updateFeedInstance('bsky', S.bL, t);
    updateFeedInstance('li', S.lL, t);
  }
  // hover halos on the light X rings
  const hw = t < TL.hoverWarren ? 0 : spring(t - TL.hoverWarren, 3.2, 0.55) * (1 - tw(t, TL.leaveWarren, 0.12, E.linear));
  setHalo(markOf(S.xL, 'warren-buffett'), hw);
  const he = t < TL.hoverElon ? 0 : spring(t - TL.hoverElon, 3.2, 0.55) * (1 - tw(t, TL.clickFactual + 0.12, 0.12, E.linear));
  setHalo(markOf(S.xL, 'elon-musk'), he);

  const dark = darkOn(t);
  for (const inst of [S.xD, S.bD, S.lD]) setVis(inst.root, dark);
  if (dark) {
    updateFeedInstance('x', S.xD, t);
    updateFeedInstance('bsky', S.bD, t);
    updateFeedInstance('li', S.lD, t);
  }
}

/** The inspector's own transitions (popover.ts): in, opacity 150 ms and transform 170 ms from
 *  5 px lower at 98.2 %; out, both 115 ms. */
function inspPose(t, tOpen, tClose) {
  const o = tw(t, tOpen, 0.15, E.ocIn) * (tClose != null ? 1 - tw(t, tClose, 0.115, E.ocOut) : 1);
  const k = tw(t, tOpen, 0.17, E.ocIn) * (tClose != null ? 1 - tw(t, tClose, 0.115, E.ocOut) : 1);
  return { o, y: 5 * (1 - k), sc: 0.982 + 0.018 * k };
}

function inspectorState(insp, t, tOpen, tClose) {
  if (t < tOpen || (tClose != null && t > tClose + 0.13)) {
    insp.host.style.display = 'none';
    return;
  }
  insp.host.style.display = 'block';
  const { o, y, sc } = inspPose(t, tOpen, tClose);
  insp.wrap.style.transform = sc >= 0.99999 ? '' : `translate(0px, ${y.toFixed(3)}px) scale(${sc.toFixed(5)})`;
  insp.wrap.style.opacity = String(r3(clamp(o)));
}

function updateInspectors(t) {
  inspectorState(S.inspW, t, TL.hoverWarren + 0.1, TL.leaveWarren + 0.04);
  inspectorState(S.inspE, t, TL.hoverElon + 0.1, TL.clickFactual);
}

/** Deep View's own transitions (deep-view.ts). Open: backdrop 200 ms (its blur 220 ms), window
 *  opacity 170 ms and transform 230 ms from 10 px lower at 97.2 %, all on the fast-out curve.
 *  Close: backdrop and transform 155 ms, window opacity 135 ms. */
function dvPose(t) {
  const tOpen = TL.clickFactual + 0.03;
  const tClose = TL.clickClose + 0.04;
  const shut = (dur) => 1 - tw(t, tClose, dur, E.ocOut);
  const bo = tw(t, tOpen, 0.2, E.ocIn) * shut(0.155);
  const blur = 2.5 * tw(t, tOpen, 0.22, E.ocIn) * shut(0.155);
  const k = tw(t, tOpen, 0.23, E.ocIn) * shut(0.155);
  const wo = tw(t, tOpen, 0.17, E.ocIn) * shut(0.135);
  return { bo, blur, scale: 0.972 + 0.028 * k, y: 10 * (1 - k), wo };
}

function updateDeepView(t) {
  const tOpen = TL.clickFactual + 0.03;
  const tClose = TL.clickClose + 0.04;
  const tSwap = TL.clickSpaceX + 0.04;
  const A = S.dvA;
  const B = S.dvB;
  const vis = t >= tOpen && t < tClose + 0.2;
  A.host.style.display = vis ? 'block' : 'none';
  const showB = vis && t >= tSwap + 0.1;
  B.host.style.display = showB ? 'block' : 'none';
  if (!vis) {
    S.xL.page.style.filter = '';
    return;
  }
  const { bo, blur, scale, y, wo } = dvPose(t);
  A.backdrop.style.opacity = String(r3(bo));
  S.xL.page.style.filter = blur > 0.002 ? `blur(${blur.toFixed(3)}px)` : '';
  B.backdrop.style.opacity = '1';
  const winT = scale >= 0.99999 ? '' : `translate(0px, ${y.toFixed(3)}px) scale(${scale.toFixed(5)})`;
  A.win.style.transform = winT;
  B.win.style.transform = winT;
  A.win.style.opacity = String(r3(wo));
  B.win.style.opacity = String(r3(wo));
  // the claim switch: the old body leaves first, then the new one comes in (never both at once)
  const outA = tw(t, tSwap, 0.1, E.inQuad);
  const bodyA = A.body();
  if (bodyA) {
    bodyA.style.opacity = String(r3(1 - outA));
    bodyA.style.transform = outA > 0 ? `translate(0px, ${(-6 * outA).toFixed(3)}px)` : '';
  }
  const inB = tw(t, tSwap + 0.1, 0.26, E.outCubic);
  const bodyB = B.body();
  if (bodyB) {
    bodyB.style.opacity = String(r3(inB));
    bodyB.style.transform = inB < 1 ? `translate(0px, ${((1 - inB) * 10).toFixed(3)}px)` : '';
  }
  // citation [n] → its source row flashes the way flashEvidenceCard does (2px ink ring, 900 ms)
  for (const [n, tc] of [
    [1, TL.clickCite1],
    [2, TL.clickCite2],
  ]) {
    const src = A.sr.querySelector(`[data-oc-evidence="${n}"]`);
    if (!src) continue;
    const f = tw(t, tc + 0.03, 0.18, E.outCubic) * (1 - tw(t, tc + 0.93, 0.18, E.inOutSine));
    src.style.boxShadow = f > 0.001 ? `0 0 0 ${(2 * f).toFixed(3)}px rgba(28, 28, 28, ${(0.16 * f).toFixed(4)})` : '';
  }
}

function xToggle(t) {
  if (t < TL.toggleOff + 0.02) return 1;
  if (t < TL.toggleOn + 0.02) return 1 - tw(t, TL.toggleOff + 0.02, 0.14, E.outCubic);
  return tw(t, TL.toggleOn + 0.02, 0.14, E.outCubic);
}

const mixHex = (a, b, p) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], p))).join(', ')})`;
};

/** Chrome shows an extension's popup almost at once: a 90 ms fade and a small settle. */
function popupPose(t) {
  const tOpen = TL.clickExt + 0.04;
  const tClose = TL.clickAway + 0.02;
  const o = tw(t, tOpen, 0.09, E.ocIn) * (1 - tw(t, tClose, 0.1, E.ocOut));
  const k = tw(t, tOpen, 0.2, E.ocIn) * (1 - tw(t, tClose, 0.12, E.ocOut));
  return { o, y: -6 * (1 - k), sc: 0.97 + 0.03 * k };
}

function updatePopup(t) {
  const tOpen = TL.clickExt + 0.04;
  const tClose = TL.clickAway + 0.02;
  const P = S.popup;
  const f = P.frame;
  const hoverBtn = within(t, TL.clickExt - 0.2, tClose + 0.1);
  S.xL.extHover.style.opacity = hoverBtn ? '1' : '';
  if (t < tOpen || t > tClose + 0.15) {
    f.style.visibility = 'hidden';
    return;
  }
  f.style.visibility = 'visible';
  const pp = popupPose(t);
  f.style.opacity = String(r3(pp.o));
  f.style.transform = pp.sc >= 0.99999 ? '' : `translate(0px, ${pp.y.toFixed(3)}px) scale(${pp.sc.toFixed(5)})`;
  let n = 0;
  let lastKey = tOpen;
  for (const k of TL.keys) {
    if (t >= k) {
      n += 1;
      lastKey = k;
    }
  }
  const q2 = SEARCH_QUERY.slice(0, n);
  const since = t - lastKey;
  const caretOn = since < 0.5 || Math.floor((since - 0.5) / 0.53) % 2 === 1;
  const key = `${q2}|${caretOn}`;
  if (key !== P.key) {
    P.content.innerHTML = popupHtml(q2, caretOn, M.onPage);
    P.key = key;
  }
  const prevQ = SEARCH_QUERY.slice(0, Math.max(0, n - 1));
  const hp = n === 0 ? 1 : tw(t, lastKey, 0.2, E.outCubic);
  f.style.height = `${lerp(M.popupH[prevQ], M.popupH[q2], hp).toFixed(3)}px`;
  const rows = P.content.querySelectorAll('.popup-results .popup-row');
  rows.forEach((r, i) => {
    const o = n === 0 ? 1 : tw(t, lastKey + 0.02 * i, 0.16, E.outCubic);
    r.style.opacity = String(r3(o));
    r.style.transform = `translate(0px, ${((1 - o) * 4).toFixed(2)}px)`;
  });
  // "Show rings on X": aria-checked drives the label colour, the switch slides with the click
  const on = xToggle(t);
  const tg = P.content.querySelector('.popup-toggle[data-k="x"]');
  if (tg) {
    tg.setAttribute('aria-checked', on > 0.5 ? 'true' : 'false');
    tg.querySelector('.popup-switch').style.background = mixHex('#E4E4E6', '#1C1C1C', on);
    tg.querySelector('.popup-switch-thumb').style.transform = `translateX(${(12 * on).toFixed(3)}px)`;
  }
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
  S.cursor.style.opacity = String(r3(clamp((t - TL.cursorIn + 0.1) / 0.25) * fadeOut));
  S.cursor.style.transform = `translate(${(x - 3).toFixed(3)}px, ${(y - 2).toFixed(3)}px) scale(${press.toFixed(4)})`;
  if (ring) {
    S.clickRing.style.visibility = 'visible';
    const e = E.outCubic(ring.p);
    S.clickRing.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(0.35 + 0.75 * e).toFixed(4)})`;
    S.clickRing.style.opacity = String(r3((1 - ring.p) * 0.9));
  } else {
    S.clickRing.style.visibility = 'hidden';
  }
  return S.cursorTip;
}

function updateCaptions(t) {
  for (const c of Object.values(S.caps)) {
    const [tin, tout] = TL[c.cfg.at];
    animateWords(c.light.words, c.light.el, t, tin, tout);
    if (c.dark) animateWords(c.dark.words, c.dark.el, t, tin, tout);
  }
}

// in-out sine: the edge crosses the frame in about 0.7 s, slow enough to watch each window turn
function sweepProgress(t) {
  return E.inOutSine(inv(TL.sweep[0], TL.sweep[1], t));
}

function updateTheme(t) {
  // A hard diagonal wipe in screen space reveals the dark copy of the whole shot.
  const active = darkOn(t);
  S.darkLayer.style.visibility = active ? 'visible' : 'hidden';
  if (!active) {
    S.world.style.visibility = 'visible';
    return;
  }
  const p = sweepProgress(t);
  // The wipe edge carries its own motion blur: its feather widens by the distance it travels while
  // the shutter is open, which is what averaging many samples would give, at no cost.
  const ea = lerp(-0.32, 1.32, sweepProgress(t - SHUTTER / 2)) * 100;
  const eb = lerp(-0.32, 1.32, sweepProgress(t + SHUTTER / 2)) * 100;
  const edge = (ea + eb) / 2;
  const soft = 0.22 + Math.abs(eb - ea) / 2;
  const mask = p >= 1 ? 'none' : `linear-gradient(105deg, #000 ${(edge - soft).toFixed(3)}%, transparent ${(edge + soft).toFixed(3)}%)`;
  S.darkLayer.style.maskImage = mask;
  S.darkLayer.style.webkitMaskImage = mask;
  S.world.style.visibility = p >= 1 ? 'hidden' : 'visible';
  S.bgGlow.style.opacity = String(r3(1 - tw(t, TL.tilt, 0.9, E.inOutSine)));
}

// The camera comes to rest past the point where the card covers the frame. The card follows the
// camera until LAND px before that point, then eases off it and settles at exactly 0 (position and
// velocity match at both ends), so nothing creeps once it has landed. Below the card is #151C25.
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
  // The end card hangs from a point in world space above the windows, so it arrives with the
  // camera's own tilt instead of sliding on its own curve.
  const ay = S.anchor.getBoundingClientRect().top;
  if (ay <= 0) {
    en.el.style.visibility = 'hidden';
    return false;
  }
  en.el.style.visibility = 'visible';
  const y = landCard(ay - H);
  en.el.style.transform = y === 0 ? '' : `translate3d(0, ${y.toFixed(3)}px, 0)`;
  const p = clamp((y + H) / H);
  // The sky drifts only while the card arrives and is still once the wordmark lands: a dither
  // pattern under slow sub-pixel motion shimmers.
  const drift = inv(TL.tilt, TL.end, Math.min(t, TL.endWord));
  en.sky.style.transform = `translate3d(${(-14 * drift).toFixed(2)}px, ${(70 * (1 - E.outSine(p))).toFixed(2)}px, 0) scale(${(1.08 - 0.06 * E.outSine(drift)).toFixed(5)})`;
  const wp = spring(t - TL.endWord, 1.7, 0.9);
  en.word.style.transform = `translate3d(0, ${((1 - wp) * 105).toFixed(2)}%, 0)`;
  en.word.style.opacity = String(r3(clamp((t - TL.endWord) / 0.15)));
  const tp = tw(t, TL.endTag, 0.7, E.outQuint);
  en.tag.style.opacity = String(r3(tp));
  en.tag.style.transform = `translate3d(0, ${((1 - tp) * 16).toFixed(2)}px, 0)`;
  const pp = tw(t, TL.endPills, 0.7, E.outQuint);
  en.pills.style.opacity = String(r3(pp));
  en.pills.style.transform = `translate3d(0, ${((1 - pp) * 16).toFixed(2)}px, 0)`;
  return y >= 0;
}

function updateWorld(cam) {
  const outer = camOuter(cam);
  const inner = camInner(cam);
  for (const [o, i] of [
    [S.world, S.worldIn],
    [S.worldDark, S.worldDarkIn],
    [S.worldTop, S.worldTopIn],
  ]) {
    o.style.transform = outer;
    i.style.transform = inner;
  }
}

function seek(t) {
  const cam = camAt(t);
  updateWorld(cam);
  updateHook(t);
  updateWindows(t);
  updateInspectors(t);
  updateDeepView(t);
  updatePopup(t);
  updateTheme(t);
  updateCaptions(t);
  const covered = updateEnd(t);
  if (covered) {
    // the sky covers the frame: nothing underneath needs drawing
    S.world.style.visibility = 'hidden';
    S.darkLayer.style.visibility = 'hidden';
  }
  const tip = updateCursor(t);
  if (!tip || covered) return { mouse: null };
  const r = tip.getBoundingClientRect();
  return { mouse: { x: r.left, y: r.top } };
}

// ---------------------------------------------------------------- motion blur sampling
// The renderer averages several sub-frames across a 180° shutter wherever things move fast enough
// to strobe at 60 fps. motionPx estimates the largest on-screen travel during the shutter.

const PROBES = [];
for (const px of [0, W / 2, W]) for (const py of [0, H / 2, H]) PROBES.push([px, py]);

function ringTravel(m, share, size, z, a, b) {
  const A = markPose(a);
  const B = markPose(b);
  const k = (size / 14) * z;
  const at = (r, turn, sc) => [r * sc * k * Math.sin(turn * 2 * Math.PI), -r * sc * k * Math.cos(turn * 2 * Math.PI)];
  const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  return Math.max(dist(at(5.5, A.draw, A.scale), at(5.5, B.draw, B.scale)), dist(at(3.5, share * A.sweep, A.scale), at(3.5, share * B.sweep, B.scale)));
}

function motionPx(t, s) {
  const a = Math.max(0, t - s / 2);
  const b = t + s / 2;
  let m = 0;
  const c = camAt(t);
  const ca = camAt(a);
  const cb = camAt(b);
  for (const [px, py] of PROBES) {
    const wx = (px - W / 2) / c.z + c.x;
    const wy = (py - H / 2) / c.z + c.y;
    const dx = (wx - cb.x) * cb.z - (wx - ca.x) * ca.z;
    const dy = (wy - cb.y) * cb.z - (wy - ca.y) * ca.z;
    m = Math.max(m, Math.hypot(dx, dy));
  }
  m += (Math.abs(cb.rx - ca.rx) + Math.abs(cb.ry - ca.ry)) * 18;
  const z = c.z;
  if (t >= TL.cursorIn - 0.1 && t < TL.tilt + 0.4) {
    const p1 = cursorAt(a);
    const p2 = cursorAt(b);
    m = Math.max(m, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * z);
  }
  if (t < TL.end) {
    for (const key of ['x', 'bsky', 'li']) m = Math.max(m, Math.abs(scrollAt(key, b) - scrollAt(key, a)) * z);
    const ga = xGeom(narrowP(a));
    const gb = xGeom(narrowP(b));
    m = Math.max(m, (Math.abs(gb.left - ga.left) + Math.abs(gb.pageX - ga.pageX)) * z, Math.abs(gb.left + gb.width - (ga.left + ga.width)) * z, Math.abs(gb.height - ga.height) * z);
    m = Math.max(m, Math.abs(sideSlide(b).off - sideSlide(a).off) * z);
  }
  // ring pop-ins: on-screen travel of the arc's tip and the wedge's edge
  for (const key of ['x', 'bsky', 'li']) {
    const inst = key === 'x' ? S.xL : key === 'bsky' ? S.bL : S.lL;
    FEED[key].marks.forEach((mk, i) => {
      const sa = ringState(key, mk, a);
      const sb = ringState(key, mk, b);
      if (!(sb.u > -0.02 && sa.u < 0.75)) return;
      m = Math.max(m, ringTravel(mk, inst.marks[i].mark.share, 15, z, sa.u, sb.u));
    });
  }
  if (t < TL.pan + 1.3) {
    S.hook.cards.forEach((card, i) => {
      const b0 = TL.receipts[i];
      if (within(t, b0 - 0.02, b0 + 0.75)) m = Math.max(m, ringTravel(null, card.mark.share, 20, z, a - b0, b - b0), 5);
      if (within(t, TL.cards[i], TL.cards[i] + 0.9)) m = Math.max(m, 4);
    });
    if (within(t, TL.l1, TL.l1 + 0.8) || within(t, TL.l1Out, TL.l1Out + 0.6) || within(t, TL.l2, TL.l2 + 0.9)) m = Math.max(m, 4);
  }
  // Deep View and the popup scale as they open and close: on-screen travel of their edges
  const da = dvPose(a);
  const db = dvPose(b);
  m = Math.max(m, (Math.abs(db.scale - da.scale) * (M.dvWin.w / 2) + Math.abs(db.y - da.y)) * z);
  const pa = popupPose(a);
  const pb = popupPose(b);
  m = Math.max(m, (Math.abs(pb.sc - pa.sc) * 310 + Math.abs(pb.y - pa.y)) * z);
  const springs = [
    TL.hoverWarren + 0.1,
    TL.leaveWarren,
    TL.hoverElon + 0.1,
    TL.clickFactual,
    TL.clickSpaceX,
    TL.clickClose,
    TL.clickExt,
    TL.clickAway,
    TL.toggleOff,
    TL.toggleOn,
    ...TL.keys,
  ];
  // UI springs and caption reveals travel a few px per shutter at most; thick strokes, so two
  // samples already read as a smear
  if (springs.some((k) => within(t, k, k + 0.4))) m = Math.max(m, 2);
  for (const c2 of Object.values(S.caps)) {
    const [tin, tout] = TL[c2.cfg.at];
    if (within(t, tin, tin + 0.8) || within(t, tout, tout + 0.7)) m = Math.max(m, 2);
  }
  if (within(t, TL.endWord, TL.endWord + 0.8) || within(t, TL.endTag, TL.endPills + 0.7)) m = Math.max(m, 4);
  return m;
}

/** Shutter samples for frame t: about one per px of on-screen travel, at most `max`. */
function subTimes(t, shutter, max = 32) {
  const m = motionPx(t, shutter);
  const n = m < 1.5 ? 1 : Math.min(max, Math.ceil(m));
  return sampleTimes(t, shutter, n);
}
function sampleTimes(t, shutter, n) {
  if (n === 1) return [t];
  const out = [];
  for (let k = 0; k < n; k++) out.push(Math.max(0, t + ((k + 0.5) / n - 0.5) * shutter));
  return out;
}

// ---------------------------------------------------------------- audio cues (same clock as the picture)

function buildCues() {
  const cues = [];
  const add = (t, type, extra = {}) => cues.push({ t: Math.round(t * 1000) / 1000, type, ...extra });
  add(TL.l1, 'soft_tick', { pitch: 0 });
  TL.cards.forEach((t, i) => add(t, 'card_in', { i }));
  TL.receipts.forEach((t, i) => add(t, 'receipt', { i, good: /true/.test(HOOK_CARDS[i].outcome) ? 1 : 0 }));
  add(TL.l1Out, 'soft_tick', { pitch: -2 });
  add(TL.l2, 'soft_tick', { pitch: 2 });
  add(TL.pan, 'whoosh', { dur: 1.15, pan: [0.0, 0.0], gain: 0.62, down: 1 });
  // rings: the ones that draw as a page shows get a note; the ones that scroll in get a soft tick
  for (const key of ['x', 'bsky', 'li']) {
    const F = FEED[key];
    F.marks.forEach((m, i) => {
      if (!(m.entry < TL.end)) return;
      const settled = m.entry - F.active < 0.9;
      const panL = key === 'bsky' ? -0.55 : key === 'li' ? 0.55 : 0;
      add(m.entry, 'ring_pop', { note: i % 5, gain: settled ? 0.9 : 0.32, pan: panL });
    });
  }
  for (const [key, panL] of [
    ['x', 0],
    ['bsky', -0.5],
    ['li', 0.5],
  ]) {
    for (const f of FEED[key].flicks) if (Math.abs(f.dist) > 40) add(f.t0, 'scroll', { dur: f.dur, gain: Math.min(1, Math.abs(f.dist) / 900), pan: panL });
  }
  add(TL.dolly, 'whoosh', { dur: 1.1, pan: [0.1, -0.1], gain: 0.28 });
  add(TL.hoverWarren, 'hover_tick');
  add(TL.hoverWarren + 0.1, 'pop_open');
  add(TL.hoverElon, 'hover_tick');
  add(TL.hoverElon + 0.1, 'pop_open');
  for (const t of CLICKS) add(t, 'click');
  add(TL.clickFactual + 0.03, 'modal_open');
  add(TL.dvMacro, 'whoosh', { dur: 1.0, pan: [0.0, 0.15], gain: 0.3 });
  add(TL.clickCite1 + 0.03, 'glass_ping', { pitch: 0 });
  add(TL.clickCite2 + 0.03, 'glass_ping', { pitch: 2 });
  add(TL.clickSpaceX + 0.04, 'swap');
  add(TL.clickClose + 0.04, 'modal_close');
  add(TL.triptych, 'whoosh', { dur: 1.35, pan: [0.0, 0.0], gain: 0.5 });
  add(TL.slideIn, 'window_slide', { pan: -0.7 });
  add(TL.slideIn + 0.05, 'window_slide', { pan: 0.7 });
  add(TL.toPopup, 'whoosh', { dur: 0.95, pan: [-0.1, 0.35], gain: 0.4 });
  add(TL.clickExt + 0.04, 'pop_open', { bright: 1 });
  TL.keys.forEach((t, i) => add(t, 'key', { i }));
  add(TL.toggleOff + 0.02, 'toggle', { on: 0 });
  add(TL.toggleOn + 0.02, 'toggle', { on: 1 });
  add(TL.clickAway + 0.02, 'pop_close');
  add(TL.toWide, 'whoosh', { dur: 1.0, pan: [0.35, -0.1], gain: 0.45 });
  add(TL.sweep[0], 'sweep', { dur: TL.sweep[1] - TL.sweep[0] + 0.4 });
  add(TL.tilt, 'rise', { dur: TL.endWord - TL.tilt });
  add(TL.endWord, 'end_hit');
  cues.sort((p, q) => p.t - q.t);
  return { bpm: 100, duration: DURATION, cues, sections: { drumsIn: 7.2, drumsOut: TL.tilt + 0.2, endChord: TL.endWord } };
}

// ---------------------------------------------------------------- boot

async function ready() {
  build();
  await document.fonts.ready;
  const imgs = [...document.images];
  for (const sr of [S.dvA.sr, S.dvB.sr, S.inspW.sr, S.inspE.sr]) imgs.push(...sr.querySelectorAll('img'));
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
  const broken = imgs.filter((im) => !im.naturalWidth).map((im) => im.src.slice(0, 80));
  if (broken.length) throw new Error(`images failed to load: ${broken.join(', ')}`);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  for (const sr of [S.dvA.sr, S.dvB.sr]) sr.activeElement?.blur?.();
  measure();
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
window.__FEED = FEED;
window.__cam = (t) => camAt(t);
window.__subTimes = subTimes;
window.__motionPx = motionPx;
