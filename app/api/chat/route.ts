import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import fs from "fs/promises";
import path from "path";
import type { KnowledgeItem } from "../knowledge/route";

const DATA_FILE = path.join(process.cwd(), "data", "knowledge.json");

async function readKnowledge(): Promise<KnowledgeItem[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function selectRelevantSources(question: string, items: KnowledgeItem[]): string {
  if (items.length === 0) return "";

  const keywords = question
    .toLowerCase()
    .replace(/[^a-z0-9ğüşöçıİ\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const scored = items.map((item) => {
    const lower = `${item.title} ${item.content}`.toLowerCase();
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 1;
    }
    return { item, score };
  });

  // Anahtar kelime eşleşenleri öne al; hiç eşleşmezse ilk kaynaklardan kısa özet parçaları ver
  const matched = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const chosen = matched.length > 0 ? matched.map((m) => m.item) : items.slice(0, 2);

  return chosen
    .map((src, index) => {
      const snippet = src.content.slice(0, 3500);
      return `[KAYNAK ${index + 1} - ${src.title} (${src.type.toUpperCase()})]:\n${snippet}`;
    })
    .join("\n\n---\n\n");
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY .env.local dosyasında bulunamadı." },
        { status: 500 }
      );
    }

    const { message, history = [] } = await req.json();
    if (!message || typeof message !== "string") {
      return NextResponse.json({ error: "Soru metni gerekli." }, { status: 400 });
    }

    const knowledgeItems = await readKnowledge();
    const sourcesContext = selectRelevantSources(message, knowledgeItems);

    const ai = new GoogleGenAI({ apiKey });

    const systemInstruction = `Sen Yiğit Gedikoğlu'nun kişisel web sitesindeki yapay zeka asistanısın.
Kuralların:
1. Önce aşağıda verilen KULLANICI KAYNAKLARI içinde sorunun cevabı var mı kontrol et.
2. Eğer kaynaklarda ilgili ve güvenilir bilgi varsa, cevabını öncelikle bu kaynaklara dayandır ve hangi kaynaktan yararlandığını nazikçe belirt.
3. Eğer kaynaklarda sorunun cevabı yoksa veya yetersizse, genel bilgini ve Google Arama aracını kullanarak cevap ver; ancak cevabın başında veya içinde bu bilginin yüklenen kaynaklarda bulunmadığını ve genel bilgi/arama ile yanıtlandığını açıkça belirt.
4. Türkçe, net, yardımcı ve anlaşılır bir dil kullan.`;

    const formattedHistory = Array.isArray(history)
      ? history.slice(-8).map((m: { role: string; content: string }) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }))
      : [];

    const promptText = sourcesContext
      ? `KULLANICI KAYNAKLARI:\n${sourcesContext}\n\nSORU: ${message}`
      : `KULLANICI KAYNAKLARI: (Henüz hiç kaynak yüklenmemiş.)\n\nSORU: ${message}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        ...formattedHistory,
        { role: "user", parts: [{ text: promptText }] },
      ],
      config: {
        systemInstruction,
        tools: [{ googleSearch: {} }],
      },
    });

    return NextResponse.json({
      reply: response.text || "Şu an yanıt üretilemedi.",
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Yapay zeka yanıtı alınırken bir hata oluştu." },
      { status: 500 }
    );
  }
}
