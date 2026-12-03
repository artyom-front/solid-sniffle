// ============================================================
// scripts/nagradion/sql.ts — read-only SQL runner for the sandbox
// (embedded PostgreSQL here ships no psql). Prints rows as a table.
// Usage: bun scripts/nagradion/sql.ts "SELECT ..." [--json]
// SELECT-only: the script refuses any other statement.
// ============================================================
import { db } from "@/lib/db";

const args = process.argv.slice(2);
const sql = args.filter((a) => !a.startsWith("--")).join(" ");
const asJson = args.includes("--json");
if (!sql) {
  console.error('Usage: bun scripts/nagradion/sql.ts "SELECT ..." [--json]');
  process.exit(2);
}
// diagnostический инструмент: только чтение
if (!/^\s*(select|with)\b/i.test(sql) || /;\s*\S/.test(sql)) {
  console.error("sql.ts: только один READ-ONLY запрос (SELECT / WITH)");
  process.exit(2);
}

const rows = (await db.$queryRawUnsafe(sql)) as Record<string, unknown>[];
if (asJson) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  if (rows.length === 0) console.log("(0 rows)");
  else {
    const cols = Object.keys(rows[0]);
    const fmt = (v: unknown) => {
      if (v === null || v === undefined) return "NULL";
      if (v instanceof Date) return v.toISOString();
      if (typeof v === "bigint") return v.toString();
      if (typeof v === "object") return JSON.stringify(v);
      return String(v);
    };
    const table = rows.map((r) => cols.map((c) => fmt(r[c])));
    const widths = cols.map((c, i) => Math.max(c.length, ...table.map((row) => row[i].length)));
    const line = (cells: string[]) => "| " + cells.map((c, i) => c.padEnd(widths[i])).join(" | ") + " |";
    console.log(line(cols));
    console.log("|" + widths.map((w) => "-".repeat(w + 2)).join("|") + "|");
    for (const row of table) console.log(line(row));
    console.log(`(${rows.length} rows)`);
  }
}
await db.$disconnect();
