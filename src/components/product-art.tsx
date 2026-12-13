/** Typographic SVG pack placeholders (no real product photography available). Replace with brand imagery. */
type Props = { productId: string; className?: string };

const STYLE: Record<string, { shape: "bottle" | "tube" | "jar"; body: string; cap: string; label: string; line: string }> = {
  "bond-repair-shampoo": { shape: "bottle", body: "#efe6dc", cap: "#1c1b19", label: "BOND REPAIR", line: "Shampoo · 250 ml" },
  "bond-repair-conditioner": { shape: "tube", body: "#e7ddd0", cap: "#1c1b19", label: "BOND REPAIR", line: "Conditioner · 200 ml" },
  "rosemary-hairfall-shampoo": { shape: "bottle", body: "#e3e8df", cap: "#2f3b2c", label: "ROSEMARY", line: "Hairfall Shampoo · 250 ml" },
  "anti-dandruff-shampoo": { shape: "bottle", body: "#e4e9ee", cap: "#24323d", label: "ANTI-DANDRUFF", line: "Shampoo · 250 ml" },
  "bond-repair-mask": { shape: "jar", body: "#f0e4d6", cap: "#9a5b2e", label: "BOND REPAIR", line: "Hair Mask · 200 ml" },
};

export function ProductArt({ productId, className }: Props) {
  const s = STYLE[productId] ?? STYLE["bond-repair-shampoo"];
  return (
    <svg viewBox="0 0 200 260" className={className} role="img" aria-label={`${s.label} ${s.line} (illustration)`}>
      <ellipse cx="100" cy="246" rx="62" ry="7" fill="#000" opacity="0.07" />
      {s.shape === "bottle" && (
        <>
          <rect x="84" y="14" width="32" height="30" rx="4" fill={s.cap} />
          <rect x="58" y="42" width="84" height="200" rx="22" fill={s.body} stroke="#00000014" />
        </>
      )}
      {s.shape === "tube" && (
        <>
          <rect x="80" y="210" width="40" height="34" rx="5" fill={s.cap} />
          <path d="M62 24 h76 l-8 190 h-60 z" fill={s.body} stroke="#00000014" />
          <rect x="62" y="18" width="76" height="10" rx="2" fill={s.body} stroke="#00000014" />
        </>
      )}
      {s.shape === "jar" && (
        <>
          <rect x="42" y="96" width="116" height="30" rx="8" fill={s.cap} />
          <rect x="46" y="122" width="108" height="120" rx="18" fill={s.body} stroke="#00000014" />
        </>
      )}
      <g transform={`translate(100 ${s.shape === "jar" ? 172 : s.shape === "tube" ? 112 : 142})`} textAnchor="middle" fill="#1c1b19">
        <text y="-18" fontFamily="var(--font-serif), Georgia, serif" fontSize="30">GOAT</text>
        <text y="4" fontFamily="var(--font-inter), sans-serif" fontSize="8.5" letterSpacing="2.2" fontWeight="600">{s.label}</text>
        <text y="20" fontFamily="var(--font-inter), sans-serif" fontSize="8" fill="#5e5a54">{s.line}</text>
      </g>
    </svg>
  );
}
