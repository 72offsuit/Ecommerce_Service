import type { DatabaseSync } from "node:sqlite";

export const MESSAGE_COST_KRW = 30;
export const CAMPAIGN_FIXED_COST_KRW = 100_000;
export const MARKETING_COST_POLICY_VERSION = "marketing-cost-v1";

export type MarketingCostEntry = {
  id: string;
  campaignId: string;
  kind: "campaign_fixed" | "message_sent";
  sourceId: string;
  amountKrw: number;
  policyVersion: string;
  occurredAt: string;
};

type SeedCouponCampaign = { id: string; name: string };

function recordCampaignFixedCost(
  db: DatabaseSync,
  campaignId: string,
  occurredAt: string,
): void {
  db.prepare(`
    INSERT INTO marketing_cost_entries (
      id, campaign_id, kind, source_id, amount_krw, policy_version, occurred_at
    ) VALUES (?, ?, 'campaign_fixed', ?, ?, ?, ?)
    ON CONFLICT DO NOTHING
  `).run(
    `campaign-fixed:${campaignId}`,
    campaignId,
    campaignId,
    CAMPAIGN_FIXED_COST_KRW,
    MARKETING_COST_POLICY_VERSION,
    occurredAt,
  );
}

export function ensureMarketingCampaign(
  db: DatabaseSync,
  campaignId: string,
  name: string,
  now: Date,
): void {
  db.prepare(`
    INSERT INTO marketing_campaigns (id, coupon_id, name, created_at)
    VALUES (?, NULL, ?, ?)
    ON CONFLICT (id) DO NOTHING
  `).run(campaignId, name, now.toISOString());
  const campaign = db.prepare(`
    SELECT created_at AS createdAt FROM marketing_campaigns WHERE id = ?
  `).get(campaignId) as { createdAt: string };
  recordCampaignFixedCost(db, campaignId, campaign.createdAt);
}

export function recordMessageSentCost(
  db: DatabaseSync,
  campaignId: string,
  sourceId: string,
  occurredAt: Date,
): void {
  db.prepare(`
    INSERT INTO marketing_cost_entries (
      id, campaign_id, kind, source_id, amount_krw, policy_version, occurred_at
    ) VALUES (?, ?, 'message_sent', ?, ?, ?, ?)
  `).run(
    `message-sent:${sourceId}`,
    campaignId,
    sourceId,
    MESSAGE_COST_KRW,
    MARKETING_COST_POLICY_VERSION,
    occurredAt.toISOString(),
  );
}

export function initializeSeedCouponCampaignCosts(
  db: DatabaseSync,
  coupons: readonly SeedCouponCampaign[],
  now: Date,
): void {
  const insertCampaign = db.prepare(`
    INSERT INTO marketing_campaigns (id, coupon_id, name, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING
  `);
  const getCampaign = db.prepare(`
    SELECT created_at AS createdAt FROM marketing_campaigns WHERE id = ?
  `);
  for (const coupon of coupons) {
    const campaignId = `seed-coupon:${coupon.id}`;
    insertCampaign.run(campaignId, coupon.id, coupon.name, now.toISOString());
    const campaign = getCampaign.get(campaignId) as { createdAt: string };
    recordCampaignFixedCost(db, campaignId, campaign.createdAt);
  }
}

export function listMarketingCostEntries(db: DatabaseSync): MarketingCostEntry[] {
  return db.prepare(`
    SELECT id, campaign_id AS campaignId, kind, source_id AS sourceId,
      amount_krw AS amountKrw, policy_version AS policyVersion, occurred_at AS occurredAt
    FROM marketing_cost_entries ORDER BY occurred_at, id
  `).all() as MarketingCostEntry[];
}
