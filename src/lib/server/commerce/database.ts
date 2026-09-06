import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function resolveDatabasePath(): string {
  return resolve(process.env.ECOMMERCE_DB_PATH ?? "data/ecommerce.sqlite");
}

export function openDatabase(databasePath: string): DatabaseSync {
  if (databasePath.length === 0) {
    throw new Error("SQLite 파일 경로가 필요합니다.");
  }

  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  return new DatabaseSync(databasePath, {
    enableForeignKeyConstraints: true,
    timeout: 5000,
  });
}
