import { NextResponse, type NextRequest } from "next/server";

const PIN = process.env.APP_PIN;

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Optional PIN gate: set APP_PIN in the environment to lock the whole
 * dashboard (UI + API) behind a simple PIN. Without APP_PIN everything is open.
 */
export async function middleware(req: NextRequest) {
  if (!PIN) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (pathname === "/login" || pathname === "/api/auth/pin") return NextResponse.next();

  const expected = await hashPin(PIN);
  const cookie = req.cookies.get("a4m_pin")?.value;
  if (cookie === expected) return NextResponse.next();

  if (pathname.startsWith("/api")) {
    return NextResponse.json({ error: "PIN required" }, { status: 401 });
  }

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
