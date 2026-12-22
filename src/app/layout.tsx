import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import ToastHost from "@/components/Toast";
import Water from "@/components/Water";

export const metadata: Metadata = {
  title: "Agent4Me — Agentic Dashboard",
  description: "Chat with AI models through one clean dashboard.",
  applicationName: "Agent4Me",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Agent4Me" },
  icons: {
    icon: "/icon-512.png",
    apple: "/icon-512.png",
  },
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
        <Water />
        <Nav />
        <main className="mobile-offset">{children}</main>
        <ToastHost />
      </body>
    </html>
  );
}
