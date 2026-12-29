import { useNotificationState } from "../hooks/useNotificationState";
import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useParams } from "react-router";
import { AppContext, useApp, ChatMessage } from "../context/AppContext";
import { Workspace, DocumentInfo, DashboardStats, getWorkspace, listDocuments, getDashboardStats } from "../services/api";
import { ClipboardList, FileText, FolderOpen, History, Layers, LayoutDashboard, MessageSquare, Sparkles } from "lucide-react";
import type { ElementType } from "react";

export function WorkspaceShell() {
  const { workspaceId } = useParams();
  return <WorkspaceScope key={workspaceId} id={Number(workspaceId)} />;
}

function WorkspaceScope({ id }: { id: number }) {
  const outer = useApp();
  const location = useLocation();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [docs, setDocs] = useState<DocumentInfo[]>([]);
  const [stats, setStats] = useState<DashboardStats>({ totalQuestions: 0, totalQuizzes: 0, totalFlashcards: 0, recentActivity: [], chartData: [] });
  const [selected, setSelected] = useState<number[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [error, setError] = useNotificationState<string>("");
  const [loading, setLoading] = useState(true);
  const refreshDocuments = useCallback(async () => { const d = await listDocuments(id); setDocs(d); setSelected(s => s.filter(i => d.some(doc => Number(doc.document_id) === i))); }, [id]);
  const refreshStats = useCallback(() => { getDashboardStats(id).then(setStats).catch(e => setError(e.message)); }, [id]);
  useEffect(() => {
    let live = true;
    Promise.all([getWorkspace(id), listDocuments(id), getDashboardStats(id)]).then(([w, d, s]) => { if (live) { setWorkspace(w); setDocs(d); setStats(s); } }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);
  useEffect(() => { refreshStats(); }, [location.pathname, refreshStats]);
  if (loading) return <p className="p-6" role="status">Đang tải góc học tập...</p>;
  if (!workspace) return <p className="p-6 text-error" role="alert">{error || "Không tìm thấy góc học tập."}</p>;
  const ready = docs.filter(d => ["ready", "indexed"].includes(d.status || "ready"));
  const selectedDoc = selected.length === 1 ? docs.find(d => Number(d.document_id) === selected[0])?.filename || "Tất cả tài liệu" : "Tất cả tài liệu";
  return <AppContext.Provider value={{ ...outer, workspaceId: id, workspaceName: workspace.name, documentsList: ready, loadingDocuments: false,
    dataError: error,
    selectedDoc, setSelectedDoc: name => setSelected(name === "Tất cả tài liệu" ? [] : ready.filter(d => d.filename === name).map(d => Number(d.document_id))),
    selectedDocumentIds: selected, setSelectedDocumentIds: setSelected, refreshDocuments, stats, refreshStats, chatHistory, setChatHistory }}>
    <div className="border-b bg-card px-4 sm:px-6 pt-4">
      <div className="flex items-start gap-3 pb-3 min-w-0"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-feature-workspaces-subtle text-feature-workspaces"><FolderOpen size={20} strokeWidth={1.75} /></div><div className="min-w-0"><h2 className="break-words text-xl">{workspace.name}</h2>{workspace.description && <p className="mt-1 text-sm text-muted-foreground break-words">{workspace.description}</p>}</div></div>
      <nav className="flex gap-1 overflow-x-auto" aria-label="Chức năng góc học tập">{([
        ["", "Tổng quan", LayoutDashboard],
        ["documents", "Tài liệu", FileText],
        ["chat", "Chat AI", MessageSquare],
        ["summarize", "Tóm tắt", Sparkles],
        ["quiz", "Quiz", ClipboardList],
        ["flashcards", "Flashcard", Layers],
        ["history", "Lịch sử", History],
      ] as [string, string, ElementType][]).map(([path, name, Icon]) => <NavLink key={String(path)} end to={`/workspaces/${id}${path ? `/${String(path)}` : ""}`} className={({ isActive }) => `flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm transition-colors duration-150 ${isActive ? "border-feature-workspaces font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}><Icon size={16} strokeWidth={1.75} />{name}</NavLink>)}</nav>

    </div><Outlet key={location.pathname} />
  </AppContext.Provider>;
}

export function DocumentScope() {
  const { workspaceName, documentsList, selectedDocumentIds, setSelectedDocumentIds } = useApp();
  return <fieldset className="rounded-xl border p-3 space-y-2 min-w-0"><legend className="text-sm px-1">Phạm vi tài liệu · {workspaceName}</legend>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={!selectedDocumentIds.length} onChange={() => setSelectedDocumentIds([])} />Tất cả tài liệu trong góc</label>
    <div className="max-h-40 overflow-auto space-y-2">{documentsList.map(d => { const id = Number(d.document_id); return <label key={id} className="flex items-start gap-2 text-sm break-all"><input type="checkbox" checked={selectedDocumentIds.includes(id)} onChange={e => setSelectedDocumentIds(e.target.checked ? [...selectedDocumentIds, id] : selectedDocumentIds.filter(i => i !== id))} />{d.filename}</label>; })}</div>
    {!documentsList.length && <p className="text-sm text-muted-foreground">Chưa có tài liệu sẵn sàng. Thêm PDF vào góc để bắt đầu.</p>}
  </fieldset>;
}
