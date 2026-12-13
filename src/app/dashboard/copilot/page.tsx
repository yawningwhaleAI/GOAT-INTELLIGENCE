import { runtimeMode } from "@/lib/mode";
import { SUGGESTED_QUESTIONS } from "@/lib/ai/copilot-rules";
import { Note, PageHeader } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Chat } from "./chat";

export const metadata = { title: "Growth copilot" };

export default async function Copilot({ searchParams }: { searchParams: Promise<SP> }) {
  const { session } = await loadView(searchParams);
  const mode = runtimeMode();
  return (
    <>
      <PageHeader title="Growth copilot" description="Ask in plain language. Answers come only from read-only analytics functions over anonymised data; the copilot cannot run SQL, see contact details or change anything." />
      <Note className="mb-5">
        {mode.ai === "claude" ? <>Running on Claude ({mode.claudeModel}) with a fixed tool list. If Claude is unavailable, the rules engine answers.</> : <>No Anthropic API key is configured, so a deterministic rules engine answers with the same tools. Set ANTHROPIC_API_KEY to use Claude.</>}
        {" "}Every number in an answer is checked against the tool results; causal or efficacy wording is flagged.
        {session.role === "viewer" && " Your role sees aggregates only: comment text is never returned."}
      </Note>
      <Chat suggestions={SUGGESTED_QUESTIONS} />
    </>
  );
}
