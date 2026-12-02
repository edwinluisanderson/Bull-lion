/* Antique silver fastener family — canvas drawing library.
   Palette matches v6.5 --tag-silver / name-tag-screw:
   #f6f1e6 → #d8d2c6 → #8f897e → #5c564e, warm-neutral brushed nickel.
   Light is from the upper-left (32% 28%), same as the shipped tag screws.
*/
export function createFasteners() {
  const HI = [246, 241, 230];
  const MID = [216, 210, 198];
  const SHADE = [143, 137, 126];
  const DARK = [92, 86, 78];
  const EDGE = [42, 36, 28];
  const SLOT = [28, 24, 20];
  const LIP = [255, 248, 236];

  function lerp(a, b, t) {
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return a + (b - a) * t;
  }
  function mix(c1, c2, t) {
    return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
  }
  function css(c, a) {
    if (a == null || a >= 1) return `rgb(${c[0]|0},${c[1]|0},${c[2]|0})`;
    return `rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
  }
  function shadeAt(t) {
    // 0 highlight … 1 dark rim
    if (t < 0.36) return mix(HI, MID, t / 0.36);
    if (t < 0.74) return mix(MID, SHADE, (t - 0.36) / 0.38);
    return mix(SHADE, DARK, (t - 0.74) / 0.26);
  }
  // Toward the light, in canvas space (y down). Upper-left.
  const LX = -0.55, LY = -0.72;
  const LLEN = Math.hypot(LX, LY);
  const LU = LX / LLEN, LV = LY / LLEN;

  function lambert(nx, ny) {
    const d = nx * LU + ny * LV;
    return 0.38 + 0.62 * Math.max(-0.15, d);
  }

  function brushFill(ctx, x, y, w, h, clip) {
    ctx.save();
    if (clip) {
      ctx.beginPath();
      clip();
      ctx.clip();
    }
    // Fine grain that stays subtle even when a close-up zooms the part 15–20×.
    const period = Math.max(0.06, Math.min(w, h) / 220);
    for (let i = 0; i < h; i += period) {
      const even = (Math.floor(i / period) % 2) === 0;
      ctx.fillStyle = even
        ? "rgba(255,250,240,0.07)"
        : "rgba(62,50,36,0.035)";
      ctx.fillRect(x, y + i, w, period);
    }
    ctx.restore();
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawSlot(ctx, cx, cy, length, width, angleDeg) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);
    const w = length;
    const h = Math.max(width, 0.55);
    const x = -w / 2;
    const y = -h / 2;
    const r = h * 0.45;
    // Recessed dark trough — not a raised silver bar.
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = "#161310";
    ctx.fill();
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.strokeStyle = "rgba(8,6,4,0.9)";
    ctx.lineWidth = Math.max(0.2, h * 0.12);
    ctx.stroke();
    // Hairline bright bevel along the lower lip only.
    ctx.beginPath();
    ctx.strokeStyle = "rgba(255,248,236,0.72)";
    ctx.lineWidth = Math.max(0.22, h * 0.16);
    ctx.lineCap = "round";
    ctx.moveTo(x + r * 0.6, y + h - Math.max(0.15, h * 0.08));
    ctx.lineTo(x + w - r * 0.6, y + h - Math.max(0.15, h * 0.08));
    ctx.stroke();
    // Dark upper lip (the shadowed wall of the cut).
    ctx.beginPath();
    ctx.strokeStyle = "rgba(8,6,4,0.95)";
    ctx.lineWidth = Math.max(0.2, h * 0.14);
    ctx.moveTo(x + r * 0.6, y + Math.max(0.12, h * 0.06));
    ctx.lineTo(x + w - r * 0.6, y + Math.max(0.12, h * 0.06));
    ctx.stroke();
    ctx.restore();
  }

  function washerPath(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }

  /** Flat washer, diameter `washerD`. Even silver disc — not a dark-edged dome. */
  function drawWasher(ctx, cx, cy, washerD) {
    const r = washerD / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.1, r * 0.98, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(20,12,6,0.4)";
    ctx.filter = `blur(${Math.max(0.4, r * 0.08)}px)`;
    ctx.fill();
    ctx.restore();

    washerPath(ctx, cx, cy, r);
    const g = ctx.createRadialGradient(
      cx - r * 0.22, cy - r * 0.25, r * 0.1,
      cx, cy, r
    );
    g.addColorStop(0, "#e8e2d6");
    g.addColorStop(0.55, "#d4cec2");
    g.addColorStop(0.88, "#b8b1a4");
    g.addColorStop(1, "#8a8378");
    ctx.fillStyle = g;
    ctx.fill();

    brushFill(ctx, cx - r, cy - r, r * 2, r * 2, () => {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    });

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(40,34,28,0.1)";
    ctx.lineWidth = Math.max(0.25, r * 0.025);
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * (0.42 + i * 0.16), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.2, -Math.PI * 0.95, Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255,250,240,0.75)";
    ctx.lineWidth = Math.max(0.45, r * 0.07);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.2, Math.PI * 0.15, Math.PI * 1.05);
    ctx.strokeStyle = "rgba(40,34,28,0.4)";
    ctx.lineWidth = Math.max(0.4, r * 0.06);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.2, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(50,44,36,0.55)";
    ctx.lineWidth = Math.max(0.3, r * 0.035);
    ctx.stroke();
  }

  /**
   * Shared chamfered hex body (facets + outer edge). Lighting stays world-aligned.
   * `hexD` is the circumscribed diameter (vertex to vertex).
   */
  function drawHexBody(ctx, cx, cy, hexD, rotationDeg) {
    const R = hexD / 2;
    const rot = (rotationDeg * Math.PI) / 180;
    const verts = [];
    for (let i = 0; i < 6; i++) {
      const a = rot + (i * Math.PI) / 3;
      verts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }
    const facetInner = R * 0.78;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(verts[0][0], verts[0][1] + R * 0.08);
    for (let i = 1; i < 6; i++) ctx.lineTo(verts[i][0], verts[i][1] + R * 0.08);
    ctx.closePath();
    ctx.fillStyle = "rgba(30,24,18,0.32)";
    ctx.filter = `blur(${Math.max(0.3, R * 0.06)}px)`;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(verts[0][0], verts[0][1]);
    for (let i = 1; i < 6; i++) ctx.lineTo(verts[i][0], verts[i][1]);
    ctx.closePath();
    ctx.fillStyle = css(SHADE);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const a0 = rot + (i * Math.PI) / 3;
      const a1 = rot + ((i + 1) * Math.PI) / 3;
      const mid = (a0 + a1) / 2;
      const lit = Math.max(0.12, Math.min(0.98, 0.22 + 0.85 * (Math.cos(mid) * LU + Math.sin(mid) * LV)));
      const col = shadeAt(1 - lit);
      ctx.beginPath();
      ctx.moveTo(verts[i][0], verts[i][1]);
      ctx.lineTo(verts[(i + 1) % 6][0], verts[(i + 1) % 6][1]);
      ctx.arc(cx, cy, facetInner, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = css(col);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(verts[i][0], verts[i][1]);
      ctx.lineTo(cx + Math.cos(a0) * facetInner, cy + Math.sin(a0) * facetInner);
      ctx.strokeStyle = lit > 0.62 ? "rgba(255,250,240,0.4)" : "rgba(30,24,18,0.4)";
      ctx.lineWidth = Math.max(0.28, R * 0.03);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(verts[0][0], verts[0][1]);
    for (let i = 1; i < 6; i++) ctx.lineTo(verts[i][0], verts[i][1]);
    ctx.closePath();
    ctx.strokeStyle = "rgba(36,30,24,0.85)";
    ctx.lineWidth = Math.max(0.4, R * 0.05);
    ctx.lineJoin = "miter";
    ctx.stroke();

    return { R, rot, verts, facetInner };
  }

  function drawFlatMetalFace(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const fg = ctx.createLinearGradient(
      cx - r, cy - r, cx + r * 0.35, cy + r * 0.55
    );
    fg.addColorStop(0, "#ece6da");
    fg.addColorStop(0.45, "#d8d2c6");
    fg.addColorStop(1, "#b8b1a5");
    ctx.fillStyle = fg;
    ctx.fill();
    brushFill(ctx, cx - r, cy - r, r * 2, r * 2, () => {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    });
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.15, -Math.PI * 0.95, Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255,250,240,0.5)";
    ctx.lineWidth = Math.max(0.3, r * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(40,34,28,0.4)";
    ctx.lineWidth = Math.max(0.22, r * 0.03);
    ctx.stroke();
  }

  function drawEdgeChamfer(ctx, cx, cy, rInner, rOuter) {
    // Subtle dip between a wide flat top and the outer edge.
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
    const g = ctx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
    g.addColorStop(0, "#c8c2b6");
    g.addColorStop(0.28, "#8a8378");
    g.addColorStop(0.62, "#b4ada1");
    g.addColorStop(1, "#d4cec2");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, rInner + 0.1, -Math.PI * 0.95, Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255,250,240,0.55)";
    ctx.lineWidth = Math.max(0.25, (rOuter - rInner) * 0.22);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, (rInner + rOuter) / 2, Math.PI * 0.15, Math.PI * 1.05);
    ctx.strokeStyle = "rgba(40,34,28,0.4)";
    ctx.lineWidth = Math.max(0.22, (rOuter - rInner) * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(40,34,28,0.35)";
    ctx.lineWidth = Math.max(0.2, rOuter * 0.02);
    ctx.stroke();
  }

  /**
   * Hex nut: chamfered hex with a circular inner bevel and a round
   * chamfered bolt stud visible in the middle.
   */
  function drawHexNutHead(ctx, cx, cy, hexD, rotationDeg) {
    const { R, facetInner } = drawHexBody(ctx, cx, cy, hexD, rotationDeg);
    const bevelOuter = R * 0.56;
    const holeR = R * 0.42;
    const studR = R * 0.39;
    const studChamfer = R * 0.27;

    ctx.beginPath();
    ctx.arc(cx, cy, facetInner, 0, Math.PI * 2);
    ctx.arc(cx, cy, bevelOuter, 0, Math.PI * 2, true);
    const ring = ctx.createLinearGradient(
      cx - facetInner, cy - facetInner, cx + facetInner * 0.4, cy + facetInner * 0.6
    );
    ring.addColorStop(0, "#e8e2d6");
    ring.addColorStop(0.45, "#d8d2c6");
    ring.addColorStop(1, "#c2bbb0");
    ctx.fillStyle = ring;
    ctx.fill();
    brushFill(ctx, cx - facetInner, cy - facetInner, facetInner * 2, facetInner * 2, () => {
      ctx.arc(cx, cy, facetInner, 0, Math.PI * 2);
      ctx.arc(cx, cy, bevelOuter, 0, Math.PI * 2, true);
    });

    ctx.beginPath();
    ctx.arc(cx, cy, facetInner, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(40,34,28,0.4)";
    ctx.lineWidth = Math.max(0.25, R * 0.025);
    ctx.stroke();

    const bev = ctx.createRadialGradient(cx, cy, holeR, cx, cy, bevelOuter);
    bev.addColorStop(0, "#5c564e");
    bev.addColorStop(0.35, "#8f897e");
    bev.addColorStop(0.7, "#c4beb2");
    bev.addColorStop(1, "#d8d2c6");
    ctx.beginPath();
    ctx.arc(cx, cy, bevelOuter, 0, Math.PI * 2);
    ctx.arc(cx, cy, holeR, 0, Math.PI * 2, true);
    ctx.fillStyle = bev;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, bevelOuter - 0.15, -Math.PI * 0.95, Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255,250,240,0.55)";
    ctx.lineWidth = Math.max(0.25, R * 0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, (bevelOuter + holeR) / 2, Math.PI * 0.15, Math.PI * 1.05);
    ctx.strokeStyle = "rgba(40,34,28,0.4)";
    ctx.lineWidth = Math.max(0.25, R * 0.03);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(22,18,14,0.85)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, studR, 0, Math.PI * 2);
    const studWall = ctx.createRadialGradient(cx, cy, studChamfer, cx, cy, studR);
    studWall.addColorStop(0, "#d8d2c6");
    studWall.addColorStop(0.55, "#b8b1a5");
    studWall.addColorStop(1, "#7a746a");
    ctx.fillStyle = studWall;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, studChamfer, 0, Math.PI * 2);
    const studTop = ctx.createLinearGradient(
      cx - studChamfer, cy - studChamfer, cx + studChamfer * 0.35, cy + studChamfer * 0.55
    );
    studTop.addColorStop(0, "#eee8dc");
    studTop.addColorStop(0.5, "#d8d2c6");
    studTop.addColorStop(1, "#c4beb2");
    ctx.fillStyle = studTop;
    ctx.fill();
    brushFill(ctx, cx - studChamfer, cy - studChamfer, studChamfer * 2, studChamfer * 2, () => {
      ctx.arc(cx, cy, studChamfer, 0, Math.PI * 2);
    });
    ctx.beginPath();
    ctx.ellipse(
      cx - studChamfer * 0.2, cy - studChamfer * 0.26,
      studChamfer * 0.28, studChamfer * 0.16, -0.5, 0, Math.PI * 2
    );
    ctx.fillStyle = "rgba(255,252,246,0.18)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, studR, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(36,30,24,0.7)";
    ctx.lineWidth = Math.max(0.28, R * 0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, studChamfer, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(40,34,28,0.4)";
    ctx.lineWidth = Math.max(0.22, R * 0.022);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, studChamfer - 0.2, -Math.PI * 0.9, Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255,250,240,0.4)";
    ctx.lineWidth = Math.max(0.2, R * 0.02);
    ctx.stroke();
  }

  /**
   * Flat-top hex bolt head: same chamfered outer hex and no stud or hole.
   * A circular chamfer/dip sits just inside the hex edges, then a clean flat top.
   */
  function drawHexBoltHead(ctx, cx, cy, hexD, rotationDeg) {
    const { R, facetInner } = drawHexBody(ctx, cx, cy, hexD, rotationDeg);
    const rFlat = R * 0.64;
    drawEdgeChamfer(ctx, cx, cy, rFlat, facetInner);
    drawFlatMetalFace(ctx, cx, cy, rFlat);
  }

  function drawHexNut(ctx, cx, cy, washerD, hexD, rotationDeg) {
    drawWasher(ctx, cx, cy, washerD);
    drawHexNutHead(ctx, cx, cy, hexD, rotationDeg);
  }

  function drawHexBolt(ctx, cx, cy, washerD, hexD, rotationDeg) {
    drawWasher(ctx, cx, cy, washerD);
    drawHexBoltHead(ctx, cx, cy, hexD, rotationDeg);
  }

  // Alias kept so older call sites still paint the nut head.
  function drawHexHead(ctx, cx, cy, hexD, rotationDeg) {
    drawHexNutHead(ctx, cx, cy, hexD, rotationDeg);
  }

  const GASKET = {
    charcoal: {
      hi: [92, 96, 100],
      mid: [58, 60, 62],
      body: [36, 38, 40],
      rim: [20, 22, 24],
      inner: [110, 114, 118],
    },
    redbrown: {
      hi: [154, 86, 74],
      mid: [122, 52, 42],
      body: [84, 34, 28],
      rim: [52, 20, 16],
      inner: [176, 104, 90],
    },
  };

  /**
   * Satin rubber/fiber gasket that sits on the glass (not a black hole).
   * style: "charcoal" | "redbrown"
   */
  function drawRubberGasket(ctx, cx, cy, gasketR, headR, style) {
    const pal = GASKET[style] || GASKET.charcoal;
    const ring = Math.max(0.4, gasketR - headR);

    // Soft drop shadow onto the glass, slightly down-right.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx + gasketR * 0.04, cy + gasketR * 0.1, gasketR * 0.98, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(20,12,8,0.32)";
    ctx.filter = `blur(${Math.max(0.35, gasketR * 0.1)}px)`;
    ctx.fill();
    ctx.restore();

    // Body of the gasket (full disc; the head covers the center).
    const g = ctx.createRadialGradient(
      cx - gasketR * 0.35, cy - gasketR * 0.42, gasketR * 0.05,
      cx, cy, gasketR
    );
    g.addColorStop(0, css(pal.hi));
    g.addColorStop(0.28, css(pal.mid));
    g.addColorStop(0.72, css(pal.body));
    g.addColorStop(1, css(pal.rim));
    ctx.beginPath();
    ctx.arc(cx, cy, gasketR, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Clip to the visible annulus and add satin sheen + fine grain.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, gasketR, 0, Math.PI * 2);
    ctx.arc(cx, cy, headR, 0, Math.PI * 2, true);
    ctx.clip();

    ctx.beginPath();
    ctx.ellipse(
      cx - gasketR * 0.22, cy - gasketR * 0.32,
      gasketR * 0.55, gasketR * 0.28, -0.55, 0, Math.PI * 2
    );
    ctx.fillStyle = css(pal.hi, 0.38);
    ctx.fill();

    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 28; i++) {
      const a = (i * 19.7) % (Math.PI * 2);
      const rr = headR + ring * ((i * 11) % 10) / 10;
      ctx.fillStyle = i % 2 ? css(pal.rim) : css(pal.hi);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * rr * 0.12, cy + Math.sin(a) * rr * 0.12, ring * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Inner ridge where rubber meets the metal head.
    ctx.beginPath();
    ctx.arc(cx, cy, headR + ring * 0.18, 0, Math.PI * 2);
    ctx.strokeStyle = css(pal.inner, 0.45);
    ctx.lineWidth = Math.max(0.25, ring * 0.22);
    ctx.stroke();

    // Crisp darker outer rim, plus a faint lit lip at the upper-left.
    ctx.beginPath();
    ctx.arc(cx, cy, gasketR - 0.15, 0, Math.PI * 2);
    ctx.strokeStyle = css(pal.rim, 0.95);
    ctx.lineWidth = Math.max(0.35, gasketR * 0.055);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, gasketR - 0.25, -Math.PI * 0.95, Math.PI * 0.08);
    ctx.strokeStyle = css(pal.hi, 0.4);
    ctx.lineWidth = Math.max(0.2, gasketR * 0.03);
    ctx.stroke();
  }

  function drawKnurl(ctx, cx, cy, rInner, rOuter, teeth) {
    // Heavy, chunky, gear-like teeth that still read at 12px / 3x phone size.
    const step = (Math.PI * 2) / teeth;
    const grooveFrac = 0.32;
    const groove = step * grooveFrac;
    const rRoot = rInner;
    const rTip = rOuter;

    // Dark root ring (the grooves)
    ctx.beginPath();
    ctx.arc(cx, cy, rTip, 0, Math.PI * 2);
    ctx.arc(cx, cy, rRoot, 0, Math.PI * 2, true);
    ctx.fillStyle = "#3a342c";
    ctx.fill();

    for (let i = 0; i < teeth; i++) {
      const a0 = i * step + groove / 2;
      const a1 = (i + 1) * step - groove / 2;
      const mid = (a0 + a1) / 2;
      const lit = lambert(Math.cos(mid), Math.sin(mid));
      const col = shadeAt(1 - lit * 0.95);
      // Trapezoidal gear tooth: slightly narrower at the tip
      const inset = (a1 - a0) * 0.08;
      ctx.beginPath();
      ctx.arc(cx, cy, rTip, a0 + inset, a1 - inset);
      ctx.lineTo(cx + Math.cos(a1) * rRoot, cy + Math.sin(a1) * rRoot);
      ctx.arc(cx, cy, rRoot, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = css(col);
      ctx.fill();
      // Light / dark flanks
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rRoot, cy + Math.sin(a0) * rRoot);
      ctx.lineTo(cx + Math.cos(a0 + inset) * rTip, cy + Math.sin(a0 + inset) * rTip);
      ctx.strokeStyle = lit > 0.55 ? "rgba(255,250,240,0.45)" : "rgba(30,24,18,0.55)";
      ctx.lineWidth = Math.max(0.28, (rTip - rRoot) * 0.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a1) * rRoot, cy + Math.sin(a1) * rRoot);
      ctx.lineTo(cx + Math.cos(a1 - inset) * rTip, cy + Math.sin(a1 - inset) * rTip);
      ctx.strokeStyle = "rgba(30,24,18,0.5)";
      ctx.lineWidth = Math.max(0.25, (rTip - rRoot) * 0.08);
      ctx.stroke();
      // Tooth tip highlight
      ctx.beginPath();
      ctx.arc(cx, cy, rTip - 0.12, a0 + inset, a1 - inset);
      ctx.strokeStyle = lit > 0.6 ? "rgba(255,250,240,0.5)" : "rgba(40,34,28,0.45)";
      ctx.lineWidth = Math.max(0.25, (rTip - rRoot) * 0.1);
      ctx.stroke();
    }

    // Chamfered inner rim where the teeth meet the flat face
    ctx.beginPath();
    ctx.arc(cx, cy, rRoot, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(36,30,24,0.55)";
    ctx.lineWidth = Math.max(0.3, rRoot * 0.04);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rRoot + (rTip - rRoot) * 0.08, -Math.PI * 0.9, Math.PI * 0.12);
    ctx.strokeStyle = "rgba(255,250,240,0.28)";
    ctx.lineWidth = Math.max(0.2, rRoot * 0.03);
    ctx.stroke();
  }

  /**
   * Knurled thumbscrew with a satin rubber gasket and no slot.
   * Wide clean flat face (~80% of the head), a short chamfer/dip near
   * the edge, and shallow gear-like knurl teeth hugging only the outer rim.
   * `gasketStyle` is "charcoal" or "redbrown". `knurlAngleDeg` rotates the teeth only.
   */
  function drawThumbscrew(ctx, cx, cy, gasketD, headD, knurlAngleDeg, teeth, gasketStyle) {
    const gR = gasketD / 2;
    const hR = headD / 2;
    const nTeeth = teeth || 12;
    drawRubberGasket(ctx, cx, cy, gR, hR, gasketStyle || "charcoal");

    const rFace = hR * 0.80;
    const rKnurlRoot = hR * 0.90;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(((knurlAngleDeg || 0) * Math.PI) / 180);
    drawKnurl(ctx, 0, 0, rKnurlRoot, hR, nTeeth);
    ctx.restore();
    drawEdgeChamfer(ctx, cx, cy, rFace, rKnurlRoot);
    drawFlatMetalFace(ctx, cx, cy, rFace);
  }

  /**
   * Higher-dome slotted round-head screw seated on a slim matching washer.
   * `washerD` is the washer diameter; the peek is (washerD - diameter) / 2
   * (about 1–1.5px on the inner plates). Slot is ~72% of the head diameter
   * and stops short of the dome limb.
   */
  function drawRoundHead(ctx, cx, cy, diameter, slotAngleDeg, washerD) {
    const r = diameter / 2;
    const wD = washerD || (diameter + 2.5);
    drawWasher(ctx, cx, cy, wD);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.1, r * 0.96, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(20,12,6,0.38)";
    ctx.filter = `blur(${Math.max(0.25, r * 0.08)}px)`;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(
      cx - r * 0.34, cy - r * 0.42, r * 0.04,
      cx + r * 0.08, cy + r * 0.1, r
    );
    g.addColorStop(0, "#fffaf0");
    g.addColorStop(0.12, "#f0ebe0");
    g.addColorStop(0.38, "#d8d2c6");
    g.addColorStop(0.68, "#9a9388");
    g.addColorStop(0.88, "#6a645a");
    g.addColorStop(1, "#3e3830");
    ctx.fillStyle = g;
    ctx.fill();
    brushFill(ctx, cx - r, cy - r, r * 2, r * 2, () => {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    });

    ctx.beginPath();
    ctx.ellipse(cx - r * 0.28, cy - r * 0.36, r * 0.26, r * 0.16, -0.55, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,252,246,0.55)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.15, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(30,24,18,0.7)";
    ctx.lineWidth = Math.max(0.45, r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.9, -Math.PI * 1.1, -Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255,250,240,0.35)";
    ctx.lineWidth = Math.max(0.25, r * 0.045);
    ctx.stroke();

    const slotLen = diameter * 0.72;
    const slotW = Math.max(0.6, diameter * 0.125);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
    ctx.clip();
    drawSlot(ctx, cx, cy, slotLen, slotW, slotAngleDeg);
    ctx.restore();
  }

  function drawTruss(ctx, cx, cy, diameter, slotAngleDeg, washerD) {
    drawRoundHead(ctx, cx, cy, diameter, slotAngleDeg, washerD);
  }

  /**
   * Warm machined-brass domed rivet, sized for the reel-window ring.
   * No slot, no washer. Lighting stays upper-left.
   */
  function brassPalette(tone) {
    const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    const mul = (a, k) => a.map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
    const css = (a) => `rgb(${a[0]}, ${a[1]}, ${a[2]})`;
    if (!tone) {
      return { hi: "#fff6dc", light: "#f3e2ad", mid: "#c4963e", shade: "#8a6428", edge: "#5c4316", dark: "#3a2710" };
    }
    // Keep the dome warmer / richer than the band it sits in so it never reads grey.
    const c = [tone[0], Math.round(tone[1] * 0.95), Math.round(tone[2] * 0.72)];
    return {
      hi: css(mix(c, [255, 246, 220], 0.82)),
      light: css(mix(mul(c, 1.12), [243, 226, 173], 0.5)),
      mid: css(mul(c, 1.04)),
      shade: css(mul(c, 0.66)),
      edge: css(mul(c, 0.42)),
      dark: css(mul(c, 0.24)),
    };
  }

  function drawBrassRivet(ctx, cx, cy, diameter, tone) {
    const P = brassPalette(tone);
    const r = diameter / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.12, r * 0.96, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(40, 18, 4, 0.42)";
    ctx.filter = `blur(${Math.max(0.25, r * 0.1)}px)`;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(
      cx - r * 0.34, cy - r * 0.42, r * 0.05,
      cx + r * 0.06, cy + r * 0.1, r
    );
    g.addColorStop(0, P.hi);
    g.addColorStop(0.14, P.light);
    g.addColorStop(0.4, P.mid);
    g.addColorStop(0.7, P.shade);
    g.addColorStop(0.88, P.edge);
    g.addColorStop(1, P.dark);
    ctx.fillStyle = g;
    ctx.fill();

    // Fine warm grain
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const period = Math.max(0.08, r / 40);
    for (let i = 0; i < r * 2; i += period) {
      ctx.fillStyle = (Math.floor(i / period) % 2) === 0
        ? "rgba(255, 236, 190, 0.08)"
        : "rgba(60, 30, 6, 0.05)";
      ctx.fillRect(cx - r, cy - r + i, r * 2, period);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(cx - r * 0.28, cy - r * 0.36, r * 0.26, r * 0.16, -0.55, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 246, 220, 0.55)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.12, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(40, 22, 6, 0.7)";
    ctx.lineWidth = Math.max(0.35, r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.88, -Math.PI * 1.1, -Math.PI * 0.15);
    ctx.strokeStyle = "rgba(255, 246, 220, 0.4)";
    ctx.lineWidth = Math.max(0.2, r * 0.045);
    ctx.stroke();
  }

  /**
   * Existing v6.5 4px flush countersunk slotted flathead (name tags).
   * Slot is edge-to-edge. Kept for family comparison.
   */
  function drawFlathead(ctx, cx, cy, diameter, slotAngleDeg) {
    const r = diameter / 2;
    // Flush countersunk: nearly flat face, dark sink ring, not a dome.
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r * 0.3, cy + r * 0.5);
    g.addColorStop(0, "#e8e2d6");
    g.addColorStop(0.5, "#d8d2c6");
    g.addColorStop(1, "#b8b2a6");
    ctx.fillStyle = g;
    ctx.fill();
    brushFill(ctx, cx - r, cy - r, r * 2, r * 2, () => {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    });
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(42,36,28,0.65)";
    ctx.lineWidth = Math.max(0.08, r * 0.07);
    ctx.stroke();

    const slotW = Math.max(0.55, diameter * 0.2);
    drawSlot(ctx, cx, cy, diameter * 0.98, slotW, slotAngleDeg);
  }

  /**
   * Paint a fastener into a transparent canvas and return a PNG data URL.
   * `cssBox` is the element size in CSS px (includes any padding for shadows).
   * `scale` is device pixels per CSS pixel.
   */
  function sprite(kind, opts, cssBox, scale) {
    const s = scale || 8;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(cssBox * s);
    canvas.height = Math.ceil(cssBox * s);
    const ctx = canvas.getContext("2d");
    ctx.scale(s, s);
    ctx.translate(cssBox / 2, cssBox / 2);
    paint(ctx, kind, opts);
    return canvas.toDataURL("image/png");
  }

  function paint(ctx, kind, opts) {
    const o = opts || {};
    if (kind === "hex" || kind === "hexNut") {
      drawHexNut(ctx, 0, 0, o.washerD, o.hexD, o.angle || 0);
    } else if (kind === "hexBolt") {
      drawHexBolt(ctx, 0, 0, o.washerD, o.hexD, o.angle || 0);
    } else if (kind === "thumb") {
      drawThumbscrew(ctx, 0, 0, o.gasketD, o.headD, o.angle || 0, o.teeth, o.gasket);
    } else if (kind === "truss" || kind === "round") {
      drawRoundHead(ctx, 0, 0, o.diameter, o.angle || 0, o.washerD);
    } else if (kind === "brass") {
      drawBrassRivet(ctx, 0, 0, o.diameter, o.tone);
    } else if (kind === "flat") {
      drawFlathead(ctx, 0, 0, o.diameter, o.angle || 0);
    }
  }

  return {
    HI, MID, SHADE, DARK,
    drawHexNut,
    drawHexBolt,
    drawHexNutHead,
    drawHexBoltHead,
    drawThumbscrew,
    drawRoundHead,
    drawBrassRivet,
    drawTruss,
    drawFlathead,
    drawWasher,
    drawHexHead,
    sprite,
    paint,
  };
}

export const Fasteners = createFasteners();
export const paint = Fasteners.paint;
export const sprite = Fasteners.sprite;
