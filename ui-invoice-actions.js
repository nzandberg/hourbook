// The buttons on an Invoice page, which depend on where the invoice is: draft, approved, sent, finished or replaced.
import { h } from "./ui-common.js";

const button = (label, onclick, className = "") => h("button", { type: "button", className, onclick }, label);
const today = () => new Date().toISOString().slice(0, 10);

export function invoiceActions({ store, invoice, act, share, save }) {
  // Finished invoices. Archive can be undone here. Paid and Void are set and cleared in the Google sheet.
  if (invoice.closed === "archived") {
    return [button("Bring it back (unarchive)", () => act(() => store.unarchiveInvoice(invoice.id)), "big")];
  }
  if (invoice.closed) return [];
  if (invoice.status === "draft") {
    return [
      button("Send to Jamie for review", () => share("review"), "primary big"),
      button("Jamie approved it", () => act(() => (save(), store.approveInvoice(invoice.id))), "big"),
      button("Save changes", () => act(() => (save(), invoice)), "big"),
      button("Discard this draft", () => {
        if (window.confirm("Discard this draft? The days can go on a new invoice.")) act(() => (store.discardDraft(invoice.id), "gone"));
      }, "link"),
    ];
  }
  if (invoice.status === "approved") {
    return [
      button("Send to the customer", () => share("customer"), "primary big"),
      button("I sent it, lock the invoice", () => {
        if (window.confirm("Lock this invoice? You will not be able to change it.")) act(() => store.markInvoiceSent(invoice.id));
      }, "big"),
      button("Needs changes", () => act(() => store.reopenInvoice(invoice.id)), "link"),
    ];
  }
  const actions = [button("Send or save the PDF again", () => share("customer"), "big")];
  if (invoice.status === "sent") {
    actions.push(
      button("Archive: I'm finished with this one", () => {
        if (window.confirm("Archive this invoice and its days? They move to Finished invoices and nothing is deleted.")) act(() => store.archiveInvoice(invoice.id));
      }, "big"),
      button("Make a replacement", () => act(() => store.makeReplacement(invoice.id, today())), "link"),
    );
  }
  return actions;
}
