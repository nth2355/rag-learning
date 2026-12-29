import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { DocumentScope } from "./WorkspaceShell";
import { ExportResults } from "./ExportResults";
import {
  AlertTriangle,
  BookMarked,
  CheckCheck,
  ChevronDown,
  Copy,
  FileText,
  List,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  summarizeDocument,
  Summary as SummaryResponse
} from "../services/api";
import { useApp } from "../context/AppContext";
import { CitationLink } from "./CitationLink";

const LENGTHS = [
  { value: "short", label: "Ngắn gọn", desc: "~100 từ" },
  { value: "medium", label: "Trung bình", desc: "~300 từ" },
  { value: "long", label: "Chi tiết", desc: "~600 từ" },
];

const FOCUSES = [
  "Tổng quan",
  "Khái niệm chính",
  "Ví dụ thực tế",
  "Ứng dụng",
  "So sánh",
  "Kết luận",
];

function StructuredSummary({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-2 text-[14px] leading-7">
      {lines.map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) return <div key={index} className="h-2" />;

        if (line.startsWith("- ")) {
          return (
            <div key={index} className="flex items-start gap-3">
              <span className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-feature-summary" />
              <span className="break-words">{line.slice(2)}</span>
            </div>
          );
        }

        const isHeading = line.length <= 80 && (
          line === line.toUpperCase()
          || line.endsWith(":")
        );
        if (isHeading) {
          return (
            <h4 key={index} className="pt-2 text-[13px] font-semibold">
              {line.replace(/:$/, "")}
            </h4>
          );
        }

        return <p key={index} className="break-words">{line}</p>;
      })}
    </div>
  );
}

export function Summarize() {
  const { workspaceId, selectedDocumentIds, selectedDoc, setSelectedDoc, documentsList, refreshStats } = useApp();
  const [length, setLength] = useState("medium");
  const [focus, setFocus] = useState("Tổng quan");
  const [customPrompt, setCustomPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useNotificationState<string | null>(null);

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setSummary(null);

    try {
      const result = await summarizeDocument({
        workspace_id: workspaceId,
        document_ids: selectedDocumentIds.length ? selectedDocumentIds : undefined,
        instructions: customPrompt || undefined,
        length: length as "short" | "medium" | "long",
        focus,
      });
      setSummary(result);
      notify.success("Đã tạo bản tóm tắt.");
      refreshStats();
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Failed to generate summary";
      setError(errorMessage);
      console.error("Error generating summary:", err);
    } finally {
      setLoading(false);
    }
  };

  const copyAll = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary.summary);
      setCopied(true);
      notify.success("Đã sao chép bản tóm tắt.");
      setTimeout(() => setCopied(false), 2000);
    } catch { setError("Không thể sao chép. Hãy kiểm tra quyền truy cập clipboard."); }
  };

  return (
    <div className="p-4 sm:p-6 flex flex-col lg:flex-row gap-6" style={{ minHeight: "calc(100vh - 60px)" }}>
      {/* Config panel */}
      <div className="shrink-0 space-y-5 w-full lg:w-[280px]">


        {/* Document selector */}
        <div
          className="rounded-2xl p-4 space-y-3"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <h3
            className="flex items-center gap-2"
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "var(--foreground)",
            }}
          >
            <FileText size={15} color="var(--feature-documents)" /> Chọn tài liệu
          </h3>
          <DocumentScope />
        </div>

        {/* Length */}
        <div
          className="rounded-2xl p-4 space-y-3"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <h3
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "var(--foreground)",
            }}
          >
            Độ dài tóm tắt
          </h3>
          <div className="space-y-2">
            {LENGTHS.map((l) => (
              <label
                key={l.value}
                className="flex items-center justify-between rounded-xl px-3 py-2.5 cursor-pointer transition-all"
                style={{
                  border: `1.5px solid ${length === l.value ? "var(--primary)" : "var(--border)"
                    }`,
                  background:
                    length === l.value ? "var(--muted)" : "var(--muted)",
                }}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="length"
                    value={l.value}
                    checked={length === l.value}
                    onChange={() => setLength(l.value)}
                  />
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color:
                        length === l.value
                          ? "var(--foreground)"
                          : "var(--foreground)",
                    }}
                  >
                    {l.label}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    color: "var(--muted-foreground)",
                  }}
                >
                  {l.desc}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Focus */}
        <div
          className="rounded-2xl p-4 space-y-3"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <h3
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "var(--foreground)",
            }}
          >
            Hướng trọng tâm
          </h3>
          <div className="flex flex-wrap gap-2">
            {FOCUSES.map((f) => (
              <button
                key={f}
                onClick={() => setFocus(f)}
                className="rounded-full px-3 py-1.5 transition-all"
                style={{
                  fontSize: 12,
                  background: focus === f ? "var(--feature-summary-subtle)" : "var(--muted)",
                  color: "var(--foreground)",
                  border: `1px solid ${focus === f ? "var(--feature-summary)" : "var(--border)"
                    }`,
                  fontWeight: focus === f ? 500 : 400,
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Custom prompt */}
        <div
          className="rounded-2xl p-4 space-y-3"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <h3
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "var(--foreground)",
            }}
          >
            Yêu cầu tùy chỉnh
          </h3>
          <textarea
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Ví dụ: Tập trung vào các thuật toán đồ thị, giải thích bằng ví dụ thực tế..."
            rows={3}
            className="w-full rounded-xl px-3 py-2.5 resize-none outline-none"
            style={{
              fontSize: 13,
              background: "var(--muted)",
              border: "1px solid var(--border)",
              color: "var(--foreground)",
            }}
          />
        </div>

        {/* Generate button */}
        <button
          onClick={generate}
          disabled={documentsList.length === 0 || loading}
          className="w-full flex items-center justify-center gap-2 rounded-xl py-3 transition-all"
          style={{
            background:
              documentsList.length > 0 && !loading
                ? "var(--primary)"
                : "var(--muted)",
            color:
              documentsList.length > 0 && !loading
                ? "var(--primary-foreground)"
                : "var(--muted-foreground)",
            fontSize: 14,
            fontWeight: 600,
            cursor:
              documentsList.length > 0 && !loading
                ? "pointer"
                : "not-allowed",
          }}
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Sparkles size={16} />
          )}
          {loading ? "Đang tóm tắt..." : "Tạo tóm tắt"}
        </button>
      </div>

      {/* Summary output */}
      <div className="flex-1 min-w-0">
        {!summary && !loading && (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center">
            <div
              className="flex items-center justify-center rounded-2xl"
              style={{ width: 64, height: 64, background: "var(--feature-summary-subtle)" }}
            >
              <FileText size={28} strokeWidth={1.75} color="var(--feature-summary)" />
            </div>
            <div>
              <h3
                style={{
                  fontSize: 18,
                  fontWeight: 600,
                  color: "var(--foreground)",
                  marginBottom: 8,
                }}
              >
                Sẵn sàng tóm tắt
              </h3>
              <p style={{ fontSize: 14, color: "var(--muted-foreground)" }}>
                Chọn tài liệu và cấu hình bên trái, sau đó nhấn "Tạo tóm tắt"
              </p>
            </div>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center h-full gap-4">
            <div
              className="flex items-center justify-center rounded-2xl"
              style={{ width: 64, height: 64, background: "var(--muted)" }}
            >
              <Loader2
                size={28}
                color="var(--processing)"
                className="animate-spin"
              />
            </div>
            <div className="text-center">
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 600,
                  color: "var(--foreground)",
                  marginBottom: 8,
                }}
              >
                Đang tóm tắt tài liệu...
              </div>
              <div style={{ fontSize: 13, color: "var(--muted-foreground)" }}>
                AI đang phân tích và tổng hợp nội dung
              </div>
            </div>
          </div>
        )}

        {summary && !loading && (
          <div className="space-y-4">
            {/* Actions */}
            <div className="flex items-center gap-2 justify-end">
              <button
                onClick={generate}
                className="flex items-center gap-2 rounded-xl px-3 py-2 transition-colors"
                style={{
                  background: "var(--muted)",
                  fontSize: 13,
                  color: "var(--muted-foreground)",
                  border: "1px solid var(--border)",
                }}
              >
                <RefreshCw size={13} /> Tạo lại
              </button>
              <button
                onClick={copyAll}
                className="flex items-center gap-2 rounded-xl px-3 py-2 transition-colors"
                style={{
                  background: "var(--muted)",
                  fontSize: 13,
                  color: "var(--muted-foreground)",
                  border: "1px solid var(--border)",
                }}
              >
                {copied ? (
                  <CheckCheck size={13} color="var(--success)" />
                ) : (
                  <Copy size={13} />
                )}
                {copied ? "Đã sao chép" : "Sao chép"}
              </button>
              {summary && <ExportResults result={{ kind: "summary", data: summary }} />}
            </div>

            {/* Summary text */}
            <div
              className="rounded-2xl p-6"
              style={{
                background: "var(--card)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                className="flex items-center gap-2 mb-4"
                style={{
                  borderBottom: "1px solid var(--border)",
                  paddingBottom: 12,
                }}
              >
                <BookMarked size={16} color="var(--feature-summary)" />
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: "var(--foreground)",
                  }}
                >
                  Tóm tắt nội dung
                </span>
                <span
                  className="ml-auto rounded-full px-2 py-0.5"
                  style={{
                    fontSize: 12,
                    background: "var(--muted)",
                    color: "var(--foreground)",
                  }}
                >
                  {LENGTHS.find((l) => l.value === length)?.label}
                </span>
              </div>
              <StructuredSummary text={summary.summary} />
            </div>

            {/* Key points */}
            <div
              className="rounded-2xl p-5"
              style={{
                background: "var(--card)",
                border: "1px solid var(--border)",
              }}
            >
              <div className="flex items-center gap-2 mb-4">
                <List size={16} color="var(--success)" />
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: "var(--foreground)",
                  }}
                >
                  Điểm chính
                </span>
              </div>
              <ul className="space-y-2">
                {summary.key_points.map((p, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <div
                      className="flex items-center justify-center rounded-full shrink-0 mt-0.5"
                      style={{
                        width: 20,
                        height: 20,
                        background: "var(--success-bg)",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "var(--success)",
                        }}
                      >
                        {i + 1}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 13,
                        color: "var(--foreground)",
                        lineHeight: 1.5,
                      }}
                    >
                      {p}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Citations */}
            {summary.citations && summary.citations.length > 0 && (
              <div
                className="rounded-2xl p-5"
                style={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <FileText size={16} color="var(--warning)" />
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      color: "var(--foreground)",
                    }}
                  >
                    Nguồn tham chiếu
                  </span>
                </div>
                <div className="space-y-2">
                  {summary.citations.map((c, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 rounded-xl px-3 py-2"
                      style={{
                        background: "var(--warning-bg)",
                        border: "1px solid var(--warning)",
                      }}
                    >
                      <FileText size={14} color="var(--warning)" />
                      <CitationLink citation={c} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
