import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { password } = await req.json();
    const expectedPassword = process.env.ADMIN_PASSWORD;

    if (!expectedPassword) {
      return NextResponse.json(
        { error: "ADMIN_PASSWORD .env.local dosyasında tanımlanmamış." },
        { status: 500 }
      );
    }

    if (password === expectedPassword) {
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Şifre hatalı." }, { status: 401 });
  } catch {
    return NextResponse.json({ error: "İstek okunamadı." }, { status: 400 });
  }
}