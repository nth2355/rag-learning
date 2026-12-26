import { useNotificationState } from "../hooks/useNotificationState";
import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useParams } from "react-router";
import { AppContext, useApp, ChatMessage } from "../context/AppContext";
import { Workspace, DocumentInfo, DashboardStats, getWorkspace, listDocuments, getDashboardStats } from "../services/api";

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
  if (!workspace) return <p className="p-6 text-red-700" role="alert">{error || "Không tìm thấy góc học tập."}</p>;
  const ready = docs.filter(d => ["ready", "indexed"].includes(d.status || "ready"));
  const selectedDoc = selected.length === 1 ? docs.find(d => Number(d.document_id) === selected[0])?.filename || "Tất cả tài liệu" : "Tất cả tài liệu";
  return <AppContext.Provider value={{ ...outer, workspaceId: id, workspaceName: workspace.name, documentsList: ready, loadingDocuments: false,
    dataError: error,
    selectedDoc, setSelectedDoc: name => setSelected(name === "Tất cả tài liệu" ? [] : ready.filter(d => d.filename === name).map(d => Number(d.document_id))),
    selectedDocumentIds: selected, setSelectedDocumentIds: setSelected, refreshDocuments, stats, refreshStats, chatHistory, setChatHistory }}>
    <div className="p-4 border-b bg-card space-y-3"><h2 className="break-words">{workspace.name}</h2><p className="text-sm text-muted-foreground">{workspace.description}</p>
      <nav className="flex flex-wrap gap-2" aria-label="Chức năng góc học tập">{[["", "Tổng quan"], ["documents", "Tài liệu"], ["chat", "Chat AI"], ["summarize", "Tóm tắt"], ["quiz", "Quiz"], ["flashcards", "Flashcard"], ["history", "Lịch sử"]].map(([path, name]) => <NavLink key={path} end to={`/workspaces/${id}${path ? `/${path}` : ""}`} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm ${isActive ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{name}</NavLink>)}</nav>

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
