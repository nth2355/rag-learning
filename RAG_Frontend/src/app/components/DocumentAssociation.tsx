import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { useEffect, useState } from "react";
import { attachDocuments, listDocuments, listWorkspaces, DocumentInfo, Workspace } from "../services/api";

export function DocumentAssociation({ workspaceId, selectedIds = [], onAdded }: { workspaceId?: number; selectedIds?: number[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [target, setTarget] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useNotificationState<string>("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => { if (!open) return; let live = true; setLoading(true); setError(""); setSelected([]); Promise.all([listDocuments(), listWorkspaces()]).then(([d, w]) => { if (live) { setDocuments(d); setWorkspaces(w); setTarget(String(workspaceId || w[0]?.id || "")); } }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, [open, workspaceId]);
  async function add() { if (busy) return; setBusy(true); setError(""); try { await attachDocuments(Number(target), workspaceId ? selected : selectedIds); await onAdded(); notify.success("Đã thêm tài liệu vào góc học tập."); setOpen(false); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  return <><button className="phase-button" disabled={!workspaceId && !selectedIds.length} onClick={() => setOpen(true)}>{workspaceId ? "Thêm từ kho tài liệu" : "Thêm tài liệu đã chọn vào góc"}</button>
    {open && <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center"><div className="bg-card rounded-2xl p-5 w-full max-w-lg space-y-4" role="dialog" aria-modal="true" aria-label="Thêm tài liệu vào góc">
      <h3>{workspaceId ? "Chọn tài liệu từ kho chung" : `Thêm ${selectedIds.length} tài liệu vào góc`}</h3>
      {loading ? <p role="status">Đang tải...</p> : workspaceId ? <><input autoFocus className="phase-input w-full" placeholder="Tìm tài liệu..." aria-label="Tìm tài liệu trong kho" value={search} onChange={e => setSearch(e.target.value)} /><div className="max-h-64 overflow-auto space-y-3">{documents.filter(d => !d.workspaces?.some(w => w.id === workspaceId) && d.filename.toLowerCase().includes(search.toLowerCase())).map(d => <label key={d.document_id} className="flex items-start gap-2 break-all"><input type="checkbox" checked={selected.includes(Number(d.document_id))} onChange={e => setSelected(ids => e.target.checked ? [...ids, Number(d.document_id)] : ids.filter(id => id !== Number(d.document_id)))} />{d.filename} · {d.status}</label>)}</div></> : <label>Góc học tập<select className="phase-input w-full" value={target} onChange={e => setTarget(e.target.value)}>{workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select>{!workspaces.length && <p>Hãy tạo góc học tập trước.</p>}</label>}
      <div className="flex gap-3"><button className="phase-button" disabled={busy || loading || !target || (workspaceId ? !selected.length : !selectedIds.length)} onClick={add}>Thêm tài liệu</button><button disabled={busy} onClick={() => setOpen(false)}>Hủy</button></div>
    </div></div>}</>;
}
