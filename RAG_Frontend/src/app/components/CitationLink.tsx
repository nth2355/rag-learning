import { useNotificationState } from "../hooks/useNotificationState";
import { useEffect, useRef, useState } from "react";
import { getDocumentPdf } from "../services/api";
import { useApp } from "../context/AppContext";
import { Download, Quote, X } from "lucide-react";

export function CitationLink({ citation }: { citation: { deleted?: boolean; document_id?: string | null; filename: string; page: number; source_marker?: string } }) {
  const { documentsList } = useApp();
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useNotificationState<string | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!url) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setUrl(null); };
    window.addEventListener("keydown", escape);
    return () => { URL.revokeObjectURL(url); window.removeEventListener("keydown", escape); };
  }, [url]);
  const open = async () => {
    if (busy.current || citation.deleted) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const matches = documentsList.filter(doc => doc.filename === citation.filename);
      const id = citation.document_id || (matches.length === 1 ? matches[0].document_id : null);
      if (!id) throw new Error("Không tìm thấy tài liệu nguồn. Tài liệu có thể đã bị xóa.");
      const blob = await getDocumentPdf(id);
      if (mounted.current) setUrl(URL.createObjectURL(blob));
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : "Không thể mở nguồn.");
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  };
  const page = Number.isInteger(citation.page) && citation.page > 0 ? citation.page : 1;
  return <>
    <button type="button" onClick={open} disabled={loading || citation.deleted} className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs font-medium underline transition-colors duration-150" style={{ color: "var(--feature-documents)" }} aria-label={`Mở ${citation.filename}, trang ${page}`}>
      <Quote size={14} strokeWidth={1.75} />
      {loading ? "Đang mở nguồn..." : `${citation.source_marker ? `[${citation.source_marker}] ` : ""}${citation.filename} · tr.${page}${citation.deleted ? " · Nguồn đã xóa" : ""}`}
    </button>

    {url && <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "var(--scrim)" }} onClick={() => setUrl(null)}>
      <div role="dialog" aria-modal="true" aria-label={`Nguồn: ${citation.filename}`} className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl" style={{ background: "var(--card)" }} onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 p-3 text-sm">
          <span className="truncate">{citation.filename} · trang {page}</span>
          <div className="flex shrink-0 gap-4">
            <a href={url} download={citation.filename} className="inline-flex items-center gap-2"><Download size={16} strokeWidth={1.75} />Tải xuống</a>
            <button autoFocus onClick={() => setUrl(null)} aria-label="Đóng nguồn PDF" title="Đóng" className="inline-flex items-center gap-2"><X size={16} strokeWidth={1.75} />Đóng</button>
          </div>
        </div>
        <iframe title={`Nguồn ${citation.filename}, trang ${page}`} src={`${url}#page=${page}`} className="w-full flex-1 border-0" />
      </div>
    </div>}
  </>;
}
