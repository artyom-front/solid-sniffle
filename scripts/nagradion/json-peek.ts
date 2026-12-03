// scripts/nagradion/json-peek.ts — показать структуру/фрагмент JSON-файла
// (диагностика ответов Наградиона). Usage:
//   bun scripts/nagradion/json-peek.ts <file> [path.like.in.json] [maxChars]
import { readFileSync } from "node:fs";

const [file, path = "", maxArg] = process.argv.slice(2);
if (!file) {
  console.error("Usage: bun scripts/nagradion/json-peek.ts <file> [a.b.0.c] [maxChars]");
  process.exit(2);
}
const max = Number(maxArg ?? 4000);
const data = JSON.parse(readFileSync(file, "utf8"));
let cur: unknown = data;
if (path) {
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) break;
    cur = Array.isArray(cur) ? cur[Number(part)] : (cur as Record<string, unknown>)[part];
  }
}
const out = JSON.stringify(cur, null, 1);
console.log(out.length > max ? out.slice(0, max) + `\n… (${out.length} chars total)` : out);
