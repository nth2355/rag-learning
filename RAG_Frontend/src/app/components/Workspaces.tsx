import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Plus, Pencil, Trash2, FolderOpen } from "lucide-react";
import { Workspace, listWorkspaces, createWorkspace, updateWorkspace, deleteWorkspace } from "../services/api";
import { useApp } from "../context/AppContext";

export function Workspaces() {
  const [items, setItems] = useState<Workspace[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useNotificationState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Workspace | "new" | null>(null);
  const [deleting, setDeleting] = useState<Workspace | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const { refreshStats } = useApp();
  async function reload() { setItems(await listWorkspaces()); window.dispatchEvent(new Event("workspaces-updated")); refreshStats(); }
  useEffect(() => { let live = true; listWorkspaces().then(x => { if (live) setItems(x); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy || !editing) return; setBusy(true); setError("");
    try { if (editing === "new") await createWorkspace(name, description); else await updateWorkspace(editing.id, name, description); await reload(); notify.success(editing === "new" ? "Đã tạo góc học tập." : "Đã cập nhật góc học tập."); setEditing(null); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!deleting || busy) return; setBusy(true); setError("");
    try { await deleteWorkspace(deleting.id); await reload(); notify.success("Đã xóa góc học tập. Tài liệu trong kho chung được giữ lại."); setDeleting(null); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="p-4 sm:p-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2>Góc học tập</h2><button className="phase-button" onClick={() => { setEditing("new"); setName(""); setDescription(""); }}><Plus size={16} /> Tạo góc học tập</button></div>

    <input className="phase-input w-full" aria-label="Tìm góc học tập" placeholder="Tìm góc học tập..." value={search} onChange={e => setSearch(e.target.value)} />
    {loading ? <p role="status">Đang tải...</p> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.filter(w => `${w.name} ${w.description}`.toLowerCase().includes(search.toLowerCase())).map(w => <article key={w.id} className="rounded-2xl border bg-card p-5 space-y-3 min-w-0">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-feature-workspaces-subtle text-feature-workspaces"><FolderOpen size={20} strokeWidth={1.75} /></div><Link to={`/workspaces/${w.id}`} className="block font-semibold text-lg break-words hover:underline">{w.name}</Link><p className="text-sm text-muted-foreground break-words">{w.description || "Chưa có mô tả"}</p>
      <p className="text-sm">{w.document_count} tài liệu · {w.activity_count} hoạt động</p><div className="flex gap-4"><button className="flex gap-1 items-center text-sm" onClick={() => { setEditing(w); setName(w.name); setDescription(w.description); }}><Pencil size={16} strokeWidth={1.75} /> Chỉnh sửa</button><button className="flex gap-1 items-center text-sm text-error" onClick={() => setDeleting(w)}><Trash2 size={16} strokeWidth={1.75} /> Xóa</button></div>
    </article>)}</div>}
    {!loading && items.length === 0 && <p>Chưa có góc học tập. Tạo góc mới rồi thêm tài liệu từ kho chung.</p>}
    {(editing || deleting) && <div className="fixed inset-0 z-50 bg-scrim flex items-center justify-center p-4"><div role="dialog" aria-modal="true" aria-label={editing ? "Chỉnh sửa góc học tập" : "Xóa góc học tập"} className="rounded-xl bg-card p-6 w-full max-w-lg space-y-4">
      {editing ? <form onSubmit={save} className="space-y-4"><h3>{editing === "new" ? "Tạo góc học tập" : "Chỉnh sửa góc học tập"}</h3><label className="block">Tên<input autoFocus required maxLength={120} className="phase-input w-full" value={name} onChange={e => setName(e.target.value)} /></label><label className="block">Mô tả<textarea maxLength={4000} className="phase-input w-full" value={description} onChange={e => setDescription(e.target.value)} /></label><div className="flex gap-3"><button className="phase-button" disabled={busy || !name.trim()}>Lưu</button><button type="button" disabled={busy} onClick={() => setEditing(null)}>Hủy</button></div></form> : <><h3>Xóa {deleting?.name}?</h3><p>Hội thoại và lịch sử học trong góc sẽ bị xóa vĩnh viễn. PDF và embedding trong kho chung được giữ lại.</p><div className="flex gap-3"><button className="phase-button" disabled={busy} onClick={remove}>Xóa góc học tập</button><button autoFocus disabled={busy} onClick={() => setDeleting(null)}>Hủy</button></div></>}

    </div></div>}
  </div>;
}
