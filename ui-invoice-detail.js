// The page for one Invoice: editable while it is a draft, read-only once approved or sent.
import { formatAmount, formatDate, invoiceLabel, invoiceClass } from "./invoice.js";
import { invoiceActions } from "./ui-invoice-actions.js";
import { shareInvoice } from "./ui-invoice-share.js";
import { h, showMessage } from "./ui-common.js";

export const statusLabel = invoiceLabel;

function notice(invoice) {
  if (invoice.closed === "archived") return "Archived. It is hidden from the main list and nothing is deleted.";
  if (invoice.closed === "paid") return "Marked Paid in the Google sheet. To bring it back, clear its Status cell in the sheet.";
  if (invoice.closed === "void") return "Marked Void in the Google sheet. Its number is not reused, and its days are free to go on another invoice.";
  if (invoice.status === "replaced") return "This invoice was replaced. It stays on record.";
  if (invoice.status === "sent") return `Sent on ${formatDate(invoice.sentOn)}. It is locked.`;
  if (invoice.status === "approved") {
    return `${invoice.approvedBy === "Jamie" ? "\u2714 Approved by Jamie. " : "Approved. "}Send it to the customer when you are ready.`;
  }
  if (invoice.status === "draft" && invoice.reviewSent) return "With Jamie for review. Her changes to the days appear here by themselves.";
  return "";
}

// Where the email goes. The phone's share menu can't fill in an address, so the page shows it.
function emailNote(invoice, settings) {
  if (invoice.status === "draft") {
    return settings.jamieEmail ? `For review, send it to Jamie: ${settings.jamieEmail}` : "Add Jamie's email in Settings so you know where to send it.";
  }
  if (invoice.status === "approved" || invoice.status === "sent") return `Customer's billing email: ${invoice.customerEmail}`;
  return "";
}

function sendAddress(invoice, settings) {
  if (invoice.status === "draft") return settings.jamieEmail || "";
  if (invoice.status === "approved") return invoice.customerEmail || "";
  return "";
}

async function copyAddress(address, message) {
  try {
    await navigator.clipboard.writeText(address);
    showMessage(message, `Copied ${address}. Paste it into the To box.`);
  } catch {
    showMessage(message, `Could not copy. The address is ${address}`, true);
  }
}

export function renderInvoiceDetail({ store, box, invoice, onBack, onChange, onReview, share = shareInvoice }) {
  const editable = invoice.status === "draft";
  const message = h("p", { className: "message", role: "status", "aria-live": "polite" });
  const inputs = new Map();
  const note = h("textarea", { rows: 2, "aria-label": "Note on the invoice" }, invoice.note || "");
  const date = h("input", { type: "date", value: invoice.date, "aria-label": "Invoice date" });

  const collect = () => ({
    lines: invoice.lines.map((line) => ({ id: line.id, hours: inputs.get(line.id).hours.value, description: inputs.get(line.id).description.value })),
    note: note.value,
    date: date.value,
  });
  const save = () => {
    if (editable) store.updateDraft(invoice.id, collect());
  };
  const act = (run) => {
    try {
      onChange(run());
    } catch (error) {
      showMessage(message, error.message, true);
    }
  };

  function lineRow(line) {
    const when = formatDate(line.date);
    if (!editable) {
      const what = line.site ? `${line.description} (${line.site})` : line.description;
      return h("li", { className: "inv-line" }, h("div", { className: "entry-top" }, h("strong", {}, when), h("span", {}, `${line.hours} h · $${formatAmount(line.totalCents)}`)), h("div", { className: "note" }, what));
    }
    const hours = h("input", { type: "text", inputmode: "decimal", value: String(line.hours), "aria-label": `Hours for ${when}` });
    const description = h("input", { type: "text", value: line.description, "aria-label": `What was done on ${when}` });
    inputs.set(line.id, { hours, description });
    const remove = h("button", { type: "button", className: "link", onclick: () => act(() => store.removeLine(invoice.id, line.id)) }, "Remove day");
    return h("li", { className: "inv-line" }, h("div", { className: "entry-top" }, h("strong", {}, when), remove),
      h("div", { className: "row" }, h("div", {}, h("label", {}, "Hours"), hours), h("div", { className: "wide" }, h("label", {}, "What was done"), description)));
  }

  const doShare = (kind) => share({ store, invoiceId: invoice.id, kind, message, beforeShare: save, onReview });
  const info = notice(invoice);
  // replaceChildren does not unpack lists or skip empty values, so flatten and filter first.
  const children = [
    h("button", { type: "button", className: "link", onclick: onBack }, "‹ All invoices"),
    h("h2", {}, `Invoice ${invoice.number}`),
    h("p", { className: `badge ${invoiceClass(invoice)}` }, invoiceLabel(invoice)),
    info && h("p", { className: "note" }, info),
    h("p", {}, h("strong", {}, invoice.customerName), invoice.jobSite ? ` · ${invoice.jobSite}` : "", h("br"), `${formatDate(invoice.from)} to ${formatDate(invoice.to)}`),
    emailNote(invoice, store.getSettings()) && h("p", { className: "note" }, emailNote(invoice, store.getSettings())),
    sendAddress(invoice, store.getSettings()) && h("button", { type: "button", className: "big", onclick: () => copyAddress(sendAddress(invoice, store.getSettings()), message) }, "Copy address"),
    h("ol", { className: "inv-lines" }, invoice.lines.map(lineRow)),
    editable ? [h("label", {}, "Invoice date"), date, h("label", {}, "Note (optional)"), note] : invoice.note && h("p", { className: "note" }, invoice.note),
    h("p", { className: "inv-total" }, h("span", {}, `${invoice.hours} hours`), h("strong", {}, `Total $${formatAmount(invoice.totalCents)}`)),
    h("p", { className: "note" }, `Due ${formatDate(invoice.dueDate)}`),
    ...invoiceActions({ store, invoice, act, share: doShare, save }),
    message,
  ];
  box.replaceChildren(...children.flat().filter((child) => child !== null && child !== undefined && child !== false && child !== ""));
  const fields = [...box.querySelectorAll("input, textarea")];
  const originalValues = fields.map((field) => field.value);
  return {
    isDirty: () => fields.some((field, index) => field.value !== originalValues[index]),
    warnOfUpdate: () => showMessage(message, "The invoice changed on the sheet. Your unsaved edits are still here. Copy them, then go back and reopen the invoice.", true),
  };
}
