const wonFormatter = new Intl.NumberFormat("ko-KR");
const orderTimeFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hourCycle: "h23",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatWon(value: number) {
  return `${wonFormatter.format(value)}원`;
}

export function formatOrderTime(value: string) {
  return orderTimeFormatter.format(new Date(value));
}
