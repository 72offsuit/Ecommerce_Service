// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "./database";
import { initializeDatabase } from "./initialize";
import {
  CAMPAIGN_FIXED_COST_KRW,
  listMarketingCostEntries,
  MARKETING_COST_POLICY_VERSION,
  MESSAGE_COST_KRW,
} from "./marketing-costs";
import { seedCoupons } from "./seed-data";

describe("마케팅 비용 원장", () => {
  let directory: string;
  let db: DatabaseSync;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-marketing-costs-"));
    db = openDatabase(join(directory, "commerce.sqlite"));
  });

  afterEach(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it("시드 쿠폰마다 캠페인 고정비를 한 번 기록하고 재초기화해도 보존한다", () => {
    initializeDatabase(db);
    const entries = listMarketingCostEntries(db);
    const campaigns = db.prepare(
      "SELECT id, coupon_id AS couponId FROM marketing_campaigns ORDER BY id",
    ).all();

    expect(CAMPAIGN_FIXED_COST_KRW).toBe(100_000);
    expect(MESSAGE_COST_KRW).toBe(30);
    expect(campaigns).toEqual(seedCoupons.map(({ id }) => ({
      id: `seed-coupon:${id}`,
      couponId: id,
    })).sort((a, b) => a.id.localeCompare(b.id)));
    expect(entries).toHaveLength(3);
    expect(entries.map(({ campaignId, kind, sourceId, amountKrw, policyVersion }) => ({
      campaignId, kind, sourceId, amountKrw, policyVersion,
    }))).toEqual(expect.arrayContaining(seedCoupons.map(({ id }) => ({
      campaignId: `seed-coupon:${id}`,
      kind: "campaign_fixed",
      sourceId: `seed-coupon:${id}`,
      amountKrw: CAMPAIGN_FIXED_COST_KRW,
      policyVersion: MARKETING_COST_POLICY_VERSION,
    }))));
    expect(entries.filter(({ kind }) => kind === "message_sent")).toEqual([]);

    initializeDatabase(db);
    expect(listMarketingCostEntries(db)).toEqual(entries);
  });

  it("동일한 비용 원인의 중복 기록을 거부한다", () => {
    initializeDatabase(db);
    const campaignId = `seed-coupon:${seedCoupons[0].id}`;
    const insertMessageCost = db.prepare(`
      INSERT INTO marketing_cost_entries (
        id, campaign_id, kind, source_id, amount_krw, policy_version, occurred_at
      ) VALUES (?, ?, 'message_sent', ?, ?, ?, ?)
    `);

    insertMessageCost.run(
      "message-cost:example", campaignId, "message:example",
      MESSAGE_COST_KRW, MARKETING_COST_POLICY_VERSION, new Date().toISOString(),
    );
    expect(() => insertMessageCost.run(
      "message-cost:duplicate", campaignId, "message:example",
      MESSAGE_COST_KRW, MARKETING_COST_POLICY_VERSION, new Date().toISOString(),
    )).toThrow();
    expect(listMarketingCostEntries(db).filter(({ kind }) => kind === "message_sent"))
      .toHaveLength(1);
  });
});
