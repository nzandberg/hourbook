// Lays out an Invoice as a PDF, following the example invoice. Returns the file as a string.
import { formatAmount, formatDate } from "./invoice.js";
import { assemble, Page } from "./pdf-file.js";
import { wrap } from "./pdf-text.js";

const PAGE_W = 595;
const PAGE_H = 842;
const LEFT = 45;
const RIGHT = PAGE_W - 45;
const COL = { date: LEFT, desc: LEFT + 62, hours: RIGHT - 150, rate: RIGHT - 85, total: RIGHT };
const DESC_WIDTH = COL.hours - COL.desc - 38;
const FOOTER_SPACE = 170;

export function buildPdf(invoice, settings = {}) {
  const pages = [];
  let page;
  let y;

  const newPage = () => {
    page = new Page();
    pages.push(page);
    page.text(LEFT, 795, "Invoice", 22, true);
    page.text(RIGHT, 795, `Invoice #${invoice.number}`, 12, true, "right");
    y = 770;
  };

  const tableHead = () => {
    page.text(COL.date, y, "Date", 10, true);
    page.text(COL.desc, y, "Job description", 10, true);
    page.text(COL.hours, y, "Hours", 10, true, "right");
    page.text(COL.rate, y, "Rate", 10, true, "right");
    page.text(COL.total, y, "Line total", 10, true, "right");
    page.line(LEFT, y - 5, RIGHT, y - 5, 1);
    y -= 22;
  };

  newPage();
  page.text(RIGHT, 775, `Date: ${formatDate(invoice.date)}`, 11, false, "right");
  y = 750;
  page.text(LEFT, y, "Bill to:", 10, true);
  page.text(PAGE_W / 2 + 10, y, "From:", 10, true);
  y -= 15;
  const columnWidth = RIGHT - (PAGE_W / 2 + 10);
  const billTo = wrap(invoice.customerName, 11, PAGE_W / 2 - 20 - LEFT);
  const from = [settings.businessName, ...(settings.businessAddress || []), settings.businessEmail]
    .filter(Boolean)
    .flatMap((part) => wrap(part, 11, columnWidth));
  for (let i = 0; i < Math.max(billTo.length, from.length); i++) {
    if (billTo[i]) page.text(LEFT, y, billTo[i], 11);
    if (from[i]) page.text(PAGE_W / 2 + 10, y, from[i], 11);
    y -= 14;
  }
  y -= 6;
  if (invoice.jobSite) {
    page.text(LEFT, y, `Job site: ${invoice.jobSite}`, 11, true);
    y -= 20;
  }
  y -= 4;
  tableHead();

  for (const line of invoice.lines) {
    const text = line.site ? `${line.description} (${line.site})` : line.description;
    const wrapped = wrap(text, 10, DESC_WIDTH);
    if (y - wrapped.length * 13 < FOOTER_SPACE) {
      newPage();
      tableHead();
    }
    page.text(COL.date, y, formatDate(line.date).slice(0, 5), 10);
    wrapped.forEach((part, i) => page.text(COL.desc, y - i * 13, part, 10));
    page.text(COL.hours, y, String(line.hours), 10, false, "right");
    page.text(COL.rate, y, `$${formatAmount(line.rateCents)}`, 10, false, "right");
    page.text(COL.total, y, formatAmount(line.totalCents), 10, false, "right");
    y -= wrapped.length * 13 + 5;
  }

  if (y < FOOTER_SPACE + 5) {
    newPage();
    y = 740;
  }
  page.line(LEFT, y + 6, RIGHT, y + 6, 1);
  y -= 12;
  page.text(COL.rate, y, "Total hours", 10, false, "right");
  page.text(COL.total, y, String(invoice.hours), 10, false, "right");
  y -= 18;
  page.text(COL.rate, y, "Total due", 12, true, "right");
  page.text(COL.total, y, `$${formatAmount(invoice.totalCents)}`, 12, true, "right");
  y -= 30;
  page.text(LEFT, y, "Please note this company is not registered for GST", 10);
  y -= 24;
  page.text(LEFT, y, "Payment details", 10, true);
  y -= 14;
  for (const part of settings.paymentLines || []) {
    page.text(LEFT, y, part, 10);
    y -= 13;
  }
  page.text(LEFT, y, `Total due by ${formatDate(invoice.dueDate)} (7 days from invoice date)`, 10);
  y -= 13;
  if (settings.contactLine) {
    page.text(LEFT, y, settings.contactLine, 10);
    y -= 13;
  }
  if (invoice.note) {
    y -= 7;
    for (const part of wrap(invoice.note, 10, RIGHT - LEFT)) {
      page.text(LEFT, y, part, 10);
      y -= 13;
    }
  }

  pages.forEach((p, i) => p.text(PAGE_W / 2, 28, `Page ${i + 1} of ${pages.length}`, 8, false, "center"));
  return assemble(pages.map((p) => p.stream()), PAGE_W, PAGE_H);
}
