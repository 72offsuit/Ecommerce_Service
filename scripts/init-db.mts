import { openDatabase, resolveDatabasePath } from "../src/lib/server/commerce/database.ts";
import { initializeDatabase } from "../src/lib/server/commerce/initialize.ts";

const databasePath = resolveDatabasePath();
const db = openDatabase(databasePath);

try {
  initializeDatabase(db);
  console.log(`SQLite 초기화 완료: ${databasePath}`);
} finally {
  db.close();
}
