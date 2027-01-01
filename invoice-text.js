// The plain-text version of an Invoice, used as the email body so Jamie can read it without opening the PDF.
import { formatAmount, formatDate } from "./invoice.js";

export function invoiceText(invoice, settings = {}) {
  const out = [];
  out.push(`Invoice ${invoice.number} (${invoice.status === "draft" ? "draft for review" : invoice.status})`);
  out.push(`${settings.businessName || ""}`.trim());
  out.push(`Bill to: ${invoice.customerName}`);
  if (invoice.jobSite) out.push(`Job site: ${invoice.jobSite}`);
  out.push(`Days: ${formatDate(invoice.from)} to ${formatDate(invoice.to)}`);
  out.push(`Invoice date: ${formatDate(invoice.date)}   Due: ${formatDate(invoice.dueDate)}`);
  out.push("");
  for (const line of invoice.lines) {
    const site = line.site ? ` [${line.site}]` : "";
    out.push(`${formatDate(line.date)}  ${line.hours} h x $${formatAmount(line.rateCents)} = $${formatAmount(line.totalCents)}  ${line.description}${site}`);
  }
  out.push("");
  out.push(`Total hours: ${invoice.hours}`);
  out.push(`Total due: $${formatAmount(invoice.totalCents)} (not registered for GST)`);
  if (invoice.note) out.push("", invoice.note);
  if (settings.sheetUrl) {
    out.push("", `Fix the days or approve it in the sheet: ${settings.sheetUrl}`);
    out.push("Pick Approved in the Status column on the invoice's row.");
  } else {
    out.push("", "Reply with any changes, or say approved.");
  }
  return out.filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");
}

export function reviewEmail(invoice, settings = {}) {
  return { subject: `Invoice ${invoice.number} for review`, text: invoiceText(invoice, settings) };
}

export function customerEmail(invoice, settings = {}) {
  const text = [
    "Hi,",
    "",
    `Please find attached invoice ${invoice.number} for work from ${formatDate(invoice.from)} to ${formatDate(invoice.to)}.`,
    "",
    `Total due: $${formatAmount(invoice.totalCents)} by ${formatDate(invoice.dueDate)}.`,
    "",
    "Thanks",
    settings.businessName || "",
  ].join("\n").trim();
  return { subject: `Invoice ${invoice.number} from ${settings.businessName || "us"}`, text };
}
