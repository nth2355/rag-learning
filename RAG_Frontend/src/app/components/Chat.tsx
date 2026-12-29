import { MotionBox } from "../motion";
import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { DocumentScope } from "./WorkspaceShell";
import { useSearchParams } from "react-router";
import {
    AlertTriangle,
    BookOpen,
    Sparkles,
    CheckCheck,
    ChevronDown,
    Copy,
    ExternalLink,
    FileText,
    Loader2,
    RefreshCw,
    Send,
    Trash2,
    User,
    PanelLeft,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { askQuestion, listConversations, createConversation, renameConversation, deleteConversation, getMessages, Conversation } from "../services/api";
import { useApp, ChatMessage } from "../context/AppContext";
import { CitationLink } from "./CitationLink";

interface Citation {
  document_id?: string | null;
  source_marker: string;
  filename: string;
  page: number;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  timestamp: string | Date;
}

export function Chat() {
  const { workspaceId, selectedDocumentIds, selectedDoc, setSelectedDoc, documentsList, chatHistory, setChatHistory, refreshStats } = useApp();
  const messages = chatHistory;
  const setMessages = setChatHistory;

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useNotificationState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [params, setParams] = useSearchParams();
  const conversationId = Number(params.get("conversation")) || undefined;
  const [search, setSearch] = useState("");
  const [conversationsOpen, setConversationsOpen] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const refreshConversations = async () => { if (workspaceId) setConversations(await listConversations(workspaceId)); };
  useEffect(() => { let live = true; if (workspaceId) listConversations(workspaceId).then(c => { if (live) setConversations(c); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [workspaceId]);
  useEffect(() => {
    let live = true; setMessages([]); setError(null);
    if (!conversationId) { setRestoring(false); return; }
    setRestoring(true);
    getMessages(conversationId).then(m => { if (live) setMessages(m); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setRestoring(false); });
    return () => { live = false; };
  }, [conversationId]);
  const newConversation = async () => {
    if (!workspaceId || loading) return;
    try { const c = await createConversation(workspaceId); await refreshConversations(); setParams({ conversation: String(c.id) }); notify.success("Đã tạo hội thoại mới."); }
    catch (e) { setError((e as Error).message); }
  };
  const editConversation = async (c: Conversation, remove = false) => {
    if (loading) return;
    try {
      if (remove) { if (!window.confirm("Xóa vĩnh viễn hội thoại và các tin nhắn?")) return; await deleteConversation(c.id); if (c.id === conversationId) setParams({}); }
      else { const title = window.prompt("Tên hội thoại", c.title); if (!title?.trim()) return; await renameConversation(c.id, title.trim()); }
      await refreshConversations(); refreshStats(); notify.success(remove ? "Đã xóa hội thoại." : "Đã đổi tên hội thoại.");
    } catch (e) { setError((e as Error).message); }
  };


  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const sendMessage = async (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || loading || restoring || !workspaceId || !documentsList.length) return;
    setInput("");

    setLoading(true);
    setError(null);

    try {
      const response = await askQuestion({ question: q, workspace_id: workspaceId, conversation_id: conversationId,
        document_ids: selectedDocumentIds.length ? selectedDocumentIds : undefined });
      if (!active.current) return;
      if (response.conversation_id) {
        if (response.conversation_id !== conversationId) setParams({ conversation: String(response.conversation_id) });
        else setMessages(await getMessages(response.conversation_id));
      }
      if (!active.current) return;
      await refreshConversations();
      // Backend statistics
      refreshStats();
    } catch (err) {
      if (!active.current) return;
      setInput(q);
      const errorMessage =
        err instanceof Error ? err.message : "Failed to get response";
      setError(errorMessage);
      console.error("Error sending message:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      notify.success("Đã sao chép câu trả lời.");
      setTimeout(() => setCopied(null), 2000);
    } catch { setError("Không thể sao chép. Hãy kiểm tra quyền truy cập clipboard."); }
  };

  const formatTime = (d: string | Date) => {
    const date = typeof d === "string" ? new Date(d) : d;
    return date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  };
  const latestCitations = messages.flatMap(message => message.citations || []).slice(-8);

  return (
    <div className="grid min-h-[65vh] md:h-[calc(100vh-220px)] grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_220px]">
      <aside className={`${conversationsOpen ? "block" : "hidden"} md:block w-full min-w-0 border-b md:border-b-0 md:border-r bg-card p-4 space-y-3 overflow-y-auto`}>
        <div className="flex items-center justify-between"><span className="text-sm font-semibold">Hội thoại</span><button type="button" className="md:hidden rounded-lg p-2 text-muted-foreground" aria-label="Ẩn danh sách hội thoại" onClick={() => setConversationsOpen(false)}><PanelLeft size={16} strokeWidth={1.75} /></button></div>
        <button className="phase-button w-full" disabled={loading} onClick={newConversation}>Hội thoại mới</button>
        <input className="phase-input w-full" aria-label="Tìm hội thoại" placeholder="Tìm hội thoại..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="max-h-48 md:max-h-72 overflow-auto space-y-2">{conversations.filter(c => c.title.toLowerCase().includes(search.toLowerCase())).map(c => <div key={c.id} className={`rounded-xl p-2 border ${c.id === conversationId ? "bg-muted" : ""}`}>
          <button disabled={loading} className="text-left text-sm w-full truncate" onClick={() => setParams({ conversation: String(c.id) })}>{c.title}</button>
          <div className="flex gap-3 text-xs mt-1"><button disabled={loading} onClick={() => editConversation(c)}>Đổi tên</button><button disabled={loading} className="text-error" onClick={() => editConversation(c, true)}>Xóa</button></div>
        </div>)}</div>
        {!conversations.length && <p className="text-sm text-muted-foreground">Chưa có hội thoại.</p>}
        <DocumentScope />
        {restoring && <p role="status">Đang khôi phục hội thoại...</p>}

      </aside>

      {/* Chat main */}
      <div className="flex flex-col flex-1 min-w-0">
        <button type="button" className={`${conversationsOpen ? "hidden" : "flex"} md:hidden md:invisible shrink-0 items-center gap-2 border-b px-4 py-2 text-sm text-muted-foreground`} onClick={() => setConversationsOpen(true)}><PanelLeft size={16} strokeWidth={1.75} />Danh sách hội thoại</button>
        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-center">
              <div className="flex items-center justify-center rounded-2xl" style={{ width: 64, height: 64, background: "var(--feature-ai-subtle)" }}>
                <Sparkles size={28} color="var(--feature-ai)" />
              </div>
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 600, color: "var(--foreground)", marginBottom: 8 }}>Chat với AI</h3>
                <p style={{ fontSize: 14, color: "var(--muted-foreground)", maxWidth: 380 }}>
                  Hỏi bất kỳ câu hỏi nào về tài liệu của bạn. AI sẽ trả lời dựa trên nội dung tài liệu và cung cấp nguồn tham chiếu.
                </p>
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <MotionBox key={msg.id} preset="message" className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {msg.role === "assistant" && (
                <div className="flex items-center justify-center rounded-xl shrink-0 mt-1" style={{ width: 32, height: 32, background: "var(--feature-ai-subtle)" }}>
                  <Sparkles size={16} color="var(--feature-ai)" />
                </div>
              )}

              <div style={{ maxWidth: "85%", overflowWrap: "anywhere" }}>
                <div
                  className="rounded-2xl px-4 py-3"
                  style={{
                    background: msg.role === "user" ? "var(--primary)" : "var(--card)",
                    color: msg.role === "user" ? "var(--primary-foreground)" : "var(--foreground)",
                    border: msg.role === "assistant" ? "1px solid var(--border)" : "none",
                  }}
                >
                  <pre style={{ fontSize: msg.role === "assistant" ? 15 : 14, lineHeight: msg.role === "assistant" ? 1.8 : 1.6, whiteSpace: "pre-wrap", fontFamily: "var(--font-sans)", margin: 0 }}>
                    {msg.content}
                  </pre>
                </div>

                {msg.document_ids && <p className="text-xs text-muted-foreground mt-1">Phạm vi đã dùng: {msg.document_ids.map(id => documentsList.find(d => Number(d.document_id) === id)?.filename || `Tài liệu #${id}`).join(", ")}</p>}
                {/* Citations */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {msg.citations.map((c, i) => (
                      <CitationLink key={i} citation={c} />
                    ))}
                  </div>
                )}

                {/* Actions */}
                {msg.role === "assistant" && (
                  <div className="flex items-center gap-1 mt-2">
                    <button
                      onClick={() => copyText(msg.id, msg.content)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-muted"
                      style={{
                        fontSize: 12,
                        color: "var(--muted-foreground)",
                      }}
                    >
                      {copied === msg.id ? (
                        <CheckCheck size={12} color="var(--success)" />
                      ) : (
                        <Copy size={12} />
                      )}
                      {copied === msg.id ? "Đã sao chép" : "Sao chép"}
                    </button>
                    <button
                      onClick={() => {
                        const msgIndex = messages.indexOf(msg);
                        if (msgIndex > 0 && messages[msgIndex - 1].role === "user") {
                          sendMessage(messages[msgIndex - 1].content);
                        }
                      }}
                      disabled={loading}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-muted"
                      style={{
                        fontSize: 12,
                        color: "var(--muted-foreground)",
                        cursor: loading ? "not-allowed" : "pointer",
                        opacity: loading ? 0.6 : 1,
                      }}
                    >
                      <RefreshCw size={12} /> Tạo lại
                    </button>
                    <span
                      style={{
                        fontSize: 12,
                        color: "var(--muted-foreground)",
                        marginLeft: "auto",
                      }}
                    >
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>
                )}

                {msg.role === "user" && (
                  <div className="flex justify-end mt-1">
                    <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>{formatTime(msg.timestamp)}</span>
                  </div>
                )}
              </div>

              {msg.role === "user" && (
                <div className="flex items-center justify-center rounded-xl shrink-0 mt-1" style={{ width: 32, height: 32, background: "var(--primary)" }}>
                  <User size={16} color="var(--primary-foreground)" />
                </div>
              )}
            </MotionBox>
          ))}

          {loading && (
            <div className="flex gap-3 justify-start">
              <div className="flex items-center justify-center rounded-xl shrink-0" style={{ width: 32, height: 32, background: "var(--feature-ai-subtle)" }}>
                <Sparkles size={16} color="var(--feature-ai)" />
              </div>
              <div className="rounded-2xl px-4 py-3 flex items-center gap-2" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
                <Loader2 size={14} color="var(--processing)" className="animate-spin" />
                <span style={{ fontSize: 13, color: "var(--muted-foreground)" }}>Đang suy nghĩ...</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="shrink-0 p-4" style={{ borderTop: "1px solid var(--border)", background: "var(--card)" }}>
          <div className="flex items-end gap-3 rounded-2xl px-4 py-3" style={{ background: "var(--background)", border: "1px solid var(--border)" }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Hỏi về tài liệu của bạn... (Enter để gửi, Shift+Enter xuống dòng)"
              rows={1}
              className="flex-1 resize-none bg-transparent outline-none"
              style={{ fontSize: 14, color: "var(--foreground)", maxHeight: 120, lineHeight: 1.5 }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={!input.trim() || loading || restoring || !documentsList.length}
              className="flex items-center justify-center rounded-xl shrink-0 transition-all"
              style={{
                width: 40,
                height: 40,
                background: input.trim() && !loading ? "var(--primary)" : "var(--muted)",
                cursor: input.trim() && !loading ? "pointer" : "not-allowed",
              }}
            >
              <Send size={16} color={input.trim() && !loading ? "var(--primary-foreground)" : "var(--muted-foreground)"} />
            </button>
          </div>
          <div style={{ fontSize: 12, color: "var(--muted-foreground)", textAlign: "center", marginTop: 8 }}>
            AI có thể mắc sai sót. Hãy xác minh thông tin từ nguồn gốc tài liệu.
          </div>
        </div>
      </div>
      <aside className="hidden xl:block min-w-0 border-l bg-card p-4 overflow-y-auto" aria-label="Ngữ cảnh hội thoại">
        <h3 className="mb-3 text-sm font-semibold">Ngữ cảnh</h3>
        <DocumentScope />
        <div className="mt-4">
          <h4 className="mb-2 text-xs font-semibold text-muted-foreground">Nguồn gần đây</h4>
          {latestCitations.length > 0 ? <div className="space-y-2">{latestCitations.map((citation, index) => <CitationLink key={`${citation.filename}-${citation.page}-${index}`} citation={citation} />)}</div> : <p className="text-xs text-muted-foreground">Chưa có nguồn trích dẫn.</p>}
        </div>
      </aside>
    </div>
  );
}
