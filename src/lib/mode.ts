/** What is real and what is simulated, in one place. Shown in the UI and the README. */
export function runtimeMode() {
  const db = process.env.DATABASE_URL ? "postgres" : "pglite";
  return {
    database: db as "postgres" | "pglite",
    dataMode: (process.env.DATA_MODE === "live" && db === "postgres" ? "live" : "demo") as "live" | "demo",
    ai: (process.env.ANTHROPIC_API_KEY ? "claude" : "rules") as "claude" | "rules",
    claudeModel: process.env.CLAUDE_MODEL || "claude-opus-5-5",
    messaging: "not_connected" as const,
    brandUrl: process.env.NEXT_PUBLIC_BRAND_URL || "https://example.com",
  };
}
