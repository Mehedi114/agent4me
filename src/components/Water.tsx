"use client";

import { useEffect, useRef } from "react";

type Ripple = { x: number; y: number; r: number; max: number; alpha: number; w: number; big: boolean };
type Bubble = { x: number; y: number; r: number; v: number; alpha: number; drift: number; fill: boolean };

/**
 * Soft "water feel" overlay: gentle glowing ripples where the user clicks /
 * touches, a light wake while moving the pointer, slow bubbles and faint
 * waterlines. Fixed + pointer-events-none so the UI underneath stays usable.
 * Everything is low-contrast on purpose — visible, but never harsh.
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
    let t = 0;
    const ripples: Ripple[] = [];
    const bubbles: Bubble[] = [];
    // faint drifting waterlines (top + bottom only — centre stays readable)
    const waves = [
      { yFrac: 0.9, amp: 9, len: 0.006, speed: 0.00035, phase: 0, alpha: 0.08 },
      { yFrac: 0.955, amp: 13, len: 0.004, speed: -0.00026, phase: 2, alpha: 0.06 },
      { yFrac: 0.055, amp: 7, len: 0.007, speed: 0.0003, phase: 4, alpha: 0.05 },
    ];
    let raf = 0;
    let lastX = -999;
    let lastY = -999;
    let lastT = 0;

    const isDark = () => document.documentElement.dataset.theme === "dark";

    const ring = (a: number) =>
      isDark() ? `rgba(56,189,248,${a})` : `rgba(2,132,199,${a})`;
    const glow = (a: number) => `rgba(34,211,238,${a})`;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
      const n = Math.round(Math.min(30, Math.max(12, w / 40)));
      for (let i = 0; i < n; i++) {
        bubbles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 2 + Math.random() * 8,
          v: 0.08 + Math.random() * 0.28,
          alpha: 0.08 + Math.random() * 0.09,
          drift: (Math.random() - 0.5) * 0.2,
          fill: Math.random() < 0.45,
        });
      }
    };
    seedBubbles();

    const addRipple = (x: number, y: number, big: boolean) => {
      ripples.push({
        x,
        y,
        r: big ? 8 : 4,
        max: big ? 155 + Math.random() * 60 : 48 + Math.random() * 26,
        alpha: big ? 0.55 : 0.32,
        w: big ? 2.6 : 1.6,
        big,
      });
      if (ripples.length > 50) ripples.shift();
    };

    const onDown = (e: PointerEvent) => addRipple(e.clientX, e.clientY, true);
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (now - lastT > 90 && dx * dx + dy * dy > 320) {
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

    let paused = false;
    const onVisibility = () => {
      if (document.hidden) {
        paused = true;
        cancelAnimationFrame(raf);
      } else if (paused) {
        paused = false;
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const frame = () => {
      if (paused) return;
      t += 16;
      ctx.clearRect(0, 0, w, h);

      // soft waterlines — top + bottom, centre of the screen stays clean
      for (const wv of waves) {
        ctx.beginPath();
        const baseY = h * wv.yFrac;
        for (let x = 0; x <= w; x += 10) {
          const y = baseY + Math.sin(x * wv.len + t * wv.speed + wv.phase) * wv.amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = ring(wv.alpha);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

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
        if (b.fill) {
          ctx.fillStyle = glow(b.alpha * 0.55);
          ctx.fill();
        }
        ctx.strokeStyle = ring(b.alpha);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // click / touch ripples — slow fade + glow so they read as water
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.r += (r.max - r.r) * 0.045; // slow expansion = visible longer
        const fade = 1 - r.r / r.max;
        if (fade <= 0.02) {
          ripples.splice(i, 1);
          continue;
        }

        // soft radial glow under the ring (big taps only)
        if (r.big) {
          const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, Math.max(r.r, 1));
          g.addColorStop(0, glow(0.16 * fade));
          g.addColorStop(1, glow(0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.shadowBlur = 10;
        ctx.shadowColor = glow(0.55);

        // outer glowing ring
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.strokeStyle = ring(r.alpha * fade);
        ctx.lineWidth = r.w * fade + 0.5;
        ctx.stroke();

        // inner companion ring (double-ripple = clearly "water")
        if (r.big) {
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r * 0.6, 0, Math.PI * 2);
          ctx.strokeStyle = ring(r.alpha * fade * 0.5);
          ctx.lineWidth = r.w * fade * 0.7 + 0.4;
          ctx.stroke();
        }
        ctx.restore();
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-30" />;
}
