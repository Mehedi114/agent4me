"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { toast } from "@/components/Toast";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [pin, setPin] = useState("");
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/auth/pin")
      .then((r) => r.json())
      .then((j) => {
        if (!j.required) router.replace("/");
        else {
          setChecking(false);
          setTimeout(() => inputRef.current?.focus(), 50);
        }
      })
      .catch(() => setChecking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? "Incorrect PIN");
      }
      const next = params.get("next");
      router.replace(next && next.startsWith("/") ? next : "/");
      router.refresh();
    } catch (err: any) {
      toast(err?.message ?? "Incorrect PIN", "error");
      setPin("");
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen grid place-items-center">
        <div className="skeleton w-64 h-40" />
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center px-4">
      <form onSubmit={submit} className="card p-7 w-full max-w-sm animate-pop text-center">
        <span
          className="inline-grid place-items-center w-14 h-14 rounded-2xl font-extrabold text-white text-xl mb-4 shadow-glow"
          style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))" }}
        >
          A4
        </span>
        <h1 className="text-xl font-extrabold">Dashboard locked</h1>
        <p className="muted text-sm mt-1 mb-5">Enter your PIN to open Agent4Me.</p>
        <input
          ref={inputRef}
          className="input text-center text-lg tracking-[0.4em] font-bold"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          placeholder="••••"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          maxLength={12}
        />
        <button type="submit" className="btn btn-primary w-full mt-3" disabled={busy || !pin}>
          {busy ? "Checking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginInner />
    </Suspense>
  );
}
