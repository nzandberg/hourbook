// Invoice rules: which days are waiting, numbering, money, and turning a Customer's Entries into a Draft.
const DAY_MS = 86400000;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
export const PAYMENT_DAYS = 7;

function parseISO(iso) {
  const m = ISO.exec(iso || "");
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(t).getUTCMonth() === Number(m[2]) - 1 ? t : null;
}
const fromTime = (t) => new Date(t).toISOString().slice(0, 10);

export const isRealDate = (iso) => parseISO(iso) !== null;

// A finished invoice is hidden from the main list: archived, paid or void (the last two are set in the sheet).
// A replaced invoice is finished too. Nothing finished is ever deleted, so its number stays used.
export const isFinished = (invoice) => Boolean(invoice.closed) || invoice.status === "replaced";
const LABELS = { draft: "Draft", approved: "Approved", sent: "Sent", replaced: "Replaced" };
const CLOSED_LABELS = { paid: "Paid", archived: "Archived", void: "Void" };
export const invoiceLabel = (invoice) => CLOSED_LABELS[invoice.closed] || LABELS[invoice.status] || invoice.status;
export const invoiceClass = (invoice) => invoice.closed || invoice.status;

export function addDays(iso, n) {
  const t = parseISO(iso);
  if (t === null) throw new Error("Choose a real date.");
  return fromTime(t + n * DAY_MS);
}

// What has not been invoiced yet for a customer, oldest day first. Optionally only days from..to.
export function uninvoicedEntries(entries, customerId, from = "", to = "") {
  if (!customerId) return [];
  return entries
    .filter((e) => e.customerId === customerId && !e.invoiceId && (!from || e.date >= from) && (!to || e.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

// From the oldest day not yet invoiced to today (or to the newest such day, if that is later), so no day is ever missed.
export function uninvoicedRange(entries, customerId, today) {
  const waiting = uninvoicedEntries(entries, customerId);
  if (!waiting.length) return null;
  const last = waiting[waiting.length - 1].date;
  return { from: waiting[0].date, to: last > today ? last : today };
}

export function formatDate(iso) {
  const m = ISO.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || "");
}

export function formatAmount(cents) {
  const abs = Math.abs(cents);
  const dollars = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${cents < 0 ? "-" : ""}${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

export const toCents = (dollars) => Math.round(Number(dollars) * 100);
export const lineCents = (rateCents, hours) => Math.round(rateCents * hours);

// Invoices are numbered YEAR-001, YEAR-002 ... and start again each January. Nothing before firstYear is used.
export function numberingYear(dateIso, firstYear = 2027) {
  return Math.max(Number(String(dateIso).slice(0, 4)), firstYear);
}

export function nextNumber(year, existingNumbers) {
  const prefix = `${year}-`;
  let highest = 0;
  for (const number of existingNumbers) {
    if (!String(number).startsWith(prefix)) continue;
    const n = Number(String(number).slice(prefix.length));
    if (Number.isInteger(n) && n > highest) highest = n;
  }
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

const shortTime = (t) => t.replace(/^0/, "");

export function describe(entry) {
  const times = entry.from && entry.to ? `${shortTime(entry.from)}-${shortTime(entry.to)} ` : "";
  return `${times}${entry.note || "Labour"}`.trim();
}

export function recalc(invoice) {
  for (const line of invoice.lines) line.totalCents = lineCents(line.rateCents, line.hours);
  invoice.totalCents = invoice.lines.reduce((sum, line) => sum + line.totalCents, 0);
  invoice.hours = Math.round(invoice.lines.reduce((sum, line) => sum + line.hours, 0) * 100) / 100;
  return invoice;
}

// A Draft takes each day's figures as they are now, so make it after Jamie's corrections have arrived.
export function buildDraft({ customer, entries, from, to, date, existingNumbers, firstYear, makeId, now }) {
  if (!isRealDate(from) || !isRealDate(to)) throw new Error("Choose the From and To dates.");
  if (to < from) throw new Error("The To date is before the From date.");
  if (!isRealDate(date)) throw new Error("Choose the invoice date.");
  const chosen = entries
    .filter((e) => e.customerId === customer.id && !e.invoiceId && e.date >= from && e.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  if (!chosen.length) {
    throw new Error(`No days to invoice for ${customer.name} from ${formatDate(from)} to ${formatDate(to)}.`);
  }
  const addressOf = (id) => customer.sites.find((s) => s.id === id)?.address;
  const sites = [...new Set(chosen.map((e) => addressOf(e.siteId)).filter(Boolean))];
  const rateCents = toCents(customer.rate);
  const invoice = {
    id: makeId(),
    number: nextNumber(numberingYear(date, firstYear), existingNumbers),
    status: "draft",
    customerId: customer.id,
    customerName: customer.name,
    customerEmail: customer.email,
    from,
    to,
    date,
    dueDate: addDays(date, PAYMENT_DAYS),
    jobSite: sites.length === 1 ? sites[0] : "",
    note: "",
    createdAt: now(),
    lines: chosen.map((e) => ({
      id: makeId(),
      entryId: e.id,
      date: e.date,
      description: describe(e),
      site: sites.length > 1 ? addressOf(e.siteId) || "" : "",
      hours: e.hours,
      rateCents: e.rate ? toCents(e.rate) : rateCents,
    })),
  };
  return recalc(invoice);
}
