"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { stopByToken } from "./actions";

export function StopButton({ token }: { token: string }) {
  const [done, setDone] = useState<boolean | null>(null);
  const [pending, start] = useTransition();
  if (done) return <p role="status" className="mt-6 rounded-xl bg-good-soft px-4 py-3 text-[14px] text-good">Done. These messages are switched off.</p>;
  return (
    <>
      <Button size="lg" className="mt-6 w-full" disabled={pending} onClick={() => start(async () => setDone((await stopByToken(token)).ok))}>
        {pending ? "Stopping…" : "Stop these messages"}
      </Button>
      {done === false && <p className="mt-3 text-[13px] text-bad">This link is no longer valid.</p>}
    </>
  );
}
