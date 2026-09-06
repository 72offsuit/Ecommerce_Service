import type { DatabaseSync } from "node:sqlite";
import { openDatabase, resolveDatabasePath } from "./database";
import { initializeDatabase } from "./initialize";

export function withCommerceDatabase<T>(run: (db: DatabaseSync) => T): T {
  const db = openDatabase(resolveDatabasePath());

  try {
    initializeDatabase(db);
    return run(db);
  } finally {
    db.close();
  }
}
