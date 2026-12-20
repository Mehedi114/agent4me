"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  IconActivity,
  IconBot,
  IconChat,
  IconHome,
  IconModels,
  IconMoon,
  IconSettings,
  IconSun,
} from "./icons";

const ITEMS = [
  { href: "/", label: "Dashboard", mobile: "Home", icon: IconHome },
  { href: "/chat", label: "Chat", mobile: "Chat", icon: IconChat },
  { href: "/agents", label: "Agents", mobile: "Agents", icon: IconBot },
  { href: "/models", label: "Models", mobile: "Models", icon: IconModels },
  { href: "/activity", label: "Activity", mobile: "Activity", icon: IconActivity },
];

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/chat": "Chat",
  "/agents": "Agents",
  "/models": "Models & Keys",
  "/activity": "Activity",
  "/settings": "Settings",
};

function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const t = (document.documentElement.dataset.theme as "dark" | "light") || "dark";
    setTheme(t);
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.documentElement.classList.toggle("dark", next !== "light");
    try {
      localStorage.setItem("a4m_theme", next);
    } catch {
      /* ignore */
    }
  };
  return { theme, toggle };
}

export function ThemeButton({ className = "" }: { className?: string }) {
  const { theme, toggle } = useTheme();
  return (
    <button
      className={`btn btn-ghost btn-icon ${className}`}
      onClick={toggle}
      aria-label="Toggle theme"
      title="Toggle theme"
    >
      {theme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}

function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 group">
      <span
        className="grid place-items-center w-9 h-9 rounded-xl font-extrabold text-white text-sm shrink-0"
        style={{
          background: "linear-gradient(135deg, var(--accent), var(--accent2))",
          boxShadow: "0 8px 22px -10px var(--accent)",
        }}
      >
        A4
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block font-extrabold tracking-tight">
            Agent<span className="grad-text">4</span>Me
          </span>
          <span className="block text-[10px] font-semibold uppercase tracking-widest muted">
            Agentic Dashboard
          </span>
        </span>
      )}
    </Link>
  );
}

export default function Nav() {
  const pathname = usePathname();
  const title = TITLES[pathname] ?? (pathname.startsWith("/chat") ? "Chat" : "Agent4Me");

  return (
    <>
      {/* ---------------- desktop sidebar ---------------- */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-line bg-bg2/70 backdrop-blur-xl z-40">
        <div className="px-4 pt-5 pb-4">
          <Logo />
        </div>
        <nav className="flex-1 px-3 flex flex-col gap-1 overflow-y-auto scroll-thin">
          {ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href !== "/" && pathname.startsWith(href));
            return (
              <Link key={href} href={href} className={`nav-item ${active ? "active" : ""}`}>
                <Icon size={19} />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="px-3 pb-4 pt-3 border-t border-line flex flex-col gap-1">
          <Link
            href="/settings"
            className={`nav-item ${pathname === "/settings" ? "active" : ""}`}
          >
            <IconSettings size={19} />
            Settings
          </Link>
          <div className="flex items-center justify-between px-2 pt-2">
            <span className="chip">
              <span className="dot" style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }} />
              local store
            </span>
            <ThemeButton />
          </div>
        </div>
      </aside>

      {/* ---------------- mobile top bar ---------------- */}
      <header className="md:hidden sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-xl">
        <div className="flex items-center justify-between px-4 h-14">
          <Logo compact />
          <span className="font-bold text-[15px]">{title}</span>
          <div className="flex items-center gap-1">
            <ThemeButton />
            <Link href="/settings" className="btn btn-ghost btn-icon" aria-label="Settings">
              <IconSettings size={18} />
            </Link>
          </div>
        </div>
      </header>

      {/* ---------------- mobile bottom bar ---------------- */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-bg2/95 backdrop-blur-xl safe-bottom">
        <div className="grid grid-cols-5 h-16">
          {ITEMS.map(({ href, mobile, icon: Icon }) => {
            const active = pathname === href || (href !== "/" && pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                className="flex flex-col items-center justify-center gap-1 relative"
                style={{ color: active ? "var(--fg)" : "var(--muted)" }}
              >
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-[3px] w-8 rounded-b-full transition-opacity"
                  style={{
                    background: "linear-gradient(90deg, var(--accent), var(--accent2))",
                    opacity: active ? 1 : 0,
                  }}
                />
                <Icon size={21} />
                <span className="text-[10px] font-semibold">{mobile}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
