import { listCatalogSnapshots } from "../src/lib/server/commerce/catalog-snapshot.ts";
import { openDatabase, resolveDatabasePath } from "../src/lib/server/commerce/database.ts";
import { initializeDatabase } from "../src/lib/server/commerce/initialize.ts";

const db = openDatabase(resolveDatabasePath());

try {
  initializeDatabase(db);
  const snapshots = listCatalogSnapshots(db);
  for (const snapshot of snapshots) {
    process.stdout.write(`${JSON.stringify(snapshot)}\n`);
  }
} finally {
  db.close();
}
