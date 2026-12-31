// Invoice actions that move an Invoice along: approve, change, send, lock and replace.
import { PAYMENT_DAYS, addDays, isRealDate, nextNumber, numberingYear, recalc } from "./invoice.js";
import { FIRST_YEAR } from "./invoice-drafts.js";

export function createStatusOps({ state, save, makeId, now, find, setEntries }) {
  function need(id, status, message) {
    const invoice = find(id);
    if (!invoice) throw new Error("That invoice is not there any more.");
    if (invoice.status !== status) throw new Error(message);
    return invoice;
  }

  function approveInvoice(id) {
    const invoice = need(id, "draft", "Only a draft can be approved.");
    invoice.status = "approved";
    invoice.approvedAt = now();
    save();
    return invoice;
  }

  function reopenInvoice(id) {
    const invoice = need(id, "approved", "Only an approved invoice can be changed.");
    invoice.status = "draft";
    delete invoice.approvedAt;
    save();
    return invoice;
  }

  function markInvoiceSent(id, date = now().slice(0, 10)) {
    const invoice = need(id, "approved", "Approve the invoice before sending it.");
    invoice.status = "sent";
    invoice.sentAt = now();
    invoice.sentOn = date;
    save();
    return invoice;
  }

  // The old invoice stays on record as replaced. The new one is a draft with the next number.
  function makeReplacement(id, date) {
    const original = need(id, "sent", "Only a sent invoice can be replaced.");
    if (!isRealDate(date)) throw new Error("Choose the invoice date.");
    const invoice = {
      ...original,
      id: makeId(),
      number: nextNumber(numberingYear(date, FIRST_YEAR), state.invoices.map((i) => i.number)),
      status: "draft",
      date,
      dueDate: addDays(date, PAYMENT_DAYS),
      createdAt: now(),
      replaces: original.id,
      lines: original.lines.map((line) => ({ ...line, id: makeId() })),
    };
    for (const key of ["sentAt", "sentOn", "approvedAt", "replacedBy"]) delete invoice[key];
    state.invoices.push(invoice);
    original.status = "replaced";
    original.replacedBy = invoice.id;
    setEntries(invoice.lines.map((line) => line.entryId), invoice.id);
    recalc(invoice);
    save();
    return invoice;
  }

  return { approveInvoice, reopenInvoice, markInvoiceSent, makeReplacement };
}
