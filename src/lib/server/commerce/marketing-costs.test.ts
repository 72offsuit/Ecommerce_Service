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
  ensureMarketingCampaign,
  listMarketingCostEntries,
  MARKETING_COST_POLICY_VERSION,
  MESSAGE_COST_KRW,
  recordMessageSentCost,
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
    const now = new Date("2026-09-23T00:00:00.000Z");

    recordMessageSentCost(db, campaignId, "message:example", now);
    expect(() => recordMessageSentCost(db, campaignId, "message:example", now)).toThrow();
    expect(listMarketingCostEntries(db).filter(({ kind }) => kind === "message_sent"))
      .toEqual([expect.objectContaining({
        campaignId,
        sourceId: "message:example",
        amountKrw: MESSAGE_COST_KRW,
        policyVersion: MARKETING_COST_POLICY_VERSION,
        occurredAt: now.toISOString(),
      })]);
  });

  it("기존 T4 캠페인에 누락된 고정비를 최초 시각 기준으로 한 번 보완한다", () => {
    initializeDatabase(db);
    const campaignId = "CMP-20260923-004";
    const createdAt = "2026-09-23T00:00:00.000Z";
    db.prepare(`
      INSERT INTO marketing_campaigns (id, coupon_id, name, created_at)
      VALUES (?, NULL, 'T4 재구매 리마인더', ?)
    `).run(campaignId, createdAt);

    ensureMarketingCampaign(db, campaignId, "변경된 이름", new Date("2026-09-24T00:00:00.000Z"));
    ensureMarketingCampaign(db, campaignId, "변경된 이름", new Date("2026-09-25T00:00:00.000Z"));

    expect(listMarketingCostEntries(db).filter(({ campaignId: id }) => id === campaignId))
      .toEqual([expect.objectContaining({
        kind: "campaign_fixed",
        sourceId: campaignId,
        amountKrw: CAMPAIGN_FIXED_COST_KRW,
        policyVersion: MARKETING_COST_POLICY_VERSION,
        occurredAt: createdAt,
      })]);
    expect(db.prepare("SELECT name FROM marketing_campaigns WHERE id = ?").get(campaignId))
      .toEqual({ name: "T4 재구매 리마인더" });
  });
});
