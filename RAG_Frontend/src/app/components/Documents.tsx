import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { DocumentAssociation } from "./DocumentAssociation";
import { detachDocument } from "../services/api";
import { useState, useRef, useEffect } from "react";
import {
  CloudUpload,
  FileText,
  Trash2,
  Search,
  Filter,
  CheckCircle,
  AlertCircle,
  Clock,
  Download,
  Eye,
  X,
  Plus,
  AlertTriangle,
} from "lucide-react";
import {
  listDocuments,
  uploadDocument,
  deleteDocument,
  getDocumentPdf,
  DocumentInfo,
} from "../services/api";
import { useApp } from "../context/AppContext";

interface Document extends DocumentInfo {
  selected: boolean;
  displaySize: string;
  displayPages: number;
  uploadedAt: string;
  status: "ready" | "processing" | "error";
}

const statusIcon = {
  ready: <CheckCircle size={14} color="var(--success)" />,
  processing: <Clock size={14} color="var(--processing)" />,
  error: <AlertCircle size={14} color="var(--error)" />,
};

const statusLabel = {
  ready: "Sẵn sàng",
  processing: "Đang xử lý",
  error: "Lỗi",
};

const statusColor = {
  ready: { color: "var(--success)", bg: "var(--success-bg)" },
  processing: { color: "var(--processing)", bg: "var(--processing-bg)" },
  error: { color: "var(--error)", bg: "var(--error-bg)" },
};

export function Documents() {
  const { workspaceId, refreshDocuments, refreshStats } = useApp();
  const [docs, setDocs] = useState<Document[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [dragging, setDragging] = useState(false);
  const [deleteTargets, setDeleteTargets] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const deleteInProgress = useRef(false);
  const [deleteProgress, setDeleteProgress] = useState(0);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useNotificationState<string | null>(null);
  const [uploadError, setUploadError] = useNotificationState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; filename: string } | null>(null);
  const [fileBusy, setFileBusy] = useState<string | null>(null);
  const fileRequest = useRef(false);
  const fileAbort = useRef(false);

  useEffect(() => {
    fileAbort.current = false;
    return () => { fileAbort.current = true; };
  }, []);

  useEffect(() => {
    if (!preview) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      URL.revokeObjectURL(preview.url);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [preview]);

  const openPdf = async (doc: Document, download = false) => {
    if (fileRequest.current) return;
    fileRequest.current = true;
    setFileBusy(doc.document_id);
    setError(null);
    try {
      const blob = await getDocumentPdf(doc.document_id, download);
      if (fileAbort.current) return;
      const url = URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement("a");
        link.href = url;
        link.download = doc.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        setPreview({ url, filename: doc.filename });
      }
    } catch (err) {
      if (!fileAbort.current) setError(err instanceof Error ? err.message : "Không thể mở tệp PDF.");
    } finally {
      fileRequest.current = false;
      if (!fileAbort.current) setFileBusy(null);
    }
  };

  // Load documents on mount
  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    try {
      setLoading(true);
      setError(null);
      const apiDocs = await listDocuments(workspaceId);
      const docs: Document[] = apiDocs.map((doc) => ({
        ...doc,
        selected: false,
        displaySize: doc.size_bytes
          ? `${(doc.size_bytes / 1024 / 1024).toFixed(1)} MB`
          : "Unknown",
        displayPages: 0,
        uploadedAt: doc.created_at ? new Date(doc.created_at).toLocaleDateString("vi-VN") : "—",
        status: doc.status === "indexed" ? "ready" : doc.status === "deleting" ? "processing" : (doc.status || "ready"),
      }));
      setDocs(docs);
      refreshDocuments();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load documents"
      );
      console.error("Error loading documents:", err);
    } finally {
      setLoading(false);
    }
  };

  const filtered = docs.filter((d) =>
    d.filename.toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => sort === "name" ? a.filename.localeCompare(b.filename, "vi") : sort === "size" ? (b.size_bytes || 0) - (a.size_bytes || 0) : (b.created_at || "").localeCompare(a.created_at || ""));

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter(
      (f) => f.type === "application/pdf"
    );
    addFiles(files);
  };

  const addFiles = async (files: File[]) => {
    if (files.length === 0 || uploading || deleteInProgress.current) return;

    setUploading(true);
    setUploadError(null);
    notify.info(`Đang tải lên và xử lý ${files.length} tài liệu…`);
    let uploaded = 0;

    for (const file of files) {
      try {
        await uploadDocument(file, workspaceId);
        uploaded += 1;
        refreshStats();
        // Reload documents after successful upload
        await loadDocuments();
      } catch (err) {
        setUploadError(
          err instanceof Error
            ? err.message
            : "Failed to upload document"
        );
        console.error("Error uploading document:", err);
      }
    }

    if (uploaded) notify.success(`Đã tải lên ${uploaded}/${files.length} tài liệu.`);
    setUploading(false);
  };

  const handleDelete = async () => {
    if (deleteInProgress.current || uploading || deleteTargets.length === 0) return;
    deleteInProgress.current = true;
    setDeleting(true);
    setDeleteProgress(0);
    setError(null);
    const targets = docs.filter(d => deleteTargets.includes(d.document_id));
    const failures: string[] = [];
    try {
      // Delete sequentially to avoid concurrent writes to local vector storage.
      for (const [index, doc] of targets.entries()) {
        try {
          if (workspaceId) await detachDocument(workspaceId, doc.document_id);
          else await deleteDocument(doc.document_id);
          setDocs(prev => prev.filter(d => d.document_id !== doc.document_id));
        } catch (err) {
          failures.push(`${doc.filename}: ${err instanceof Error ? err.message : "Không thể xóa tài liệu"}`);
        }
        setDeleteProgress(index + 1);
      }
      await refreshDocuments();
      refreshStats();
      if (!failures.length) notify.success(workspaceId ? "Đã gỡ tài liệu khỏi góc học tập." : "Đã xóa tài liệu khỏi kho chung.");
      if (failures.length) {
        setError(`Đã xóa ${targets.length - failures.length}/${targets.length} tài liệu. Không xóa được ${failures.length} tài liệu: ${failures.join("; ")}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật danh sách tài liệu.");
    } finally {
      setDeleteTargets([]);
      setDeleting(false);
      deleteInProgress.current = false;
    }
  };

  const toggleSelect = (id: string) => {
    setDocs((prev) =>
      prev.map((d) =>
        d.document_id === id ? { ...d, selected: !d.selected } : d
      )
    );
  };

  const selectedCount = docs.filter((d) => d.selected).length;

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4"><DocumentAssociation workspaceId={workspaceId} selectedIds={docs.filter(d => d.selected).map(d => Number(d.document_id))} onAdded={loadDocuments} /></div>
      {/* Error alerts */}




      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <p style={{ fontSize: 13, color: "var(--muted-foreground)" }}>
            {docs.length} tài liệu · {docs.filter((d) => d.status === "ready").length} sẵn sàng
          </p>
        </div>
        <button
          onClick={() => fileRef.current?.click()}
          disabled={uploading || deleting}
          className="flex items-center gap-2 rounded-xl px-4 py-2 transition-all"
          style={{
            background: uploading ? "var(--muted)" : "var(--primary)",
            color: uploading ? "var(--muted-foreground)" : "var(--primary-foreground)",
            fontSize: 14,
            fontWeight: 500,
            cursor: uploading ? "not-allowed" : "pointer",
          }}
        >
          <Plus size={16} /> {uploading ? "Uploading..." : "Upload PDF"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf"
          multiple
          disabled={uploading || deleting}
          className="hidden"
          onChange={(e) => addFiles(Array.from(e.target.files ?? []))}
        />
      </div>

      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileRef.current?.click()}
        className="rounded-2xl flex flex-col items-center justify-center gap-3 cursor-pointer transition-all mb-6"
        style={{
          border: `2px dashed ${dragging ? "var(--feature-documents)" : "var(--border)"}`,
          background: dragging ? "var(--muted)" : "var(--card)",
          padding: "36px 24px",
          pointerEvents: uploading || deleting ? "none" : "auto",
          opacity: uploading ? 0.6 : 1,
        }}
      >
        <div
          className="flex items-center justify-center rounded-2xl"
          style={{ width: 56, height: 56, background: "var(--feature-documents-subtle)" }}
        >
          <CloudUpload size={24} strokeWidth={1.75} color="var(--feature-documents)" />
        </div>
        <div className="text-center">
          <div style={{ fontSize: 15, fontWeight: 600, color: "var(--foreground)" }}>
            {dragging ? "Thả file PDF vào đây" : "Kéo & thả file PDF"}
          </div>
          <div style={{ fontSize: 13, color: "var(--muted-foreground)", marginTop: 4 }}>
            hoặc click để chọn file · Hỗ trợ nhiều file · Mặc định 25MB/file
          </div>
        </div>
      </div>

      {/* Search + filter */}
      <div className="flex items-center gap-3 mb-4">
        <div
          className="flex-1 flex items-center gap-2 rounded-xl px-3 py-2.5"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <Search size={15} color="var(--muted-foreground)" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm tài liệu..."
            className="flex-1 bg-transparent outline-none"
            style={{ fontSize: 14, color: "var(--foreground)" }}
          />
          {search && (
            <button onClick={() => setSearch("")}>
              <X size={14} color="var(--muted-foreground)" />
            </button>
          )}
        </div>
        <select className="phase-input max-w-36" aria-label="Sắp xếp tài liệu" value={sort} onChange={e => setSort(e.target.value)}><option value="newest">Mới nhất</option><option value="name">Tên A–Z</option><option value="size">Dung lượng</option></select>
      </div>

      {/* Bulk actions */}
      {selectedCount > 0 && (
        <div
          className="flex items-center gap-3 rounded-xl px-4 py-3 mb-4"
          style={{ background: "var(--muted)", border: "1px solid var(--border)" }}
        >
          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--foreground)" }}>
            {selectedCount} tài liệu được chọn
          </span>
          <button
            onClick={() => setDeleteTargets(docs.filter(d => d.selected).map(d => d.document_id))}
            disabled={uploading || deleting || loading}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors"
            style={{ background: "var(--error)", color: "var(--destructive-foreground)", fontSize: 13 }}
          >
            <Trash2 size={13} /> {workspaceId ? "Gỡ khỏi góc" : "Xóa đã chọn"}
          </button>
          <button
            disabled={deleting}
            onClick={() => setDocs((prev) => prev.map((d) => ({ ...d, selected: false })))}
            style={{ fontSize: 13, color: "var(--feature-documents)", marginLeft: "auto" }}
          >
            Bỏ chọn
          </button>
        </div>
      )}

      {/* Loading state */}
      {loading && !error ? (
        <div
          className="rounded-2xl overflow-x-auto"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <div style={{ padding: "48px", textAlign: "center", color: "var(--muted-foreground)" }}>
            Loading documents...
          </div>
        </div>
      ) : (
        <>
          {/* Document table */}
          <div
            className="rounded-2xl overflow-x-auto"
            style={{ background: "var(--card)", border: "1px solid var(--border)" }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr
                  style={{
                    borderBottom: "1px solid var(--border)",
                    background: "var(--muted)",
                  }}
                >
                  <th
                    style={{
                      padding: "10px 16px",
                      textAlign: "left",
                      fontSize: 12,
                      color: "var(--muted-foreground)",
                      fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả tài liệu đang hiển thị"
                      disabled={deleting || filtered.length === 0}
                      checked={filtered.length > 0 && filtered.every(d => d.selected)}
                      onChange={(e) =>
                        setDocs((prev) =>
                          prev.map((d) => filtered.some(f => f.document_id === d.document_id) ? { ...d, selected: e.target.checked } : d)
                        )
                      }
                    />
                  </th>
                  <th
                    style={{
                      padding: "10px 16px",
                      textAlign: "left",
                      fontSize: 12,
                      color: "var(--muted-foreground)",
                      fontWeight: 500,
                    }}
                  >
                    Tên tài liệu
                  </th>
                  <th
                    style={{
                      padding: "10px 16px",
                      textAlign: "left",
                      fontSize: 12,
                      color: "var(--muted-foreground)",
                      fontWeight: 500,
                    }}
                  >
                    Kích thước
                  </th>
                  <th
                    style={{
                      padding: "10px 16px",
                      textAlign: "left",
                      fontSize: 12,
                      color: "var(--muted-foreground)",
                      fontWeight: 500,
                    }}
                  >
                    Ngày upload
                  </th>
                  <th
                    style={{
                      padding: "10px 16px",
                      textAlign: "left",
                      fontSize: 12,
                      color: "var(--muted-foreground)",
                      fontWeight: 500,
                    }}
                  >
                    Trạng thái
                  </th>
                  <th
                    style={{
                      padding: "10px 16px",
                      textAlign: "right",
                      fontSize: 12,
                      color: "var(--muted-foreground)",
                      fontWeight: 500,
                    }}
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((doc) => (
                  <tr
                    key={doc.document_id}
                    style={{
                      borderBottom: "1px solid var(--border)",
                      background: doc.selected ? "var(--background)" : "transparent",
                      transition: "background 0.15s",
                    }}
                    className="hover:bg-muted/30"
                  >
                    <td style={{ padding: "12px 16px" }}>
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${doc.filename}`}
                        disabled={deleting}
                        checked={doc.selected}
                        onChange={() => toggleSelect(doc.document_id)}
                      />
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      <div className="flex items-center gap-3">
                        <div
                          className="flex items-center justify-center rounded-lg shrink-0"
                          style={{ width: 34, height: 34, background: "var(--muted)" }}
                        >
                          <FileText size={16} color="var(--feature-documents)" />
                        </div>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 500,
                            color: "var(--foreground)",
                          }}
                        >
                          {doc.filename}
                          <span className="block text-xs text-muted-foreground">{doc.workspaces?.map(w => w.name).join(", ") || "Chưa gán góc học tập"}</span>
                        </span>
                      </div>
                    </td>
                    <td
                      style={{
                        padding: "12px 16px",
                        fontSize: 13,
                        color: "var(--muted-foreground)",
                      }}
                    >
                      {doc.displaySize}
                    </td>
                    <td
                      style={{
                        padding: "12px 16px",
                        fontSize: 13,
                        color: "var(--muted-foreground)",
                      }}
                    >
                      {doc.uploadedAt}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      <span
                        className="flex items-center gap-1.5 w-fit rounded-full px-2.5 py-1"
                        style={{
                          fontSize: 12,
                          color: statusColor[doc.status].color,
                          background:
                            statusColor[doc.status].bg,
                        }}
                      >
                        {doc.status === "ready" ? (
                          <CheckCircle size={14} />
                        ) : (
                          <Clock size={14} />
                        )}
                        {statusLabel[doc.status]}
                      </span>
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openPdf(doc)}
                          disabled={fileBusy !== null || deleting}
                          className="p-1.5 rounded-lg transition-colors hover:bg-muted"
                          title="Xem"
                        >
                          <Eye size={15} color="var(--muted-foreground)" />
                        </button>
                        <button
                          onClick={() => openPdf(doc, true)}
                          disabled={fileBusy !== null || deleting}
                          className="p-1.5 rounded-lg transition-colors hover:bg-muted"
                          title="Tải xuống"
                        >
                          <Download size={15} color="var(--muted-foreground)" />
                        </button>
                        <button
                          onClick={() => setDeleteTargets([doc.document_id])}
                          disabled={uploading || deleting}
                          className="p-1.5 rounded-lg transition-colors hover:bg-error-bg"
                          title={workspaceId ? "Gỡ khỏi góc" : "Xóa vĩnh viễn khỏi kho"}
                        >
                          <Trash2 size={15} color="var(--error)" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      style={{
                        padding: "48px",
                        textAlign: "center",
                        color: "var(--muted-foreground)",
                        fontSize: 14,
                      }}
                    >
                      {docs.length === 0
                        ? "No documents yet. Upload one to get started."
                        : "No documents found matching your search."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {fileBusy && <p role="status" className="mt-3 text-sm">Đang tải PDF...</p>}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" onClick={() => setPreview(null)}>
          <div role="dialog" aria-modal="true" aria-label={`Xem ${preview.filename}`} className="flex h-[90vh] w-full max-w-6xl flex-col rounded-xl overflow-hidden" style={{ background: "var(--card)" }} onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 p-3">
              <span className="truncate">{preview.filename}</span>
              <div className="flex items-center gap-4 shrink-0">
                <a href={preview.url} download={preview.filename} className="flex items-center gap-2"><Download size={16} /> Tải xuống</a>
                <button autoFocus onClick={() => setPreview(null)} aria-label="Đóng xem PDF"><X size={20} /></button>
              </div>
            </div>
            <iframe title={`PDF: ${preview.filename}`} src={preview.url} className="w-full flex-1 border-0" />
          </div>
        </div>
      )}
      {/* Delete confirmation modal */}
      {deleteTargets.length > 0 && (
        <div
          className="fixed inset-0 flex items-center justify-center z-50"
          style={{ background: "var(--scrim)" }}
          onClick={() => { if (!deleting) setDeleteTargets([]); }}
        >
          <div
            className="rounded-2xl p-6 w-full max-w-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-documents-title"
            style={{ background: "var(--card)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-center mb-4"
              style={{ width: 48, height: 48, background: "var(--error-bg)", borderRadius: 12 }}
            >
              <Trash2 size={22} color="var(--error)" />
            </div>
            <h3
              id="delete-documents-title"
              style={{
                fontSize: 16,
                fontWeight: 600,
                color: "var(--foreground)",
                marginBottom: 8,
              }}
            >
              {workspaceId ? "Gỡ khỏi góc" : "Xóa vĩnh viễn"} {deleteTargets.length} tài liệu?
            </h3>
            <p
              style={{
                fontSize: 13,
                color: "var(--muted-foreground)",
                marginBottom: 20,
              }}
            >
              {workspaceId ? "Chỉ gỡ liên kết khỏi góc hiện tại. PDF, embedding và các góc khác được giữ nguyên." : "Xóa vĩnh viễn PDF, embedding và liên kết trong tất cả góc học tập. Lịch sử vẫn giữ nội dung; nguồn đã xóa không thể mở lại."}
            </p>
            <ul className="mb-4 max-h-40 overflow-y-auto text-sm">
              {docs.filter(d => deleteTargets.includes(d.document_id)).map(d => (
                <li key={d.document_id} className="break-all">{d.filename}</li>
              ))}
            </ul>
            {deleting && <p role="status" className="mb-4 text-sm">Đang xóa {deleteProgress}/{deleteTargets.length} tài liệu...</p>}
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteTargets([])}
                disabled={deleting}
                className="flex-1 rounded-xl py-2.5 transition-colors"
                style={{
                  background: "var(--muted)",
                  fontSize: 14,
                  fontWeight: 500,
                  color: "var(--foreground)",
                }}
              >
                Hủy
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 rounded-xl py-2.5 transition-colors"
                style={{ background: "var(--error)", color: "var(--destructive-foreground)", fontSize: 14, fontWeight: 500 }}
              >
                {deleting ? "Đang xóa..." : `Xóa ${deleteTargets.length} tài liệu`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
