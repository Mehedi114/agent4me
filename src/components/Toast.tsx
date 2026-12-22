"use client";

import { useEffect, useState } from "react";
import { IconCheck, IconX } from "./icons";

type ToastItem = { id: number; message: string; kind: "ok" | "error" | "info" };

/** Fire a toast from anywhere: toast("Saved!", "ok") */
export function toast(message: string, kind: ToastItem["kind"] = "info") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("a4m-toast", { detail: { message, kind, id: Date.now() + Math.random() } }));
}

export default function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<ToastItem>).detail;
      setItems((prev) => [...prev.slice(-3), detail]);
      setTimeout(() => {
        setItems((prev) => prev.filter((i) => i.id !== detail.id));
      }, 3600);
    };
    window.addEventListener("a4m-toast", onToast);
    return () => window.removeEventListener("a4m-toast", onToast);
  }, []);

  if (!items.length) return null;

  return (
    <div className="fixed z-[80] top-4 right-4 left-4 sm:left-auto flex flex-col gap-2 items-stretch sm:items-end pointer-events-none">
      {items.map((t) => (
        <div
          key={t.id}
          className="card px-4 py-3 text-sm font-medium flex items-center gap-2.5 shadow-card animate-pop pointer-events-auto max-w-sm"
          style={{
            borderColor:
              t.kind === "error"
                ? "color-mix(in srgb, var(--danger) 50%, transparent)"
                : t.kind === "ok"
                  ? "color-mix(in srgb, var(--ok) 50%, transparent)"
                  : "var(--border)",
          }}
        >
          <span
            className="shrink-0"
            style={{ color: t.kind === "error" ? "var(--danger)" : t.kind === "ok" ? "var(--ok)" : "var(--accent2)" }}
          >
            {t.kind === "error" ? <IconX size={16} /> : <IconCheck size={16} />}
          </span>
          <span className="leading-snug">{t.message}</span>
        </div>
      ))}
    </div>
  );
}
