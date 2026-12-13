"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { deleteMyData, withdrawMyConsent } from "./actions";

export function WithdrawButton({ type }: { type: "follow_up_reminders" | "marketing_reminders" }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { await withdrawMyConsent(type); router.refresh(); })}>
      {pending ? "Switching off…" : "Switch off"}
    </Button>
  );
}

export function DeleteMyData() {
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="py-3">
      {!confirm ? (
        <Button variant="secondary" className="w-full" onClick={() => setConfirm(true)}>Delete all my data</Button>
      ) : (
        <div className="rounded-xl bg-bad-soft p-4">
          <p className="text-[14px]">This erases your answers, routines, feedback, choices and contact details. It can&apos;t be undone.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="danger" disabled={pending} onClick={() => start(async () => {
              const r = await deleteMyData();
              if (r.ok) router.replace(`/my?deleted=${r.reference}`); else setError(r.error);
            })}>{pending ? "Deleting…" : "Yes, delete"}</Button>
            <Button variant="secondary" disabled={pending} onClick={() => setConfirm(false)}>Cancel</Button>
          </div>
          {error && <p className="mt-2 text-[13px] text-bad">{error}</p>}
        </div>
      )}
    </div>
  );
}
