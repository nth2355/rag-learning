import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { DocumentScope } from "./WorkspaceShell";
import { ExportResults } from "./ExportResults";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  Layers,
  Eye,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  XCircle,
  Maximize2,
  Minimize2
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import {
  FlashcardSet,
  completeFlashcardSession,
  generateFlashcards
} from "../services/api";
import { useApp } from "../context/AppContext";
import { CitationLink } from "./CitationLink";

type Status = "unseen" | "know" | "review";
type Stage = "config" | "study" | "results";

export function Flashcards({ savedSet }: { savedSet?: FlashcardSet } = {}) {
  const { workspaceId, selectedDocumentIds, selectedDoc, setSelectedDoc, documentsList, refreshStats } = useApp();
  const [stage, setStage] = useState<Stage>(savedSet ? "study" : "config");
  const [numCards, setNumCards] = useState(8);
  const [loading, setLoading] = useState(false);
  const [flashcardSet, setFlashcardSet] = useState<FlashcardSet | null>(savedSet || null);
  const [statuses, setStatuses] = useState<Status[]>(savedSet ? new Array(savedSet.cards.length).fill("unseen") : []);
  const [current, setCurrent] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffled, setShuffled] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [error, setError] = useNotificationState<string | null>(null);

  const cards = flashcardSet?.cards || [];

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const result = await generateFlashcards({
        workspace_id: workspaceId,
        document_ids: selectedDocumentIds.length ? selectedDocumentIds : undefined,
        count: numCards,
      });
      setFlashcardSet(result);
      notify.success("Đã tạo bộ flashcard.");
      setStatuses(new Array(result.cards.length).fill("unseen"));
      setCurrent(0);
      setFlipped(false);
      setShowHint(false);
      setStage("study");
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Failed to generate flashcards";
      setError(errorMessage);
      console.error("Error generating flashcards:", err);
    } finally {
      setLoading(false);
    }
  };

  const flip = () => {
    setFlipped(!flipped);
    setShowHint(false);
  };

  const markCard = async (status: "know" | "review") => {
    if (loading) return;
    const next = [...statuses];
    next[current] = status;
    setStatuses(next);
    if (current < cards.length - 1) {
      setCurrent(current + 1);
      setFlipped(false);
      setShowHint(false);
    } else {
      if (flashcardSet?.id != null) {
        setLoading(true);
        setError(null);
        try {
          await completeFlashcardSession(flashcardSet.id);
          notify.success("Đã lưu phiên ôn tập.");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Không lưu được phiên học.");
          return;
        } finally {
          setLoading(false);
        }
      }
      // Track completed session
      refreshStats();
      setStage("results");
    }
  };

  const shuffle = () => {
    if (!flashcardSet) return;
    const arr = [...flashcardSet.cards];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setFlashcardSet({ ...flashcardSet, cards: arr });
    setStatuses(new Array(arr.length).fill("unseen"));
    setCurrent(0);
    setFlipped(false);
    setShuffled(!shuffled);
  };

  const knowCount = statuses.filter((s) => s === "know").length;
  const reviewCount = statuses.filter((s) => s === "review").length;
  const progress = statuses.filter((s) => s !== "unseen").length;

  const topicColors: Record<string, { bg: string; color: string }> = {
    Thuật: { bg: "var(--muted)", color: "var(--primary-text)" },
    "Cấu trúc": { bg: "var(--muted)", color: "var(--muted-foreground)" },
    "Machine Learning": { bg: "var(--success-bg)", color: "var(--success)" },
    Python: { bg: "var(--warning-bg)", color: "var(--warning)" },
    "Hệ điều": { bg: "var(--error-bg)", color: "var(--error)" },
  };

  if (stage === "config") {
    return (
      <div className="p-6 max-w-xl mx-auto pt-12">


        <div className="text-center mb-8">
          <div
            className="flex items-center justify-center mx-auto mb-4 rounded-2xl"
            style={{ width: 64, height: 64, background: "var(--feature-flashcards-subtle)" }}
          >
            <Layers size={28} strokeWidth={1.75} color="var(--feature-flashcards)" />
          </div>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "var(--foreground)", marginBottom: 8 }}>Tạo Flashcard</h2>
          <p style={{ fontSize: 14, color: "var(--muted-foreground)" }}>Ôn tập chủ động với flashcard được tạo từ tài liệu</p>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
            <label style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)", display: "block", marginBottom: 12 }}>Tài liệu nguồn</label>
            <DocumentScope />
          </div>

          <div className="rounded-2xl p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between mb-3">
              <label style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)" }}>Số thẻ</label>
              <span className="rounded-full px-3 py-1" style={{ fontSize: 14, fontWeight: 700, color: "var(--primary-text)", background: "var(--muted)" }}>{numCards}</span>
            </div>
            <input type="range" min={5} max={30} value={numCards} onChange={(e) => setNumCards(Number(e.target.value))} className="w-full" style={{ accentColor: "var(--feature-flashcards)" }} />
            <div className="flex justify-between mt-1">
              <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>5</span>
              <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>30</span>
            </div>
          </div>

          <button
            onClick={generate}
            disabled={documentsList.length === 0 || loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-3.5 transition-all"
            style={{ background: documentsList.length > 0 && !loading ? "var(--primary)" : "var(--muted)", color: documentsList.length > 0 && !loading ? "var(--primary-foreground)" : "var(--muted-foreground)", fontSize: 15, fontWeight: 600, cursor: documentsList.length > 0 && !loading ? "pointer" : "not-allowed" }}
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
            {loading ? "Đang tạo flashcard..." : "Tạo flashcard"}
          </button>
        </div>
      </div>
    );
  }

  if (stage === "study") {
    const card = cards[current];
    if (!card) return null;
    const topic = topicColors[card.topic] ?? { bg: "var(--muted)", color: "var(--primary-text)" };

    return (
      <div className={`${focusMode ? "fixed inset-0 z-40 overflow-y-auto bg-background" : ""} p-6 flex flex-col items-center`} style={{ minHeight: focusMode ? "100vh" : "calc(100vh - 60px)" }}>
        <div className="mb-4 flex w-full max-w-xl justify-end"><button type="button" onClick={() => setFocusMode(value => !value)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground" aria-label={focusMode ? "Thoát chế độ tập trung" : "Mở chế độ tập trung"}>{focusMode ? <Minimize2 size={16} strokeWidth={1.75} /> : <Maximize2 size={16} strokeWidth={1.75} />}{focusMode ? "Thoát tập trung" : "Chế độ tập trung"}</button></div>

        {/* Stats bar */}
        <div className="flex items-center gap-6 mb-6 w-full max-w-xl">
          <div className="flex items-center gap-1.5">
            <CheckCircle size={14} color="var(--success)" />
            <span style={{ fontSize: 13, color: "var(--success)", fontWeight: 600 }}>{knowCount} Đã biết</span>
          </div>
          <div className="flex-1 rounded-full overflow-hidden" style={{ height: 6, background: "var(--muted)" }}>
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(progress / cards.length) * 100}%`, background: "var(--feature-progress)" }} />
          </div>
          <div className="flex items-center gap-1.5">
            <XCircle size={14} color="var(--error)" />
            <span style={{ fontSize: 13, color: "var(--error)", fontWeight: 600 }}>{reviewCount} Cần ôn</span>
          </div>
        </div>

        {/* Card counter */}
        <div style={{ fontSize: 13, color: "var(--muted-foreground)", marginBottom: 24 }}>
          Thẻ {current + 1} / {cards.length}
        </div>

        {/* Flashcard */}
        <div
          className="relative cursor-pointer select-none"
          style={{ width: "100%", maxWidth: 480, height: 280, perspective: "1000px" }}
          onClick={flip}
        >
          <motion.div
            style={{ width: "100%", height: "100%", position: "relative", transformStyle: "preserve-3d" }}
            animate={{ rotateY: flipped ? 180 : 0 }}
            transition={{ duration: 0.5, ease: "easeInOut" }}
          >
            {/* Front */}
            <div
              className="absolute inset-0 rounded-2xl flex flex-col items-center justify-center p-8"
              style={{ background: "var(--card)", border: "1px solid var(--border)", backfaceVisibility: "hidden" }}
            >
              <span className="rounded-full px-3 py-1 mb-4" style={{ fontSize: 12, ...topic, fontWeight: 600 }}>{card.topic}</span>
              <p style={{ fontSize: 18, fontWeight: 600, color: "var(--foreground)", textAlign: "center", lineHeight: 1.5 }}>{card.front}</p>
              {showHint && (
                <div className="mt-4 rounded-xl px-4 py-2" style={{ background: "var(--warning-bg)", border: "1px solid var(--warning)" }}>
                  <p style={{ fontSize: 13, color: "var(--warning-foreground)" }}>{card.hint}</p>
                </div>
              )}
              {!flipped && (
                <div className="absolute bottom-4 flex items-center gap-1.5" style={{ color: "var(--muted-foreground)", fontSize: 12 }}>
                  <RotateCcw size={12} /> Click để lật thẻ
                </div>
              )}
            </div>
            {/* Back */}
            <div
              className="absolute inset-0 rounded-2xl flex flex-col items-center justify-center p-8"
              style={{ background: "var(--card)", border: "1px solid var(--border)", backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
            >
              <BookOpen size={20} color="var(--feature-flashcards)" style={{ marginBottom: 16 }} />
              <p style={{ fontSize: 15, color: "var(--foreground)", textAlign: "center", lineHeight: 1.8 }}>{card.back}</p>
            </div>
          </motion.div>
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {flashcardSet?.citations.filter(c => card.source_markers.includes(c.source_marker)).map(c => (
            <CitationLink key={c.source_marker} citation={c} />
          ))}
        </div>
        {/* Controls */}
        <div className="flex items-center gap-3 mt-6">
          <button onClick={() => { if (current > 0) { setCurrent(current - 1); setFlipped(false); setShowHint(false); } }} disabled={current === 0} className="flex items-center justify-center rounded-xl transition-all" style={{ width: 44, height: 44, background: "var(--card)", border: "1px solid var(--border)", cursor: current === 0 ? "not-allowed" : "pointer" }}>
            <ChevronLeft size={18} color={current === 0 ? "var(--muted-foreground)" : "var(--foreground)"} />
          </button>

          {!flipped ? (
            <button onClick={() => setShowHint(!showHint)} className="flex items-center gap-2 rounded-xl px-4 py-2.5 transition-colors" style={{ background: "var(--muted)", fontSize: 13, color: "var(--muted-foreground)", border: "1px solid var(--border)" }}>
              <Eye size={14} /> Gợi ý
            </button>
          ) : (
            <>
              <button onClick={() => markCard("review")} className="flex items-center gap-2 rounded-xl px-5 py-2.5 transition-colors" style={{ background: "var(--error-bg)", color: "var(--error-foreground)", fontSize: 14, fontWeight: 500, border: "1px solid var(--error)" }}>
                <XCircle size={16} /> Cần ôn
              </button>
              <button onClick={() => markCard("know")} className="flex items-center gap-2 rounded-xl px-5 py-2.5 transition-colors" style={{ background: "var(--success-bg)", color: "var(--success-foreground)", fontSize: 14, fontWeight: 500, border: "1px solid var(--success)" }}>
                <CheckCircle size={16} /> Đã biết
              </button>
            </>
          )}

          <button onClick={shuffle} className="flex items-center justify-center rounded-xl transition-all" style={{ width: 44, height: 44, background: "var(--card)", border: "1px solid var(--border)" }}>
            <Shuffle size={16} color="var(--muted-foreground)" />
          </button>
        </div>

        {/* Dots */}
        <div className="flex gap-1.5 mt-6 flex-wrap justify-center" style={{ maxWidth: 320 }}>
          {cards.map((_, i) => (
            <div
              key={i}
              className="rounded-full transition-all"
              style={{
                width: 8, height: 8,
                background: statuses[i] === "know" ? "var(--success)" : statuses[i] === "review" ? "var(--error)" : i === current ? "var(--feature-flashcards)" : "var(--border)",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  // Results
  const masteredPct = Math.round((knowCount / cards.length) * 100);
  return (
    <div className="p-6 max-w-xl mx-auto pt-8">
      <div className="rounded-xl border p-8 text-center mb-6" style={{ background: "var(--card)", borderColor: "var(--border)" }}>
        <Trophy size={40} color="var(--feature-progress)" style={{ margin: "0 auto 16px" }} />
        <div style={{ fontSize: 32, fontWeight: 600, color: "var(--foreground)", lineHeight: 1 }}>{masteredPct}%</div>
        <div style={{ fontSize: 16, color: "var(--muted-foreground)", marginTop: 8 }}>Đã nắm vững</div>
        <div className="flex justify-center gap-6 mt-6">
          <div className="text-center">
            <div style={{ fontSize: 24, fontWeight: 600, color: "var(--foreground)" }}>{knowCount}</div>
            <div style={{ fontSize: 12, color: "var(--muted-foreground)" }}>Đã biết</div>
          </div>
          <div className="text-center">
            <div style={{ fontSize: 24, fontWeight: 600, color: "var(--foreground)" }}>{reviewCount}</div>
            <div style={{ fontSize: 12, color: "var(--muted-foreground)" }}>Cần ôn thêm</div>
          </div>
        </div>
      </div>

      {reviewCount > 0 && (
        <div className="rounded-xl p-4 mb-4" style={{ background: "var(--warning-bg)", border: "1px solid var(--warning)" }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--warning-foreground)", marginBottom: 4 }}>Cần ôn thêm {reviewCount} thẻ</div>
          <p style={{ fontSize: 13, color: "var(--warning-foreground)" }}>Những thẻ này cần được ôn tập thêm để ghi nhớ lâu hơn.</p>
        </div>
      )}

      <div className="flex gap-3">
        <button onClick={() => { if (savedSet) { setFlashcardSet(savedSet); setStatuses(new Array(savedSet.cards.length).fill("unseen")); setCurrent(0); setFlipped(false); } setStage(savedSet ? "study" : "config"); }} className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 transition-colors" style={{ background: "var(--muted)", fontSize: 14, fontWeight: 500, color: "var(--foreground)", border: "1px solid var(--border)" }}>
          <RefreshCw size={15} /> {savedSet ? "Ôn lại bộ thẻ" : "Tạo mới"}
        </button>
        {reviewCount > 0 && (
          <button
            onClick={() => {
              const reviewCards = cards.filter((_, i) => statuses[i] === "review");
              setFlashcardSet(prev => prev ? { ...prev, cards: reviewCards } : null);
              setStatuses(new Array(reviewCards.length).fill("unseen"));
              setCurrent(0);
              setFlipped(false);
              setStage("study");
            }}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 transition-colors"
            style={{ background: "var(--primary)", color: "var(--primary-foreground)", fontSize: 14, fontWeight: 500 }}
          >
            <RotateCcw size={15} /> Ôn lại
          </button>
        )}
        {flashcardSet && <ExportResults result={{ kind: "flashcards", data: flashcardSet, statuses }} />}
      </div>
    </div>
  );
}
