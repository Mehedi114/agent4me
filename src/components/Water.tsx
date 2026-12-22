"use client";

import { useEffect, useRef } from "react";

type Ripple = { x: number; y: number; r: number; max: number; alpha: number; w: number };
type Bubble = { x: number; y: number; r: number; v: number; alpha: number; drift: number };

/**
 * Light-aqua "water feel": soft ripples where the user clicks / touches,
 * a faint wake while the pointer moves, and slow ambient bubbles rising.
 * Fixed overlay — pointer-events-none so the UI underneath stays usable.
 */
export default function Water() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const ripples: Ripple[] = [];
    const bubbles: Bubble[] = [];
    let raf = 0;
    let lastX = -999;
    let lastY = -999;
    let lastT = 0;

    const isDark = () => document.documentElement.dataset.theme === "dark";

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const seedBubbles = () => {
      bubbles.length = 0;
      const n = Math.round(Math.min(26, Math.max(10, w / 48)));
      for (let i = 0; i < n; i++) {
        bubbles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 2 + Math.random() * 7,
          v: 0.1 + Math.random() * 0.32,
          alpha: 0.05 + Math.random() * 0.07,
          drift: (Math.random() - 0.5) * 0.22,
        });
      }
    };
    seedBubbles();

    const addRipple = (x: number, y: number, big: boolean) => {
      ripples.push({
        x,
        y,
        r: big ? 6 : 3,
        max: big ? 120 + Math.random() * 55 : 34 + Math.random() * 18,
        alpha: big ? 0.5 : 0.2,
        w: big ? 2.4 : 1.3,
      });
      if (ripples.length > 60) ripples.shift();
    };

    const onDown = (e: PointerEvent) => addRipple(e.clientX, e.clientY, true);
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (now - lastT > 110 && dx * dx + dy * dy > 420) {
        addRipple(e.clientX, e.clientY, false);
        lastX = e.clientX;
        lastY = e.clientY;
        lastT = now;
      }
    };
    const onResize = () => {
      resize();
      seedBubbles();
    };

    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", onResize);

    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      const dark = isDark();

      // ambient bubbles drifting upward
      for (const b of bubbles) {
        b.y -= b.v;
        b.x += b.drift;
        if (b.y < -14) {
          b.y = h + 14;
          b.x = Math.random() * w;
        }
        if (b.x < -14) b.x = w + 14;
        else if (b.x > w + 14) b.x = -14;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.strokeStyle = dark
          ? `rgba(56,189,248,${b.alpha + 0.07})`
          : `rgba(14,165,233,${b.alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // click / touch ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.r += (r.max - r.r) * 0.07;
        const fade = 1 - r.r / r.max;
        if (fade <= 0.02) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.strokeStyle = dark
          ? `rgba(56,189,248,${r.alpha * fade})`
          : `rgba(14,165,233,${r.alpha * fade})`;
        ctx.lineWidth = r.w * fade + 0.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = dark
          ? `rgba(34,211,238,${0.05 * fade})`
          : `rgba(34,211,238,${0.075 * fade})`;
        ctx.fill();
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-30" />;
}
