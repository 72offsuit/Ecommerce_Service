import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import yaml from "js-yaml";
import {
  CAMPAIGN_FIXED_COST_KRW,
  MESSAGE_COST_KRW,
} from "../src/lib/server/commerce/marketing-costs.ts";

const configPath = process.argv[2];
if (!configPath) {
  throw new Error("AI_ROI/config/economic_config.yaml 경로가 필요합니다.");
}

const config = yaml.load(readFileSync(resolve(configPath), "utf8"));
const costs = config?.cost_accounting;
if (costs?.campaign_fixed_cost_krw !== CAMPAIGN_FIXED_COST_KRW
  || costs?.message_cost_krw !== MESSAGE_COST_KRW) {
  throw new Error("커머스와 AI_ROI의 캠페인·메시지 비용 정책이 일치하지 않습니다.");
}

console.log("캠페인·메시지 비용 정책 일치");
