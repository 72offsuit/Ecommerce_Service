import { calculateContribution } from "../src/lib/server/commerce/contribution.ts";
import { openDatabase, resolveDatabasePath } from "../src/lib/server/commerce/database.ts";
import { initializeDatabase } from "../src/lib/server/commerce/initialize.ts";

const db = openDatabase(resolveDatabasePath());

try {
  initializeDatabase(db);
  process.stdout.write(`${JSON.stringify(calculateContribution(db))}\n`);
} finally {
  db.close();
}
