/* ============================================================
   pzip — capture scope
   A single scroll-scrubbed instrument. The same ~110 packets are
   reordered, split, predicted, deduplicated and compressed as the
   visitor scrolls, so the argument is shown, not asserted.
   ============================================================ */
(() => {
  "use strict";

  const canvas = document.getElementById("scope-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // debug hook: ?stage=N pins a scene for static capture; inert for visitors
  const _qs = new URLSearchParams(location.search);
  const forcedStage = _qs.has("stage") ? Math.max(0, Math.min(6, +_qs.get("stage"))) : null;
  const frozen = reduce || forcedStage !== null;
  if (_qs.has("review")) document.documentElement.classList.add("is-review");
  if (frozen) document.documentElement.classList.add("is-frozen");

  // ---- palette (mirrors style.css) ----
  const STAGE_INK = "#EEF1F7", STAGE_INK2 = "#A8B1C6";
  const ACCENT = "#93ACF2";   // Delft blue, dark theme
  const WILD = "#F0A65C";     // ochre — observed in the wild
  const GRID = "rgba(147,172,242,0.09)";
  // ---- flows: the single source of truth. Add or remove an entry and the whole
  // instrument follows — packet colours, flow lanes, the legend, and the flow
  // index table all derive from this one list. `hit` marks the searched flow. ----
  // colours follow the lab's dark-theme palette: benign flows in the cool Delft-blue
  // family (blue, teal, violet, deep-blue, pink), and the one host observed in the
  // wild — the searched threat — in ochre (`signal`), the lab's single warning hue.
  const FLOWS = [
    { name: "10.0.0.5:443", color: "#93ACF2", proto: "tcp", pkts: "1,284", bytes: "1.9 MB" },
    { name: "10.0.0.5:80",  color: "#6FC7BD", proto: "tcp", pkts: "642",   bytes: "820 KB" },
    { name: "10.0.2.7:443", color: "#B9A7EE", proto: "tcp", pkts: "311",   bytes: "440 KB" },
    { name: "198.51.100.7", color: "#F0A65C", proto: "tcp", pkts: "820",   bytes: "1.1 MB", hit: true },
    { name: "10.0.4.9:22",  color: "#5A8AE6", proto: "tcp", pkts: "2,106", bytes: "3.4 MB" },
    { name: "203.0.113.2",  color: "#E38FB4", proto: "udp", pkts: "88",    bytes: "12 KB" }
  ];
  const F = FLOWS.length;
  const FLOW_RGB = FLOWS.map(f => hex2rgb(f.color));   // hex2rgb is hoisted below

  // ---- deterministic RNG ----
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32((Math.random() * 0x7fffffff) | 0);   // a fresh capture on every load

  // ---- build the packets ----
  const N = 112;
  const pk = [];
  let prevFlow = 0;
  for (let i = 0; i < N; i++) {
    // interleave realistically: usually continue a flow, often switch
    let flow = (rnd() < 0.42) ? prevFlow : (Math.floor(rnd() * F));
    prevFlow = flow;
    const r = rnd();
    const pay = r < 0.30 ? 0 : (0.25 + rnd() * rnd()); // ~30% are header-only (acks)
    pk.push({ flow, arr: i, pay, chunk: -1, dupOf: -1, fpos: 0 });
  }
  // flow ordering + counts
  const flowCount = new Array(F).fill(0);
  for (const p of pk) { p.fpos = flowCount[p.flow]++; }
  const maxCount = Math.max(...flowCount);

  // ---- dedup: a few payload chunks recur across the capture ----
  // give some sizeable payloads a shared chunk id; dups = all but the first
  const CHUNKS = 6;
  const chunkFirst = {};
  let dupCount = 0;
  for (const p of pk) {
    if (p.pay > 0.45 && rnd() < 0.55) {
      const c = Math.floor(rnd() * CHUNKS);
      p.chunk = c;
      if (chunkFirst[c] === undefined) chunkFirst[c] = p.arr;
      else { p.dupOf = chunkFirst[c]; dupCount++; }
    }
  }
  // only chunks that actually recur reach the shared store
  const dupChunkSet = new Set();
  for (const p of pk) if (p.dupOf >= 0) dupChunkSet.add(p.chunk);
  const storedChunks = dupChunkSet.size;
  const dupShelf = {}; // chunk -> shelf slot index
  { let s = 0; for (const c of dupChunkSet) dupShelf[c] = s++; }

  // ============================================================
  //  layout: each stage returns {x,y,w,h} in [0..1] of inner area
  // ============================================================
  const RAW_COLS = 16, RAW_ROWS = Math.ceil(N / RAW_COLS);

  // flow lanes occupy the upper region, leaving the base for the store shelf
  const LANE_TOP = 0.03, LANE_BOT = 0.73;
  const LANE_H = (LANE_BOT - LANE_TOP) / F;
  const laneY0 = f => LANE_TOP + f * LANE_H;

  function layoutRaw(p) {
    const col = p.arr % RAW_COLS, row = Math.floor(p.arr / RAW_COLS);
    const cw = 1 / RAW_COLS, ch = 1 / RAW_ROWS;
    const w = cw * 0.60, h = ch * 0.46;
    return { x: col * cw + (cw - w) / 2, y: row * ch + (ch - h) / 2 + 0.02, w, h };
  }
  function layoutFlow(p) {
    const slot = 1 / (maxCount + 0.5);
    const w = slot * 0.76, h = LANE_H * 0.46;
    return { x: p.fpos * slot + (slot - w) / 2, y: laneY0(p.flow) + (LANE_H - h) / 2, w, h };
  }
  // right column = payloads, width ∝ payload size
  const R_X0 = 0.40, R_W = 0.60;
  function layoutSplitPayload(p) {
    const slot = R_W / (maxCount + 0.5);
    const w = slot * (0.30 + 0.62 * p.pay) + 0.004;
    const h = LANE_H * 0.48;
    return { x: R_X0 + p.fpos * slot + 0.006, y: laneY0(p.flow) + (LANE_H - h) / 2, w, h };
  }
  // header companion = left column tick
  const L_X0 = 0.0, L_W = 0.33;
  function layoutHeader(p) {
    const slot = L_W / (maxCount + 0.5);
    const w = slot * 0.62, h = LANE_H * 0.36;
    return { x: L_X0 + p.fpos * slot + 0.004, y: laneY0(p.flow) + (LANE_H - h) / 2, w, h };
  }
  // dedup shelf position for a duplicate payload
  function layoutShelf(p) {
    const slotN = Math.max(storedChunks, 1);
    const sw = (R_W - 0.04) / slotN;
    const slot = dupShelf[p.chunk] ?? 0;
    const w = sw * 0.70, h = 0.072;
    return { x: R_X0 + 0.02 + slot * sw + (sw - w) / 2, y: 0.845, w, h };
  }
  // result stage: collapse packets into a thin codec bar on the left
  function layoutCodec(p) {
    return { x: 0.045, y: 0.18 + (p.arr / N) * 0.64, w: 0.02, h: 0.64 / N * 0.9 };
  }

  // per-stage target for a payload body (0..5)
  function targetAt(stage, p) {
    if (stage <= 0) return layoutRaw(p);
    if (stage === 1) return layoutFlow(p);
    if (stage === 2 || stage === 3) return layoutSplitPayload(p);
    if (stage === 4) return (p.dupOf >= 0) ? layoutShelf(p) : layoutSplitPayload(p);
    return layoutCodec(p);
  }

  // ============================================================
  //  easing + helpers
  // ============================================================
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  function smooth(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function easeIO(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  // triangular visibility around a center
  function bump(x, c, rIn, rOut) {
    return x < c ? smooth(c - rIn, c, x) : 1 - smooth(c, c + rOut, x);
  }
  function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

  function rrect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ============================================================
  //  sizing
  // ============================================================
  let W = 0, H = 0, PAD = 18, dpr = 1;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = rect.width; H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    PAD = Math.max(14, Math.min(W, H) * 0.045);
  }

  // norm -> px
  const nx = n => PAD + n * (W - 2 * PAD);
  const ny = n => PAD + n * (H - 2 * PAD);
  const nw = n => n * (W - 2 * PAD);
  const nh = n => n * (H - 2 * PAD);

  // ============================================================
  //  scene time (driven by scroll, smoothed in RAF)
  // ============================================================
  const section = document.querySelector(".instrument");
  let tTarget = 0, tNow = 0;
  function readScroll() {
    if (!section) return;
    if (forcedStage !== null) { tTarget = forcedStage; rail && (rail.style.width = (forcedStage / 6 * 100) + "%"); return; }
    const travel = section.offsetHeight - window.innerHeight;
    if (travel <= 0) { tTarget = 0; return; }
    const p = clamp((window.scrollY - section.offsetTop) / travel, 0, 1);
    tTarget = p * 6;
    rail && (rail.style.width = (p * 100).toFixed(1) + "%");
  }

  // ---- settle: a soft backstop. Once the scroll has fully come to rest, ease to
  // the nearest phase so the instrument isn't parked mid-morph. Deliberately
  // unhurried (and secondary to the CSS proximity hint) so it reads as the page
  // settling under its own weight, not snapping. ----
  let snapTimer = null, snapping = false;
  function scheduleSnap() {
    if (snapping || frozen || !section) return;
    clearTimeout(snapTimer);
    snapTimer = setTimeout(settleToPhase, 340);
  }
  function settleToPhase() {
    if (snapping || !section) return;
    const travel = section.offsetHeight - window.innerHeight;
    if (travel <= 0) return;
    const p = (window.scrollY - section.offsetTop) / travel;
    if (p <= 0.004 || p >= 0.996) return;         // only settle inside the track
    const targetY = Math.round(section.offsetTop + (Math.round(p * 6) / 6) * travel);
    if (Math.abs(targetY - window.scrollY) < 2) return;
    snapping = true;
    window.scrollTo({ top: targetY, behavior: "smooth" });
    const t0 = performance.now();
    (function arrive() {
      if (Math.abs(window.scrollY - targetY) < 2 || performance.now() - t0 > 900) { snapping = false; return; }
      requestAnimationFrame(arrive);
    })();
  }

  // ---- in-page nav: a jump that crosses the tall instrument must not scrub
  // every phase on the way; teleport past it and snap the scene instead ----
  function jumpTo(hash) {
    if (!section) return false;
    const id = hash.slice(1);
    const el = id === "top" ? document.body : document.getElementById(id);
    if (!el) return false;
    // land the target below the sticky header (programmatic scrollTo ignores scroll-padding)
    const hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 0;
    const top = id === "top" ? 0 : Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - hh));
    if (Math.abs(top - window.scrollY) <= window.innerHeight * 1.5) return false; // short jump: keep CSS smooth
    clearTimeout(snapTimer); snapping = true;
    window.scrollTo({ top, behavior: "instant" });   // force a teleport; "auto" would obey CSS smooth and scrub
    history.pushState(null, "", hash);
    if (el !== document.body) { el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); }
    readScroll(); tNow = tTarget; kick();
    requestAnimationFrame(() => { snapping = false; });
    return true;
  }

  // ============================================================
  //  drawing
  // ============================================================
  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = GRID; ctx.lineWidth = 1;
    const step = 28;
    for (let x = PAD; x <= W - PAD + 1; x += step) { ctx.beginPath(); ctx.moveTo(x, PAD); ctx.lineTo(x, H - PAD); ctx.stroke(); }
    for (let y = PAD; y <= H - PAD + 1; y += step) { ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke(); }
    ctx.restore();
  }

  function drawPackets(t) {
    const a = Math.floor(clamp(t, 0, 6));
    const b = Math.min(a + 1, 6);
    let f = easeIO(clamp(t - a, 0, 1));
    if (a === 4) f = easeIO(clamp((t - 4) / 0.7, 0, 1)); // funnel into the codec stream, settle before the bars finish
    // dim the field as it funnels into the codec column, then clear it before the index
    const bodyAlpha = (1 - 0.9 * smooth(4.2, 4.72, t)) * (1 - smooth(5.15, 5.5, t));

    for (const p of pk) {
      const A = targetAt(a, p), B = targetAt(b, p);
      const x = lerp(A.x, B.x, f), y = lerp(A.y, B.y, f);
      const w = lerp(A.w, B.w, f), h = lerp(A.h, B.h, f);
      const [r, g, bl] = FLOW_RGB[p.flow];
      rrect(nx(x), ny(y), Math.max(nw(w), 2.5), Math.max(nh(h), 3), 2.5);
      ctx.fillStyle = `rgba(${r},${g},${bl},${bodyAlpha})`;
      ctx.fill();
    }

    // header companions: the left-column header ticks of the split stream. They
    // fade out in place as the field matrix forms — no travel, so predict reads
    // as the matrix collapsing to zeros, not packets flying across the frame.
    const hdrAlpha = smooth(1.55, 2.05, t) * (1 - smooth(2.4, 2.75, t));
    if (hdrAlpha > 0.01) {
      ctx.fillStyle = `rgba(168,177,198,${0.82 * hdrAlpha})`;
      for (const p of pk) {
        const L = layoutHeader(p);
        rrect(nx(L.x), ny(L.y), Math.max(nw(L.w), 2.5), Math.max(nh(L.h), 3), 2);
        ctx.fill();
      }
    }

    // ghost references where deduped payloads used to sit (stage ~4)
    const refA = bump(t, 4, 0.5, 0.9);
    if (refA > 0.01) {
      ctx.save();
      ctx.lineWidth = 1;
      for (const p of pk) {
        if (p.dupOf < 0) continue;
        const pos = layoutSplitPayload(p);
        rrect(nx(pos.x), ny(pos.y), Math.max(nw(pos.w), 2.5), Math.max(nh(pos.h), 3), 2.5);
        ctx.strokeStyle = `rgba(133,151,164,${0.4 * refA})`;
        ctx.setLineDash([2, 2]); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  // stage 3 — header field matrix: the prediction sweeps down the flow and each
  // packet's fields collapse to Δ = 0, except the rare miss kept as a difference.
  const FIELDS = ["seq", "ack", "id", "win", "ts"];
  const matRows = 8;
  const matVals = [], matMiss = [];
  for (let i = 0; i < matRows * FIELDS.length; i++) {
    matVals.push(("0" + Math.floor(rnd() * 255).toString(16)).slice(-2));
    matMiss.push(rnd() < 0.14);   // ~14% of fields don't predict cleanly → kept as a stored difference
  }
  function drawFieldMatrix(t) {
    const al = bump(t, 3, 0.7, 0.8);
    if (al <= 0.01) return;
    ctx.save();
    const x0 = nx(0.0), y0 = ny(0.05), gw = nw(0.33), gh = nh(0.66);
    const cw = gw / FIELDS.length, ch = gh / (matRows + 1);
    const fs = Math.max(9, Math.min(13, cw * 0.34));
    ctx.font = `500 ${fs}px "JetBrains Mono", monospace`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // field (column) headers
    ctx.globalAlpha = al;
    ctx.fillStyle = STAGE_INK2;
    for (let c = 0; c < FIELDS.length; c++) ctx.fillText(FIELDS[c], x0 + cw * (c + 0.5), y0 + ch * 0.5);
    // The prediction sweeps down the flow, packet by packet. Row 0 is the first
    // packet (stored as-is); each later row's fields collapse to Δ = 0 where the
    // prediction matched, leaving only the rare miss as a stored value.
    const sweep = smooth(2.6, 3.0, t) * matRows;
    for (let rr = 0; rr < matRows; rr++) {
      const resolved = rr === 0 ? 0 : clamp(sweep - (rr - 1), 0, 1);
      for (let c = 0; c < FIELDS.length; c++) {
        const idx = rr * FIELDS.length + c;
        const cx = x0 + cw * (c + 0.5), cy = y0 + ch * (rr + 1.5);
        if (rr === 0 || matMiss[idx]) {
          // baseline packet or a stored difference: the value stays
          ctx.globalAlpha = al * 0.82;
          ctx.fillStyle = "#EEF1F7";
          ctx.fillText(matVals[idx], cx, cy);
        } else {
          // matched: the raw value fades out, Δ = 0 fades in as the sweep arrives
          if (resolved < 1) { ctx.globalAlpha = al * (1 - resolved) * 0.82; ctx.fillStyle = "#EEF1F7"; ctx.fillText(matVals[idx], cx, cy); }
          if (resolved > 0) { ctx.globalAlpha = al * resolved; ctx.fillStyle = ACCENT; ctx.fillText("0", cx, cy); }
        }
      }
    }
    // caption
    ctx.globalAlpha = al;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = STAGE_INK2;
    ctx.fillText("each field predicted from the last packet", x0, y0 + gh + ch * 0.4);
    ctx.restore();
  }

  // stage 4 — store bracket + counts
  function drawStore(t) {
    const al = bump(t, 4, 0.55, 0.85);
    if (al <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = al;
    const x = nx(R_X0 + 0.005), y = ny(0.80), w = nw(R_W - 0.01), h = nh(0.165);
    ctx.strokeStyle = "rgba(147,172,242,0.5)"; ctx.lineWidth = 1.2;
    rrect(x, y, w, h, 0); ctx.stroke();
    ctx.font = `500 ${Math.max(10, W * 0.0135)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = "rgba(147,172,242,0.95)"; ctx.textAlign = "left";
    ctx.fillText("payload store · stored once", x + 6, y - 10);
    ctx.fillStyle = STAGE_INK2; ctx.textAlign = "right";
    ctx.fillText(`${dupCount} copies → ${storedChunks} chunks`, x + w - 4, y - 10);
    ctx.restore();
  }

  // stage 5 — the payoff: compressed size vs gzip / xz
  const BARS = [
    { name: "gzip -9",        ratio: 37.6, c: STAGE_INK2 },
    { name: "xz -9",          ratio: 84.1, c: "#9fb0bd" },
    { name: "pzip · archive", ratio: 313,  c: ACCENT }
  ];
  function drawResult(t) {
    const al = smooth(4.15, 4.85, t) * (1 - smooth(5.28, 5.55, t));
    if (al <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = al;
    const grow = easeIO(smooth(4.2, 4.9, t));
    const x0 = nx(0.14), top = ny(0.26), fullW = nw(0.78);
    const maxSize = 1 / BARS[0].ratio; // gzip = largest output
    const rowH = nh(0.62) / BARS.length;
    const fs = Math.max(11, W * 0.016);

    ctx.font = `600 ${fs * 1.05}px "Archivo", sans-serif`;
    ctx.textAlign = "left"; ctx.fillStyle = STAGE_INK;
    ctx.fillText("compressed size · honeypot tap, 300 MB", x0, top - nh(0.105));
    ctx.font = `500 ${fs * 0.8}px "JetBrains Mono", monospace`;
    ctx.fillStyle = STAGE_INK2;
    ctx.fillText("shorter bar = smaller file, higher ratio", x0, top - nh(0.06));

    for (let i = 0; i < BARS.length; i++) {
      const bar = BARS[i];
      const y = top + rowH * i + rowH * 0.18;
      const bh = rowH * 0.46;
      const len = (1 / bar.ratio) / maxSize * fullW * grow;
      // track
      rrect(x0, y, fullW, bh, 0);
      ctx.fillStyle = "rgba(147,172,242,0.08)"; ctx.fill();
      // bar
      rrect(x0, y, Math.max(len, 3), bh, 0);
      ctx.fillStyle = bar.c; ctx.fill();
      // label
      ctx.font = `500 ${fs}px "JetBrains Mono", monospace`;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = i === 2 ? ACCENT : STAGE_INK;
      ctx.fillText(bar.name, x0, y - bh * 0.55);
      ctx.textAlign = "left";
      ctx.fillStyle = i === 2 ? ACCENT : STAGE_INK2;
      ctx.fillText(bar.ratio + "×", x0 + Math.max(len, 3) + 8, y + bh / 2);
    }
    ctx.textBaseline = "alphabetic";
    ctx.restore();
  }

  // 5 -> 6 handoff: the pzip·archive bar flies down and widens into the
  // highlighted matching row, so the result becomes the search hit.
  function drawHandoff(t) {
    const a = smooth(5.28, 5.4, t) * (1 - smooth(5.66, 5.82, t));
    if (a <= 0.01) return;
    const p = easeIO(smooth(5.3, 5.72, t));
    // start: the pzip·archive bar as drawResult lays it out
    const rT = ny(0.26), rFullW = nw(0.78), rX0 = nx(0.14);
    const rRowH = nh(0.62) / 3;
    const sx = rX0, sy = rT + rRowH * 2 + rRowH * 0.18, sh = rRowH * 0.46;
    const slen = Math.max((37.6 / 313) * rFullW, 3);
    // end: the highlighted hit row as drawIndex lays it out
    const iLeft = nx(0.05), iHeadY = ny(0.13) + nh(0.13), iRowH = nh(0.088);
    const hy = iHeadY + iRowH * (hitIdx + 1);   // land on whichever flow is `hit`
    const ex = iLeft - 9, ey = hy - iRowH * 0.66, ew = nx(0.955) - (iLeft - 9), eh = iRowH * 0.92;
    rrect(lerp(sx, ex, p), lerp(sy, ey, p), lerp(slen, ew, p), lerp(sh, eh, p), 0);
    // lands on the searched host — the one observed in the wild — so it arrives ochre
    ctx.fillStyle = `rgba(240,166,92,${0.5 * a})`;
    ctx.fill();
  }

  // stage 6 — the flow index stays in the archive, so you can search it.
  // Rows are the FLOWS list itself; the query targets whichever flow is `hit`.
  const hitIdx = Math.max(0, FLOWS.findIndex(f => f.hit));
  const hitFlow = FLOWS[hitIdx];
  function drawIndex(t) {
    const al = smooth(5.5, 5.9, t);
    if (al <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = al;
    const left = nx(0.05), right = nx(0.97), top = ny(0.13);
    const fs = Math.max(10, Math.min(13.5, (right - left) * 0.031));
    ctx.textBaseline = "alphabetic";

    // query line
    ctx.font = `500 ${fs}px "JetBrains Mono", monospace`;
    ctx.textAlign = "left";
    const q1 = "pzip search -f ";
    ctx.fillStyle = STAGE_INK2;
    ctx.fillText(q1, left, top);
    ctx.fillStyle = ACCENT;
    ctx.fillText(`"host ${hitFlow.name}"`, left + ctx.measureText(q1).width, top);

    // table
    const colX = [0.05, 0.47, 0.62, 0.82].map(nx);
    const headY = top + nh(0.13);
    const rowH = nh(0.088);
    ctx.font = `500 ${fs * 0.84}px "JetBrains Mono", monospace`;
    ctx.fillStyle = STAGE_INK2;
    ["flow", "proto", "packets", "bytes"].forEach((h, i) => ctx.fillText(h, colX[i], headY));

    ctx.font = `500 ${fs}px "JetBrains Mono", monospace`;
    for (let i = 0; i < FLOWS.length; i++) {
      const r = FLOWS[i], y = headY + rowH * (i + 1);
      if (r.hit) {
        // the match is the host observed in the wild → ochre, the lab's warning hue
        ctx.fillStyle = "rgba(240,166,92,0.16)";
        rrect(colX[0] - 9, y - rowH * 0.66, nx(0.955) - (colX[0] - 9), rowH * 0.92, 0);
        ctx.fill();
      }
      ctx.fillStyle = r.hit ? WILD : "#C8D0DE";
      ctx.fillText(r.name, colX[0], y);
      ctx.fillStyle = r.hit ? WILD : STAGE_INK2;
      ctx.fillText(r.proto, colX[1], y);
      ctx.fillText(r.pkts, colX[2], y);
      ctx.fillText(r.bytes, colX[3], y);
    }

    // note
    ctx.font = `500 ${fs * 0.84}px "JetBrains Mono", monospace`;
    ctx.fillStyle = STAGE_INK2;
    ctx.fillText("decided from the index, no packet data read",
      colX[0], headY + rowH * (FLOWS.length + 1) + nh(0.045));
    ctx.restore();
  }

  // ============================================================
  //  main loop
  // ============================================================
  // The loop only runs while the scope is on-screen, and only draws while
  // something is actually moving — so parked at a stage, or scrolled away to the
  // table, it costs nothing.
  let rafId = null, inView = true, dirty = true;
  function kick() { dirty = true; if (inView && rafId === null) rafId = requestAnimationFrame(frame); }

  function frame() {
    // lower follow factor = the morph carries a little weight, trailing the scroll
    // and easing into rest rather than tracking it 1:1 — a more organic motion.
    const k = frozen ? 1 : 0.14;
    tNow += (tTarget - tNow) * k;
    if (Math.abs(tTarget - tNow) < 0.0005) tNow = tTarget;
    const t = tNow;

    const settling = Math.abs(tTarget - tNow) > 0.0004;
    if (settling || dirty) {
      ctx.clearRect(0, 0, W, H);
      drawGrid();
      drawPackets(t);
      drawFieldMatrix(t);
      drawStore(t);
      drawResult(t);
      drawHandoff(t);
      drawIndex(t);
      updateChrome(t);
      dirty = false;
    }
    rafId = (inView && settling) ? requestAnimationFrame(frame) : null;
  }

  // ============================================================
  //  narrative beats + scope chrome
  // ============================================================
  const beats = Array.from(document.querySelectorAll(".beat"));
  const labelEl = document.querySelector("[data-scope-label]");
  const phaseEl = document.querySelector("[data-scope-phase]");
  const legendEl = document.querySelector("[data-legend]");
  const rail = document.querySelector("[data-rail]");

  // ---- step buttons: walk the story one stage at a time ----
  const navWrap = document.querySelector(".instrument__nav");
  const navPrev = document.querySelector("[data-nav-prev]");
  const navNext = document.querySelector("[data-nav-next]");
  function curPhase() {
    if (!section) return 0;
    const travel = section.offsetHeight - window.innerHeight;
    if (travel <= 0) return 0;
    return Math.round(clamp((window.scrollY - section.offsetTop) / travel, 0, 1) * 6);
  }
  function updateNav() {
    const c = curPhase();
    if (navPrev) navPrev.disabled = c <= 0;
    if (navNext) navNext.disabled = c >= 6;
  }
  function stepPhase(dir) {
    if (!section) return;
    const travel = section.offsetHeight - window.innerHeight;
    if (travel <= 0) return;
    const next = clamp(curPhase() + dir, 0, 6);
    const targetY = Math.round(section.offsetTop + (next / 6) * travel);
    clearTimeout(snapTimer); snapping = true;
    window.scrollTo({ top: targetY, behavior: reduce ? "auto" : "smooth" });
    const t0 = performance.now();
    (function arrive() {
      if (Math.abs(window.scrollY - targetY) < 2 || performance.now() - t0 > 900) { snapping = false; updateNav(); }
      else requestAnimationFrame(arrive);
    })();
    updateNav();
  }
  navPrev && navPrev.addEventListener("click", () => stepPhase(-1));
  navNext && navNext.addEventListener("click", () => stepPhase(1));

  const CHROME = [
    { label: "capture.pcap · raw stream", phase: "gzip / xz view" },
    { label: "grouped by flow",            phase: "01 · reorder" },
    { label: "headers │ payloads",         phase: "02 · separate" },
    { label: "header fields · predicted",  phase: "03 · predict" },
    { label: "payload store",              phase: "04 · deduplicate" },
    { label: "honeypot tap · 300 MB",      phase: "05 · compress" },
    { label: "flow index · in the archive", phase: "06 · search" }
  ];
  let lastBeat = -1;
  function updateChrome(t) {
    // bias the swap to ~60% through each morph, so the label/beat follows the
    // picture into the next stage instead of leading it at the midpoint
    const s = clamp(Math.floor(t + 0.4), 0, 6);
    if (s === lastBeat) return;
    lastBeat = s;
    beats.forEach(b => b.classList.toggle("is-active", +b.dataset.beat === s));
    if (labelEl) labelEl.textContent = CHROME[s].label;
    if (phaseEl) phaseEl.textContent = CHROME[s].phase;
    renderLegend(s);
  }
  function renderLegend(s) {
    if (!legendEl) return;
    let html = "";
    if (s <= 1) {
      html = FLOWS.map(f =>
        `<span><i style="background:${f.color}"></i>${f.name}</span>`).join("");
    } else if (s === 2) {
      html = `<span><i style="background:#9fb0bd"></i>headers</span><span><i style="background:${ACCENT}"></i>payloads</span>`;
    } else if (s === 3) {
      html = `<span><i style="background:${ACCENT}"></i>matched prediction</span><span><i style="background:#EEF1F7"></i>stored difference</span>`;
    } else if (s === 4) {
      html = `<span><i style="background:${ACCENT}"></i>unique chunk</span><span><i style="border:1px dashed #A8B1C6;background:transparent"></i>reference</span>`;
    } else if (s === 5) {
      html = `<span>same codecs, now reading structure, losslessly</span>`;
    } else {
      html = `<span><i style="background:${WILD}"></i>matches the filter — observed in the wild</span><span><i style="background:#2b3858"></i>ruled out by the index</span>`;
    }
    legendEl.innerHTML = html;
  }

  // ---- phase snap markers: a zero-size anchor at each phase boundary. With CSS
  // proximity snapping they give the scroll something to ease to rest on, without
  // forcing a fling to stop at each stage. Derived from the phase count, so adding
  // a stage is one edit. (The scene spans 6 morphs → 7 boundaries, 0..6.) ----
  function buildSnapMarkers() {
    if (!section || forcedStage !== null) return;
    const STAGES = 6;
    for (let n = 0; n <= STAGES; n++) {
      const m = document.createElement("div");
      m.className = "instrument__snap";
      m.setAttribute("aria-hidden", "true");
      // offset by the header height: scroll-padding-top shifts the snap rest up by
      // --header-h, so adding it back here keeps each phase resting at its exact
      // scene-time while still clearing the sticky header.
      m.style.top = `calc((100% - 100vh) * ${n} / ${STAGES} + var(--header-h))`;
      section.appendChild(m);
    }
  }

  // ============================================================
  //  boot
  // ============================================================
  // keep --header-h in step with the real sticky header, so scroll-padding, the
  // snap markers and anchor jumps all clear it at every width.
  const topbar = document.querySelector(".topbar");
  function measureHeader() {
    if (topbar) document.documentElement.style.setProperty("--header-h", topbar.offsetHeight + "px");
  }
  measureHeader();

  buildSnapMarkers();
  resize(); readScroll(); renderLegend(0); updateNav();
  window.addEventListener("scroll", () => { readScroll(); kick(); scheduleSnap(); updateNav(); }, { passive: true });
  window.addEventListener("resize", () => { measureHeader(); resize(); readScroll(); kick(); }, { passive: true });
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const hash = a.getAttribute("href");
    if (hash.length > 1 && jumpTo(hash)) e.preventDefault();
  });

  // pause the loop entirely when the scope scrolls out of view
  if (section && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      navWrap && navWrap.classList.toggle("is-shown", inView);
      if (inView) kick();
    }, { rootMargin: "160px" }).observe(section);
  }

  // canvas text does not reflow when a web font finishes loading — redraw once it does
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(kick);

  kick();
})();
