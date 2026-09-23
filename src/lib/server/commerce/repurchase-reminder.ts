import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getEventCampaignId } from "./event-ids.ts";
import { recordSystemEvent } from "./event-log.ts";
import { ensureMarketingCampaign, recordMessageSentCost } from "./marketing-costs.ts";
import { normalizeKstTimestamp } from "./timestamps.ts";
import { withImmediateTransaction } from "./transaction.ts";

const campaignSourceId = "treatment:T4";
const campaignName = "T4 재구매 리마인더";

type PurchaseRow = {
  customerId: string;
  orderId: string;
  createdAt: string;
};

export type RepurchaseReminderCandidate = {
  campaignId: string;
  customerId: string;
  lastOrderId: string;
  averageCycleMs: number;
  recommendedAt: string;
};

export type RepurchaseReminderRunResult = {
  sent: number;
  failed: number;
  skippedDuplicate: number;
};

type DeliverySimulation = (candidate: RepurchaseReminderCandidate) => void;

function listDueCandidates(
  db: DatabaseSync,
  campaignId: string,
  now: Date,
): RepurchaseReminderCandidate[] {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) {
    throw new Error("올바른 리마인더 실행 시간이 필요합니다.");
  }

  const rows = db.prepare(`
    SELECT u.customer_id AS customerId, o.id AS orderId, o.created_at AS createdAt
    FROM orders o
    JOIN users u ON u.id = o.user_id
    ORDER BY u.customer_id, o.created_at, o.id
  `).all() as PurchaseRow[];
  const purchasesByCustomer = new Map<string, PurchaseRow[]>();

  for (const row of rows) {
    const purchases = purchasesByCustomer.get(row.customerId) ?? [];
    purchases.push(row);
    purchasesByCustomer.set(row.customerId, purchases);
  }

  const candidates: RepurchaseReminderCandidate[] = [];
  for (const purchases of purchasesByCustomer.values()) {
    if (purchases.length < 2) continue;
    const ordered = purchases.map((purchase) => ({
      ...purchase,
      createdAtMs: Date.parse(normalizeKstTimestamp(purchase.createdAt)),
    })).sort((left, right) => (
      left.createdAtMs - right.createdAtMs || left.orderId.localeCompare(right.orderId)
    ));
    const totalCycleMs = ordered.slice(1).reduce((total, purchase, index) => (
      total + purchase.createdAtMs - ordered[index].createdAtMs
    ), 0);
    const averageCycleMs = Math.round(totalCycleMs / (ordered.length - 1));
    if (averageCycleMs <= 0) continue;
    const lastPurchase = ordered.at(-1)!;
    const hasActiveProduct = db.prepare(`
      SELECT 1
      FROM order_items oi
      JOIN products p ON p.id = oi.product_id
      WHERE oi.order_id = ? AND p.active_status = 1
      LIMIT 1
    `).get(lastPurchase.orderId) !== undefined;
    if (!hasActiveProduct) continue;
    const recommendedAtMs = lastPurchase.createdAtMs + averageCycleMs;
    if (recommendedAtMs > nowMs) continue;
    candidates.push({
      campaignId,
      customerId: lastPurchase.customerId,
      lastOrderId: lastPurchase.orderId,
      averageCycleMs,
      recommendedAt: normalizeKstTimestamp(new Date(recommendedAtMs).toISOString()),
    });
  }

  return candidates;
}

function hasSentDelivery(db: DatabaseSync, candidate: RepurchaseReminderCandidate): boolean {
  return db.prepare(`
    SELECT 1 FROM repurchase_reminder_deliveries
    WHERE campaign_id = ? AND customer_id = ? AND last_order_id = ? AND status = 'sent'
  `).get(
    candidate.campaignId,
    candidate.customerId,
    candidate.lastOrderId,
  ) !== undefined;
}

function insertDelivery(
  db: DatabaseSync,
  id: string,
  candidate: RepurchaseReminderCandidate,
  status: "sent" | "failed",
  attemptedAt: string,
  failureReason: string | null,
): void {
  db.prepare(`
    INSERT INTO repurchase_reminder_deliveries (
      id, campaign_id, customer_id, last_order_id,
      average_cycle_ms, recommended_at, status, attempted_at, sent_at, failure_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    candidate.campaignId,
    candidate.customerId,
    candidate.lastOrderId,
    candidate.averageCycleMs,
    candidate.recommendedAt,
    status,
    attemptedAt,
    status === "sent" ? attemptedAt : null,
    failureReason,
  );
}

export function dispatchDueRepurchaseReminders(
  db: DatabaseSync,
  now: Date = new Date(),
  simulateDelivery: DeliverySimulation = () => {},
): RepurchaseReminderRunResult {
  const attemptedAt = normalizeKstTimestamp(now.toISOString());
  const campaignId = getEventCampaignId(db, campaignSourceId, now);
  const result: RepurchaseReminderRunResult = { sent: 0, failed: 0, skippedDuplicate: 0 };
  const candidates = listDueCandidates(db, campaignId, now);
  if (candidates.length === 0) return result;

  for (const candidate of candidates) {
    const deliveryId = randomUUID();
    try {
      const sent = withImmediateTransaction(db, () => {
        ensureMarketingCampaign(db, campaignId, campaignName, now);
        if (hasSentDelivery(db, candidate)) return false;
        insertDelivery(db, deliveryId, candidate, "sent", attemptedAt, null);
        simulateDelivery(candidate);
        recordMessageSentCost(db, campaignId, deliveryId, now);
        recordSystemEvent(db, candidate.customerId, {
          event_type: "push_sent",
          campaign_id: campaignId,
          treatment_id: "T4",
        }, now);
        return true;
      });
      if (sent) {
        result.sent += 1;
      } else {
        result.skippedDuplicate += 1;
      }
    } catch (error) {
      if (hasSentDelivery(db, candidate)) {
        result.skippedDuplicate += 1;
        continue;
      }
      const failureReason = error instanceof Error && error.message.length > 0
        ? error.message
        : "리마인더 모의 발송에 실패했습니다.";
      withImmediateTransaction(db, () => {
        ensureMarketingCampaign(db, campaignId, campaignName, now);
        insertDelivery(db, deliveryId, candidate, "failed", attemptedAt, failureReason);
      });
      result.failed += 1;
    }
  }

  return result;
}
