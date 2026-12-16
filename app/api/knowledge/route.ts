import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export interface KnowledgeItem {
  id: string;
  title: string;
  type: "pdf" | "note";
  fileName?: string;
  content: string;
  createdAt: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "knowledge.json");

async function readKnowledge(): Promise<KnowledgeItem[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeKnowledge(items: KnowledgeItem[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(items, null, 2), "utf-8");
}

function checkAdmin(req: Request): boolean {
  const pw = req.headers.get("x-admin-password");
  return Boolean(process.env.ADMIN_PASSWORD && pw === process.env.ADMIN_PASSWORD);
}

export async function GET() {
  const items = await readKnowledge();
  // Ziyaretçilere sadece başlık/tür/tarih özeti dönebiliriz
  return NextResponse.json({
    items: items.map(({ id, title, type, fileName, createdAt }) => ({
      id,
      title,
      type,
      fileName,
      createdAt,
    })),
  });
}

export async function POST(req: Request) {
  if (!checkAdmin(req)) {
    return NextResponse.json({ error: "Yetkisiz işlem." }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    const items = await readKnowledge();

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const customTitle = (formData.get("title") as string | null)?.trim();

      if (!file) {
        return NextResponse.json({ error: "PDF dosyası bulunamadı." }, { status: 400 });
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // pdf-parse ile metin çıkarımı
      const pdfParseModule = await import("pdf-parse");
      const pdfParse = (pdfParseModule as unknown as { default?: (b: Buffer) => Promise<{ text: string }> }).default ||
        (pdfParseModule as unknown as (b: Buffer) => Promise<{ text: string }>);
      const parsed = await pdfParse(buffer);
      const cleanText = (parsed.text || "").replace(/\s+/g, " ").trim();

      if (!cleanText) {
        return NextResponse.json(
          { error: "PDF içinden okunabilir metin çıkarılamadı (taranmış görsel PDF olabilir)." },
          { status: 400 }
        );
      }

      const newItem: KnowledgeItem = {
        id: crypto.randomUUID(),
        title: customTitle || file.name.replace(/\.pdf$/i, ""),
        type: "pdf",
        fileName: file.name,
        content: cleanText,
        createdAt: new Date().toISOString(),
      };

      items.unshift(newItem);
      await writeKnowledge(items);
      return NextResponse.json({ ok: true, item: newItem });
    } else {
      const body = await req.json();
      const title = (body.title || "").trim();
      const content = (body.content || "").trim();

      if (!title || !content) {
        return NextResponse.json({ error: "Başlık ve içerik gerekli." }, { status: 400 });
      }

      const newItem: KnowledgeItem = {
        id: crypto.randomUUID(),
        title,
        type: "note",
        content,
        createdAt: new Date().toISOString(),
      };

      items.unshift(newItem);
      await writeKnowledge(items);
      return NextResponse.json({ ok: true, item: newItem });
    }
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Kaynak kaydedilirken hata oluştu." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!checkAdmin(req)) {
    return NextResponse.json({ error: "Yetkisiz işlem." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Silinecek kayıt ID'si gerekli." }, { status: 400 });
  }

  const items = await readKnowledge();
  const filtered = items.filter((item) => item.id !== id);
  await writeKnowledge(filtered);
  return NextResponse.json({ ok: true });
}