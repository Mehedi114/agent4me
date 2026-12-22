import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { hashPin } from "@/middleware";

export const dynamic = "force-dynamic";

/** GET → is a PIN required? */
export async function GET() {
  return NextResponse.json({ required: Boolean(process.env.APP_PIN) });
}

/** POST → verify the PIN and set the session cookie. */
export async function POST(req: Request) {
  const pin = process.env.APP_PIN;
  if (!pin) return NextResponse.json({ ok: true, required: false });

  let entered = "";
  try {
    const body = await req.json();
    entered = String(body.pin ?? "");
  } catch {
    /* empty */
  }

  if (entered !== pin) {
    return NextResponse.json({ error: "Incorrect PIN" }, { status: 401 });
  }

  const store = await cookies();
  store.set("a4m_pin", await hashPin(pin), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return NextResponse.json({ ok: true });
}
