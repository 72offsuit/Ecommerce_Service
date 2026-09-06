import { rmSync } from "node:fs";
import { dirname } from "node:path";
import type { FullConfig } from "@playwright/test";

export default function cleanup(config: FullConfig) {
  rmSync(dirname(config.metadata.databasePath), { recursive: true, force: true });
}
