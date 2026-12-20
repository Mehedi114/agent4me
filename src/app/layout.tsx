import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import ToastHost from "@/components/Toast";

export const metadata: Metadata = {
  title: "Agent4Me — Agentic Dashboard",
  description:
    "Multi-LLM agentic dashboard: chat with GPT, Claude, Gemini & more, build agents with tools, manage all your API keys in one place. Works on desktop and mobile.",
  applicationName: "Agent4Me",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Agent4Me" },
};

export const viewport: Viewport = {
  themeColor: "#070a14",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeInit = `
try {
  var t = localStorage.getItem("a4m_theme") || "dark";
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.toggle("dark", t !== "light");
} catch (e) {}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen font-sans">
        <Nav />
        <main className="md:pl-60 min-h-screen pb-24 md:pb-0">{children}</main>
        <ToastHost />
      </body>
    </html>
  );
}
