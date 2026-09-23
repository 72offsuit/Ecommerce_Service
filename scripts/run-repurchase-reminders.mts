import { openDatabase, resolveDatabasePath } from "../src/lib/server/commerce/database.ts";
import { initializeDatabase } from "../src/lib/server/commerce/initialize.ts";
import { dispatchDueRepurchaseReminders } from "../src/lib/server/commerce/repurchase-reminder.ts";

const requestedAt = process.argv[2];
const now = requestedAt === undefined ? new Date() : new Date(requestedAt);

if (!Number.isFinite(now.getTime())) {
  throw new Error("리마인더 실행 시각은 올바른 ISO 8601 날짜여야 합니다.");
}

const db = openDatabase(resolveDatabasePath());

try {
  initializeDatabase(db);
  process.stdout.write(`${JSON.stringify(dispatchDueRepurchaseReminders(db, now))}\n`);
} finally {
  db.close();
}
