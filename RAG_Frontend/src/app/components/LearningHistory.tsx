import { useNotificationState } from "../hooks/useNotificationState";
import { useEffect, useState } from "react";
import { getLearningHistory, LearningHistory as HistoryData, QuizSet, FlashcardSet } from "../services/api";
import { useApp } from "../context/AppContext";
import { CitationLink } from "./CitationLink";
import { Quiz } from "./Quiz";
import { Flashcards } from "./Flashcards";

export function LearningHistory() {
  const { workspaceId } = useApp();
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [legacy, setLegacy] = useState(false);
  const [error, setError] = useNotificationState<string>("");
  const [quiz, setQuiz] = useState<QuizSet | null>(null);
  const [cards, setCards] = useState<FlashcardSet | null>(null);
  const [revision, setRevision] = useState(0);
  const [activityFilter, setActivityFilter] = useState<"all" | "quiz" | "summary" | "flashcard" | "chat">("all");
  useEffect(() => { let live = true; setHistory(null); setError(""); getLearningHistory(workspaceId, legacy).then(h => { if (live) setHistory(h); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [workspaceId, legacy, revision]);
  const sources = (cs: any[] = []) => <div className="flex flex-wrap gap-2">{cs.map((c, i) => <CitationLink key={i} citation={c} />)}</div>;
  if (quiz || cards) return <div><button className="phase-button m-4" onClick={() => { setQuiz(null); setCards(null); setRevision(r => r + 1); }}>Trở về lịch sử</button>{quiz ? <Quiz key={quiz.id} savedSet={quiz} /> : <Flashcards key={cards!.id} savedSet={cards!} />}</div>;
  return <div className="p-4 sm:p-6 space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2>Lịch sử học tập</h2><div className="flex max-w-full gap-2 overflow-x-auto" aria-label="Bộ lọc lịch sử">{[
    ["all","Tất cả"],["quiz","Quiz"],["summary","Tóm tắt"],["flashcard","Flashcard"],["chat","Hỏi đáp"]
  ].map(([value,label]) => <button key={value} onClick={() => setActivityFilter(value as typeof activityFilter)} className={`shrink-0 rounded-lg border px-3 py-2 text-sm ${activityFilter === value ? "border-primary bg-selected text-primary-text" : "border-border bg-card text-muted-foreground"}`}>{label}</button>)}</div></div>
    {!workspaceId && <label className="flex gap-2"><input type="checkbox" checked={legacy} onChange={e => setLegacy(e.target.checked)} />Chỉ hiển thị lịch sử chưa gán góc học tập</label>}

    {!history && !error && <p role="status">Đang tải lịch sử...</p>}
    {!history && error && <p>Không tải được lịch sử. <button className="underline" onClick={() => setRevision(r => r + 1)}>Thử lại</button></p>}
    {history && <>
      {(activityFilter === "all" || activityFilter === "quiz") && <section className="space-y-3"><h3>Quiz ({history.quizzes.length})</h3>{history.quizzes.map(entry => <details key={entry.id} className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer">Quiz #{entry.id} · {new Date(entry.created_at).toLocaleString("vi-VN")} · {entry.attempts?.length || 0} lượt làm {entry.workspace_id === null && "· Chưa gán góc"}</summary>
        <div className="mt-4 space-y-4"><button className="phase-button" onClick={() => setQuiz(entry.result)}>Làm lại bộ câu hỏi</button>{sources(entry.result.citations)}
          {(entry.attempts || []).map(a => <details key={a.id} className="rounded-xl border p-3"><summary>Lượt #{a.id} · {new Date(a.completed_at).toLocaleString("vi-VN")} · {a.correct_count}/{a.total_questions} đúng · {a.incorrect_count} sai · {a.score}%</summary>
            {entry.result.items.map((q, i) => <div key={i} className="py-3 border-b text-sm space-y-1"><p className="font-semibold">{i + 1}. {q.question}</p><p>Bạn chọn: {a.answers[i] == null ? "Chưa trả lời / dữ liệu cũ không có lựa chọn" : q.options[a.answers[i]!]}</p><p>Đáp án đúng: {q.options[q.correct_index]}</p><p>{q.explanation}</p>{sources(entry.result.citations?.filter(c => q.source_markers?.includes(c.source_marker)))}</div>)}
          </details>)}
        </div></details>)}</section>}
      {(activityFilter === "all" || activityFilter === "summary") && <section className="space-y-3"><h3>Tóm tắt ({history.summaries.length})</h3>{history.summaries.map(entry => <details key={entry.id} className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer">Tóm tắt #{entry.id} · {new Date(entry.created_at).toLocaleString("vi-VN")} {entry.workspace_id === null && "· Chưa gán góc"}</summary><div className="mt-3 space-y-3"><p className="whitespace-pre-wrap break-words">{entry.result.summary}</p><ul className="list-disc pl-5">{entry.result.key_points?.map((p, i) => <li key={i}>{p}</li>)}</ul>{sources(entry.result.citations)}</div></details>)}</section>}
      {(activityFilter === "all" || activityFilter === "flashcard") && <section className="space-y-3"><h3>Flashcard ({history.flashcards.length})</h3>{history.flashcards.map(entry => <details key={entry.id} className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer">Bộ #{entry.id} · {entry.result.cards.length} thẻ · {new Date(entry.created_at).toLocaleString("vi-VN")} {entry.completed_at ? "· Đã ôn" : "· Chưa ôn"}</summary><div className="mt-3 space-y-3"><button className="phase-button" onClick={() => setCards(entry.result)}>Ôn lại</button>{entry.result.cards.map((c, i) => <div key={i} className="border-b py-2"><p className="font-semibold">{c.front}</p><p>{c.back}</p></div>)}{sources(entry.result.citations)}</div></details>)}</section>}
      {(activityFilter === "all" || activityFilter === "chat") && history.chats.length > 0 && <section className="space-y-3"><h3>Hỏi đáp cũ chưa gán góc</h3><p className="text-sm text-muted-foreground">Lịch sử cũ không có nguồn trích dẫn được lưu. Nội dung gốc được giữ nguyên.</p>{history.chats.map(c => <details key={c.id} className="rounded-xl border bg-card p-4"><summary>{c.question}</summary><p className="whitespace-pre-wrap mt-3">{c.answer}</p></details>)}</section>}
      {!history.quizzes.length && !history.summaries.length && !history.flashcards.length && !history.chats.length && <p>Chưa có kết quả học tập. Các kết quả tạo trong góc sẽ xuất hiện tại đây.</p>}
    </>}
  </div>;
}
