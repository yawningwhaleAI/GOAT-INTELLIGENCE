/** Helpers for plain <form action> server actions on dashboard pages: read fields, go back with a message. */
import { redirect } from "next/navigation";

export const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
export const optStr = (f: FormData, k: string) => str(f, k) || null;
export const int = (f: FormData, k: string) => {
  const v = str(f, k);
  return /^-?\d+$/.test(v) ? Number(v) : null;
};
export const num = (f: FormData, k: string) => {
  const v = str(f, k);
  return v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
};
export const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Redirect back to a dashboard page with a one-line status shown by <Flash>. */
export function back(path: string, msg: string, kind: "ok" | "err" = "ok"): never {
  const [p, q] = path.split("?");
  const sp = new URLSearchParams(q);
  sp.delete("ok"); sp.delete("err");
  sp.set(kind, msg.slice(0, 200));
  redirect(`${p}?${sp.toString()}`);
}
