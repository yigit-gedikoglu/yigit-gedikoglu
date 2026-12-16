"use client";

import React, { useEffect, useState } from "react";

type TabType = "calismalar" | "asistan" | "admin";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: Message[];
}

interface KnowledgeMeta {
  id: string;
  title: string;
  type: "pdf" | "note";
  fileName?: string;
  createdAt: string;
}

const STORAGE_SESSIONS_KEY = "yigit_ai_chat_sessions_v1";

function createWelcomeMessage(): Message {
  return {
    role: "assistant",
    content:
      "Merhaba! Yiğit Gedikoğlu'nun kişisel asistanıyım. Yüklenen PDF'ler ve notlar hakkında soru sorabilirsin; kaynaklarda bulamazsam genel bilgi ve arama ile yanıtlarım.",
  };
}

function createNewSession(): ChatSession {
  return {
    id: crypto.randomUUID(),
    title: "Yeni Sohbet",
    updatedAt: new Date().toISOString(),
    messages: [createWelcomeMessage()],
  };
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabType>("calismalar");

  // Kullanıcıya özel sohbet geçmişi (her tarayıcı/kullanıcı kendi oturumlarını görür)
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);

  // Kaynak listesi (ziyaretçi ve admin görebilir)
  const [sources, setSources] = useState<KnowledgeMeta[]>([]);

  // Admin paneli durumu
  const [adminPassword, setAdminPassword] = useState("");
  const [verifiedPassword, setVerifiedPassword] = useState("");
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [loginError, setLoginError] = useState("");

  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfTitle, setPdfTitle] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  // Sohbet geçmişini localStorage'dan yükle
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
      if (raw) {
        const parsed: ChatSession[] = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
          setActiveSessionId(parsed[0].id);
          return;
        }
      }
    } catch {
      // Hata durumunda yeni oturum aç
    }
    const initial = createNewSession();
    setSessions([initial]);
    setActiveSessionId(initial.id);
  }, []);

  // Sohbet geçmişi değiştikçe kullanıcıya özel tarayıcı alanında sakla
  useEffect(() => {
    if (sessions.length > 0) {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions));
    }
  }, [sessions]);

  // Kaynakları çek
  const loadSources = async () => {
    try {
      const res = await fetch("/api/knowledge");
      if (res.ok) {
        const data = await res.json();
        setSources(data.items || []);
      }
    } catch {
      // Sessiz geç
    }
  };

  useEffect(() => {
    loadSources();
  }, []);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  const handleNewChat = () => {
    const fresh = createNewSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createNewSession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !activeSession || isSending) return;

    const questionText = input.trim();
    const userMsg: Message = { role: "user", content: questionText };
    const updatedMessages = [...activeSession.messages, userMsg];

    const newTitle =
      activeSession.title === "Yeni Sohbet"
        ? questionText.slice(0, 36) + (questionText.length > 36 ? "..." : "")
        : activeSession.title;

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: newTitle,
              updatedAt: new Date().toISOString(),
              messages: updatedMessages,
            }
          : s
      )
    );
    setInput("");
    setIsSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: questionText,
          history: updatedMessages.slice(-8),
        }),
      });

      const data = await res.json();
      const replyText = res.ok
        ? data.reply
        : `Hata: ${data.error || "Yanıt alınamadı."}`;

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: [...updatedMessages, { role: "assistant", content: replyText }],
              }
            : s
        )
      );
    } catch {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                messages: [
                  ...updatedMessages,
                  {
                    role: "assistant",
                    content: "Sunucuya bağlanırken bir sorun oluştu.",
                  },
                ],
              }
            : s
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: adminPassword }),
      });
      if (res.ok) {
        setVerifiedPassword(adminPassword);
        setAdminUnlocked(true);
        setAdminPassword("");
        loadSources();
      } else {
        const data = await res.json();
        setLoginError(data.error || "Giriş başarısız.");
      }
    } catch {
      setLoginError("Sunucu bağlantı hatası.");
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim() || isUploading) return;
    setIsUploading(true);
    setUploadStatus("");

    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": verifiedPassword,
        },
        body: JSON.stringify({ title: noteTitle, content: noteContent }),
      });
      const data = await res.json();
      if (res.ok) {
        setNoteTitle("");
        setNoteContent("");
        setUploadStatus("Not başarıyla bilgi bankasına eklendi.");
        loadSources();
      } else {
        setUploadStatus(data.error || "Not eklenemedi.");
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile || isUploading) return;
    setIsUploading(true);
    setUploadStatus("");

    try {
      const formData = new FormData();
      formData.append("file", pdfFile);
      if (pdfTitle.trim()) {
        formData.append("title", pdfTitle.trim());
      }

      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: {
          "x-admin-password": verifiedPassword,
        },
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        setPdfFile(null);
        setPdfTitle("");
        setUploadStatus(`"${data.item?.title || "PDF"}" başarıyla işlenip kaydedildi.`);
        loadSources();
      } else {
        setUploadStatus(data.error || "PDF yüklenemedi.");
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteSource = async (id: string) => {
    const res = await fetch(`/api/knowledge?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: {
        "x-admin-password": verifiedPassword,
      },
    });
    if (res.ok) {
      loadSources();
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col">
      {/* Üst Menü */}
      <header className="border-b border-neutral-800 bg-neutral-900/75 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="font-semibold text-lg tracking-tight">
            Yiğit Gedikoğlu
          </div>

          <nav className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("calismalar")}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "calismalar"
                  ? "bg-white text-neutral-950"
                  : "text-neutral-300 hover:bg-neutral-800"
              }`}
            >
              Çalışmalarım
            </button>

            <button
              onClick={() => setActiveTab("asistan")}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "asistan"
                  ? "bg-emerald-400 text-neutral-950"
                  : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              }`}
            >
              Yapay Zeka
            </button>

            <button
              onClick={() => setActiveTab("admin")}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "admin"
                  ? "bg-amber-400 text-neutral-950"
                  : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
              }`}
            >
              Yönetim
            </button>
          </nav>
        </div>
      </header>

      {/* Ana İçerik */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-8">
        {activeTab === "calismalar" && (
          <section className="space-y-6">
            <div className="p-6 rounded-2xl border border-neutral-800 bg-neutral-900/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold mb-1.5">Yiğit Gedikoğlu</h1>
                <p className="text-neutral-400 text-sm">
                  Projelerimi, çalışmalarımı ve yüklediğim PDF/not kaynaklarıyla beslenen kişisel yapay zeka asistanımı burada bir araya getiriyorum.
                </p>
              </div>
              <button
                onClick={() => setActiveTab("asistan")}
                className="px-4 py-2 rounded-xl bg-emerald-400 text-neutral-950 font-medium text-sm hover:bg-emerald-300 transition shrink-0"
              >
                Asistanı Aç
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-xl border border-neutral-800 bg-neutral-900/40">
                <h2 className="font-semibold text-lg mb-1">Çalışma Alanı #1</h2>
                <p className="text-sm text-neutral-400">
                  Projelerinin, analizlerinin veya tasarımlarının detaylarını bu kartlara ekleyebilirsin.
                </p>
              </div>
              <div className="p-5 rounded-xl border border-neutral-800 bg-neutral-900/40">
                <h2 className="font-semibold text-lg mb-1">Çalışma Alanı #2</h2>
                <p className="text-sm text-neutral-400">
                  Yüklü kaynak sayısı: <strong className="text-emerald-300">{sources.length}</strong>. Ziyaretçiler &quot;Yapay Zeka&quot; sekmesinden soru sorabilir.
                </p>
              </div>
            </div>
          </section>
        )}

        {activeTab === "asistan" && (
          <section className="grid grid-cols-1 md:grid-cols-12 gap-4 h-[74vh]">
            {/* Sol Panel: Kullanıcıya Özel Sohbet Geçmişi */}
            <aside className="md:col-span-4 lg:col-span-3 rounded-2xl border border-neutral-800 bg-neutral-900/50 flex flex-col overflow-hidden">
              <div className="p-3.5 border-b border-neutral-800 flex items-center justify-between gap-2">
                <span className="font-semibold text-sm">Sohbet Geçmişi</span>
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="px-2.5 py-1 rounded-lg bg-emerald-400 text-neutral-950 text-xs font-medium hover:bg-emerald-300 transition"
                >
                  + Yeni
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {sessions.map((s) => {
                  const isActive = s.id === activeSession?.id;
                  return (
                    <div
                      key={s.id}
                      className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition ${
                        isActive
                          ? "bg-neutral-800 text-white border border-neutral-700"
                          : "text-neutral-400 hover:bg-neutral-800/50 hover:text-neutral-200"
                      }`}
                      onClick={() => setActiveSessionId(s.id)}
                    >
                      <span className="truncate font-medium">{s.title}</span>
                      {sessions.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSession(s.id);
                          }}
                          title="Sohbeti sil"
                          className="text-neutral-500 hover:text-rose-400 px-1"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="px-3.5 py-2.5 border-t border-neutral-800 text-[11px] text-neutral-500">
                Geçmiş yalnızca bu tarayıcı/kullanıcı için saklanır.
              </div>
            </aside>

            {/* Sağ Panel: Aktif Sohbet Ekranı */}
            <div className="md:col-span-8 lg:col-span-9 rounded-2xl border border-neutral-800 bg-neutral-900/50 flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between gap-2">
                <span className="font-semibold text-sm sm:text-base">
                  {activeSession?.title || "Kişisel Yapay Zeka Asistanı"}
                </span>
                <span className="text-xs text-emerald-400">
                  Kaynaklar ({sources.length}) → Genel Yanıt
                </span>
              </div>

              <div className="flex-1 p-5 overflow-y-auto space-y-4">
                {activeSession?.messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "ml-auto bg-white text-neutral-950"
                        : "bg-neutral-800 text-neutral-100"
                    }`}
                  >
                    {m.content}
                  </div>
                ))}
                {isSending && (
                  <div className="p-3.5 rounded-xl max-w-[85%] text-sm bg-neutral-800/70 text-neutral-400">
                    Kaynaklar kontrol ediliyor ve yanıt hazırlanıyor...
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="p-3.5 border-t border-neutral-800 flex gap-2 bg-neutral-900"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Bir soru yaz..."
                  disabled={isSending}
                  className="flex-1 bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-neutral-600"
                />
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-5 py-2.5 rounded-xl bg-emerald-400 text-neutral-950 font-medium text-sm hover:bg-emerald-300 transition disabled:opacity-50"
                >
                  Gönder
                </button>
              </form>
            </div>
          </section>
        )}

        {activeTab === "admin" && (
          <section className="max-w-3xl mx-auto">
            {!adminUnlocked ? (
              <form
                onSubmit={handleAdminLogin}
                className="p-6 rounded-2xl border border-neutral-800 bg-neutral-900/50 space-y-4"
              >
                <h2 className="text-xl font-semibold">Yönetim Paneli Girişi</h2>
                <p className="text-sm text-neutral-400">
                  Asistanı eğitmek, PDF yüklemek ve kaynakları yönetmek için <code className="text-amber-300">.env.local</code> içindeki <code className="text-amber-300">ADMIN_PASSWORD</code> şifresini gir.
                </p>
                {loginError && (
                  <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-300 text-sm">
                    {loginError}
                  </div>
                )}
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Yönetici şifresi"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-400 text-neutral-950 font-medium text-sm hover:bg-amber-300 transition"
                >
                  Giriş Yap
                </button>
              </form>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold">Bilgi &amp; Kaynak Yönetimi</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminUnlocked(false);
                      setVerifiedPassword("");
                    }}
                    className="text-xs text-neutral-400 hover:text-white"
                  >
                    Çıkış Yap
                  </button>
                </div>

                {uploadStatus && (
                  <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-800 text-emerald-300 text-sm">
                    {uploadStatus}
                  </div>
                )}

                {/* PDF Yükleme Kartı */}
                <form
                  onSubmit={handleUploadPdf}
                  className="p-6 rounded-2xl border border-neutral-800 bg-neutral-900/50 space-y-4"
                >
                  <h3 className="font-semibold text-base">PDF Dosyası Yükle</h3>
                  <input
                    type="text"
                    value={pdfTitle}
                    onChange={(e) => setPdfTitle(e.target.value)}
                    placeholder="Kaynak başlığı (opsiyonel, boş bırakılırsa dosya adı kullanılır)"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="w-full text-sm text-neutral-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-medium file:bg-neutral-800 file:text-white hover:file:bg-neutral-700"
                  />
                  <button
                    type="submit"
                    disabled={!pdfFile || isUploading}
                    className="px-5 py-2.5 rounded-xl bg-emerald-400 text-neutral-950 font-medium text-sm hover:bg-emerald-300 transition disabled:opacity-50"
                  >
                    {isUploading ? "İşleniyor..." : "PDF Yükle ve Öğret"}
                  </button>
                </form>

                {/* Metin Notu Ekleme Kartı */}
                <form
                  onSubmit={handleAddNote}
                  className="p-6 rounded-2xl border border-neutral-800 bg-neutral-900/50 space-y-4"
                >
                  <h3 className="font-semibold text-base">Metin / Not Bilgisi Ekle</h3>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Konu başlığı (ör. Mezuniyet Projesi)"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                  <textarea
                    rows={4}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Asistanın öğrenmesini istediğin bilgileri buraya yaz..."
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={isUploading}
                    className="px-5 py-2.5 rounded-xl bg-white text-neutral-950 font-medium text-sm hover:bg-neutral-200 transition disabled:opacity-50"
                  >
                    Notu Kaydet
                  </button>
                </form>

                {/* Kayıtlı Kaynaklar Listesi */}
                <div className="p-6 rounded-2xl border border-neutral-800 bg-neutral-900/40 space-y-3">
                  <h3 className="font-semibold">Kayıtlı Kaynaklar ({sources.length})</h3>
                  {sources.length === 0 ? (
                    <p className="text-sm text-neutral-500">Henüz PDF veya not eklenmemiş.</p>
                  ) : (
                    <div className="space-y-2">
                      {sources.map((item) => (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-medium text-sm text-neutral-100">
                              {item.title}{" "}
                              <span className="ml-2 text-[11px] px-2 py-0.5 rounded bg-neutral-800 text-emerald-300 uppercase">
                                {item.type}
                              </span>
                            </div>
                            {item.fileName && (
                              <div className="text-xs text-neutral-500 mt-0.5">{item.fileName}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteSource(item.id)}
                            className="text-xs px-3 py-1.5 rounded-lg bg-rose-950/60 text-rose-300 hover:bg-rose-900/70 transition"
                          >
                            Sil
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}