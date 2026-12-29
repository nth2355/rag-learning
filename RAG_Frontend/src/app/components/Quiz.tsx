import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import { DocumentScope } from "./WorkspaceShell";
import { ExportResults } from "./ExportResults";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle,
  ChevronDown,
  ClipboardList,
  Loader2,
  RefreshCw,
  Sparkles,
  Trophy,
  XCircle,
  Maximize2,
  Minimize2
} from "lucide-react";
import { useEffect, useState, useCallback } from "react";
import {
  generateQuiz,
  submitQuizScore,
  QuizSet
} from "../services/api";
import { useApp } from "../context/AppContext";
import { CitationLink } from "./CitationLink";


const DIFFICULTIES = [
  { value: "easy", label: "Dễ", color: "var(--success)", bg: "var(--success-bg)" },
  { value: "medium", label: "Trung bình", color: "var(--warning)", bg: "var(--warning-bg)" },
  { value: "hard", label: "Khó", color: "var(--error)", bg: "var(--error-bg)" },
];

type Stage = "config" | "quiz" | "results";

const QUIZ_STORAGE_KEY = "rag_quiz_session";

interface QuizSession {
  stage: Stage;
  quizSet: QuizSet | null;
  answers: (number | null)[];
  current: number;
  numQuestions: number;
  difficulty: string;
  savedDoc: string;
}

function loadQuizSession(): QuizSession {
  return { stage: "config", quizSet: null, answers: [], current: 0, numQuestions: 5, difficulty: "medium", savedDoc: "" };
}

export function Quiz({ savedSet }: { savedSet?: QuizSet } = {}) {
  const { workspaceId, selectedDocumentIds, selectedDoc, setSelectedDoc, documentsList, refreshStats } = useApp();

  const initial = savedSet ? { ...loadQuizSession(), stage: "quiz" as Stage, quizSet: savedSet, answers: new Array(savedSet.items.length).fill(null) } : loadQuizSession();
  const [stage, setStage] = useState<Stage>(initial.stage);
  const [numQuestions, setNumQuestions] = useState(initial.numQuestions);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [loading, setLoading] = useState(false);
  const [quizSet, setQuizSet] = useState<QuizSet | null>(initial.quizSet);
  const [current, setCurrent] = useState(initial.current);
  const [answers, setAnswers] = useState<(number | null)[]>(initial.answers);
  const [showExplanation, setShowExplanation] = useState(
    initial.answers[initial.current] !== null && initial.answers[initial.current] !== undefined
  );
  const [focusMode, setFocusMode] = useState(false);
  const [error, setError] = useNotificationState<string | null>(null);

  const clearSession = useCallback(() => {
    sessionStorage.removeItem(QUIZ_STORAGE_KEY);
    setStage("config");
    setQuizSet(null);
    setAnswers([]);
    setCurrent(0);
    setShowExplanation(false);
    setError(null);
  }, []);

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const result = await generateQuiz({
        workspace_id: workspaceId,
        document_ids: selectedDocumentIds.length ? selectedDocumentIds : undefined,
        count: numQuestions,
        difficulty: difficulty as "easy" | "medium" | "hard",
      });
      setQuizSet(result);
      notify.success("Đã tạo bài quiz.");
      setAnswers(new Array(result.items.length).fill(null));
      setCurrent(0);
      setShowExplanation(false);
      setStage("quiz");
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Failed to generate quiz";
      setError(errorMessage);
      console.error("Error generating quiz:", err);
    } finally {
      setLoading(false);
    }
  };

  const selectAnswer = (idx: number) => {
    if (answers[current] !== null) return;
    const next = [...answers];
    next[current] = idx;
    setAnswers(next);
    setShowExplanation(true);
  };

  const goNext = async () => {
    if (!quizSet || loading) return;
    if (current < quizSet.items.length - 1) {
      setCurrent(current + 1);
      setShowExplanation(answers[current + 1] !== null);
    } else {
      // Calculate score before switching stage
      const finalScore = answers.filter(
        (a, i) => a === quizSet.items[i]?.correct_index
      ).length;

      if (quizSet.id !== undefined && quizSet.id !== null) {
        setLoading(true);
        setError(null);
        try {
          await submitQuizScore(quizSet.id, answers);
          notify.success("Đã lưu kết quả quiz.");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Không lưu được điểm quiz. Hãy thử lại.");
          return;
        } finally {
          setLoading(false);
        }
      }
      refreshStats();
      setStage("results");
    }
  };

  const goPrev = () => {
    if (current > 0) {
      setCurrent(current - 1);
      setShowExplanation(answers[current - 1] !== null);
    }
  };

  const score =
    quizSet && answers.filter((a, i) => a === quizSet.items[i]?.correct_index).length;
  const pct =
    quizSet && quizSet.items.length > 0
      ? Math.round(((score || 0) / quizSet.items.length) * 100)
      : 0;

  const getScoreColor = () => {
    if (pct >= 80) return "var(--success)";
    if (pct >= 60) return "var(--warning)";
    return "var(--error)";
  };

  if (stage === "config") {
    return (
      <div className="p-6 max-w-xl mx-auto pt-12">


        <div className="text-center mb-8">
          <div
            className="flex items-center justify-center mx-auto mb-4 rounded-2xl"
            style={{
              width: 64,
              height: 64,
              background: "var(--feature-quiz-subtle)",
            }}
          >
            <ClipboardList size={28} strokeWidth={1.75} color="var(--feature-quiz)" />
          </div>
          <h2
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: "var(--foreground)",
              marginBottom: 8,
            }}
          >
            Tạo bài kiểm tra
          </h2>
          <p style={{ fontSize: 14, color: "var(--muted-foreground)" }}>
            Cấu hình và AI sẽ tạo quiz từ tài liệu của bạn
          </p>
        </div>

        {/* Resume session banner */}
        {quizSet && stage === "config" && (
          <div
            className="rounded-2xl p-4 mb-4 flex items-center gap-3"
            style={{ background: "var(--muted)", border: "1px solid var(--border)" }}
          >
            <BookOpen size={18} color="var(--primary)" />
            <div className="flex-1 min-w-0">
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--foreground)" }}>
                Bài quiz chưa hoàn thành
              </div>
              <div style={{ fontSize: 12, color: "var(--primary-text)" }}>
                Câu {current + 1}/{quizSet.items.length} · {answers.filter(a => a !== null).length} đã trả lời
              </div>
            </div>
            <button
              onClick={() => setStage("quiz")}
              className="rounded-xl px-3 py-1.5 shrink-0"
              style={{ background: "var(--primary)", color: "var(--primary-foreground)", fontSize: 13, fontWeight: 500 }}
            >
              Tiếp tục →
            </button>
          </div>
        )}

        <div className="space-y-4">
          {/* Docs */}
          <div
            className="rounded-2xl p-5"
            style={{
              background: "var(--card)",
              border: "1px solid var(--border)",
            }}
          >
            <label
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: "var(--foreground)",
                display: "block",
                marginBottom: 12,
              }}
            >
              Tài liệu nguồn
            </label>
            <DocumentScope />
          </div>

          {/* Num questions */}
          <div className="rounded-2xl p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between mb-3">
              <label style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)" }}>Số câu hỏi</label>
              <span className="rounded-full px-3 py-1" style={{ fontSize: 14, fontWeight: 700, color: "var(--primary-text)", background: "var(--muted)" }}>{numQuestions}</span>
            </div>
            <input
              type="range"
              min={3}
              max={20}
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="w-full"
              style={{ accentColor: "var(--primary)" }}
            />
            <div className="flex justify-between mt-1">
              <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>3</span>
              <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>20</span>
            </div>
          </div>

          {/* Difficulty */}
          <div className="rounded-2xl p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
            <label style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)", display: "block", marginBottom: 12 }}>Độ khó</label>
            <div className="grid grid-cols-3 gap-2">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d.value}
                  onClick={() => setDifficulty(d.value)}
                  className="rounded-xl py-2.5 transition-all"
                  style={{
                    fontSize: 14,
                    fontWeight: difficulty === d.value ? 600 : 400,
                    background: difficulty === d.value ? d.bg : "var(--muted)",
                    color: difficulty === d.value ? d.color : "var(--foreground)",
                    border: `1.5px solid ${difficulty === d.value ? d.color : "var(--border)"}`,
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            {quizSet && (
              <button
                onClick={clearSession}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3.5 transition-all"
                style={{
                  background: "var(--muted)",
                  color: "var(--foreground)",
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                <RefreshCw size={16} /> Tạo mới
              </button>
            )}
            <button
              onClick={generate}
              disabled={documentsList.length === 0 || loading}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3.5 transition-all"
              style={{
                background: documentsList.length > 0 && !loading ? "var(--primary)" : "var(--muted)",
                color: documentsList.length > 0 && !loading ? "var(--primary-foreground)" : "var(--muted-foreground)",
                fontSize: 15,
                fontWeight: 600,
                cursor: documentsList.length > 0 && !loading ? "pointer" : "not-allowed",
              }}
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
              {loading ? "Đang tạo quiz..." : "Tạo quiz ngay"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === "quiz") {
    if (!quizSet || !quizSet.items[current]) return null;
    const q = quizSet.items[current];
    const userAnswer = answers[current];
    const isCorrect = userAnswer === q.correct_index;

    return (
      <div className={`${focusMode ? "fixed inset-0 z-40 overflow-y-auto bg-background px-4 py-6 sm:px-6" : "p-6 max-w-2xl mx-auto pt-8"}`}>
        <div className="mx-auto mb-4 flex max-w-2xl justify-end">
          <button type="button" onClick={() => setFocusMode(value => !value)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground" aria-label={focusMode ? "Thoát chế độ tập trung" : "Mở chế độ tập trung"}>
            {focusMode ? <Minimize2 size={16} strokeWidth={1.75} /> : <Maximize2 size={16} strokeWidth={1.75} />}
            {focusMode ? "Thoát tập trung" : "Chế độ tập trung"}
          </button>
        </div>

        {/* Progress */}
        <div className="flex items-center gap-3 mb-6">
          <span
            style={{
              fontSize: 13,
              color: "var(--muted-foreground)",
              fontWeight: 500,
            }}
          >
            Câu {current + 1} / {quizSet.items.length}
          </span>
          <div
            className="flex-1 rounded-full overflow-hidden"
            style={{ height: 6, background: "var(--muted)" }}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${((current + 1) / quizSet.items.length) * 100}%`,
                background: "var(--feature-progress)",
              }}
            />
          </div>
          <span style={{ fontSize: 13, color: "var(--muted-foreground)" }}>
            {answers.filter((a) => a !== null).length} đã trả lời
          </span>
        </div>

        {/* Question */}
        <div
          className="rounded-2xl p-6 mb-4"
          style={{
            background: "var(--card)",
            border: "1px solid var(--border)",
          }}
        >
          <div className="flex items-start gap-3 mb-6">
            <div
              className="flex items-center justify-center rounded-xl shrink-0"
              style={{ width: 32, height: 32, background: "var(--muted)" }}
            >
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--primary-text)" }}>
                Q{current + 1}
              </span>
            </div>
            <p
              style={{
                fontSize: 16,
                fontWeight: 500,
                color: "var(--foreground)",
                lineHeight: 1.6,
              }}
            >
              {q.question}
            </p>
          </div>

          {/* Options */}
          <div className="space-y-3">
            {q.options.map((opt, i) => {
              const isSelected = userAnswer === i;
              const isCorrectOpt = i === q.correct_index;
              const showResult = userAnswer !== null;

              let bg = "var(--muted)";
              let border = "var(--border)";
              let textColor = "var(--foreground)";

              if (showResult) {
                if (isCorrectOpt) {
                  bg = "var(--success-bg)";
                  border = "var(--success)";
                  textColor = "var(--success-foreground)";
                } else if (isSelected && !isCorrect) {
                  bg = "var(--error-bg)";
                  border = "var(--error)";
                  textColor = "var(--error-foreground)";
                }
              } else if (isSelected) {
                bg = "var(--feature-quiz-subtle)";
                border = "var(--feature-quiz)";
                textColor = "var(--foreground)";
              }

              return (
                <button
                  key={i}
                  onClick={() => selectAnswer(i)}
                  disabled={userAnswer !== null}
                  className="w-full flex items-center gap-3 rounded-xl px-4 py-3.5 text-left transition-all"
                  style={{
                    background: bg,
                    border: `1.5px solid ${border}`,
                    cursor: userAnswer !== null ? "default" : "pointer",
                  }}
                >
                  <div
                    className="flex items-center justify-center rounded-full shrink-0"
                    style={{
                      width: 28,
                      height: 28,
                      background:
                        showResult && isCorrectOpt
                          ? "var(--success)"
                          : showResult && isSelected && !isCorrect
                            ? "var(--error)"
                            : "var(--card)",
                      border: `1.5px solid ${border}`,
                    }}
                  >
                    {showResult && isCorrectOpt ? (
                      <CheckCircle size={14} color="var(--success-foreground)" />
                    ) : showResult && isSelected && !isCorrect ? (
                      <XCircle size={14} color="var(--error-foreground)" />
                    ) : (
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: textColor,
                        }}
                      >
                        {String.fromCharCode(65 + i)}
                      </span>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 14,
                      color: textColor,
                      fontWeight:
                        isSelected || (showResult && isCorrectOpt)
                          ? 500
                          : 400,
                    }}
                  >
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Explanation */}
        {showExplanation && (
          <div
            className="rounded-2xl p-5 mb-4"
            style={{
              background: isCorrect ? "var(--success-bg)" : "var(--warning-bg)",
              border: `1px solid ${isCorrect ? "var(--success)" : "var(--warning)"}`,
            }}
          >
            <div className="flex items-start gap-3">
              {isCorrect ? (
                <CheckCircle size={18} color="var(--success)" />
              ) : (
                <AlertTriangle size={18} color="var(--warning)" />
              )}
              <div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: isCorrect ? "var(--success-foreground)" : "var(--warning-foreground)",
                    marginBottom: 6,
                  }}
                >
                  {isCorrect
                    ? "Chính xác!"
                    : "Chưa đúng. Đáp án đúng là: " +
                    q.options[q.correct_index]}
                </div>
                <p
                  style={{
                    fontSize: 13,
                    color: isCorrect ? "var(--success-foreground)" : "var(--warning-foreground)",
                    lineHeight: 1.6,
                  }}
                >
                  {q.explanation}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {quizSet?.citations.filter(c => q.source_markers.includes(c.source_marker)).map(c => (
                    <CitationLink key={c.source_marker} citation={c} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flex items-center gap-3">
          <button
            onClick={goPrev}
            disabled={current === 0}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 transition-colors"
            style={{ background: "var(--muted)", fontSize: 14, color: current === 0 ? "var(--muted-foreground)" : "var(--foreground)", cursor: current === 0 ? "not-allowed" : "pointer", border: "1px solid var(--border)" }}
          >
            <ArrowLeft size={15} /> Trước
          </button>
          <div className="flex-1 flex justify-center gap-1.5">
            {quizSet?.items.map((_, i) => (
              <button
                key={i}
                onClick={() => {
                  setCurrent(i);
                  setShowExplanation(answers[i] !== null);
                }}
                className="rounded-full transition-all"
                style={{
                  width: i === current ? 24 : 8,
                  height: 8,
                  background:
                    answers[i] !== null
                      ? answers[i] === quizSet?.items[i]?.correct_index
                        ? "var(--success)"
                        : "var(--error)"
                      : i === current
                        ? "var(--feature-quiz)"
                        : "var(--border)",
                }}
              />
            ))}
          </div>
          <button
            onClick={goNext}
            disabled={userAnswer === null || loading}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 transition-colors"
            style={{
              background: userAnswer !== null ? "var(--primary)" : "var(--muted)",
              color:
                userAnswer !== null
                  ? "var(--primary-foreground)"
                  : "var(--muted-foreground)",
              fontSize: 14,
              fontWeight: 500,
              cursor: userAnswer !== null ? "pointer" : "not-allowed",
            }}
          >
            {current === (quizSet?.items.length || 0) - 1
              ? "Xem kết quả"
              : "Tiếp"}{" "}
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    );
  }

  // Results
  return (
    <div className="p-6 max-w-2xl mx-auto pt-8">
      {/* Score card */}
      <div
        className="rounded-2xl p-8 text-center mb-6"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
        }}
      >
      <Trophy size={40} color="var(--feature-progress)" style={{ margin: "0 auto 16px" }} />
        <div
          style={{
            fontSize: 32,
            fontWeight: 600,
            color: getScoreColor(),
            lineHeight: 1,
          }}
        >
          {pct}%
        </div>
        <div
          style={{
            fontSize: 16,
            color: "var(--muted-foreground)",
            marginTop: 8,
          }}
        >
          {score}/{quizSet?.items.length} câu đúng
        </div>
        <div
          className="inline-block rounded-full px-4 py-2 mt-4"
          style={{
            background: "var(--muted)",
            fontSize: 14,
            fontWeight: 600,
            color: "var(--foreground)",
          }}
        >
          {pct >= 80
            ? "Xuất sắc!"
            : pct >= 60
              ? "Tốt! Cần ôn thêm"
              : "Cần học thêm"}
        </div>
      </div>

      {/* Review */}
      <div className="space-y-3 mb-6">
        <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--foreground)", marginBottom: 12 }}>Xem lại câu trả lời</h3>
        {quizSet?.items.map((q, i) => {
          const correct = answers[i] === q.correct_index;
          return (
            <div key={i} className="rounded-xl p-4" style={{ background: "var(--card)", border: `1.5px solid ${correct ? "var(--success)" : "var(--error)"}` }}>
              <div className="flex items-start gap-3">
                {correct ? <CheckCircle size={18} color="var(--success)" /> : <XCircle size={18} color="var(--error)" />}
                <div className="flex-1 min-w-0">
                  <p style={{ fontSize: 13, fontWeight: 500, color: "var(--foreground)", marginBottom: 6 }}>
                    <span style={{ color: "var(--muted-foreground)" }}>Q{i + 1}.</span> {q.question}
                  </p>
                  {!correct && (
                    <div style={{ fontSize: 12, color: "var(--success)" }}>
                      Đáp án đúng: {q.options[q.correct_index]}
                    </div>
                  )}
                  {answers[i] !== null && answers[i] !== q.correct_index && (
                    <div style={{ fontSize: 12, color: "var(--error)" }}>
                      Bạn chọn: {q.options[answers[i]!]}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex gap-3">
        <button
          onClick={() => { setStage(savedSet ? "quiz" : "config"); setAnswers(savedSet ? new Array(savedSet.items.length).fill(null) : []); setCurrent(0); setShowExplanation(false); }}
          className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 transition-colors"
          style={{ background: "var(--muted)", fontSize: 14, fontWeight: 500, color: "var(--foreground)", border: "1px solid var(--border)" }}
        >
          <RefreshCw size={15} /> {savedSet ? "Làm lại quiz" : "Tạo quiz mới"}
        </button>
        {quizSet && <ExportResults result={{ kind: "quiz", data: quizSet, answers }} />}
      </div>
    </div>
  );
}
