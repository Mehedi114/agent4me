"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  IconActivity,
  IconBot,
  IconChat,
  IconMoon,
  IconModels,
  IconSettings,
  IconSun,
} from "./icons";

const DESKTOP_ITEMS = [
  { href: "/chat", label: "Chat", icon: IconChat },
  { href: "/models", label: "Models", icon: IconModels },
  { href: "/agents", label: "Agents", icon: IconBot },
  { href: "/activity", label: "Activity", icon: IconActivity },
];

const TAB_ITEMS = [
  { href: "/chat", label: "Chat", icon: IconChat },
  { href: "/models", label: "Models", icon: IconModels },
  { href: "/agents", label: "Agents", icon: IconBot },
  { href: "/activity", label: "Activity", icon: IconActivity },
  { href: "/settings", label: "Settings", icon: IconSettings },
];

const TITLES: Record<string, string> = {
  "/chat": "Chat",
  "/models": "Models & APIs",
  "/agents": "Agents",
  "/activity": "Activity",
  "/settings": "Settings",
};

function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">("light");
  useEffect(() => {
    const t = (document.documentElement.dataset.theme as "dark" | "light") || "light";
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
    <Link href="/" className="flex items-center gap-2 shrink-0" aria-label="Agent4Me home">
      <img src="/logo.png" alt="" className="w-9 h-9 rounded-xl shadow-sm" />
      {!compact && (
        <span className="font-extrabold tracking-tight text-[15px] hidden lg:block">
          Agent<span className="grad-text">4</span>Me
        </span>
      )}
    </Link>
  );
}

export default function Nav() {
  const pathname = usePathname();
  const title = TITLES[pathname] ?? (pathname.startsWith("/chat") ? "Chat" : "Agent4Me");
  const isActive = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(href + "/")) ||
    (href !== "/" && pathname === href);

  return (
    <>
      {/* ---------------- fixed header (desktop nav + mobile bar) ---------------- */}
      <header className="fixed top-0 inset-x-0 z-50 h-14 border-b border-line glass-header nav-header">
        <div className="h-full px-3 md:px-5 flex items-center gap-1.5">
          <Logo />

          {/* desktop links */}
          <nav className="hidden md:flex items-center gap-1 ml-3" aria-label="Primary navigation">
            {DESKTOP_ITEMS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={`nav-link ${isActive(href) ? "active" : ""}`}
                aria-current={isActive(href) ? "page" : undefined}
              >
                <Icon size={16} />
                {label}
              </Link>
            ))}
          </nav>

          {/* mobile page title */}
          <span className="md:hidden flex-1 text-center text-[15px] font-bold truncate px-2">
            {title}
          </span>

          <div className="ml-auto flex items-center gap-1">
            <ThemeButton />
            <Link
              href="/settings"
              className="hidden md:inline-flex btn btn-ghost btn-icon"
              aria-label="Settings"
              title="Settings"
            >
              <IconSettings size={18} />
            </Link>
          </div>
        </div>
      </header>

      {/* ---------------- mobile bottom tabs ---------------- */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-line mobile-tabs glass-header"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-16">
          {TAB_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                className="mobile-tab flex flex-col items-center justify-center gap-1 relative"
                style={{ color: active ? "var(--accent)" : "var(--muted)" }}
                aria-current={active ? "page" : undefined}
              >
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-[2.5px] w-9 rounded-b-full transition-opacity"
                  style={{
                    background: "var(--accent)",
                    opacity: active ? 1 : 0,
                  }}
                />
                <Icon size={20} />
                <span className="text-[10px] font-semibold">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
