"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { login } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const input = "mt-1 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px]";
  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block text-[13px] font-medium">Email<input name="email" type="email" autoComplete="username" required className={input} /></label>
      <label className="block text-[13px] font-medium">Password<input name="password" type="password" autoComplete="current-password" required className={input} /></label>
      {state?.error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">{state.error}</p>}
      <Button size="lg" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
