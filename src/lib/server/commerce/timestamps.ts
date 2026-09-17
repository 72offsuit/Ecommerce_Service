import { CommerceError } from "./errors.ts";

const kstOffsetMs = 9 * 60 * 60 * 1000;
const timestampPattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

export function normalizeKstTimestamp(value: string): string {
  const match = timestampPattern.exec(value);
  if (!match) {
    throw new CommerceError("시간대가 포함된 올바른 ISO 8601 날짜가 필요합니다.");
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offset] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (
    month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]
    || Number(hourText) > 23 || Number(minuteText) > 59 || Number(secondText) > 59
    || (offset !== "Z" && (Number(offset.slice(1, 3)) > 23 || Number(offset.slice(4)) > 59))
  ) {
    throw new CommerceError("시간대가 포함된 올바른 ISO 8601 날짜가 필요합니다.");
  }

  const normalized = new Date(Date.parse(value) + kstOffsetMs).toISOString();
  if (!/^\d{4}-/.test(normalized)) {
    throw new CommerceError("KST 날짜의 연도는 네 자리여야 합니다.");
  }
  return normalized.replace("Z", "+09:00");
}
