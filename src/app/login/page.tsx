import { runtimeMode } from "@/lib/mode";
import { Wordmark } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata = { title: "Staff sign-in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const demo = runtimeMode().dataMode === "demo";
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <Wordmark sub="Repair Intelligence" className="text-[17px]" />
      <h1 className="mt-8 font-display text-[34px] leading-tight">Staff sign-in</h1>
      <LoginForm next={next ?? ""} />
      {demo && (
        <div className="mt-6 rounded-xl bg-warn-soft p-4 text-[13px] text-warn">
          <p className="font-medium">Demo accounts (password: <span className="font-mono">{process.env.DEMO_STAFF_PASSWORD ? "set by DEMO_STAFF_PASSWORD" : "goat-demo"}</span>)</p>
          <ul className="mt-1 space-y-0.5 font-mono text-[12px]">
            <li>admin@goat.demo — everything, incl. content &amp; privacy</li>
            <li>analyst@goat.demo — analysis, verbatims, AI, experiments</li>
            <li>viewer@goat.demo — aggregates only, no verbatims</li>
          </ul>
        </div>
      )}
    </div>
  );
}
