// The Invoices tab: make an invoice for everything not yet invoiced, and open any invoice.
import { addDays, formatAmount, invoiceClass, invoiceLabel, isFinished, uninvoicedRange } from "./invoice.js";
import { previewText } from "./invoice-preview.js";
import { todayISO } from "./logic.js";
import { $, h, option, showMessage } from "./ui-common.js";
import { renderInvoiceDetail } from "./ui-invoice-detail.js";

export function initInvoices({ store, sync, onChange }) {
  const message = $("inv-message");
  let openId = "";
  let openSnapshot = "";
  let detail = null;

  // Starts on the customer from the most recently saved day.
  function fillCustomers() {
    const customers = store.listCustomers();
    $("inv-customer").replaceChildren(option("", customers.length ? "Choose a customer…" : "Add a customer on the Log hours tab first"));
    for (const customer of customers) $("inv-customer").append(option(customer.id, customer.name));
    $("inv-customer").value = store.defaultCustomerId();
  }

  // From the oldest day not yet invoiced to today. With nothing waiting, the last two weeks.
  function fillDates() {
    const today = todayISO();
    const range = uninvoicedRange(store.listEntries(), $("inv-customer").value, today);
    $("inv-from").value = range ? range.from : addDays(today, -13);
    $("inv-to").value = range ? range.to : today;
    $("inv-date").value = today;
  }

  function renderPreview() {
    $("inv-preview").textContent = previewText({
      entries: store.listEntries(),
      customer: store.getCustomer($("inv-customer").value),
      from: $("inv-from").value,
      to: $("inv-to").value,
    });
  }

  $("inv-customer").addEventListener("change", () => {
    fillDates();
    renderPreview();
  });
  for (const id of ["inv-from", "inv-to"]) {
    for (const type of ["input", "change"]) $(id).addEventListener(type, renderPreview);
  }

  function item(invoice) {
    return h("li", {}, h("button", { type: "button", className: "inv-item", onclick: () => open(invoice.id) },
      h("span", { className: "entry-top" }, h("strong", {}, invoice.number), h("span", {}, `$${formatAmount(invoice.totalCents)}`)),
      h("span", {}, invoice.customerName), h("span", { className: `badge ${invoiceClass(invoice)}` }, invoiceLabel(invoice))));
  }

  // Current invoices on top. Archived, paid, void and replaced ones go in one collapsed list, so the main list stays short.
  function renderList() {
    const all = store.listInvoices();
    const current = all.filter((i) => !isFinished(i));
    const finished = all.filter(isFinished);
    $("inv-empty").hidden = current.length > 0;
    $("inv-list").replaceChildren(...current.map(item));
    $("inv-finished").hidden = finished.length === 0;
    $("inv-finished-title").textContent = `Finished invoices (${finished.length})`;
    $("inv-finished-list").replaceChildren(...finished.map(item));
  }

  function show(listVisible) {
    $("inv-list-view").hidden = !listVisible;
    $("inv-detail").hidden = listVisible;
  }

  function open(id) {
    const invoice = store.getInvoice(id);
    if (!invoice) return refresh();
    openId = id;
    show(false);
    openSnapshot = JSON.stringify(invoice);
    detail = renderInvoiceDetail({
      store, invoice, box: $("inv-detail"), onReview: () => {
        openSnapshot = JSON.stringify(store.getInvoice(id));
        sync.run();
      },
      onBack: () => { openId = ""; refresh(); },
      onChange: (result) => {
        onChange();
        if (result === "gone") { openId = ""; refresh(); } else open(typeof result === "object" && result?.id ? result.id : id);
      },
    });
  }

  function refresh() {
    fillCustomers();
    fillDates();
    renderPreview();
    renderList();
    if (openId && store.getInvoice(openId)) open(openId);
    else { openId = ""; show(true); }
  }

  function refreshAfterSync() {
    const invoice = openId && store.getInvoice(openId);
    if (!invoice || JSON.stringify(invoice) === openSnapshot) return;
    if (detail?.isDirty()) {
      detail.warnOfUpdate();
      return;
    }
    open(openId);
  }

  $("inv-make").addEventListener("click", async () => {
    const button = $("inv-make");
    button.disabled = true;
    showMessage(message, "Checking for corrections from Jamie…");
    try {
      await sync.run();
      const draft = store.createDraft({ customerId: $("inv-customer").value, from: $("inv-from").value, to: $("inv-to").value, date: $("inv-date").value });
      const waiting = store.pendingEntries().length;
      showMessage(message, waiting ? `${waiting} ${waiting === 1 ? "day is" : "days are"} not backed up yet, so Jamie's corrections may be missing.` : "");
      onChange();
      renderList();
      open(draft.id);
    } catch (error) {
      showMessage(message, error.message, true);
      message.scrollIntoView?.({ block: "center" });
    } finally {
      button.disabled = false;
    }
  });

  return { refresh, refreshAfterSync };
}
