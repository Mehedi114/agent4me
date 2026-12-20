import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import ToastHost from "@/components/Toast";

export const metadata: Metadata = {
  title: "Agent4Me — Agentic Dashboard",
  description:
    "Multi-LLM agentic dashboard: chat with GPT, Claude, Gemini & more, battle models in the Arena, build agents with tools, manage all your API keys in one place.",
  applicationName: "Agent4Me",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Agent4Me" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeInit = `
try {
  var t = localStorage.getItem("a4m_theme") || "light";
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.toggle("dark", t === "dark");
} catch (e) {}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen font-sans">
        <Nav />
        <main className="mobile-offset">{children}</main>
        <ToastHost />
      </body>
    </html>
  );
}
