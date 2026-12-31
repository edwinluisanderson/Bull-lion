"use client";

import { useEffect, useRef } from "react";

import type { ReelSpinFrame } from "@/lib/gauge-spin";
import { SPHERE_CLEAR, dynoLevel, dynoReach } from "@/lib/furnace";

const LABELS = ["Metal", "Weight", "Stack"] as const;

function TubeCanvas({
  level,
  label,
}: {
  level: number;
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelRef = useRef(level);
  const labelRef = useRef(label);
  const boltRef = useRef<{ tick: number; reach: number; bolts: Bolt[] }>({ tick: -1, reach: -1, bolts: [] });

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    labelRef.current = label;
  }, [label]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let alive = true;
    const draw = (now: number) => {
      if (!alive) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight || rect.width < 1) {
        frame = 0;
        return;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = rect.width;
      const H = rect.height;
      ctx.clearRect(0, 0, W, H);

      const cap = Math.max(6, H * 0.38);
      const boreTop = H * 0.22;
      const boreBot = H * 0.78;
      const cy = (boreTop + boreBot) / 2;
      const boreH = boreBot - boreTop;
      const clear = Math.max(0.8, boreH * (SPHERE_CLEAR / 24));
      const sphereR = Math.min(3.1, Math.max(2.4, boreH / 2 - clear));

      ctx.fillStyle = "#120e0a";
      roundRect(ctx, cap * 0.42, boreTop - 1.5, W - cap * 0.84, boreH + 3, 2);
      ctx.fill();
      const glass = ctx.createLinearGradient(0, boreTop, 0, boreBot);
      glass.addColorStop(0, "rgba(214, 210, 200, 0.42)");
      glass.addColorStop(0.12, "rgba(70, 62, 52, 0.35)");
      glass.addColorStop(0.48, "rgba(8, 7, 6, 0.82)");
      glass.addColorStop(0.88, "rgba(18, 14, 10, 0.55)");
      glass.addColorStop(1, "rgba(0, 0, 0, 0.85)");
      ctx.fillStyle = glass;
      roundRect(ctx, cap * 0.42, boreTop - 1.5, W - cap * 0.84, boreH + 3, 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cap * 0.7, boreTop + 0.4);
      ctx.lineTo(W - cap * 0.7, boreTop + 0.4);
      ctx.stroke();

      const live = levelRef.current;
      const reach = dynoReach(live);
      const cx = W / 2;
      if (live > 0.01) {
        const half = ((W - cap * 1.1) / 2) * reach;
        const tick = Math.floor(now / 42);
        const salt = labelSalt(labelRef.current) + Math.round(W);
        if (boltRef.current.tick !== tick || Math.abs(boltRef.current.reach - reach) > 0.03) {
          boltRef.current = { tick, reach, bolts: forgeBolts(cx, cy, sphereR, half, boreTop, boreBot, live, tick + salt) };
        }
        const flicker = 0.55 + 0.45 * hash01(tick * 17 + salt);
        ctx.save();
        ctx.beginPath();
        ctx.rect(cap * 0.4, boreTop, W - cap * 0.8, boreBot - boreTop);
        ctx.clip();
        const glow = ctx.createRadialGradient(cx, cy, 0.6, cx, cy, Math.max(8, half * 0.92));
        glow.addColorStop(0, `rgba(255, 176, 64, ${(0.42 + live * 0.18) * flicker})`);
        glow.addColorStop(0.55, `rgba(255, 118, 24, ${(0.16 + live * 0.1) * flicker})`);
        glow.addColorStop(1, "rgba(255, 90, 10, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(cx - half - 4, boreTop, half * 2 + 8, boreBot - boreTop);
        for (const bolt of boltRef.current.bolts) {
          const boltFlicker = flicker * (0.72 + 0.28 * hash01(tick * 13 + bolt.pts[0]!.x));
          strokeBolt(ctx, bolt.pts, bolt.strength * boltFlicker, bolt.width);
          if (bolt.kiss) {
            ctx.fillStyle = `rgba(255, 150, 40, ${0.78 * bolt.strength * boltFlicker})`;
            ctx.beginPath();
            ctx.ellipse(bolt.kiss.x, bolt.kiss.y, 2.6, 1.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(255, 236, 180, ${0.95 * bolt.strength * boltFlicker})`;
            ctx.beginPath();
            ctx.ellipse(bolt.kiss.x, bolt.kiss.y, 1.25, 0.58, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      if (live > 0.01) {
        const halo = ctx.createRadialGradient(cx, cy, sphereR * 0.7, cx, cy, sphereR * 2.1);
        halo.addColorStop(0, "rgba(255, 150, 40, 0.55)");
        halo.addColorStop(1, "rgba(255, 120, 20, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, sphereR * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      const sphere = ctx.createRadialGradient(cx - sphereR * 0.32, cy - sphereR * 0.36, sphereR * 0.06, cx, cy, sphereR);
      if (live > 0.01) {
        sphere.addColorStop(0, "#fff6d2");
        sphere.addColorStop(0.32, "#ffd978");
        sphere.addColorStop(0.68, "#ff9a32");
        sphere.addColorStop(1, "#d45a10");
      } else {
        sphere.addColorStop(0, "#d8d2c6");
        sphere.addColorStop(0.28, "#8e887c");
        sphere.addColorStop(0.7, "#3e3a34");
        sphere.addColorStop(1, "#161310");
      }
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
      ctx.fillStyle = sphere;
      ctx.fill();

      drawCap(ctx, cap * 0.55, H, true);
      drawCap(ctx, W - cap * 0.55, H, false);
      frame = window.requestAnimationFrame(draw);
    };
    const kick = () => {
      if (!alive || frame) return;
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    const observer = new IntersectionObserver(kick);
    observer.observe(canvas);
    window.addEventListener("scroll", kick, { passive: true });
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener("scroll", kick);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="tesla-tube" data-dyno={label.toLowerCase()} data-dyno-level={level.toFixed(3)} data-dyno-reach={dynoReach(level).toFixed(3)}>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}

type Bolt = { pts: { x: number; y: number }[]; strength: number; width: number; kiss: { x: number; y: number } | null };

function labelSalt(label: string): number {
  let n = 17;
  for (let i = 0; i < label.length; i++) n = n * 33 + label.charCodeAt(i);
  return n;
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function forgeBolts(
  cx: number,
  cy: number,
  sphereR: number,
  half: number,
  boreTop: number,
  boreBot: number,
  live: number,
  tick: number,
): Bolt[] {
  const bolts: Bolt[] = [];
  const mains = live < 0.4 ? 2 : 3;
  const branches = live < 0.4 ? 1 : live < 0.8 ? 1 : 2;
  const bore = boreBot - boreTop;
  const amp = bore * (live < 0.4 ? 0.16 : live < 0.8 ? 0.2 : 0.24);
  const waves = live < 0.4 ? 1.6 : live < 0.8 ? 2 : 2.6;
  const strength = live < 0.4 ? 0.85 : live < 0.8 ? 0.95 : 1;
  let salt = tick * 19 + Math.round(half * 10);
  const rnd = () => {
    salt += 1;
    return hash01(salt);
  };
  for (const dir of [-1, 1] as const) {
    for (let i = 0; i < mains; i++) {
      const fan = -0.55 + (1.1 * i) / (mains - 1);
      const startX = cx + dir * sphereR * 0.75;
      const startY = cy + fan * sphereR * 0.5;
      const length = Math.max(3, half * (Math.abs(fan) > 0.4 ? 0.86 : 1) - sphereR * 0.6);
      const ang = dir > 0 ? fan : Math.PI - fan;
      const pts = wavy(startX, startY, ang, length, amp * (Math.abs(fan) < 0.4 ? 1 : 0.8), waves, boreTop, boreBot, rnd);
      bolts.push({ pts, strength, width: 1, kiss: kissOf(pts, boreTop, boreBot) });
      if (pts.length > 8) {
        for (let b = 0; b < branches; b++) {
          const idx = Math.max(2, Math.min(pts.length - 3, Math.floor(pts.length * (0.3 + rnd() * 0.45))));
          const origin = pts[idx]!;
          const ahead = pts[Math.min(idx + 2, pts.length - 1)]!;
          const prev = pts[Math.max(0, idx - 2)]!;
          const base = Math.atan2(ahead.y - prev.y, ahead.x - prev.x);
          const fork = base + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.45);
          const branch = wavy(
            origin.x,
            origin.y,
            fork,
            length * (0.28 + rnd() * 0.22),
            amp * 0.6,
            1.3,
            boreTop,
            boreBot,
            rnd,
          );
          bolts.push({ pts: branch, strength: strength * 0.8, width: 0.7, kiss: kissOf(branch, boreTop, boreBot) });
        }
      }
    }
    if (reachFull(half, live)) {
      const startX = cx + dir * sphereR * 0.8;
      const pts = wavy(startX, cy - 0.4, dir > 0 ? 0 : Math.PI, Math.max(3, half - sphereR * 0.35), bore * 0.2, 2.2, boreTop, boreBot, rnd);
      bolts.push({ pts, strength: 1, width: 0.9, kiss: kissOf(pts, boreTop, boreBot) });
    }
  }
  return bolts;
}

function reachFull(half: number, live: number): boolean {
  return live > 0.92 && half > 8;
}

function wavy(
  x: number,
  y: number,
  ang: number,
  length: number,
  amp: number,
  waves: number,
  boreTop: number,
  boreBot: number,
  rnd: () => number,
): { x: number; y: number }[] {
  const steps = 22;
  const pts = [{ x, y }];
  const phase = rnd() * Math.PI * 2;
  const phase2 = rnd() * Math.PI * 2;
  const a2 = 0.3 + rnd() * 0.4;
  const bend = (rnd() - 0.5) * 0.6;
  let kink = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const along = t * length;
    if (i % 2 === 0) kink = (rnd() - 0.5) * amp * 2.4;
    else kink *= 0.35;
    let off = amp * Math.sin(Math.PI * 2 * waves * t + phase) * (0.35 + 0.65 * t);
    off += amp * a2 * Math.sin(Math.PI * 2 * waves * 2.1 * t + phase2) * t;
    off += bend * t * t * length * 0.25;
    off += kink;
    const px = x + Math.cos(ang) * along - Math.sin(ang) * off;
    const py = y + Math.sin(ang) * along + Math.cos(ang) * off;
    if (px < 0 || py < boreTop - 0.4 || py > boreBot + 0.4) break;
    pts.push({ x: px, y: Math.min(boreBot - 0.2, Math.max(boreTop + 0.2, py)) });
  }
  return pts;
}

function kissOf(pts: { x: number; y: number }[], boreTop: number, boreBot: number): { x: number; y: number } | null {
  for (const p of pts) {
    if (p.y <= boreTop + 1.1) return { x: p.x, y: boreTop + 0.4 };
    if (p.y >= boreBot - 1.1) return { x: p.x, y: boreBot - 0.4 };
  }
  return null;
}

function strokeBolt(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], strength: number, width: number) {
  if (pts.length < 2) return;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
  };
  ctx.shadowColor = `rgba(255, 120, 25, ${0.7 * strength})`;
  ctx.shadowBlur = 1.8 * width;
  trace();
  ctx.strokeStyle = `rgba(255, 120, 25, ${0.42 * strength})`;
  ctx.lineWidth = 1.35 * width;
  ctx.stroke();
  ctx.shadowBlur = 0.6 * width;
  trace();
  ctx.strokeStyle = `rgba(255, 196, 92, ${0.8 * strength})`;
  ctx.lineWidth = 0.95 * width;
  ctx.stroke();
  ctx.shadowBlur = 0;
  trace();
  ctx.strokeStyle = `rgba(255, 246, 206, ${0.98 * strength})`;
  ctx.lineWidth = Math.max(0.6, 0.7 * width);
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCap(ctx: CanvasRenderingContext2D, x: number, h: number, left: boolean) {
  const w = Math.max(9, h * 0.42);
  const y = h * 0.06;
  const ch = h * 0.88;
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, left ? "#6a4a18" : "#f0d48a");
  g.addColorStop(0.45, "#c4963e");
  g.addColorStop(1, left ? "#f0d48a" : "#6a4a18");
  ctx.fillStyle = g;
  roundRect(ctx, x - w / 2, y, w, ch, 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(40, 22, 6, 0.55)";
  ctx.lineWidth = 0.8;
  for (let i = 1; i <= 3; i++) {
    const lx = x - w / 2 + (w * i) / 4;
    ctx.beginPath();
    ctx.moveTo(lx, y + 1);
    ctx.lineTo(lx, y + ch - 1);
    ctx.stroke();
  }
}

export function TeslaTubes({ spin }: { spin: readonly [ReelSpinFrame, ReelSpinFrame, ReelSpinFrame] }) {
  return (
    <div className="tesla-tubes" data-tesla-tubes="">
      {LABELS.map((label, index) => {
        const frame = spin[index];
        const level = frame?.active ? dynoLevel(frame.velocity) : 0;
        return <TubeCanvas key={label} label={label} level={level} />;
      })}
    </div>
  );
}
