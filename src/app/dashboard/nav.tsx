"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cx } from "@/components/ui";

export type NavItem = { href: string; label: string; group: string };
const KEEP = ["from", "to", "product", "concern", "region", "channel", "cohort", "source"];

export function Nav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const sp = useSearchParams();
  const keep = new URLSearchParams([...sp.entries()].filter(([k]) => KEEP.includes(k))).toString();
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav className="space-y-5">
      {groups.map((g) => (
        <div key={g}>
          <p className="px-3 text-[11px] uppercase tracking-[0.14em] text-ink-3">{g}</p>
          <ul className="mt-1">
            {items.filter((i) => i.group === g).map((i) => {
              const on = i.href === "/dashboard" ? path === i.href : path.startsWith(i.href);
              return (
                <li key={i.href}>
                  <Link href={keep ? `${i.href}?${keep}` : i.href} aria-current={on ? "page" : undefined}
                    className={cx("block rounded-lg px-3 py-1.5 text-[13px]", on ? "bg-ink text-white" : "text-ink-2 hover:bg-black/5 hover:text-ink")}>
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
