import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDatabase, resolveDatabasePath } from "../src/lib/server/commerce/database.ts";
import { buildExchangeBundle, buildExchangeManifest } from "../src/lib/server/commerce/exchange-export.ts";
import { initializeDatabase } from "../src/lib/server/commerce/initialize.ts";

const outputDir = process.argv[2];
if (!outputDir) {
  console.error("사용법: npm run exchange:export -- <출력 디렉터리>");
  process.exit(1);
}

function sourceCommit(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

const db = openDatabase(resolveDatabasePath());

try {
  initializeDatabase(db);
  const now = new Date();
  const bundle = buildExchangeBundle(db, now);
  mkdirSync(outputDir, { recursive: true });
  for (const [name, rows] of Object.entries(bundle)) {
    const body = rows.map((row) => JSON.stringify(row)).join("\n");
    writeFileSync(join(outputDir, `${name}.jsonl`), rows.length > 0 ? `${body}\n` : "");
  }
  const manifest = buildExchangeManifest(bundle, now, sourceCommit());
  writeFileSync(join(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.error(`교환 파일을 ${outputDir}에 썼습니다: ${JSON.stringify(manifest.files)}`);
} finally {
  db.close();
}
