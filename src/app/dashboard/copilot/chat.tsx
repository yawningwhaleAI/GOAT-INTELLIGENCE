"use client";
import { useState, useTransition } from "react";
import { Badge, Button, cx } from "@/components/ui";
import type { GroundedAnswer } from "@/lib/ai/copilot";
import { ask } from "./actions";

type Turn = { role: "user"; content: string } | { role: "assistant"; content: string; meta: GroundedAnswer };

export function Chat({ suggestions }: { suggestions: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (question: string) => {
    if (!question.trim() || pending) return;
    const history = turns.map((t) => ({ role: t.role, content: t.content }));
    setTurns((t) => [...t, { role: "user", content: question }]);
    setQ(""); setError(null);
    start(async () => {
      const r = await ask({ question, history });
      if (r.ok) setTurns((t) => [...t, { role: "assistant", content: r.answer.answer, meta: r.answer }]);
      else setError(r.error);
    });
  };
  return (
    <div className="flex flex-col gap-4">
      {!turns.length && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-line-strong bg-surface px-3 py-1.5 text-left text-[13px] hover:border-ink">{s}</button>)}
        </div>
      )}
      <div className="space-y-4" aria-live="polite">
        {turns.map((t, i) => (
          <div key={i} className={cx("rounded-2xl p-4", t.role === "user" ? "ml-auto max-w-[80%] bg-ink text-white" : "border border-line bg-surface")}>
            <p className="whitespace-pre-line text-[14px] leading-relaxed">{t.content}</p>
            {t.role === "assistant" && (
              <div className="mt-3 border-t border-line pt-2 text-[12px] text-ink-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>{t.meta.mode}</Badge>
                  <Badge tone={t.meta.grounding.passed ? "good" : "bad"} title={t.meta.grounding.unverified?.join(", ")}>{t.meta.grounding.passed ? "Every number traced to a tool result" : `Unverified numbers: ${t.meta.grounding.unverified?.join(", ")}`}</Badge>
                  <Badge tone={t.meta.language.passed ? "good" : "warn"}>{t.meta.language.passed ? "No causal/efficacy claims" : `Check wording: ${t.meta.language.flagged.map((f) => f.phrase).join(", ")}`}</Badge>
                </div>
                {t.meta.note && <p className="mt-1">{t.meta.note}</p>}
                {t.meta.calls.length > 0 && (
                  <details className="mt-2">
                    <summary className="cursor-pointer">Data used ({t.meta.calls.length} read-only call{t.meta.calls.length > 1 ? "s" : ""}: {t.meta.calls.map((c) => c.tool).join(", ")})</summary>
                    <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-black/[0.03] p-3 text-[11px]">{JSON.stringify(t.meta.calls.map((c) => ({ tool: c.tool, args: c.args, ok: c.ok, result: c.result })), null, 2)}</pre>
                  </details>
                )}
              </div>
            )}
          </div>
        ))}
        {pending && <p className="text-[13px] text-ink-2">Looking at the data…</p>}
        {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">{error}</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(q); }} className="sticky bottom-4 flex gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={800} placeholder="Ask about concerns, satisfaction, themes, experiments or the holdout…" aria-label="Question"
          className="h-10 flex-1 rounded-xl bg-transparent px-3 text-[14px] outline-none" />
        <Button disabled={pending || q.trim().length < 2}>Ask</Button>
      </form>
    </div>
  );
}
