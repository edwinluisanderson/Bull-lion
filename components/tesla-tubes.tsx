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

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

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
        ctx.save();
        ctx.beginPath();
        ctx.rect(cap * 0.4, boreTop, W - cap * 0.8, boreBot - boreTop);
        ctx.clip();
        const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, half + 8);
        glow.addColorStop(0, `rgba(255, 214, 120, ${0.35 + live * 0.4})`);
        glow.addColorStop(1, "rgba(255, 120, 20, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(cx - half - 10, boreTop, half * 2 + 20, boreBot - boreTop);
        const filaments = 2 + Math.round(live * 3);
        for (let i = 0; i < filaments; i++) {
          for (const dir of [-1, 1]) {
            ctx.beginPath();
            const startX = cx + dir * sphereR * 0.7;
            ctx.moveTo(startX, cy);
            const steps = 18;
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const x = startX + dir * half * t;
              const wobble = Math.sin(now / 70 + i * 1.7 + t * 9 + dir) * (1.1 + live * 2.4) * t;
              ctx.lineTo(x, cy + wobble + (i - filaments / 2) * 0.6);
            }
            ctx.strokeStyle = `rgba(255, 236, 190, ${0.55 + live * 0.4})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.strokeStyle = `rgba(232, 168, 64, ${0.4 + live * 0.35})`;
            ctx.lineWidth = 1.15;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      const sphere = ctx.createRadialGradient(cx - sphereR * 0.38, cy - sphereR * 0.42, sphereR * 0.08, cx, cy, sphereR);
      if (live > 0.01) {
        sphere.addColorStop(0, "#fff8e4");
        sphere.addColorStop(0.32, "#ffd27a");
        sphere.addColorStop(0.72, "#e08a28");
        sphere.addColorStop(1, "#7a3a10");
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
