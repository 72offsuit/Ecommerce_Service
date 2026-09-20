import { openDatabase, resolveDatabasePath } from "../src/lib/server/commerce/database.ts";
import { listEventRecords } from "../src/lib/server/commerce/event-log.ts";
import { initializeDatabase } from "../src/lib/server/commerce/initialize.ts";

const db = openDatabase(resolveDatabasePath());

try {
  initializeDatabase(db);
  const records = listEventRecords(db);
  for (const record of records) {
    process.stdout.write(`${JSON.stringify(record)}\n`);
  }
} finally {
  db.close();
}
