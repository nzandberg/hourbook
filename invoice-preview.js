// The one-line summary under the invoice dates: what an invoice would contain right now.
import { formatAmount, formatDate, isRealDate, lineCents, toCents, uninvoicedEntries } from "./invoice.js";

const countDays = (entries) => new Set(entries.map((e) => e.date)).size;
const word = (n, one, many) => (n === 1 ? one : many);

export function previewText({ entries, customer, from, to }) {
  if (!customer) return "Choose a customer.";
  const waiting = uninvoicedEntries(entries, customer.id);
  if (!waiting.length) return `Nothing waiting to be invoiced for ${customer.name}.`;
  if (!isRealDate(from) || !isRealDate(to)) return "Choose the From and To dates.";
  if (to < from) return "The To date is before the From date.";

  const inRange = uninvoicedEntries(entries, customer.id, from, to);
  if (!inRange.length) {
    const n = countDays(waiting);
    return `No days between these dates. ${n} ${word(n, "day is", "days are")} not yet invoiced, from ${formatDate(waiting[0].date)} to ${formatDate(waiting[waiting.length - 1].date)}.`;
  }
  const n = countDays(inRange);
  const hours = Math.round(inRange.reduce((sum, e) => sum + e.hours, 0) * 100) / 100;
  const cents = inRange.reduce((sum, e) => sum + lineCents(toCents(customer.rate), e.hours), 0);
  return `${n} ${word(n, "day", "days")}, ${hours} ${word(hours, "hour", "hours")}, $${formatAmount(cents)} not yet invoiced.`;
}
